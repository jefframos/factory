// ToolBar.ts
//
// The tool dock at the foot of the screen: a navy panel leaning like its slots, the tools in their sections (the wash:
// sponge, power washer; the finish: glass, wax; the styling, once it's open: paint, detail), a divider between sections.
// The one in hand yellow; the others blue-grey; one not yet got locked (its picture faded, a padlock on it: what's to
// come); a tick on a tool whose job on this car is done, and a tool this car doesn't need faded. A new tool pops in.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { SECTIONS, TOOLS, type Tool } from '../data/CarJobs';
import { SKEW, baked, icon, reshape, slice, toolPicture } from './hudArt';
import { sprite } from './parts';

/** A slot's size, the gap between, the picture's size; the dock's edge round them; the room between sections. */
const SLOT = { width: 120, height: 104, gap: 10, icon: 100, pad: 16, section: 30 };

interface Slot {
    root: PIXI.Container;
    back: PIXI.NineSlicePlane;
    picture: PIXI.Container;
    lock: PIXI.Sprite;
    tick: PIXI.Sprite;
    tickScale: number;
    ring: PIXI.Sprite;
    open: boolean;
    home: number;
}

export class ToolBar extends PIXI.Container {
    private readonly buttons = new Map<Tool, Slot>();
    private dock: PIXI.NineSlicePlane | null = null;
    private readonly dividers: PIXI.Sprite[] = [];
    private width_ = 0;
    private chosen: Tool = 'sponge';
    private paintDot: PIXI.Sprite | null = null;

    public constructor(private readonly onPick: (tool: Tool) => void) {
        super();
        for (const tool of TOOLS) {
            const root = new PIXI.Container();
            const back = slice('btn_idle', SLOT.width, SLOT.height, 0.8);
            const picture = toolPicture(tool, SLOT.icon, (t) => drawIcon(t));
            picture.y = -2;
            const lock = icon('lock', 36);
            lock.position.set(SLOT.width * 0.3, SLOT.height * 0.26);
            lock.visible = false;
            const tick = sprite('Icon_Check03_s', 42);
            tick.position.set(SLOT.width * 0.34, -SLOT.height * 0.32);
            tick.visible = false;
            // (A frame that flashes out round it when it's the tool that's needed.)
            const ring = baked(new PIXI.Graphics().lineStyle(7, 0xffd04b).drawRoundedRect(-SLOT.width / 2 - 6, -SLOT.height / 2 - 6, SLOT.width + 12, SLOT.height + 12, 16));
            ring.alpha = 0;
            ring.skew.x = SKEW;
            root.addChild(ring, back, picture, lock, tick);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.visible = false;
            const slot: Slot = { root, back, picture, lock, tick, tickScale: tick.scale.x, ring, open: false, home: 0 };
            root.on('pointerdown', () => {
                // (Locked: a shake, nothing else.)
                if (!slot.open) {
                    gsap.killTweensOf(root);
                    gsap.fromTo(root, { x: slot.home - 6 }, { x: slot.home, duration: 0.3, ease: 'elastic.out(1.5, 0.3)' });
                    return;
                }
                gsap.fromTo(root.scale, { x: 0.94, y: 0.94 }, { x: 1, y: 1, duration: 0.2, ease: 'back.out(3)' });
                this.onPick(tool);
            });
            this.addChild(root);
            this.buttons.set(tool, slot);
        }
    }

    /** How wide its slots are, sections and all. */
    public get across(): number {
        return this.width_;
    }

    /**
     * The tools the player has (`fresh`: just got, pops in; the rest of a shown section locked), and which this car needs
     * (the others faded). The wash and the finish always show; the styling only once one of its tools is got. `only`: just
     * those tools (the section being done), popping in.
     */
    public setTools(tools: Tool[], needed: (tool: Tool) => boolean, fresh: Tool | null, only?: Tool[]): void {
        // (`only`: just these, in one row: the section being done.)
        const shown = only
            ? [{ tools: TOOLS.filter((tool) => only.includes(tool)) }]
            : SECTIONS.filter((section) => section.always || section.tools.some((tool) => tools.includes(tool)));
        const step = SLOT.width + SLOT.gap;
        const slots = shown.reduce((n, section) => n + section.tools.length, 0);
        this.width_ = slots * SLOT.width + (slots - shown.length) * SLOT.gap + (shown.length - 1) * SLOT.section;
        for (const divider of this.dividers) divider.destroy();
        this.dividers.length = 0;
        for (const slot of this.buttons.values()) slot.root.visible = false;
        let x = -this.width_ / 2;
        shown.forEach((section, s) => {
            if (s > 0) {
                // A divider between sections: a thin bevelled line, leaning with the slots.
                const divider = baked(new PIXI.Graphics().beginFill(0x060e1a).drawRoundedRect(-2.5, -SLOT.height / 2 + 6, 5, SLOT.height - 12, 2.5).endFill()
                    .beginFill(0x93b8dd, 0.5).drawRoundedRect(1, -SLOT.height / 2 + 8, 2, SLOT.height - 16, 1).endFill());
                divider.skew.x = SKEW;
                divider.x = x - SLOT.gap + SLOT.section / 2;
                this.addChild(divider);
                this.dividers.push(divider);
                x += SLOT.section - SLOT.gap;
            }
            for (const tool of section.tools) {
                const slot = this.buttons.get(tool)!;
                slot.home = x + SLOT.width / 2;
                slot.root.x = slot.home;
                slot.root.visible = true;
                x += step;
            }
        });
        this.dock?.destroy();
        this.dock = slice('dock', this.width_ + SLOT.pad * 2 + 16, SLOT.height + SLOT.pad * 2);
        this.addChildAt(this.dock, 0);
        for (const tool of TOOLS) {
            const slot = this.buttons.get(tool)!;
            slot.open = tools.includes(tool);
            slot.lock.visible = !slot.open;
            slot.picture.alpha = !slot.open ? 0.3 : needed(tool) ? 1 : 0.45;
            slot.root.cursor = slot.open ? 'pointer' : 'default';
            slot.tick.visible = false;
            if (tool === fresh || (only && slot.root.visible)) gsap.fromTo(slot.root.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.5)' });
        }
        this.select(this.chosen);
    }

    /** The paint's colour, a dot on the paint brush's slot. */
    public setPaint(color: number): void {
        const slot = this.buttons.get('spray')!;
        if (!this.paintDot) {
            this.paintDot = baked(new PIXI.Graphics().lineStyle(3, 0x0b1628).beginFill(0xffffff).drawCircle(0, 0, 11).endFill());
            this.paintDot.position.set(-SLOT.width * 0.3, SLOT.height * 0.26);
            slot.root.addChild(this.paintDot);
        }
        // (The white disc tinted: its outline's dark either way.)
        this.paintDot.tint = color;
    }

    /** Whether a tool's on the dock now (its slot shown and got). */
    public has(tool: Tool): boolean {
        const slot = this.buttons.get(tool);
        return !!slot && slot.open && slot.root.visible;
    }

    /** The tool in hand. */
    public select(tool: Tool): void {
        this.chosen = tool;
        for (const [name, slot] of this.buttons) {
            // (Picked: yellow. Got: blue-grey. Locked: grey.)
            reshape(slot.back, name === tool ? 'btn_selected' : slot.open ? 'btn_idle' : 'btn_locked');
            slot.root.y = name === tool ? -6 : 0;
        }
    }

    /** A tick on a tool once its job on this car is done. */
    public setDone(tool: Tool, done: boolean): void {
        const { tick, tickScale } = this.buttons.get(tool)!;
        if (tick.visible === done) return;
        tick.visible = done;
        if (done) gsap.fromTo(tick.scale, { x: 0, y: 0 }, { x: tickScale, y: tickScale, duration: 0.35, ease: 'back.out(3)' });
    }

    /** This is the tool that's needed: its button bounces and a ring flashes out round it (no words). */
    public callFor(tool: Tool): void {
        const button = this.buttons.get(tool);
        if (!button?.open) return;
        gsap.killTweensOf([button.root.scale, button.ring, button.ring.scale]);
        gsap.fromTo(button.root.scale, { x: 1.3, y: 1.3 }, { x: 1, y: 1, duration: 0.7, ease: 'elastic.out(1.2, 0.4)' });
        gsap.fromTo(button.ring, { alpha: 1 }, { alpha: 0, duration: 0.5, repeat: 2, ease: 'power1.in' });
        gsap.fromTo(button.ring.scale, { x: 0.9, y: 0.9 }, { x: 1.35, y: 1.35, duration: 0.5, repeat: 2, ease: 'power1.out' });
    }

    /** Where a tool's button is (this container's own space), for a hint to point at. */
    public spotOf(tool: Tool): PIXI.Point {
        const root = this.buttons.get(tool)!.root;
        return new PIXI.Point(root.x, root.y);
    }

    public override destroy(): void {
        for (const button of this.buttons.values()) gsap.killTweensOf([button.root.scale, button.tick.scale, button.ring, button.ring.scale]);
        super.destroy({ children: true });
    }
}

/** A four-pointed glint. */
function glint(g: PIXI.Graphics, x: number, y: number, r: number, color = 0xffffff): void {
    const w = r * 0.28;
    g.beginFill(color).drawPolygon([x, y - r, x + w, y - w, x + r, y, x + w, y + w, x, y + r, x - w, y + w, x - r, y, x - w, y - w]).endFill();
}

/** Each tool's picture, drawn. */
export function drawIcon(tool: Tool, paint = 0xd8242a): PIXI.Graphics {
    const g = new PIXI.Graphics();
    switch (tool) {
        case 'sponge':
            g.beginFill(0x3fb04a).drawRoundedRect(-27, 4, 54, 14, 6).endFill();
            g.beginFill(0xffd23c).lineStyle(3, 0xc99a12).drawRoundedRect(-27, -18, 54, 28, 9).endFill();
            g.lineStyle(0).beginFill(0xe0b020);
            for (const [x, y, r] of [[-14, -9, 3.5], [2, -4, 3], [15, -11, 3], [-4, -13, 2.2], [12, 2, 2.2]]) g.drawCircle(x, y, r);
            g.endFill();
            break;
        case 'washer':
            g.beginFill(0x4b5563).drawRoundedRect(-30, -2, 14, 26, 4).endFill();
            g.beginFill(0xffc21f).lineStyle(3, 0xb88400).drawRoundedRect(-34, -16, 30, 20, 6).endFill();
            g.lineStyle(0).beginFill(0x4b5563).drawRect(-4, -10, 24, 7).endFill();
            g.beginFill(0xffc21f).drawRect(18, -12, 6, 11).endFill();
            g.lineStyle(4, 0x7fd3ff, 0.95).moveTo(26, -10).lineTo(36, -16).moveTo(26, -6).lineTo(37, -6).moveTo(26, -2).lineTo(36, 4);
            break;
        case 'cloth':
            g.beginFill(0x2a6ee0).drawRoundedRect(-24, -12, 46, 32, 7).endFill();
            g.beginFill(0x3a8cff).lineStyle(3, 0x1f4fae).drawRoundedRect(-28, -18, 46, 32, 7).endFill();
            g.lineStyle(3, 0x7fb6ff).moveTo(-20, -8).lineTo(10, -8).moveTo(-20, 0).lineTo(10, 0);
            g.lineStyle(0);
            glint(g, 22, -16, 11);
            glint(g, 28, 4, 6);
            break;
        case 'spray':
            // A paint gun, a cloud of its colour.
            g.beginFill(paint).drawCircle(22, -12, 12).drawCircle(31, -2, 8).drawCircle(18, 2, 7).endFill();
            g.beginFill(0x4b5563).drawRoundedRect(-24, 0, 12, 24, 4).endFill();
            g.beginFill(0xe5e7eb).lineStyle(3, 0x6b7280).drawRoundedRect(-30, -16, 34, 20, 6).endFill();
            g.lineStyle(0).beginFill(0x6b7280).drawRect(4, -10, 8, 7).endFill();
            g.beginFill(paint).lineStyle(2, 0x3b3b3b).drawRoundedRect(-24, -30, 18, 14, 4).endFill();
            break;
        case 'detail': {
            // A sticker: a star on a white backing, its corner peeling up.
            const star = (x: number, y: number, r: number, inner: number) => {
                const points: number[] = [];
                for (let i = 0; i < 10; i++) {
                    const a = -Math.PI / 2 + (i * Math.PI) / 5;
                    const rr = i % 2 === 0 ? r : r * inner;
                    points.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
                }
                return points;
            };
            g.beginFill(0xffffff).lineStyle(3, 0x1f3a66).drawRoundedRect(-26, -24, 50, 48, 10).endFill();
            g.lineStyle(2, 0x7a4a00).beginFill(0xffd23c).drawPolygon(star(-2, 0, 19, 0.45)).endFill();
            g.lineStyle(3, 0x1f3a66).beginFill(0xdbe6f5).drawPolygon([24, 10, 24, 24, 10, 24]).endFill();
            break;
        }
        case 'wax':
            g.beginFill(0xd9342b).drawEllipse(0, 8, 26, 12).endFill();
            g.beginFill(0xf2c94c).lineStyle(3, 0xc09020).drawEllipse(0, 0, 26, 12).endFill();
            g.lineStyle(0).beginFill(0xfff3c4).drawEllipse(-4, -2, 14, 5).endFill();
            glint(g, 18, -16, 11);
            glint(g, -20, -14, 6);
            break;
    }
    return g;
}
