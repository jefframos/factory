// ToolGift.ts
//
// A new tool, given: as the car that brings it rolls in, its picture pops up over the garage (top middle, between the
// tasks and coverage tabs and the buttons over them) on a glowing card under a NEW tab, light turning behind it; a moment,
// then it flies down into the dock (where its slot then bounces). The player sees what they've got before they need it.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import type { Tool } from '../data/CarJobs';
import { CleanAudio } from '../audio/CleanAudio';
import { drawIcon } from './ToolBar';
import { HUD_COLORS, slice, titleTab, toolPicture } from './hudArt';
import { text } from './parts';

/** The card's size, the picture's; how long it stays before flying (s); the light's turn (radians a second). */
export const GIFT = { width: 170, height: 150, picture: 112, hold: 2.2, spin: 0.8 };

export class ToolGift extends PIXI.Container {
    private readonly rays: PIXI.Sprite;
    private readonly card = new PIXI.Container();
    private busy = false;

    public constructor() {
        super();
        this.visible = false;
        this.rays = PIXI.Sprite.from('Image_Effect_Rotate');
        this.rays.anchor.set(0.5);
        this.rays.tint = HUD_COLORS.yellow;
        this.rays.alpha = 0.7;
        this.addChild(this.rays, this.card);
    }

    /**
     * `tool` given: shown at its place, then flown to `to` (this container's parent's space); `landed` when it gets there.
     */
    public give(tool: Tool, to: () => PIXI.Point, landed: () => void): void {
        if (this.busy) return;
        this.busy = true;
        this.card.removeChildren().forEach((child) => child.destroy({ children: true }));
        const back = slice('panel', GIFT.width, GIFT.height);
        const picture = toolPicture(tool, GIFT.picture, (t) => drawIcon(t));
        picture.y = 8;
        const word = text('NEW', 30, 0xffffff, 0x0a2a6a, 6);
        word.anchor.set(0.5);
        const tab = titleTab(110, word);
        tab.y = -GIFT.height / 2 - 4;
        this.card.addChild(back, picture, tab);
        this.rays.scale.set((GIFT.width * 1.9) / Math.max(1, this.rays.texture.width));
        this.visible = true;
        this.alpha = 1;
        this.card.position.set(0, 0);
        const home = { x: this.x, y: this.y };
        gsap.killTweensOf([this, this.scale, this.card.scale, this.rays]);
        this.scale.set(1);
        CleanAudio.play('complete');
        CleanAudio.play('sparkle', 0.8, 1.2);
        gsap.fromTo(this.card.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2.2)' });
        gsap.fromTo(this.rays, { alpha: 0 }, { alpha: 0.7, duration: 0.4 });
        gsap.to(this.rays, { rotation: `+=${GIFT.spin * (GIFT.hold + 1.5)}`, duration: GIFT.hold + 1.5, ease: 'none' });
        // Then down into the dock.
        gsap.delayedCall(GIFT.hold, () => {
            const target = to();
            CleanAudio.play('whoosh', 0.8, 1.1);
            gsap.to(this.rays, { alpha: 0, duration: 0.2 });
            gsap.to(this.scale, { x: 0.35, y: 0.35, duration: 0.55, ease: 'power2.in' });
            gsap.to(this, {
                x: target.x, y: target.y, duration: 0.55, ease: 'power2.in',
                onComplete: () => {
                    this.visible = false;
                    this.position.set(home.x, home.y);
                    this.scale.set(1);
                    this.busy = false;
                    landed();
                },
            });
        });
    }

    public get showing(): boolean {
        return this.busy;
    }

    public override destroy(): void {
        gsap.killTweensOf([this, this.scale, this.card.scale, this.rays]);
        super.destroy({ children: true });
    }
}
