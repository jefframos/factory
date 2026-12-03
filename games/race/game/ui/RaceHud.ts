// RaceHud.ts
//
// The race's HUD, the synthwave racer's (games/race/racing-hud-package: mockup-v1; its panels drawn by
// tools/build-hud.mjs: dark indigo glass, a cyan glow, a rim pink to cyan):
//  - top: the race's progress (a slim pill, each rival a white dot, the player a yellow one, the finish's flag at its
//    end), in the screen's middle; the place under it (big, leaning: 3 /6; POS small over the count);
//  - top right: the money (the cash, its count), and beside it the garage button (blue: the race left at any time);
//  - bottom middle: the speed (its mph, a row of segments blue to lilac lit as far as the speed's of the top), and under
//    it the fuel (lying along: the gas can in its round head, its segments red to pink from the left, dark when used;
//    blinking when low);
//  - bottom right: the nitro: its gauge (standing up beside the button: the lightning bolt in its head filling with
//    colour from the foot as it charges, its segments cyan; the bolts picked up fly into it) and its round button (the
//    bottle in it, its charge a ring round it; lit only when it can be fired; burning, it glows); the magnet's badge
//    over it while it pulls (or offered at a race's start).
// At the finish, the end screen (RaceResult: the medal, the title, the stars, the rewards counting in, the garage and the
// next race). A white flash between races. A pickup taken on the road flies in an arc to the money, the nitro or the fuel.
// Nothing's drawn again each frame: the segments are tinted sprites, changed only when what they show changes.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { baked, cash, glyph, icon, slice } from './hudArt';
import { text, write } from './parts';
import { RingGauge, glowSprite } from './RingGauge';
import { COIN, hudIcon } from './synthKit';
import { RaceResult, type RaceOutcome } from './RaceResult';
import { MyCarsPanel } from './MyCarsPanel';
import { RaceAnalytics } from '../analytics/RaceAnalytics';
import type { CarOffer } from '../data/CarJourney';
import { pauseSign } from './Settings';

/** A HUD panel's sprite (a texture of tools/build-hud.mjs, at twice its size): `size` its width (design units), its middle on 0, 0. */
function panel(frame: string, width: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(frame);
    made.anchor.set(0.5);
    made.scale.set(width / Math.max(1, made.texture.width));
    return made;
}

/** A picture `size` across (its longer side), its middle on 0, 0. */
function picture(frame: string, size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(frame);
    made.anchor.set(0.5);
    made.scale.set(size / Math.max(1, made.texture.width, made.texture.height));
    return made;
}

/** Italic, as the racer's numbers: leaning. */
const ITALIC = -0.2;

/** The place (under the progress, its middle): the number's size, the count's, POS's (small, over the count); how far under the progress. */
const PLACE = { number: 84, of: 36, label: 19, below: 20 };
/**
 * The progress: its height, its share of the screen's width (most, least), the markers' sizes, how far down; on an
 * upright screen a row of its own under the money (how far down, its share of the width: all of it shown, always).
 */
const LINE = { height: 26, share: 0.42, most: 560, least: 160, marker: 30, dot: 16, top: 44, uprightTop: 104, upright: 0.86 };
/** The money's panel (its size), the cash's size; the garage button's size, the gap between them. */
/** The tap to start (design units): where down the screen (a share), the words' size, the hint's, the hand's, how far it slides. */
/** The start's words beyond LEVEL N and TAP TO START (off: kept clean): what the level brings in, SLIDE TO STEER. */
export const START_WORDS = { brings: false, hint: false };

const START = { at: 0.56, words: 64, hint: 26, hand: 110, swing: 120, band: 190 };

const MONEY = { width: 196, height: 64, icon: 58, button: 54, gap: 10, top: 44 };
/** The nitro: its button's size, the bottle's, its ring's thickness and colours, how far in from the corner. */
const NITRO_UI = { size: 140, bottle: 80, ringWidth: 7, right: 16, bottom: 16, color: 0x00e5ff, full: 0x8df3ff, empty: 0x1a1240 };
/**
 * The nitro calling for a tap once it's this full (and not burning): its face lit neon green and a green glow behind it,
 * breathing, the button swelling with it (a debug switch: on); how fast (per s), how much bigger at most; the face's
 * radius (a share of the button's size: its dark middle).
 */
export const NITRO_CALL = { on: true, from: 0.5, color: 0x39ff6a, speed: 6, swell: 0.08, face: 0.37 };

/** The nitro button's face lit (neon green, brighter in the middle): a disc `size` across, white to tint. */
function litFace(size: number): PIXI.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d')!;
    const fill = g.createRadialGradient(64, 54, 6, 64, 64, 64);
    fill.addColorStop(0, '#d8ffe2');
    fill.addColorStop(0.45, '#39ff6a');
    fill.addColorStop(1, '#0a8f34');
    g.fillStyle = fill;
    g.beginPath();
    g.arc(64, 64, 63, 0, Math.PI * 2);
    g.fill();
    const texture = PIXI.Texture.from(canvas);
    texture.baseTexture.setResolution(128 / size);
    return texture;
}
/**
 * A pickup flying in: its size, its pop (s) and how long it shows before it goes, its flight (s), how high its arc rises
 * (pixels), its size when it lands (a share), the sparkles where it lands.
 */
export const PICKUP_UI = { size: 72, pop: 0.16, hold: 0.06, fly: 0.5, arc: 140, land: 0.55, sparkles: 6 };
/**
 * The fuel: its column's height (wide; upright), the gas can's size, its segments (how many, their colours from the foot:
 * red to pink; dark when used up); how far in and down (under the place); low (a share): blinking.
 */
const FUEL_UI = { width: 300, icon: 40, segments: 16, colors: [0xff2947, 0xff4d8d, 0xff72d8], empty: 0x221a48, gap: 6, low: 0.22 };
/**
 * The nitro's gauge (standing beside the button: hidden for now, `shown`): its height; the bolt's size and its round badge's
 * (on the button's bottom right: the bolt filling with colour as it charges); its segments (cyan; dark), the gap to the button.
 */
const GAUGE = { shown: false, height: 200, bolt: 34, badge: 64, segments: 10, colors: [0x00b8ff, 0x00e5ff, 0x9ff6ff], empty: 0x1a1240, gap: 10 };
/** The speed: its panel's width, mph a unit a second, its segments (how many, their colours along it: blue to lilac; dark), how far up from the foot. */
const SPEED_UI = { width: 360, mph: 4.5, segments: 16, lit: 0x2f8bff, end: 0xc06bff, dark: 0x1a1a44, bottom: 8, number: 56, unit: 26 };
/** The magnet's badge (left of the nitro, while it pulls): its size, its ring's thickness and colour. */
const MAGNET_UI = { size: 86, ring: 7, color: 0xff3a5a };

/** A colour along these (t 0 to 1). */
function mixColors(stops: number[], t: number): number {
    const at = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(at));
    const f = at - k;
    const a = stops[k];
    const b = stops[k + 1];
    const mix = (shift: number) => Math.round(((a >> shift) & 255) + ((((b >> shift) & 255) - ((a >> shift) & 255)) * f));
    return (mix(16) << 16) | (mix(8) << 8) | mix(0);
}

export class RaceHud extends PIXI.Container {
    /** The place: its panel, the number, the count, POS. */
    private readonly place = new PIXI.Container();
    private readonly placeNumber = text('6', PLACE.number, 0xffffff, 0x0b0420, 9);
    private readonly placeOf = text('/6', PLACE.of, 0xd6e6ff, 0x0b0420, 6);
    private readonly placeLabel = text('POS', PLACE.label, 0xff6fd8, 0x0b0420, 4);
    /** The progress: its pill (stretched between its round ends), the rivals' dots, the player's, the flag. */
    private readonly line = new PIXI.Container();
    private readonly lineBack = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_progress'), 26, 0, 26, 0);
    private readonly dots = new PIXI.Container();
    private readonly playerDot = picture('rhud_marker', LINE.marker);
    private readonly flag = icon('flag', 46);
    private width_ = 300;
    /** The money: its panel (stretched between its round ends), the cash, the count. */
    private readonly coins = new PIXI.Container();
    private readonly coinsBack = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_money'), 44, 0, 44, 0);
    private readonly coinCount = text('0', 30, 0xffffff, 0x0b0420, 5);
    private noteX = 0;
    /** The end screen. */
    private readonly result = new RaceResult();
    /** MY CARS: the player's cars (a tap drives one), the rest blacked out. */
    public readonly myCars = new MyCarsPanel();
    /** What the car got (NEW CAR!, NEW PAINT!): gold, over TAP TO START. */
    private readonly rewardWords = text('', 60, 0xffd23c, 0x6a0a5c, 10);
    /** The level (LEVEL 3), and what it brings in (NEW: LOOPS), over the start. */
    private readonly levelWords = text('', 44, 0xffffff, 0x000000, 9);
    private readonly bringsWords = text('', 30, 0x8df3ff, 0x000000, 7);
    private readonly flash = new PIXI.Graphics();
    /** The garage button by the money (the race left). */
    private readonly leaveButton = new PIXI.Container();
    public onLeave: (() => void) | null = null;
    /** The tap to start (its words, a hint, the hand sliding either way over arrows). */
    private readonly startPrompt = new PIXI.Container();
    private readonly startWords = text('TAP TO START', START.words, 0xffffff, 0x6a0a5c, 9);
    private readonly startHint = text('SLIDE TO STEER', START.hint, 0x8df3ff, 0x0b0420, 6);
    private readonly startHand = new PIXI.Container();
    private readonly startArrows = new PIXI.Container();
    private readonly hand = PIXI.Sprite.from('tutorial_hand');
    private readonly startBand = new PIXI.Sprite(PIXI.Texture.EMPTY);
    /** The nitro: its round button, the bottle, its charge's ring, its glow while it burns. */
    private readonly nitro = new PIXI.Container();
    private readonly nitroRing = new RingGauge((70 * NITRO_UI.size) / 168 + NITRO_UI.ringWidth / 2 + 3, NITRO_UI.ringWidth, 24, 2.5, [NITRO_UI.color], NITRO_UI.empty);
    private readonly nitroGlow = glowSprite(NITRO_UI.size * 0.66);
    /** The nitro button's face, lit neon green while it calls for a tap (NITRO_CALL). */
    private readonly nitroFace = new PIXI.Sprite(PIXI.Texture.EMPTY);
    private nitroFill = -1;
    private nitroBurning = false;
    private time = 0;
    /** The end screen's buttons; the nitro's. */
    public onGarage: (() => void) | null = null;
    public onNext: (() => void) | null = null;
    public onNitro: (() => void) | null = null;
    /** The pickups flying in (over the HUD, under the end screen), their flights. */
    private readonly flyers = new PIXI.Container();
    private readonly flights = new Set<gsap.core.Timeline>();
    /** The fuel: its gauge (lying along), the gas can, its segments (from the left). */
    private readonly fuel = new PIXI.Container();
    private readonly fuelSegments: PIXI.Sprite[] = [];
    /** The nitro's gauge: its back, the bolt (dark, and its colour shown from the foot as far as it's charged), its segments. */
    private readonly gauge = new PIXI.Container();
    private readonly gaugeSegments: PIXI.Sprite[] = [];
    private readonly boltFill = picture('ItemIcon_Energy_Blue', GAUGE.bolt);
    private readonly boltMask = new PIXI.Graphics();
    /** The bolt's badge on the nitro button (its bottom right): a glass disc, the bolt dark, its colour filling up. */
    private readonly boltBadge = new PIXI.Container();
    private readonly bottle = picture('race_nitro', 80);
    private gaugeLit = -1;
    private fuelShare = 1;
    private fuelLit = -1;
    /** The speed: its panel, the number, mph, its segments. */
    private readonly speedo = new PIXI.Container();
    private readonly speedNumber = text('0', SPEED_UI.number, 0xffffff, 0x0b0420, 7);
    private readonly speedUnit = text('mph', SPEED_UI.unit, 0xffffff, 0x0b0420, 5);
    private readonly speedSegments: PIXI.Sprite[] = [];
    private shownSpeed = -1;
    private speedLit = -1;
    /** The magnet's badge: its disc, the magnet, its time's ring. */
    private readonly magnet = new PIXI.Container();
    private readonly magnetRing = new RingGauge(MAGNET_UI.size / 2 + MAGNET_UI.ring / 2 + 2, MAGNET_UI.ring, 20, 2.5, [MAGNET_UI.color], 0x1a1240);
    private magnetShare = 0;
    /** The magnet offered (a race's start): the badge tappable, breathing; tapped, `onMagnet`. */
    private magnetOffered = false;
    public onMagnet: (() => void) | null = null;
    private shownCoins = 0;
    private lastPlace = 0;

    public constructor() {
        super();
        // The place.
        // (Both on their foot: the count sits on the number's line.)
        this.placeNumber.anchor.set(0, 1);
        this.placeOf.anchor.set(0, 1);
        // (No panel: the numbers on their line (0); POS small over the count, in the room the big number leaves there.)
        this.placeLabel.anchor.set(0, 1);
        for (const label of [this.placeNumber, this.placeOf, this.placeLabel]) label.skew.x = ITALIC;
        this.place.addChild(this.placeNumber, this.placeOf, this.placeLabel);
        // The progress.
        this.lineBack.height = LINE.height * 2;
        this.lineBack.scale.set(0.5);
        this.line.addChild(this.lineBack, this.flag, this.dots, this.playerDot);
        // The money, the garage button by it.
        this.coinsBack.height = MONEY.height * 2;
        this.coinsBack.scale.set(0.5);
        this.coinsBack.width = MONEY.width * 2;
        this.coinsBack.position.set(-MONEY.width / 2, -MONEY.height / 2);
        // (The coin: the one currency's icon, the garage's too.)
        const note = hudIcon(COIN, MONEY.icon);
        note.x = -MONEY.width / 2 + 30;
        this.noteX = note.x;
        this.coinCount.skew.x = ITALIC;
        this.coinCount.x = 22;
        this.coins.addChild(this.coinsBack, note, this.coinCount);
        // (The pause: its menu has the settings, resume, the garage.)
        this.leaveButton.addChild(panel('rhud_button', MONEY.button), pauseSign(MONEY.button * 0.42));
        this.press(this.leaveButton, () => this.onLeave?.());
        // The end screen's buttons: the garage (blue), the next race (green, a flag).
        this.result.onGarage = () => this.onGarage?.();
        this.result.onCars = () => {
            RaceAnalytics.myCars('open');
            this.myCars.open();
        };
        this.result.onNext = () => this.onNext?.();
        this.result.onWallet = (coins) => this.setCoins(coins);
        this.flash.alpha = 0;
        // The nitro: its glow, the button, the bottle, the charge's ring.
        this.nitroGlow.tint = NITRO_UI.full;
        this.nitroGlow.alpha = 0.55;
        this.nitroGlow.visible = false;
        this.bottle.scale.set(NITRO_UI.bottle / Math.max(1, this.bottle.texture.width, this.bottle.texture.height));
        const face = NITRO_UI.size * NITRO_CALL.face * 2;
        this.nitroFace.texture = litFace(face);
        this.nitroFace.anchor.set(0.5);
        this.nitroFace.width = this.nitroFace.height = face;
        this.nitroFace.visible = false;
        this.nitro.addChild(this.nitroGlow, panel('rhud_nitro', NITRO_UI.size), this.nitroFace, this.bottle, this.nitroRing);
        // The nitro's gauge: its back (standing up), the bolt dark in its head and its colour over it (shown from the foot
        // as far as it's charged), its segments up its body (its drawing's units: 72 by 352, the middle on 0, 0).
        const gaugeBack = panel('rhud_fuel', 72);
        const boltBack = picture('ItemIcon_Energy_Blue', GAUGE.bolt);
        boltBack.tint = 0x3a3466;
        this.boltFill.mask = this.boltMask;
        this.boltBadge.addChild(panel('rhud_nitro', GAUGE.badge), boltBack, this.boltFill, this.boltMask);
        this.boltBadge.position.set(NITRO_UI.size * 0.34, NITRO_UI.size * 0.34);
        this.boltBadge.eventMode = 'none';
        this.nitro.addChild(this.boltBadge);
        const gaugeTop = 84 - 176;
        const gaugeBottom = 338 - 176;
        const gaugeStep = (gaugeBottom - gaugeTop) / GAUGE.segments;
        for (let n = 0; n < GAUGE.segments; n++) {
            const segment = PIXI.Sprite.from('rhud_fuel_seg');
            segment.anchor.set(0.5);
            segment.width = 36;
            segment.height = gaugeStep - 4;
            segment.y = gaugeBottom - gaugeStep * (n + 0.5);
            this.gaugeSegments.push(segment);
        }
        this.gauge.addChild(gaugeBack, ...this.gaugeSegments);
        this.gauge.visible = GAUGE.shown;
        this.gauge.scale.set(GAUGE.height / 352);
        this.gauge.eventMode = 'none';
        this.press(this.nitro, () => this.onNitro?.());
        this.setNitro(0, false);
        // The magnet's badge: a dark circle, the magnet, its time's ring.
        // (Its disc: the nitro button's glass, smaller.)
        this.magnet.addChild(panel('rhud_nitro', (MAGNET_UI.size * 168) / 140), picture('race_magnet', MAGNET_UI.size * 0.66), this.magnetRing);
        this.magnet.visible = false;
        this.magnet.eventMode = 'static';
        this.magnet.cursor = 'pointer';
        this.magnet.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            if (!this.magnetOffered) return;
            event.stopPropagation();
            this.onMagnet?.();
        });
        // The fuel: its gauge lying along, the gas can in its head, its segments along its body (its drawing's units: 352
        // by 72, the middle on 0, 0).
        const can = picture('race_gascan', FUEL_UI.icon);
        can.x = 38 - 176;
        const from = 84 - 176;
        const to = 338 - 176;
        const step = (to - from) / FUEL_UI.segments;
        for (let k = 0; k < FUEL_UI.segments; k++) {
            const segment = PIXI.Sprite.from('rhud_fuel_seg');
            segment.anchor.set(0.5);
            segment.width = step - 4;
            segment.height = 34;
            segment.x = from + step * (k + 0.5);
            this.fuelSegments.push(segment);
        }
        this.fuel.addChild(panel('rhud_gauge_h', 352), ...this.fuelSegments, can);
        this.fuel.eventMode = 'none';
        // The speed: its panel, the number and mph, its segments along its foot.
        const speedBack = panel('rhud_speed', SPEED_UI.width);
        const k = SPEED_UI.width / 400;
        this.speedNumber.anchor.set(1, 0.5);
        this.speedUnit.anchor.set(0, 0.5);
        for (const label of [this.speedNumber, this.speedUnit]) label.skew.x = ITALIC;
        this.speedNumber.position.set(20 * k, -14 * k);
        this.speedUnit.position.set(30 * k, -6 * k);
        const across = 250 * k;
        const segmentStep = across / SPEED_UI.segments;
        for (let n = 0; n < SPEED_UI.segments; n++) {
            const segment = PIXI.Sprite.from('rhud_speed_seg');
            segment.anchor.set(0.5);
            segment.width = segmentStep - 3;
            segment.height = 20 * k;
            segment.position.set(-across / 2 + segmentStep * (n + 0.5), 36 * k);
            this.speedSegments.push(segment);
        }
        this.speedo.addChild(speedBack, this.speedNumber, this.speedUnit, ...this.speedSegments);
        this.speedo.eventMode = 'none';
        // The start: TAP TO START, and the hand (the 2D library's glove) pressing and sliding either way: how to steer.
        this.startWords.skew.x = -0.2;
        this.startWords.anchor.set(0.5);
        this.startHint.skew.x = -0.2;
        this.startHint.anchor.set(0.5);
        this.startHint.alpha = 0.85;
        this.hand.anchor.set(0.18, 0.12);
        for (const dir of [-1, 1]) {
            const arrow = baked(new PIXI.Graphics().beginFill(0xffffff).drawPolygon([dir * 22, 0, -dir * 10, -18, -dir * 10, 18]).endFill());
            arrow.tint = 0x00e5ff;
            arrow.alpha = 0.8;
            arrow.x = dir * START.swing * 1.35;
            this.startArrows.addChild(arrow);
        }
        this.startHand.addChild(this.startArrows, this.hand);
        // (A dark band across the screen behind the words only, soft at its top and bottom: easy to read over the road.)
        const band = document.createElement('canvas');
        band.width = 4;
        band.height = 128;
        const g = band.getContext('2d')!;
        const fade = g.createLinearGradient(0, 0, 0, 128);
        fade.addColorStop(0, 'rgba(11, 4, 32, 0)');
        fade.addColorStop(0.25, 'rgba(11, 4, 32, 0.62)');
        fade.addColorStop(0.75, 'rgba(11, 4, 32, 0.62)');
        fade.addColorStop(1, 'rgba(11, 4, 32, 0)');
        g.fillStyle = fade;
        g.fillRect(0, 0, 4, 128);
        this.startBand.texture = PIXI.Texture.from(band);
        this.startBand.anchor.set(0.5);
        this.rewardWords.skew.x = -0.2;
        this.rewardWords.anchor.set(0.5);
        this.rewardWords.visible = false;
        for (const words of [this.levelWords, this.bringsWords]) {
            words.skew.x = -0.2;
            words.anchor.set(0.5);
        }
        this.startPrompt.addChild(this.startBand, this.startHand, this.startWords, this.startHint, this.rewardWords, this.levelWords, this.bringsWords);
        this.startPrompt.visible = false;
        this.startPrompt.eventMode = 'none';
        this.addChild(this.line, this.place, this.coins, this.fuel, this.speedo, this.leaveButton, this.gauge, this.nitro, this.magnet, this.startPrompt, this.flyers, this.result, this.myCars, this.flash);
    }

    /** Tappable: a squash, then its action (not passed on to the steering under it). */
    private press(root: PIXI.Container, action: () => void): void {
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            gsap.fromTo(root.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            action();
        });
    }

    /** The place (1: first) of `of`; it pops when it gets better. */
    public setPlace(place: number, of: number): void {
        if (place === this.lastPlace) return;
        const better = this.lastPlace && place < this.lastPlace;
        this.lastPlace = place;
        write(this.placeNumber, String(place));
        write(this.placeOf, `/${of}`);
        // (The two together in the middle, on one line.)
        const across = this.placeNumber.width + 6 + this.placeOf.width;
        const left = -across / 2;
        this.placeNumber.position.set(left, 0);
        // (The count on the number's baseline: the boxes' feet differ by what's under each one's line, the font's and the
        // outline's, bigger on the bigger.)
        const under = (label: PIXI.Text) => PIXI.TextMetrics.measureFont(label.style.toFontString()).descent + label.style.strokeThickness / 2;
        this.placeOf.position.set(left + this.placeNumber.width + 6, under(this.placeOf) - under(this.placeNumber));
        this.placeLabel.position.set(this.placeOf.x + 4, this.placeOf.y - this.placeOf.height * 0.72);
        if (better) gsap.fromTo(this.place.scale, { x: 1.2, y: 1.2 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
    }

    /** Each car's share of the race done (0 to 1): the rivals', and the player's. */
    public setLine(rivals: number[], player: number): void {
        while (this.dots.children.length < rivals.length) this.dots.addChild(picture('rhud_dot', LINE.dot));
        const inner = this.width_ - LINE.height;
        const at = (share: number) => -inner / 2 + Math.max(0, Math.min(1, share)) * inner;
        rivals.forEach((share, k) => (this.dots.children[k].x = at(share)));
        this.playerDot.x = at(player);
    }

    /** The nitro: how full (0 to 1: its ring), and whether it's burning (lit). */
    public setNitro(fill: number, burning: boolean): void {
        fill = Math.max(0, Math.min(1, fill));
        if (Math.abs(fill - this.nitroFill) < 0.004 && burning === this.nitroBurning) return;
        this.nitroFill = fill;
        this.nitroBurning = burning;
        // (Its ring: lit as far as it's charged; all bright full or burning.)
        this.nitroRing.set(burning ? 1 : fill, burning || fill >= 0.999 ? NITRO_UI.full : undefined);
        // (Lit only when it can be fired: some there, not burning already; else dim, the bottle grey.)
        const ready = fill > 0.02 && !burning;
        this.nitro.alpha = ready || burning ? 1 : 0.5;
        this.bottle.tint = ready || burning ? 0xffffff : 0x7a7a99;
        // The gauge: its segments lit from the foot; the bolt's colour shown from the foot as far as it's charged.
        const lit = Math.ceil(fill * GAUGE.segments - 0.001);
        if (lit !== this.gaugeLit) {
            this.gaugeLit = lit;
            this.gaugeSegments.forEach((segment, k) => (segment.tint = k < lit ? mixColors(GAUGE.colors, k / (GAUGE.segments - 1)) : GAUGE.empty));
        }
        const half = GAUGE.bolt / 2 + 2;
        const y = this.boltFill.y;
        this.boltMask.clear().beginFill(0xffffff).drawRect(-half, y + half - half * 2 * fill, half * 2, half * 2 * fill).endFill();
    }

    /**
     * A pickup on its way to the HUD from `from` (this HUD's space: where the car is on the screen): its icon pops up,
     * flies in an arc (up first, then over) to the money, the nitro or the fuel, shrinking, and lands (that pops,
     * sparkles); then `onArrive`.
     */
    public flyIn(kind: 'coin' | 'can' | 'fuel', from: PIXI.IPointData, onArrive: () => void): void {
        const sprite = PIXI.Sprite.from(kind === 'coin' ? 'ItemIcon_Money_Coin' : kind === 'fuel' ? 'race_gascan' : 'ItemIcon_Energy_Blue');
        sprite.anchor.set(0.5);
        sprite.position.set(from.x, from.y);
        sprite.scale.set(0);
        sprite.rotation = (Math.random() - 0.5) * 0.5;
        this.flyers.addChild(sprite);
        const base = PICKUP_UI.size / Math.max(1, sprite.texture.width, sprite.texture.height);
        const to = () => (kind === 'coin'
            ? { x: this.coins.x + this.noteX, y: this.coins.y }
            : kind === 'fuel'
                ? { x: this.fuel.x + (38 - 176) * this.fuel.scale.x, y: this.fuel.y }
                : { x: this.nitro.x + this.boltBadge.x, y: this.nitro.y + this.boltBadge.y });
        const start = { x: from.x, y: from.y };
        const control = { x: from.x + (to().x - from.x) * 0.2 + (Math.random() - 0.5) * 60, y: from.y - PICKUP_UI.arc };
        const path = { t: 0 };
        const flight = gsap.timeline({
            onComplete: () => {
                this.flights.delete(flight);
                const end = to();
                sprite.destroy();
                this.land(kind, end);
                onArrive();
            },
        });
        this.flights.add(flight);
        flight.to(sprite.scale, { x: base * 1.3, y: base * 1.3, duration: PICKUP_UI.pop, ease: 'back.out(3)' })
            .to(sprite.scale, { x: base, y: base, duration: PICKUP_UI.hold })
            .to(path, {
                t: 1, duration: PICKUP_UI.fly, ease: 'power2.in',
                onUpdate: () => {
                    // (A curve: from the car, up through the control point, to where it lands, wherever that is now.)
                    const t = path.t;
                    const end = to();
                    const a = (1 - t) * (1 - t);
                    const b = 2 * (1 - t) * t;
                    const c = t * t;
                    sprite.position.set(a * start.x + b * control.x + c * end.x, a * start.y + b * control.y + c * end.y);
                },
            })
            .to(sprite.scale, { x: base * PICKUP_UI.land, y: base * PICKUP_UI.land, duration: PICKUP_UI.fly, ease: 'power1.in' }, '<')
            .to(sprite, { rotation: 0, duration: PICKUP_UI.fly }, '<');
    }

    /** A pickup landed at `at`: the money (the nitro, the fuel) pops, sparkles burst there. */
    private land(kind: 'coin' | 'can' | 'fuel', at: PIXI.IPointData): void {
        if (kind === 'coin') {
            gsap.killTweensOf(this.coins.scale);
            gsap.fromTo(this.coins.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
        } else if (kind === 'fuel') this.popFuel();
        else this.popNitro();
        for (let k = 0; k < PICKUP_UI.sparkles; k++) {
            const spark = PIXI.Sprite.from('hud_icon_sparkle');
            spark.anchor.set(0.5);
            spark.tint = kind === 'coin' ? 0xffe27a : kind === 'fuel' ? 0xff8a7a : 0x8df3ff;
            spark.position.set(at.x, at.y);
            spark.scale.set(0.12 + Math.random() * 0.12);
            this.flyers.addChild(spark);
            const angle = (k / PICKUP_UI.sparkles) * Math.PI * 2 + Math.random() * 0.6;
            const reach = 30 + Math.random() * 30;
            gsap.to(spark, { x: at.x + Math.cos(angle) * reach, y: at.y + Math.sin(angle) * reach, alpha: 0, rotation: Math.random() * 3, duration: 0.4, ease: 'power2.out', onComplete: () => spark.destroy() });
        }
    }

    /** Every pickup still flying dropped (a new race: nothing arrives). */
    public clearFlyers(): void {
        for (const flight of this.flights) flight.kill();
        this.flights.clear();
        for (const child of [...this.flyers.children]) {
            gsap.killTweensOf(child);
            child.destroy();
        }
    }

    /** The fuel left (0 to 1): its segments lit from the foot (red to pink), dark above; low, blinking. */
    public setFuel(share: number): void {
        this.fuelShare = Math.max(0, Math.min(1, share));
        const segments = FUEL_UI.segments;
        const lit = Math.ceil(this.fuelShare * segments - 0.001);
        if (lit !== this.fuelLit) {
            this.fuelLit = lit;
            this.fuelSegments.forEach((segment, k) => (segment.tint = k < lit ? mixColors(FUEL_UI.colors, k / (segments - 1)) : FUEL_UI.empty));
        }
        const blink = this.fuelShare < FUEL_UI.low ? 0.4 + 0.6 * Math.abs(Math.sin(this.time * 8)) : 1;
        for (let k = 0; k < lit; k++) this.fuelSegments[k].alpha = blink;
    }

    /** The speed: its number (mph), its segments lit as far as `speed` is of `top` (past it, all of them: a boost). */
    public setSpeed(speed: number, top: number): void {
        const mph = Math.round(speed * SPEED_UI.mph);
        if (mph !== this.shownSpeed) {
            this.shownSpeed = mph;
            write(this.speedNumber, String(mph));
        }
        const segments = SPEED_UI.segments;
        const lit = Math.round(Math.max(0, Math.min(1, speed / Math.max(1, top))) * segments);
        if (lit === this.speedLit) return;
        this.speedLit = lit;
        this.speedSegments.forEach((segment, k) => (segment.tint = k < lit ? mixColors([SPEED_UI.lit, SPEED_UI.lit, SPEED_UI.end], k / (segments - 1)) : SPEED_UI.dark));
    }

    /** A fuel can picked up: the gauge pops. */
    public popFuel(): void {
        const s = this.fuel.scale.x;
        gsap.killTweensOf(this.fuel.scale);
        gsap.killTweensOf(this.gauge.scale);
        gsap.killTweensOf(this.boltBadge.scale);
        gsap.fromTo(this.fuel.scale, { x: s * 1.1, y: s * 1.1 }, { x: s, y: s, duration: 0.3, ease: 'back.out(3)' });
    }

    /** The magnet offered at a race's start (on), or not any more (off): the badge there to tap, breathing, no ring. */
    public offerMagnet(on: boolean): void {
        this.magnetOffered = on;
        this.magnet.visible = on && this.nitro.visible;
        this.magnet.alpha = 1;
        this.magnetRing.visible = !on;
        if (!on) this.magnet.scale.set(1);
    }

    /** The magnet's time left (0 to 1; 0: none, the badge gone): its ring. It pops when one's picked up. */
    public setMagnet(share: number): void {
        if (this.magnetOffered) {
            this.magnet.scale.set(1 + Math.sin(this.time * 6) * 0.08);
            return;
        }
        const was = this.magnetShare;
        this.magnetShare = share;
        this.magnet.visible = share > 0 && this.nitro.visible;
        if (!this.magnet.visible) return;
        if (share > was + 0.05) gsap.fromTo(this.magnet.scale, { x: 1.4, y: 1.4 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
        // (Its ring: lit as far as its time's left.)
        this.magnetRing.set(share);
        // (Its last seconds: blinking.)
        this.magnet.alpha = share < 0.2 ? 0.55 + 0.45 * Math.abs(Math.sin(this.time * 10)) : 1;
    }

    /** A nitro bolt picked up: the bolt's badge (and the gauge) pops. */
    public popNitro(): void {
        const s = GAUGE.height / 352;
        gsap.fromTo(this.gauge.scale, { x: s * 1.18, y: s * 1.1 }, { x: s, y: s, duration: 0.35, ease: 'back.out(3)' });
        gsap.killTweensOf(this.boltBadge.scale);
        gsap.fromTo(this.boltBadge.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
    }

    /** Each frame: the nitro glowing while it burns; the flag breathing. */
    /** The tap to start shown (the race waiting for a touch) or gone. */
    /** The level's name over the start (LEVEL 3), and what it brings in (null: nothing new). */
    public setLevel(level: number, brings: string | null): void {
        write(this.levelWords, `LEVEL ${level}`);
        write(this.bringsWords, brings && START_WORDS.brings ? `NEW: ${brings}` : '');
        this.startHint.visible = START_WORDS.hint;
    }

    public showStart(on: boolean, reward: string | null = null): void {
        gsap.killTweensOf([this.startPrompt, this.hand, this.hand.scale, this.startWords.scale, this.rewardWords.scale]);
        this.rewardWords.visible = on && !!reward;
        if (on && reward) {
            write(this.rewardWords, reward);
            this.rewardWords.scale.set(0);
            gsap.to(this.rewardWords.scale, { x: 1, y: 1, duration: 0.5, delay: 0.2, ease: 'back.out(3)' });
        }
        if (!on) {
            gsap.to(this.startPrompt, { alpha: 0, duration: 0.2, onComplete: () => void (this.startPrompt.visible = false) });
            return;
        }
        this.startPrompt.visible = true;
        this.startPrompt.alpha = 0;
        gsap.to(this.startPrompt, { alpha: 1, duration: 0.3 });
        // (The words breathing; the hand pressing, sliding right, left, back, lifting: again and again.)
        const size = START.hand / Math.max(1, this.hand.texture.width);
        this.hand.scale.set(size);
        this.hand.x = 0;
        gsap.to(this.startWords.scale, { x: 1.06, y: 1.06, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        gsap.timeline({ repeat: -1, repeatDelay: 0.25 })
            .to(this.hand.scale, { x: size * 0.86, y: size * 0.86, duration: 0.18, ease: 'power2.out' })
            .to(this.hand, { x: START.swing, duration: 0.55, ease: 'sine.inOut' })
            .to(this.hand, { x: -START.swing, duration: 1, ease: 'sine.inOut' })
            .to(this.hand, { x: 0, duration: 0.55, ease: 'sine.inOut' })
            .to(this.hand.scale, { x: size, y: size, duration: 0.2, ease: 'power2.in' });
    }

    public tick(delta: number): void {
        this.time += delta;
        // (Burning: the glow flickers; half full or more and not burning: the face neon green, a green glow breathing, the button swelling.)
        const calling = NITRO_CALL.on && !this.nitroBurning && this.nitroFill >= NITRO_CALL.from;
        this.nitroGlow.visible = this.nitroBurning || calling;
        this.nitroFace.visible = calling;
        if (this.nitroBurning) {
            this.nitroGlow.tint = NITRO_UI.full;
            this.nitroGlow.alpha = 0.55;
            this.nitroGlow.scale.set(0.5 * (1 + Math.sin(this.time * 25) * 0.06));
            this.nitro.scale.set(1);
        } else if (calling) {
            const beat = (Math.sin(this.time * NITRO_CALL.speed) + 1) / 2;
            this.nitroGlow.tint = NITRO_CALL.color;
            this.nitroGlow.alpha = 0.45 + beat * 0.45;
            this.nitroFace.alpha = 0.8 + beat * 0.2;
            this.nitroGlow.scale.set(0.5 * (1 + beat * 0.12));
            if (!gsap.isTweening(this.nitro.scale)) this.nitro.scale.set(1 + beat * NITRO_CALL.swell);
        } else if (!gsap.isTweening(this.nitro.scale)) this.nitro.scale.set(1);
        this.result.tick(delta);
    }

    /** The coins as they are. */
    public setCoins(amount: number): void {
        this.shownCoins = amount;
        write(this.coinCount, String(amount), MONEY.width - 90);
    }

    /** Finished: the end screen (the race's outcome; the money counting up from what it was to `wallet`'s new total). */
    public showResult(outcome: RaceOutcome, wallet: number, offers: CarOffer[] = [], pick: ((offer: CarOffer) => boolean) | null = null, go = 'RACE', shuffle: (() => CarOffer[]) | null = null): void {
        this.fadeRacing(false);
        this.result.setGo(go);
        this.result.offers.onPick = pick;
        this.result.offers.onShuffle = shuffle;
        this.result.show(outcome, wallet - outcome.total, offers);
    }

    /** The race's own HUD (all but the money: the end screen's total counts into it) faded out, or back in. */
    private fadeRacing(on: boolean): void {
        const parts = [this.line, this.place, this.leaveButton, this.fuel, this.speedo, this.nitro, this.gauge, this.magnet];
        gsap.killTweensOf(parts);
        for (const part of parts) {
            const shown = part === this.gauge ? GAUGE.shown : part === this.magnet ? false : true;
            if (on) {
                part.visible = shown;
                // (The nitro's own alpha says if it can be fired: drawn again by it, not faded in.)
                if (part === this.nitro) this.nitroFill = -1;
                else gsap.fromTo(part, { alpha: 0 }, { alpha: 1, duration: 0.3, ease: 'power1.out' });
            } else if (part.visible) {
                gsap.to(part, { alpha: 0, duration: 0.3, ease: 'power1.in', onComplete: () => void (part.visible = false) });
            }
        }
        // (Nothing of it tapped while it's going.)
        this.leaveButton.eventMode = this.nitro.eventMode = on ? 'static' : 'none';
    }

    /** The garage's button on the end screen shown or not. */
    public showGarage(on: boolean): void {
        this.result.showGarage(on);
    }

    public hideResult(): void {
        this.fadeRacing(true);
        this.result.hide();
    }

    /** A white flash (between races): up, `then` at its whitest, back down. */
    public flashOver(then: () => void): void {
        gsap.killTweensOf(this.flash);
        gsap.to(this.flash, {
            alpha: 1, duration: 0.18, ease: 'power1.in',
            onComplete: () => {
                then();
                gsap.to(this.flash, { alpha: 0, duration: 0.35, ease: 'power1.out' });
            },
        });
    }

    /**
     * Laid out for the screen (mockup-v1's): the money and the garage button top right, the progress in the screen's
     * middle (clear of them), the place under it; the speed at the foot's middle, the fuel under it; the nitro in the bottom right
     * corner, the magnet's badge over it.
     */
    public reposition(): void {
        const full = Game.overlayScreenData;
        const screen = Game.safeScreenData ?? full;
        if (!screen || !full) return;
        const { topLeft, width, height } = screen;
        // (The tap to start: across the middle, a little low; the hand under the words.)
        this.startPrompt.position.set(topLeft.x + width / 2, topLeft.y + height * START.at);
        this.startPrompt.scale.set(Math.min(1, (width - 40) / 560));
        this.startWords.y = -70;
        this.startHint.y = -18;
        this.startHand.y = 70;
        // (The band: the screen's whole width, from over the words to under the hint.)
        this.startBand.width = (full.width + 40) / this.startPrompt.scale.x;
        this.startBand.height = START.band;
        this.startBand.y = -48;
        this.rewardWords.y = -150;
        this.levelWords.y = -260;
        this.bringsWords.y = -214;
        const upright = width < height;
        const right = topLeft.x + width;
        const bottom = topLeft.y + height;
        this.leaveButton.position.set(right - 12 - MONEY.button / 2, topLeft.y + MONEY.top);
        this.coins.position.set(this.leaveButton.x - MONEY.button / 2 - MONEY.gap - MONEY.width / 2, topLeft.y + MONEY.top);
        // The progress: in the screen's middle; wide, as wide as it can be clear of the money either side (its flag's room
        // kept); upright, a row of its own under the money, most of the width. The place under its middle.
        const middle = topLeft.x + width / 2;
        const clear = (this.coins.x - MONEY.width / 2 - 40 - middle) * 2;
        this.width_ = upright ? width * LINE.upright - 40 : Math.max(LINE.least, Math.min(LINE.most, clear, width * LINE.share));
        this.line.position.set(middle - (upright ? 10 : 0), topLeft.y + (upright ? LINE.uprightTop : LINE.top));
        this.place.position.set(this.line.x, this.line.y + LINE.height / 2 + PLACE.below + PLACE.number * 0.86);
        this.lineBack.width = this.width_ * 2;
        this.lineBack.position.set(-this.width_ / 2, -LINE.height / 2);
        // (The finish: the flag at its right end.)
        this.flag.position.set(this.width_ / 2 + 10, -10);
        // The speed at the foot's middle (smaller on a narrow screen), the fuel lying along under it.
        const speedScale = Math.min(1, (width * 0.56) / SPEED_UI.width);
        const fuelScale = (FUEL_UI.width / 352) * speedScale;
        this.fuel.scale.set(fuelScale);
        this.fuel.position.set(topLeft.x + width / 2, bottom - SPEED_UI.bottom - 36 * fuelScale);
        this.speedo.scale.set(speedScale);
        this.speedo.position.set(topLeft.x + width / 2, this.fuel.y - 36 * fuelScale - FUEL_UI.gap - (132 / 2) * (SPEED_UI.width / 400) * speedScale);
        // The nitro in the corner, its gauge left of it, the magnet's badge over it.
        this.nitro.position.set(right - NITRO_UI.right - NITRO_UI.size / 2 - 4, bottom - NITRO_UI.bottom - NITRO_UI.size / 2 - 4);
        this.gauge.position.set(this.nitro.x - NITRO_UI.size / 2 - GAUGE.gap - 36 * this.gauge.scale.x, bottom - NITRO_UI.bottom - GAUGE.height / 2);
        this.magnet.position.set(this.nitro.x, this.nitro.y - NITRO_UI.size / 2 - 20 - MAGNET_UI.size / 2);
        this.result.reposition({ x: full.topLeft.x, y: full.topLeft.y, width: full.width, height: full.height }, { x: topLeft.x, y: topLeft.y, width, height });
        this.myCars.reposition({ x: full.topLeft.x, y: full.topLeft.y, width: full.width, height: full.height }, { x: topLeft.x, y: topLeft.y, width, height });
        this.flash.clear().beginFill(0xffffff).drawRect(full.topLeft.x - 50, full.topLeft.y - 50, full.width + 100, full.height + 100).endFill();
    }

    public override destroy(): void {
        this.clearFlyers();
        gsap.killTweensOf(this.magnet.scale);
        gsap.killTweensOf(this.fuel.scale);
        gsap.killTweensOf([this.place.scale, this.result.scale, this.result, this.flash, this.coins.scale, this.nitro.scale, this.leaveButton.scale]);
        super.destroy({ children: true });
    }
}
