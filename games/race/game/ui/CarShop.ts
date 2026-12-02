// CarShop.ts
//
// The garage dock's Cars section, without a word: every car in the game (the editor's) as a card: its picture (drawn from
// its model: CarThumbs), how cool it is (its grade's stars), and whose it is (the player's: a tick, the one driven lit
// green; not yet: dark, a padlock, a coin and its price). A tap shows it on the turntable; under the cards, for the one
// shown: drive it (a tick: the player's), or buy it (a coin and its price: green if there's enough, shaking if not).

import { RaceAnalytics } from '../analytics/RaceAnalytics';
import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { RACE_CARS, gradeOf, variationsOf } from '../data/RaceCars';
import { RaceProgress, modelOf } from '../data/RaceProgress';
import { carPrice } from '../data/Shop';
import { CleanAudio } from '../audio/CleanAudio';
import { icon } from './hudArt';
import { plainText, sprite } from './parts';
import { tap } from './CustomizePanel';
import { carThumb } from './CarThumbs';
import { COIN, frame, glass, hudIcon, priceTag, wideButton } from './synthKit';
import { bakedOnce } from './bakeCache';

/** A card's size, its picture's; the action's button. */
const CARD = { width: 150, height: 132, picture: 132, gap: 10, star: 15, action: 190, actionHeight: 64 };

export interface CarShopHandlers {
    /** The car shown on the turntable. */
    show: (vehicle: string) => void;
    /** The car driven now (bought, or one of the player's picked). */
    drive: (vehicle: string) => void;
    /** Something bought (the coins changed). */
    bought: () => void;
}

interface Card {
    vehicle: string;
    root: PIXI.Container;
    lit: PIXI.Container;
    driven: PIXI.Container;
    lock: PIXI.Container;
    tick: PIXI.Container;
}

export class CarShop {
    public readonly view = new PIXI.Container();
    private readonly cards: Card[] = [];
    /** The buy button (the dock places it, outside the window): shown only for a car not the player's, the cars open. */
    public readonly action = new PIXI.Container();
    /** Whether the cars are open (the buy button shown at all). */
    private open = false;
    /** The buy button's backs (made once: the one for now shown): enough coins, not enough. */
    private readonly actionBacks = {
        go: wideButton('go', CARD.action, CARD.actionHeight),
        cannot: wideButton('off', CARD.action, CARD.actionHeight),
    };
    private readonly actionCoin = hudIcon(COIN, 40);
    private readonly actionPrice = plainText('0', 30, 0xffffff, 0x0b3a1a, 4);
    private shown = RaceProgress.car;
    private drawn = false;

    public constructor(private readonly handlers: CarShopHandlers) {
        // (Every car in the game, and each its variations (the editor's, not the tests): cars of their own, their ids.)
        const ids = RACE_CARS.flatMap((model) => [model, ...variationsOf(model).filter((variation) => !variation.test).map((variation) => `${model}~${variation.id}`)]);
        for (const vehicle of ids) {
            const root = new PIXI.Container();
            const back = glass(CARD.width, CARD.height);
            const lit = frame(CARD.width + 12, CARD.height + 12, 0x00e5ff);
            const driven = frame(CARD.width + 12, CARD.height + 12, 0x2fe04a);
            const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
            picture.anchor.set(0.5);
            picture.y = -8;
            picture.name = 'picture';
            // (Its grade: stars along its foot (baked once a grade).)
            const grade = Math.round(gradeOf(modelOf(vehicle)));
            const stars = bakedOnce(`car-stars-${grade}`, () => {
                const g = new PIXI.Graphics();
                for (let k = 0; k < 5; k++) starShape(g, (k - 2) * (CARD.star + 3), CARD.height / 2 - 16, CARD.star / 2, k < grade ? 0xffc93a : 0x2a3346);
                return g;
            });
            // (Its lock, made once: shown while it isn't the player's.)
            const lock = new PIXI.Container();
            // (Nothing over it: a small lock badge on its corner, its price beside.)
            const badge = hudIcon('rhud_nitro', 32);
            badge.position.set(-CARD.width / 2 + 22, -CARD.height / 2 + 22);
            const padlock = icon('lock', 18);
            padlock.position.copyFrom(badge.position);
            lock.addChild(badge);
            const tag = priceTag(carPrice(vehicle), 16);
            tag.position.set(CARD.width / 2 - 8 - tag.width / 2, -CARD.height / 2 + 24);
            lock.addChild(padlock, tag);
            const tick = sprite('Icon_Check03_s', 30);
            tick.position.set(CARD.width / 2 - 18, -CARD.height / 2 + 18);
            root.addChild(back, lit, driven, picture, stars, lock, tick);
            // (A variation: its body's colour on its corner, the picture being the model's own.)
            const [, variation] = vehicle.split('~');
            const body = variation ? variationsOf(modelOf(vehicle)).find((made) => made.id === variation)?.style.body : null;
            if (body !== null && body !== undefined) {
                const swatch = hudIcon('rhud_swatch', 30);
                swatch.tint = body;
                swatch.position.set(-CARD.width / 2 + 24, CARD.height / 2 - 38);
                const gloss = hudIcon('rhud_swatch_gloss', 30);
                gloss.position.copyFrom(swatch.position);
                root.addChild(swatch, gloss);
            }
            tap(root, () => {
                CleanAudio.play('tap');
                this.show(vehicle);
                this.handlers.show(vehicle);
            });
            this.view.addChild(root);
            this.cards.push({ vehicle, root, lit, driven, lock, tick });
        }
        this.action.addChild(this.actionBacks.go, this.actionBacks.cannot, this.actionCoin, this.actionPrice);
        tap(this.action, () => this.act());
        this.refresh();
    }

    /** The car shown on the turntable (lit). */
    public show(vehicle: string): void {
        this.shown = vehicle;
        this.refresh();
    }

    /** The cars opened or closed: the buy button shown with them. */
    public setOpen(open: boolean): void {
        this.open = open;
        this.refresh();
    }

    /** The shown car bought (enough coins) and driven, or a shake. */
    private act(): void {
        const vehicle = this.shown;
        if (RaceProgress.hasCar(vehicle)) return;
        if (RaceProgress.buyCar(vehicle, carPrice(vehicle))) {
            RaceAnalytics.car(vehicle);
            CleanAudio.play('cash');
            CleanAudio.play('sparkle', 0.9, 1.1);
            this.handlers.bought();
            this.handlers.drive(vehicle);
            this.refresh();
            return;
        }
        CleanAudio.play('tap', 0.7, 0.6);
        gsap.killTweensOf(this.action);
        const x = this.action.x;
        gsap.to(this.action, { duration: 0.3, keyframes: { x: [x - 8, x + 7, x - 4, x] } });
    }

    /** Whose each car is now, the one shown lit, the one driven ringed green; the action for the one shown. */
    public refresh(): void {
        for (const card of this.cards) {
            const mine = RaceProgress.hasCar(card.vehicle);
            card.lit.visible = card.vehicle === this.shown;
            card.driven.visible = card.vehicle === RaceProgress.car;
            card.tick.visible = mine;
            card.lock.visible = !mine;
            // (Not the player's yet: dimmed.)
            const picture = card.root.getChildByName('picture') as PIXI.Sprite | null;
            if (picture) picture.alpha = mine ? 1 : 0.6;
        }
        // (The buy button: only for a car not the player's (a coin, its price; green when there are coins enough).)
        const mine = RaceProgress.hasCar(this.shown);
        const price = carPrice(this.shown);
        const can = RaceProgress.coins >= price;
        this.action.visible = this.open && !mine;
        this.actionBacks.go.visible = can;
        this.actionBacks.cannot.visible = !can;
        if (this.actionPrice.text !== String(price)) this.actionPrice.text = String(price);
        this.actionCoin.x = -40;
        this.actionPrice.x = 16;
    }

    /** Laid out `width` across (its middle on x 0, its top on y 0): the cards in a grid. Its height. */
    public layout(width: number): number {
        if (!this.drawn) {
            this.drawn = true;
            // (The pictures, drawn in turn as the section first opens.)
            for (const card of this.cards) {
                carThumb(modelOf(card.vehicle), (texture) => {
                    const picture = card.root.getChildByName('picture') as PIXI.Sprite | null;
                    if (!picture || picture.destroyed) return;
                    picture.texture = texture;
                    picture.scale.set(CARD.picture / Math.max(1, texture.width));
                });
            }
        }
        const top = 0;
        const cell = CARD.width + CARD.gap;
        const columns = Math.max(1, Math.floor((width + CARD.gap) / cell));
        const across = Math.min(this.cards.length, columns) * cell - CARD.gap;
        this.cards.forEach((card, k) => card.root.position.set(-across / 2 + CARD.width / 2 + (k % columns) * cell, top + CARD.height / 2 + Math.floor(k / columns) * (CARD.height + CARD.gap)));
        return top + Math.ceil(this.cards.length / columns) * (CARD.height + CARD.gap);
    }

    public destroy(): void {
        gsap.killTweensOf(this.action);
        this.view.destroy({ children: true });
    }
}

/** A five-pointed star (`r` across its points), this colour, a dark edge. */
function starShape(g: PIXI.Graphics, x: number, y: number, r: number, color: number): void {
    const points: number[] = [];
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * 0.45;
        points.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.lineStyle(2, 0x0a1220).beginFill(color).drawPolygon(points).endFill();
}
