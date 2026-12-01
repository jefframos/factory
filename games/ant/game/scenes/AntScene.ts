// AntScene.ts
//
// Ant's one scene: the board seen from above, laid out like the reference (Layout.ts): the picture (PictureView) on its
// tray across the top, the anthill with its wooden lid under it, the SLOT_COUNT slots, then the tile columns
// (TileRack). Tapping a column's front tile slides it onto a free slot; from there its ants (AntSwarm), one per number
// on the tile, set off one after another, each to a pixel of the tile's colour that's exposed (Board: on the picture's
// outline, or next to one already taken), carry it back and drop it down the anthill. A tile whose colour has nothing
// exposed just waits in its slot — that's the puzzle: with every slot waiting on a colour the ants can't reach yet, the
// level is lost; with the picture gone, it's won (AntHud.celebrate).
//
// Ants walk in straight lines, turning at right angles: up from their slot to the tray's rim, along the rim (round its
// corners) to the side nearest their pixel, then in through the cells already eaten. Home, it's the reverse: out to the
// nearest border (straight down when the way down is clear), along the rim to its bottom, straight down to just above
// the anthill, across and in. They always go round the anthill and its lid on the way out.
//
// The deck — the tiles, their order, how many columns — is baked into the level (tools/solver.mjs, which also checks
// it can be cleared), so a level always plays the same; an old level file without one is dealt here (Board.dealDeck).
// An ant goes for the exposed pixel of its colour nearest its slot (no dice: the solver plays it the same way).
// The extra-slot power-up (AntHud, once a level) adds a sixth slot — also offered when a level is lost, to play on.
// The first time, the first level is a tutorial: the screen darkens all but the next tile to tap (in the dealt order,
// which always clears it), the hand points at it, and only it can be tapped.
// Obstacles (design.txt), put on the dealt tiles so the dealt order still clears the level: from level 8 some tiles are
// hidden (a ? until they reach the front), from level 12 some are locked (until enough tiles have been taken).
// Power-ups (the belt): the extra slot; shuffle mixes the tiles not taken yet; pick up puts a slot's tile back (tap
// it); vacuum takes every block of a colour off the picture, and its tiles with them (tap a block or a tile).
// Each new mechanic is explained the first time it turns up (INTRODUCTIONS: a card, then — a power-up — the hand on its
// button, and one to try if the player has none).
// From level 18 (then every third level) the board's split (design.txt's second nest): the picture stays whole, but its
// left and right halves each have their own anthill, slots and tile columns under them — a side's tiles' ants only take
// its half's pixels. Dealt as one (Board.dealSplit): the halves touch, so one side can wait on the other.

import * as THREE from 'three';
import { Game } from 'core/Game';
import { ThreeScene } from 'core/scene/ThreeScene';
import SetupThree from 'core/scene/SetupThree';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Board, Tile, dealDeck, dealSplit, hashString } from '../data/Board';
import { LEVELS, LevelData, pixelsOf, deckOf, SPLIT_LEVELS, HIDDEN_FROM, LOCKED_FROM, FIRST_SPLIT } from '../data/Levels';
import { AntSave } from '../data/AntSave';
import { Background, FREE_DROP_CHANCE, currentBackground, levelReward, levelTier } from '../data/Shop';
import { BOOSTERS, BoosterId } from '../ui/BoosterBelt';
import { TUNING } from '../data/Tuning';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import { PictureView, TRAY_TOP } from '../world/PictureView';
import { AntSwarm, Ant } from '../world/AntSwarm';
import { TileRack, RackTile, SLOT_COUNT } from '../world/TileRack';
import { LAYOUT } from '../world/Layout';
import { vivid } from '../world/Vivid';
import { AntHud } from '../ui/AntHud';
import * as PIXI from 'pixi.js';
import { iconSprite, label as kitLabel, roundButton } from '../ui/UiParts';
import { AntAudio } from '../audio/AntAudio';
import { RadialTransition } from '../ui/RadialTransition';
import { AntEvents } from '../data/AntEvents';
import { AntAds } from '../data/AntAds';
import PlatformHandler from 'core/platforms/PlatformHandler';

/** The floor's colour past its checker (the background in use's light colour; the page's own peach is index.html's). */
export const floorColor = (): THREE.Color => new THREE.Color(currentBackground().light);
/** Columns for an old level file without its own. */
const DEFAULT_COLUMNS = 4;
/** Split levels: from which, how often after, how small each half's rack is drawn, where its middle is (world x, either
 *  side), its slots and columns. */
const SPLIT = { scale: 0.8, x: 6.6, slots: 3, columns: 2 };
/** Which levels are split: levels/index.json's `split` (by level number: the pacing stays where it is when pictures move). */
const isSplit = (number: number): boolean => SPLIT_LEVELS.has(number);
/** x2 (the speed button) is free on this many first levels; after, a rewarded video turns it on (once a level). */
const SPEED_FREE_LEVELS = 5;

/** The end, when every tile's taken and every ant sent (just ants walking home): they speed up to this, over this long. */
const END_RUSH = { speed: 3, seconds: 0.6 };
/** Obstacles: from which level, and which dealt tiles (k: their place in the deal). Hidden: from the second row on,
 *  every HIDDEN.every-th; locked: from the third row on, every LOCKED.every-th, opening once all but a row's tiles
 *  before it in the deal have been taken. */
const HIDDEN = { level: HIDDEN_FROM, every: 3, offset: 1 };
const LOCKED = { level: LOCKED_FROM, every: 5, offset: 2 };
/** Each mechanic's first appearance: its level, what the card says, — a power-up — which one (it's pointed out), and
 *  `when`: at the level's start, or once a tile's in a slot (pick up needs one to pick). */
const INTRODUCTIONS: { level: number; key: string; booster?: BoosterId; name: string; text: string; when?: 'start' | 'slot' }[] = [
    { level: 3, key: 'slot', booster: 'slot', name: 'EXTRA SLOT', text: 'Every slot full? Tap this for a sixth one — once a level.' },
    { level: 4, key: 'shuffle', booster: 'shuffle', name: 'SHUFFLE', text: 'Mixes up every tile still waiting. Handy when the front row has nothing you can use.' },
    { level: 6, key: 'pickup', booster: 'pickup', name: 'HAMMER', text: 'Tap it, then a tile in a slot: it goes back to the rack, with the ants it hasn\'t sent.', when: 'slot' },
    { level: HIDDEN_FROM, key: 'hidden', name: 'HIDDEN TILES', text: 'Some tiles are face down. You\'ll see their colour when they reach the front row.' },
    { level: 9, key: 'vacuum', booster: 'vacuum', name: 'BOMB', text: 'Tap it, then a colour: every block of it comes off the picture, and its tiles go too.' },
    { level: LOCKED_FROM, key: 'locked', name: 'LOCKED TILES', text: 'A locked tile shows how many more tiles must go before it opens. Plan round it!' },
    { level: FIRST_SPLIT, key: 'split', name: 'SPLIT BOARD', text: 'Two anthills! Tiles on the left fetch only the left half\'s pixels, tiles on the right the right half\'s.' },
];

/** A 'slot' introduction waits this long after the tile's put in (it hops onto the slot first). */
const INTRO_AFTER_TAP_MS = 700;

/** What to tap, for a power-up waiting for its target. */
const BOOSTER_HINTS: Partial<Record<BoosterId, string>> = {
    pickup: 'Tap a tile in a slot\nto put it back',
    vacuum: 'Tap a colour\nto blow it all away',
};
/** The tutorial: how long it waits after a tap before pointing at the next tile, how big its hole is (x a tile), and
 *  what it says. */
const TUTORIAL = {
    wait: 0.9, hole: 0.85,
    first: 'Tap the tile!\nIts ants fetch pixels of its colour.', next: 'Now this one!', last: 'The last one!',
};
/** The block an ant carries is a whole pixel's (as it was). The ants themselves are the same size in every level
 *  (TUNING.antSize). */
const CARRIED = 1;
/** Camera: field of view, tilt from straight down, and how far below the screen's middle it looks (a tilted view
 *  squeezes the far end and stretches the near one: aiming lower keeps the board where the reference has it). */
const FOV = 26;
const TILT_DEG = 24;
const AIM_LOWER = 2.2;

/** One side of the board: its rack and slots, and the picture's columns its tiles' ants work (all, or a half). */
interface Side {
    rack: TileRack;
    slots: (SlotState | null)[];
    minX: number;
    maxX: number;
}

/** A tile in a slot: its ants still to send, and when the next leaves. */
interface SlotState {
    tile: RackTile;
    color: number;
    left: number;
    timer: number;
}

/** The floor: the reference's soft peach checker, turned 45° into diamonds. */
export function floorTexture(background: Background = currentBackground()): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    g.fillStyle = `#${background.dark.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, size, size);
    g.fillStyle = `#${background.light.toString(16).padStart(6, '0')}`;
    g.fillRect(0, 0, size / 2, size / 2);
    g.fillRect(size / 2, size / 2, size / 2, size / 2);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(70, 70);
    texture.rotation = Math.PI / 4;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = 4;
    return texture;
}

export default class AntScene extends ThreeScene {
    private hud!: AntHud;
    private levelIndex = 0;
    private level!: LevelData;
    private board!: Board;
    private picture?: PictureView;
    private swarm?: AntSwarm;
    /** The board's sides: one, or two on a split level (left, right). */
    private sides: Side[] = [];
    /** The anthills: one, or one per half on a split level (left, right). */
    private holes: THREE.Group[] = [];
    /** A split level's right half's first column; -1 when it isn't split. */
    private mid = -1;
    private readonly palette: THREE.Color[] = [];
    private ended = false;
    /** What the debug panel's level dropdown shows. */
    private readonly debug = { level: 0 };
    private readonly raycaster = new THREE.Raycaster();
    private readonly pointer = new THREE.Vector2();
    /** The lane round the picture on its rim (world x / z of its sides), where ants walk. */
    private readonly lane = { left: 0, right: 0, top: 0, bottom: 0 };

    /** The pause popup is up: the game's time stands still (Game.timeScale 0) — this is what it was before. */
    private paused = false;
    private travelling = false;
    /** A power-up used this level (no free drop then). */
    private boosterUsed = false;
    /** A power-up waiting for its target (pick up, vacuum). */
    private armed: BoosterId | null = null;
    /** A new power-up's button being pointed out (its first time): the game waits too. */
    private pointing = false;
    /** A rewarded video playing. */
    private watching = false;
    /** The platform's paused the game (its own pause: YouTube's, say). */
    private platformPaused = false;
    private readonly onPlatformPause = (): void => {
        this.platformPaused = true;
    };
    private readonly onPlatformResume = (): void => {
        this.platformPaused = false;
    };
    /** Seconds this level's been played (not paused): for the level-time event. */
    private levelSeconds = 0;
    /** Tiles taken so far this level (locked tiles count them). */
    private taps = 0;
    /** The ants' speed-up at the end (1: none). */
    private rush = 1;
    /** The tutorial under way: tiles tapped so far, of how many, in how many columns; time to the next pointer. */
    private tutorial: { taps: number; tiles: number; columns: number; wait: number } | null = null;
    private resumeScale = 1;

    /** `onHome`: the pause popup's HOME. */
    public constructor(game: Game, private readonly onHome: () => void = () => undefined) {
        super(game);
    }

    public build(): void {
        this.threeScene.background = floorColor();
        // A soft studio light to reflect: what gives the jelly cubes and tiles their shine.
        const pmrem = new THREE.PMREMGenerator(SetupThree.renderer);
        this.threeScene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        this.threeScene.environmentIntensity = 0.2;
        pmrem.dispose();
        // A soft white sky and a light warm ground (a brown one muddied the colours), a strong sun: colours stay vivid.
        this.threeScene.add(new THREE.HemisphereLight(0xffffff, 0xe6cdb8, 0.85));
        const sun = new THREE.DirectionalLight(0xffffff, 0.95);
        sun.position.set(5, 30, 18);
        this.threeScene.add(sun);
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 1 }));
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(0, -0.02, LAYOUT.screen.centreZ);
        this.threeScene.add(floor);
        this.threeCamera.fov = FOV;
        this.hud = new AntHud(() => this.openPause(), () => this.addExtraSlot(), (id) => this.useBooster(id), (id) => void this.watchVideo(id));
        this.game.uiLayer.addChild(this.hud);
        window.addEventListener('pointerdown', this.onPointerDown);
        window.addEventListener('resize', this.onWindowResize);
        PlatformHandler.instance.onPause.add(this.onPlatformPause);
        PlatformHandler.instance.onResume.add(this.onPlatformResume);
        this.loadLevel(Math.min(AntSave.selected, LEVELS.length - 1));
        this.buildDebug();
    }

    /**
     * The debug panel (dev server, or ?dev=1): pick any level, win it at once, restart; ant speed and release spacing
     * live; what's left of the picture and how many ants are out.
     */
    private buildDebug(): void {
        const panel = DebugOverlay.instance.panel('Ant', { id: 'ant.debug' });
        const choices: Record<string, number> = {};
        LEVELS.forEach((level, i) => (choices[`${i + 1} · ${level.name} (${level.width}x${level.height})`] = i));
        panel.select(this.debug, 'level', choices, {
            label: 'Level', style: 'dropdown', persist: false,
            onChange: (index) => {
                AntSave.level = index;
                this.loadLevel(index);
            },
        });
        panel.number(TUNING, 'antSize', { label: 'Ant size', min: 0.3, max: 2, step: 0.05 });
        panel.number(TUNING, 'antSpeed', { label: 'Ant speed', min: 1, max: 20, step: 0.5 });
        panel.number(TUNING, 'releaseSec', { label: 'Between ants (s)', min: 0.02, max: 0.6, step: 0.01 });
        panel.buttons([
            { label: 'RESTART', action: () => this.loadLevel(this.levelIndex) },
            { label: 'WIN LEVEL', action: () => this.debugWin() },
            { label: 'NEXT', action: () => this.loadLevel(this.levelIndex + 1) },
            { label: '+1 SLOT', action: () => this.addExtraSlot() },
        ]);
        panel.monitor('Baked check', () => {
            const check = this.level?.check;
            if (!check) return 'not baked';
            return check.clearable ? `clearable${check.slots > SLOT_COUNT ? ' (+1 slot)' : ''}, random wins ${Math.round(check.randomWins * 100)}%` : 'NOT clearable';
        });
        panel.monitor('Pixels left', () => `${this.board?.remaining ?? 0}`);
        panel.monitor('Ants out', () => `${this.swarm?.count ?? 0}`);
        panel.monitor('Slots', () => this.sides.map((side) => side.slots.map((s) => (s ? `${s.left}` : '-')).join(' ')).join(' | '));
    }

    /** Debug: the picture cleared at once (the celebration plays). */
    private debugWin(): void {
        for (let i = 0; i < this.board.colors.length; i++) {
            if (this.board.colors[i] < 0) continue;
            this.board.take(i);
            this.picture?.pop(i);
        }
        this.swarm?.clear();
    }

    /** The level's anthills: the old ones gone, new ones at `xs`. */
    private placeNests(xs: number[]): void {
        for (const hole of this.holes) {
            hole.removeFromParent();
            hole.traverse((child) => {
                if (!(child instanceof THREE.Mesh)) return;
                child.geometry.dispose();
                (child.material as THREE.Material).dispose();
            });
        }
        this.holes = xs.map((x) => this.buildHole(x));
    }

    /** An anthill at `x`: a dark opening in a raised earth ring, its wooden lid set beside it. */
    private buildHole(x: number): THREE.Group {
        const hole = new THREE.Group();
        const r = LAYOUT.holeRadius;
        const opening = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color: 0x3a2213 }));
        opening.rotation.x = -Math.PI / 2;
        opening.scale.y = 0.62;
        opening.position.y = 0.03;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.22, 10, 40), new THREE.MeshStandardMaterial({ color: 0xb07a50, roughness: 1 }));
        rim.rotation.x = -Math.PI / 2;
        rim.scale.set(1, 0.62, 0.6);
        const lid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r * 0.98, 0.32, 40), new THREE.MeshStandardMaterial({ color: 0xd59a6c, roughness: 0.75 }));
        lid.scale.z = 0.66;
        lid.position.set(LAYOUT.lidX, 0.16, 0.15);
        const grooves = new THREE.Mesh(new THREE.TorusGeometry(r * 0.6, 0.05, 6, 32), new THREE.MeshStandardMaterial({ color: 0xb37a4f }));
        grooves.rotation.x = -Math.PI / 2;
        grooves.scale.set(1, 0.66, 1);
        grooves.position.set(LAYOUT.lidX, 0.33, 0.15);
        hole.add(opening, rim, lid, grooves);
        hole.position.set(x, 0, LAYOUT.holeZ);
        this.threeScene.add(hole);
        return hole;
    }

    /** Sets up a level (also a restart): the picture, its dealt tiles, empty slots, no ants. */
    private loadLevel(index: number): void {
        // Every level starts at normal speed (x2 is per level); past the free levels, x2 is a rewarded video's.
        this.hud.resetSpeed();
        this.levelIndex = (index + LEVELS.length) % LEVELS.length;
        this.hud.setSpeedVideo(this.levelIndex >= SPEED_FREE_LEVELS);
        this.hud.onSpeedVideo = () => this.watchSpeedVideo();
        AntSave.selected = this.levelIndex;
        this.debug.level = this.levelIndex;
        DebugOverlay.instance.getPanel('ant.debug')?.refresh();
        const split = isSplit(this.levelIndex + 1);
        this.level = LEVELS[this.levelIndex];
        this.mid = split ? Math.floor(this.level.width / 2) : -1;
        this.picture?.destroy();
        this.sides.forEach((side) => side.rack.destroy());
        this.sides = [];
        this.swarm?.destroy();
        this.ended = false;
        this.hud.hideResult();
        this.hud.setExtraSlot(true);
        this.hud.setLevel(this.levelIndex + 1, levelTier(this.levelIndex));
        // An anthill under each half (hole and lid centred there), or one in the middle.
        this.placeNests(split ? [-SPLIT.x - LAYOUT.lidX / 2, SPLIT.x - LAYOUT.lidX / 2] : [0]);
        this.boosterUsed = false;

        const pixels = pixelsOf(this.level);
        this.board = new Board(this.level.width, this.level.height, pixels);
        this.palette.length = 0;
        this.level.palette.forEach((hex) => this.palette.push(vivid(hex)));
        this.taps = 0;
        this.rush = 1;
        this.armed = null;
        this.pointing = false;
        this.levelSeconds = 0;
        AntEvents.levelStart(this.levelIndex + 1);
        this.hud.hideMarkers();
        this.hud.setActiveBooster(null);
        this.hud.showHint(null);

        const cell = Math.min(LAYOUT.pictureMax.width / this.level.width, LAYOUT.pictureMax.depth / this.level.height);
        const picture = new PictureView(this.level, pixels, cell);
        picture.group.position.set(-picture.width / 2, TRAY_TOP, LAYOUT.trayZ - picture.depth / 2);
        this.picture = picture;
        this.threeScene.add(picture.group);
        // The ants' lane: the middle of the rim, all round.
        const lane = LAYOUT.rim / 2;
        this.lane.left = picture.group.position.x - lane;
        this.lane.right = picture.group.position.x + picture.width + lane;
        this.lane.top = picture.group.position.z - lane;
        this.lane.bottom = picture.group.position.z + picture.depth + lane;

        if (split) {
            // Both halves dealt as one (each tile from one half), each with its own rack and slots.
            const { min, max } = this.tileSizes(pixels.length);
            const decks = dealSplit(this.board, hashString(this.level.id), min, max, this.mid);
            const halves = [
                { minX: 0, maxX: this.mid - 1, x: -SPLIT.x, deck: decks.left },
                { minX: this.mid, maxX: this.level.width - 1, x: SPLIT.x, deck: decks.right },
            ];
            for (const half of halves) {
                const deck = this.withObstacles(half.deck, SPLIT.columns);
                const rack = new TileRack(this.level.palette, deck, SPLIT.columns, { x: half.x, scale: SPLIT.scale, slots: SPLIT.slots });
                this.sides.push({ rack, slots: new Array(SPLIT.slots).fill(null), minX: half.minX, maxX: half.maxX });
            }
        } else {
            // The baked deck; an old level file gets its tiles dealt here.
            const { min, max } = this.tileSizes(pixels.length);
            const columns = this.level.columns ?? DEFAULT_COLUMNS;
            const deck = this.withObstacles(deckOf(this.level) ?? dealDeck(this.board, hashString(this.level.id), min, max), columns);
            const rack = new TileRack(this.level.palette, deck, columns);
            this.sides.push({ rack, slots: new Array(SLOT_COUNT).fill(null), minX: 0, maxX: this.level.width - 1 });
        }
        for (const side of this.sides) this.threeScene.add(side.rack.group);
        this.hud.hideTutorial();
        const first = this.sides[0];
        this.tutorial = this.levelIndex === 0 && !AntSave.tutorialDone && !split
            ? { taps: 0, tiles: first.rack.tilesLeft, columns: this.level.columns ?? DEFAULT_COLUMNS, wait: TUTORIAL.wait }
            : null;
        if (this.tutorial) AntEvents.tutorial('start');
        this.hud.setControlsVisible(!this.tutorial);
        this.swarm = new AntSwarm(this.threeScene, cell * CARRIED, cell, (x, z) => {
            if (!picture.onTray(x, z)) return 0;
            const i = picture.cellAt(x, z);
            return TRAY_TOP + (i >= 0 && this.board.colors[i] >= 0 ? picture.blockTop : 0);
        }, (ant) => this.pickUp(ant), () => AntAudio.play('drop', 0.92 + Math.random() * 0.2));
        this.fitCamera();
        this.introduce('start');
    }

    /** This level's new mechanic, if it has one the player hasn't been shown: play stops for its card; after GOT IT a
     *  power-up is pointed out on the belt (one to try, if they have none). */
    private introduce(when: 'start' | 'slot'): void {
        const intro = INTRODUCTIONS.find((i) => i.level === this.levelIndex + 1 && (i.when ?? 'start') === when && !AntSave.explained(i.key));
        if (!intro || this.ended || this.paused) return;
        this.paused = true;
        this.resumeScale = Game.timeScale;
        Game.timeScale = 0;
        AntEvents.intro(intro.key);
        const picture = this.introPicture(intro.key, intro.booster);
        this.hud.showIntro(intro.booster ? 'NEW POWER-UP!' : 'NEW OBSTACLE!', picture, intro.name, intro.text, () => {
            AntSave.markExplained(intro.key);
            this.paused = false;
            Game.timeScale = this.resumeScale;
            if (!intro.booster) return;
            if (AntSave.boosters(intro.booster) === 0) AntSave.addBooster(intro.booster, 1);
            this.hud.refreshBelt();
            // Everything waits while it's pointed out (a tile mustn't leave its slot before pick up's tried).
            this.pointing = true;
            const needsTarget = intro.booster === 'pickup' || intro.booster === 'vacuum';
            this.hud.pointAtBooster(intro.booster, needsTarget ? 'Tap it to try it' : 'Tap it when you need it', () => {
                this.pointing = false;
            }, needsTarget);
        });
    }

    /** An intro card's picture: the power-up's full-colour icon, big, or the obstacle drawn small. */
    private introPicture(key: string, booster?: BoosterId): PIXI.Container {
        if (booster) {
            const holder = new PIXI.Container();
            holder.addChild(iconSprite(BOOSTERS.find((b) => b.id === booster)?.icon ?? 'Boost_Plus', 130));
            return holder;
        }
        const holder = new PIXI.Container();
        if (key === 'hidden') {
            holder.addChild(new PIXI.Graphics().beginFill(0x6b7088).drawRoundedRect(-54, -44, 108, 96, 22).endFill().beginFill(0x9aa1b8).drawRoundedRect(-54, -50, 108, 92, 22).endFill());
            const mark = kitLabel(70);
            mark.text = '?';
            mark.y = -6;
            holder.addChild(mark);
        } else if (key === 'locked') {
            holder.addChild(new PIXI.Graphics().beginFill(0x3a2f45).drawRoundedRect(-54, -44, 108, 96, 22).endFill().beginFill(0x5c4f6b).drawRoundedRect(-54, -50, 108, 92, 22).endFill());
            const lock = PIXI.Sprite.from('Icon_Lock01_l');
            lock.anchor.set(0.5);
            lock.scale.set(64 / Math.max(lock.texture.width, lock.texture.height, 1));
            lock.y = -6;
            holder.addChild(lock);
        } else {
            // Two anthills.
            const g = new PIXI.Graphics();
            for (const x of [-56, 56]) g.beginFill(0xb07a50).drawEllipse(x, 0, 46, 30).endFill().beginFill(0x3a2213).drawEllipse(x, 0, 34, 20).endFill();
            holder.addChild(g);
        }
        return holder;
    }

    /** Tiles of about 1/90 to 1/25 of a grid of `cells`, as the solver deals them. */
    private tileSizes(cells: number): { min: number; max: number } {
        const min = Math.max(6, Math.round(cells / 90));
        return { min, max: Math.max(min + 6, Math.round(cells / 25)) };
    }

    /** Frames the reference screen (LAYOUT.screen), tilted a little so the blocks show their sides. */
    private fitCamera(): void {
        const camera = this.threeCamera;
        camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
        const half = THREE.MathUtils.degToRad(camera.fov / 2);
        const { width, height, centreZ } = LAYOUT.screen;
        const tilt = THREE.MathUtils.degToRad(TILT_DEG);
        // Tilted, the board's depth looks shorter (x cos(tilt)): frame that, and the width.
        const distance = Math.max((height * Math.cos(tilt)) / 2 / Math.tan(half), width / 2 / (Math.tan(half) * camera.aspect));
        const aim = centreZ + AIM_LOWER;
        camera.position.set(0, Math.cos(tilt) * distance, aim + Math.sin(tilt) * distance);
        camera.lookAt(0, 0, aim);
        camera.updateProjectionMatrix();
    }

    // ---------------------------------------------------------------- input

    private readonly onPointerDown = (event: PointerEvent): void => {
        // (Pointing out a new power-up: only its button counts, on the HUD. Paused by the platform: nothing does — the
        // game's ticker's stopped, but this listener is the page's.)
        if (this.ended || this.paused || this.pointing || this.platformPaused || !this.sides.length) return;
        const rect = SetupThree.renderer.domElement.getBoundingClientRect();
        this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
        this.raycaster.setFromCamera(this.pointer, this.threeCamera);
        if (this.armed) {
            this.pickTarget();
            return;
        }
        const fronts = this.sides.flatMap((side) => side.rack.frontBodies().map((f) => ({ ...f, side })));
        const hit = this.raycaster.intersectObjects(fronts.map((f) => f.body), false)[0];
        if (!hit) return;
        const { column, side } = fronts.find((f) => f.body === hit.object)!;
        // The tutorial: only the tile it points at (the next in the dealt order: round-robin through the columns).
        const tutorial = this.tutorial;
        if (tutorial && tutorial.taps < tutorial.tiles && column !== tutorial.taps % tutorial.columns) return;
        // Its own side's slots.
        const slot = side.slots.indexOf(null);
        if (slot < 0 || side.rack.isLocked(column)) {
            AntAudio.play('full');
            side.rack.shake(column);
            return;
        }
        AntAudio.play('tile');
        const tile = side.rack.take(column, slot);
        if (tile) {
            side.slots[slot] = { tile, color: tile.tile.color, left: tile.count, timer: 0.3 };
            this.taps++;
            for (const each of this.sides) each.rack.setTaps(this.taps);
            // A power-up that needs a tile in a slot is explained now (once it's landed), if it's this level's.
            const level = this.levelIndex;
            window.setTimeout(() => {
                if (this.levelIndex === level && this.sides.some((each) => each.slots.some((s) => s && s.left > 0))) this.introduce('slot');
            }, INTRO_AFTER_TAP_MS);
        }
        if (tile && tutorial) {
            tutorial.taps++;
            tutorial.wait = TUTORIAL.wait;
            this.hud.hideTutorial();
        }
    };

    /** A level (the next, or this one again) behind the screen transition, which shows its picture. */
    private travelTo(index: number): void {
        if (this.travelling) return;
        this.travelling = true;
        if (index === this.levelIndex) AntEvents.levelRetry(this.levelIndex + 1);
        const next = (index + LEVELS.length) % LEVELS.length;
        const level = LEVELS[next];
        // An ad between levels, while the screen's covered (the platform decides how often one plays).
        void RadialTransition.go(this.game, `LEVEL ${next + 1}`, level.name.toUpperCase(), level, () => this.loadLevel(next), () => AntAds.between()).then(() => {
            this.travelling = false;
        });
    }

    /** The pause popup: time stops; its cross plays on, RETRY starts the level again, HOME goes to the main screen. */
    private openPause(): void {
        if (this.ended || this.paused) return;
        if (this.armed) this.cancelArmed();
        this.paused = true;
        this.resumeScale = Game.timeScale;
        Game.timeScale = 0;
        this.hud.showPause({
            resume: () => this.closePause(),
            retry: () => {
                this.closePause();
                this.travelTo(this.levelIndex);
            },
            home: () => {
                this.closePause();
                this.onHome();
            },
        });
    }

    private closePause(): void {
        if (!this.paused) return;
        this.paused = false;
        Game.timeScale = this.resumeScale;
        this.hud.hidePause();
    }

    /** The dealt tiles with the level's obstacles on them (design.txt): hidden from HIDDEN.level, locked from
     *  LOCKED.level. A lock opens after fewer tiles than come before it in the deal, so the dealt order still works. */
    private withObstacles(deck: Tile[], columns: number): Tile[] {
        const number = this.levelIndex + 1;
        return deck.map((tile, k) => {
            const out: Tile = { color: tile.color, count: tile.count };
            if (number >= HIDDEN.level && k >= columns && k % HIDDEN.every === HIDDEN.offset) out.hidden = true;
            if (number >= LOCKED.level && k >= columns * 2 && k % LOCKED.every === LOCKED.offset) out.lockAt = k - columns;
            return out;
        });
    }

    /** A power-up from the belt (not the extra slot): shuffle at once; pick up and vacuum stop the game and wait for
     *  their target, everything but it dark (a tap outside puts the power-up away, unspent). */
    private useBooster(id: BoosterId): void {
        if (this.ended || this.paused || !this.sides.length) return;
        if (id === 'shuffle') {
            for (const side of this.sides) side.rack.shuffle();
            this.spend('shuffle');
            AntAudio.play('whoosh');
            return;
        }
        // Tapped again while it's waiting: put away (unspent).
        if (this.armed === id) {
            this.cancelArmed();
            return;
        }
        if (this.armed) this.cancelArmed();
        // Pick up needs a tile in a slot with ants still to send.
        if (id === 'pickup' && !this.sides.some((side) => side.slots.some((slot) => slot && slot.left > 0))) {
            AntAudio.play('full');
            this.hud.showHint('Put a tile in a slot first');
            window.setTimeout(() => this.hud.showHint(null), 1800);
            return;
        }
        this.armed = id;
        this.hud.setActiveBooster(id);
        this.focusArmed();
    }

    /** The waiting power-up's target, lit (all else dark): the slots (pick up), the picture (vacuum); the hand on it. */
    private focusArmed(): void {
        if (!this.armed || !this.picture) return;
        const corners: THREE.Vector3[] = [];
        const hand = new THREE.Vector3();
        if (this.armed === 'pickup') {
            for (const side of this.sides) {
                const half = (LAYOUT.tile / 2 + 0.4) * side.rack.scale;
                const first = side.rack.slotWorld(0);
                const last = side.rack.slotWorld(side.rack.slotCount - 1);
                corners.push(new THREE.Vector3(first.x - half, 1, first.z - half), new THREE.Vector3(last.x + half, 1, last.z + half));
            }
            // The hand on a tile there's something to pick up from.
            for (const side of this.sides) {
                const s = side.slots.findIndex((slot) => slot && slot.left > 0);
                if (s >= 0) {
                    side.rack.slotWorld(s, hand).setY(1.6);
                    break;
                }
            }
        } else {
            const { group, width, depth } = this.picture;
            const rim = LAYOUT.rim;
            corners.push(new THREE.Vector3(group.position.x - rim, TRAY_TOP, group.position.z - rim),
                new THREE.Vector3(group.position.x + width + rim, TRAY_TOP, group.position.z + depth + rim));
            hand.set(group.position.x + width / 2, TRAY_TOP + this.picture.blockTop, group.position.z + depth / 2);
        }
        // The corners on screen (the near edge looks wider through the tilt: both rows of corners count).
        const points = corners.flatMap((c) => [c, new THREE.Vector3(corners[0].x, c.y, c.z), new THREE.Vector3(c.x, c.y, corners[0].z)])
            .map((c) => this.worldToScreen(c)).filter((p): p is { x: number; y: number } => !!p);
        const at = this.worldToScreen(hand);
        if (!points.length || !at) return;
        const area = {
            left: Math.min(...points.map((p) => p.x)), right: Math.max(...points.map((p) => p.x)),
            top: Math.min(...points.map((p) => p.y)), bottom: Math.max(...points.map((p) => p.y)),
        };
        this.hud.showFocus(area, at, BOOSTER_HINTS[this.armed] ?? '', () => this.cancelArmed(), this.armed);
        // Pick up: the hammer over every tile it can take back (a slot's, ants still to send).
        const spots: { x: number; y: number }[] = [];
        if (this.armed === 'pickup') {
            for (const side of this.sides) {
                side.slots.forEach((slot, s) => {
                    if (!slot || slot.left === 0) return;
                    const spot = this.worldToScreen(side.rack.slotWorld(s).setY(3.2 * side.rack.scale));
                    if (spot) spots.push(spot);
                });
            }
        }
        this.hud.showMarkers(spots, 'Boost_Hammer');
    }

    /** The waiting power-up put away (not spent): the game goes on. */
    private cancelArmed(): void {
        this.armed = null;
        this.hud.hideTutorial();
        this.hud.hideMarkers();
        this.hud.setActiveBooster(null);
    }

    /** A power-up the player has none of: a rewarded video for one (the game waits while it plays). */
    private async watchVideo(id: BoosterId): Promise<void> {
        if (this.ended || this.paused || this.watching) return;
        this.watching = true;
        this.paused = true;
        this.resumeScale = Game.timeScale;
        Game.timeScale = 0;
        const rewarded = await AntAds.rewarded(`booster-${id}`);
        this.paused = false;
        Game.timeScale = this.resumeScale;
        this.watching = false;
        if (!rewarded) return;
        AntSave.addBooster(id, 1);
        AntEvents.booster(id, 'video');
        this.hud.refreshBelt();
        AntAudio.play('slot');
    }

    /** x2 past the free levels: its rewarded video (the game waits while it plays); true: watched, x2 on. */
    private async watchSpeedVideo(): Promise<boolean> {
        if (this.ended || this.paused || this.watching) return false;
        this.watching = true;
        this.paused = true;
        Game.timeScale = 0;
        const rewarded = await AntAds.rewarded('speed-x2');
        this.paused = false;
        Game.timeScale = 1;
        this.watching = false;
        return rewarded;
    }

    /** One of a power-up used. */
    private spend(id: BoosterId): void {
        AntEvents.booster(id, 'use');
        AntSave.addBooster(id, -1);
        this.boosterUsed = true;
        this.hud.refreshBelt();
    }

    /** The tap for a waiting power-up: pick up — a tile in a slot; vacuum — a block of the picture, or a tile. */
    private pickTarget(): void {
        if (!this.sides.length || !this.picture) return;
        if (this.armed === 'pickup') {
            const hit = this.raycaster.intersectObjects(this.sides.flatMap((side) => side.rack.meshes(true)), false)[0];
            if (!hit) return;
            const side = this.sides.find((each) => each.rack.tileOf(hit.object, true));
            const tile = side?.rack.tileOf(hit.object, true);
            const s = side && tile ? side.slots.findIndex((slot) => slot?.tile === tile) : -1;
            const slot = side && s >= 0 ? side.slots[s] : null;
            if (!side || !slot || slot.left === 0) return;
            side.rack.putBack(slot.tile, slot.left);
            side.slots[s] = null;
            this.disarm('pickup');
            AntAudio.play('slot');
            return;
        }
        if (this.armed === 'vacuum') {
            let color = -1;
            const pixel = this.picture.blockAt(this.raycaster);
            if (pixel >= 0) color = this.board.colors[pixel];
            if (color < 0) {
                const hit = this.raycaster.intersectObjects(this.sides.flatMap((side) => [...side.rack.meshes(true), ...side.rack.meshes(false)]), false)[0];
                const tile = hit && this.sides.map((side) => side.rack.tileOf(hit.object, true) ?? side.rack.tileOf(hit.object, false)).find(Boolean);
                if (tile && !tile.covered) color = tile.tile.color;
            }
            if (color < 0) return;
            this.vacuum(color);
            this.disarm('vacuum');
        }
    }

    private disarm(id: BoosterId): void {
        this.armed = null;
        this.hud.hideTutorial();
        this.hud.hideMarkers();
        this.hud.setActiveBooster(null);
        this.spend(id);
    }

    /** Every block of `color`, gone off the picture (popping in a quick ripple), and every tile of it with them. */
    private vacuum(color: number): void {
        const picture = this.picture!;
        const pixels: number[] = [];
        for (let i = 0; i < this.board.colors.length; i++) if (this.board.colors[i] === color) pixels.push(i);
        for (const i of pixels) this.board.take(i);
        pixels.forEach((i, n) => window.setTimeout(() => {
            if (this.picture === picture) picture.pop(i);
        }, n * 12));
        for (const side of this.sides) {
            side.slots.forEach((slot, s) => {
                if (!slot || slot.color !== color) return;
                side.rack.release(slot.tile);
                side.slots[s] = null;
            });
            side.rack.removeColor(color);
        }
        AntAudio.play('whoosh');
        AntAudio.play('slot');
    }

    /** The power-up: one more slot (once a level). Used on the lost card, the level plays on. */
    private addExtraSlot(): void {
        if (!this.sides.length || !this.hud.extraSlotAvailable || this.board.remaining === 0) return;
        // To the side with the fewest free slots (the one that needs it).
        const side = this.sides.reduce((best, each) => (each.rack.freeSlots < best.rack.freeSlots ? each : best));
        side.rack.addSlot();
        side.slots.push(null);
        // One fewer owned (the power-ups' shop sells more), and no more this level.
        AntSave.addBooster('slot', -1);
        AntEvents.booster('slot', 'use');
        this.boosterUsed = true;
        this.hud.setExtraSlot(false);
        this.ended = false;
    }

    public update(delta: number): void {
        this.updateTutorial(Math.min(delta, 0.1));
        // Gameplay, for the platform: a level being played — not paused (or on a card), not over, not between levels.
        const playing = !this.ended && !this.paused && !this.travelling && !!this.sides.length;
        AntEvents.playing(playing);
        if (playing) {
            const seconds = Math.min(delta, 0.25);
            this.levelSeconds += seconds;
            AntEvents.tick(seconds);
        }
        super.update(delta);
    }

    /** Points at the next tile to tap (after a moment), following it as the rack moves; out of the way when done. */
    private updateTutorial(delta: number): void {
        const tutorial = this.tutorial;
        const rack = this.sides[0]?.rack;
        if (!tutorial || !rack) return;
        if (this.ended || this.paused || tutorial.taps >= tutorial.tiles) {
            this.hud.hideTutorial();
            return;
        }
        if (tutorial.wait > 0) {
            tutorial.wait -= delta;
            return;
        }
        const column = tutorial.taps % tutorial.columns;
        const top = rack.frontTop(column);
        // No free slot yet: wait for one.
        if (!top || !this.sides[0].slots.includes(null)) {
            this.hud.hideTutorial();
            return;
        }
        const at = this.worldToScreen(top);
        const edge = this.worldToScreen(top.clone().add(new THREE.Vector3((rack.tileSize / 2) * TUTORIAL.hole * 2, 0, 0)));
        if (!at || !edge) return;
        const text = tutorial.taps === 0 ? TUTORIAL.first : tutorial.taps === tutorial.tiles - 1 ? TUTORIAL.last : TUTORIAL.next;
        this.hud.showTutorial(at.x, at.y, Math.abs(edge.x - at.x), text);
    }

    private readonly onWindowResize = (): void => {
        if (this.picture) this.fitCamera();
        if (this.armed) this.focusArmed();
    };

    // ---------------------------------------------------------------- play

    public fixedUpdate(delta: number): void {
        if (!this.swarm || !this.picture || !this.sides.length) return;
        // A power-up waiting for its target: everything stands still (no ant gets there first, no tile leaves).
        // (So does a new power-up being pointed out.)
        if (this.armed || this.pointing) return;
        for (const side of this.sides) {
            side.slots.forEach((slot, s) => {
                if (!slot) return;
                if (slot.left > 0) this.release(slot, side, s, delta);
                // Its last ant has left: the tile pops and the slot is free at once (no waiting for the ants to get home).
                if (slot.left === 0) {
                    AntAudio.play('slot');
                    side.rack.release(slot.tile);
                    side.slots[s] = null;
                }
            });
        }
        // Nothing left to tap, every ant sent: only waiting for them to get home — so they hurry.
        const allSent = this.sides.every((side) => side.rack.tilesLeft === 0 && side.slots.every((slot) => !slot || slot.left === 0));
        const rushTo = allSent && !this.ended ? END_RUSH.speed : 1;
        this.rush += (rushTo - this.rush) * Math.min(1, delta / END_RUSH.seconds);
        this.swarm.update(delta * this.rush);
        this.picture.update(delta);
        this.checkEnd();
    }

    /** Exposed pixels of `color` no ant's going for, on `side`'s part of the picture. */
    private claimableOn(side: Side, color: number): number[] {
        return this.board.claimable(color).filter((i) => {
            const x = i % this.level.width;
            return x >= side.minX && x <= side.maxX;
        });
    }

    /** Sends a slot's next ant when its time comes, to an exposed pixel of its colour on its side (if there is one). */
    private release(slot: SlotState, side: Side, s: number, delta: number): void {
        slot.timer -= delta;
        if (slot.timer > 0) return;
        const options = this.claimableOn(side, slot.color);
        if (!options.length) return;
        const start = side.rack.slotWorld(s).add(new THREE.Vector3(0, 0.9, (-LAYOUT.tile / 2) * side.rack.scale));
        // The nearest to the slot (claimed ones are skipped, so the ants still spread out).
        let pixel = options[0];
        let nearest = Infinity;
        for (const i of options) {
            const d = this.picture!.cellCenter(i).distanceToSquared(start);
            if (d < nearest - 1e-6) {
                nearest = d;
                pixel = i;
            }
        }
        this.board.claim(pixel);
        const color = this.palette[slot.color];
        this.swarm!.send(s, pixel, color, color, start, this.pathIn(start, pixel));
        slot.left--;
        slot.timer = TUNING.releaseSec;
        side.rack.setCount(slot.tile, slot.left);
    }

    /**
     * Slot -> pixel: straight up to the rim — stepping sideways round the anthill and its lid first, in the gap above the
     * slots, when they're in the way — along the rim to the side the pixel's way in opens on, then in through the eaten
     * cells.
     */
    private pathIn(start: THREE.Vector3, pixel: number): THREE.Vector3[] {
        const cells = this.board.pathOut(pixel);
        const door = this.door(cells[cells.length - 1]);
        const path: THREE.Vector3[] = [];
        let x = start.x;
        const band = this.holes.map((hole) => this.holeBand(hole.position.x)).find((b) => x > b.left && x < b.right);
        if (band) {
            // Round the anthill: across in the gap above the slots, to the nearer side of the hole-and-lid.
            const gapZ = (LAYOUT.holeZ + LAYOUT.slotsZ) / 2 + 0.3;
            x = x - band.left < band.right - x ? band.left : band.right;
            path.push(new THREE.Vector3(start.x, 0, gapZ), new THREE.Vector3(x, 0, gapZ));
        }
        const onRim = new THREE.Vector3(THREE.MathUtils.clamp(x, this.lane.left, this.lane.right), TRAY_TOP, this.lane.bottom);
        if (onRim.x !== x) path.push(new THREE.Vector3(x, 0, this.lane.bottom + 1.2), new THREE.Vector3(onRim.x, 0, this.lane.bottom + 1.2));
        return [...path, onRim, ...this.alongRim(onRim, door), door, ...cells.slice().reverse().map((i) => this.picture!.cellCenter(i))];
    }

    /** An anthill (at `x`) and its lid, across (world x): the band ants walking up from the slots go round. */
    private holeBand(x: number): { left: number; right: number } {
        const margin = 0.6;
        return { left: x - LAYOUT.holeRadius - margin, right: x + LAYOUT.lidX + LAYOUT.holeRadius + margin };
    }

    /** Pixel -> anthill: out to its nearest border, along the rim to the bottom, straight down to the anthill's row, across into it. */
    private pathHome(pixel: number): THREE.Vector3[] {
        const cells = this.board.pathOut(pixel);
        const door = this.door(cells[cells.length - 1]);
        // Down the rim at the bottom: where it came out, or the bottom corner on its side.
        const bottomX = door.z >= this.lane.bottom - 1e-3 ? door.x : door.x < 0 ? this.lane.left : this.lane.right;
        const down = new THREE.Vector3(bottomX, TRAY_TOP, this.lane.bottom);
        const path = [...cells.slice(1).map((i) => this.picture!.cellCenter(i)), door, ...this.alongRim(door, down), down];
        // Down to just above the anthill's row, across, and in from above (never over the lid beside it) — on a split
        // level, its own half's anthill.
        const half = this.mid >= 0 && pixel % this.level.width >= this.mid ? 1 : 0;
        const hole = (this.holes[half] ?? this.holes[0]).position;
        const aboveZ = hole.z - LAYOUT.holeRadius * 0.9;
        if (Math.abs(bottomX - hole.x) > LAYOUT.holeRadius * 0.4) {
            path.push(new THREE.Vector3(bottomX, 0, aboveZ), new THREE.Vector3(hole.x, 0, aboveZ));
        }
        path.push(hole.clone());
        return path;
    }

    /** Where a cell on the picture's outline opens onto the rim's lane: straight out from its side (bottom, left, right, top). */
    private door(cell: number): THREE.Vector3 {
        const at = this.picture!.cellCenter(cell);
        const x = cell % this.level.width;
        const y = Math.floor(cell / this.level.width);
        if (y === this.level.height - 1) at.z = this.lane.bottom;
        else if (x === 0) at.x = this.lane.left;
        else if (x === this.level.width - 1) at.x = this.lane.right;
        else at.z = this.lane.top;
        return at;
    }

    /** The lane's corners passed going round the rim from `a` to `b` (both on the lane), the shorter way round. */
    private alongRim(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
        const { left, right, top, bottom } = this.lane;
        const width = right - left;
        const depth = bottom - top;
        const perimeter = 2 * (width + depth);
        // Distance along the lane from the bottom-left corner, going right along the bottom, up the right, left along
        // the top, down the left.
        const along = (p: THREE.Vector3): number => {
            if (Math.abs(p.z - bottom) < 1e-3) return p.x - left;
            if (Math.abs(p.x - right) < 1e-3) return width + (bottom - p.z);
            if (Math.abs(p.z - top) < 1e-3) return width + depth + (right - p.x);
            return 2 * width + depth + (p.z - top);
        };
        const corners = [
            { at: 0, point: new THREE.Vector3(left, TRAY_TOP, bottom) },
            { at: width, point: new THREE.Vector3(right, TRAY_TOP, bottom) },
            { at: width + depth, point: new THREE.Vector3(right, TRAY_TOP, top) },
            { at: 2 * width + depth, point: new THREE.Vector3(left, TRAY_TOP, top) },
        ];
        const from = along(a);
        const to = along(b);
        const forward = (to - from + perimeter) % perimeter;
        const passed: { at: number; point: THREE.Vector3 }[] = [];
        if (forward <= perimeter - forward) {
            for (const c of corners) if (((c.at - from + perimeter) % perimeter) > 1e-3 && ((c.at - from + perimeter) % perimeter) < forward) passed.push(c);
            passed.sort((m, n) => ((m.at - from + perimeter) % perimeter) - ((n.at - from + perimeter) % perimeter));
        } else {
            const back = perimeter - forward;
            for (const c of corners) if (((from - c.at + perimeter) % perimeter) > 1e-3 && ((from - c.at + perimeter) % perimeter) < back) passed.push(c);
            passed.sort((m, n) => ((from - m.at + perimeter) % perimeter) - ((from - n.at + perimeter) % perimeter));
        }
        return passed.map((c) => c.point.clone());
    }

    /** An ant reached its pixel: the block pops out of the picture (it's carrying it now), and the way home is handed back. */
    private pickUp(ant: Ant): THREE.Vector3[] {
        // A soft pop, a little higher as the picture empties.
        AntAudio.play('pick', 0.9 + 0.4 * (1 - this.board.remaining / Math.max(1, this.board.colors.length)));
        // (Already gone if the vacuum took it while the ant was on its way: it carries one home all the same.)
        if (this.board.colors[ant.pixel] >= 0) {
            this.board.take(ant.pixel);
            this.picture?.pop(ant.pixel);
        }
        return this.pathHome(ant.pixel);
    }

    /** Won: the picture's gone. Lost: every slot waits on a colour with nothing exposed, and no ant is out. */
    private checkEnd(): void {
        if (this.ended || !this.swarm) return;
        if (this.board.remaining === 0 && this.swarm.count === 0) {
            this.ended = true;
            AntEvents.levelEnd(this.levelIndex + 1, true, this.levelSeconds);
            if (this.tutorial) {
                AntEvents.tutorial('complete');
                AntSave.finishTutorial();
                this.tutorial = null;
                this.hud.hideTutorial();
            }
            // The coins: the full reward the first time, a little for a replay.
            const reward = levelReward(this.levelIndex, AntSave.hasWon(this.levelIndex));
            AntSave.markWon(this.levelIndex);
            AntSave.addCoins(reward);
            AntSave.reach(Math.min(this.levelIndex + 1, LEVELS.length - 1));
            // Won without a power-up: maybe a free one (one already unlocked).
            const unlocked = BOOSTERS.filter((b) => b.unlock <= this.levelIndex + 1);
            const drop = !this.boosterUsed && unlocked.length && Math.random() < FREE_DROP_CHANCE
                ? unlocked[Math.floor(Math.random() * unlocked.length)].id
                : null;
            if (drop) {
                AntSave.addBooster(drop, 1);
                AntEvents.booster(drop, 'drop');
            }
            // The last level: no next one yet — a card says more are coming, then the main screen.
            const last = this.levelIndex === LEVELS.length - 1;
            this.hud.celebrate(this.level, reward, drop, () => (last ? this.allDone() : this.travelTo(this.levelIndex + 1)), () => this.onHome());
            return;
        }
        // Nothing can move: no ant out, and on every side no slot has anything of its colour to fetch, and there's no free
        // slot with a tile (not locked) to put in it.
        const canTake = (side: Side) => side.slots.includes(null) && side.rack.frontBodies().some((f) => !side.rack.isLocked(f.column));
        const canWork = (side: Side) => side.slots.some((slot) => !!slot && slot.left > 0 && this.claimableOn(side, slot.color).length > 0);
        const stuck = this.swarm.count === 0 && !this.sides.some((side) => canTake(side) || canWork(side));
        if (stuck) {
            this.ended = true;
            AntEvents.levelEnd(this.levelIndex + 1, false, this.levelSeconds);
            this.hud.showResult(false, () => this.travelTo(this.levelIndex));
        }
    }

    /** Every level done: a card says more are on their way, then the main screen. */
    private allDone(): void {
        AntEvents.allLevelsDone();
        const star = PIXI.Sprite.from('ItemIcon_Star_Gold');
        star.anchor.set(0.5);
        star.scale.set(120 / Math.max(star.texture.width, star.texture.height, 1));
        const picture = new PIXI.Container();
        picture.addChild(star);
        this.hud.showIntro('ALL DONE!', picture, 'MORE LEVELS SOON',
            'You\'ve finished every picture! New levels are on their way — check back soon.', () => this.onHome());
    }

    public resize(): void {
        this.hud?.reposition();
        if (this.picture) this.fitCamera();
    }

    public destroy(): void {
        AntEvents.playing(false);
        if (this.paused) Game.timeScale = this.resumeScale;
        window.removeEventListener('pointerdown', this.onPointerDown);
        window.removeEventListener('resize', this.onWindowResize);
        PlatformHandler.instance.onPause.remove(this.onPlatformPause);
        PlatformHandler.instance.onResume.remove(this.onPlatformResume);
        DebugOverlay.instance.removePanel('ant.debug');
        this.picture?.destroy();
        this.sides.forEach((side) => side.rack.destroy());
        this.swarm?.destroy();
        this.hud?.destroy();
        super.destroy();
    }
}
