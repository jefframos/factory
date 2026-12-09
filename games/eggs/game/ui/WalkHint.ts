// WalkHint.ts: shows how to walk, when the guide's next goal is a walk away (the shop, the training bar, back to the
// pad) and the player stands still: a finger dragging the stick on touch, the W A S D keys pressing in turn on a
// keyboard. Not modal; it goes as soon as the player walks. Lava's MovementTutorial, cut to the walk.

import * as PIXI from 'pixi.js';
import type { WardrobeParts } from '../../../character/customization/parts';
import type { PlayHud } from '../../../character/game/PlayHud';
import { usesTouchControls } from '../../../character/game/Controls';

/** Standing still this long (s) with somewhere to go shows the hint; less before the player has ever walked. */
const IDLE_FIRST = 0.6, IDLE_LATER = 3.5;
/** Walking this long (s, in all) counts as knowing how. */
const LEARNED = 1.5;

export class WalkHint {
    public readonly view = new PIXI.Container();
    private readonly keys = new PIXI.Container();
    private readonly caps: { view: PIXI.Container; face: PIXI.NineSlicePlane }[] = [];
    private readonly finger: PIXI.Sprite;
    private readonly ring = new PIXI.Graphics();
    private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    private time = 0;
    private idle = 0;
    private walked = 0;
    private touchShown?: boolean;

    public constructor(private readonly parts: WardrobeParts, private readonly hud: PlayHud) {
        this.finger = parts.sprite('tutorial_hand_1', 128);
        this.finger.anchor.set(0.18, 0.14);
        this.finger.rotation = -Math.PI / 2;
        this.view.eventMode = 'none';
        this.view.visible = false;
        this.view.addChild(this.keys, this.ring, this.finger);
    }

    /** Has the player walked enough to know how (then the hint waits longer before showing). */
    public get learned(): boolean { return this.walked >= LEARNED; }

    /**
     * `goal`: the guide wants the player somewhere else; `moving`: they're walking now; `blocked`: a panel, a throw,
     * a pause (no hint then).
     */
    public update(delta: number, goal: boolean, moving: boolean, blocked: boolean): void {
        if (moving) { this.walked += delta; this.idle = 0; }
        else if (goal && !blocked) this.idle += delta;
        else this.idle = 0;
        const show = goal && !blocked && !moving && this.idle >= (this.learned ? IDLE_LATER : IDLE_FIRST);
        this.view.visible = show;
        if (!show) return;
        this.time += delta;
        const touch = usesTouchControls();
        if (touch !== this.touchShown) this.build(touch);
        const { width, height } = this.hud.app.screen;
        const pulse = (Math.sin(this.time * 4) + 1) / 2;
        this.keys.visible = !touch;
        this.finger.visible = this.ring.visible = touch;
        if (touch) {
            const target = this.hud.tutorialTarget('move');
            const scale = Math.min(width / 720, height / 600, 0.85);
            const travel = this.reducedMotion ? 0 : Math.sin(this.time * 2.5) * 44 * scale;
            this.finger.scale.set(120 * scale / Math.max(1, this.finger.texture.height));
            this.finger.position.set(target.x + travel, target.y - Math.abs(travel) * 0.5);
            this.ring.clear().lineStyle(4, 0xffffff, 0.4 + pulse * 0.5).drawCircle(target.x, target.y, 65 * scale);
        } else {
            // (Where the stick is on a phone, bottom left: off the character in the middle of the screen.)
            const target = this.hud.tutorialTarget('move');
            const scale = Math.min(0.85, width / 720, height / 600);
            this.keys.position.set(Math.max(target.x, 100 * scale), Math.min(target.y + 30 * scale, height - 40 * scale));
            this.keys.scale.set(scale);
            const pressed = Math.floor(this.time / 0.55) % this.caps.length;
            const down = !this.reducedMotion && this.time % 0.55 < 0.3;
            this.caps.forEach(({ view: cap, face }, index) => {
                cap.scale.set(index === pressed && down ? 0.88 : 1);
                face.tint = index === pressed && down ? 0x80eaff : 0xffffff;
                cap.pivot.y = index === pressed && down ? -5 : 0;
            });
        }
    }

    private build(touch: boolean): void {
        this.touchShown = touch;
        this.caps.length = 0;
        for (const child of this.keys.removeChildren()) child.destroy({ children: true });
        if (touch) return;
        for (const [label, x, y] of [['W', 0, -60], ['A', -60, 0], ['S', 0, 0], ['D', 60, 0]] as const) {
            const cap = new PIXI.Container();
            cap.position.set(x, y);
            const face = this.parts.button('Blue', 54, 54);
            cap.addChild(face, this.parts.text(label, 27));
            this.keys.addChild(cap);
            this.caps.push({ view: cap, face });
        }
    }

    public dispose(): void { this.view.destroy({ children: true }); }
}
