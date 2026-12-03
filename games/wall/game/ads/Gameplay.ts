// Gameplay.ts
//
// What the platform's told about play: gameplayStart() on the player's first click, gameplayStop() while something's open over
// the wall or an ad's on, gameplayStart() again once nothing is. Each is sent once per change. And the ads: a commercial break
// (the platform decides if one's shown) and a rewarded video; the world holds still and quiet for them.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { WallAudio } from '../audio/WallAudio';
import { WallProgress } from '../data/WallProgress';

type Block = 'wardrobe' | 'rewind' | 'relics' | 'shop' | 'settings' | 'crew' | 'wheel' | 'ad';

/**
 * The interstitials: as a window over the wall is closed (its OK, its X; never as one opens: an ad over a window looks like
 * it cut into play, which YouTube doesn't allow), and at the natural breaks (a boss beaten, a rewind done). No cooldown of
 * the game's own: the platform decides how often one really plays.
 */
export const INTERSTITIALS = { onClose: true, onBoss: true };

const blocks = new Set<Block>();
let begun = false;
let active = false;
/** Ads on now. */
let ads = 0;

function refresh(): void {
    const on = begun && blocks.size === 0;
    if (on === active) return;
    active = on;
    PlatformHandler.instance.isGameplayActive = on;
    const { platform } = PlatformHandler.instance;
    void (on ? platform.gameplayStart() : platform.gameplayStop());
}

async function ad<T>(show: () => Promise<T>, failed: T): Promise<T> {
    ads++;
    blocks.add('ad');
    refresh();
    WallAudio.hush(true);
    try {
        return await show();
    } catch (error) {
        console.warn('[Gameplay] an ad failed', error);
        return failed;
    } finally {
        ads--;
        if (ads === 0) {
            blocks.delete('ad');
            WallAudio.hush(false);
            refresh();
        }
    }
}

export const Gameplay = {
    /** Told to the platform as on. */
    get active(): boolean {
        return active;
    },
    /** An ad's on: the world waits. */
    get paused(): boolean {
        return ads > 0;
    },

    /** The player's first click (or key). */
    begin(): void {
        begun = true;
        refresh();
    },

    /** Something's open over the wall, or not any more. */
    setBlocked(what: Block, on: boolean): void {
        // (A window closed: a break, asked before it's let go, so play isn't started only to be stopped.)
        if (!on && what !== 'ad' && blocks.has(what) && INTERSTITIALS.onClose) void Gameplay.commercialBreak();
        if (on) blocks.add(what);
        else blocks.delete(what);
        refresh();
    },

    /** A natural break: an ad, if the platform thinks so. */
    async commercialBreak(): Promise<void> {
        // (A build without ads, e.g. crazygames-no-ads: never one.)
        // (NO ADS, bought: never one either.)
        if (!PlatformHandler.ENABLE_VIDEO_ADS || WallProgress.noAds || ads > 0) return;
        await ad(() => PlatformHandler.instance.platform.showCommercialBreak(), undefined);
    },

    /** A rewarded video; whether it was watched. (Without video ads, a local build, it counts as watched.) */
    async watchVideo(): Promise<boolean> {
        if (!PlatformHandler.ENABLE_VIDEO_ADS) return true;
        if (ads > 0) return false;
        return ad(async () => (await PlatformHandler.instance.platform.showRewardedVideo()) !== false, false);
    },
};
