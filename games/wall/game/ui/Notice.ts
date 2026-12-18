// Notice.ts
//
// A small window in the middle of the screen with a title, a picture, a few lines and one or two buttons: BOSS DEFEATED! (its
// NICE! button asks for the break's ad) and the ad bubble's offer (CLOSE, and CLAIM with the video's icon). It never stops the
// game: there's no shade and nothing's blocked, so the crew go on hitting behind it, and a tap outside it is a punch as ever.
// A button can wait a moment before it can be pressed (`wait`), so a tap meant for the wall as it opens doesn't press it.

import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import { Game } from 'core/Game';
import { WallAudio } from '../audio/WallAudio';
import { ButtonColor, button, fit, frame, sprite, text } from './parts';

/** Its width and colours; how far its content starts under its top (the ribbon's there), and its room under the buttons. */
const PANEL = { width: 560, color: 0x2f6fd8, inner: 0x4a8cf0, top: 64, bottom: 34 };
const BUTTON = { width: 220, height: 86, gap: 24, above: 22, words: 36 };
const VIDEO_ICON = 46;
/** The picture's size and the room under it. */
const ART = { size: 130, rays: 300, below: 10 };
/** A line takes its size and this much more. */
const LINE_GAP = 14;
/** A disabled button's look. */
const WAITING = { alpha: 0.55 };

export interface NoticeButton {
    label: string;
    color: ButtonColor;
    /** It shows the video's icon (the reward's for an ad). */
    video?: boolean;
    /** Seconds before it can be pressed. */
    wait?: number;
    action: () => void;
}

export interface NoticeLine {
    words: string;
    size: number;
    color: number;
}

export interface NoticeSpec {
    title: string;
    /** The pack's sprite for the picture. */
    icon?: string;
    lines: NoticeLine[];
    buttons: NoticeButton[];
}

export class Notice extends PIXI.Container {
    public isOpen = false;
    private readonly panel = new PIXI.Container();
    private readonly rays = sprite('Image_Effect_Rotate', ART.rays);
    private body = new PIXI.Container();
    private height_ = 400;
    private clock = 0;

    public constructor() {
        super();
        this.visible = false;
        this.rays.alpha = 0.45;
        this.addChild(this.panel);
    }

    public show(spec: NoticeSpec): void {
        this.clear();
        // Top to bottom from 0, then all moved up by half: the picture, the lines, the buttons.
        const parts: PIXI.Container[] = [];
        let y = PANEL.top;
        if (spec.icon) {
            const art = sprite(spec.icon, ART.size);
            art.y = this.rays.y = y + ART.size / 2;
            parts.push(art);
            y += ART.size + ART.below;
        }
        for (const line of spec.lines) {
            const words = text(line.words, line.size, line.color, 0x10224a, Math.max(5, line.size / 5));
            words.y = y + (line.size + LINE_GAP) / 2;
            fit(words, PANEL.width - 60);
            parts.push(words);
            y += line.size + LINE_GAP;
        }
        y += BUTTON.above + BUTTON.height / 2;
        const count = spec.buttons.length;
        spec.buttons.forEach((made, i) => {
            const x = (i - (count - 1) / 2) * (BUTTON.width + BUTTON.gap);
            parts.push(this.button(made, x, y));
        });
        const height = (this.height_ = y + BUTTON.height / 2 + PANEL.bottom);
        const top = -height / 2;
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], PANEL.width, height);
        back.tint = PANEL.color;
        const inner = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], PANEL.width - 30, height - 30);
        inner.tint = PANEL.inner;
        // (Taps on it are its own, not punches.)
        back.eventMode = 'static';
        back.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        const inside = new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(-PANEL.width / 2 + 15, top + 15, PANEL.width - 30, height - 30, 22).endFill();
        this.rays.mask = inside;
        this.rays.visible = !!spec.icon;
        this.rays.y += top;
        const ribbon = sprite('Title_Ribbon04_Red', 470);
        ribbon.y = top + 4;
        const title = text(spec.title, 44, 0xffffff, 0x5c0f16, 9);
        title.y = top - 8;
        fit(title, 360);
        parts.forEach((part) => (part.y += top));
        this.body.addChild(back, inner, inside, this.rays, ...parts, ribbon, title);
        this.isOpen = true;
        this.visible = true;
        this.clock = 0;
        this.reposition();
        gsap.killTweensOf(this.panel.scale);
        const { x } = this.panel.scale;
        gsap.fromTo(this.panel.scale, { x: x * 0.6, y: x * 0.6 }, { x, y: x, duration: 0.3, ease: 'back.out(1.8)' });
        WallAudio.play('claim', 0.5, 0.8);
    }

    public hide(): void {
        if (!this.isOpen) return;
        this.isOpen = false;
        this.visible = false;
        this.clear();
    }

    /** What was in it gone (the rays kept: taken out of it first, without the mask that goes with it). */
    private clear(): void {
        this.panel.addChild(this.rays);
        this.rays.mask = null;
        this.rays.visible = false;
        this.body.destroy({ children: true });
        this.body = new PIXI.Container();
        this.panel.addChild(this.body);
    }

    public update(delta: number): void {
        if (!this.isOpen) return;
        this.clock += delta;
        this.rays.rotation = this.clock * 0.5;
    }

    public reposition(): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (!screen) return;
        this.panel.position.set(screen.center.x, screen.center.y + 10);
        // (Its ribbon over its top.)
        this.panel.scale.set(Math.min(1, (screen.height - 40) / (this.height_ + 80), (screen.width - 30) / PANEL.width));
    }

    private button({ label, color, video, wait = 0, action }: NoticeButton, x: number, y: number): PIXI.Container {
        const made = new PIXI.Container();
        made.position.set(x, y);
        const face = button(color, BUTTON.width, BUTTON.height);
        const words = text(label, BUTTON.words, 0xffffff, 0x17120e, 7);
        words.y = -3;
        made.addChild(face, words);
        if (video) {
            const icon = sprite('ItemIcon_Video', VIDEO_ICON);
            icon.position.set(-BUTTON.width / 2 + VIDEO_ICON / 2 + 12, -3);
            made.addChild(icon);
            words.x = VIDEO_ICON / 2 + 4;
            fit(words, BUTTON.width - VIDEO_ICON - 36);
        } else fit(words, BUTTON.width - 30);
        made.cursor = 'pointer';
        made.eventMode = 'static';
        made.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        let ready = wait <= 0;
        if (!ready) {
            // (Grey and dim till it can be pressed.)
            made.alpha = WAITING.alpha;
            face.tint = 0x9a9a9a;
            gsap.delayedCall(wait, () => {
                if (made.destroyed) return;
                ready = true;
                made.alpha = 1;
                face.tint = 0xffffff;
                gsap.fromTo(made.scale, { x: 1.12, y: 1.12 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(2)' });
            });
        }
        made.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            if (!ready || !this.isOpen) return;
            ready = false;
            action();
        });
        return made;
    }
}
