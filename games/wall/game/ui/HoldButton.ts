// HoldButton.ts
//
// Hold to punch, by the thumb: a big button low on the right. Held down, the hands punch on their own (WallScene, HOLD
// punches a second plus IRON GRIP's), where AUTO would; let go anywhere, they stop. Pressed, it sinks and glows, its punches a second over it. There from
// the first rewind on. Held, it hurries on between walls too (HOLD.rush): ▶▶ in its corner.

import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import { RoundFace, sprite, text } from './parts';

export const HOLD_BUTTON = { size: 112, icon: 72 };

export class HoldButton extends PIXI.Container {
    /** It's held down now (or latched on, with AUTO HOLD). */
    public pressed = false;
    /** AUTO HOLD's had: a tap keeps it on, the next lets it go. */
    private auto = false;
    private latched = false;
    private readonly lock = sprite('Icon_Lock03', 34);
    private readonly body = new PIXI.Container();
    private readonly glow = sprite('ItemFrame_BgGlow', HOLD_BUTTON.size + 30);
    /** Its label: HOLD, and its punches a second while it's held. */
    private readonly words = text('HOLD', 26, 0xffffff, 0x5c0f16, 7);
    private pointer: number | null = null;
    private pointerStartedAt = 0;
    private latchedAtPress = false;
    private clock = 0;

    public get latching(): boolean {
        return this.auto;
    }

    public get holding(): boolean {
        return this.pointer !== null;
    }

    public set latching(enabled: boolean) {
        if (enabled === this.auto) return;
        this.auto = enabled;
        if (enabled) {
            this.latched = true;
            this.pressed = true;
            this.pointer = null;
            this.lock.visible = true;
        } else if (this.latched) {
            this.latched = false;
            this.lock.visible = false;
            this.release();
        }
    }

    public constructor() {
        super();
        const { size } = HOLD_BUTTON;
        this.glow.tint = 0xffb04a;
        this.glow.alpha = 0;
        // (Round, as the power-ups: the pack's circle in red, a light in it, its shine.)
        const back = new RoundFace(size, 0xff3d4a);
        const fist = sprite('Wall_fists', HOLD_BUTTON.icon);
        fist.y = -10;
        this.words.y = size / 2 - 24;
        // Fast forward, a round badge on its corner (as the rewind's): held, it also hurries on between walls.
        const forward = new PIXI.Container();
        const disc = sprite('BorderFrame_Circle78', 46);
        disc.tint = 0x2a1050;
        forward.addChild(disc);
        for (const x of [-6, 6]) {
            const arrow = sprite('Icon_Arrow_Next1', 20);
            arrow.x = x;
            forward.addChild(arrow);
        }
        forward.position.set(-size * 0.36, -size * 0.36);
        this.lock.position.set(size * 0.36, -size * 0.36);
        this.lock.visible = false;
        this.body.addChild(this.glow, back, fist, this.words, forward, this.lock);
        this.addChild(this.body);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.hitArea = new PIXI.Circle(0, 0, size * 0.62);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            // (Not a punch on the wall too.)
            event.stopPropagation();
            this.press(event.pointerId);
        });
        window.addEventListener('pointerup', this.onUp, true);
        window.addEventListener('pointercancel', this.onUp, true);
        window.addEventListener('blur', this.release);
    }

    private press(id: number): void {
        if (this.pointer !== null) return;
        this.pointerStartedAt = performance.now();
        this.latchedAtPress = this.latched;
        if (this.latched) {
            this.pointer = id;
            return;
        }
        if (this.pressed) return;
        this.pressed = true;
        this.pointer = id;
        gsap.killTweensOf(this.body.scale);
        gsap.to(this.body.scale, { x: 0.9, y: 0.9, duration: 0.08 });
    }

    private readonly onUp = (event: PointerEvent): void => {
        if (this.pointer === null || event.pointerId !== this.pointer) return;
        if (this.latchedAtPress && event.type !== 'pointercancel' && performance.now() - this.pointerStartedAt < 300) {
            this.latched = false;
            this.lock.visible = false;
            this.release();
            return;
        }
        if (this.latching && this.pressed) {
            this.latched = true;
            this.lock.visible = true;
            this.pointer = null;
            return;
        }
        this.release();
    };

    private readonly release = (): void => {
        if (this.latched) {
            this.pointer = null;
            return;
        }
        if (!this.pressed) return;
        this.pressed = false;
        this.pointer = null;
        gsap.killTweensOf(this.body.scale);
        gsap.to(this.body.scale, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
    };

    /** Shown for the first time: a jump, so it's seen. */
    public bump(): void {
        gsap.killTweensOf(this.scale);
        this.scale.set(1.35);
        gsap.to(this.scale, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1, 0.35)' });
    }

    /** `perSecond`: its punches a second (shown over it while it's held). */
    public update(delta: number, perSecond: number): void {
        this.clock += delta;
        if (!this.visible && this.pressed) this.release();
        this.glow.alpha = this.pressed ? 0.75 + 0.25 * Math.sin(this.clock * 12) : 0;
        // (Held: its label says how fast it's going.)
        const label = this.pressed ? `${perSecond}/s` : this.latching ? 'AUTO' : 'HOLD';
        if (this.words.text !== label) this.words.text = label;
    }

    public override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        window.removeEventListener('pointerup', this.onUp, true);
        window.removeEventListener('pointercancel', this.onUp, true);
        window.removeEventListener('blur', this.release);
        super.destroy(options);
    }
}
