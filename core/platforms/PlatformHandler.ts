import { Signal } from "signals";
import SoundManager from "core/audio/SoundManager";
import { DevGuiManager } from "core/utils/DevGuiManager";
import { IPlatformConnection } from "./IPlatformConnection";
import { PauseBlocker } from "./PauseBlocker";

/**
 * An analytics event's action. Any string works; these carry special meaning (Poki's game events,
 * https://developers.poki.com/guide/game-events):
 *   - 'start' / 'complete' / 'fail': a progression funnel (level, tutorial, quest). Send 'start',
 *     then exactly ONE of 'complete' or 'fail' per attempt, never both.
 *   - 'visible' / 'interact': a UI element (a shop button, a rewarded-ad offer) was shown / used.
 *     Send them as pairs for the same (category, what).
 * Anything else is a one-off custom event, e.g. ('difficulty', 'hard', 'selected').
 */
export type AnalyticsAction = 'start' | 'complete' | 'fail' | 'visible' | 'interact' | (string & {});

/** Characters Poki reserves (`/` for event paths, `^` to join the three values) — replaced in every value. */
const RESERVED_ANALYTICS_CHARS = /[/^]/g;
/** The AdMob ad units of a phone build (empty: that kind of ad is mocked), and whether to ask for test ads. */
export interface AdMobConfig {
    appId?: string;
    interstitial?: string;
    rewarded?: string;
    test?: boolean;
}

/**
 * The phone app's purchases, through RevenueCat (both empty: mocked purchases, to try the shop).
 * - `revenuecat`: the Google Play public key (goog_…), for release builds (the AAB): real Play Billing.
 * - `revenuecatTest`: the Test Store key (test_…), for debug builds (run / APK): RevenueCat's own purchase sheet with
 *   success / fail / cancel, no Play account needed. Never in a release build: the SDK crashes the app on one there.
 */
export interface IapConfig {
    revenuecat?: string;
    revenuecatTest?: string;
}

/**
 * ByteBrew analytics (core/analytics/ByteBrewAnalytics: CrazyGames' analytics partner), from platforms.config.json `bytebrew`:
 * the web app's keys from ByteBrew's dashboard (Game Settings, "Web app keys"). Either left empty: off.
 * - `appId`, `sdkKey`: the two keys.
 * - `version`: the game's version as ByteBrew shows it (default 1.0.0).
 */
export interface ByteBrewConfig {
    appId: string;
    sdkKey: string;
    version?: string;
}

/** Poki refuses an event with more numbers than this across category, what and action. */
const MAX_NUMBERS = 2;

export default class PlatformHandler {
    public static ENABLE_VIDEO_ADS = true;
    public static GAME_ID = "YOUR_GAME_ID_HERE";
    /** The phone app's AdMob ad units (platforms.config.json `admob`): a kind left empty is mocked (CapacitorPlatform). */
    public static ADMOB: AdMobConfig | undefined;
    /** The phone app's purchases (platforms.config.json `iap`): with no store key set, they're mocked (CapacitorPlatform). */
    public static IAP: IapConfig | undefined;
    /** ByteBrew's keys (platforms.config.json `bytebrew`): empty, it's off (CrazyGamesPlatform starts it when they're set). */
    public static BYTEBREW: ByteBrewConfig | undefined;
    /**
     * The phone's back button (CapacitorPlatform): the game closes what's open over it and says true; false (or none set)
     * and the app goes to the background.
     */
    public static backButton: (() => boolean) | null = null;
    public isGameplayActive = false;

    public readonly onPause: Signal = new Signal();
    public readonly onResume: Signal = new Signal();

    private static _instance: PlatformHandler;

    private constructor() { }

    public static get instance(): PlatformHandler {
        if (!PlatformHandler._instance) {
            PlatformHandler._instance = new PlatformHandler();
        }
        return PlatformHandler._instance;
    }

    private _platform?: IPlatformConnection;
    public get platform(): IPlatformConnection {
        if (!this._platform) throw new Error('PlatformHandler must be initialized before accessing its platform');
        return this._platform;
    }
    /** The platform if it's set up yet, else undefined (for code that may run before initialize(), as Game's constructor). */
    public get platformIfReady(): IPlatformConnection | undefined {
        return this._platform;
    }
    public set platform(value: IPlatformConnection) {
        this._platform = value;
    }

    /** Blocks all input while the platform has the game paused (not a game's own pause menu). */
    public readonly pauseBlocker = new PauseBlocker();

    public async initialize(platform: IPlatformConnection): Promise<void> {
        this.platform = platform;

        this.pauseBlocker.install();
        this.onPause.add(() => this.pauseBlocker.block());
        this.onResume.add(() => this.pauseBlocker.unblock());

        await this.platform.initialize();

        await this.platform?.onPause?.(() => {
            console.log("GAME PAUSED");
            this.onPause.dispatch();
        });

        await this.platform?.onResume?.(() => {
            console.log("GAME RESUMED");
            this.onResume.dispatch();
        });

        await this.platform?.onAudioChanged?.((enabled) => {
            console.log("AUDIO ENABLED", enabled);

            // Platform mute (e.g. YouTube's own mute button) must always win
            // over the in-game toggle — setPlatformMuted keeps it as a
            // separate flag ANDed against the player's own preference,
            // rather than sharing setMuted's single Howler.mute() call (see
            // SoundManager's own docs — that used to let the in-game toggle
            // undo a platform mute).
            SoundManager.instance.setPlatformMuted(!enabled);
        });
    }

    /**
     * Sends a game analytics event to the current platform (Poki: PokiSDK.measure()) — e.g.
     * measure('level', 3, 'start'), measure('tutorial', 'fill-shelf', 'complete'),
     * measure('button', 'shop', 'visible'). See AnalyticsAction for the special actions.
     *
     * Use stable values that stay comparable across versions (ids, not display text). Call it at
     * the exact moment the thing happens. Ads are already tracked by the platform's own ad calls,
     * so only measure the in-game offer that leads to one, not the ad itself.
     *
     * Safe to call anytime: values are trimmed, `/` and `^` become `-`, a third number is joined to what's before it, an event with an empty
     * value is dropped, it's a no-op before initialize() or on a platform without analytics, and
     * a throwing SDK is caught — analytics never breaks gameplay.
     */
    public measure(category: string, what: string | number, action: AnalyticsAction): void {
        const values = [category, what, action].map(value => String(value).trim().replace(RESERVED_ANALYTICS_CHARS, '-'));
        if (values.some(value => value.length === 0)) {
            console.warn('[Analytics] dropped an event with an empty value:', category, what, action);
            return;
        }
        // Poki takes at most MAX_NUMBERS numbers across the three (each part between dashes that's only digits counts): the rest
        // are joined to the word before them, so the event still goes and still reads ("05-30-45" -> "05-30to45").
        let numbers = 0;
        for (let v = 0; v < values.length; v++) {
            values[v] = values[v].split('-').reduce((parts: string[], part) => {
                if (/^\d+$/.test(part) && ++numbers > MAX_NUMBERS && parts.length) parts[parts.length - 1] += `to${part}`;
                else parts.push(part);
                return parts;
            }, []).join('-');
        }
        const [cleanCategory, cleanWhat, cleanAction] = values;
        try {
            this._platform?.measure?.(cleanCategory, cleanWhat, cleanAction);
        } catch (e) {
            console.warn('[Analytics] platform measure() failed', e);
        }
    }

    /**
     * Dev-only "Pause Game" toggle that dispatches this same onPause/onResume signal every
     * scene already listens to for a REAL platform pause (see MergeScene.ts/IslandViewScene.ts's
     * identical PlatformHandler.instance.onPause/onResume wiring) — lets any game's own dev build
     * exercise that pause flow on demand, without waiting on an actual platform SDK callback (most
     * platform wrappers here don't implement onPause/onResume at all yet — see
     * IPlatformConnection's own doc).
     *
     * Call this AFTER DevGuiManager.instance.initialize(Game.debugParams.dev) in each game's
     * index.ts — DevGuiManager.addToggle() is a same-tick no-op if the GUI hasn't been built yet
     * (see DevGuiManager.ts), and initialize() runs well before that point in every game's own
     * startup sequence.
     */
    public setupDevPauseToggle(): void {
        DevGuiManager.instance.addToggle('Pause Game', false, (paused) => {
            if (paused) {
                this.onPause.dispatch();
            } else {
                this.onResume.dispatch();
            }
        }, 'Platform');
    }

}