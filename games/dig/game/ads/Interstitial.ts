// Interstitial.ts
//
// Interstitial ads (the platform's commercial break) only where play has stopped for a menu: a window opened from a menu
// button (the shop, the wardrobe, the map, the wheel...) and a window closed. Never in the middle of play (a level, a zone,
// a task reached while digging: YouTube forbids those). No cooldown of the game's own: the platform decides how often one
// really plays (YouTube fills by its own measure of the player's experience; more calls let it work better). Gameplay
// stops for it; the next move starts it again. Each kind has its debug switch.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { Gameplay } from '../data/Gameplay';
import { GameAnalytics } from '../analytics/GameAnalytics';

/** On; which pauses ask for one; the least time between two asks (s; 0: none, the platform decides). */
export const INTERSTITIAL = { on: true, onOpen: true, onClose: true, minGap: 0 };

export type InterstitialPause = 'open' | 'close';

let busy = false;
let lastAt = -Infinity;
let asked = 0;

export const Interstitial = {
    /** Asked for this session. */
    get asked(): number {
        return asked;
    },

    /** One asked for at a pause of this kind (if that kind's on): resolves once it's over (at once with no ad). */
    async show(pause: InterstitialPause, what: string): Promise<void> {
        if (!INTERSTITIAL.on || !PlatformHandler.ENABLE_VIDEO_ADS || busy) return;
        if (pause === 'open' && !INTERSTITIAL.onOpen) return;
        if (pause === 'close' && !INTERSTITIAL.onClose) return;
        const now = performance.now() / 1000;
        if (now - lastAt < INTERSTITIAL.minGap) return;
        lastAt = now;
        busy = true;
        asked++;
        GameAnalytics.interstitial(pause, what);
        try {
            Gameplay.stop();
            await PlatformHandler.instance.platform.showCommercialBreak();
        } catch (error) {
            console.warn('[Interstitial] failed', error);
        } finally {
            busy = false;
        }
    },
};
