// OfferCards.ts
//
// The car cards on the end screen, under the rewards (green: what's on offer): a new car (its price) and a change on the
// player's own car (free), side by side. One can be taken (a tap: the car's the player's, or the change on theirs; the
// other fades), or none: RACE goes on regardless. A new car without the coins for it: its price red, a tap shakes it.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { CleanAudio } from '../audio/CleanAudio';
import type { CarOffer } from '../data/CarJourney';
import { RaceProgress, modelOf } from '../data/RaceProgress';
import { UPGRADE_TIERS } from '../data/CarStats';
import { STAT_INFO } from './GaragePanel';
import { carThumb } from './CarThumbs';
import { glowSprite } from './RingGauge';
import { sprite, text, write } from './parts';
import { priceTag } from './synthKit';

/**
 * Their look (design units): a card's size (three across), the gap; the picture's width; the words' size; the colours
 * (a car's: green; an upgrade's: orange); the rating's icon size and its level bar.
 */
export const OFFER_CARDS = {
    width: 164, height: 206, gap: 12, picture: 230, pictureY: -4, words: 19, icon: 78,
    back: 0x0c4a2e, edge: 0x2bff88, glow: 0x2bff88, free: 0x2bff88, short: 0xff5a6a,
    /** The room they take on the end screen, the shuffle button's row with them (the buttons under moved down by it). */
    room: 296,
};

/** An upgrade card's look by its tier (levels 1-5, 6-10, 11-15): orange, purple, red. */
export const UPGRADE_LOOKS = [
    { tag: 'UPGRADE', back: 0x4a2606, edge: 0xffa52e, glow: 0xff8a1e, words: 0xffc93a, empty: 0x2a1606 },
    { tag: 'SUPER', back: 0x2c0a52, edge: 0xb46bff, glow: 0x9a4dff, words: 0xd9b3ff, empty: 0x1a0632 },
    { tag: 'ULTRA', back: 0x520a14, edge: 0xff4a5a, glow: 0xff2a3e, words: 0xff9aa4, empty: 0x320610 },
];

/** The cards' shapes drawn on a canvas this many times over (smooth edges, where PIXI.Graphics comes out jagged). */
const PANEL_RES = 3;
const panels = new Map<string, PIXI.Texture>();

/** A rounded box (its fill, its edge) as a sprite from a canvas texture (made once each), centred. */
function panel(width: number, height: number, radius: number, fill: number, alpha = 1, line = 0, edge = 0): PIXI.Sprite {
    const key = `${width}x${height}r${radius}|${fill}@${alpha}|${line}:${edge}`;
    let texture = panels.get(key);
    if (!texture) {
        const pad = Math.ceil(line / 2) + 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil((width + pad * 2) * PANEL_RES);
        canvas.height = Math.ceil((height + pad * 2) * PANEL_RES);
        const g = canvas.getContext('2d')!;
        g.scale(PANEL_RES, PANEL_RES);
        g.beginPath();
        g.roundRect(pad, pad, width, height, Math.min(radius, width / 2, height / 2));
        const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
        g.globalAlpha = alpha;
        g.fillStyle = hex(fill);
        g.fill();
        if (line > 0) {
            g.globalAlpha = 1;
            g.lineWidth = line;
            g.strokeStyle = hex(edge);
            g.stroke();
        }
        texture = PIXI.Texture.from(canvas);
        panels.set(key, texture);
    }
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(1 / PANEL_RES);
    return sprite;
}

/** The shuffle button: on (debug), how many shuffles an end screen gives, its size, its gap under the cards. */
export const SHUFFLE = { on: true, uses: 1, width: 210, height: 54, gap: 14 };

export class OfferCards extends PIXI.Container {
    /** A card taken (its offer): what it does is the race's; false: it couldn't be (the coins). */
    public onPick: ((offer: CarOffer) => boolean) | null = null;
    private cards: PIXI.Container[] = [];
    private offers: CarOffer[] = [];
    private taken = false;
    private time = 0;
    /** New cards in place of these (the shuffle button): the race's to deal; none: no button. */
    public onShuffle: (() => CarOffer[]) | null = null;
    private readonly shuffle = new PIXI.Container();
    private readonly shuffleWords = text('SHUFFLE', 24, 0xffffff, 0x000000, 5);
    private shufflesLeft = 0;
    private shuffling = false;

    constructor() {
        super();
        const { width, height } = SHUFFLE;
        const back = panel(width, height, height / 2, 0x1a0a40, 0.94, 3, 0x8df3ff);
        const icon = sprite('PictoIcon_Refresh_1', 40);
        icon.x = -width / 2 + 34;
        this.shuffleWords.skew.x = -0.2;
        this.shuffleWords.x = 18;
        this.shuffle.addChild(back, icon, this.shuffleWords);
        this.shuffle.position.set(0, OFFER_CARDS.height + SHUFFLE.gap + height / 2);
        this.shuffle.hitArea = new PIXI.Rectangle(-width / 2, -height / 2, width, height);
        this.shuffle.eventMode = 'static';
        this.shuffle.cursor = 'pointer';
        this.shuffle.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            this.reshuffle();
        });
        this.addChild(this.shuffle);
    }

    /** These cards (none: empty), the shuffles given afresh. */
    public show(offers: CarOffer[]): void {
        this.shufflesLeft = SHUFFLE.uses;
        this.deal(offers);
    }

    /** The cards laid out (the shuffle button shown while there are shuffles left and none's taken). */
    private deal(offers: CarOffer[]): void {
        for (const card of this.cards) {
            for (const child of card.children) gsap.killTweensOf(child);
            card.destroy({ children: true });
        }
        this.cards = [];
        this.offers = offers;
        this.taken = false;
        const across = OFFER_CARDS.width + OFFER_CARDS.gap;
        offers.forEach((offer, k) => {
            const card = this.card(offer, k);
            card.position.set((k - (offers.length - 1) / 2) * across, OFFER_CARDS.height / 2);
            this.addChild(card);
            this.cards.push(card);
        });
        this.showShuffle();
    }

    private showShuffle(): void {
        this.shuffle.visible = SHUFFLE.on && !!this.onShuffle && !this.taken && this.shufflesLeft > 0 && this.offers.length > 0;
        if (this.shuffle.visible) write(this.shuffleWords, this.shufflesLeft > 1 ? `SHUFFLE x${this.shufflesLeft}` : 'SHUFFLE');
    }

    /** New cards: the old flip away, the new flip in. */
    private reshuffle(): void {
        if (this.taken || this.shuffling || this.shufflesLeft <= 0 || !this.onShuffle) return;
        const offers = this.onShuffle();
        if (!offers.length) return;
        this.shufflesLeft--;
        this.shuffling = true;
        CleanAudio.play('tap');
        gsap.fromTo(this.shuffle.scale, { x: 1.15, y: 1.15 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
        for (const card of this.cards) card.eventMode = 'none';
        gsap.to(this.cards.map((card) => card.scale), {
            x: 0, duration: 0.16, ease: 'sine.in', stagger: 0.05,
            onComplete: () => {
                this.deal(offers);
                CleanAudio.play('sparkle', 0.6, 1.3);
                this.cards.forEach((card, k) => gsap.fromTo(card.scale, { x: 0 }, { x: 1, duration: 0.22, delay: k * 0.05, ease: 'back.out(2)' }));
                gsap.delayedCall(0.22 + this.cards.length * 0.05, () => void (this.shuffling = false));
            },
        });
    }

    private card(offer: CarOffer, index: number): PIXI.Container {
        const { width, height } = OFFER_CARDS;
        const upgrade = !!offer.stat;
        // (An upgrade's tier: from its level now (the next level's tier: 1-5 orange, 6-10 purple, 11-15 red).)
        const level = offer.stat ? RaceProgress.levels(RaceProgress.vehicle)[offer.stat] : 0;
        const tier = Math.min(UPGRADE_LOOKS.length - 1, Math.floor(level / UPGRADE_TIERS.per));
        const look = UPGRADE_LOOKS[tier];
        const root = new PIXI.Container();
        const glow = glowSprite(width + 20);
        glow.tint = upgrade ? look.glow : OFFER_CARDS.glow;
        glow.alpha = 0.35;
        const back = panel(width, height, 22, upgrade ? look.back : OFFER_CARDS.back, 0.94, 4, upgrade ? look.edge : OFFER_CARDS.edge);
        root.addChild(glow, back);
        if (offer.stat) {
            // (An upgrade: its rating's icon big, in its colour; under it its tier's bar of 5, the new level flashing.)
            const info = STAT_INFO[offer.stat];
            const picture = sprite(info.frame, OFFER_CARDS.icon);
            picture.tint = info.color;
            picture.y = -24;
            root.addChild(picture);
            const inTier = level - tier * UPGRADE_TIERS.per;
            const step = (width - 40) / UPGRADE_TIERS.per;
            for (let k = 0; k < UPGRADE_TIERS.per; k++) {
                const lit = k < inTier;
                const next = k === inTier;
                const segment = panel(step - 4, 12, 4, lit ? look.edge : next ? 0xffffff : look.empty);
                segment.position.set(-width / 2 + 20 + step * (k + 0.5), 34);
                if (next) gsap.to(segment, { alpha: 0.25, duration: 0.45, yoyo: true, repeat: -1, ease: 'sine.inOut' });
                root.addChild(segment);
            }
        } else {
            // (The car big, wider than the card: cut to the card's shape.)
            const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
            picture.anchor.set(0.5);
            picture.y = OFFER_CARDS.pictureY;
            const mask = panel(width - 6, height - 6, 20, 0xffffff);
            picture.mask = mask;
            root.addChild(mask);
            carThumb(modelOf(offer.id), offer.style, (texture) => {
                if (picture.destroyed) return;
                picture.texture = texture;
                picture.scale.set(OFFER_CARDS.picture / Math.max(1, texture.width));
            }, 2);
            root.addChild(picture);
        }
        // (At its top: what it is (left) and its price, or FREE (right); along its foot: what it gives.)
        const tag = text(upgrade ? look.tag : offer.own ? 'YOUR CAR' : 'NEW CAR', 16, upgrade ? look.words : offer.own ? 0x8df3ff : 0xffd23c, 0x000000, 4);
        tag.anchor.set(0, 0.5);
        tag.position.set(-width / 2 + 12, -height / 2 + 20);
        let cost: PIXI.Container;
        if (offer.own) cost = text('FREE', 16, upgrade ? look.words : OFFER_CARDS.free, 0x000000, 4);
        else {
            cost = priceTag(offer.price, 16);
            if (RaceProgress.coins < offer.price) for (const child of cost.children) if (child instanceof PIXI.Text) child.style.fill = OFFER_CARDS.short;
        }
        cost.position.set(width / 2 - 12 - cost.width / 2, -height / 2 + 20);
        const words = text(upgrade || offer.own ? `+ ${offer.words}` : offer.words, OFFER_CARDS.words, 0xffffff, 0x000000, 5);
        words.skew.x = -0.2;
        words.y = height / 2 - 24;
        if (words.width > width - 20) words.scale.set((width - 20) / words.width);
        root.addChild(tag, cost, words);
        // (Tapped on the card only: its glow, wider, reaches over the next card and must not take its taps.)
        glow.eventMode = 'none';
        root.hitArea = new PIXI.Rectangle(-width / 2, -height / 2, width, height);
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            this.pick(index);
        });
        return root;
    }

    private pick(index: number): void {
        const offer = this.offers[index];
        const card = this.cards[index];
        if (this.taken || !offer || !card) return;
        if (!this.onPick?.(offer)) {
            // (Not the coins for it: a shake.)
            CleanAudio.play('error');
            gsap.killTweensOf(card);
            const x = card.x;
            gsap.fromTo(card, { x: x - 12 }, { x, duration: 0.4, ease: 'elastic.out(1.2, 0.3)' });
            return;
        }
        this.taken = true;
        this.shuffle.visible = false;
        CleanAudio.play('cash');
        CleanAudio.play('sparkle', 0.8, 1.2);
        this.cards.forEach((other, k) => {
            other.eventMode = 'none';
            gsap.killTweensOf(other.scale);
            if (k !== index) gsap.to(other, { alpha: 0.25, duration: 0.25 });
        });
        gsap.fromTo(card.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
        const tick = sprite('Icon_Check03_s', 56);
        tick.position.set(OFFER_CARDS.width / 2 - 26, -OFFER_CARDS.height / 2 + 26);
        card.addChild(tick);
        gsap.fromTo(tick.scale, { x: 0, y: 0 }, { x: tick.scale.x, y: tick.scale.y, duration: 0.35, ease: 'back.out(3)' });
    }

    /** The cards breathing, till one's taken. */
    public tick(delta: number): void {
        if (this.taken || !this.cards.length) return;
        this.time += delta;
        this.cards.forEach((card, k) => {
            if (gsap.isTweening(card.scale)) return;
            card.scale.set(1 + Math.sin(this.time * 4 + k * 2.1) * 0.025);
        });
    }
}
