// CLEAN: run a car-cleaning place. A dirty car drives in; scrub it clean with the sponge; it drives off shining, the next
// comes in (see README.md).

import { Game } from 'core/Game';
import HtmlLoader from 'core/loader/HtmlLoader';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { SaveStorage } from 'core/platforms/SaveStorage';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import SetupThree from 'core/scene/SetupThree';
import { AdaptiveResolution, PHONE_START } from 'core/scene/AdaptiveResolution';
import { CheapLights } from 'core/scene/CheapLights';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import * as PIXI from 'pixi.js';

import loaderConfig from './loader.config';
import platformConfig from './platforms.config.json';
import { CleanAudio } from './game/audio/CleanAudio';
import { CleanProgress } from './game/data/CleanProgress';
import { MyCars } from './game/data/MyCars';
import { CarCollection } from './game/data/CarCollection';
import RaceScene from './game/scenes/RaceScene';
import CleanScene, { GARAGE } from './game/scenes/CleanScene';
import { SceneSwap } from './game/scenes/SceneSwap';
import { RaceProgress } from './game/data/RaceProgress';
import { CleanAnalytics } from './game/analytics/CleanAnalytics';

type PlatformConfigEntry = { gameId?: string; enableAds?: boolean; folderPath?: string };

const FONTS = ['Baloo2-ExtraBold'];
/** The longest the loading screen waits for the first car (the garage's there without it). */
const MAX_SCENE_WAIT_MS = 8000;

export default class CleanGame extends Game {
    private gameContainer = new PIXI.Container();
    private sceneManager!: SceneSwap;
    private loaderScene: HtmlLoader;

    public constructor() {
        super({ resolution: Math.min(2, devicePixelRatio), backgroundAlpha: 0 }, false);
        this.loaderScene = new HtmlLoader(loaderConfig);
        PIXI.Ticker.shared.maxFPS = 60;
        this.folderPath = 'race';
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
            await PlatformHandler.instance.initialize(await getPlatformInstance(platformName));
            await SaveStorage.load([...CleanProgress.saveKeys, ...CleanAudio.saveKeys, ...MyCars.saveKeys, ...CarCollection.saveKeys, ...RaceProgress.saveKeys]);
            CleanProgress.begin();
            RaceProgress.begin();
            MyCars.begin();
            CarCollection.begin();
            CleanAudio.initialize(this.folderPath);
            PlatformHandler.instance.platform.startLoad();
            this.stageContainer.addChild(this.gameContainer);
            this.sceneManager = new SceneSwap(this, this.gameContainer);
            await Promise.all([
                ...FONTS.map(async (family) => {
                    const face = new FontFace(family, `url(./${this.folderPath}/fonts/${family}.woff2) format('woff2')`);
                    document.fonts.add(await face.load());
                }),
                PIXI.Assets.load(`${this.folderPath}/images/ui.webp.json`),
            ]);
            DebugOverlay.instance.initialize(Boolean(Game.debugParams.dev || Game.debugParams.debug), 'race');
            // Phones: lighting without shine, and a resolution that starts lower and climbs if it can.
            const phone = !!window.matchMedia?.('(pointer: coarse)').matches;
            SetupThree.OPAQUE = true;
            if (phone) CheapLights.install();
            SetupThree.adaptive ??= new AdaptiveResolution(phone ? PHONE_START : 0);
            // The race, and its garage (the car wash's scene, no dirt: paint and details on the player's car).
            const scene = new RaceScene(this);
            const garage = new CleanScene(this);
            this.sceneManager.add('race', scene);
            this.sceneManager.add('garage', garage);
            GARAGE.on = true;
            let garageBuilt = false;
            scene.onGarage = () => {
                GARAGE.vehicle = RaceProgress.vehicle;
                GARAGE.style = RaceProgress.style;
                this.sceneManager.show('garage');
                // (Built just now, it brought the car in itself; after that, the car's brought in again each visit.)
                if (garageBuilt) garage.openGarage();
                garageBuilt = true;
            };
            GARAGE.onRace = (vehicle, style) => {
                RaceProgress.setCar(vehicle, style);
                this.sceneManager.show('race');
                scene.fromGarage();
            };
            this.sceneManager.show('race');
            this.sceneManager.resize();
            await Promise.race([scene.ready, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
            PlatformHandler.instance.platform.loadFinished();
            this.loaderScene.hide();
            CleanAnalytics.loaded(performance.now() / 1000);
            // (The sounds after the first screen: nothing in its way.)
            CleanAudio.loadInBackground();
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
        super.onResize();
        this.sceneManager?.resize();
    }
}

new CleanGame();
