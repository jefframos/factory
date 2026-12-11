// UFO: fly a saucer over a town and eat it, growing as you go (see README.md).

import SoundManager from 'core/audio/SoundManager';
import { Game } from 'core/Game';
import HtmlLoader from 'core/loader/HtmlLoader';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { SaveStorage } from 'core/platforms/SaveStorage';
import { getPlatformInstance } from 'core/platforms/PlatformFactory';
import { COLOR_GRADE, ColorGrade } from 'core/scene/ColorGrade';
import { SceneManager } from 'core/scene/SceneManager';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import * as PIXI from 'pixi.js';

import loaderConfig from './loader.config';
import platformConfig from './platforms.config.json';
import { UfoAudio } from './game/audio/UfoAudio';
import HomeScene from './game/scenes/HomeScene';
import UfoScene, { Travel } from './game/scenes/UfoScene';
import { UfoProgress } from './game/data/UfoProgress';
import { competitionName, currentMission, currentMissionIndex, goToArena, goToCompetition, goToMission, goToTutorial, hasLevel, levelInAddress, levelTitle } from './game/data/UfoConfig';
import { arenaById } from './game/data/Versus';
import { RadialTransition } from './game/ui/RadialTransition';

type PlatformConfigEntry = { gameId?: string; enableAds?: boolean; folderPath?: string };

const FONTS = ['Baloo2-ExtraBold'];
/** The longest the loading screen waits for the town's models (a stuck load still lets the player in). */
const MAX_SCENE_WAIT_MS = 20000;
/** Minimum time between two interstitials (ms). */
const INTERSTITIAL_GAP_MS = 60000;

export default class UfoGame extends Game {
    private gameContainer = new PIXI.Container();
    private sceneManager!: SceneManager;
    private loaderScene: HtmlLoader;
    private scenes = 0;
    /** A transition to another level is under way (a second tap doesn't start another). */
    private travelling = false;
    private lastInterstitial = 0;

    public constructor() {
        super({ resolution: Math.min(2, devicePixelRatio), backgroundAlpha: 0 }, false);
        ColorGrade.install();
        this.loaderScene = new HtmlLoader(loaderConfig);
        PIXI.Ticker.shared.maxFPS = 60;
        this.folderPath = 'ufo';
        SoundManager.STORAGE_ID = 'ufo.';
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
            // The save, from the platform's own storage, before anything's built on it.
            await SaveStorage.load(UfoProgress.saveKeys);
            UfoProgress.begin();
            PlatformHandler.instance.platform.startLoad();
            UfoAudio.initialize(this.folderPath);
            this.stageContainer.addChild(this.gameContainer);
            this.sceneManager = new SceneManager(this.gameContainer);
            await Promise.all(FONTS.map(async (family) => {
                const face = new FontFace(family, `url(./${this.folderPath}/fonts/${family}.woff2) format('woff2')`);
                document.fonts.add(await face.load());
            }));
            await PIXI.Assets.load(`${this.folderPath}/images/ui.webp.json`);
            DebugOverlay.instance.initialize(Boolean(Game.debugParams.dev || Game.debugParams.debug), 'ufo');
            DebugOverlay.instance.panel('Look', { id: 'ufo.look', persist: false }).slider(COLOR_GRADE.vibrance, 'value', 0, 1.2, 0.05, 'Vibrance');
            // A new player: the tutorial, then straight on into the first level; the main screen once that's won.
            const playFirst = levelInAddress() || !UfoProgress.tutorialDone || UfoProgress.levelsWon === 0;
            if (!levelInAddress() && !UfoProgress.tutorialDone) goToTutorial();
            else if (!levelInAddress() && UfoProgress.levelsWon === 0) goToMission(currentMissionIndex());
            const scene = playFirst ? this.buildScene() : this.buildHome();
            await Promise.race([scene.ready, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
            // The town's drawn: the first frame's up (YouTube's own loading cover comes off for the intro)...
            await PlatformHandler.instance.platform.firstFrameReady();
            this.loaderScene.hide();
            // ...but it's only "ready" once it can be played: the intro's camera down and control given (YouTube cert:
            // no gameReady while nothing on screen can be interacted with), or the main screen's buttons up.
            await Promise.race([scene.playable, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
            PlatformHandler.instance.platform.loadFinished();
        } catch (error) {
            console.error('Failed to start:', error);
        }
    }

    /** A fresh scene (the old one torn down): at boot, and on to the next level (behind the transition). */
    private buildScene(): UfoScene {
        const key = `ufo-${this.scenes++}`;
        const scene = this.sceneManager.register<UfoScene>(key, UfoScene, this, (travel: Travel) => void this.nextLevel(travel));
        this.sceneManager.changeScene(key);
        this.sceneManager.resize();
        return scene;
    }

    /** The main screen. */
    private buildHome(): HomeScene {
        const key = `ufo-${this.scenes++}`;
        const scene = this.sceneManager.register<HomeScene>(key, HomeScene, this,
            () => {
                const mission = currentMission();
                void this.nextLevel({ title: mission?.name ?? '', subtitle: mission ? levelTitle(mission.level).toUpperCase() : '', apply: () => undefined });
            },
            () => void this.nextLevel({ title: competitionName(), subtitle: 'COMPETITION', apply: () => goToCompetition() }),
            (id: string) => {
                // A versus match in arena `id` (its players already found: Versus.setMatchPlayers).
                const arena = arenaById(id);
                if (!arena) return;
                void this.nextLevel({ title: 'VERSUS', subtitle: arena.name.toUpperCase(), apply: () => goToArena(id, hasLevel(arena.level) ? arena.level : 'town') });
            });
        this.sceneManager.changeScene(key);
        this.sceneManager.resize();
        return scene;
    }

    /** The screen covers over, showing where it's going; the next level's built behind that; the cover opens on it. */
    private async nextLevel(travel: Travel): Promise<void> {
        if (this.travelling) return;
        this.travelling = true;
        UfoAudio.whoosh();
        const transition = new RadialTransition(this);
        await transition.cover(travel.title.toUpperCase(), travel.subtitle);
        await this.interstitial();
        travel.apply();
        const scene = travel.home ? this.buildHome() : this.buildScene();
        await Promise.race([scene.ready, new Promise((resolve) => window.setTimeout(resolve, MAX_SCENE_WAIT_MS))]);
        await transition.reveal();
        transition.destroy();
        this.travelling = false;
    }

    /**
     * An interstitial ad while the travel cover hides the screen (next level, back to the menu, into a match). Spaced by
     * INTERSTITIAL_GAP_MS so menu → level right after level → menu doesn't play two back to back; the platform may still
     * skip one on its own frequency rules.
     */
    private async interstitial(): Promise<void> {
        if (!PlatformHandler.ENABLE_VIDEO_ADS) return;
        const now = Date.now();
        if (now - this.lastInterstitial < INTERSTITIAL_GAP_MS) return;
        this.lastInterstitial = now;
        try {
            await PlatformHandler.instance.platform.showCommercialBreak();
        } catch (e) {
            console.warn('[Ads] commercial break failed', e);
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

new UfoGame();
