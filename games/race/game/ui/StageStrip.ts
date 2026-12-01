// StageStrip.ts
//
// Under the overall progress: this car's sections in the order they're done (the wash: a water drop; the finish: a
// sparkle; the styling, once it's open: a brush), arrows between, on a navy panel. The section being done now glows
// yellow (a ring, a soft glow, pulsing); those done get a tick; those to come are faded. A section's done when all its
// jobs on this car are.

import * as PIXI from 'pixi.js';
import type { Tool } from '../data/CarJobs';
import { drawIcon } from './ToolBar';
import { baked, icon, slice, toolPicture } from './hudArt';
import { sprite } from './parts';

/** Each stage's room, its picture's size, the panel's height and edge; a job's done at this share. */
const STAGE = { step: 84, icon: 52, height: 64, pad: 16, done: 0.96 };

interface Stage {
    tools: Tool[];
    root: PIXI.Container;
    picture: PIXI.Container;
    tick: PIXI.Sprite;
    size: number;
}

export class StageStrip extends PIXI.Container {
    private readonly back = new PIXI.Container();
    private readonly glow = new PIXI.Container();
    private readonly stages: Stage[] = [];
    private readonly arrows: PIXI.Sprite[] = [];
    private time = 0;

    public constructor() {
        super();
        const soft = sprite('ItemFrame_BgGlow', 100);
        soft.tint = 0xffd04b;
        soft.alpha = 0.8;
        const ring = baked(new PIXI.Graphics().lineStyle(4, 0xffd04b).drawCircle(0, 0, STAGE.icon * 0.64));
        this.glow.addChild(soft, ring);
        this.glow.visible = false;
        this.addChild(this.back, this.glow);
        this.eventMode = 'none';
    }

    /** This car's sections (each its picture and the jobs of it this car has), in order; only those it has. */
    public setStages(sections: { icon: string; tools: Tool[] }[]): void {
        for (const stage of this.stages) stage.root.destroy({ children: true });
        for (const arrow of this.arrows) arrow.destroy();
        this.stages.length = 0;
        this.arrows.length = 0;
        const used = sections.filter((section) => section.tools.length);
        this.visible = used.length > 1;
        const across = used.length * STAGE.step;
        this.back.removeChildren().forEach((child) => child.destroy());
        this.back.addChild(slice('panel', across + STAGE.pad * 2, STAGE.height));
        used.forEach((section, k) => {
            const root = new PIXI.Container();
            root.x = -across / 2 + STAGE.step / 2 + k * STAGE.step;
            const picture = section.icon === 'brush' ? toolPicture('spray', STAGE.icon, (t) => drawIcon(t)) : icon(section.icon, STAGE.icon);
            const tick = sprite('Icon_Check03_s', 26);
            tick.position.set(STAGE.icon * 0.4, STAGE.icon * 0.3);
            tick.visible = false;
            root.addChild(picture, tick);
            this.addChild(root);
            this.stages.push({ tools: section.tools, root, picture, tick, size: picture.scale.x });
            if (k > 0) {
                // An arrow between this and the one before.
                const arrow = baked(new PIXI.Graphics().beginFill(0x93b8dd).drawPolygon([-6, -10, 5, 0, -6, 10, -1, 0]).endFill());
                arrow.x = root.x - STAGE.step / 2;
                this.addChild(arrow);
                this.arrows.push(arrow);
            }
        });
    }

    /** How far each job's got (`progress`: a tool's job's share done); the first section not done is now. */
    public update(delta: number, progress: (tool: Tool) => number): void {
        this.time += delta;
        let now = -1;
        this.stages.forEach((stage, k) => {
            const done = stage.tools.every((tool) => progress(tool) >= STAGE.done);
            stage.tick.visible = done;
            if (!done && now < 0) now = k;
        });
        this.stages.forEach((stage, k) => {
            stage.picture.alpha = k === now || stage.tick.visible ? 1 : 0.45;
            stage.picture.scale.set(stage.size * (k === now ? 1.15 : 1));
        });
        this.glow.visible = now >= 0;
        if (now >= 0) {
            this.glow.x = this.stages[now].root.x;
            this.glow.alpha = 0.75 + Math.sin(this.time * 5) * 0.25;
        }
    }
}
