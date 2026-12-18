// WallHud.ts
//
// What's over the wall: its bar with its name at the top (and how far off rewinding is), the tray (Tray), the numbers that
// float off a hit, the combo, the flash, the big words when a wall comes down, and the ring that says TAP until the first
// punch. Everything but the tray and the sound button lets taps through to the wall.

import { Game } from 'core/Game';
import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import { Gameplay } from '../ads/Gameplay';
import { WallAnalytics } from '../analytics/WallAnalytics';
import { WallAudio } from '../audio/WallAudio';
import { fx } from '../config/Effects';
import { newLooks } from '../data/Looks';
import { Powers } from '../data/Powers';
import { SHOWS, short } from '../data/WallConfig';
import { WallProgress } from '../data/WallProgress';
import { CREW_BUTTON, CrewButton, CrewPanel } from './CrewRanks';
import { Floater, FloaterActions, FloaterKind, floaterIcon } from './Floater';
import { Frenzy } from './Frenzy';
import { HIT_PILL, HitPill } from './HitPill';
import { HOLD_BUTTON, HoldButton } from './HoldButton';
import { HudBar } from './HudBar';
import { Notice } from './Notice';
import { LookOffer, OFFER_REACH } from './LookOffer';
import { FreeUpgrade } from './FreeUpgrade';
import { fit, frame, ringSprite, sprite, text, write } from './parts';
import { POWER, POWER_REACH, PowerButton } from './PowerButton';
import { RelicButton, RelicPanel, relicsKnown } from './Relics';
import { BRICK_FLY, GEM_FLY, MedalFly, RewindButton, RewindPopup, RewindShow, rewindKnown } from './Rewind';
import { SettingsButton, SettingsPanel } from './Settings';
import { ShopButton, ShopPanel, shopOpen } from './Shop';
import { SWORD_BUTTON, SwordButton } from './SwordButton';
import { TRAY_TOP, Tray, TrayActions, WIDE, WIDE_BADGES } from './Tray';
import { WHEEL, WallWheel } from './WallWheel';
import { Wardrobe, WardrobeActions, dot } from './Wardrobe';

// (y: low enough that the wall's badge clears the cash pill's note over it.)
const BAR = { width: 430, height: 42, y: 112, wideY: 44, color: 0xffb52e, low: 0xff5a3d };
/** Upright, how far down the screen its bar comes (the HUD's units). */
export const BAR_FOOT = BAR.y + BAR.height / 2;
/** Something given: held up this long, and its flight (seconds); the picture and the light behind it, across. */
const GIFT = { held: 1.15, flies: 0.5, size: 140, rays: 330 };
/** A boss's time: under the bar. And the button that calls it back. */
const TIMER = { width: 300, height: 28, below: 40 };
/** A frenzy's time under the bar (and under a boss's). */
const UNDER = { frenzy: 46, timed: 88 };
const RETRY = { width: 330, height: 92, up: 62, wideUp: 90 };
/** The bar's name is this wide at most (its life's beside it). */
const TITLE_WIDTH = 225;
/** The wall's number, on a shield (Mow's): over the bar's left end. */
const WALL_BADGE = { size: 76, in: 6, covers: 38, stroke: 0x1f49a8 };
const FLOATS = 14;
/** How far down the power-ups go for the shop's button over them. */
/** The right column (upright): the gap between its buttons, and the crew's gems under its button. */
const COLUMN = { gap: 10 };
/** Between HOLD's top and the katana's bar. */
const SWORD_GAP = 10;
/** The power-ups' column shrinks to fit over the katana, down to this much of its size. */
const POWERS_FIT = { least: 0.62 };
/** The left column: the gap between the relics' button and the crew's. */
const LEFT_GAP = 22;
/**
 * The left column, upright (rewind, relics, crew, the wheel, then the offer): its buttons this much of their size (room for
 * all of it), the rewind's top, and the gap over and under the wheel.
 */
export const LEFT = { scale: 0.78, top: 196, wheelGap: 14 };
/** The wheel's button reaches this far over its centre (its "!") and under it (its FREE pill), in its sizes. */
const WHEEL_REACH = { up: 0.66, down: 0.92 };
/** The words in the middle: their zone's gap to what's around it, the sides on a wide screen, how narrow and wide it may be, and room for the line under. */
const BANNER = { gap: 14, sides: 24, least: 300, most: 700, subGap: 4 };
/** Half the rewind button (its column's right edge). */
const REWIND_HALF = 59;
/** The offer, upright, between the relics' button and the damage pills: room under and over it, its size (with its flag and timer), and how small or big it may be. */
const OFFER_GAP = { below: 64, above: 26, wide: 172, least: 0.45, most: 0.85 };
/** A video offer's CLAIM can't be pressed for this long after its window opens (seconds). */
const VIDEO_CLAIM_WAIT = 0.8;
/** The circle that says where to tap, across half of it. */
const TAP_RING = 58;
const BUTTON_SIZE = 58;
const WARDROBE_SIZE = 72;
/** The settings' gear (where the sound's button was). */
const SETTINGS_SIZE = 84;
/** The shop's button (ui/Shop), and the gap between the buttons in the row up on the right (wide screens). */
const SHOP_BUTTON = 80;
const TOP_GAP = 12;
/**
 * Wide: the grid of the relics', crew's, wheel's and rewind's buttons: from `x` in from the left (past the boosts), `top` down;
 * a column `step` wide; a button `button` high (the rewind's, with what hangs under it, `rewind`; the wheel's, `gap` more than
 * it reaches); no smaller than `least`; `bottom`: room under it.
 */
const LEFT_WIDE = { x: 24 + 222 + 22, top: WIDE_BADGES.top - 20, step: 140, button: 126, rewind: 236, gap: 12, least: 0.6, bottom: 20 };
/** Wide: the look offer's size under the power-ups. */
const OFFER_WIDE = 0.8;
/** Wide screens: the damage pills' room from the bottom left corner. */
const PILLS_CORNER = { side: 28, bottom: 30 };

export class WallHud extends PIXI.Container {
    private readonly title = text('', 26, 0xffffff);
    /** The wall's number, always there. */
    private readonly badge = new PIXI.Container();
    private readonly number = text('', 34, 0xffffff, WALL_BADGE.stroke, 7);
    private readonly life = text('', 21, 0xffffff, 0x100e18, 6);
    private readonly bar = new HudBar(BAR.width, BAR.height, BAR.color);
    private readonly barBack: PIXI.Container;
    private readonly combo = new PIXI.Container();
    private readonly comboText = text('', 44, 0xffe27a, 0x6a2a0a, 9);
    private comboShown = 1;
    public readonly tray: Tray;
    public readonly wardrobe: Wardrobe;
    public readonly rewindPopup: RewindPopup;
    public readonly rewindShow = new RewindShow();
    private readonly rewindButton: RewindButton;
    /** The relic shop (medals), its button under the rewind's; and hold to punch's button, low on the right. */
    public readonly relicPanel: RelicPanel;
    private readonly relicButton: RelicButton;
    public readonly holdButton = new HoldButton();
    /** The HOLO KATANA's button, over HOLD. */
    public readonly sword = new SwordButton((words, sub) => this.announce(words, sub, 1.3));
    /** The shop (where the platform has purchases), its button under the wardrobe's. */
    public readonly shopPanel: ShopPanel;
    /** The crew's ranks (gems; hats), its button under the shop's. */
    public readonly crewPanel: CrewPanel;
    private readonly crewButton: CrewButton;
    /** The settings: the sound; in the app, RESET DATA and the ads' console. */
    public readonly settingsPanel: SettingsPanel;
    private readonly shopButton: ShopButton;
    private readonly offer: LookOffer;
    private readonly floater: Floater;
    /** PUNCH HARDER's next level for a video, in the offer's slot when it's free. */
    public readonly freeUpgrade: FreeUpgrade;
    /** The small window over the middle (BOSS DEFEATED!, a video's offer): the game goes on under it. */
    public readonly notice = new Notice();
    private readonly frenzy = new Frenzy();
    private readonly powers = Powers.all.map((power) => new PowerButton(power, (words, sub) => this.announce(words, sub, 1)));
    private readonly hitPill = new HitPill();
    private readonly wardrobeButton = new PIXI.Container();
    private wardrobeDot?: PIXI.Container;
    private news = 0;
    /** Medals on their way to the button. */
    private flying = 0;
    private readonly flash = new PIXI.Sprite(PIXI.Texture.WHITE);
    private readonly floats: PIXI.Text[] = [];
    private nextFloat = 0;
    private readonly banner = new PIXI.Container();
    private readonly videoFeedback = new PIXI.Container();
    private readonly videoShade = new PIXI.Graphics();
    private readonly videoMessage = text('', 32, 0xffffff, 0x100e18, 7);
    /** How wide the words in the middle may be (their zone, set by reposition). */
    private bannerWidth = 600;

    /** The crew's ranks are there: gems have been got (a boss), or a rank bought. */
    private get crewThere(): boolean {
        return WallProgress.ranksKnown;
    }

    /** The shop's there: the platform has purchases, and its wall's been reached. */
    private get shopThere(): boolean {
        return shopOpen() && WallProgress.best >= SHOWS.shop;
    }
    private readonly bannerText = text('', 62, 0xffe27a, 0x6a2a0a, 12);
    private readonly bannerSub = text('', 34, 0xbaff8c);
    private readonly tap = new PIXI.Container();
    private readonly ring: PIXI.Sprite;
    private readonly sound: PIXI.Container;
    private barShare = 1;
    private readonly timer = new PIXI.Container();
    private readonly timerBar = new HudBar(TIMER.width, TIMER.height, 0xff3a2e);
    private readonly timerText = text('', 30, 0xffffff, 0x100e18, 7);
    private readonly retry = new PIXI.Container();
    private readonly skull = sprite('ItemIcon_Skull', 58);
    private fightOn = false;
    private clock = 0;

    /** The wheel of fortune: its button (left, under the relics'), its window over everything. */
    public readonly wheel: WallWheel;

    public constructor(actions: TrayActions & { rewind(): void; flaunt(): void; retryBoss(): void; floater: Pick<FloaterActions, 'words' | 'taken'>; wheelBill(): number; freePunch(): void }, looks: WardrobeActions) {
        super();
        this.flash.tint = 0xfff0dc;
        this.flash.alpha = 0;
        this.flash.eventMode = 'none';
        this.barBack = new PIXI.Container();
        this.bar.x = -BAR.width / 2;
        this.bar.setFrom(WALL_BADGE.covers);
        const badge = sprite('Slider_Level02_Icon_Badge_Blue', WALL_BADGE.size);
        this.number.y = -2;
        this.badge.x = -BAR.width / 2 + WALL_BADGE.in;
        this.badge.addChild(badge, this.number);
        this.barBack.addChild(this.bar, this.title, this.life);
        // (In a fight, whose it is after the number, and their life on the right; a wall's life in the middle.)
        this.title.anchor.set(0, 0.5);
        this.title.position.set(-BAR.width / 2 + WALL_BADGE.in + WALL_BADGE.size / 2 + 8, -2);
        this.life.anchor.set(0.5);
        this.life.y = -2;
        this.skull.x = BAR.width / 2 - 14;
        this.skull.visible = false;
        this.barBack.addChild(this.skull, this.badge);
        this.timerBar.x = -TIMER.width / 2;
        this.timer.addChild(this.timerBar, this.timerText);
        this.timer.visible = false;
        this.timer.eventMode = 'none';
        const words = text('FIGHT BOSS!', 42, 0xffffff, 0x6a0f0f, 9);
        words.position.set(28, -4);
        const face = sprite('ItemIcon_Skull', 70);
        face.position.set(-RETRY.width / 2 + 50, -5);
        fit(words, RETRY.width - 130);
        this.retry.addChild(frame('Button01_s_Red', [28, 31, 28, 60], RETRY.width, RETRY.height, 0.85), face, words);
        this.retry.visible = false;
        this.tappable(this.retry, () => actions.retryBoss());
        this.combo.addChild(this.comboText);
        this.combo.visible = false;
        this.tray = new Tray(actions);
        this.wardrobe = new Wardrobe(looks, (open) => {
            this.tray.visible = this.barBack.visible = this.sound.visible = !open;
            this.news = -1;
        });
        this.offer = new LookOffer(looks, (name) => {
            this.announce(`${name}!`, '', 1.1);
            actions.flaunt();
        });
        this.floater = new Floater({
            ...actions.floater,
            // (A video's bubble waits in the look offer's slot, on the HUD, never over the wall; not while an offer's there.)
            slot: () => (this.offer.showing || this.busy ? null : { x: this.offer.x, y: this.offer.y, scale: this.offer.scale.x }),
            offer: (kind, claim, close) => this.offerVideo(kind, actions.floater.words(kind), claim, close),
        });
        this.freeUpgrade = new FreeUpgrade({ give: () => actions.freePunch() });
        this.rewindPopup = new RewindPopup(() => actions.rewind(), (open) => (this.tray.visible = !open), () => this.shopPanel.setOpen(true));
        this.rewindButton = new RewindButton(() => {
            WallAnalytics.buttonTapped('rewind');
            this.rewindPopup.setOpen(true);
        });
        // (What a relic changes shows by itself: the tray reads the progress each frame.)
        this.relicPanel = new RelicPanel((open) => (this.tray.visible = !open), () => undefined);
        this.crewPanel = new CrewPanel((open) => (this.tray.visible = !open));
        this.crewButton = new CrewButton(() => {
            WallAnalytics.buttonTapped('crew');
            this.crewPanel.setOpen(true);
        });
        this.shopPanel = new ShopPanel((open) => (this.tray.visible = !open), (def, medals) => this.announce(medals ? `+${short(medals)} MEDALS` : `${def.name}!`, medals ? `TOTAL ${short(WallProgress.medals)}` : '', 1.8));
        this.shopButton = new ShopButton(() => {
            WallAnalytics.buttonTapped('shop');
            this.shopPanel.setOpen(true);
        });
        this.relicButton = new RelicButton(() => {
            WallAnalytics.buttonTapped('relics');
            this.relicPanel.setOpen(true);
        });
        const back = sprite('Button_Round03_Dark', WARDROBE_SIZE);
        const clothes = sprite('PictoIcon_Clothes', WARDROBE_SIZE * 0.66);
        clothes.y = -3;
        this.wardrobeButton.addChild(back, clothes);
        this.tappable(this.wardrobeButton, () => {
            WallAnalytics.buttonTapped('wardrobe');
            this.wardrobe.setOpen(true);
        });

        for (let i = 0; i < FLOATS; i++) {
            const label = text('', 40, 0xffffff);
            label.visible = false;
            label.eventMode = 'none';
            this.floats.push(label);
        }
        // (Hung from its top middle: it grows down from under the bar, whatever its size.)
        this.bannerText.anchor.set(0.5, 0);
        this.bannerSub.anchor.set(0.5, 0);
        this.banner.addChild(this.bannerText, this.bannerSub);
        this.banner.visible = false;
        this.ring = sprite('Glow_Circle01', 190);
        this.ring.tint = 0xffe27a;
        const tapHand = PIXI.Sprite.from('handHud');
        tapHand.width = tapHand.height = 120;
        tapHand.position.set(-16, -10);
        const tapText = text('TAP!', 54, 0xffffff);
        tapText.y = -92;
        // The circle to tap (as the enemies' are): an orange ring, and one closing in on it again and again.
        // (Drawn smooth: ringSprite, not PIXI.Graphics, whose edges come out jagged.)
        const circle = ringSprite(TAP_RING, 8, 0xff8a1e, { width: 14, color: 0x50190a, alpha: 0.75 });
        const closing = ringSprite(TAP_RING, 5, 0xffb04a, { width: 9, color: 0x46190a, alpha: 0.6 });
        this.tap.addChild(this.ring, circle, closing, tapHand, tapText);
        gsap.fromTo(closing.scale, { x: 1.8, y: 1.8 }, { x: 1, y: 1, duration: 0.75, repeat: -1, ease: 'power1.in' });
        gsap.fromTo(closing, { alpha: 0 }, { alpha: 1, duration: 0.2, repeat: -1, repeatDelay: 0.55 });
        gsap.to(this.ring.scale, { x: this.ring.scale.x * 1.35, y: this.ring.scale.y * 1.35, duration: 0.5, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(tapHand, { y: 14, duration: 0.4, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        this.tap.visible = false;

        // (The settings, where the sound's button was: the sound's in them.)
        this.settingsPanel = new SettingsPanel((open) => (this.tray.visible = !open));
        this.sound = new SettingsButton(SETTINGS_SIZE, () => this.settingsPanel.setOpen(true));
        this.addChild(this.frenzy.glow, this.flash, this.floater, this.barBack, ...this.floats, this.timer, this.frenzy, this.combo, this.tap, this.retry, this.tray, this.hitPill, this.sound, this.wardrobeButton, this.rewindButton, this.relicButton, this.holdButton, this.sword, this.shopButton, this.crewButton, ...this.powers, this.offer, this.freeUpgrade, this.banner, this.notice, this.wardrobe, this.rewindPopup, this.relicPanel, this.shopPanel, this.crewPanel, this.settingsPanel, this.rewindShow);
        this.wheel = new WallWheel({
            bill: () => actions.wheelBill(),
            cash: (amount, at) => this.gotCash(amount, at),
            bricks: (count, at) => this.flyBricks(at, count),
            frenzy: () => this.startFrenzy(),
        }, 'Baloo2-ExtraBold');
        this.addChild(this.wheel);
        this.videoFeedback.addChild(this.videoShade, this.videoMessage);
        this.videoFeedback.visible = false;
        this.videoFeedback.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.videoFeedback.on('pointertap', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.addChild(this.videoFeedback);
        [this.barBack, this.combo, this.banner, this.tap].forEach((child) => (child.eventMode = 'none'));
        this.reposition();
    }

    private tappable(target: PIXI.Container, action: () => void): void {
        target.eventMode = 'static';
        target.cursor = 'pointer';
        // (Not a punch too.)
        target.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            action();
        });
    }


    // ---------------------------------------------------------------- the wall

    public setWall(number: number): void {
        write(this.number, String(number), WALL_BADGE.size - 22);
        gsap.killTweensOf(this.badge.scale);
        this.badge.scale.set(1.35);
        gsap.to(this.badge.scale, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.4)' });
    }

    /** The life left, and all of it (a wall's, an enemy's), on the bar. */
    public setLife(left: number, total: number): void {
        // (Never 0 while there's any.)
        const shown = left > 0 ? Math.max(1, Math.ceil(left)) : 0;
        write(this.life, `${short(shown)} / ${short(Math.ceil(total))}`, this.fightOn ? BAR.width - TITLE_WIDTH - 60 : BAR.width - 120);
    }

    /** A fight: what's on the bar, the boss's time (seconds, and its share), whether it can be called back; none. */
    public setFight(fight?: { title: string; boss: boolean; seconds?: number; timeShare?: number; retry: boolean }): void {
        this.fightOn = !!fight;
        this.skull.visible = !!fight?.boss;
        this.title.visible = !!fight;
        this.life.anchor.x = fight ? 1 : 0.5;
        this.life.x = fight ? BAR.width / 2 - (fight.boss ? 48 : 18) : 14;
        this.timer.visible = fight?.seconds !== undefined && !this.busy;
        this.retry.visible = !!fight?.retry && !this.busy;
        if (!fight) return;
        write(this.title, fight.title, TITLE_WIDTH - (fight.boss ? 45 : 20));
        if (fight.seconds === undefined) return;
        this.timerBar.setShare(fight.timeShare ?? 1);
        write(this.timerText, String(Math.max(0, Math.ceil(fight.seconds))));
        // (The last of it.)
        this.timerText.scale.set(fight.seconds < 6 ? 1.15 + 0.15 * Math.sin(this.clock * 12) : 1);
        this.timerText.tint = fight.seconds < 6 ? 0xffd23c : 0xffffff;
    }

    public setShare(share: number, jolt = false): void {
        this.barShare = share;
        const strong = fx('barJolt');
        if (!jolt || strong <= 0) return;
        gsap.killTweensOf(this.barBack.scale);
        this.barBack.scale.set(1 + 0.04 * strong, 1 + 0.1 * strong);
        gsap.to(this.barBack.scale, { x: 1, y: 1, duration: 0.2 });
    }

    /** A number off a hit, at (x, y) in the HUD's units. */
    public float(value: string, x: number, y: number, color = 0xffffff, size = 1): void {
        if (fx('numbers') <= 0) return;
        size *= fx('numbers');
        const label = this.floats[this.nextFloat];
        this.nextFloat = (this.nextFloat + 1) % FLOATS;
        gsap.killTweensOf([label, label.scale]);
        label.text = value;
        label.style.fill = color;
        label.visible = true;
        label.alpha = 1;
        label.position.set(x + (Math.random() - 0.5) * 50, y - 30);
        label.scale.set(0.5 * size);
        gsap.to(label.scale, { x: size, y: size, duration: 0.12, ease: 'back.out(3)' });
        gsap.to(label, { y: label.y - 90, duration: 0.7, ease: 'power1.out' });
        gsap.to(label, {
            alpha: 0, duration: 0.25, delay: 0.45, onComplete: () => {
                label.visible = false;
            }
        });
    }

    public flashScreen(alpha: number, seconds: number): void {
        gsap.killTweensOf(this.flash);
        this.flash.alpha = Math.min(1, alpha * fx('flash'));
        gsap.to(this.flash, { alpha: 0, duration: seconds, ease: 'power1.out' });
    }

    /** Big words, then gone. */
    public announce(words: string, sub: string, seconds = 1.1): void {
        if (fx('words') <= 0) return;
        gsap.killTweensOf([this.banner, this.banner.scale]);
        // (Over everything but the panels, shrunk to the clear zone between the side columns: see reposition.)
        this.bannerText.text = words;
        fit(this.bannerText, this.bannerWidth);
        this.bannerSub.text = sub;
        fit(this.bannerSub, this.bannerWidth);
        this.bannerSub.y = this.bannerText.height + BANNER.subGap;
        this.banner.visible = true;
        this.banner.alpha = 1;
        this.banner.scale.set(0.3);
        gsap.to(this.banner.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2.4)' });
        gsap.to(this.banner, {
            alpha: 0, duration: 0.25, delay: seconds, onComplete: () => {
                this.banner.visible = false;
            }
        });
    }

    /** The ring that says TAP, at (x, y) in the HUD's units; or gone. */
    public setTapHint(on: boolean, x = 0, y = 0): void {
        this.tap.visible = on;
        this.tap.position.set(x, y);
    }

    /** The combo's factor at (x, y), the HUD's units (1: none). */
    public setCombo(mult: number, x = 0, y = 0): void {
        this.combo.visible = mult > 1;
        if (mult <= 1) {
            this.comboShown = 1;
            return;
        }
        this.combo.position.set(x, y);
        if (mult === this.comboShown) return;
        this.comboShown = mult;
        write(this.comboText, `x${mult} COMBO`);
        gsap.killTweensOf(this.combo.scale);
        this.combo.scale.set(1.5);
        gsap.to(this.combo.scale, { x: 1, y: 1, duration: 0.25, ease: 'back.out(2)' });
    }

    // ---------------------------------------------------------------- frame

    /** Something given: big in the middle in a burst of light, then off to its card (`tint`: a tool's metal's colour). */
    public showGift(icon: string, words: string, sub: string, to: () => PIXI.Point, tint?: string): void {
        const screen = Game.overlayScreenData;
        if (!screen) return;
        const from = new PIXI.Point(screen.center.x, screen.topLeft.y + screen.height * 0.47);
        const rays = sprite('Image_Effect_Rotate', GIFT.rays);
        const big = sprite(icon, GIFT.size);
        if (tint) {
            const metal = PIXI.Sprite.from(`${icon}_metal`);
            metal.anchor.set(0.5);
            metal.tint = PIXI.utils.string2hex(tint);
            big.addChild(metal);
        }
        const size = big.scale.x;
        const show = new PIXI.Container();
        show.eventMode = 'none';
        rays.position.copyFrom(from);
        big.position.copyFrom(from);
        show.addChild(rays, big);
        this.addChildAt(show, this.getChildIndex(this.wardrobe));
        this.announce(words, sub, 1.3);
        WallAudio.play('tool');
        gsap.fromTo(rays, { alpha: 0 }, { alpha: 0.9, duration: 0.25 });
        gsap.to(rays, { rotation: 2, duration: 2, ease: 'none' });
        gsap.to(rays, { alpha: 0, duration: 0.3, delay: GIFT.held });
        gsap.fromTo(big.scale, { x: 0, y: 0 }, { x: size, y: size, duration: 0.5, ease: 'back.out(2.4)' });
        const state = { t: 0 };
        gsap.to(state, {
            t: 1, duration: GIFT.flies, delay: GIFT.held, ease: 'power2.in', onUpdate: () => {
                const { t } = state;
                const end = to();
                big.position.set(from.x + (end.x - from.x) * t, from.y + (end.y - from.y) * t - Math.sin(t * Math.PI) * 60);
                big.scale.set(size * (1 - 0.62 * t));
            }, onComplete: () => {
                WallAudio.play('claim');
                // (The rays turn on past this: on something gone, that throws every frame.)
                gsap.killTweensOf([rays, big, big.scale]);
                show.destroy({ children: true });
            }
        });
    }

    /** One floats across: now (debug), or in a moment. */
    public floatNow(kind: FloaterKind): void {
        this.floater.appear(kind);
    }
    public floatSoon(kind: FloaterKind): void {
        this.floater.bring(kind);
    }

    /** Free cash got, at (x, y). */
    public gotCash(amount: number, at: PIXI.Point): void {
        this.float(`+${short(amount)}`, at.x, at.y, 0xbaff8c, 1.5);
        this.tray.gotCash(at);
        WallAudio.play('coins', 1, 1.15);
    }

    public startFrenzy(): void {
        this.frenzy.start();
        this.announce('FRENZY!', '', 1);
        WallAudio.play('tool', 1, 1.2);
    }

    /** Medals won, from (x, y) to the button that counts them. */
    public flyMedals(from: PIXI.Point, count: number): void {
        this.flying++;
        WallAudio.play('tool', 0.9, 1.15);
        const fly = new MedalFly(from, this.rewindButton.target, count, (some, last) => {
            this.rewindButton.got(some);
            if (last) this.flying--;
        });
        this.addChildAt(fly, this.getChildIndex(this.wardrobe));
    }

    /** Bricks won (the wheel's): up from where they were won, then to the bricks' counter, counted in as the last lands. */
    public flyBricks(from: PIXI.Point, count: number): void {
        this.flying++;
        WallAudio.play('tool', 0.9, 1.1);
        const fly = new MedalFly(from, this.toLocal(this.tray.bricksTarget), count, (_some, last) => {
            if (!last) return;
            WallProgress.addBricks(count);
            this.flying--;
        }, BRICK_FLY);
        this.addChildAt(fly, this.getChildIndex(this.wardrobe));
    }

    /** A fight's gems: up from where the gem turned, then to the crew's button (which jumps as they come). */
    public flyGems(from: PIXI.Point, count: number): void {
        this.flying++;
        WallAudio.play('tool', 0.9, 1.3);
        const fly = new MedalFly(from, this.crewButton.target, count, (_some, last) => {
            this.crewButton.got();
            if (last) this.flying--;
        }, GEM_FLY);
        this.addChildAt(fly, this.getChildIndex(this.wardrobe));
    }

    /**
     * A video's bubble tapped: what the video gives, CLOSE (the bubble goes) and CLAIM (with the video's icon, pressable only
     * after a moment, so a tap that opened the window can't start the ad).
     */
    private offerVideo(kind: FloaterKind, reward: string, claim: () => void, close: () => void): void {
        this.notice.show({
            title: kind === 'chest' ? 'GOLDEN CHEST!' : 'DOUBLE IT!',
            icon: floaterIcon(kind),
            lines: [
                { words: reward, size: 46, color: 0xffe14a },
                { words: 'WATCH AN AD TO GET IT', size: 28, color: 0xffffff },
            ],
            buttons: [
                { label: 'CLOSE', color: 'Gray', action: () => {
                    this.notice.hide();
                    close();
                } },
                { label: 'CLAIM', color: 'Green', video: true, wait: VIDEO_CLAIM_WAIT, action: () => {
                    this.notice.hide();
                    claim();
                } },
            ],
        });
    }

    /** A wall's there to be hit, and the player's begun (the scene says). */
    public playing = false;

    /** Something's open over the wall. */
    public get busy(): boolean {
        return this.wardrobe.isOpen || this.rewindPopup.isOpen || this.relicPanel.isOpen || this.shopPanel.isOpen || this.crewPanel.isOpen || this.settingsPanel.isOpen || this.rewindShow.visible || !!this.wheel?.open;
    }

    /** How many new things there are to wear, on the wardrobe's button. */
    private showNews(): void {
        const news = newLooks();
        if (news === this.news) return;
        const more = news > this.news && this.news >= 0;
        this.news = news;
        this.wardrobeDot?.destroy({ children: true });
        this.wardrobeDot = news > 0 ? this.wardrobeButton.addChild(dot(WARDROBE_SIZE / 2 - 8, -WARDROBE_SIZE / 2 + 10, news)) : undefined;
        if (!more) return;
        gsap.killTweensOf(this.wardrobeButton.scale);
        this.wardrobeButton.scale.set(1.35);
        gsap.to(this.wardrobeButton.scale, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1, 0.35)' });
    }

    public update(delta: number): void {
        const videoStatus = Gameplay.videoStatus;
        this.videoFeedback.visible = videoStatus !== 'idle';
        this.videoFeedback.eventMode = videoStatus === 'loading' ? 'static' : 'none';
        this.videoShade.visible = videoStatus === 'loading';
        if (videoStatus !== 'idle') {
            this.videoMessage.text = videoStatus === 'loading' ? 'LOADING VIDEO...' : 'VIDEO NOT COMPLETED';
            const full = Game.overlayScreenData;
            if (full) fit(this.videoMessage, Math.max(100, Math.min(500, full.width - 30)));
        }
        this.tray.update(delta);
        // (From the first upgrade on: there's something to see it grow by.)
        this.hitPill.visible = WallProgress.best > 1 && !this.wardrobe.isOpen && !this.rewindPopup.isOpen && !this.relicPanel.isOpen;
        // (Upright, over the weapon's card; on a wide screen down in the bottom left, which is free there, so the right isn't
        // crowded: the crew's pill over it.)
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen && screen.width > screen.height * 1.15) {
            // (Bottom left; beside the boosts' column, under the buttons' grid, where the boosts come down to them.)
            const y = screen.topLeft.y + screen.height - PILLS_CORNER.bottom - HIT_PILL.height / 2;
            const boostsEnd = screen.topLeft.y + this.tray.wideBadgesBottom;
            const aside = y - this.hitPill.reachUp < boostsEnd + 10 && y - this.hitPill.reachUp > this.leftWideBottom;
            this.hitPill.position.set(screen.topLeft.x + (aside ? LEFT_WIDE.x : PILLS_CORNER.side) + HIT_PILL.width / 2, y);
        } else this.hitPill.position.copyFrom(this.tray.hitSpot);
        this.placeCrew();
        this.placeOffer();
        if (screen && screen.width > screen.height * 1.15) this.placePowersWide(screen);
        this.powers.forEach((button) => button.update(delta, !this.busy));
        if (this.hitPill.visible) this.hitPill.update(delta, this.combo.visible ? this.comboShown : 1);
        this.wardrobe.update();
        this.showNews();
        this.bar.setShare(this.barShare);
        this.clock += delta;
        this.bar.setColor(this.fightOn ? 0xe0342e : this.barShare < 0.3 ? BAR.low : BAR.color);
        if (this.retry.visible) this.retry.scale.set(1 + 0.04 * Math.sin(this.clock * 6));
        this.wardrobeButton.visible = WallProgress.best >= SHOWS.wardrobe && !this.wardrobe.isOpen;
        this.rewindButton.visible = rewindKnown() && !this.wardrobe.isOpen && !this.rewindPopup.isOpen;
        if (this.wardrobeButton.visible) WallAnalytics.buttonShown('wardrobe');
        if (this.rewindButton.visible) WallAnalytics.buttonShown('rewind');
        if (this.rewindButton.visible) this.rewindButton.update(delta, this.barShare, this.flying > 0);
        this.relicButton.visible = relicsKnown() && !this.busy;
        if (this.relicButton.visible) {
            WallAnalytics.buttonShown('relics');
            this.relicButton.update(delta);
        }
        // (Hold to punch's button: from its wall on, while there's something to hit.)
        this.holdButton.visible = WallProgress.holdButton && !this.busy;
        if (this.holdButton.visible) WallAnalytics.buttonShown('hold');
        this.holdButton.latching = WallProgress.autoHold;
        this.settingsPanel.update(delta);
        this.shopPanel.update();
        this.wheel.update(delta, this.busy);
        this.holdButton.update(delta, WallProgress.holdRateWhile(this.holdButton.holding));
        this.sword.update(delta, !this.busy);
        // (The shop: only where the platform has purchases.)
        this.shopButton.visible = this.shopThere && !this.busy;
        if (this.shopButton.visible) {
            WallAnalytics.buttonShown('shop');
            this.shopButton.update(delta);
        }
        // (The crew's ranks: from the first gems on.)
        this.crewButton.visible = this.crewThere && !this.busy;
        if (this.crewButton.visible) {
            WallAnalytics.buttonShown('crew');
            this.crewButton.update(delta);
        }
        this.rewindPopup.update(delta);
        // (No new look offer while a video's bubble is in its slot.)
        this.offer.update(delta, this.playing && !this.busy && !this.floater.docked, this.busy);
        this.floater.update(delta, this.playing, !this.busy);
        // (The free upgrade: in the offer's slot, only while nothing else is.)
        this.freeUpgrade.position.copyFrom(this.offer.position);
        this.freeUpgrade.scale.copyFrom(this.offer.scale);
        this.freeUpgrade.update(delta, this.playing && !this.busy, !this.offer.showing && !this.floater.docked);
        this.notice.update(delta);
        this.frenzy.update(delta, this.playing || this.fightOn, !this.busy);
        this.frenzy.y = this.barBack.y + (this.timer.visible ? UNDER.timed : UNDER.frenzy);
        this.rewindShow.update(delta);
    }

    /**
     * Upright, the offer goes down the left: in the gap between the relics' button and the weapon's damage over its card,
     * as big as fits there (it follows the cards as they come).
     */
    /** The crew's button under the relics', as theirs (beside it on a wide screen); in their place before there are relics (a rewind). */
    private placeCrew(): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (!screen) return;
        const wide = screen.width > screen.height * 1.15;
        const scale = wide ? 1 : LEFT.scale;
        for (const button of [this.rewindButton, this.relicButton, this.crewButton]) {
            // (Not mid-pop: a tap's pop comes back to it.)
            if (button.rest !== scale || !gsap.isTweening(button.scale)) button.scale.set(scale);
            button.rest = scale;
        }
        if (wide) {
            this.placeLeftWide(screen);
            return;
        }
        if (relicsKnown()) this.crewButton.position.set(this.relicButton.x, this.relicButton.y + (CREW_BUTTON + LEFT_GAP) * scale);
        else this.crewButton.position.copyFrom(this.relicButton.position);
        // (The wheel's button next: under the crew's (the relics' when it isn't there). On a wide screen the row would run onto
        // the gate, so under the relics' (the boost), where it's clear.)
        const last = this.crewThere ? this.crewButton : this.relicButton;
        const size = WHEEL.button;
        this.wheel.button.position.set(last.x, last.y + (CREW_BUTTON / 2) * scale + LEFT.wheelGap + size * WHEEL_REACH.up);
    }

    /**
     * Wide: the rewind's, the relics', the crew's and the wheel's buttons in a grid beside the boosts (right of their column,
     * left of the wall), in as many columns as there's room for, smaller only if their rows don't fit the height over the
     * damage pills.
     */
    private placeLeftWide(screen: { topLeft: PIXI.Point; width: number; height: number; center: PIXI.Point }): void {
        const { topLeft, height, center } = screen;
        // (Each with its height: the rewind's last, its flag and medals hanging under it.)
        const items: { item: PIXI.Container; tall: number }[] = [];
        if (relicsKnown()) items.push({ item: this.relicButton, tall: LEFT_WIDE.button });
        if (this.crewThere) items.push({ item: this.crewButton, tall: LEFT_WIDE.button });
        if (WallProgress.best >= WHEEL.fromWall) items.push({ item: this.wheel.button, tall: WHEEL.button * (WHEEL_REACH.up + WHEEL_REACH.down) + LEFT_WIDE.gap });
        if (rewindKnown()) items.push({ item: this.rewindButton, tall: LEFT_WIDE.rewind });
        const from = topLeft.x + LEFT_WIDE.x;
        const gate = center.x - WIDE.gate * height;
        const top = topLeft.y + LEFT_WIDE.top;
        const room = topLeft.y + height - LEFT_WIDE.bottom - top;
        // Row by row, as many across as fit before the wall; a row as tall as its tallest; smaller only if they don't fit.
        let scale = 1;
        let columns = 1;
        const rowsTall = (count: number): number[] => {
            const rows: number[] = [];
            items.forEach(({ tall }, i) => {
                const row = Math.floor(i / count);
                rows[row] = Math.max(rows[row] ?? 0, tall);
            });
            return rows;
        };
        for (; scale > LEFT_WIDE.least; scale -= 0.02) {
            columns = Math.max(1, Math.min(items.length, Math.floor((gate - from) / (LEFT_WIDE.step * scale))));
            if (rowsTall(columns).reduce((sum, tall) => sum + tall, 0) * scale <= room) break;
        }
        scale = Math.max(LEFT_WIDE.least, scale);
        const rows = rowsTall(columns);
        this.leftWideBottom = top + rows.reduce((sum, tall) => sum + tall, 0) * scale;
        items.forEach(({ item, tall }, i) => {
            const row = Math.floor(i / columns);
            const x = from + ((i % columns) + 0.5) * LEFT_WIDE.step * scale;
            const rowTop = top + rows.slice(0, row).reduce((sum, height) => sum + height, 0) * scale;
            if (item === this.wheel.button) {
                item.scale.set(scale);
                item.position.set(x, rowTop + WHEEL.button * WHEEL_REACH.up * scale);
                return;
            }
            const button = item as PIXI.Container & { rest: number };
            if (button.rest !== scale || !gsap.isTweening(button.scale)) button.scale.set(scale);
            button.rest = scale;
            // (From its top: the rewind's flag and medals are under its button.)
            const half = (item === this.rewindButton ? LEFT_WIDE.button : tall) / 2;
            item.position.set(x, rowTop + (half + 8) * scale);
        });
    }

    /** Wide: where the buttons' grid ends (the damage pills go under it when the boosts are in their way). */
    private leftWideBottom = 0;

    /** Wide: the power-ups' column by the cards' left edge, and the look offer under it (or beside it, when it's short). */
    private placePowersWide(screen: { topLeft: PIXI.Point; height: number }): void {
        const side = this.tray.wideLeft - 20 - POWER.size / 2;
        const top = screen.topLeft.y + WIDE.top + 4;
        this.powers.forEach((button, i) => button.position.set(side, top + i * POWER.every));
        const below = top + (this.powers.length - 1) * POWER.every + POWER_REACH.down + 14 + OFFER_REACH.up * OFFER_WIDE;
        const room = below + OFFER_REACH.down * OFFER_WIDE <= screen.topLeft.y + screen.height - 20;
        this.offer.scale.set(OFFER_WIDE);
        if (room) this.offer.position.set(side, below);
        else this.offer.position.set(side - POWER.size / 2 - 16 - (OFFER_GAP.wide * OFFER_WIDE) / 2, top - POWER_REACH.up + OFFER_REACH.up * OFFER_WIDE);
    }

    /** The bottom of what's in the left column over the offer (the wheel's pill, the crew's or the relics' button). */
    private get leftBottom(): number {
        const scale = LEFT.scale;
        if (this.wheel.button.visible) return this.wheel.button.y + WHEEL.button * WHEEL_REACH.down + LEFT.wheelGap;
        return (this.crewThere ? this.crewButton.y : this.relicButton.y) + (CREW_BUTTON / 2) * scale + LEFT.wheelGap;
    }

    private placeOffer(): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (!screen || screen.width > screen.height * 1.15) return;
        // (Between the relics' button and the top of the damage pills, both of them, a clear gap over and under.)
        // (Under the crew's button when it's there, the relics' when not.)
        const top = this.leftBottom;
        const bottom = this.hitPill.y - this.hitPill.reachUp - OFFER_GAP.above;
        const tall = OFFER_REACH.up + OFFER_REACH.down;
        const scale = Math.max(OFFER_GAP.least, Math.min(OFFER_GAP.most, (bottom - top) / tall));
        this.offer.scale.set(scale);
        // (Hung from the top: never up into the wheel; when there's too little room it's the gap under it that goes.)
        this.offer.position.set(screen.topLeft.x + 14 + (OFFER_GAP.wide * scale) / 2, top + OFFER_REACH.up * scale);
    }

    public reposition(): void {
        const full = Game.overlayScreenData;
        if (!full) return;
        // (The flash over all of it; the rest clear of the phone's corners, camera and gesture bar.)
        this.flash.position.copyFrom(full.topLeft);
        this.flash.width = full.width;
        this.flash.height = full.height;
        const screen = Game.safeScreenData ?? full;
        const { topLeft } = screen;
        const wide = screen.width > screen.height * 1.15;
        const barY = topLeft.y + (wide ? BAR.wideY : BAR.y);
        this.barBack.position.set(screen.center.x, barY);
        this.timer.position.set(screen.center.x, barY + TIMER.below);
        this.frenzy.reposition(screen.center.x, barY + UNDER.frenzy);
        this.retry.position.set(screen.center.x, topLeft.y + screen.height - (wide ? RETRY.wideUp : TRAY_TOP + RETRY.up));
        this.rewindPopup.reposition();
        this.notice.reposition();
        // (The cards first: on a wide screen the power-ups go by them.)
        this.tray.reposition();
        // Down the right side (on a wide screen, by the cards): the power-ups, and under them what's offered.
        const side = wide ? this.tray.wideLeft - 20 - POWER.size / 2 : topLeft.x + screen.width - 14 - POWER.size / 2;
        // The right column, upright: the wardrobe's button, then the shop's and the crew's (those that are there), then the
        // power-ups. (On a wide screen the first are in a row up top instead.)
        const wardrobeY = topLeft.y + 54;
        let columnY = wardrobeY + WARDROBE_SIZE / 2 + COLUMN.gap;
        const shopY = columnY + SHOP_BUTTON / 2;
        if (this.shopThere) columnY += SHOP_BUTTON + COLUMN.gap;
        const powersTop = wide ? topLeft.y + 160 : Math.max(topLeft.y + 182, columnY + POWER.size / 2 + 6);
        this.powers.forEach((button, i) => button.position.set(side, powersTop + i * POWER.every));
        if (wide) this.placePowersWide(screen);
        this.rewindShow.reposition();
        const leftScale = wide ? 1 : LEFT.scale;
        // (Upright, down the left; on a wide screen in a grid beside the boosts: placeCrew.)
        this.rewindButton.position.set(topLeft.x + 16 + 60 * leftScale, topLeft.y + LEFT.top);
        // (Under the rewind's, past its strip.)
        this.relicButton.position.set(this.rewindButton.x, this.rewindButton.y + 248 * leftScale);
        this.relicPanel.reposition();
        // (The wheel's button: placed with the crew's, placeCrew(); its window over all of it.)
        this.placeCrew();
        this.wheel.reposition({ x: full.topLeft.x, y: full.topLeft.y, width: full.width, height: full.height });
        this.videoShade.clear().beginFill(0x000000, 0.7).drawRect(full.topLeft.x - 100, full.topLeft.y - 100, full.width + 200, full.height + 200).endFill();
        this.videoMessage.position.set(full.center.x, full.center.y);
        // (Hold to punch: low on the right, where the thumb is, over the cards.)
        const holdBottom = topLeft.y + screen.height - (wide ? 24 : TRAY_TOP + 16) - HOLD_BUTTON.size / 2;
        this.holdButton.position.set(wide ? screen.center.x + 260 : topLeft.x + screen.width - 18 - HOLD_BUTTON.size / 2, holdBottom);
        // (The katana's over it: its bar clear of HOLD's top.)
        this.sword.position.set(this.holdButton.x, holdBottom - HOLD_BUTTON.size / 2 - SWORD_GAP - SWORD_BUTTON.bar.below - SWORD_BUTTON.bar.height - SWORD_BUTTON.size / 2);
        // (Upright, the power-ups' column comes down to the katana's: closer, and smaller if it has to be, to end clear of it.)
        if (!wide) {
            const room = this.sword.y - SWORD_BUTTON.size / 2 - SWORD_GAP - powersTop;
            const tall = (this.powers.length - 1) * POWER.every + POWER_REACH.down;
            const fit = Math.max(POWERS_FIT.least, Math.min(1, room / tall));
            this.powers.forEach((button, i) => {
                button.setRest(fit);
                button.position.set(side + (POWER.size / 2) * (1 - fit), powersTop - POWER_REACH.up * (1 - fit) + i * POWER.every * fit);
            });
        } else this.powers.forEach((button) => button.setRest(1));
        // The words in the middle: in the clear zone between the side columns (the rewind's and relics' buttons on the left,
        // the power-ups on the right), its top just under the bar and its timer, centred across.
        const zoneLeft = wide ? topLeft.x + BANNER.sides : this.rewindButton.x + REWIND_HALF * leftScale + BANNER.gap;
        const zoneRight = side - POWER.size / 2 - BANNER.gap;
        const zoneTop = barY + UNDER.timed + BANNER.gap;
        // (Centred on the screen, under the bar, as wide as the narrower side's room allows: the zone's own middle is off to
        // one side on a wide screen, where the power-ups and cards take the right.)
        const middle = screen.center.x;
        const room = 2 * Math.min(middle - zoneLeft, zoneRight - middle);
        this.bannerWidth = Math.max(BANNER.least, Math.min(BANNER.most, room));
        this.banner.position.set(middle, zoneTop);
        this.wardrobe.reposition();
        // (The wardrobe top right; the sound on the other side, or beside it where the cash is there.)
        const right = topLeft.x + screen.width;
        this.wardrobeButton.position.set(right - 18 - WARDROBE_SIZE / 2, wardrobeY);
        // (The shop's under the wardrobe's; on a wide screen, beside it.)
        this.shopButton.position.set(wide ? this.wardrobeButton.x - WARDROBE_SIZE / 2 - TOP_GAP - SHOP_BUTTON / 2 : this.wardrobeButton.x, wide ? this.wardrobeButton.y : shopY);
        this.crewPanel.reposition();
        this.shopPanel.reposition();
        this.settingsPanel.reposition();
        // (Upright, the settings top left; on a wide screen in the row on the right, centred on the wardrobe's line, past the
        // shop's when it's there.)
        const rowLeft = this.shopThere ? this.shopButton.x - SHOP_BUTTON / 2 : this.wardrobeButton.x - WARDROBE_SIZE / 2;
        this.sound.position.set(wide ? rowLeft - TOP_GAP - SETTINGS_SIZE / 2 : topLeft.x + 14 + SETTINGS_SIZE / 2, wide ? this.wardrobeButton.y : topLeft.y + 48);
    }

    public override destroy(): void {
        this.tray.stop();
        gsap.killTweensOf(this);
        const kill = (container: PIXI.Container) => {
            gsap.killTweensOf([container, container.scale]);
            container.children.forEach((child) => kill(child as PIXI.Container));
        };
        kill(this);
        super.destroy({ children: true });
    }
}
