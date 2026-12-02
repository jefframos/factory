// DoorTransition.ts
//
// Between the race and the garage: a garage's roller door. It drops over the whole screen (slats, a lip with a handle, the
// garage's sign on it), lands with a little bounce and a shake, the scene behind it changes while it's down, then it
// rolls back up. Over everything: on the overlay itself, above its UI, notification and popup layers (and brought to the
// top each time).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { CleanAudio } from '../audio/CleanAudio';
import { glyph } from './hudArt';

/**
 * The door: on (off: the scenes just swap), how long it takes to come down and to go up (s), how long it stays down at
 * the least (s), and for how many frames once the scene behind's ready (its first, heavy frames: a car's paint and
 * materials made, the road ahead built, drawn behind the door, not while it's going up); its slats' height, its colours (light and dark slats, the grooves between, the lip at its foot), the
 * lip's height, the sign's size.
 */
export const DOOR_FX = {
    on: true, down: 0.42, up: 0.5, hold: 0.12, frames: 6,
    slat: 54, light: 0x8fa3bd, dark: 0x7a8fa9, groove: 0x4b5d77, lip: 0x2c3b52, lipHeight: 46, sign: 150,
};

export class DoorTransition extends PIXI.Container {
    private readonly door = new PIXI.Container();
    private readonly slats = new PIXI.Graphics();
    private readonly sign = glyph('hud_icon_garage', DOOR_FX.sign);
    private busy = false;
    private height_ = 0;

    public constructor() {
        super();
        this.door.addChild(this.slats, this.sign);
        this.addChild(this.door);
        this.visible = false;
        this.eventMode = 'static';
    }

    /** Down, `midway` (the scene changed behind it; waited for), up. A second one while it's going is ignored. */
    public async play(midway: () => Promise<void> | void): Promise<void> {
        if (this.busy) return;
        if (!DOOR_FX.on) {
            await midway();
            return;
        }
        this.busy = true;
        this.parent?.addChild(this);
        this.draw();
        this.visible = true;
        const top = Game.overlayScreenData?.topLeft.y ?? 0;
        this.door.y = top - this.height_;
        CleanAudio.play('whoosh', 0.8, 0.7);
        await new Promise<void>((resolve) => gsap.to(this.door, { y: top, duration: DOOR_FX.down, ease: 'bounce.out', onComplete: resolve }));
        CleanAudio.play('pop', 0.9, 0.55);
        gsap.to(this.door, { duration: 0.25, keyframes: { x: [-6, 5, -3, 2, 0] } });
        const held = new Promise((resolve) => window.setTimeout(resolve, DOOR_FX.hold * 1000));
        await Promise.all([midway(), held]);
        for (let k = 0; k < DOOR_FX.frames; k++) await new Promise((resolve) => requestAnimationFrame(resolve));
        // (A scene built behind it put its HUD on top: the door back over it.)
        this.parent?.addChild(this);
        this.draw();
        CleanAudio.play('whoosh', 0.8, 1);
        await new Promise<void>((resolve) => gsap.to(this.door, { y: top - this.height_, duration: DOOR_FX.up, ease: 'power2.in', onComplete: resolve }));
        this.visible = false;
        this.busy = false;
    }

    /** The door the screen's size: slats down to the lip, the sign in the middle. */
    private draw(): void {
        const screen = Game.overlayScreenData;
        if (!screen) return;
        const { slat, light, dark, groove, lip, lipHeight } = DOOR_FX;
        const left = screen.topLeft.x - 20;
        const width = screen.width + 40;
        const height = screen.height;
        this.height_ = height + 40;
        const g = this.slats.clear();
        for (let y = -20, k = 0; y < height - lipHeight; y += slat, k++) {
            g.beginFill(k % 2 ? dark : light).drawRect(left, y, width, slat).endFill();
            // (A groove at each slat's foot, a highlight under it.)
            g.beginFill(groove).drawRect(left, y + slat - 5, width, 5).endFill();
            g.beginFill(0xffffff, 0.18).drawRect(left, y + slat, width, 3).endFill();
        }
        // The lip at its foot, a handle in the middle of it.
        g.beginFill(lip).drawRect(left, height - lipHeight, width, lipHeight).endFill();
        g.beginFill(0x000000, 0.25).drawRect(left, height, width, 10).endFill();
        const middle = screen.topLeft.x + screen.width / 2;
        g.lineStyle(4, 0x12263e).beginFill(0xc7d3e2).drawRoundedRect(middle - 60, height - lipHeight / 2 - 9, 120, 18, 9).endFill().lineStyle(0);
        this.sign.position.set(middle, (height - lipHeight) / 2);
        this.sign.alpha = 0.9;
    }

    public resize(): void {
        if (this.visible) this.draw();
    }
}
