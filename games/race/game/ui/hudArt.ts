// hudArt.ts
//
// The garage HUD's art (car-cleanup-ui: angular navy panels with cool-blue bevels, yellow for what's picked, cyan for
// cleaning, green for go), as the atlas has it (`hud_<shape>`, `hud_icon_<icon>`): each shape a nine-slice at its own
// measured insets (never stretched whole), each icon a sprite; a progress bar whose fill is shown through a mask (its
// rounded ends never squashed); each tool's picture.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import type { Tool } from '../data/CarJobs';

/** The buttons lean this much (a skew, radians: their tops to the right), drawn sharp at any size. */
export const SKEW = -0.2;

/**
 * The shapes (tools/bake-hud.py bakes them: chamfered, a drop shadow, an outline, a bevel lit from above, a gradient face,
 * gloss on the bright ones, a yellow glow round the picked slot): each its atlas frame, its insets (left, top, right,
 * bottom; 0 top and bottom: scaled to the height asked, only its sides stretch), the resolution it's baked at (2: twice the
 * size it's shown), its margin for the shadow and glow (`pad`, baked pixels: outside the size asked for), its lean.
 */
const SLICES: Record<string, { frame: string; insets: readonly [number, number, number, number]; res?: number; pad?: number; skew?: number }> = {
    btn_idle: { frame: 'hud_slot_idle', insets: [63, 63, 63, 63], res: 2, pad: 22, skew: SKEW },
    btn_selected: { frame: 'hud_slot_selected', insets: [64, 64, 64, 64], res: 2, pad: 22, skew: SKEW },
    btn_locked: { frame: 'hud_slot_locked', insets: [63, 63, 63, 63], res: 2, pad: 22, skew: SKEW },
    btn_blue: { frame: 'hud_button_blue', insets: [63, 63, 63, 63], res: 2, pad: 22, skew: SKEW },
    btn_green: { frame: 'hud_button_green', insets: [63, 63, 63, 63], res: 2, pad: 22, skew: SKEW },
    btn_yellow: { frame: 'hud_button_yellow', insets: [63, 63, 63, 63], res: 2, pad: 22, skew: SKEW },
    panel: { frame: 'hud_panel', insets: [61, 61, 61, 61], res: 2, pad: 18 },
    dock: { frame: 'hud_dock', insets: [64, 64, 64, 64], res: 2, pad: 18, skew: SKEW },
    hint: { frame: 'hud_hint', insets: [60, 34, 60, 34], res: 2, pad: 20 },
    title: { frame: 'hud_title', insets: [42, 42, 42, 42], res: 2, pad: 14 },
};
export type Shape = 'btn_idle' | 'btn_selected' | 'btn_locked' | 'btn_blue' | 'btn_green' | 'btn_yellow' | 'panel' | 'dock' | 'hint' | 'title';

export const HUD_COLORS = { navy: 0x12263e, panel: 0x233f63, bevel: 0x93b8dd, yellow: 0xffd04b, cyan: 0x40b9ff, green: 0x08b84b };

/**
 * A shape `width` by `height`, its middle on 0, 0. `scale`: its insets drawn this much (smaller: thinner edges, for a
 * small piece; it's kept bigger than its insets). A shape with no top or bottom insets is scaled to the height.
 */
export function slice(shape: Shape, width: number, height: number, scale = 1): PIXI.NineSlicePlane {
    const { frame, insets, skew, res = 1, pad = 0 } = SLICES[shape];
    const [l, t, r, b] = insets;
    const texture = PIXI.Texture.from(frame);
    const plane = new PIXI.NineSlicePlane(texture, l, t, r, b);
    // (Its face `width` by `height`; its margin round it, for its shadow and glow, on top.)
    const fits =
        t === 0 && b === 0
            ? height / Math.max(1, texture.height)
            : Math.min(scale / res, width / Math.max(1, l + r + 2 - pad * 2), height / Math.max(1, t + b + 2 - pad * 2));
    plane.scale.set(fits);
    plane.width = Math.max(l + r + 1, width / fits + pad * 2);
    plane.height = Math.max(t + b + 1, height / fits + pad * 2);
    plane.position.set(-(plane.width * fits) / 2, -(plane.height * fits) / 2);
    // (Leaning: skewed round its middle.)
    if (skew) {
        plane.pivot.set(plane.width / 2, plane.height / 2);
        plane.position.set(0, 0);
        plane.skew.x = skew;
    }
    return plane;
}

/** Another shape for a slice already made (a slot picked or not): its size kept (shapes of the same kind). */
export function reshape(plane: PIXI.NineSlicePlane, shape: Shape): void {
    plane.texture = PIXI.Texture.from(SLICES[shape].frame);
}

/**
 * A drawing (Pixi graphics are drawn without smoothing: jagged edges) baked into a texture once, smoothed and at three
 * times the size (sharp when it's scaled up): a sprite whose anchor is the drawing's own 0, 0 (placed, turned and tinted
 * as the drawing would be). The drawing's dropped.
 */
export function baked(g: PIXI.Container, resolution = 3): PIXI.Sprite {
    const box = g.getLocalBounds().clone().pad(2);
    const texture = Game.renderer.generateTexture(g, { region: box, resolution, multisample: PIXI.MSAA_QUALITY.HIGH });
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(-box.x / box.width, -box.y / box.height);
    g.destroy({ children: true });
    return sprite;
}

/** An icon (car-cleanup-ui/icons), `size` across, its middle on 0, 0. */
export function icon(name: string, size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(`hud_icon_${name}`);
    made.anchor.set(0.5);
    made.scale.set(size / 128);
    return made;
}

/** A white glyph from the library (Layer Lab's picto icons), `size` across, with a soft shadow under it. */
export function glyph(frame: string, size: number): PIXI.Container {
    const holder = new PIXI.Container();
    const shadow = PIXI.Sprite.from(frame);
    shadow.anchor.set(0.5);
    shadow.scale.set(size / 128);
    shadow.tint = 0x000000;
    shadow.alpha = 0.35;
    shadow.position.set(0, size * 0.05);
    const made = PIXI.Sprite.from(frame);
    made.anchor.set(0.5);
    made.scale.set(size / 128);
    holder.addChild(shadow, made);
    return holder;
}

/** Cash: a stack of notes (Layer Lab's), `size` across. */
export function cash(size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from('ItemIcon_Money_Bill');
    made.anchor.set(0.5);
    made.scale.set(size / 128);
    return made;
}

/** The bar's pieces (Layer Lab's Slider_Basic03): its track (25 by 48: its slot inside, 4 in at the sides, rows 5 to 44). */
const TRACK = { frame: 'Slider_Basic03_Bg_Single', width: 25, height: 48, side: 10, inX: 4, inTop: 5, inBottom: 4 };

/**
 * A progress bar: a dark track (only its ends kept, scaled to its height), and its fill (blue, or yellow once done: its
 * own dark end edge where it's got to) shown through a rounded mask as far as it's got; the fill's hidden at nothing.
 * Its middle on 0, 0.
 */
export class SliceBar extends PIXI.Container {
    private readonly fill: PIXI.Sprite;
    /** The fill's dark end edge (where it's got to; none when it's full). */
    private readonly end = new PIXI.Graphics();
    private readonly fillParts = new PIXI.Container();
    private readonly mask_ = new PIXI.Graphics();
    private readonly inner: { x: number; y: number; width: number; height: number };
    private shown = -1;
    private done = false;

    public constructor(private readonly across: number, private readonly tall: number, _edge = 1) {
        super();
        const s = tall / TRACK.height;
        const track = new PIXI.NineSlicePlane(PIXI.Texture.from(TRACK.frame), TRACK.side, 0, TRACK.side, 0);
        track.scale.set(s);
        track.width = across / s;
        track.height = TRACK.height;
        track.position.set(-across / 2, -tall / 2);
        this.inner = {
            x: -across / 2 + TRACK.inX * s,
            y: -tall / 2 + TRACK.inTop * s,
            width: across - TRACK.inX * s * 2,
            height: tall - (TRACK.inTop + TRACK.inBottom) * s,
        };
        // (The fill: its colour only (the frame's middle columns: stretched, its black end never smeared in), as tall as the
        // slot; its own dark end edge drawn where it's got to.)
        this.fill = new PIXI.Sprite(fillColour('Slider_Basic03_Fill_Blue'));
        this.fill.position.set(this.inner.x, this.inner.y);
        this.fill.height = this.inner.height;
        this.fillParts.addChild(this.fill, this.end);
        this.fillParts.mask = this.mask_;
        this.addChild(track, this.fillParts, this.mask_);
        this.setShare(0);
    }

    /** How far it's got (0 to 1); `done`: the fill turns yellow. */
    public setShare(share: number, done = false): void {
        const s = Math.max(0, Math.min(1, share));
        if (done !== this.done) {
            this.done = done;
            this.fill.texture = fillColour(done ? 'Slider_Basic03_Fill_Yellow' : 'Slider_Basic03_Fill_Blue');
            this.fill.height = this.inner.height;
        }
        if (s === this.shown) return;
        this.shown = s;
        this.fillParts.visible = s > 0;
        const width = Math.max(this.inner.height * 0.6, this.inner.width * s);
        this.fill.width = width;
        const edge = Math.max(2, this.inner.height * 0.11);
        this.end.clear();
        if (s < 1) this.end.beginFill(0x000000).drawRect(this.inner.x + width - edge, this.inner.y, edge, this.inner.height).endFill();
        const r = this.inner.height * 0.45;
        this.mask_.clear().beginFill(0xffffff).drawRoundedRect(this.inner.x, this.inner.y, width, this.inner.height, r).endFill();
    }

    public get size(): { width: number; height: number } {
        return { width: this.across, height: this.tall };
    }
}

/** A fill frame's colour only: its middle columns (the frame's right half is its black end edge). */
const fillColours = new Map<string, PIXI.Texture>();
function fillColour(frame: string): PIXI.Texture {
    let made = fillColours.get(frame);
    if (!made) {
        const source = PIXI.Texture.from(frame);
        const f = source.frame;
        made = new PIXI.Texture(source.baseTexture, new PIXI.Rectangle(f.x + 1, f.y, 2, f.height));
        fillColours.set(frame, made);
    }
    return made;
}

/**
 * A title tab (yellow, over a panel's top edge), `width` across, with a picture on it, and a little pointer below it.
 * Its middle on 0, 0.
 */
export function titleTab(width: number, picture: PIXI.Container): PIXI.Container {
    const tab = new PIXI.Container();
    const pointer = baked(new PIXI.Graphics().lineStyle(3, 0x060e1a).beginFill(0xffd04b).drawPolygon([-9, 18, 9, 18, 0, 28]).endFill());
    tab.addChild(pointer, slice('title', width, 40), picture);
    return tab;
}

/**
 * A panel that folds away under its title tab: tapping the tab hides the panel's `body` (the tab stays, its pointer
 * gone) or brings it back. It starts folded (`open`: not); as it's left, it stays, for the whole session.
 */
/** A title tab's own size (its resting scale), kept so its press springs back to it, not to 1. */
const tabScale = new WeakMap<PIXI.Container, number>();

/** A title tab drawn at this scale (its press springs back to it). */
export function setTabScale(title: PIXI.Container, scale: number): void {
    tabScale.set(title, scale);
    gsap.killTweensOf(title.scale);
    title.scale.set(scale);
}

export function foldable(title: PIXI.Container, body: PIXI.Container, open = false): void {
    title.eventMode = 'static';
    title.cursor = 'pointer';
    const pointer = title.children[0];
    // (Folded to start; opened, it stays so, car after car, till it's folded again.)
    body.visible = open;
    if (pointer) pointer.visible = open;
    title.on('pointerdown', () => {
        const open = !body.visible;
        body.visible = open;
        if (pointer) pointer.visible = open;
        const rest = tabScale.get(title) ?? 1;
        gsap.killTweensOf(title.scale);
        gsap.fromTo(title.scale, { x: rest * 0.9, y: rest * 0.9 }, { x: rest, y: rest, duration: 0.25, ease: 'back.out(3)' });
        if (open) gsap.fromTo(body, { alpha: 0 }, { alpha: 1, duration: 0.2 });
    });
}

/**
 * The tools' pictures (tools/bake-icons.py: cleaned, outlined, a drop shadow): `hud_tool_<tool>` for the dock, and a small
 * one (`_s`, a thicker outline) for the tasks and stages.
 */
const TOOL_ICON: Partial<Record<Tool, string>> = { sponge: 'sponge', washer: 'washer', cloth: 'cloth', wax: 'wax', spray: 'spray', detail: 'detail', bucket: 'bucket' };
/** At this size or under, the small picture. */
const SMALL_ICON = 64;

/** A tool's picture, `size` across: its baked picture (big or small for the size), or drawn (`draw`) where there's none. */
export function toolPicture(tool: Tool, size: number, draw: (tool: Tool) => PIXI.Graphics): PIXI.Container {
    const name = TOOL_ICON[tool];
    if (name) {
        const made = PIXI.Sprite.from(`hud_tool_${name}${size <= SMALL_ICON ? '_s' : ''}`);
        made.anchor.set(0.5);
        made.scale.set(size / Math.max(1, made.texture.width));
        return made;
    }
    const g = draw(tool);
    g.scale.set(size / 80);
    const holder = new PIXI.Container();
    holder.addChild(g);
    return baked(holder);
}
