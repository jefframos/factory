import SoundManager from "core/audio/SoundManager";
import { IPlatformConnection } from "./IPlatformConnection";

/**
 * Playgama (Bridge SDK v2: https://wiki.playgama.com/playgama/bridge-sdk/getting-started). The build puts the SDK's script
 * first in <head> (platforms.config.json `apiScript`, injected by the root vite.config.ts) and ships the game's
 * playgama-bridge-config.json next to index.html (the root vite.config.ts again); both are Playgama's own requirements.
 *
 * What Playgama asks of the game, and where it's done here:
 *   - nothing of the SDK before bridge.initialize() resolves (initialize; without the SDK the game still runs, no ads);
 *   - 'game_ready' once the first playable frame is up (firstFrameReady);
 *   - saves only through bridge.storage, read in one call and written in batches (getItem / setItem: calls in the same
 *     moment are joined into one get or one set; writes wait a moment, and go at once when the page is hidden or left);
 *   - the platform's pause and mute obeyed, the mute read at start (onPause / onResume / onAudioChanged);
 *   - interstitials when the game asks, how often is the Bridge's call (no cooldown of our own; one asked for too soon
 *     just fails); sound off while an ad shows;
 *   - a rewarded ad's prize only on its 'rewarded' state (closed or failed without it: nothing);
 *   - analytics only through bridge.analytics (measure).
 */

/** How long the script, init and one ad may take before the game goes on without them (ms). */
const WAIT = { script: 8000, init: 10000 };
/**
 * Waiting on an ad (ms): how long it may take to begin (else it was skipped), to stay stopped before it counts as over
 * without an event, to load, to run at most, and how long after it the game's let go if the Bridge left it paused.
 */
const AD_TIMING = { start: 2000, settle: 1000, load: 12000, most: 120000, release: 600 };
type AdKind = "interstitial" | "rewarded";
const SCRIPT_URL = "https://bridge.playgama.com/v2/stable/playgama-bridge.js";
/** How long a save waits for others to go with it in one storage call (ms). */
const WRITE_DELAY = 400;

/** The part of the Bridge used here (its own typings: @playgama/bridge/global). */
interface Bridge {
    initialize(): Promise<void>;
    EVENT_NAME?: Record<string, string>;
    platform: {
        id?: string;
        language?: string;
        isAudioEnabled?: boolean;
        sendMessage(message: string, data?: Record<string, unknown>): unknown;
        on(event: string, callback: (value: any) => void): void;
    };
    advertisement: {
        isInterstitialSupported?: boolean;
        isRewardedSupported?: boolean;
        interstitialState?: string;
        rewardedState?: string;
        showInterstitial(placement?: string): unknown;
        showRewarded(placement?: string): unknown;
        on(event: string, callback: (state: string) => void): void;
    };
    storage: {
        get(keys: string[]): Promise<unknown[]>;
        set(keys: string[], values: string[]): Promise<void>;
        delete(keys: string[]): Promise<void>;
    };
    analytics?: { send(name: string, data?: Record<string, string | number | boolean>): unknown };
    setGameLoadingProgress?(percent: number): unknown;
}

const bridgeOnPage = (): Bridge | undefined => (window as unknown as { bridge?: Bridge }).bridge;

/** A promise, or `fallback` once `ms` have gone by (an SDK call that never answers mustn't hang the game). */
function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
    return new Promise<T>((resolve) => {
        const timer = setTimeout(() => resolve(fallback), ms);
        promise.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); console.warn("Playgama Platform:", error); resolve(fallback); },
        );
    });
}

/** An analytics name: snake_case, letters, digits and _ only. */
const snake = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "event";

export default class PlaygamaPlatform implements IPlatformConnection {
    public isGameplayActive = false;
    private bridge: Bridge | null = null;
    private sentReady = false;

    // ---- storage batching ----
    private reads: { key: string; resolve: (value: string | null) => void }[] = [];
    private readQueued = false;
    private writes = new Map<string, string>();
    private writeTimer: ReturnType<typeof setTimeout> | undefined;
    private writing: Promise<void> = Promise.resolve();

    // ---- ads ----
    /** The ad being waited for: told each state the Bridge reports for its kind. */
    private adWatch: { kind: AdKind; state(state: string): void } | null = null;

    // ---- pause and sound: one Bridge listener each, passed on ----
    private paused = false;
    private readonly pauseCallbacks: (() => void)[] = [];
    private readonly resumeCallbacks: (() => void)[] = [];
    private readonly audioCallbacks: ((enabled: boolean) => void)[] = [];

    private event(name: string, fallback: string): string {
        return this.bridge?.EVENT_NAME?.[name] ?? fallback;
    }

    /** Only when the build didn't put the script in <head> (a dev run): the Bridge's own mock answers off Playgama. */
    public async startLoadSDK(): Promise<void> {
        if (bridgeOnPage()) return;
        await new Promise<void>((resolve, reject) => {
            const script = document.createElement("script");
            script.src = SCRIPT_URL;
            script.onload = () => resolve();
            script.onerror = () => reject(new Error("Failed to load the Playgama Bridge"));
            document.head.appendChild(script);
        });
    }

    public async initialize(): Promise<void> {
        await within(this.startLoadSDK().then(() => true), WAIT.script, false);
        const bridge = bridgeOnPage();
        if (!bridge) {
            console.warn("Playgama Platform: no Bridge, running without it (no ads, browser saves)");
            return;
        }
        const ready = await within(Promise.resolve(bridge.initialize()).then(() => true), WAIT.init, false);
        if (!ready) {
            console.warn("Playgama Platform: Bridge init failed or timed out, running without it");
            return;
        }
        this.bridge = bridge;
        bridge.advertisement.on(this.event("INTERSTITIAL_STATE_CHANGED", "interstitial_state_changed"), (state) => {
            if (this.adWatch?.kind === "interstitial") this.adWatch.state(state);
        });
        bridge.advertisement.on(this.event("REWARDED_STATE_CHANGED", "rewarded_state_changed"), (state) => {
            if (this.adWatch?.kind === "rewarded") this.adWatch.state(state);
        });
        bridge.platform.on(this.event("PAUSE_STATE_CHANGED", "pause_state_changed"), (paused: boolean) => this.setPaused(!!paused));
        bridge.platform.on(this.event("AUDIO_STATE_CHANGED", "audio_state_changed"), (enabled: boolean) => this.tellAudio(enabled !== false));
        // (Saves still waiting go now if the page may be about to go.)
        window.addEventListener("pagehide", () => this.flushWrites());
        document.addEventListener("visibilitychange", () => { if (document.hidden) this.flushWrites(); });
        console.log(`Playgama Platform: Bridge ready on ${bridge.platform.id ?? "?"}`);
    }

    public async startLoad(): Promise<void> {
        this.progress(0);
    }

    /** The first playable frame is up: Playgama's 'game_ready' (once). */
    public async firstFrameReady(): Promise<void> {
        this.progress(100);
        if (this.sentReady || !this.bridge) return;
        this.sentReady = true;
        try { this.bridge.platform.sendMessage("game_ready"); } catch (error) { console.warn("Playgama Platform: game_ready failed", error); }
    }

    public async loadFinished(): Promise<void> {}

    private progress(percent: number): void {
        try { this.bridge?.setGameLoadingProgress?.(percent); } catch { /* (optional) */ }
    }

    public async getLanguage(): Promise<string> {
        return this.bridge?.platform.language || navigator.language?.slice(0, 2) || "en";
    }

    // ---- pause and sound ----

    public onPause(callback: () => void): void { this.pauseCallbacks.push(callback); }
    public onResume(callback: () => void): void { this.resumeCallbacks.push(callback); }

    /** The platform's sound setting: told now (Playgama: mute at start if it's off) and whenever it changes. */
    public onAudioChanged(callback: (enabled: boolean) => void): void {
        this.audioCallbacks.push(callback);
        if (this.bridge) callback(this.bridge.platform.isAudioEnabled !== false);
    }

    private setPaused(paused: boolean): void {
        if (paused === this.paused) return;
        this.paused = paused;
        for (const callback of paused ? this.pauseCallbacks : this.resumeCallbacks) {
            try { callback(); } catch (error) { console.warn("Playgama Platform: pause handler failed", error); }
        }
        if (paused) void this.flushWrites();
    }

    private tellAudio(enabled: boolean): void {
        for (const callback of this.audioCallbacks) {
            try { callback(enabled); } catch (error) { console.warn("Playgama Platform: audio handler failed", error); }
        }
    }

    // ---- ads ----
    //
    // The Bridge pauses and mutes the game round each ad (its pause and audio events) and reports the ad's state, but only
    // when the state changes: an ad skipped (asked for too soon, none to show) can leave it where the last one ended, with
    // no event at all. So the state is also read every moment: an ad that hasn't begun after a moment was skipped, one
    // that's stopped without an event we saw is over. Afterwards the Bridge's pause and sound are checked again: a game
    // the page shows is never left paused or muted by an ad that's gone.

    public async showCommercialBreak(): Promise<void> {
        const bridge = this.bridge;
        if (!bridge?.advertisement.isInterstitialSupported) return;
        await this.runAd("interstitial", () => bridge.advertisement.showInterstitial());
    }

    /** True only when the ad reached its 'rewarded' state (closed early, skipped or failed: false). */
    public async showRewardedVideo(): Promise<boolean> {
        const bridge = this.bridge;
        if (!bridge?.advertisement.isRewardedSupported) return false;
        // (No placement: none are set in playgama-bridge-config.json, and an unknown one may not show at all.)
        return this.runAd("rewarded", () => bridge.advertisement.showRewarded());
    }

    private runAd(kind: AdKind, show: () => unknown): Promise<boolean> {
        const advertisement = this.bridge!.advertisement;
        const read = () => String((kind === "interstitial" ? advertisement.interstitialState : advertisement.rewardedState) ?? "");
        this.adWatch?.state("failed"); // (One left waiting ends.)
        SoundManager.instance.muteAllSounds();
        return new Promise<boolean>((resolve) => {
            const began = performance.now();
            let started = false, opened = false, rewarded = false, lastActive = began, finished = false;
            const note = (state: string) => {
                if (state === "loading" || state === "opened") { started = true; lastActive = performance.now(); }
                if (state === "opened") opened = true;
                if (state === "rewarded") rewarded = true;
            };
            const finish = () => {
                if (finished) return;
                finished = true;
                clearInterval(poll);
                if (this.adWatch === watch) this.adWatch = null;
                SoundManager.instance.restoreSound();
                this.afterAd();
                resolve(rewarded);
            };
            const watch = {
                kind,
                state: (state: string) => {
                    note(state);
                    // (An event is this ad's own: closed or failed ends it.)
                    if (state === "closed" || state === "failed") finish();
                },
            };
            this.adWatch = watch;
            const poll = setInterval(() => {
                const state = read(), now = performance.now();
                note(state);
                const active = state === "loading" || state === "opened";
                if (!started && now - began > AD_TIMING.start) finish();               // never began: skipped
                else if (started && !active && now - lastActive > AD_TIMING.settle) finish(); // over, no event seen
                else if (!opened && now - began > AD_TIMING.load) finish();             // never got past loading
                else if (now - began > AD_TIMING.most) finish();                        // never ended
            }, 200);
            try {
                const result = show() as Promise<unknown> | undefined;
                result?.then?.(undefined, (error: unknown) => { console.warn("Playgama Platform: ad failed", error); finish(); });
            } catch (error) {
                console.warn("Playgama Platform: ad failed", error);
                finish();
            }
        });
    }

    /** Once an ad's done: if the Bridge still has the game paused or muted though the page is showing, it's let go. */
    private afterAd(): void {
        setTimeout(() => {
            if (this.adWatch || document.hidden) return;
            if (this.paused) {
                console.warn("Playgama Platform: still paused after the ad, resuming");
                this.setPaused(false);
            }
            if (this.bridge?.platform.isAudioEnabled !== false) this.tellAudio(true);
        }, AD_TIMING.release);
    }

    /** Whether rewarded ads can show here (Playgama: hide the offers when not). */
    public get rewardedSupported(): boolean {
        return !!this.bridge?.advertisement.isRewardedSupported;
    }

    public async showBanner(): Promise<void> {}
    public async hideBanner(): Promise<void> {}

    // ---- storage: through the Bridge only ----

    public getItem(key: string): Promise<string | null> {
        if (!this.bridge) return Promise.resolve(this.browser(() => window.localStorage.getItem(key), null));
        // (A write still waiting is the newest value.)
        if (this.writes.has(key)) return Promise.resolve(this.writes.get(key)!);
        return new Promise((resolve) => {
            this.reads.push({ key, resolve });
            if (this.readQueued) return;
            this.readQueued = true;
            queueMicrotask(() => void this.flushReads());
        });
    }

    private async flushReads(): Promise<void> {
        const reads = this.reads;
        this.reads = [];
        this.readQueued = false;
        const keys = [...new Set(reads.map(read => read.key))];
        let values: unknown[] = [];
        try {
            values = await this.bridge!.storage.get(keys);
        } catch (error) {
            console.warn("Playgama Platform: storage.get failed", error);
        }
        for (const read of reads) {
            const value = values[keys.indexOf(read.key)];
            read.resolve(value === null || value === undefined ? null : typeof value === "string" ? value : JSON.stringify(value));
        }
    }

    public async setItem(key: string, value: string): Promise<void> {
        if (!this.bridge) { this.browser(() => window.localStorage.setItem(key, value), undefined); return; }
        this.writes.set(key, value);
        if (this.writeTimer === undefined) this.writeTimer = setTimeout(() => this.flushWrites(), WRITE_DELAY);
    }

    /** Every waiting save in one storage call. */
    private flushWrites(): Promise<void> {
        if (this.writeTimer !== undefined) { clearTimeout(this.writeTimer); this.writeTimer = undefined; }
        if (!this.bridge || !this.writes.size) return this.writing;
        const keys = [...this.writes.keys()], values = [...this.writes.values()];
        this.writes.clear();
        const bridge = this.bridge;
        this.writing = this.writing.then(() => bridge.storage.set(keys, values)).catch(error => console.warn("Playgama Platform: storage.set failed", error));
        return this.writing;
    }

    public async removeItem(key: string): Promise<void> {
        if (!this.bridge) { this.browser(() => window.localStorage.removeItem(key), undefined); return; }
        this.writes.delete(key);
        await this.writing;
        try { await this.bridge.storage.delete([key]); } catch (error) { console.warn("Playgama Platform: storage.delete failed", error); }
    }

    /** Without the Bridge (it didn't load): the browser's storage, never throwing. */
    private browser<T>(use: () => T, fallback: T): T {
        try { return use(); } catch { return fallback; }
    }

    // ---- the rest ----

    /** PlatformHandler.measure's event, as Bridge analytics: `<category>_<action>` with `{ what }`. */
    public measure(category: string, what: string, action: string): void {
        this.bridge?.analytics?.send(snake(`${category}_${action}`), { what });
    }

    /** A moment of joy (a boss beaten, a record). */
    public async happyTime(): Promise<void> {
        try { this.bridge?.platform.sendMessage("player_got_achievement"); } catch { /* (optional) */ }
    }

    public async setPlayerScore(): Promise<void> {}

    /** (Bridge v2 has no gameplay start / stop messages: kept for the interface.) */
    public async gameplayStart(): Promise<void> { this.isGameplayActive = true; }
    public async gameplayStop(): Promise<void> { this.isGameplayActive = false; }
}
