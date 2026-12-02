// Gameplay.ts (as the wall's)
//
// What the platform's told about play (YouTube Playables, CrazyGames, Poki…): gameplayStart() once the player's racing
// (the first tap to start), gameplayStop() while anything stops the racing (waiting for the tap to start, the pause menu,
// the result screen, the garage, an ad), gameplayStart() again once nothing does. Each sent once per change, never twice
// in a row. And the ads: a commercial break between races (the platform decides if one's shown), the sound hushed for it.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { CleanAudio } from '../audio/CleanAudio';

export type Block = 'waiting' | 'pause' | 'result' | 'garage' | 'ad';

const blocks = new Set<Block>();
let begun = false;
let active = false;
let ads = 0;

function refresh(): void {
    const on = begun && blocks.size === 0;
    if (on === active) return;
    active = on;
    PlatformHandler.instance.isGameplayActive = on;
    const { platform } = PlatformHandler.instance;
    void (on ? platform.gameplayStart() : platform.gameplayStop());
}

export const Gameplay = {
    /** Told to the platform as on. */
    get active(): boolean {
        return active;
    },

    /** An ad's on. */
    get inAd(): boolean {
        return ads > 0;
    },

    /** The player's first race under way (the tap to start). */
    begin(): void {
        begun = true;
        refresh();
    },

    /** Something stops the racing, or no longer does. */
    setBlocked(what: Block, on: boolean): void {
        if (on) blocks.add(what);
        else blocks.delete(what);
        refresh();
    },

    /** A natural break (between races): an ad, if the platform thinks so; the sound hushed while it's on. */
    async commercialBreak(): Promise<void> {
        // (A build without ads: never one.)
        if (!PlatformHandler.ENABLE_VIDEO_ADS || ads > 0) return;
        ads++;
        blocks.add('ad');
        refresh();
        CleanAudio.hush(true);
        try {
            await PlatformHandler.instance.platform.showCommercialBreak();
        } catch (error) {
            console.warn('[Gameplay] the ad failed', error);
        } finally {
            ads--;
            blocks.delete('ad');
            CleanAudio.hush(false);
            refresh();
        }
    },
};
