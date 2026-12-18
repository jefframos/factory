// export interface IPlatformConnection {
//     isGameplayActive: boolean;
//     startLoadSDK(): Promise<void>;
//     startLoad(): Promise<void>;
//     loadFinished(): Promise<void>;
//     initialize(): Promise<void>;
//     showCommercialBreak(): Promise<void>;
//     showRewardedVideo(): Promise<void>;
//     setPlayerScore(score: number): Promise<void>;
//     getLeaderboard(): Promise<void>;
//     getFriends(): Promise<void>;
//     gameplayStart(): Promise<void>;
//     gameplayStop(): Promise<void>;
//     showBanner(type: any): Promise<void>;
//     hideBanner(): Promise<void>;
//     happyTime(): Promise<void>;
//     setItem(key: string, value: string): Promise<void>;
//     getItem(key: string): Promise<string | null>;
//     removeItem(key: string): Promise<void>;
// }

export interface IPlatformConnection {
    isGameplayActive: boolean;

    startLoadSDK(): Promise<void>;
    startLoad(): Promise<void>;

    firstFrameReady(): Promise<void>;
    loadFinished(): Promise<void>;

    initialize(): Promise<void>;

    showCommercialBreak(): Promise<void | boolean>;
    showRewardedVideo(rewardId?: string): Promise<boolean>;

    setPlayerScore(score: number): Promise<void>;

    gameplayStart(): Promise<void>;
    gameplayStop(): Promise<void>;

    showBanner(type?: any): Promise<void>;
    hideBanner(): Promise<void>;

    happyTime(): Promise<void>;

    setItem(key: string, value: string): Promise<void>;
    getItem(key: string): Promise<string | null>;
    removeItem(key: string): Promise<void>;
    /**
     * Its storage is the only one: SaveStorage never falls back to the browser's localStorage, nor moves a save from it
     * (CrazyGames with its SDK up: the Data Module only, as it asks, so no save is ever mixed between the two).
     */
    readonly ownStorageOnly?: boolean;

    getLanguage?(): Promise<string>;

    /**
     * Set by the game: called the moment an ad really starts playing (after its request, which may come to nothing). A
     * platform that calls it lets the game mute then, as CrazyGames asks, rather than at the request; one that never does
     * leaves `reportsAdStart` unset, and the game mutes at the request as before.
     */
    onAdStarted?: () => void;
    /** This platform calls onAdStarted. */
    readonly reportsAdStart?: boolean;
    /** Whether an ad blocker is in the way (CrazyGames: SDK.ad.hasAdblock). */
    hasAdblock?(): Promise<boolean>;
    /** How far through the game the player is, 0-100; 100 only at a real end (CrazyGames: game.reportGameCompletedPercentage). */
    reportProgress?(percent: number): void;
    /** What's going on in the game, sent with the player's feedback reports (CrazyGames: game.setGameContext); undefined clears it. */
    setGameContext?(context: Record<string, string | number | boolean> | undefined): void;

    /**
     * Sends one analytics event — (category, what, action), e.g. ('level', '1', 'start'). Only
     * ever called through PlatformHandler.measure(), which has already cleaned the values (see
     * its own doc). Optional: a platform without an analytics API just doesn't implement it.
     */
    measure?(category: string, what: string, action: string): void;

    /** Real account display name from the platform's own SDK, when it exposes one (e.g. a logged-in CrazyGames user) — null/undefined if unavailable or the user isn't logged in. Not every platform can supply this (Poki and GameDistribution don't expose player identity), so this stays optional; callers should fall back to a locally saved or randomly generated name. */
    getPlayerName?(): Promise<string | null>;

    onPause?(callback: () => void): void;
    onResume?(callback: () => void): void;
    onAudioChanged?(callback: (enabled: boolean) => void): void;

    // ---- In-app purchases: only where the platform has them (the phone app, CrazyGames when it's let in, the mock with
    // ?shop=1). A platform without them leaves these out, and a game shows no shop (Poki, YouTube, GameDistribution, GamePix).

    /** Purchases can be made now (the platform has them, and e.g. the player's signed in). */
    canBuy?(): boolean;
    /** Each product's price as the store says it (local currency); one it doesn't know is left out (the game's own then). */
    productPrices?(ids: string[]): Promise<Record<string, string>>;
    /** Buys one: true once it's paid for (false: cancelled or failed). The game grants it. */
    purchase?(id: string): Promise<boolean>;
    getEntitlements?(): Promise<string[]>;
    onEntitlementsChanged?(callback: (ids: string[]) => void): void;
    /** The ads are mocked now, by choice (the phone app's settings: faster to test); setAdsMocked switches it. */
    adsMocked?(): boolean;
    setAdsMocked?(mocked: boolean): void;
    canTestMonetization?(): boolean;
    testAd?(kind: 'interstitial' | 'rewarded'): Promise<boolean>;
    /** The platform's recent status lines (e.g. the phone app's AdMob: started, loaded, failed with its code), for a settings console. */
    diagnostics?(): string[];
    appVersion?(): Promise<{ version: string; build: string } | null>;
    /** What's owned for good, by id (a reinstall, another device): the game marks those of its one-time products as had. */
    restorePurchases?(): Promise<string[]>;

    /**
     * Whether Game.ts is allowed to use the web Page Visibility API
     * (document.hidden/visibilitychange) to pause/resume the ticker.
     * Defaults to true (undefined) for every existing platform — only
     * YouTube sets this to false, since YouTube certification requires
     * pause/resume to come exclusively from ytgame.system.onPause/onResume.
     */
    usesPageVisibilityApi?: boolean;
}