// RACE: an arcade racer down an endless road. Race five rivals to the flag, collect coins, nitro and boosts; between
// races, the garage (behind a roller door): upgrade the car's speed, acceleration, handling and weight, and paint it.

import { SynthAudio } from './game/audio/SynthAudio';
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
import { DoorTransition } from './game/ui/DoorTransition';
import { RaceAnalytics } from './game/analytics/RaceAnalytics';
import { Gameplay } from './game/data/Gameplay';
import { variationOf } from './game/data/RaceCars';
import { makePictures, VariationMaker } from './game/ui/VariationMaker';

type PlatformConfigEntry = { gameId?: string; enableAds?: boolean; folderPath?: string };

const FONTS = ['Baloo2-ExtraBold'];
/** The longest the loading screen waits for the first car (the garage's there without it). */
const MAX_SCENE_WAIT_MS = 8000;

export default class RaceGame extends Game {
    private gameContainer = new PIXI.Container();
    private sceneManager!: SceneSwap;
    private loaderScene: HtmlLoader;
    /** The garage door between the race and the garage (made once the HUD's pictures are loaded: its sign is one). */
    private door: DoorTransition | null = null;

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
            // (The music on a touch or a key, wherever: no browser plays any before one. Asked again, nothing new.)
            // (And the sound let out at once: the engine heard from the first race on.)
            for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
                window.addEventListener(type, () => {
                    // (The session begins on the first touch or key, wherever.)
                    RaceAnalytics.begin();
                    SynthAudio.unlock();
                    CleanAudio.startMusic();
                }, { capture: true });
            }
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
            const door = new DoorTransition();
            this.door = door;
            // (Over every layer of the UI, the popups' too: nothing a scene adds goes in front of it.)
            this.overlayContainer.addChild(door);
            // (Each way through the garage door: it comes down, the other scene's made ready behind it, it goes up.)
            scene.onGarage = () => void door.play(async () => {
                // (The garage: not gameplay.)
                Gameplay.setBlocked('garage', true);
                RaceAnalytics.step('garage');
                // (In from a race: the cars first.)
                GARAGE.tab = 'cars';
                GARAGE.vehicle = RaceProgress.vehicle;
                GARAGE.car = RaceProgress.car;
                GARAGE.style = RaceProgress.style;
                this.sceneManager.show('garage');
                SynthAudio.setTrack('garage');
                await garage.openGarage();
            });
            // (Off to race: an ad break first, if the platform wants one (a natural break between races).)
            GARAGE.onRace = (vehicle, style) => void Gameplay.commercialBreak().then(() => door.play(async () => {
                Gameplay.setBlocked('garage', false);
                RaceProgress.setCar(vehicle, style);
                this.sceneManager.show('race');
                SynthAudio.setTrack('race');
                await scene.fromGarage();
            }));
            // The variation maker (opened by the editor: `?variation=<car>`): the garage with that car, nothing else.
            const editor = String(Game.debugParams.editor ?? 'http://localhost:4740');
            // The picture maker (opened by the editor: `?pictures=missing|all`): every variation's picture, in the garage.
            if (Game.debugParams.pictures) {
                GARAGE.tab = 'paint';
                GARAGE.onRace = () => undefined;
                this.sceneManager.show('garage');
                this.sceneManager.resize();
                PlatformHandler.instance.platform.loadFinished();
                this.loaderScene.hide();
                await makePictures(garage, editor, String(Game.debugParams.pictures));
                return;
            }
            const making = Game.debugParams.variation;
            if (making) {
                const car = String(making);
                const id = Game.debugParams.id !== undefined ? String(Game.debugParams.id) : null;
                const made = id ? variationOf(car, id) : undefined;
                GARAGE.vehicle = car;
                GARAGE.style = made?.style ?? null;
                GARAGE.tab = 'paint';
                // (No race from here: the look's saved to the editor.)
                GARAGE.onRace = () => undefined;
                this.sceneManager.show('garage');
                this.sceneManager.resize();
                await garage.openGarage();
                new VariationMaker(garage, car, made ? made.id : null, made?.name ?? '', editor);
                PlatformHandler.instance.platform.loadFinished();
                this.loaderScene.hide();
                return;
            }
            // (?garage=1: straight into the garage, the player's car in it; its flag goes racing as ever.)
            if (Game.debugParams.garage) {
                SynthAudio.prepare('garage');
                Gameplay.setBlocked('garage', true);
                SynthAudio.setTrack('garage');
                GARAGE.vehicle = RaceProgress.vehicle;
                GARAGE.car = RaceProgress.car;
                GARAGE.style = RaceProgress.style;
                this.sceneManager.show('garage');
                this.sceneManager.resize();
                await garage.openGarage();
                PlatformHandler.instance.platform.loadFinished();
                this.loaderScene.hide();
                CleanAudio.loadInBackground();
                return;
            }
            this.sceneManager.show('race');
            this.sceneManager.resize();
            await Promise.race([scene.ready, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
            PlatformHandler.instance.platform.loadFinished();
            this.loaderScene.hide();
            RaceAnalytics.loaded(performance.now() / 1000);
            // (The music made off line once the race is up (not in the loading's way): ready by the time the start's tapped.)
            SynthAudio.prepare('race');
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
        this.door?.resize();
    }
}

new RaceGame();
