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
import { drawShape } from './DetailPanel';

/** A job's key: a layer, or the sticker asked for. */
export type JobKey = Layer | 'decal';
import { SliceBar, baked, foldable, icon, slice, titleTab, toolPicture } from './hudArt';
import { sprite, text } from './parts';

/** The jobs in order, in their groups: each one's tool and layer. */
const JOBS: { group: 'wash' | 'finish'; tool: Tool; layer: JobKey }[] = [
    { group: 'wash', tool: 'washer', layer: 'caked' },
    { group: 'wash', tool: 'sponge', layer: 'dirt' },
    { group: 'finish', tool: 'cloth', layer: 'grime' },
    { group: 'finish', tool: 'wax', layer: 'bare' },
    { group: 'finish', tool: 'spray', layer: 'coat' },
    { group: 'finish', tool: 'detail', layer: 'decal' },
];
/** Its size: across, a line's height, the group's mark's room (at the left), the edge; a job's done at this share. */
const LIST = { width: 236, row: 44, mark: 30, pad: 10, gap: 8, done: 0.96 };

interface Row {
    job: (typeof JOBS)[number];
    root: PIXI.Container;
    back: PIXI.Sprite;
    bar: SliceBar;
    tick: PIXI.Sprite;
    tickSize: number;
    shown: number;
}

export class CheckList extends PIXI.Container {
    /** Its navy panel (sized to its lines), and the line between the wash and the finish. */
    private readonly back = new PIXI.Container();
    private readonly divider = new PIXI.Graphics();
    /** All but the title tab (it folds away). */
    private readonly body = new PIXI.Container();
    private readonly marks = { wash: icon('water', 28), finish: icon('sparkle', 32) };
    private readonly rows: Row[] = [];
    private lit: Row | null = null;
    private washed = false;
    private paint: number | undefined;
    private decal: number | undefined;
    private time = 0;

    /** `onPick`: a line tapped (its tool); `onWashed`: the wash all done (once a car, if there's a finish to do). */
    public constructor(private readonly onPick: (tool: Tool) => void, private readonly onWashed: () => void) {
        super();
        // Its title tab, over its top edge.
        const title = titleTab(124, text('TASKS', 24, 0x12263e, 0xfff3b0, 3));
        // (Its left edge on the panel's: the panel's on the screen's left.)
        title.position.set(124 / 2 + 6, 0);
        this.body.addChild(this.back, this.divider, this.marks.wash, this.marks.finish);
        this.addChild(this.body, title);
        foldable(title, this.body);
    }

    /** This car's jobs (`has`: whether it has a layer; `paint`: its new colour, on the paint job's line), all to do. */
    public setJobs(has: (key: JobKey) => boolean, paint?: number, decal?: number): void {
        this.paint = paint;
        this.decal = decal;
        for (const row of this.rows) {
            gsap.killTweensOf(row.tick.scale);
            row.root.destroy({ children: true });
        }
        this.rows.length = 0;
        this.lit = null;
        this.washed = false;
        // (Room at the top for the title tab.)
        let y = LIST.pad + 18;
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
        this.back.removeChildren().forEach((child) => child.destroy());
        const panel = slice('panel', LIST.width, y + LIST.pad);
        panel.position.x += LIST.width / 2;
        panel.position.y += (y + LIST.pad) / 2;
        this.back.addChild(panel);
        // A line between the wash and the finish.
        this.divider.clear();
        const finishRow = this.rows.find((row) => row.job.group === 'finish');
        if (finishRow && this.rows[0] !== finishRow) {
            const at = finishRow.root.y - LIST.gap / 2;
            this.divider.lineStyle(3, 0x93b8dd, 0.4).moveTo(LIST.pad + 6, at).lineTo(LIST.width - LIST.pad - 6, at);
        }
    }

    private makeRow(job: (typeof JOBS)[number]): Row {
        const root = new PIXI.Container();
        const left = LIST.pad + LIST.mark;
        // (Its yellow edge when it's the next to do: baked smooth, shown or not.)
        const back = baked(new PIXI.Graphics().lineStyle(4, 0xffd23c).beginFill(0xffd23c, 0.14).drawRoundedRect(left - 2, 3, LIST.width - LIST.pad - left + 2, LIST.row - 6, 14).endFill());
        back.visible = false;
        // (The sticker asked for: its shape, gold; the others, their tool.)
        let picture: PIXI.Container;
        if (job.layer === 'decal' && this.decal !== undefined) {
            const g = new PIXI.Graphics();
            drawShape(g, this.decal);
            g.tint = 0xffd23c;
            g.scale.set(0.62);
            const holder = new PIXI.Container();
            holder.addChild(g);
            picture = baked(holder);
        } else picture = toolPicture(job.tool, 38, (tool) => drawIcon(tool, this.paint));
        picture.position.set(left + 22, LIST.row / 2);
        const barWidth = LIST.width - LIST.pad * 2 - LIST.mark - 50 - 32;
        const bar = new SliceBar(barWidth, 18, 0.7);
        bar.position.set(left + 50 + barWidth / 2, LIST.row / 2);
        const tick = sprite('Icon_Check03_s', 28);
        tick.position.set(LIST.width - LIST.pad - 16, LIST.row / 2);
        tick.visible = false;
        root.addChild(back, picture, bar, tick);
        root.eventMode = 'static';
        root.cursor = 'pointer';
        root.hitArea = new PIXI.Rectangle(left, 0, LIST.width - left, LIST.row);
        root.on('pointerdown', () => this.onPick(job.tool));
        this.body.addChild(root);
        const row: Row = { job, root, back, bar, tick, tickSize: tick.scale.x, shown: -1 };
        this.drawBar(row, 0);
        return row;
    }

    private drawBar(row: Row, share: number): void {
        row.bar.setShare(share / LIST.done, share >= LIST.done);
    }

    /** How far each job's got (`progress`: a layer's share done), and which is next. */
    public update(delta: number, progress: (key: JobKey) => number): void {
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
            if (this.lit) this.lit.back.visible = false;
            this.lit = next;
            if (next) next.back.visible = true;
        }
        if (this.lit) this.lit.back.alpha = 0.7 + Math.sin(this.time * 6) * 0.3;
    }

    public override destroy(): void {
        for (const row of this.rows) gsap.killTweensOf(row.tick.scale);
        super.destroy({ children: true });
    }
}
