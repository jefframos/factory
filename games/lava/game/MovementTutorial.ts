import * as PIXI from 'pixi.js';
import type { WardrobeParts } from '../../character/customization/parts';
import type { PlayHud } from '../../character/game/PlayHud';
import { usesTouchControls } from '../../character/game/Controls';
import type { FreeController } from '../../character/game/FreeController';
import type { CameraRig } from '../../character/game/CameraRig';
import type { LavaProgress } from './LavaProgress';

/** Visual, nonmodal hints; completion follows actual movement and launched jumps, not arbitrary taps. */
export class MovementTutorial {
    public readonly view = new PIXI.Container();
    private readonly keys = new PIXI.Container();
    private readonly finger: PIXI.Sprite;
    private readonly ring = new PIXI.Graphics();
    private readonly cameraHint = new PIXI.Container();
    private readonly cameraArea = new PIXI.Graphics();
    private readonly mouse = new PIXI.Graphics();
    private readonly cameraFinger: PIXI.Sprite;
    private readonly caps: { view: PIXI.Container; face: PIXI.NineSlicePlane }[] = [];
    private state = '';
    private time = 0;
    private moved = 0;
    private jumps: number;
    private lookTravel: number;
    private looked = 0;
    private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    public constructor(private readonly parts: WardrobeParts, hand: PIXI.Texture,
        private readonly hud: PlayHud, private readonly controller: FreeController,
        private readonly camera: CameraRig, private readonly progress: LavaProgress) {
        this.jumps = controller.jumps;
        this.lookTravel = camera.lookTravel;
        this.finger = new PIXI.Sprite(hand);
        this.finger.anchor.set(0.18, 0.14);
        this.finger.rotation = -Math.PI / 2;
        this.cameraFinger = new PIXI.Sprite(hand);
        this.cameraFinger.anchor.set(0.18, 0.14);
        this.cameraFinger.rotation = -Math.PI / 2;
        this.cameraFinger.scale.set(0.32);
        this.mouse.lineStyle(3, 0xffffff).beginFill(0x152338, 0.95).drawRoundedRect(-16, -24, 32, 48, 14).endFill()
            .beginFill(0x5de9a4).drawRoundedRect(-12, -20, 10, 17, 4).endFill();
        const arrows = new PIXI.Graphics().lineStyle(3, 0xffffff);
        for (let i = 0; i < 4; i++) {
            const angle = i * Math.PI / 2;
            const x = Math.cos(angle), y = Math.sin(angle);
            arrows.moveTo(x * 38, y * 38).lineTo(x * 64, y * 64)
                .moveTo(x * 54 - y * 9, y * 54 + x * 9).lineTo(x * 64, y * 64)
                .lineTo(x * 54 + y * 9, y * 54 - x * 9);
        }
        this.cameraHint.addChild(this.cameraArea, arrows, this.mouse, this.cameraFinger);
        this.view.eventMode = 'none';
        this.view.addChild(this.cameraHint, this.keys, this.ring, this.finger);
    }

    public update(delta: number, enabled: boolean): void {
        const stage = this.progress.tutorial;
        this.view.visible = enabled && stage !== 'done';
        const jumped = this.controller.jumps !== this.jumps;
        this.jumps = this.controller.jumps;
        const travel = Math.max(0, this.camera.lookTravel - this.lookTravel);
        this.lookTravel = this.camera.lookTravel;
        if (!this.view.visible) return;
        this.looked += travel;
        if (stage === 'move' && this.controller.grounded && this.controller.velocity.length() > 0.4) {
            this.moved += delta;
            if (this.moved >= 1) this.progress.setTutorial(this.looked >= 80 || this.camera.mode !== 'third' ? 'jump' : 'camera');
        } else if (stage === 'camera' && (this.looked >= 80 || this.camera.mode !== 'third')) {
            this.progress.setTutorial('jump');
        } else if (stage === 'jump' && jumped) {
            this.progress.setTutorial('done');
            this.view.visible = false;
            return;
        }
        this.time += delta;
        const touch = usesTouchControls();
        const key = `${touch}|${stage}`;
        if (key !== this.state) {
            this.state = key;
            this.caps.length = 0;
            for (const child of this.keys.removeChildren()) child.destroy({ children: true });
            if (!touch) {
                const labels = stage !== 'jump'
                    ? [['W', -100, -30], ['A', -160, 30], ['S', -100, 30], ['D', -40, 30], ['SPACE', 110, 30]] as const
                    : [['SPACE', 0, 0]] as const;
                for (const [label, x, y] of labels) {
                    const cap = new PIXI.Container();
                    cap.position.set(x, y);
                    const face = this.parts.button('Blue', label === 'SPACE' ? 180 : 54, 54);
                    cap.addChild(face, this.parts.text(label, 27));
                    this.keys.addChild(cap);
                    this.caps.push({ view: cap, face });
                }
            }
        }
        const { width, height } = this.hud.app.screen;
        const pulse = (Math.sin(this.time * 4) + 1) / 2;
        this.cameraHint.visible = stage !== 'jump' && this.camera.mode === 'third';
        const cameraScale = Math.min(1, width / 650, height / 550);
        this.cameraHint.scale.set(cameraScale);
        this.cameraHint.position.set(width * 0.72, height * 0.43);
        this.cameraArea.clear().lineStyle(2, 0xa9dfff, 0.7).beginFill(0x152338, 0.16)
            .drawRoundedRect(-92, -84, 184, 168, 22).endFill();
        const drag = this.reducedMotion ? 0 : Math.sin(this.time * 2.5) * 28;
        this.mouse.visible = !touch;
        this.cameraFinger.visible = touch;
        this.mouse.position.set(drag, -drag * 0.4);
        this.mouse.scale.set(0.95 + pulse * 0.05);
        this.cameraFinger.position.set(drag, -drag * 0.4);
        this.keys.visible = !touch;
        this.finger.visible = this.ring.visible = touch && stage !== 'camera';
        if (touch) {
            const target = this.hud.tutorialTarget(stage === 'jump' ? 'jump' : 'move');
            const scale = Math.min(width / 720, height / 600, 0.85);
            const travel = stage === 'move' && !this.reducedMotion ? Math.sin(this.time * 2.5) * 44 * scale : 0;
            this.finger.scale.set(0.4 * scale * (stage === 'jump' ? 0.9 + pulse * 0.1 : 1));
            this.finger.position.set(target.x + travel, target.y - (stage === 'move' ? Math.abs(travel) * 0.5 : 0));
            this.ring.clear().lineStyle(3, 0xffffff, 0.4 + pulse * 0.5)
                .drawCircle(target.x, target.y, (stage === 'move' ? 65 : 52) * scale);
        } else {
            const scale = Math.min(1, width / 500, height / 500);
            this.keys.position.set(width / 2, height - this.hud.progression.bottomInset - 20 - 57 * scale);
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

    public dispose(): void { this.view.destroy({ children: true }); }
}
