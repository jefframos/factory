// Gameplay.ts
//
// What the platform's told about play: gameplayStart() on the player's first click, gameplayStop() while something's open over
// the wall or an ad's on, gameplayStart() again once nothing is. Each is sent once per change. And the ads: a commercial break
// (the platform decides if one's shown) and a rewarded video; the world holds still and quiet for them.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { WallAudio } from '../audio/WallAudio';
import { WallProgress } from '../data/WallProgress';

type Block = 'wardrobe' | 'rewind' | 'relics' | 'shop' | 'settings' | 'crew' | 'wheel' | 'ad' | 'purchase';

/**
 * The interstitials: as a window over the wall is closed (its OK, its X; never as one opens: an ad over a window looks like
 * it cut into play, which YouTube doesn't allow), and at the natural breaks (a boss beaten, a rewind done). No cooldown of
 * the game's own: the platform decides how often one really plays.
 */
/** On CrazyGames (its builds: crazygames, crazygames-no-ads). */
const CRAZY = String(import.meta.env.VITE_PLATFORM ?? '').startsWith('crazygames');

/** (On CrazyGames never as a window closes: its rules forbid ads on navigation (menu, settings, shop) buttons.) */
export const INTERSTITIALS = { onClose: !CRAZY, onBoss: true };

/** The walls of the game's content (its last unlock: wall 100): how far through it the best wall is, for the platform. */
const CONTENT_WALLS = 100;
/** A video's reward is saved this long after it's watched (once its show has given it). */
const REWARD_SAVE_MS = 2500;

/**
 * The videos: 'on' (rewarded ads work), 'free' (a build without ads, e.g. local: the video's offers are given for nothing),
 * 'off' (no ads to be had where they should be: an ad blocker, ads disabled, CrazyGames' no-ads build): offers that are only
 * a video aren't made, and those that were free without ads stay free, so no button is there that does nothing.
 */
export type Videos = 'on' | 'free' | 'off';
let blocked = false;

/** What's been asked of the platform this session (the debug panel's checks: happytime only on a rewind, and so on). */
export const SDK_CALLS = { happytime: 0, midgame: 0, rewarded: 0 };

const blocks = new Set<Block>();
let begun = false;
let active = false;
let interstitialsReady = true;
let videoLoading = false;
let videoNoticeUntil = 0;
/** Ads on now. */
let ads = 0;

function refresh(): void {
    const on = begun && [...blocks].every((block) => block === 'purchase');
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
    // (The world holds still from the request; it's quiet only once the ad's really on, where the platform says so.)
    const platform = PlatformHandler.instance.platform;
    if (platform.reportsAdStart) platform.onAdStarted = () => WallAudio.hush(true);
    else WallAudio.hush(true);
    try {
        return await show();
    } catch (error) {
        console.warn('[Gameplay] an ad failed', error);
        // (Ads won't come at all here: the video offers go, not left to do nothing.)
        const code = (error as { code?: string } | undefined)?.code;
        if (code === 'adsDisabled' || code === 'adblock') blocked = true;
        return failed;
    } finally {
        ads--;
        if (ads === 0) {
            platform.onAdStarted = undefined;
            blocks.delete('ad');
            WallAudio.hush(false);
            refresh();
        }
    }
}

export const Gameplay = {
    get videoStatus(): 'loading' | 'unavailable' | 'idle' {
        return videoLoading ? 'loading' : Date.now() < videoNoticeUntil ? 'unavailable' : 'idle';
    },
    setInterstitialsReady(ready: boolean): void {
        interstitialsReady = ready;
    },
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
    setBlocked(what: Block, on: boolean, showBreak = true): void {
        // (A window closed: a break, asked before it's let go, so play isn't started only to be stopped.)
        if (!on && showBreak && what !== 'ad' && what !== 'purchase' && blocks.has(what) && INTERSTITIALS.onClose) void Gameplay.commercialBreak();
        if (on) blocks.add(what);
        else blocks.delete(what);
        refresh();
    },

    /** A natural break: an ad, if the platform thinks so. */
    async commercialBreak(): Promise<void> {
        // (A build without ads, e.g. crazygames-no-ads: never one.)
        // (NO ADS, bought: never one either.)
        if (!PlatformHandler.ENABLE_VIDEO_ADS || !interstitialsReady || WallProgress.noAds || blocks.has('purchase') || ads > 0) return;
        SDK_CALLS.midgame++;
        await ad(() => PlatformHandler.instance.platform.showCommercialBreak(), false);
    },

    /** A big moment (a rewind): the platform may celebrate it (CrazyGames' happytime; kept rare, as it asks). */
    happyTime(): void {
        SDK_CALLS.happytime++;
        void PlatformHandler.instance.platformIfReady?.happyTime?.();
    },

    /** The videos now: on, free (no ads in this build) or off (none to be had). */
    get videos(): Videos {
        if (blocked) return 'off';
        if (!PlatformHandler.ENABLE_VIDEO_ADS) return CRAZY ? 'off' : 'free';
        return 'on';
    },

    /** Once at the start: an ad blocker in the way means no video offers (CrazyGames: not to leave buttons doing nothing). */
    async checkAds(): Promise<void> {
        try {
            if (await PlatformHandler.instance.platformIfReady?.hasAdblock?.()) blocked = true;
        } catch {
            // (Unknown: the videos stay; a failed one says so then.)
        }
    },

    /** How far through the game (the best wall of the content's 100) and what's on now, for the platform's reports. */
    report(): void {
        const platform = PlatformHandler.instance.platformIfReady;
        if (!platform) return;
        platform.reportProgress?.(Math.min(CONTENT_WALLS, WallProgress.best) / CONTENT_WALLS * 100);
        platform.setGameContext?.({ wall: WallProgress.wall, best: WallProgress.best, rewinds: WallProgress.rewinds, gems: WallProgress.gems });
    },

    /** A rewarded video; whether it was watched. (A build without ads: it counts as watched; no ads to be had: never.) */
    async watchVideo(): Promise<boolean> {
        const videos = Gameplay.videos;
        if (videos === 'free') return true;
        if (videos === 'off' || blocks.has('purchase') || ads > 0) {
            videoNoticeUntil = Date.now() + 2500;
            return false;
        }
        videoLoading = true;
        videoNoticeUntil = 0;
        SDK_CALLS.rewarded++;
        try {
            const watched = await ad(async () => (await PlatformHandler.instance.platform.showRewardedVideo()) !== false, false);
            if (!watched) videoNoticeUntil = Date.now() + 2500;
            // (A reward had is a milestone: saved as soon as it's been given, which some do after a short show.)
            else window.setTimeout(() => WallProgress.saveNow(), REWARD_SAVE_MS);
            return watched;
        } finally {
            videoLoading = false;
        }
    },
};
