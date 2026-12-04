// LavaTransition.ts
//
// The screen transition over the loading (like the other games' — ufo's RadialTransition, race's DoorTransition): drawn
// in PIXI, on top of everything in the HUD's stage, so the UI is never seen before it's laid out.
//   progress(share) — the bar under the title fills (0-1) as the game loads.
//   reveal()        — once frames come smoothly, a hole grows from the middle out, a gold rim on its edge: the game
//                     appears from the centre. Then it takes itself away.
// The cover: lava glowing up from the bottom (a radial gradient baked to a canvas texture), "FLOOR IS LAVA!" bobbing.
// LAVA_FX.loadWipe off: no wipe, the cover just goes.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import type { WardrobeParts } from '../../character/customization/parts';
import { LAVA_FX } from './LavaConfig';

/** The lava, from its hot middle out to the dark (bottom-centre, below the screen). */
const GRADIENT: [number, string][] = [[0, '#ffb02e'], [0.28, '#ff4a12'], [0.62, '#8a1606'], [1, '#2a0805']];
const TITLE = { size: 96, color: 0xfff6de, bob: 8 };
const BAR = { width: 360, height: 24, pad: 4, back: 0x2a0805, rim: 0xffd34d, fill: 0xff8a1f, gap: 120 };
const RIM = { width: 12, color: 0xffd34d, glow: 0xff7a14, glowWidth: 10 };
const WIPE = { seconds: 0.6, delay: 0.1, ease: 'power2.inOut' };
/** reveal() waits for this many frames in a row under SMOOTH_MS (a fresh scene stalls its first frames), MAX_WAIT_MS at most. */
const SMOOTH_FRAMES = 6;
const SMOOTH_MS = 45;
const MAX_WAIT_MS = 2500;

export class LavaTransition {
    public readonly view = new PIXI.Container();
    private readonly lava: PIXI.Sprite;
    private readonly hole = new PIXI.Graphics();
    private readonly rim = new PIXI.Graphics();
    private readonly badge = new PIXI.Container();
    private readonly fill = new PIXI.Graphics();
    private readonly shown = { share: 0.04 };
    private size = { width: 0, height: 0 };
    private radius = 0;
    private revealing = false;
    private tweens: gsap.core.Animation[] = [];

    public constructor(private readonly app: PIXI.Application, parts: WardrobeParts) {
        this.view.eventMode = 'static';
        this.lava = new PIXI.Sprite(LavaTransition.gradient());
        this.lava.eventMode = 'static';
        const title = parts.text('FLOOR IS\nLAVA!', TITLE.size, TITLE.color);
        title.style.align = 'center';
        title.style.lineHeight = TITLE.size * 0.95;
        title.style.dropShadow = true;
        title.style.dropShadowColor = 0x8a1606;
        title.style.dropShadowDistance = 5;
        title.style.dropShadowAngle = Math.PI / 2;
        const bar = new PIXI.Graphics()
            .beginFill(BAR.back, 0.8).drawRoundedRect(-BAR.width / 2, -BAR.height / 2, BAR.width, BAR.height, BAR.height / 2).endFill()
            .lineStyle(3, BAR.rim).drawRoundedRect(-BAR.width / 2, -BAR.height / 2, BAR.width, BAR.height, BAR.height / 2);
        bar.y = BAR.gap;
        this.fill.y = BAR.gap;
        this.badge.addChild(title, bar, this.fill);
        this.view.addChild(this.lava, this.badge, this.rim);
        this.app.stage.addChild(this.view);
        // (Anything put on the stage after it (buttons, the chest...) goes under it at once, not at the next update: the HUD
        // draws on its own ticker, so it would show over the cover for a frame or two.)
        this.app.stage.on('childAdded', this.keepOnTop);
        this.tweens.push(gsap.to(title, { y: -TITLE.bob, duration: 0.8, ease: 'sine.inOut', yoyo: true, repeat: -1 }));
        this.layout();
        this.drawFill();
    }

    /** The baked gradient: a square, stretched over the screen (its centre below the bottom edge). */
    private static gradient(): PIXI.Texture {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const context = canvas.getContext('2d')!;
        const glow = context.createRadialGradient(size / 2, size * 1.2, 0, size / 2, size * 1.2, size * 1.25);
        GRADIENT.forEach(([at, color]) => glow.addColorStop(at, color));
        context.fillStyle = glow;
        context.fillRect(0, 0, size, size);
        return PIXI.Texture.from(canvas);
    }

    /** How far the game's loaded (0-1): the bar eases there. */
    public progress(share: number): void {
        gsap.to(this.shown, { share: Math.max(this.shown.share, Math.min(1, share)), duration: 0.35, ease: 'power1.out',
            onUpdate: () => this.drawFill() });
    }

    private drawFill(): void {
        const inner = BAR.width - BAR.pad * 2;
        const height = BAR.height - BAR.pad * 2;
        this.fill.clear().beginFill(BAR.fill).drawRoundedRect(-inner / 2, -height / 2, inner * this.shown.share, height, height / 2).endFill();
    }

    /** Fits the screen; kept the top layer (popups added after it would go over). Called each frame while it's up. */
    private readonly keepOnTop = (child: PIXI.DisplayObject): void => {
        if (child === this.view || this.view.destroyed) return;
        this.app.stage.addChild(this.view);
    };

    public update(): void {
        if (this.view.destroyed) return;
        const stage = this.app.stage;
        if (stage.children[stage.children.length - 1] !== this.view) stage.addChild(this.view);
        const { width, height } = this.app.screen;
        if (width !== this.size.width || height !== this.size.height) this.layout();
    }

    private layout(): void {
        const { width, height } = this.app.screen;
        this.size = { width, height };
        this.lava.width = width;
        this.lava.height = height;
        this.badge.position.set(width / 2, height * 0.45);
        this.badge.scale.set(Math.min(1, (width * 0.85) / 460, height / 700));
        if (this.revealing) this.drawWipe();
    }

    /** The hole in the cover (a mask: the rect less the circle) and its rim. */
    private drawWipe(): void {
        const { width, height } = this.size;
        const x = width / 2;
        const y = height / 2;
        const host = Math.hypot(width, height) * 2;
        this.hole.clear().beginFill(0xffffff).drawRect(x - host, y - host, host * 2, host * 2);
        // (A zero-size hole breaks PIXI's triangulation: solid till it has a size.)
        if (this.radius > 1) this.hole.beginHole().drawCircle(x, y, this.radius).endHole();
        this.hole.endFill();
        this.rim.clear();
        if (this.radius > 1) {
            this.rim.lineStyle(RIM.glowWidth, RIM.glow, 0.6).drawCircle(x, y, this.radius + RIM.width / 2 + RIM.glowWidth / 2)
                .lineStyle(RIM.width, RIM.color).drawCircle(x, y, this.radius + RIM.width / 2);
        }
    }

    /** Opens on the game (once it's drawing smoothly), then goes. */
    public async reveal(): Promise<void> {
        if (this.revealing || this.view.destroyed) return;
        this.revealing = true;
        this.progress(1);
        await LavaTransition.whenSmooth();
        if (this.view.destroyed) return;
        this.view.eventMode = 'none';
        this.lava.eventMode = 'none';
        if (!LAVA_FX.loadWipe) { this.destroy(); return; }
        gsap.to(this.badge.scale, { x: 0, y: 0, duration: 0.2, ease: 'back.in(2)' });
        // (Drawn solid before it's the mask: an empty mask hides the whole cover, the game flashing through.)
        this.radius = 0;
        this.drawWipe();
        this.view.addChild(this.hole);
        this.view.mask = this.hole;
        const { width, height } = this.size;
        const wipe = { radius: 0 };
        await new Promise<void>((resolve) => {
            this.tweens.push(gsap.to(wipe, {
                radius: Math.hypot(width, height) / 2 + RIM.width + RIM.glowWidth, duration: WIPE.seconds, delay: WIPE.delay, ease: WIPE.ease,
                onUpdate: () => { this.radius = wipe.radius; this.drawWipe(); },
                onComplete: () => resolve(),
            }));
        });
        this.destroy();
    }

    /** Resolves once frames come smoothly (see SMOOTH_FRAMES), or after MAX_WAIT_MS. */
    private static whenSmooth(): Promise<void> {
        return new Promise((resolve) => {
            const start = performance.now();
            let last = start;
            let smooth = 0;
            const step = (now: number) => {
                smooth = now - last < SMOOTH_MS ? smooth + 1 : 0;
                last = now;
                if (smooth >= SMOOTH_FRAMES || now - start > MAX_WAIT_MS) resolve();
                else requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        });
    }

    public destroy(): void {
        if (this.view.destroyed) return;
        this.app.stage.off('childAdded', this.keepOnTop);
        this.tweens.forEach((tween) => tween.kill());
        gsap.killTweensOf(this.shown);
        gsap.killTweensOf(this.badge.scale);
        this.view.mask = null;
        this.lava.texture.destroy(true);
        this.view.destroy({ children: true });
    }
}
