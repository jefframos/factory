// WALLBREAK: punch a wall to pieces, one after another (see README.md and wallbreak-design-readme.md).

import { DebugOverlay } from 'core/debug/DebugOverlay';
import { Game } from 'core/Game';
import HtmlLoader from 'core/loader/HtmlLoader';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import PlatformHandler, { type AdMobConfig, type ByteBrewConfig, type IapConfig } from 'core/platforms/PlatformHandler';
import { SaveStorage } from 'core/platforms/SaveStorage';
import { AdaptiveResolution, PHONE_START } from 'core/scene/AdaptiveResolution';
import { CheapLights } from 'core/scene/CheapLights';
import { SceneManager } from 'core/scene/SceneManager';
import SetupThree from 'core/scene/SetupThree';
import * as PIXI from 'pixi.js';
import { restoreShop, SHOP_ART } from './game/ui/Shop';
import { WHEEL_MINI_ART } from './game/ui/WallWheel';

import { Gameplay } from './game/ads/Gameplay';
import { WallAnalytics } from './game/analytics/WallAnalytics';
import { WallAudio } from './game/audio/WallAudio';
import { WallProgress } from './game/data/WallProgress';
import WallScene from './game/scenes/WallScene';
import loaderConfig from './loader.config';
import platformConfig from './platforms.config.json';

type PlatformConfigEntry = { gameId?: string; enableAds?: boolean; folderPath?: string; admob?: AdMobConfig; iap?: IapConfig; bytebrew?: ByteBrewConfig };

const FONTS = ['Baloo2-ExtraBold'];
/** The longest the loading screen waits for the hands (the wall's there without them). */
const MAX_SCENE_WAIT_MS = 8000;
/**
 * Landscape, the HUD's design is as tall as makes it this big on screen (`scale`: a design pixel, CSS pixels), from `least`
 * to `most` (upright's 1080): a Chromebook's 420 px or a phone's 290 are drawn bigger (not 1080 squeezed in), and the
 * layout spreads over the width that's then left (WallHud, Tray: their wide layout).
 */
const LANDSCAPE = { scale: 0.6, least: 600, most: 1080 };
/** The 3D's pixel ratio is never lowered under this for speed (CSS pixel: 1). */
const MIN_3D_RATIO = 0.9;

export default class WallGame extends Game {
    private gameContainer = new PIXI.Container();
    private sceneManager!: SceneManager;
    private loaderScene: HtmlLoader;

    public constructor() {
        super({ resolution: Math.min(2, devicePixelRatio), backgroundAlpha: 0 }, false);
        this.loaderScene = new HtmlLoader(loaderConfig);
        PIXI.Ticker.shared.maxFPS = 60;
        this.folderPath = 'wall';
        this.initialize();
    }

    protected async initialize(): Promise<void> {
        const platformName = import.meta.env.VITE_PLATFORM || 'local';
        const config = (platformConfig as Record<string, PlatformConfigEntry>)[platformName];
        this.folderPath = config?.folderPath || this.folderPath;
        try {
            this.setCanvasZIndex(8);
            PlatformHandler.GAME_ID = config?.gameId || '';
            PlatformHandler.ENABLE_VIDEO_ADS = config?.enableAds ?? true;
            PlatformHandler.ADMOB = config?.admob;
            PlatformHandler.IAP = config?.iap;
            PlatformHandler.BYTEBREW = config?.bytebrew;
            await PlatformHandler.instance.initialize(await getPlatformInstance(platformName));
            await SaveStorage.load([...WallProgress.saveKeys, ...WallAudio.saveKeys]);
            WallProgress.begin();
            // (One-time purchases the store says are had: marked, in the background.)
            void restoreShop();
            PlatformHandler.instance.platform.startLoad();
            WallAudio.initialize(this.folderPath);
            this.stageContainer.addChild(this.gameContainer);
            this.sceneManager = new SceneManager(this.gameContainer);
            // (None waits on another.)
            WallScene.preload();
            await Promise.all([
                ...FONTS.map(async (family) => {
                    const face = new FontFace(family, `url(./${this.folderPath}/fonts/${family}.woff2) format('woff2')`);
                    document.fonts.add(await face.load());
                }),
                PIXI.Assets.load(`${this.folderPath}/images/ui.webp.json`),
                PIXI.Assets.load(SHOP_ART),
                PIXI.Assets.load(Object.values(WHEEL_MINI_ART)),
            ]);
            DebugOverlay.instance.initialize(Boolean(Game.debugParams.dev || Game.debugParams.debug), 'wall');
            // Phones: lighting without shine, and a resolution that starts lower and climbs if it can.
            const phone = !!window.matchMedia?.('(pointer: coarse)').matches;
            SetupThree.OPAQUE = true;
            if (phone) CheapLights.install();
            SetupThree.adaptive ??= new AdaptiveResolution(phone ? PHONE_START : 0);
            // (Never under this pixel ratio for a slow device: lower, a 1x screen's wall and numbers blur past reading.)
            SetupThree.MIN_ADAPTIVE_RATIO = MIN_3D_RATIO;
            const scene = this.sceneManager.register<WallScene>('wall', WallScene, this);
            this.sceneManager.changeScene('wall');
            this.sceneManager.resize();
            await Promise.race([scene.ready, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
            PlatformHandler.instance.platform.loadFinished();
            // (The platform's told how far the player is and what's on; an ad blocker found means no video offers.)
            Gameplay.report();
            void Gameplay.checkAds();
            this.loaderScene.hide();
            // (The frames the loading slowed don't count against the device.)
            SetupThree.adaptive?.restart();
            WallAnalytics.loaded(performance.now() / 1000);
            // The sounds, behind it.
            WallAudio.loadInBackground();
        } catch (error) {
            console.error('Failed to start:', error);
        }
    }

    protected override update(delta: number): void {
        this.sceneManager?.update(delta);
    }

    protected override fixedUpdate(delta: number): void {
        this.sceneManager?.fixedUpdate(delta);
    }

    protected override onResize(): void {
        // (Landscape: a shorter design, so a short window draws the HUD bigger; see LANDSCAPE.)
        const { innerWidth: width, innerHeight: height } = window;
        Game.DESIGN_HEIGHT = width > height ? Math.round(Math.max(LANDSCAPE.least, Math.min(LANDSCAPE.most, height / LANDSCAPE.scale))) : LANDSCAPE.most;
        super.onResize();
        this.sceneManager?.resize();
    }
}

new WallGame();
