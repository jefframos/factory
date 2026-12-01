// Settings.ts (from Wall's)
//
// The settings popup (the gear, top left, opens it): the music and the sound effects, each an ON / OFF switch (its icon
// crossed out when off), kept. A red corner closes it, as does a tap on the dimmed garage round it. In the garage's navy.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { CleanAudio } from '../audio/CleanAudio';
import { CleanAnalytics } from '../analytics/CleanAnalytics';
import { frame, sprite, text, write } from './parts';

/** `foot`: room between the inside and the frame's bottom edge. */
const PANEL = { width: 600, header: 96, foot: 16 };
/**
 * The close button's red corner: its size, the panel frame's (CardFrame03_n_Bg at full size: a 4 px outline, its outer corner
 * ~29 px round), its own inner corner's roundness, and the darker band along its bottom.
 */
const CORNER = { width: 96, height: 88, outline: 4, radius: 29, inner: 30, shade: 7, red: 0xe8343c, dark: 0xa8182a };
const ROW = { height: 92, side: 50 };
const SWITCH = { width: 160, height: 66, handle: 92 };
const COLORS = { panel: 0x2f5486, inside: 0x12263e, track: 0x2b2d4d, on: 0xf5d84a };

/**
 * The close button: a red corner filling the panel's top right (its outline over the frame's, its top and right on the frame's
 * edges, its own round corner low on the left), the X in it. `right`, `top`: the panel's top-right corner.
 */
export function closeCorner(right: number, top: number): PIXI.Container {
    const made = new PIXI.Container();
    const x0 = right - CORNER.width;
    const x1 = right;
    const y0 = top;
    const shape = (g: PIXI.Graphics, bottom: number): PIXI.Graphics => g
        .moveTo(x0, y0)
        .lineTo(x1 - CORNER.radius, y0)
        .arcTo(x1, y0, x1, y0 + CORNER.radius, CORNER.radius)
        .lineTo(x1, bottom)
        .lineTo(x0 + CORNER.inner, bottom)
        .arcTo(x0, bottom, x0, bottom - CORNER.inner, CORNER.inner)
        .closePath();
    const y1 = top + CORNER.height;
    const shade = shape(new PIXI.Graphics().beginFill(CORNER.dark), y1).endFill();
    const face = shape(new PIXI.Graphics().beginFill(CORNER.red), y1 - CORNER.shade).endFill();
    const shine = new PIXI.Graphics().beginFill(0xffffff, 0.3).drawEllipse(x0 + 30, y0 + 16, 12, 6).endFill();
    const outline = shape(new PIXI.Graphics().lineStyle({ width: CORNER.outline, color: 0x000000, alignment: 0 }), y1);
    const x = sprite('Icon_Close02', 46);
    x.position.set((x0 + x1) / 2 + 2, (y0 + y1 - CORNER.shade) / 2 + 1);
    made.addChild(shade, face, shine, outline, x);
    made.eventMode = 'static';
    made.cursor = 'pointer';
    made.hitArea = new PIXI.Rectangle(x0, y0, CORNER.width, CORNER.height);
    return made;
}

// ---------------------------------------------------------------- an ON / OFF switch

class Switch extends PIXI.Container {
    private readonly fill = frame('Switch_Single_Fill', [16, 16, 16, 16], SWITCH.width / 2 + 10, SWITCH.height - 16);
    private readonly handle = new PIXI.Container();
    private readonly words = text('', 26, 0x1b2456, 0xffffff, 3);

    public constructor(private isOn: boolean, private readonly flip: (on: boolean) => void) {
        super();
        const track = frame('Switch_Single_Bg', [24, 24, 24, 24], SWITCH.width, SWITCH.height);
        track.tint = COLORS.track;
        this.fill.tint = COLORS.on;
        this.fill.x = -SWITCH.width / 2 + 8;
        const knob = frame('Switch_Single_Handle', [24, 23, 24, 26], SWITCH.handle, SWITCH.height - 6);
        this.handle.addChild(knob, this.words);
        this.addChild(track, this.fill, this.handle);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.on('pointertap', () => {
            this.isOn = !this.isOn;
            this.flip(this.isOn);
            this.show(true);
        });
        this.show(false);
    }

    /** ON: the yellow fill, the handle right; OFF: the handle left. */
    private show(moving: boolean): void {
        this.fill.visible = this.isOn;
        write(this.words, this.isOn ? 'ON' : 'OFF');
        const x = (this.isOn ? 1 : -1) * (SWITCH.width / 2 - SWITCH.handle / 2 - 3);
        gsap.killTweensOf(this.handle);
        if (moving) gsap.to(this.handle, { x, duration: 0.18, ease: 'power2.out' });
        else this.handle.x = x;
    }
}

// ---------------------------------------------------------------- the popup

export class SettingsPanel extends PIXI.Container {
    public isOpen = false;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private body = new PIXI.Container();
    private height_ = 400;

    public constructor() {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.dim.on('pointertap', () => this.setOpen(false));
        this.addChild(this.dim, this.panel);
    }

    public setOpen(open: boolean): void {
        if (open === this.isOpen) return;
        this.isOpen = open;
        this.visible = open;
        CleanAudio.play('tap', 1, open ? 0.9 : 1);
        if (!open) return;
        this.build();
        this.reposition();
        gsap.killTweensOf(this.panel.scale);
        const { x } = this.panel.scale;
        gsap.fromTo(this.panel.scale, { x: x * 0.6, y: x * 0.6 }, { x, y: x, duration: 0.35, ease: 'back.out(1.8)' });
    }

    private build(): void {
        this.panel.removeChildren().forEach((child) => child.destroy({ children: true }));
        const rows = 2;
        this.height_ = PANEL.header + 30 + rows * ROW.height + 30 + PANEL.foot;
        const top = -this.height_ / 2;
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], PANEL.width, this.height_);
        back.tint = COLORS.panel;
        back.eventMode = 'static';
        back.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        const inside = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], PANEL.width - 26, this.height_ - PANEL.header - 14 - PANEL.foot);
        inside.tint = COLORS.inside;
        inside.y += PANEL.header / 2 - 2 - PANEL.foot / 2;
        // The header: the gear and SETTINGS.
        const gear = sprite('Icon_Setting', 58);
        const title = text('SETTINGS', 44, 0xffffff, 0x0a2a6a, 8);
        title.anchor.set(0, 0.5);
        const head = new PIXI.Container();
        head.addChild(gear, title);
        title.x = 40;
        head.position.set(-(title.width + 40) / 2 + 10, top + PANEL.header / 2 + 4);
        const close = closeCorner(PANEL.width / 2, top);
        close.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        close.on('pointertap', () => this.setOpen(false));
        this.body = new PIXI.Container();
        this.panel.addChild(back, inside, head, this.body, close);
        let y = top + PANEL.header + 30 + ROW.height / 2;
        // The music and the sound effects, each its own switch (its icon crossed out when off).
        const music = this.row(y, CleanAudio.musicOn ? 'PictoIcon_Music_1' : 'PictoIcon_Music_1_Off', 'MUSIC', new Switch(CleanAudio.musicOn, (on) => {
            CleanAudio.setMusic(on);
            CleanAnalytics.setting('music', on);
            music.texture = PIXI.Texture.from(on ? 'PictoIcon_Music_1' : 'PictoIcon_Music_1_Off');
        }));
        y += ROW.height;
        const sounds = this.row(y, CleanAudio.sfxOn ? 'PictoIcon_Sound' : 'PictoIcon_Sound_Off', 'SOUNDS', new Switch(CleanAudio.sfxOn, (on) => {
            CleanAudio.setSfx(on);
            CleanAnalytics.setting('sfx', on);
            sounds.texture = PIXI.Texture.from(on ? 'PictoIcon_Sound' : 'PictoIcon_Sound_Off');
            if (on) CleanAudio.play('pop');
        }));
    }

    /** A row: its icon and words on the left, its control on the right. Its icon, to change. */
    private row(y: number, icon: string, words: string, control: PIXI.Container): PIXI.Sprite {
        const picture = sprite(icon, 46);
        picture.position.set(-PANEL.width / 2 + ROW.side + 10, y);
        const label = text(words, 32, 0xffffff, 0x0a2a6a, 7);
        label.anchor.set(0, 0.5);
        label.position.set(-PANEL.width / 2 + ROW.side + 48, y);
        control.position.set(PANEL.width / 2 - ROW.side - 80, y);
        this.body.addChild(picture, label, control);
        return picture;
    }

    public reposition(): void {
        const full = Game.overlayScreenData;
        const screen = Game.safeScreenData ?? full;
        if (!screen || !full || !this.isOpen) return;
        const { width, height, center } = screen;
        this.dim.clear().beginFill(0x070b1c, 0.78).drawRect(full.topLeft.x - 400, full.topLeft.y - 400, full.width + 800, full.height + 800).endFill();
        this.panel.position.set(center.x, center.y);
        this.panel.scale.set(Math.min(1, (height - 60) / (this.height_ + 30), (width - 30) / PANEL.width));
    }
}
