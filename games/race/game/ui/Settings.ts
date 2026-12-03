// Settings.ts (from Wall's)
//
// The settings popup (the gear, top left, opens it): the music and the sound effects, each an ON / OFF switch (its icon
// crossed out when off), kept. A round glass button closes it, as does a tap on the dimmed garage round it. The synthwave
// HUD's look (synthKit: the glass panel, its switches a glass pill and a lit knob).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { CleanAudio } from '../audio/CleanAudio';
import { RaceAnalytics } from '../analytics/RaceAnalytics';
import { sprite, text, write } from './parts';
import { glass, tabBack, wideButton } from './synthKit';
import { baked, glyph } from './hudArt';

/** `foot`: room between the inside and the frame's bottom edge. */
const PANEL = { width: 600, header: 96, foot: 16 };
/**
 * The close button's red corner: its size, the panel frame's (CardFrame03_n_Bg at full size: a 4 px outline, its outer corner
 * ~29 px round), its own inner corner's roundness, and the darker band along its bottom.
 */
const CORNER = { width: 96, height: 88, outline: 4, radius: 29, inner: 30, shade: 7, red: 0xe8343c, dark: 0xa8182a };
const ROW = { height: 92, side: 50 };
const SWITCH = { width: 170, height: 62 };
const COLORS = { inside: 0x0b0420 };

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
    /** Its track (a glass pill), its knob (a glass disc: lit on), ON / OFF. */
    private readonly track = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_money'), 44, 0, 44, 0);
    private readonly knob = PIXI.Sprite.from('rhud_nitro');
    private readonly glow = PIXI.Sprite.from('rhud_nitro');
    private readonly words = text('', 24, 0xffffff, 0x0b0420, 5);

    public constructor(private isOn: boolean, private readonly flip: (on: boolean) => void) {
        super();
        this.track.height = SWITCH.height * 2;
        this.track.width = SWITCH.width * 2;
        this.track.scale.set(0.5);
        this.track.position.set(-SWITCH.width / 2, -SWITCH.height / 2);
        for (const disc of [this.knob, this.glow]) {
            disc.anchor.set(0.5);
            disc.scale.set((SWITCH.height * 1.05) / Math.max(1, disc.texture.width));
        }
        this.glow.tint = 0x00e5ff;
        this.glow.alpha = 0.55;
        this.glow.blendMode = PIXI.BLEND_MODES.ADD;
        this.words.skew.x = -0.2;
        this.addChild(this.track, this.words, this.glow, this.knob);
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

    /** ON: the knob right, lit, ON (cyan) on the left; OFF: the knob left, OFF (grey) on the right. */
    private show(moving: boolean): void {
        write(this.words, this.isOn ? 'ON' : 'OFF');
        this.words.tint = this.isOn ? 0x8df3ff : 0x8a86b0;
        const x = (this.isOn ? 1 : -1) * (SWITCH.width / 2 - SWITCH.height / 2 - 2);
        this.words.x = -x * 0.62;
        this.glow.visible = this.isOn;
        this.knob.tint = this.isOn ? 0xffffff : 0x9a96c0;
        gsap.killTweensOf([this.knob, this.glow]);
        if (moving) gsap.to([this.knob, this.glow], { x, duration: 0.18, ease: 'power2.out' });
        else this.knob.x = this.glow.x = x;
    }
}

// ---------------------------------------------------------------- the popup

/** The race paused (the settings opened as its pause menu): what its buttons do. */
export interface PauseActions {
    resume: () => void;
    /** None: no garage button (resume alone). */
    garage?: () => void;
}

/** The pause menu's buttons (side by side under the switches): their size. */
const PAUSE = { width: 240, height: 76, gap: 20, room: 110 };

/** A pause sign (two bars, white), `size` tall. */
export function pauseSign(size: number): PIXI.Sprite {
    const g = new PIXI.Graphics().beginFill(0xffffff);
    g.drawRoundedRect(-size * 0.32, -size / 2, size * 0.24, size, size * 0.07);
    g.drawRoundedRect(size * 0.08, -size / 2, size * 0.24, size, size * 0.07);
    return baked(g.endFill());
}

/** A play sign (a triangle, white), `size` tall. */
function playSign(size: number): PIXI.Sprite {
    return baked(new PIXI.Graphics().beginFill(0xffffff).drawPolygon([-size * 0.36, -size / 2, size * 0.5, 0, -size * 0.36, size / 2]).endFill());
}

export class SettingsPanel extends PIXI.Container {
    public isOpen = false;
    /** Opened as the race's pause menu (its buttons; closing it resumes): or null, the settings alone. */
    private pause: PauseActions | null = null;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private body = new PIXI.Container();
    private height_ = 400;

    public constructor() {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.dim.on('pointertap', () => this.close());
        this.addChild(this.dim, this.panel);
    }

    /** Closed (the dim, the close button): as the pause menu, the race resumes. */
    public close(): void {
        if (!this.isOpen) return;
        const pause = this.pause;
        this.setOpen(false);
        pause?.resume();
    }

    /** Open or shut; `pause`: opened as the race's pause menu (PAUSED, resume and garage under the switches). */
    public setOpen(open: boolean, pause: PauseActions | null = null): void {
        if (open === this.isOpen) return;
        this.isOpen = open;
        this.pause = open ? pause : null;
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
        this.height_ = PANEL.header + 30 + rows * ROW.height + 30 + PANEL.foot + (this.pause ? PAUSE.room : 0);
        const top = -this.height_ / 2;
        const back = glass(PANEL.width, this.height_);
        back.eventMode = 'static';
        back.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        // (Under the title, a darker well for the rows.)
        const inside = new PIXI.Sprite(PIXI.Texture.WHITE);
        inside.tint = COLORS.inside;
        inside.alpha = 0.55;
        inside.width = PANEL.width - 44;
        inside.height = this.height_ - PANEL.header - PANEL.foot - 22;
        inside.position.set(-inside.width / 2, top + PANEL.header);
        // The header: the gear and SETTINGS.
        const gear = this.pause ? pauseSign(46) : sprite('Icon_Setting', 58);
        const title = text(this.pause ? 'PAUSED' : 'SETTINGS', 44, 0xffffff, 0x6a0a5c, 8);
        title.skew.x = -0.2;
        title.anchor.set(0, 0.5);
        const head = new PIXI.Container();
        head.addChild(gear, title);
        title.x = 40;
        head.position.set(-(title.width + 40) / 2 + 10, top + PANEL.header / 2 + 4);
        // (Closed by a round glass button at its top right.)
        const close = new PIXI.Container();
        close.addChild(tabBack(false, 62), sprite('Icon_Close02', 34));
        close.position.set(PANEL.width / 2 - 52, top + PANEL.header / 2);
        close.eventMode = 'static';
        close.cursor = 'pointer';
        close.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        close.on('pointertap', () => this.close());
        this.body = new PIXI.Container();
        this.panel.addChild(back, inside, head, this.body, close);
        let y = top + PANEL.header + 30 + ROW.height / 2;
        // The music and the sound effects, each its own switch (its icon crossed out when off).
        const music = this.row(y, CleanAudio.musicOn ? 'PictoIcon_Music_1' : 'PictoIcon_Music_1_Off', 'MUSIC', new Switch(CleanAudio.musicOn, (on) => {
            CleanAudio.setMusic(on);
            RaceAnalytics.setting('music', on);
            music.texture = PIXI.Texture.from(on ? 'PictoIcon_Music_1' : 'PictoIcon_Music_1_Off');
        }));
        y += ROW.height;
        const sounds = this.row(y, CleanAudio.sfxOn ? 'PictoIcon_Sound' : 'PictoIcon_Sound_Off', 'SOUNDS', new Switch(CleanAudio.sfxOn, (on) => {
            CleanAudio.setSfx(on);
            RaceAnalytics.setting('sfx', on);
            sounds.texture = PIXI.Texture.from(on ? 'PictoIcon_Sound' : 'PictoIcon_Sound_Off');
            if (on) CleanAudio.play('pop');
        }));
        // The pause menu's buttons: resume (green, play), the garage.
        const pause = this.pause;
        if (pause) {
            const y = this.height_ / 2 - PANEL.foot - 30 - PAUSE.height / 2;
            const button = (go: boolean, picture: PIXI.Container, words: string, x: number, act: () => void) => {
                const root = new PIXI.Container();
                picture.x = -PAUSE.width * 0.27;
                const label = text(words, 30, 0xffffff, go ? 0x065a40 : 0x0b0420, 7);
                label.skew.x = -0.2;
                label.anchor.set(0, 0.5);
                label.x = -PAUSE.width * 0.27 + 34;
                root.addChild(wideButton(go ? 'go' : 'off', PAUSE.width, PAUSE.height), picture, label);
                root.position.set(x, y);
                root.eventMode = 'static';
                root.cursor = 'pointer';
                root.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
                root.on('pointertap', act);
                this.body.addChild(root);
            };
            const apart = PAUSE.width / 2 + PAUSE.gap / 2;
            const garage = pause.garage;
            if (garage) button(false, glyph('PictoIcon_Home', 46), 'GARAGE', -apart, () => {
                this.setOpen(false);
                garage();
            });
            button(true, playSign(34), 'RESUME', garage ? apart : 0, () => this.close());
        }
    }

    /** A row: its icon and words on the left, its control on the right. Its icon, to change. */
    private row(y: number, icon: string, words: string, control: PIXI.Container): PIXI.Sprite {
        const picture = sprite(icon, 46);
        picture.position.set(-PANEL.width / 2 + ROW.side + 10, y);
        const label = text(words, 32, 0xffffff, 0x0b0420, 7);
        label.skew.x = -0.2;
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
        this.dim.clear().beginFill(0x0b0420, 0.78).drawRect(full.topLeft.x - 400, full.topLeft.y - 400, full.width + 800, full.height + 800).endFill();
        this.panel.position.set(center.x, center.y);
        this.panel.scale.set(Math.min(1, (height - 60) / (this.height_ + 30), (width - 30) / PANEL.width));
    }
}
