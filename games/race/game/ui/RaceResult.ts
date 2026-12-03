// RaceResult.ts
//
// The end of a race, celebrated (the synthwave HUD's look): the screen dimmed; behind it all, slow turning rays and a glow
// in the medal's colour (gold, silver, bronze; cyan after that), confetti falling for a podium; the medal dropping in
// (the HUD's glass, a ring of its colour, the place big with its suffix); the title (1ST PLACE!, ... OUT OF FUEL); three
// stars popping in one by one (as many lit as it earned); the rewards card, its lines sliding in and counting up (the
// finish, the cars passed, the pickups) and the total counting into the wallet; then the buttons rising (the garage, and
// the next race: big, green, breathing).
//
// Under the card, the car cards (OfferCards: a new car, a change on the player's own; green), coming in with the buttons,
// which move down to make room for them; `extras`, a slot kept for what comes later (an ad's bonus, a prize).
// Drawn from textures (the HUD's panels, canvases made once): nothing jagged.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { CleanAudio } from '../audio/CleanAudio';
import { cash, glyph, icon } from './hudArt';
import { sprite, text, write } from './parts';
import { RingGauge, glowSprite } from './RingGauge';
import { OFFER_CARDS, OfferCards } from './OfferCards';
import type { CarOffer } from '../data/CarJourney';

/** What a race paid and how it went (for the end screen). */
export interface RaceOutcome {
    place: number;
    of: number;
    /** Ran dry (the race lost): its title says so. */
    dry: boolean;
    placeCoins: number;
    passes: number;
    passCoins: number;
    roadCoins: number;
    total: number;
}

/**
 * The end screen's look (design units, its column 520 across): the medal (how far down, its size), the title, the stars,
 * the card (its width, a line's height, the total's), the buttons; the beat of it (s); the confetti.
 */
export const RESULT = {
    medalY: 170, medal: 200, titleY: 318, title: 54, starsY: 392, star: 64, cardY: 452, card: 440, row: 46, totalRow: 66,
    button: 96, go: 280, beat: 0.16, confetti: 70, design: 860,
    /** How fast it all comes in (1: as first made; more: quicker). */
    speed: 1.7,
};
/** Each place's colour (gold, silver, bronze, then cyan). */
const COLORS = [0xffc93a, 0xd6e4f0, 0xe0904f, 0x40d8ff];

const RES = 2;
const made = new Map<string, PIXI.Texture>();

/** A texture drawn on a canvas once (by its key). */
function canvasTexture(key: string, size: number, draw: (g: CanvasRenderingContext2D, size: number) => void): PIXI.Texture {
    let texture = made.get(key);
    if (!texture) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        draw(canvas.getContext('2d')!, size);
        texture = PIXI.Texture.from(canvas);
        made.set(key, texture);
    }
    return texture;
}

/** Rays all round (white, fading out from the middle): the celebration's sunburst. */
function raysTexture(): PIXI.Texture {
    return canvasTexture('rays', 512, (g, size) => {
        const c = size / 2;
        const count = 18;
        g.fillStyle = '#ffffff';
        for (let k = 0; k < count; k++) {
            const a = (k / count) * Math.PI * 2;
            const w = (Math.PI / count) * 0.55;
            g.beginPath();
            g.moveTo(c, c);
            g.arc(c, c, c, a - w, a + w);
            g.closePath();
            g.fill();
        }
        // (Fading out towards the rim, and gone in the very middle.)
        g.globalCompositeOperation = 'destination-in';
        const fade = g.createRadialGradient(c, c, 0, c, c, c);
        fade.addColorStop(0, 'rgba(0,0,0,0)');
        fade.addColorStop(0.15, 'rgba(0,0,0,0.9)');
        fade.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = fade;
        g.fillRect(0, 0, size, size);
    });
}

/** A five-pointed star (white, a dark edge, a shine): tinted gold, or dark when not earned. */
export function starTexture(): PIXI.Texture {
    return canvasTexture('star', 160, (g, size) => {
        const c = size / 2;
        const points = (r: number) => {
            g.beginPath();
            for (let i = 0; i < 10; i++) {
                const a = -Math.PI / 2 + (i * Math.PI) / 5;
                const rr = i % 2 === 0 ? r : r * 0.48;
                const x = c + Math.cos(a) * rr;
                const y = c + 6 + Math.sin(a) * rr;
                if (i === 0) g.moveTo(x, y);
                else g.lineTo(x, y);
            }
            g.closePath();
        };
        g.lineJoin = 'round';
        points(66);
        g.fillStyle = '#0b0420';
        g.fill();
        g.lineWidth = 12;
        g.strokeStyle = '#0b0420';
        g.stroke();
        points(62);
        g.fillStyle = '#ffffff';
        g.fill();
        g.globalAlpha = 0.35;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.ellipse(c - 14, c - 12, 18, 10, -0.5, 0, Math.PI * 2);
        g.fill();
    });
}

/** A bit of confetti (white: tinted). */
function confettiTexture(): PIXI.Texture {
    return canvasTexture('confetti', 32, (g) => {
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.roundRect(8, 2, 16, 28, 4);
        g.fill();
    });
}

/** A place's suffix: 1ST, 2ND, 3RD, 4TH ... */
const suffix = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'ST' : n % 10 === 2 && n % 100 !== 12 ? 'ND' : n % 10 === 3 && n % 100 !== 13 ? 'RD' : 'TH');

interface Confetti {
    sprite: PIXI.Sprite;
    vx: number;
    vy: number;
    spin: number;
    wobble: number;
}

export class RaceResult extends PIXI.Container {
    public onGarage: (() => void) | null = null;
    /** MY CARS (the garage hidden: its place). */
    public onCars: (() => void) | null = null;
    public onNext: (() => void) | null = null;
    /** The wallet as the total counts into it (the HUD's money). */
    public onWallet: ((coins: number) => void) | null = null;
    /** Kept for what comes later (an ad's bonus, a random prize, a new car): under the card, over the buttons. */
    public readonly extras = new PIXI.Container();
    /** The car cards (a pick: the race's to make happen; false: couldn't be). */
    public readonly offers = new OfferCards();
    /** The buttons, under the offers when there are some. */
    private readonly lower = new PIXI.Container();
    private offerRoom = 0;
    private safe = { x: 0, y: 0, width: 720, height: 1280 };

    private readonly dim = new PIXI.Graphics();
    private readonly column = new PIXI.Container();
    private readonly rays = new PIXI.Sprite(raysTexture());
    private readonly glow = glowSprite(240);
    private readonly medal = new PIXI.Container();
    private readonly medalRing = new RingGauge((70 * RESULT.medal) / 168 + 10, 12, 36, 2, [0xffffff], 0xffffff);
    private readonly placeNumber = text('1', 112, 0xffffff, 0x0b0420, 10);
    private readonly placeSuffix = text('ST', 34, 0xffffff, 0x0b0420, 6);
    private readonly title = text('', RESULT.title, 0xffffff, 0x6a0a5c, 10);
    private readonly stars: PIXI.Sprite[] = [];
    private readonly card = new PIXI.Container();
    private readonly cardBack = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_card'), 56, 56, 56, 56);
    private readonly rows: { root: PIXI.Container; value: PIXI.Text; label: PIXI.Text }[] = [];
    private readonly totalValue = text('0', 46, 0xffe14a, 0x2a1600, 8);
    private readonly totalRow = new PIXI.Container();
    private readonly buttons = new PIXI.Container();
    private readonly garage = new PIXI.Container();
    private readonly cars = new PIXI.Container();
    private readonly next = new PIXI.Container();
    private goWords!: PIXI.Text;
    private readonly confetti: Confetti[] = [];
    private readonly confettiLayer = new PIXI.Container();
    private timeline: gsap.core.Timeline | null = null;
    private time = 0;
    private screen = { x: 0, y: 0, width: 720, height: 1280 };

    public constructor() {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        // Behind: the rays, the glow (in the medal's colour).
        this.rays.anchor.set(0.5);
        this.rays.blendMode = PIXI.BLEND_MODES.ADD;
        this.glow.blendMode = PIXI.BLEND_MODES.ADD;
        this.rays.position.set(0, RESULT.medalY);
        this.glow.position.set(0, RESULT.medalY);
        // The medal: the HUD's glass, a ring of its colour, the place.
        this.placeNumber.anchor.set(0.5);
        this.placeSuffix.anchor.set(0, 0.5);
        for (const label of [this.placeNumber, this.placeSuffix, this.title]) label.skew.x = -0.2;
        const disc = PIXI.Sprite.from('rhud_nitro');
        disc.anchor.set(0.5);
        disc.scale.set(RESULT.medal / Math.max(1, disc.texture.width));
        this.medal.addChild(disc, this.medalRing, this.placeNumber, this.placeSuffix);
        this.medal.position.set(0, RESULT.medalY);
        this.title.anchor.set(0.5);
        this.title.position.set(0, RESULT.titleY);
        // The stars.
        for (let k = 0; k < 3; k++) {
            const star = new PIXI.Sprite(starTexture());
            star.anchor.set(0.5);
            const big = k === 1;
            star.scale.set(((big ? 1.25 : 1) * RESULT.star) / 160);
            star.position.set((k - 1) * 92, RESULT.starsY - (big ? 12 : 0));
            this.stars.push(star);
        }
        // The rewards card: its lines (an icon, what for, how much), the total (the cash, how much).
        const width = RESULT.card;
        const lines: [PIXI.Container, string][] = [[icon('flag', 34), 'FINISH'], [sprite('stat_speed', 30), 'PASSES'], [sprite('ItemIcon_Money_Coin', 34), 'PICKUPS']];
        lines.forEach(([picture, words], k) => {
            const root = new PIXI.Container();
            picture.position.set(-width / 2 + 40, 0);
            const label = text(words, 24, 0xbfe8ff, 0x0b0420, 5);
            label.anchor.set(0, 0.5);
            label.skew.x = -0.2;
            label.position.set(-width / 2 + 70, 0);
            const value = text('+0', 28, 0xffffff, 0x0b0420, 6);
            value.anchor.set(1, 0.5);
            value.skew.x = -0.2;
            value.position.set(width / 2 - 30, 0);
            root.addChild(picture, label, value);
            root.position.set(0, 26 + RESULT.row * (k + 0.5));
            this.rows.push({ root, value, label });
            this.card.addChild(root);
        });
        const note = PIXI.Sprite.from('ItemIcon_Money_Coin');
        note.anchor.set(0.5);
        note.scale.set(54 / Math.max(1, note.texture.width, note.texture.height));
        note.position.set(-width / 2 + 46, 0);
        const totalWord = text('TOTAL', 30, 0xffffff, 0x0b0420, 6);
        totalWord.anchor.set(0, 0.5);
        totalWord.skew.x = this.totalValue.skew.x = -0.2;
        totalWord.position.set(-width / 2 + 86, 0);
        this.totalValue.anchor.set(1, 0.5);
        this.totalValue.position.set(width / 2 - 30, 0);
        // (A line over the total.)
        const rule = new PIXI.Sprite(PIXI.Texture.WHITE);
        rule.tint = 0x00e5ff;
        rule.alpha = 0.35;
        rule.width = width - 60;
        rule.height = 2;
        rule.position.set(-width / 2 + 30, -RESULT.totalRow / 2 + 2);
        this.totalRow.addChild(rule, note, totalWord, this.totalValue);
        this.totalRow.position.set(0, 26 + RESULT.row * lines.length + RESULT.totalRow / 2);
        const cardHeight = 26 + RESULT.row * lines.length + RESULT.totalRow + 16;
        this.cardBack.width = width * RES;
        this.cardBack.height = cardHeight * RES;
        this.cardBack.scale.set(1 / RES);
        this.cardBack.position.set(-width / 2, 0);
        this.card.addChildAt(this.cardBack, 0);
        this.card.addChild(this.totalRow);
        this.card.position.set(0, RESULT.cardY);
        // The slot for later, under the card.
        this.extras.position.set(0, RESULT.cardY + cardHeight + 16);
        this.offers.position.set(0, RESULT.cardY + cardHeight + 16);
        // The buttons: the garage (blue), the next race (big, green, the flag).
        const garageBack = PIXI.Sprite.from('rhud_button');
        garageBack.anchor.set(0.5);
        garageBack.scale.set(RESULT.button / Math.max(1, garageBack.texture.width));
        this.garage.addChild(garageBack, glyph('PictoIcon_Home', RESULT.button * 0.6));
        const carsBack = PIXI.Sprite.from('rhud_button');
        carsBack.anchor.set(0.5);
        carsBack.scale.set(RESULT.button / Math.max(1, carsBack.texture.width));
        this.cars.addChild(carsBack, icon('garage', RESULT.button * 0.62));
        this.cars.visible = false;
        const goBack = PIXI.Sprite.from('rhud_btn_go');
        goBack.anchor.set(0.5);
        goBack.scale.set(RESULT.go / Math.max(1, goBack.texture.width));
        const flag = icon('flag', 62);
        flag.x = -44;
        const go = text('RACE', 40, 0xffffff, 0x065a40, 8);
        this.goWords = go;
        go.skew.x = -0.2;
        go.x = 34;
        this.next.addChild(goBack, flag, go);
        const buttonsY = RESULT.cardY + cardHeight + 26 + RESULT.button / 2;
        this.garage.position.set(-RESULT.go / 2 - 24, buttonsY);
        this.cars.position.copyFrom(this.garage.position);
        this.next.position.set(RESULT.button / 2 + 12, buttonsY);
        this.buttons.addChild(this.garage, this.cars, this.next);
        this.press(this.garage, () => this.onGarage?.());
        this.press(this.cars, () => this.onCars?.());
        this.press(this.next, () => this.onNext?.());
        this.lower.addChild(this.buttons);
        this.column.addChild(this.rays, this.glow, this.medal, this.title, ...this.stars, this.card, this.extras, this.offers, this.lower);
        this.addChild(this.dim, this.column, this.confettiLayer);
    }

    /** What the go button says (NEXT after a win, RETRY for the same level again). */
    public setGo(words: string): void {
        write(this.goWords, words, RESULT.go - 120);
    }

    /** The garage's button shown, or MY CARS in its place. */
    public showGarage(on: boolean): void {
        this.garage.visible = on;
        this.cars.visible = !on;
    }

    private press(root: PIXI.Container, action: () => void): void {
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            gsap.fromTo(root.scale, { x: 0.88, y: 0.88 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            action();
        });
    }

    /** The race's end, shown: everything in, a beat at a time; `wallet` the coins before (counting up to after). */
    public show(outcome: RaceOutcome, wallet: number, offers: CarOffer[] = []): void {
        this.timeline?.kill();
        // (The car cards, if any: room made for them, the buttons under it.)
        this.offers.show(offers);
        this.offerRoom = offers.length ? OFFER_CARDS.room : 0;
        this.lower.y = this.offerRoom;
        this.offers.alpha = 0;
        this.offers.eventMode = 'none';
        this.reposition(this.screen, this.safe);
        this.visible = true;
        this.alpha = 1;
        const podium = !outcome.dry && outcome.place <= 3;
        const color = outcome.dry ? 0xff4a5a : COLORS[Math.min(outcome.place, COLORS.length) - 1];
        const starsEarned = outcome.dry ? 0 : outcome.place === 1 ? 3 : outcome.place <= 3 ? 2 : 1;
        // What it says.
        write(this.placeNumber, String(outcome.place));
        write(this.placeSuffix, suffix(outcome.place));
        this.placeSuffix.position.set(this.placeNumber.width / 2 - 6, -this.placeNumber.height * 0.22);
        this.placeNumber.x = -this.placeSuffix.width / 2;
        this.placeSuffix.x += this.placeNumber.x;
        write(this.title, outcome.dry ? 'OUT OF FUEL' : outcome.place === 1 ? '1ST PLACE!' : `${outcome.place}${suffix(outcome.place)} PLACE`);
        this.medalRing.set(1, color);
        this.rays.tint = this.glow.tint = color;
        this.stars.forEach((star, k) => (star.tint = k < starsEarned ? 0xffd23c : 0x3a3466));
        const values = [outcome.placeCoins, outcome.passCoins, outcome.roadCoins];
        this.rows[1].label.text = outcome.passes ? `PASSES x${outcome.passes}` : 'PASSES';
        this.rows.forEach((row) => write(row.value, '+0'));
        write(this.totalValue, '0');
        // Everything hidden, to come in.
        this.dim.alpha = 0;
        this.rays.alpha = this.glow.alpha = 0;
        this.medal.scale.set(0);
        this.title.scale.set(0);
        this.stars.forEach((star) => (star.alpha = 0));
        this.card.alpha = 0;
        this.rows.forEach((row) => (row.root.alpha = 0));
        this.totalRow.alpha = 0;
        this.buttons.alpha = 0;
        this.buttons.y = 60;
        this.buttons.eventMode = 'none';
        // The beat of it.
        const beat = RESULT.beat;
        const line = gsap.timeline();
        line.timeScale(RESULT.speed);
        this.timeline = line;
        line.to(this.dim, { alpha: 1, duration: 0.3 })
            .to([this.rays, this.glow], { alpha: 0.9, duration: 0.5 }, '<0.1')
            .to(this.medal.scale, { x: 1, y: 1, duration: 0.55, ease: 'back.out(2.4)', onStart: () => CleanAudio.play('pop', 1, 0.8) }, '<')
            .add(() => {
                if (podium) this.burstConfetti(color);
            }, '<0.2')
            .to(this.title.scale, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' }, `>-${beat}`);
        this.stars.forEach((star, k) => {
            const scale = star.scale.x;
            line.add(() => {
                star.alpha = 1;
                gsap.fromTo(star.scale, { x: scale * 2, y: scale * 2 }, { x: scale, y: scale, duration: 0.35, ease: 'back.out(3)' });
                gsap.fromTo(star, { rotation: -0.6 }, { rotation: 0, duration: 0.35, ease: 'back.out(2)' });
                if (k < starsEarned) CleanAudio.play('sparkle', 0.9, 0.95 + k * 0.12);
            }, `>${k ? beat : 0}`);
        });
        line.to(this.card, { alpha: 1, duration: 0.25 }, `>${beat}`);
        this.rows.forEach((row, k) => {
            const counter = { n: 0 };
            line.fromTo(row.root, { alpha: 0, x: -40 }, { alpha: 1, x: 0, duration: 0.25, ease: 'power2.out', onStart: () => CleanAudio.play('tap', 0.6, 1 + k * 0.1) }, `>${k ? beat * 0.5 : 0}`)
                .to(counter, { n: values[k], duration: 0.35, ease: 'power1.out', onUpdate: () => write(row.value, `+${Math.round(counter.n)}`) }, '<');
        });
        const total = { n: 0 };
        line.to(this.totalRow, { alpha: 1, duration: 0.2 }, `>${beat * 0.5}`)
            .to(total, {
                n: outcome.total, duration: 0.8, ease: 'power1.out',
                onUpdate: () => {
                    write(this.totalValue, String(Math.round(total.n)));
                    this.onWallet?.(wallet + Math.round(total.n));
                },
                onComplete: () => {
                    CleanAudio.play('cash');
                    gsap.fromTo(this.totalValue.scale, { x: 1.4, y: 1.4 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
                },
            }, '<')
            .to(this.offers, { alpha: 1, duration: 0.3, onComplete: () => void (this.offers.eventMode = 'static') }, '>-0.1')
            .to(this.buttons, { alpha: 1, y: 0, duration: 0.35, ease: 'back.out(2)', onComplete: () => void (this.buttons.eventMode = 'static') }, `<`);
    }

    /** Gone (fading out). */
    public hide(): void {
        this.timeline?.kill();
        gsap.to(this, { alpha: 0, duration: 0.2, onComplete: () => void (this.visible = false) });
        for (const bit of this.confetti) bit.sprite.destroy();
        this.confetti.length = 0;
    }

    /** Confetti from the top, in the medal's colour and the theme's. */
    private burstConfetti(color: number): void {
        const colors = [color, 0xff2ec7, 0x00e5ff, 0xffffff, 0xffc95a];
        const { x, y, width } = this.screen;
        for (let k = 0; k < RESULT.confetti; k++) {
            const bit = new PIXI.Sprite(confettiTexture());
            bit.anchor.set(0.5);
            bit.scale.set(0.5 + Math.random() * 0.5);
            bit.tint = colors[k % colors.length];
            bit.position.set(x + Math.random() * width, y - 20 - Math.random() * 200);
            bit.rotation = Math.random() * Math.PI;
            this.confettiLayer.addChild(bit);
            this.confetti.push({ sprite: bit, vx: (Math.random() - 0.5) * 80, vy: 160 + Math.random() * 220, spin: (Math.random() - 0.5) * 8, wobble: Math.random() * 6 });
        }
    }

    /** Each frame: the rays turning, the glow breathing, the race button breathing, the confetti falling. */
    public tick(delta: number): void {
        if (!this.visible) return;
        this.time += delta;
        this.rays.rotation += delta * 0.25;
        this.glow.scale.set(0.5 * (1 + Math.sin(this.time * 2) * 0.05));
        if (this.buttons.alpha > 0.99) this.next.scale.set(1 + Math.sin(this.time * 5) * 0.04);
        this.offers.tick(delta);
        const bottom = this.screen.y + this.screen.height + 40;
        for (let k = this.confetti.length - 1; k >= 0; k--) {
            const bit = this.confetti[k];
            bit.sprite.x += (bit.vx + Math.sin(this.time * 3 + bit.wobble) * 40) * delta;
            bit.sprite.y += bit.vy * delta;
            bit.sprite.rotation += bit.spin * delta;
            bit.sprite.scale.x = Math.abs(Math.cos(this.time * 4 + bit.wobble)) * 0.8 + 0.2;
            if (bit.sprite.y > bottom) {
                bit.sprite.destroy();
                this.confetti.splice(k, 1);
            }
        }
    }

    /** Laid out for the screen: the dim over all of it, the column in the middle, as big as fits. */
    public reposition(full: { x: number; y: number; width: number; height: number }, safe: { x: number; y: number; width: number; height: number }): void {
        this.screen = full;
        this.safe = safe;
        this.dim.clear().beginFill(0x0b0420, 0.72).drawRect(full.x - 50, full.y - 50, full.width + 100, full.height + 100).endFill();
        const design = RESULT.design + this.offerRoom;
        const scale = Math.min(1, (safe.height - 30) / design, (safe.width - 24) / 560);
        this.column.scale.set(scale);
        this.column.position.set(safe.x + safe.width / 2, safe.y + Math.max(10, (safe.height - design * scale) / 2));
    }

    public override destroy(): void {
        this.timeline?.kill();
        gsap.killTweensOf([this, this.next.scale, this.garage.scale, this.totalValue.scale, ...this.stars, ...this.stars.map((star) => star.scale)]);
        super.destroy({ children: true });
    }
}
