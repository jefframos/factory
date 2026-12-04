// LuckyWheel.ts
//
// A wheel of fortune any game can take: eight pockets round a hub, a prize in each (its icon, its words), the gold
// pointer at the top over the winning pocket, the red SPIN button in the middle. Its art is in ./assets (the Layer Lab
// roulette: rim, pockets, dividers, pointer, button), loaded by LuckyWheel.load(); the prizes' icons are the game's
// (textures, or frame names of its atlas).
//
// spin() picks a prize by the weights (or the one asked for), turns the wheel several times round to land on it, eases
// out over the dividers (onTick each one: a click), pops the winner and resolves with it. What a prize gives is the
// game's. LuckyWheelPopup (beside this) is the whole window round it: dim, title, the button, the close.
//
// Sizes are the art's own (the wheel ~940 across): scale the container to fit.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { bakedIcon, smoothDownscale } from '../BakedIcon';
import Roulette_Button from './assets/Roulette_Button.png';
import Roulette_Edge from './assets/Roulette_Edge.png';
import Roulette_Edge_InnerShadow from './assets/Roulette_Edge_InnerShadow.png';
import Roulette_Pocket_Bg from './assets/Roulette_Pocket_Bg.png';
import Roulette_Pocket_Border from './assets/Roulette_Pocket_Border.png';
import Roulette_WinningPocket from './assets/Roulette_WinningPocket.png';
import Button01_l_Green from './assets/Button01_l_Green.png';
import Button_Round06_Red from './assets/Button_Round06_Red.png';
import Icon_Close02 from './assets/Icon_Close02.png';
import Image_Effect_Rotate from './assets/Image_Effect_Rotate.png';
import ItemIcon_Video from './assets/ItemIcon_Video.png';
import Icon_Exclamation from './assets/Icon_Exclamation.png';

/** The wheel's art (./assets), by name: its urls (Vite's). */
const urls: Record<string, string> = { Roulette_Button, Roulette_Edge, Roulette_Edge_InnerShadow, Roulette_Pocket_Bg, Roulette_Pocket_Border, Roulette_WinningPocket, Button01_l_Green, Button_Round06_Red, Icon_Close02, Image_Effect_Rotate, ItemIcon_Video, Icon_Exclamation };

/** One of the wheel's art by its file name (no extension). */
export function wheelArt(name: string): PIXI.Texture {
    const url = urls[name];
    return url ? PIXI.Texture.from(url) : PIXI.Texture.EMPTY;
}

/** A pocket's prize: its id (the game's), its words, its icon (a texture or an atlas frame), how likely (weight), its pocket's colour. */
export interface WheelPrize {
    id: string;
    label: string;
    icon?: PIXI.Texture | string;
    weight: number;
    color?: number;
    labelSize?: number;
    iconSize?: number;
    shine?: boolean;
}

/** How it looks: the pockets' two colours in turn, the dividers', the inner shadow's, the words' font and colours. */
export interface LuckyWheelLook {
    pockets: [number, number];
    lines: number;
    shadow: number;
    font: string;
    labelColor: number;
    labelStroke: number;
    spinWords: string;
    /** The winning pocket's colour, and its flash's. */
    win: number;
    winFlash: number;
}

export const LUCKY_WHEEL_LOOK: LuckyWheelLook = {
    pockets: [0x0a6ef0, 0x1f8ff5], lines: 0x0b4cb8, shadow: 0x0b4cb8,
    font: 'Arial Black, Arial, sans-serif', labelColor: 0xffffff, labelStroke: 0x0a2a6a, spinWords: 'SPIN',
    win: 0xffb321, winFlash: 0xffffff,
};

/**
 * The spin: whole turns before it lands, how long (s), how far off the pocket's middle it may stop (a share of the
 * pocket), the winner's pop.
 */
export const LUCKY_WHEEL_SPIN = { turns: 5, seconds: 4.2, wobble: 0.35, pop: 1.25, snap: 0.45, flashes: 3 };

/** The art's measures (px): the pockets' reach, the pointer's hub (its share down the sprite), the icon and words in a pocket. */
const ART = { reach: 425, rimScale: 2, hubX: 0.4935, hubY: 0.796, iconAt: -318, icon: 124, labelAt: -222, label: 58 };

export class LuckyWheel extends PIXI.Container {
    /** Loads the wheel's art (once; before building one). */
    public static load(): Promise<unknown> {
        // (Mipmapped: the little wheel on the HUD draws this ~940 px art at a tenth of it.)
        return PIXI.Assets.load(Object.values(urls)).then((loaded) => {
            for (const url of Object.values(urls)) smoothDownscale(PIXI.Texture.from(url));
            return loaded;
        });
    }

    /** How big the wheel ends up on screen (its container's scale): its icons are baked down for it. */
    private shown = 1;

    /** Each divider passing the pointer while it turns (a click). */
    public onTick: (() => void) | null = null;
    /** The SPIN button in the middle tapped. */
    public onSpinTap: (() => void) | null = null;

    private readonly turning = new PIXI.Container();
    private readonly pointer = new PIXI.Sprite(wheelArt('Roulette_WinningPocket'));
    private readonly button = new PIXI.Container();
    private readonly buttonWords: PIXI.Text;
    private pockets: PIXI.Container[] = [];
    /** Each pocket's back, and its colour (the winner's changes, then goes back at the next spin). */
    private backs: PIXI.Sprite[] = [];
    private tints: number[] = [];
    /** The winner's lit things (its flash, its rays), gone at the next spin. */
    private lit: PIXI.Container[] = [];
    private prizes: WheelPrize[] = [];
    private turningNow = false;

    /** `shown`: the scale it'll be drawn at (the HUD's little one: ~0.1), so its icons are baked for that. */
    constructor(prizes: WheelPrize[], private readonly look: LuckyWheelLook = LUCKY_WHEEL_LOOK, shown = 1) {
        super();
        this.shown = shown;
        const rim = new PIXI.Sprite(wheelArt('Roulette_Edge'));
        rim.anchor.set(0.5);
        rim.scale.set(ART.rimScale);
        const shadow = new PIXI.Sprite(wheelArt('Roulette_Edge_InnerShadow'));
        shadow.anchor.set(0.5);
        shadow.scale.set(ART.rimScale);
        shadow.tint = look.shadow;
        shadow.alpha = 0.55;
        this.pointer.anchor.set(ART.hubX, ART.hubY);
        const face = new PIXI.Sprite(wheelArt('Roulette_Button'));
        face.anchor.set(0.5);
        this.buttonWords = new PIXI.Text(look.spinWords, {
            fontFamily: look.font, fontSize: 52, fill: 0xffffff, stroke: 0x7a0a1a, strokeThickness: 10, fontWeight: '900',
        });
        this.buttonWords.anchor.set(0.5);
        if (this.buttonWords.width > 150) this.buttonWords.scale.set(150 / this.buttonWords.width);
        this.button.addChild(face, this.buttonWords);
        this.button.eventMode = 'static';
        this.button.cursor = 'pointer';
        this.button.hitArea = new PIXI.Circle(0, 0, 100);
        this.button.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            if (!this.turningNow) this.onSpinTap?.();
        });
        this.addChild(rim, this.turning, shadow, this.pointer, this.button);
        this.setPrizes(prizes);
    }

    public get spinning(): boolean {
        return this.turningNow;
    }

    /** The prizes, one a pocket (eight: the dividers' art; fewer repeat round). */
    public setPrizes(prizes: WheelPrize[]): void {
        if (this.turningNow) return;
        this.prizes = prizes;
        this.unlight();
        this.turning.removeChildren().forEach((child) => child.destroy({ children: true }));
        this.pockets = [];
        this.backs = [];
        this.tints = [];
        this.lit = [];
        const count = 8;
        const step = (Math.PI * 2) / count;
        for (let k = 0; k < count; k++) {
            const prize = prizes[k % Math.max(1, prizes.length)];
            const pocket = new PIXI.Container();
            pocket.rotation = k * step;
            const back = new PIXI.Sprite(wheelArt('Roulette_Pocket_Bg'));
            back.anchor.set(0.5, 1);
            back.tint = prize?.color ?? this.look.pockets[k % 2];
            pocket.addChild(back);
            this.backs.push(back);
            this.tints.push(back.tint as number);
            const prizeArt = new PIXI.Container();
            if (prize?.shine) {
                const shine = new PIXI.Sprite(wheelArt('Image_Effect_Rotate'));
                shine.name = `wheel-prize-shine:${prize.id}`;
                shine.anchor.set(0.5);
                shine.y = ART.iconAt;
                shine.tint = 0xffe994;
                shine.alpha = 0.75;
                shine.scale.set((prize.iconSize ?? ART.icon) * 1.65 / Math.max(1, shine.texture.width));
                prizeArt.addChild(shine);
            }
            if (prize?.icon) {
                const size = prize.iconSize ?? ART.icon;
                const icon = bakedIcon(prize.icon, size, size * this.shown);
                icon.name = `wheel-prize-icon:${prize.id}`;
                icon.y = ART.iconAt;
                prizeArt.addChild(icon);
            }
            if (prize?.label) {
                const words = new PIXI.Text(prize.label, {
                    fontFamily: this.look.font, fontSize: prize.labelSize ?? ART.label, fill: this.look.labelColor,
                    stroke: this.look.labelStroke, strokeThickness: 10, fontWeight: '900',
                });
                words.anchor.set(0.5);
                words.name = `wheel-prize-label:${prize.id}`;
                words.y = ART.labelAt;
                // (As wide as the pocket is there, less a margin: the next pocket's words never touch it.)
                const room = 2 * Math.abs(ART.labelAt) * Math.tan(Math.PI / 8) * 0.78;
                if (words.width > room) words.scale.set(room / words.width);
                prizeArt.addChild(words);
            }
            pocket.addChild(prizeArt);
            this.turning.addChild(pocket);
            this.pockets.push(pocket);
        }
        const lines = new PIXI.Sprite(wheelArt('Roulette_Pocket_Border'));
        lines.anchor.set(0.5);
        lines.tint = this.look.lines;
        this.turning.addChild(lines);
    }

    /** The SPIN button: on (tappable), or dimmed (no spin to be had). */
    public setButton(on: boolean, words = this.look.spinWords): void {
        this.buttonWords.text = words;
        this.buttonWords.scale.set(1);
        if (this.buttonWords.width > 150) this.buttonWords.scale.set(150 / this.buttonWords.width);
        this.button.alpha = on ? 1 : 0.6;
        this.button.eventMode = on ? 'static' : 'none';
    }

    /** A prize by the weights (its pocket). */
    public pick(): number {
        const total = this.prizes.reduce((sum, prize) => sum + Math.max(0, prize.weight), 0);
        let roll = Math.random() * total;
        for (let k = 0; k < this.prizes.length; k++) {
            roll -= Math.max(0, this.prizes[k].weight);
            if (roll <= 0) return k;
        }
        return 0;
    }

    /** Turns and lands on pocket `index` (by the weights if none given): resolves with its prize once it's stopped. */
    public spin(index = this.pick()): Promise<WheelPrize> {
        if (this.turningNow) return Promise.reject(new Error('already spinning'));
        this.turningNow = true;
        this.button.eventMode = 'none';
        this.unlight();
        const step = (Math.PI * 2) / this.pockets.length;
        const from = this.turning.rotation % (Math.PI * 2);
        this.turning.rotation = from;
        // (The pocket's middle under the pointer: the wheel turned back by its angle; a little off its middle, not on a line.)
        const off = (Math.random() * 2 - 1) * LUCKY_WHEEL_SPIN.wobble * step * 0.5;
        let to = -index * step + off;
        while (to <= from + LUCKY_WHEEL_SPIN.turns * Math.PI * 2) to += Math.PI * 2;
        let last = Math.floor((from + step / 2) / step);
        return new Promise((resolve) => {
            gsap.to(this.turning, {
                rotation: to,
                duration: LUCKY_WHEEL_SPIN.seconds,
                ease: 'power4.out',
                onUpdate: () => {
                    const now = Math.floor((this.turning.rotation + step / 2) / step);
                    if (now !== last) {
                        last = now;
                        this.onTick?.();
                        gsap.fromTo(this.pointer, { rotation: -0.12 }, { rotation: 0, duration: 0.18, ease: 'back.out(3)', overwrite: true });
                    }
                },
                onComplete: () => {
                    // (Stopped a little off the middle: it settles into the pocket, a click as it does.)
                    gsap.to(this.turning, {
                        rotation: to - off,
                        duration: LUCKY_WHEEL_SPIN.snap,
                        ease: 'back.out(2.5)',
                        onStart: () => this.onTick?.(),
                        onComplete: () => {
                            this.turningNow = false;
                            this.button.eventMode = 'static';
                            this.light(index);
                            resolve(this.prizes[index % Math.max(1, this.prizes.length)]);
                        },
                    });
                },
            });
        });
    }

    /** The winner lit: its pocket gold, flashing white a few times; its rays turning behind its prize, which jumps and wobbles. */
    private light(index: number): void {
        const pocket = this.pockets[index];
        const back = this.backs[index];
        if (!pocket || !back) return;
        back.tint = this.look.win;
        const flash = new PIXI.Sprite(back.texture);
        flash.anchor.copyFrom(back.anchor);
        flash.tint = this.look.winFlash;
        flash.alpha = 0;
        gsap.to(flash, { alpha: 0.75, duration: 0.12, yoyo: true, repeat: LUCKY_WHEEL_SPIN.flashes * 2 - 1, ease: 'sine.inOut' });
        const rays = new PIXI.Sprite(wheelArt('Image_Effect_Rotate'));
        rays.anchor.set(0.5);
        rays.y = ART.iconAt;
        rays.tint = 0xfff3b0;
        rays.alpha = 0.9;
        rays.scale.set(0);
        gsap.to(rays.scale, { x: 0.95, y: 0.95, duration: 0.35, ease: 'back.out(2)' });
        gsap.to(rays, { rotation: Math.PI * 2, duration: 4, ease: 'none', repeat: -1 });
        pocket.addChildAt(flash, 1);
        pocket.addChildAt(rays, 2);
        this.lit.push(flash, rays);
        const art = pocket.children[pocket.children.length - 1];
        if (art) {
            gsap.killTweensOf([art.scale, art]);
            gsap.fromTo(art.scale, { x: 1, y: 1 }, { x: LUCKY_WHEEL_SPIN.pop + 0.25, y: LUCKY_WHEEL_SPIN.pop + 0.25, duration: 0.18, ease: 'power2.out', yoyo: true, repeat: 1 });
            gsap.fromTo(art, { rotation: -0.25 }, { rotation: 0, duration: 0.8, ease: 'elastic.out(1.4, 0.3)', delay: 0.1 });
            gsap.to(art.scale, { x: 1.12, y: 1.12, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 0.4 });
        }
    }

    /** The last winner back as it was. */
    private unlight(): void {
        this.backs.forEach((back, k) => (back.tint = this.tints[k]));
        for (const thing of this.lit) {
            gsap.killTweensOf([thing, thing.scale]);
            thing.destroy();
        }
        this.lit = [];
        for (const pocket of this.pockets) {
            const art = pocket.children[pocket.children.length - 1];
            if (!art) continue;
            gsap.killTweensOf([art, art.scale]);
            art.scale.set(1);
            art.rotation = 0;
        }
    }

    /** Where pocket `index`'s prize is on the screen now (for something to fly from it). */
    public prizePoint(index: number): PIXI.Point {
        const pocket = this.pockets[index];
        return pocket ? pocket.toGlobal(new PIXI.Point(0, ART.iconAt)) : this.toGlobal(new PIXI.Point());
    }

    /** Idle: turning slowly (a HUD button's little wheel). */
    public idle(delta: number, speed = 0.4): void {
        if (!this.turningNow) this.turning.rotation += delta * speed;
    }

    public override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        this.unlight();
        gsap.killTweensOf([this.turning, this.pointer]);
        super.destroy(options);
    }
}
