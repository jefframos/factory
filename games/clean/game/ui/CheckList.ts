// CheckList.ts
//
// What this car needs, without a word (top left): the wash first (a water drop: the mud, then the dirt), then the finish
// (a sparkle: the windows, the wax), only the jobs this car has. Each line its tool's picture, a bar of how far it's got,
// a tick when it's done. The next job to do is lit up (a pulsing yellow edge); the finish is faded till the wash is done.
// Tapping a line takes up its tool.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import type { Layer, Tool } from '../data/CarJobs';
import { drawIcon } from './ToolBar';
import { sprite } from './parts';

/** The jobs in order, in their groups: each one's tool and layer. */
const JOBS: { group: 'wash' | 'finish'; tool: Tool; layer: Layer }[] = [
    { group: 'wash', tool: 'washer', layer: 'caked' },
    { group: 'wash', tool: 'sponge', layer: 'dirt' },
    { group: 'finish', tool: 'cloth', layer: 'grime' },
    { group: 'finish', tool: 'wax', layer: 'bare' },
    { group: 'finish', tool: 'spray', layer: 'coat' },
];
/** Its size: across, a line's height, the group's mark's room (at the left), the edge; a job's done at this share. */
const LIST = { width: 236, row: 56, mark: 34, pad: 8, gap: 10, done: 0.96 };

interface Row {
    job: (typeof JOBS)[number];
    root: PIXI.Container;
    back: PIXI.Graphics;
    bar: PIXI.Graphics;
    tick: PIXI.Sprite;
    tickSize: number;
    shown: number;
}

export class CheckList extends PIXI.Container {
    private readonly back = new PIXI.Graphics();
    private readonly marks = { wash: washMark(), finish: finishMark() };
    private readonly rows: Row[] = [];
    private lit: Row | null = null;
    private washed = false;
    private paint: number | undefined;
    private time = 0;

    /** `onPick`: a line tapped (its tool); `onWashed`: the wash all done (once a car, if there's a finish to do). */
    public constructor(private readonly onPick: (tool: Tool) => void, private readonly onWashed: () => void) {
        super();
        this.addChild(this.back, this.marks.wash, this.marks.finish);
    }

    /** This car's jobs (`has`: whether it has a layer; `paint`: its new colour, on the paint job's line), all to do. */
    public setJobs(has: (layer: Layer) => boolean, paint?: number): void {
        this.paint = paint;
        for (const row of this.rows) {
            gsap.killTweensOf(row.tick.scale);
            row.root.destroy({ children: true });
        }
        this.rows.length = 0;
        this.lit = null;
        this.washed = false;
        let y = LIST.pad;
        for (const group of ['wash', 'finish'] as const) {
            const jobs = JOBS.filter((job) => job.group === group && has(job.layer));
            const mark = this.marks[group];
            mark.visible = jobs.length > 0;
            if (!jobs.length) continue;
            if (group === 'finish' && this.rows.length) y += LIST.gap;
            // (The group's mark beside its lines, in the middle of them.)
            mark.position.set(LIST.pad + LIST.mark / 2, y + (jobs.length * LIST.row) / 2);
            for (const job of jobs) {
                const row = this.makeRow(job);
                row.root.y = y;
                y += LIST.row;
                this.rows.push(row);
            }
        }
        this.back.clear().beginFill(0x0a2a4a, 0.62).drawRoundedRect(0, 0, LIST.width, y + LIST.pad, 18).endFill();
        // A line between the wash and the finish.
        const finishRow = this.rows.find((row) => row.job.group === 'finish');
        if (finishRow && this.rows[0] !== finishRow) {
            const at = finishRow.root.y - LIST.gap / 2;
            this.back.lineStyle(3, 0xbfeaff, 0.35).moveTo(LIST.pad + 6, at).lineTo(LIST.width - LIST.pad - 6, at);
        }
    }

    private makeRow(job: (typeof JOBS)[number]): Row {
        const root = new PIXI.Container();
        const back = new PIXI.Graphics();
        const left = LIST.pad + LIST.mark;
        const icon = drawIcon(job.tool, this.paint);
        icon.scale.set(0.62);
        icon.position.set(left + 28, LIST.row / 2 - 2);
        const bar = new PIXI.Graphics();
        bar.position.set(left + 62, LIST.row / 2);
        const tick = sprite('Icon_Check03_s', 38);
        tick.position.set(LIST.width - LIST.pad - 22, LIST.row / 2);
        tick.visible = false;
        root.addChild(back, icon, bar, tick);
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.hitArea = new PIXI.Rectangle(left, 0, LIST.width - left, LIST.row);
        root.on('pointerdown', () => this.onPick(job.tool));
        this.addChild(root);
        const row: Row = { job, root, back, bar, tick, tickSize: tick.scale.x, shown: -1 };
        this.drawBar(row, 0);
        return row;
    }

    private drawBar(row: Row, share: number): void {
        const width = LIST.width - LIST.pad * 2 - LIST.mark - 62 - 48;
        row.bar.clear().beginFill(0x000000, 0.35).drawRoundedRect(0, -6, width, 12, 6).endFill();
        if (share > 0) row.bar.beginFill(share >= LIST.done ? 0x5cf03c : 0x35c7ff).drawRoundedRect(0, -6, Math.max(12, width * Math.min(1, share / LIST.done)), 12, 6).endFill();
    }

    /** How far each job's got (`progress`: a layer's share done), and which is next. */
    public update(delta: number, progress: (layer: Layer) => number): void {
        this.time += delta;
        let next: Row | null = null;
        let washing = false;
        for (const row of this.rows) {
            const share = progress(row.job.layer);
            const done = share >= LIST.done;
            const shown = Math.floor(share * 100);
            if (shown !== row.shown) {
                row.shown = shown;
                this.drawBar(row, share);
            }
            if (done !== row.tick.visible) {
                row.tick.visible = done;
                row.bar.visible = !done;
                if (done) gsap.fromTo(row.tick.scale, { x: 0, y: 0 }, { x: row.tickSize, y: row.tickSize, duration: 0.35, ease: 'back.out(3)' });
            }
            if (!done && row.job.group === 'wash') washing = true;
            if (!done && !next) next = row;
        }
        // The finish faded till the wash is done.
        for (const row of this.rows) if (row.job.group === 'finish') row.root.alpha = washing ? 0.4 : 1;
        this.marks.finish.alpha = washing ? 0.4 : 1;
        if (!washing && !this.washed && this.rows.length) {
            this.washed = true;
            if (this.rows.some((row) => row.job.group === 'finish')) this.onWashed();
        }
        // The next one lit up.
        if (next !== this.lit) {
            this.lit?.back.clear();
            this.lit = next;
            next?.back.clear().lineStyle(4, 0xffd23c).beginFill(0xffd23c, 0.14).drawRoundedRect(LIST.pad + LIST.mark - 2, 3, LIST.width - LIST.pad * 2 - LIST.mark + 4, LIST.row - 6, 14).endFill();
        }
        if (this.lit) this.lit.back.alpha = 0.7 + Math.sin(this.time * 6) * 0.3;
    }

    public override destroy(): void {
        for (const row of this.rows) gsap.killTweensOf(row.tick.scale);
        super.destroy({ children: true });
    }
}

/** The wash's mark: a water drop. */
function washMark(): PIXI.Graphics {
    const g = new PIXI.Graphics();
    g.beginFill(0x35c7ff).lineStyle(3, 0x0a5a8a);
    g.moveTo(0, -15).bezierCurveTo(6, -6, 11, 0, 11, 5).bezierCurveTo(11, 12, 6, 16, 0, 16).bezierCurveTo(-6, 16, -11, 12, -11, 5).bezierCurveTo(-11, 0, -6, -6, 0, -15);
    g.endFill();
    g.lineStyle(0).beginFill(0xffffff, 0.8).drawEllipse(-4, 6, 3, 5).endFill();
    return g;
}

/** The finish's mark: a sparkle. */
function finishMark(): PIXI.Graphics {
    const g = new PIXI.Graphics();
    const star = (x: number, y: number, r: number) => {
        const w = r * 0.3;
        g.drawPolygon([x, y - r, x + w, y - w, x + r, y, x + w, y + w, x, y + r, x - w, y + w, x - r, y, x - w, y - w]);
    };
    g.beginFill(0xfff27a).lineStyle(2, 0xb88400);
    star(-1, 1, 15);
    g.endFill().lineStyle(0).beginFill(0xffffff);
    star(10, -11, 6);
    g.endFill();
    return g;
}
