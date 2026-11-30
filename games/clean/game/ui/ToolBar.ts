// ToolBar.ts
//
// The tools at the foot of the screen, one button each (only those the player has): the one in hand yellow, the others
// grey; a tick on a tool whose job on this car is done, and a tool this car doesn't need faded. A new tool pops in.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { TOOLS, type Tool } from '../data/CarJobs';
import { sprite } from './parts';

const BUTTON = { size: 104, gap: 10, icon: 1 };

export class ToolBar extends PIXI.Container {
    private readonly buttons = new Map<Tool, { root: PIXI.Container; back: PIXI.Sprite; tick: PIXI.Sprite; tickScale: number; ring: PIXI.Graphics }>();
    private shown: Tool[] = [];
    private readonly icons = new Map<Tool, PIXI.Graphics>();
    private chosen: Tool = 'sponge';

    public constructor(private readonly onPick: (tool: Tool) => void) {
        super();
        for (const tool of TOOLS) {
            const root = new PIXI.Container();
            const back = sprite('Button01_s_Gray', BUTTON.size);
            const icon = drawIcon(tool);
            icon.y = -4;
            this.icons.set(tool, icon);
            const tick = sprite('Icon_Check03_s', 40);
            tick.position.set(BUTTON.size * 0.32, -BUTTON.size * 0.3);
            tick.visible = false;
            // (A ring that flashes out round it when it's the tool that's needed.)
            const ring = new PIXI.Graphics().lineStyle(7, 0xffe14a).drawCircle(0, 0, BUTTON.size * 0.52);
            ring.alpha = 0;
            root.addChild(ring, back, icon, tick);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.visible = false;
            root.on('pointerdown', () => {
                gsap.fromTo(root.scale, { x: 0.86, y: 0.86 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
                this.onPick(tool);
            });
            this.addChild(root);
            this.buttons.set(tool, { root, back, tick, tickScale: tick.scale.x, ring });
        }
    }

    /** How wide it is (its buttons in a row). */
    public get across(): number {
        return this.shown.length * BUTTON.size + Math.max(0, this.shown.length - 1) * BUTTON.gap;
    }

    /** The tools the player has (`fresh`: just got, pops in), and which this car needs (the others faded). */
    public setTools(tools: Tool[], needed: (tool: Tool) => boolean, fresh: Tool | null): void {
        this.shown = tools;
        const step = BUTTON.size + BUTTON.gap;
        const start = -this.across / 2 + BUTTON.size / 2;
        for (const tool of TOOLS) {
            const button = this.buttons.get(tool)!;
            const index = tools.indexOf(tool);
            button.root.visible = index >= 0;
            if (index < 0) continue;
            button.root.x = start + index * step;
            button.root.alpha = needed(tool) ? 1 : 0.45;
            button.tick.visible = false;
            if (tool === fresh) gsap.fromTo(button.root.scale, { x: 0.2, y: 0.2 }, { x: 1, y: 1, duration: 0.5, ease: 'back.out(2.5)' });
        }
        this.select(this.chosen);
    }

    /** The paint gun's picture in this car's new colour. */
    public setPaint(color: number): void {
        const old = this.icons.get('spray')!;
        const icon = drawIcon('spray', color);
        icon.y = old.y;
        old.parent.addChildAt(icon, old.parent.getChildIndex(old));
        old.destroy();
        this.icons.set('spray', icon);
    }

    /** The tool in hand. */
    public select(tool: Tool): void {
        this.chosen = tool;
        for (const [name, button] of this.buttons) {
            button.back.texture = PIXI.Texture.from(name === tool ? 'Button01_s_Yellow' : 'Button01_s_Gray');
            button.root.y = name === tool ? -8 : 0;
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
        if (!button?.root.visible) return;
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
