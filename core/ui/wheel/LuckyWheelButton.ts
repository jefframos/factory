// LuckyWheelButton.ts
//
// The wheel of fortune's button on a game's HUD: the wheel itself, small, turning (faster while a free spin's waiting),
// a red "!" bouncing on it then, and under it a green FREE button, or the time to the next free spin on a dark pill. A tap opens the game's
// LuckyWheelPopup (onTap). The game places it, hides it under its own windows, and calls tick() each frame with the
// seconds to the next free spin.

import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import { bakedIcon } from '../BakedIcon';
import { greenPill, smoothPill } from '../SmoothPill';
import { LuckyWheel, wheelArt, type WheelPrize } from './LuckyWheel';

/** The little wheel shows the prizes' icons only (their words don't read that small). */
const iconsOnly = (prizes: WheelPrize[]): WheelPrize[] => prizes.map((prize) => ({ ...prize, label: '' }));

export class LuckyWheelButton extends PIXI.Container {
    public onTap: (() => void) | null = null;
    private readonly mini: LuckyWheel | PIXI.Container;
    private readonly bakedDisc?: PIXI.Sprite;
    private readonly alert = new PIXI.Container();
    private readonly waitWords: PIXI.Text;
    /** Under it: the green FREE button while a spin's free, else a dark pill with the time. */
    private readonly freePill = new PIXI.Container();
    private readonly waitPill: PIXI.Sprite;

    /** `size`: across (px); `font`: the words'; `freeText`: on the green button while a spin's free. */
    constructor(prizes: WheelPrize[], private readonly size: number, font: string, freeText = 'FREE', miniArt?: { rim: string; disc: string; overlay: string }) {
        super();
        if (miniArt) {
            this.mini = new PIXI.Container();
            const layer = (url: string): PIXI.Sprite => {
                const sprite = new PIXI.Sprite(PIXI.Texture.from(url));
                sprite.anchor.set(0.5);
                sprite.width = sprite.height = size;
                return sprite;
            };
            this.bakedDisc = layer(miniArt.disc);
            this.mini.addChild(layer(miniArt.rim), this.bakedDisc, layer(miniArt.overlay));
        } else {
            this.mini = new LuckyWheel(iconsOnly(prizes), undefined, size / 940);
            this.mini.scale.set(size / 940);
            this.mini.setButton(false, '');
        }
        this.mini.eventMode = 'none';
        const badge = new PIXI.Sprite(wheelArt('Button_Round06_Red'));
        badge.anchor.set(0.5);
        badge.scale.set(34 / 94);
        // (Its art is 15 x 29: three quarters of it, a fixed size; read off the texture it can still be loading, 1 px.)
        const mark = bakedIcon(wheelArt('Icon_Exclamation'), 22);
        mark.y = -2;
        const bounce = new PIXI.Container();
        bounce.addChild(badge, mark);
        this.alert.addChild(bounce);
        this.alert.position.set(size / 2 - 8, -size / 2 + 8);
        gsap.to(bounce, { y: -8, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        const pillWidth = size * 1.05;
        const pillHeight = size * 0.34;
        const under = size / 2 + pillHeight * 0.35;
        this.waitPill = smoothPill(pillWidth, pillHeight, 'rgba(20, 22, 34, 0.85)', '#ffffff');
        this.waitWords = new PIXI.Text('', { fontFamily: font, fontSize: Math.round(pillHeight * 0.62), fill: 0xffffff, fontWeight: '900' });
        this.waitWords.anchor.set(0.5);
        const freeLabel = new PIXI.Text(freeText, { fontFamily: font, fontSize: Math.round(pillHeight * 0.62), fill: 0xffffff, stroke: 0x0c5a14, strokeThickness: 4, fontWeight: '900' });
        freeLabel.anchor.set(0.5);
        freeLabel.y = -2;
        this.freePill.addChild(greenPill(wheelArt('Button01_l_Green'), pillWidth, pillHeight), freeLabel);
        for (const thing of [this.waitPill, this.waitWords, this.freePill]) thing.y = under;
        this.addChild(this.mini, this.alert, this.waitPill, this.waitWords, this.freePill);
        this.hitArea = new PIXI.Rectangle(-size * 0.56, -size * 0.56, size * 1.12, size * 1.06 + pillHeight);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            gsap.fromTo(this.scale, { x: 1.15, y: 1.15 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
            this.onTap?.();
        });
    }

    /** New prizes on its little wheel. */
    public setPrizes(prizes: WheelPrize[]): void {
        if (this.mini instanceof LuckyWheel) this.mini.setPrizes(iconsOnly(prizes));
    }

    /** Shown (popping in), or hidden. */
    public show(on: boolean): void {
        if (on && !this.visible) gsap.fromTo(this.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.5)' });
        this.visible = on;
    }

    /** Each frame: `freeIn` seconds to the next free spin (0: one's waiting). */
    public tick(delta: number, freeIn: number): void {
        const free = freeIn <= 0;
        this.alert.visible = free;
        if (this.mini instanceof LuckyWheel) this.mini.idle(delta, free ? 1.6 : 0.4);
        else if (this.bakedDisc) this.bakedDisc.rotation += delta * (free ? 1.6 : 0.4);
        this.freePill.visible = free;
        this.freePill.scale.set(free ? 1 + Math.sin(performance.now() / 160) * 0.04 : 1);
        this.waitPill.visible = this.waitWords.visible = !free;
        const wait = Math.ceil(freeIn);
        if (!free) this.waitWords.text = `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}`;
    }

    public override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        gsap.killTweensOf([this.scale, this.alert.children[0]]);
        super.destroy(options);
    }
}
