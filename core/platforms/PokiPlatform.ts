import SoundManager from "core/audio/SoundManager";
import { IPlatformConnection } from "./IPlatformConnection";

export default class PokiPlatform implements IPlatformConnection {
    public isGameplayActive = false;

    constructor() {
    }
    public async setItem(key: string, value: string): Promise<void> {
        localStorage.setItem(key, value);
        return Promise.resolve();
    }

    public async getItem(key: string): Promise<string | null> {
        const value = localStorage.getItem(key);
        return Promise.resolve(value);
    }
    public async removeItem(key: string): Promise<void> {
        console.debug(`Platform: Removing item ${key}`);
        localStorage.removeItem(key);
        return Promise.resolve();
    }
    public happyTime(): Promise<void> {
        return Promise.resolve();
    }
    public showBanner(): Promise<void> {
        return Promise.resolve()
    }
    public hideBanner(): Promise<void> {
        return Promise.resolve()
    }
    public async startLoadSDK(): Promise<void> {
        return new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = "https://game-cdn.poki.com/scripts/v2/poki-sdk.js";
            script.async = true;

            script.onload = () => {
                console.log("Poki SDK loaded successfully");
                resolve();
            };

            script.onerror = () => {
                console.error("Failed to load the Poki SDK");
                reject(new Error("Failed to load Poki SDK"));
            };

            document.head.appendChild(script);
        });
    }
    public async startLoad(): Promise<void> {
        console.debug("Poki Platform: Starting load...");
        // Insert Poki SDK logic for load start if available
        await Promise.resolve();
    }

    public async firstFrameReady(): Promise<void> {}

    public async loadFinished(): Promise<void> {
        console.debug("Poki Platform: Load finished.");
        PokiSDK.gameLoadingFinished();
        await Promise.resolve();
    }

    public async initialize(): Promise<void> {
        console.debug("Poki Platform: Initializing...");

        await this.startLoadSDK()
        return PokiSDK.init()

    }

    public async showCommercialBreak(): Promise<void> {
        console.debug("Poki Platform: Showing commercial break...");
        // Example Poki SDK commercial break
        if (window['PokiSDK']) {
            SoundManager.instance.muteAllSounds()
            try { await window['PokiSDK'].commercialBreak(); }
            finally { SoundManager.instance.restoreSound(); }
        } else {
            await Promise.resolve();
        }
    }

    public async showRewardedVideo(): Promise<boolean> {
        console.debug("Poki Platform: Showing rewarded video...");
        // Example Poki SDK rewarded video
        if (window['PokiSDK']) {
            SoundManager.instance.muteAllSounds()
            try {
                return await window['PokiSDK'].rewardedBreak() === true;
            } finally {
                SoundManager.instance.restoreSound();
            }
        } else {
            console.warn("Poki Platform: Rewarded video unavailable; SDK not loaded.");
            return false;
        }
    }

    /** PokiSDK.measure() — see https://developers.poki.com/guide/game-events and PlatformHandler.measure(). Skipped if the SDK didn't load. */
    public measure(category: string, what: string, action: string): void {
        window['PokiSDK']?.measure?.(category, what, action);
    }

    public async setPlayerScore(score: number): Promise<void> {
        console.debug("Poki Platform: Setting player score:", score);
        // Insert logic to save the player's score, if Poki provides it
        await Promise.resolve();
    }

    public async getLeaderboard(): Promise<void> {
        console.debug("Poki Platform: Getting leaderboard...");
        // Insert Poki SDK leaderboard logic if available
        return await Promise.resolve();
    }

    public async getFriends(): Promise<void> {
        console.debug("Poki Platform: Getting friends list...");
        // Insert Poki SDK friend list logic if available
        return await Promise.resolve();
    }

    public async gameplayStart(): Promise<void> {
        if (!this.isGameplayActive) {
            console.debug("Poki Platform: Starting gameplay...");
            this.isGameplayActive = true;
            PokiSDK.gameplayStart();
            await Promise.resolve();
        } else {
            console.debug("Poki Platform: Gameplay already active.");
        }
    }

    public async gameplayStop(): Promise<void> {
        if (this.isGameplayActive) {
            console.debug("Poki Platform: Stopping gameplay...");
            this.isGameplayActive = false;
            PokiSDK.gameplayStop();
            await Promise.resolve();
        } else {
            console.debug("Poki Platform: Gameplay already inactive.");
        }
    }
}
