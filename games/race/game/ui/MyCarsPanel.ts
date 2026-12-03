// MyCarsPanel.ts
//
// MY CARS (from the end screen), super simple:
//  - the grid: every car in play. The player's own in their looks (the one driven ringed green); the ones not got yet
//    blacked out (their shape only, a lock): what they'll look like kept for when they come.
//  - a tap on one of theirs: it's driven, and its page opens: the car big, and what it's won to choose from, a row
//    each: PAINT (its own paint, and the colours won for it), STRIPES and SIDE (none, and the colours won). A tap puts
//    it on (the car's look kept). Back to the grid, or closed.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { CleanAudio } from '../audio/CleanAudio';
import type { CarStyle } from '../car/DirtyCar';
import { playCars } from '../data/RaceCars';
import { RaceProgress, modelOf } from '../data/RaceProgress';
import { carThumb } from './CarThumbs';
import { baked, icon } from './hudArt';
import { sprite, text } from './parts';

/**
 * Its look (design units): the panel's width; the grid's cards (size, gap, columns); the title's room, the foot's; the
 * round buttons; the lock; the car's page: the picture's width, a row's label width, a swatch's size and gap.
 */
export const MY_CARS = {
    width: 600, card: 172, cardHeight: 124, gap: 12, columns: 3, head: 96, foot: 28, close: 64, lock: 34,
    picture: 440, label: 130, swatch: 54, swatchGap: 12, rowGap: 18,
    /** The pictures drawn this much bigger than they show (sharp on a phone's screen): the grid's, the page's. */
    sharp: 1.6, sharpBig: 2.4,
    /** The paint badge on the player's cars (a tap opens the car's page), its size; the hint under the title. */
    badge: 50, hint: 22,
};

const RES = 2;

type Box = { x: number; y: number; width: number; height: number };
type Row = 'body' | 'racing' | 'side';

/** A swatch's face: the colour (a ring round it), or none / the car's own paint (null). */
function swatchFace(colour: number | null, row: Row): PIXI.Sprite {
    const r = MY_CARS.swatch / 2;
    const g = new PIXI.Graphics();
    if (colour !== null) g.beginFill(colour).drawCircle(0, 0, r - 4).endFill();
    else if (row === 'body') {
        // (Its own paint: half light, half dark.)
        g.beginFill(0xb8b8c8).arc(0, 0, r - 4, -Math.PI / 4, (Math.PI * 3) / 4).endFill();
        g.beginFill(0x3a3448).arc(0, 0, r - 4, (Math.PI * 3) / 4, (Math.PI * 7) / 4).endFill();
    } else {
        // (None: dark, crossed out.)
        g.beginFill(0x1a1030).drawCircle(0, 0, r - 4).endFill();
        g.lineStyle(5, 0xff5a6a).moveTo(-r * 0.5, r * 0.5).lineTo(r * 0.5, -r * 0.5);
    }
    g.lineStyle(3, 0xffffff, 0.35).drawCircle(0, 0, r - 4);
    return baked(g);
}

export class MyCarsPanel extends PIXI.Container {
    public isOpen = false;
    /** The player's car changed (another driven, or its look): the race's car to match. */
    public onChange: (() => void) | null = null;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private height_ = 400;
    private screen: { full: Box; safe: Box } | null = null;
    /** The car's page open (its id), or the grid (null). */
    private page: string | null = null;

    public constructor() {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.dim.on('pointertap', () => this.close());
        this.addChild(this.dim, this.panel);
    }

    /** The cars on the grid: the player's not in play first (an old car of theirs), then every one in play. */
    private cars(): string[] {
        const mine = RaceProgress.ownedCars().filter((id) => !playCars().includes(id));
        return [...mine, ...playCars()];
    }

    public open(): void {
        if (this.isOpen) return;
        this.isOpen = true;
        this.visible = true;
        this.page = null;
        CleanAudio.play('tap', 1, 0.9);
        this.build();
        const { x } = this.panel.scale;
        gsap.fromTo(this.panel.scale, { x: x * 0.6, y: x * 0.6 }, { x, y: x, duration: 0.35, ease: 'back.out(1.8)' });
    }

    public close(): void {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.visible = false;
        CleanAudio.play('tap');
    }

    /** The panel (the grid, or the car's page), laid out again. */
    private build(): void {
        this.panel.removeChildren().forEach((child) => child.destroy({ children: true }));
        if (this.page) this.buildPage(this.page);
        else this.buildGrid();
        if (this.screen) this.reposition(this.screen.full, this.screen.safe);
    }

    /** The back, the title, the close button (and back to the grid, on a car's page); the top's y. */
    private frame(title: string, back: boolean): number {
        const top = -this.height_ / 2;
        const card = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_card'), 56, 56, 56, 56);
        card.width = MY_CARS.width * RES;
        card.height = this.height_ * RES;
        card.scale.set(1 / RES);
        card.position.set(-MY_CARS.width / 2, top);
        card.eventMode = 'static';
        card.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        const words = text(title, 44, 0xffffff, 0x6a0a5c, 8);
        words.skew.x = -0.2;
        words.y = top + MY_CARS.head / 2 - 6;
        this.panel.addChild(card, words);
        const button = (picture: PIXI.Container, x: number, act: () => void) => {
            const root = new PIXI.Container();
            const disc = PIXI.Sprite.from('rhud_button');
            disc.anchor.set(0.5);
            disc.scale.set(MY_CARS.close / Math.max(1, disc.texture.width));
            root.addChild(disc, picture);
            root.position.set(x, top + MY_CARS.head / 2);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
            root.on('pointertap', act);
            this.panel.addChild(root);
        };
        button(sprite('Icon_Close02', MY_CARS.close * 0.5), MY_CARS.width / 2 - 50, () => this.close());
        if (back) {
            const arrow = baked(new PIXI.Graphics().beginFill(0xffffff).drawPolygon([-14, 0, 8, -16, 8, 16]).endFill());
            button(arrow, -MY_CARS.width / 2 + 50, () => {
                CleanAudio.play('tap');
                this.page = null;
                this.build();
            });
        }
        return top;
    }

    private buildGrid(): void {
        const cars = this.cars();
        const rows = Math.ceil(cars.length / MY_CARS.columns);
        this.height_ = MY_CARS.head + 20 + rows * (MY_CARS.cardHeight + MY_CARS.gap) + MY_CARS.foot;
        const top = this.frame('MY CARS', false);
        const hint = text('TAP YOUR CAR TO PAINT IT', MY_CARS.hint, 0x8df3ff, 0x0b0420, 5);
        hint.y = top + MY_CARS.head - 12;
        this.panel.addChild(hint);
        const across = MY_CARS.card + MY_CARS.gap;
        cars.forEach((id, k) => {
            const column = k % MY_CARS.columns;
            const row = Math.floor(k / MY_CARS.columns);
            const card = this.card(id);
            card.position.set((column - (MY_CARS.columns - 1) / 2) * across, top + MY_CARS.head + 20 + row * (MY_CARS.cardHeight + MY_CARS.gap) + MY_CARS.cardHeight / 2);
            this.panel.addChild(card);
        });
    }

    private card(id: string): PIXI.Container {
        const mine = RaceProgress.hasCar(id);
        const driven = mine && RaceProgress.car === id;
        const root = new PIXI.Container();
        const back = new PIXI.Graphics();
        back.beginFill(mine ? 0x2a1450 : 0x120826, 0.9);
        if (driven) back.lineStyle(5, 0x2bff88, 1);
        else if (mine) back.lineStyle(3, 0x8df3ff, 0.6);
        back.drawRoundedRect(-MY_CARS.card / 2, -MY_CARS.cardHeight / 2, MY_CARS.card, MY_CARS.cardHeight, 18).endFill();
        const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
        picture.anchor.set(0.5);
        // (Not got: the car as it comes, blacked out: its shape only.)
        if (!mine) {
            picture.tint = 0x000000;
            picture.alpha = 0.85;
        }
        carThumb(modelOf(id), mine ? RaceProgress.lookOf(id) : null, (texture) => {
            if (picture.destroyed) return;
            picture.texture = texture;
            picture.scale.set((MY_CARS.card * 0.96) / Math.max(1, texture.width));
        }, MY_CARS.sharp);
        root.addChild(back, picture);
        if (!mine) {
            const lock = icon('lock', MY_CARS.lock);
            lock.position.set(MY_CARS.card / 2 - 24, -MY_CARS.cardHeight / 2 + 24);
            lock.alpha = 0.8;
            root.addChild(lock);
            return root;
        }
        // (A spray can badge: a tap paints it (its page).)
        const badge = new PIXI.Container();
        const disc = PIXI.Sprite.from('rhud_button');
        disc.anchor.set(0.5);
        disc.scale.set(MY_CARS.badge / Math.max(1, disc.texture.width));
        badge.addChild(disc, icon('spray_can', MY_CARS.badge * 0.62));
        badge.position.set(MY_CARS.card / 2 - 18, MY_CARS.cardHeight / 2 - 18);
        // (Its pulse stopped when it goes: the scale kept, as a destroyed sprite has none to read.)
        const pulse = badge.scale;
        gsap.to(pulse, { x: 1.12, y: 1.12, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        badge.on('destroyed', () => gsap.killTweensOf(pulse));
        root.addChild(badge);
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        root.on('pointertap', () => {
            CleanAudio.play('pop', 1, 1.1);
            // (Driven now, and its page open.)
            if (!driven) {
                RaceProgress.drive(id);
                this.onChange?.();
            }
            this.page = id;
            this.build();
        });
        return root;
    }

    /** A car's page: the car big (as it looks now), and what it's won, a row each. */
    private buildPage(id: string): void {
        const got = RaceProgress.unlocksOf(id);
        const rows: { row: Row; words: string; options: (number | null)[] }[] = [
            { row: 'body', words: 'PAINT', options: [null, ...got.body] },
            { row: 'racing', words: 'STRIPES', options: [null, ...got.racing] },
            { row: 'side', words: 'SIDE', options: [null, ...got.side] },
        ];
        const perLine = Math.max(1, Math.floor((MY_CARS.width - MY_CARS.label - 40) / (MY_CARS.swatch + MY_CARS.swatchGap)));
        const lines = (count: number) => Math.ceil(count / perLine);
        const pictureHeight = (MY_CARS.picture * 176) / 256;
        const rowsHeight = rows.reduce((sum, one) => sum + lines(one.options.length) * (MY_CARS.swatch + MY_CARS.swatchGap) + MY_CARS.rowGap, 0);
        this.height_ = MY_CARS.head + pictureHeight + 10 + rowsHeight + MY_CARS.foot;
        const top = this.frame('MY CAR', true);
        const style: CarStyle = { paint: '', decals: [], racing: null, side: null, ...(RaceProgress.lookOf(id) ?? {}) };
        // The car, as it looks now (the picture kept till the new one's made).
        const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
        picture.anchor.set(0.5);
        picture.y = top + MY_CARS.head + pictureHeight / 2 - 10;
        const draw = () => carThumb(modelOf(id), { ...style }, (texture) => {
            if (picture.destroyed) return;
            picture.texture = texture;
            picture.scale.set(MY_CARS.picture / Math.max(1, texture.width));
        }, MY_CARS.sharpBig);
        draw();
        this.panel.addChild(picture);
        let y = top + MY_CARS.head + pictureHeight + 10;
        const left = -MY_CARS.width / 2 + 30;
        for (const { row, words, options } of rows) {
            const label = text(words, 26, 0xffffff, 0x0b0420, 6);
            label.skew.x = -0.2;
            label.anchor.set(0, 0.5);
            label.position.set(left, y + MY_CARS.swatch / 2);
            this.panel.addChild(label);
            const rings: PIXI.Graphics[] = [];
            const current = () => (row === 'body' ? style.body ?? null : style[row]);
            options.forEach((colour, k) => {
                const swatch = new PIXI.Container();
                const ring = new PIXI.Graphics().lineStyle(5, 0x2bff88).drawCircle(0, 0, MY_CARS.swatch / 2 + 1);
                ring.visible = current() === colour;
                rings.push(ring);
                swatch.addChild(swatchFace(colour, row), ring);
                swatch.position.set(
                    left + MY_CARS.label + (k % perLine) * (MY_CARS.swatch + MY_CARS.swatchGap) + MY_CARS.swatch / 2,
                    y + Math.floor(k / perLine) * (MY_CARS.swatch + MY_CARS.swatchGap) + MY_CARS.swatch / 2,
                );
                swatch.eventMode = 'static';
                swatch.cursor = 'pointer';
                swatch.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
                swatch.on('pointertap', () => {
                    if (current() === colour) return;
                    CleanAudio.play('pop', 1, 1.2);
                    if (row === 'body') style.body = colour;
                    else style[row] = colour;
                    rings.forEach((one, j) => (one.visible = j === k));
                    gsap.fromTo(swatch.scale, { x: 0.85, y: 0.85 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                    RaceProgress.setCar(modelOf(id), { ...style });
                    this.onChange?.();
                    draw();
                });
                this.panel.addChild(swatch);
            });
            y += lines(options.length) * (MY_CARS.swatch + MY_CARS.swatchGap) + MY_CARS.rowGap;
        }
    }

    /** Laid out for the screen: the dim over all of it, the panel in the middle, as big as fits. */
    public reposition(full: Box, safe: Box): void {
        this.screen = { full, safe };
        this.dim.clear().beginFill(0x0b0420, 0.75).drawRect(full.x - 50, full.y - 50, full.width + 100, full.height + 100).endFill();
        const scale = Math.min(1, (safe.height - 30) / this.height_, (safe.width - 20) / MY_CARS.width);
        this.panel.scale.set(scale);
        this.panel.position.set(safe.x + safe.width / 2, safe.y + safe.height / 2);
    }
}
