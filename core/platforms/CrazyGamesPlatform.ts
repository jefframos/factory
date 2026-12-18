import SoundManager from "core/audio/SoundManager";
import { ByteBrewAnalytics } from "core/analytics/ByteBrewAnalytics";
import PlatformHandler from "./PlatformHandler";
import { IPlatformConnection } from "./IPlatformConnection";

/** How long the SDK's script and its init() may take before the game goes on without it (ms). */
const SDK_WAIT = { load: 8000, init: 8000 };

/** The browser's own storage, never throwing (blocked storage, private windows). */
const local = {
    get(key: string): string | null {
        try {
            return window.localStorage.getItem(key);
        } catch {
            return null;
        }
    },
    set(key: string, value: string): void {
        try {
            window.localStorage.setItem(key, value);
        } catch {
            // (Nowhere to keep it but the SDK.)
        }
    },
    remove(key: string): void {
        try {
            window.localStorage.removeItem(key);
        } catch {
            // (Nothing to remove.)
        }
    },
};

/** A promise, or `fallback` once `ms` have gone by (an SDK call that never answers mustn't hang the game). */
function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
    return new Promise<T>((resolve) => {
        const timer = setTimeout(() => resolve(fallback), ms);
        promise.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); console.warn("CrazyGames Platform:", error); resolve(fallback); },
        );
    });
}

/**
 * CrazyGames (SDK v3). Saves go through its data module only (SDK.data: localStorage's API, kept with the player's CrazyGames
 * account and synced across their devices when they're logged in, on the device for guests): CrazyGames asks that progress
 * rely entirely on it, so nothing is copied to or read from localStorage while the SDK is up. Only a session where the SDK never
 * came up (local runs, an ad blocker, a timeout) saves in localStorage. The platform's mute (SDK.game.settings.muteAudio) reaches the game
 * through onAudioChanged, and wins over the game's own sound toggle (SoundManager.setPlatformMuted).
 */
export default class CrazyGamesPlatform implements IPlatformConnection {
    public isGameplayActive = false;
    private crazygamesSDK: any = null;
    /** Set by the game; called on the ad's adStarted (mute then, not at the request: CrazyGames' ad rules). */
    public onAdStarted?: () => void;
    public readonly reportsAdStart = true;

    constructor() {
    }

    /** The data module, once the SDK's up (null before, or without it). */
    private get data(): any {
        return this.crazygamesSDK?.data ?? null;
    }

    /** With the SDK up, the Data Module is the only storage (CrazyGames' rule: no save kept in two places to drift apart). */
    public get ownStorageOnly(): boolean {
        return !!this.data;
    }

    /** Counted for the debug overlay: the Data Module's writes this session (CrazyGames limits how often a game saves). */
    public static writes = 0;

    public async setItem(key: string, value: string): Promise<void> {
        const data = this.data;
        if (!data) {
            local.set(key, value);
            return;
        }
        CrazyGamesPlatform.writes++;
        try {
            await data.setItem(key, value);
        } catch (error) {
            console.warn("CrazyGames Platform: data.setItem failed", error);
        }
    }

    public async getItem(key: string): Promise<string | null> {
        const data = this.data;
        if (!data) return local.get(key);
        try {
            const saved = await data.getItem(key);
            return saved !== null && saved !== undefined ? String(saved) : null;
        } catch (error) {
            console.warn("CrazyGames Platform: data.getItem failed", error);
            return null;
        }
    }

    public async removeItem(key: string): Promise<void> {
        const data = this.data;
        if (!data) {
            local.remove(key);
            return;
        }
        try {
            await data.removeItem(key);
        } catch (error) {
            console.warn("CrazyGames Platform: data.removeItem failed", error);
        }
    }

    /** The platform's mute: told now, and whenever the player changes it on CrazyGames (without the SDK: never, the game's own toggle stands). */
    public async onAudioChanged(callback: (enabled: boolean) => void): Promise<void> {
        const game = this.crazygamesSDK?.game;
        if (!game) return;
        const tell = (settings: any): void => {
            try {
                callback(!settings?.muteAudio);
            } catch (error) {
                console.warn("CrazyGames Platform: audio change handler failed", error);
            }
        };
        try {
            tell(game.settings);
            game.addSettingsChangeListener?.(tell);
        } catch (error) {
            console.warn("CrazyGames Platform: settings unavailable", error);
        }
    }

    /** Only returns a name when the player is actually logged into a CrazyGames account (isUserAccountAvailable) — most players aren't, so null here is the common case, not a failure. */
    public async getPlayerName(): Promise<string | null> {
        if (!this.crazygamesSDK?.user?.isUserAccountAvailable) return null;
        try {
            const user = await this.crazygamesSDK.user.getUser();
            return user?.username ?? null;
        } catch (error) {
            console.error("CrazyGames Platform: Error fetching player name:", error);
            return null;
        }
    }

    /** A moment of joy (a boss beaten, a record): CrazyGames may celebrate it. Use it sparingly. */
    public happyTime(): Promise<void> {
        try {
            this.crazygamesSDK?.game?.happytime?.();
        } catch (error) {
            console.warn("CrazyGames Platform: happytime failed", error);
        }
        return Promise.resolve();
    }

    /** (SDK v3 has no plain show: banners go into a page element, requestBanner / requestResponsiveBanner. None here yet.) */
    public showBanner(): Promise<void> {
        return Promise.resolve();
    }

    public hideBanner(): Promise<void> {
        try {
            this.crazygamesSDK?.banner?.clearAllBanners?.();
        } catch (error) {
            console.warn("CrazyGames Platform: clearAllBanners failed", error);
        }
        return Promise.resolve();
    }

    /** A game event (PlatformHandler.measure: Poki's category, what, action): to ByteBrew, when it's set up (CrazyGames' SDK has none). */
    public measure(category: string, what: string, action: string): void {
        ByteBrewAnalytics.measure(category, what, action);
    }

    /** An ad blocker in the way (false without the SDK: nothing's known). */
    public async hasAdblock(): Promise<boolean> {
        const ad = this.crazygamesSDK?.ad;
        if (!ad?.hasAdblock) return false;
        return within(Promise.resolve(ad.hasAdblock()).then(Boolean), 3000, false);
    }

    /** How far through the game, 0-100 (whole numbers; the same twice is sent once). */
    private lastProgress = -1;
    public reportProgress(percent: number): void {
        const value = Math.max(0, Math.min(100, Math.floor(percent)));
        if (value === this.lastProgress) return;
        this.lastProgress = value;
        try {
            this.crazygamesSDK?.game?.reportGameCompletedPercentage?.(value);
        } catch (error) {
            console.warn("CrazyGames Platform: reportGameCompletedPercentage failed", error);
        }
    }

    /** The game's state, for player feedback reports; undefined clears it. */
    public setGameContext(context: Record<string, string | number | boolean> | undefined): void {
        const game = this.crazygamesSDK?.game;
        try {
            if (context) game?.setGameContext?.(context);
            else game?.clearGameContext?.();
        } catch (error) {
            console.warn("CrazyGames Platform: game context failed", error);
        }
    }

    /** The ad's really on: the game's told (it mutes now), and the core's sounds go quiet. */
    private adStarted(): void {
        SoundManager.instance.muteAllSounds();
        try {
            this.onAdStarted?.();
        } catch (error) {
            console.warn("CrazyGames Platform: onAdStarted failed", error);
        }
    }

    public async startLoadSDK(): Promise<void> {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
            script.async = true;

            script.onload = () => {
                console.log("CrazyGames SDK loaded successfully");
                resolve();
            };

            script.onerror = () => {
                console.error("Failed to load the CrazyGames SDK");
                reject(new Error("Failed to load CrazyGames SDK"));
            };

            document.head.appendChild(script);
        });
    }

    /** The game's loading starts (loadingStop follows from loadFinished: the two always as a pair). */
    public async startLoad(): Promise<void> {
        console.debug("CrazyGames Platform: Starting load...");
        try {
            this.crazygamesSDK?.game?.loadingStart?.();
            this.loadingStarted = !!this.crazygamesSDK;
        } catch (error) {
            console.warn("CrazyGames Platform: loadingStart failed", error);
        }
    }
    private loadingStarted = false;

    /** (Nothing to tell CrazyGames here: loadingStop is sent from loadFinished.) */
    public async firstFrameReady(): Promise<void> {}

    public async loadFinished(): Promise<void> {
        // (Only after a loadingStart: CrazyGames wants both or neither.)
        if (this.crazygamesSDK && this.loadingStarted) {
            this.loadingStarted = false;
            try {
                this.crazygamesSDK.game.loadingStop();
            } catch (error) {
                console.warn("CrazyGames Platform: loadingStop failed", error);
            }
        }
    }

    /**
     * Loads and inits the SDK (init also reads the player's saved data, so it's done before the game's save is read). If it
     * can't (blocked, broken, too slow), the game still runs: no ads, saves in localStorage, its own sound toggle.
     */
    public async initialize(): Promise<void> {
        console.debug("CrazyGames Platform: Initializing...");
        // (Analytics: ByteBrew, if the game's config has its keys; on its own, so it runs even if the SDK doesn't.)
        ByteBrewAnalytics.start(PlatformHandler.BYTEBREW);

        const loaded = await within(this.startLoadSDK().then(() => true), SDK_WAIT.load, false);
        // (A moment for the SDK to be on window.)
        if (loaded) await new Promise(resolve => setTimeout(resolve, 100));
        const sdk = (window as any).CrazyGames?.SDK;
        if (!sdk) {
            console.warn("CrazyGames Platform: SDK not available, running without it (localStorage saves, no ads)");
            return;
        }
        const ready = await within(Promise.resolve(sdk.init()).then(() => true), SDK_WAIT.init, false);
        if (!ready) {
            console.warn("CrazyGames Platform: SDK init failed or timed out, running without it");
            return;
        }
        this.crazygamesSDK = sdk;
        console.log("CrazyGames SDK initialized successfully");
    }

    public async showCommercialBreak(): Promise<void> {
        console.debug("CrazyGames Platform: Showing commercial break...");

        if (this.crazygamesSDK) {
            // (Muted only once it's really on: adStarted. A cooldown or no fill comes back as adError, the sound untouched.)
            return new Promise((resolve) => {
                this.crazygamesSDK.ad.requestAd("midgame", {
                    adFinished: () => {
                        SoundManager.instance.restoreSound();
                        resolve();
                    },
                    adError: (error: any) => {
                        console.warn("Midgame ad not shown:", error?.code ?? error);
                        SoundManager.instance.restoreSound();
                        resolve();
                    },
                    adStarted: () => this.adStarted(),
                });
            });
        } else {
            await Promise.resolve();
        }
    }

    public async showRewardedVideo(): Promise<boolean> {
        console.debug("CrazyGames Platform: Showing rewarded video...");

        if (this.crazygamesSDK) {
            // (Muted only once it's really on. adError always given: without it the SDK calls adFinished, a reward for nothing.
            // The error (its code: adsDisabled, adblock, unfilled, adCooldown...) is passed on, never rewarded.)
            try {
                return await new Promise<boolean>((resolve, reject) => {
                    this.crazygamesSDK.ad.requestAd("rewarded", {
                        adFinished: () => resolve(true),
                        adError: (error: unknown) => {
                            console.warn("Rewarded ad not shown:", (error as any)?.code ?? error);
                            reject(error);
                        },
                        adStarted: () => this.adStarted(),
                    });
                });
            } finally {
                SoundManager.instance.restoreSound();
            }
        } else {
            console.warn("CrazyGames Platform: Rewarded video unavailable; SDK not loaded.");
            return false;
        }
    }

    public async setPlayerScore(score: number): Promise<void> {
        console.debug("CrazyGames Platform: Setting player score:", score);
        await Promise.resolve();
    }

    public async getLeaderboard(): Promise<void> {
        console.debug("CrazyGames Platform: Getting leaderboard...");
        return await Promise.resolve();
    }

    public async getFriends(): Promise<void> {
        console.debug("CrazyGames Platform: Getting friends list...");
        return await Promise.resolve();
    }

    public async gameplayStart(): Promise<void> {
        if (!this.isGameplayActive) {
            console.debug("CrazyGames Platform: Starting gameplay...");
            this.isGameplayActive = true;

            if (this.crazygamesSDK) {
                this.crazygamesSDK.game.gameplayStart();
            }

            await Promise.resolve();
        } else {
            console.debug("CrazyGames Platform: Gameplay already active.");
        }
    }

    public async gameplayStop(): Promise<void> {
        if (this.isGameplayActive) {
            console.debug("CrazyGames Platform: Stopping gameplay...");
            this.isGameplayActive = false;

            if (this.crazygamesSDK) {
                this.crazygamesSDK.game.gameplayStop();
            }

            await Promise.resolve();
        } else {
            console.debug("CrazyGames Platform: Gameplay already inactive.");
        }
    }
}