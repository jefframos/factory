// RaceHud.ts
//
// The race's HUD, without a word: the place (top left, big: 3 of 6), the race's timeline (top middle: a bar with each
// car's dot along it, the player's big and yellow, a chequered flag at its end), the coins (top right). At the finish,
// the place on a medal in the middle and the coins it paid, flying to the wallet; a white flash between races.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { cash, slice } from './hudArt';
import { text, write } from './parts';

/** The timeline's size, how far down; the place's size; the coins' pill. */
const LINE = { width: 420, height: 16, top: 50, dot: 7, player: 11 };
const PLACE = { size: 76, left: 20, top: 16 };
const COINS = { width: 150, height: 48, right: 14, top: 44, icon: 52 };
/** The medal's colours by place (gold, silver, bronze, then plain). */
const MEDAL = [0xffc93a, 0xd6dde6, 0xd98b4a, 0x6c86a8];

export class RaceHud extends PIXI.Container {
    private readonly place = new PIXI.Container();
    private readonly placeNumber = text('6', PLACE.size, 0xffffff, 0x12263e, 10);
    private readonly placeOf = text('/6', PLACE.size * 0.4, 0xd6e6ff, 0x12263e, 6);
    private readonly line = new PIXI.Container();
    private readonly lineBack = new PIXI.Graphics();
    private readonly dots = new PIXI.Container();
    private readonly playerDot = new PIXI.Graphics();
    private readonly coins = new PIXI.Container();
    private readonly coinCount = text('0', 24, 0xffffff, 0x1c1d33, 5);
    private readonly result = new PIXI.Container();
    private readonly medal = new PIXI.Graphics();
    private readonly medalNumber = text('1', 96, 0xffffff, 0x3a2a00, 12);
    private readonly paid = text('+0', 44, 0xfff27a, 0x0a3a6a, 9);
    private readonly flash = new PIXI.Graphics();
    private width_ = LINE.width;
    private shownCoins = 0;
    private lastPlace = 0;

    public constructor() {
        super();
        this.placeNumber.anchor.set(0, 0);
        this.placeOf.anchor.set(0, 1);
        this.place.addChild(this.placeNumber, this.placeOf);
        this.line.addChild(this.lineBack, this.dots, this.playerDot);
        this.playerDot.lineStyle(4, 0x12263e).beginFill(0xffd23c).drawCircle(0, 0, LINE.player).endFill();
        const pill = slice('panel', COINS.width, COINS.height);
        const icon = cash(COINS.icon);
        icon.x = -COINS.width / 2 + 6;
        this.coinCount.x = 14;
        this.coins.addChild(pill, icon, this.coinCount);
        this.medalNumber.y = -6;
        this.paid.y = 120;
        this.result.addChild(this.medal, this.medalNumber, this.paid);
        this.result.visible = false;
        this.flash.alpha = 0;
        this.addChild(this.line, this.place, this.coins, this.result, this.flash);
    }

    /** The place (1: first) of `of`; it pops when it gets better. */
    public setPlace(place: number, of: number): void {
        if (place === this.lastPlace) return;
        const better = this.lastPlace && place < this.lastPlace;
        this.lastPlace = place;
        write(this.placeNumber, String(place));
        write(this.placeOf, `/${of}`);
        this.placeOf.position.set(this.placeNumber.width + 4, this.placeNumber.height - 12);
        if (better) gsap.fromTo(this.place.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(3)' });
    }

    /** Each car's share of the race done (0 to 1): the rivals', and the player's. */
    public setLine(rivals: number[], player: number): void {
        while (this.dots.children.length < rivals.length) {
            this.dots.addChild(new PIXI.Graphics().lineStyle(3, 0x12263e).beginFill(0xe8eef6).drawCircle(0, 0, LINE.dot).endFill());
        }
        const at = (share: number) => -this.width_ / 2 + Math.max(0, Math.min(1, share)) * this.width_;
        rivals.forEach((share, k) => (this.dots.children[k].x = at(share)));
        this.playerDot.x = at(player);
    }

    /** The coins as they are. */
    public setCoins(amount: number): void {
        this.shownCoins = amount;
        write(this.coinCount, String(amount), COINS.width - 70);
    }

    /** Finished: the place on its medal, the coins it paid counting into the wallet. */
    public showResult(place: number, paid: number, total: number): void {
        this.result.visible = true;
        this.medal.clear();
        this.medal.lineStyle(8, 0x12263e).beginFill(MEDAL[Math.min(place, MEDAL.length) - 1]).drawCircle(0, 0, 78).endFill();
        this.medal.lineStyle(0).beginFill(0xffffff, 0.3).drawEllipse(-24, -32, 26, 14).endFill();
        write(this.medalNumber, String(place));
        write(this.paid, `+${paid}`);
        gsap.killTweensOf([this.result.scale, this.result]);
        this.result.alpha = 1;
        gsap.fromTo(this.result.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2.2)' });
        // (The wallet counting up to it.)
        const from = { n: this.shownCoins };
        gsap.to(from, { n: total, duration: 0.9, delay: 0.4, ease: 'power1.out', onUpdate: () => this.setCoins(Math.round(from.n)) });
        gsap.fromTo(this.coins.scale, { x: 1, y: 1 }, { x: 1.15, y: 1.15, duration: 0.15, delay: 0.4, yoyo: true, repeat: 3 });
    }

    public hideResult(): void {
        gsap.to(this.result, { alpha: 0, duration: 0.2, onComplete: () => void (this.result.visible = false) });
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

    public reposition(): void {
        const full = Game.overlayScreenData;
        const screen = Game.safeScreenData ?? full;
        if (!screen || !full) return;
        const { topLeft, width, height } = screen;
        this.place.position.set(topLeft.x + PLACE.left, topLeft.y + PLACE.top);
        this.coins.position.set(topLeft.x + width - COINS.right - COINS.width / 2, topLeft.y + COINS.top);
        // (The timeline: between the place and the coins.)
        this.width_ = Math.max(140, Math.min(LINE.width, width - 2 * (COINS.width + COINS.right + 30)));
        this.line.position.set(topLeft.x + width / 2, topLeft.y + LINE.top);
        this.lineBack.clear();
        this.lineBack.lineStyle(4, 0x12263e).beginFill(0x1c3352, 0.85).drawRoundedRect(-this.width_ / 2 - 10, -LINE.height / 2, this.width_ + 20, LINE.height, LINE.height / 2).endFill();
        // (The finish: a chequered flag at its end.)
        const fx = this.width_ / 2 + 6;
        this.lineBack.lineStyle(3, 0xffffff).moveTo(fx, LINE.height / 2 + 2).lineTo(fx, -LINE.height - 16);
        for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) this.lineBack.lineStyle(0).beginFill((x + y) % 2 ? 0x1b1e24 : 0xffffff).drawRect(fx + x * 6, -LINE.height - 16 + y * 6, 6, 6).endFill();
        this.result.position.set(topLeft.x + width / 2, topLeft.y + height * 0.36);
        this.flash.clear().beginFill(0xffffff).drawRect(full.topLeft.x - 50, full.topLeft.y - 50, full.width + 100, full.height + 100).endFill();
    }

    public override destroy(): void {
        gsap.killTweensOf([this.place.scale, this.result.scale, this.result, this.flash, this.coins.scale]);
        super.destroy({ children: true });
    }
}
