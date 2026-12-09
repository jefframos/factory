// AntAds.ts
//
// The ads: a commercial break at every level start once the player's won a level (NEXT, a retry, PLAY on the main screen
// alike) and every time MENU / HOME takes them to the main screen, with no cooldown of the game's own: the platform decides
// how often one really plays (YouTube's asks for as many calls as there are chances, and keeps them from showing too often
// itself) — and a rewarded video for a power-up the player has none of (the belt's VIDEO badge). Gameplay's off while one
// plays; the platform mutes the sound round it itself (SoundManager.muteAllSounds / restoreSound, in PokiPlatform and
// YouTubePlayablePlatform: AntAudio plays through SoundManager). A failing or missing ad never stops the game.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { AntEvents } from './AntEvents';
import { AntSave } from './AntSave';

/** Breaks: from when the player's won this many levels (AntSave.level: the furthest reached), then every this many
 *  level starts (1: every one, no cooldown). MENU's always. */
const ADS = { from: 1, every: 1 };
/** Level starts since the last break (this session); the first once they're due comes at once. */
let sinceBreak = ADS.every;

export const AntAds = {
    /** A level starting (the screen covered): a commercial break when it's due (ADS), if the platform has one. */
    async between(): Promise<void> {
        if (AntSave.level < ADS.from) return;
        sinceBreak++;
        if (sinceBreak < ADS.every) return;
        sinceBreak = 0;
        AntEvents.playing(false);
        try {
            await PlatformHandler.instance.platformIfReady?.showCommercialBreak();
        } catch {
            // No ad: on we go.
        }
    },

    /**
     * Going to the main screen from a level (the win card's MENU, the pause popup's HOME), the screen covered: a
     * commercial break, every time (the platform caps how often one really plays).
     */
    async menu(): Promise<void> {
        sinceBreak = 0;
        AntEvents.playing(false);
        try {
            await PlatformHandler.instance.platformIfReady?.showCommercialBreak();
        } catch {
            // No ad: on we go.
        }
    },

    /** A rewarded video (`reward`: what it's for, for the platform); true if it was watched through. */
    async rewarded(reward: string): Promise<boolean> {
        AntEvents.playing(false);
        try {
            return (await PlatformHandler.instance.platformIfReady?.showRewardedVideo(reward)) === true;
        } catch {
            return false;
        }
    },
};
