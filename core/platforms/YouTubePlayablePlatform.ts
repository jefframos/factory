import SoundManager from "core/audio/SoundManager";
import { IPlatformConnection } from "./IPlatformConnection";

// Real ambient types for the global `ytgame` namespace — see ./ytgame.d.ts (copied from
// Google's own SDK typings). `window.ytgame` itself is still optional: the SDK script
// (see startLoadSDK()) may not have loaded yet, or this may be running outside the
// YouTube Playables environment entirely (see isPlayablesEnv()).
declare global {
    interface Window {
        ytgame?: typeof ytgame;
    }
}

/** The SDK's answer is waited for this long (ms): one that never comes must not hold up the boot or every later save. */
const LOAD_WAIT_MS = 4000;
const SAVE_WAIT_MS = 6000;
/**
 * A save that couldn't be read at boot is tried again with this many writes; still nothing then, it's taken as there
 * being none (a new player) and written from then on. Never writing at all fails YouTube's cloud-save check and loses
 * the whole session's progress, which is the worse risk.
 */
const LATE_LOADS = 2;

function within<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error(`${what}: no answer in ${ms} ms`)), ms);
        promise.then(resolve, reject).finally(() => window.clearTimeout(timer));
    });
}

function log(event: string, ...args: any[]) {
    //console.log(`[YT_PLATFORM] ${event}`, ...args);
}

export default class YouTubePlayablePlatform implements IPlatformConnection {

    public isGameplayActive = false;

    // YouTube certification requires pause/resume to come exclusively from
    // ytgame.system.onPause/onResume — using the Page Visibility API instead
    // (or in addition) causes incorrect pause/resume behavior during ad breaks.
    public usesPageVisibilityApi = false;

    private saveData: Record<string, string> = {};

    /** The save was read (or there was none). Till it is, nothing's written: it would wipe the player's progress. */
    private couldLoad = false;

    /** initialize() is done; and there's a save that couldn't be read at boot, so it's not to be written over. */
    private booted = false;
    private keepCloud = false;
    private lateLoads = 0;

    private first = false;

    private isPlayablesEnv(): boolean {
        return Boolean(window.ytgame?.IN_PLAYABLES_ENV);
    }


    private async waitForYTGame(): Promise<void> {
        if (window.ytgame?.system) {
            return;
        }

        await new Promise<void>((resolve) => {
            const timer = setInterval(() => {
                if (window.ytgame?.system) {
                    clearInterval(timer);
                    resolve();
                }
            }, 10);
        });
    }
    // -------------------------
    // SDK LOADING
    // -------------------------
    public async startLoadSDK(): Promise<void> {
        log("startLoadSDK - injecting script");

        return new Promise((resolve, reject) => {
            const script = document.createElement("script");

            script.src = "https://www.youtube.com/game_api/v1";

            script.onload = () => {
                log("SDK script loaded (onload fired)");

                const check = () => {
                    if (window.ytgame) {
                        log("window.ytgame detected ✔");
                        resolve();
                    } else {
                        log("waiting for window.ytgame...");
                        setTimeout(check, 10);
                    }
                };

                check();
            };

            script.onerror = (err) => {
                log("SDK script failed to load ❌", err);
                reject(err);
            };

            document.head.appendChild(script);
        });
    }

    // -------------------------
    // INITIALIZATION
    // -------------------------
    public async initialize(): Promise<void> {
        log("initialize - start");
        await this.waitForYTGame();
        // await this.startLoadSDK(); // intentionally disabled per your setup

        if (!this.isPlayablesEnv()) {
            log("Not in YouTube Playables environment - using browser localStorage backend");
            this.saveData = {};
            return;
        }

        if (typeof window.ytgame?.game?.loadData === 'function') {
            log("loadData available - requesting save state");

            const raw = await this.loadRaw();
            this.couldLoad = raw !== null;
            try {
                // loadData() is typed as Promise<string> (see ytgame.d.ts) — always a
                // serialized string per the SDK's own contract, never a pre-parsed object.
                this.saveData = raw ? JSON.parse(raw) : {};
                log("saveData parsed", this.saveData);
            }
            catch (e) {
                // A broken save: a new one.
                console.warn("[YT_PLATFORM] the save can't be read", e);
                this.saveData = {};
            }
        } else {
            log("loadData not available");
            this.couldLoad = true;
        }
        this.booted = true;
    }

    /** The save's text ("" for a new player), tried a few times; null if it can't be had. */
    private async loadRaw(): Promise<string | null> {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                return (await within(window.ytgame!.game.loadData(), LOAD_WAIT_MS, "loadData")) ?? "";
            }
            catch (e) {
                console.warn("[YT_PLATFORM] loadData failed", e);
                await new Promise((resolve) => setTimeout(resolve, 400));
            }
        }
        return null;
    }

    // -------------------------
    // GAME FLOW
    // -------------------------
    public async startLoad(): Promise<void> {
        log("startLoad");
    }

    public async firstFrameReady(): Promise<void> {
        log("firstFrameReady called");

        if (this.first) return;
        this.first = true;
        window.ytgame?.game?.firstFrameReady?.();
        log("firstFrameReady sent to SDK");
    }

    public async loadFinished(): Promise<void> {
        log("loadFinished called");

        // firstFrameReady MUST come before gameReady: sent now if the game didn't send it itself.
        await this.firstFrameReady();

        window.ytgame?.game?.gameReady?.();
        log("gameReady sent to SDK");
    }

    // -------------------------
    // ADS
    // -------------------------
    public async showCommercialBreak(): Promise<void> {
        log("showCommercialBreak");

        if (!window.ytgame?.ads?.requestInterstitialAd) {
            log("interstitial not available");
            return;
        }

        SoundManager.instance.muteAllSounds();
        log("audio muted for interstitial");

        try {
            await window.ytgame.ads.requestInterstitialAd();
            log("interstitial completed");
        }
        catch (e) {
            log("interstitial failed", e);
        }
        finally {
            SoundManager.instance.restoreSound();
            log("audio restored after interstitial");
        }
    }

    public async showRewardedVideo(rewardId = "default-reward"): Promise<boolean> {
        log("showRewardedVideo", rewardId);

        if (!window.ytgame?.ads?.requestRewardedAd) {
            log("rewarded ads not available");
            return false;
        }

        SoundManager.instance.muteAllSounds();
        log("audio muted for rewarded ad");

        try {
            const result = await window.ytgame.ads.requestRewardedAd(rewardId);
            log("rewarded result", result);
            return result;
        }
        catch (e) {
            log("rewarded failed", e);
            return false;
        }
        finally {
            SoundManager.instance.restoreSound();
            log("audio restored after rewarded");
        }
    }
    // -------------------------
    // STORAGE
    // -------------------------
    // saveData() writes the whole blob, so N queued writes are redundant — only
    // the latest matters. Keep at most one flush in flight plus one queued
    // behind it; every setItem/removeItem arriving meanwhile shares the queued
    // one, which serializes whatever `saveData` holds at the moment it runs.
    // (A strict one-flush-per-call chain used to back up by minutes under
    // frequent writes, losing progress on reload — YouTube cert CGM_02.)
    private flushInFlight: Promise<void> | null = null;
    private flushQueued: Promise<void> | null = null;

    private requestFlush(): Promise<void> {
        if (!this.flushInFlight) {
            this.flushInFlight = this.flushSaveData().finally(() => {
                this.flushInFlight = null;
            });
            return this.flushInFlight;
        }

        if (!this.flushQueued) {
            this.flushQueued = this.flushInFlight.then(() => {
                this.flushQueued = null;
                return this.requestFlush();
            });
        }
        return this.flushQueued;
    }

    /**
     * The save couldn't be read at boot: tried again with each write. Nothing saved there (a new player): written from now
     * on. Something: left alone (what's being played is a new game, and would go over it).
     */
    private async loadLate(): Promise<boolean> {
        if (!this.booted || this.keepCloud) return false;
        const raw = await this.loadRaw();
        if (raw === null) {
            if (++this.lateLoads < LATE_LOADS) return false;
            console.warn("[YT_PLATFORM] the save still can't be read: taken as a new one, and written from now on");
            this.couldLoad = true;
            return true;
        }
        this.keepCloud = raw !== "" && raw !== "{}";
        this.couldLoad = !this.keepCloud;
        return this.couldLoad;
    }

    /** Never rejects — failures are reported and the next write retries with fresh data. */
    private async flushSaveData(): Promise<void> {
        if (!this.couldLoad && !(await this.loadLate())) return;
        try {
            const saved = window.ytgame?.game?.saveData?.(JSON.stringify(this.saveData));
            if (saved) await within(saved, SAVE_WAIT_MS, "saveData");
        } catch (e) {
            console.warn("[YT_PLATFORM] saveData failed", e);
        }
    }

    public async setItem(key: string, value: string): Promise<void> {

        // Mirrors getItem's local/localStorage fallback — without this,
        // local dev (and any run outside the real Playables iframe, e.g.
        // merge1 always resolving to this platform, see its index.ts)
        // wrote only to the in-memory `saveData` object (flushSaveData's
        // ytgame.game.saveData?.() call silently no-ops when window.ytgame
        // isn't the real SDK), which is reset on every page load — nothing
        // was ever actually persisted, so progress/mute state always reset
        // to defaults on reload despite getItem correctly reading real
        // localStorage right after.
        if (!this.isPlayablesEnv()) {
            localStorage.setItem(key, value);
            log("setItem (localStorage)", key, value);
            return;
        }

        this.saveData[key] = value;
        await this.requestFlush();
    }

    public async getItem(key: string): Promise<string | null> {
        log("getItem", key);

        if (!this.isPlayablesEnv()) {
            const localValue = localStorage.getItem(key);
            log("getItem result (localStorage)", key, localValue);
            return localValue;
        }

        const value = this.saveData[key] ?? null;

        //log("getItem result", key, value);

        return value;
    }

    public async removeItem(key: string): Promise<void> {

        if (!this.isPlayablesEnv()) {
            localStorage.removeItem(key);
            log("removeItem (localStorage)", key);
            return;
        }

        delete this.saveData[key];
        await this.requestFlush();
    }

    // -------------------------
    // SYSTEM
    // -------------------------
    public async getLanguage(): Promise<string> {
        log("getLanguage");

        const lang =
            (await window.ytgame?.system?.getLanguage?.()) ?? "en-US";

        log("language result", lang);

        return lang;
    }

    public async onPause(callback: () => void): Promise<void> {
        await this.waitForYTGame();

        window.ytgame.system.onPause(() => {
            log("pause event triggered");
            callback();
        });

        log("Pause handler registered");

    }


    public async onResume(callback: () => void): Promise<void> {
        await this.waitForYTGame();

        window.ytgame.system.onResume(() => {
            log("resume event triggered");
            callback();
        });

        log("Resume handler registered");
    }


    public async onAudioChanged(callback: (enabled: boolean) => void): Promise<void> {
        await this.waitForYTGame();

        // Outside the real Playables iframe (e.g. local dev — merge1 always
        // resolves to this platform, see its index.ts), the SDK's reported
        // audio-enabled state can't be trusted: it may report `false` once
        // as a safe default and never fire again, since there's no real
        // YouTube chrome to ever send a "user unmuted" event. Combined with
        // SoundManager's platform-mute always winning over the in-game
        // toggle (required for real certification), that stuck `false`
        // would permanently mute local test builds with no way to clear it.
        if (!this.isPlayablesEnv()) {
            log("not in Playables env - skipping onAudioChanged subscription");
            return;
        }

        window.ytgame.system.onAudioEnabledChange((enabled: boolean) => {
            log("audio change event", enabled);
            callback(enabled);
        });

        log("Audio handler registered");
    }

    // -------------------------
    // REQUIRED HOOKS (no-op but logged)
    // -------------------------
    public async gameplayStart(): Promise<void> {
        log("gameplayStart");
    }

    public async gameplayStop(): Promise<void> {
        log("gameplayStop");
    }

    public async showBanner(): Promise<void> {
        log("showBanner (noop)");
    }

    public async hideBanner(): Promise<void> {
        log("hideBanner (noop)");
    }

    public async happyTime(): Promise<void> {
        log("happyTime (noop)");
    }

    public async getLeaderboard(): Promise<void> {
        log("getLeaderboard (noop)");
    }

    public async getFriends(): Promise<void> {
        log("getFriends (noop)");
    }

    public async setPlayerScore(_score: number): Promise<void> {
        log("setPlayerScore (noop)");
    }
}