// MobAds.ts
//
// The ads: a commercial break after every level (leaving its end card: CONTINUE, RETRY or HOME alike, the screen covered),
// with no cooldown of the game's own (the platform decides how often one really plays: YouTube's asks for as many calls
// as there are chances, and keeps them from showing too often itself); and rewarded videos (the end card's bonus coins,
// the main screen's free chest). Gameplay's off while one plays. A failing or missing ad never stops the game.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { MobEvents } from './MobEvents';

export const MobAds = {
    /** A level's over and the screen's covered: a commercial break, if the platform has one. */
    async between(): Promise<void> {
        MobEvents.playing(false);
        try {
            await PlatformHandler.instance.platformIfReady?.showCommercialBreak();
        } catch {
            // No ad: on we go.
        }
    },

    /** A rewarded video (`reward`: what it's for, for the platform); true if it was watched through. */
    async rewarded(reward: string): Promise<boolean> {
        MobEvents.playing(false);
        try {
            return (await PlatformHandler.instance.platformIfReady?.showRewardedVideo(reward)) === true;
        } catch {
            return false;
        }
    },
};
