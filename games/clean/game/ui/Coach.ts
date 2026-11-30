// Coach.ts
//
// Showing, not telling (the first car): the sponge gliding over the car as it's to be scrubbed (back and forth, a
// little figure of eight, tilting as it goes), till the player scrubs; then a hand swiping beside the car, till the
// player turns it. No words. Over everything, never in the way of a finger.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { sprite } from './parts';

/** The scrub: how far it sweeps (px), how fast. The swipe: how far, how long one takes (s). */
const MOVE = { sweep: 95, rise: 26, speed: 3.2, swipe: 170, swipeSeconds: 1.1 };

export type Lesson = 'scrub' | 'turn' | 'tap';

export class Coach extends PIXI.Container {
    private readonly sponge = sprite('hud_tool_sponge', 118);
    private readonly hand = sprite('tutorial_hand', 112);
    private lesson: Lesson | null = null;
    private time = 0;

    public constructor() {
        super();
        // (The hand's fingertip where it points.)
        this.hand.anchor.set(0.2, 0.12);
        this.addChild(this.sponge, this.hand);
        this.sponge.visible = this.hand.visible = false;
        this.eventMode = 'none';
        this.alpha = 0;
    }

    /** What's being shown (null: nothing). */
    public get showing(): Lesson | null {
        return this.lesson;
    }

    public show(lesson: Lesson): void {
        if (lesson === this.lesson) return;
        this.lesson = lesson;
        this.time = 0;
        this.sponge.visible = lesson === 'scrub';
        this.hand.visible = lesson === 'turn' || lesson === 'tap';
        this.hand.alpha = 1;
        gsap.killTweensOf(this);
        gsap.to(this, { alpha: 1, duration: 0.35 });
    }

    public hide(): void {
        if (!this.lesson) return;
        this.lesson = null;
        gsap.killTweensOf(this);
        gsap.to(this, { alpha: 0, duration: 0.25 });
    }

    /**
     * The moves: the sponge over `car` (screen, this container's space), the hand swiping beside it at `side`, or tapping
     * at `tap` (a button, a spot).
     */
    public update(delta: number, car: PIXI.IPointData, side: PIXI.IPointData, tap?: PIXI.IPointData): void {
        this.time += delta;
        const t = this.time * MOVE.speed;
        if (this.sponge.visible) {
            this.sponge.position.set(car.x + Math.sin(t) * MOVE.sweep, car.y + Math.sin(t * 2) * MOVE.rise);
            this.sponge.rotation = Math.cos(t) * 0.22;
            const squash = 1 + Math.abs(Math.cos(t)) * 0.06;
            this.sponge.scale.set((118 / Math.max(1, this.sponge.texture.width)) * squash);
        }
        const handSize = 112 / Math.max(1, this.hand.texture.width);
        if (this.hand.visible && this.lesson === 'tap' && tap) {
            // A tap: the fingertip on it, pressing, again and again.
            const k = this.time % 1;
            const press = k < 0.25 ? k / 0.25 : k < 0.45 ? 1 - (k - 0.25) / 0.2 : 0;
            this.hand.position.set(tap.x + 6 + (1 - press) * 10, tap.y + 8 + (1 - press) * 12);
            this.hand.scale.set(handSize * (1 - press * 0.15));
            this.hand.alpha = 1;
            return;
        }
        if (this.hand.visible) {
            this.hand.scale.set(handSize);
            // A swipe: in from the left, across, lifted away; again.
            const k = (this.time % MOVE.swipeSeconds) / MOVE.swipeSeconds;
            const along = k < 0.75 ? easeInOut(k / 0.75) : 1;
            this.hand.position.set(side.x - MOVE.swipe / 2 + along * MOVE.swipe, side.y + (k < 0.75 ? 0 : (k - 0.75) * 60));
            this.hand.alpha = k < 0.1 ? k / 0.1 : k > 0.8 ? Math.max(0, 1 - (k - 0.8) / 0.2) : 1;
        }
    }

    public override destroy(): void {
        gsap.killTweensOf(this);
        super.destroy({ children: true });
    }
}

const easeInOut = (x: number): number => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
