// DetailPanel.ts
//
// The paint and detail panel, without a word (over the toolbar while the paint gun or the detail tool's in hand): a row of
// colours (the one in hand ringed white; the one the customer asked for marked with a gold star), and, for the detail
// tool, a row of what to put on: the shapes (star, ring, heart, diamond, checker: tap the car to place one), racing
// stripes and a side stripe (on or off, in the colour in hand), and undo (the last shape off). A detail picked on the car
// swaps that row for changing it: turn left or right, smaller, bigger, take it off, done (a colour recolours it).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { DECALS, PAINTS } from '../data/CarJobs';
import { baked, icon, slice } from './hudArt';

const SWATCH = { size: 46, gap: 8 };
const SHAPE = { size: 56, gap: 8 };
const PANEL = { pad: 12, rowGap: 10 };

export type Stripe = 'racing' | 'side';

export interface DetailHandlers {
    color: (color: number) => void;
    shape: (kind: number) => void;
    stripe: (kind: Stripe) => void;
    undo: () => void;
    /** A picked detail: turned (-1 left, 1 right), smaller or bigger (-1, 1), taken off, let go. */
    turn: (dir: -1 | 1) => void;
    size: (dir: -1 | 1) => void;
    remove: () => void;
    done: () => void;
    /** The paint gun's brush: 0 precise (a fine line, to draw with), 1 wide (to cover). */
    brush: (kind: 0 | 1) => void;
}

export class DetailPanel extends PIXI.Container {
    private readonly back = new PIXI.Container();
    private readonly swatches: { color: number; root: PIXI.Container; ring: PIXI.Sprite; star: PIXI.Sprite }[] = [];
    /**
     * The colours: a bar of their own, up the screen's left side (the scene places it, and shows it with the panel), so
     * the panel itself is one short row over the dock (the brushes, or the stickers), off the car.
     */
    public readonly colors = new PIXI.Container();
    private readonly shapesRow = new PIXI.Container();
    private readonly shapes: { root: PIXI.Container; lit: PIXI.Container; star: PIXI.Sprite }[] = [];
    private readonly stripes = new Map<Stripe, PIXI.Container>();
    private readonly editRow = new PIXI.Container();
    /** Delete and confirm float beside the detail being edited. */
    public readonly editActions = new PIXI.Container();
    /** The paint gun's brushes (over the colours, with the gun in hand): precise and wide; the one in hand lit. */
    private readonly brushRow = new PIXI.Container();
    private readonly brushLit: PIXI.Container[] = [];
    private mode: 'paint' | 'detail' = 'paint';
    private editing = false;
    private color = PAINTS[0];
    private shape = 0;

    public constructor(private readonly handlers: DetailHandlers) {
        super();
        this.addChild(this.back);
        // The colours, down their bar.
        const down = PAINTS.length * SWATCH.size + (PAINTS.length - 1) * SWATCH.gap;
        const iconRoom = 82;
        const panelHeight = down + PANEL.pad * 2 + iconRoom + 8;
        const bar = slice('panel', SWATCH.size + PANEL.pad * 2 + 18, panelHeight);
        const sprayCan = icon('spray_can', 54);
        sprayCan.position.set(0, -panelHeight / 2 + iconRoom / 2 + PANEL.pad / 2);
        this.colors.addChild(bar, sprayCan);
        PAINTS.forEach((color, k) => {
            const root = new PIXI.Container();
            const ring = baked(new PIXI.Graphics().lineStyle(5, 0xffffff).drawCircle(0, 0, SWATCH.size / 2 + 4));
            ring.visible = false;
            const discDrawing = new PIXI.Graphics().lineStyle(3, 0x0a2a4a).beginFill(color).drawCircle(0, 0, SWATCH.size / 2).endFill();
            discDrawing.lineStyle(0).beginFill(0xffffff, 0.35).drawEllipse(-6, -8, 8, 5).endFill();
            const disc = baked(discDrawing);
            const star = starBadge();
            star.position.set(SWATCH.size * 0.36, -SWATCH.size * 0.36);
            star.visible = false;
            root.addChild(ring, disc, star);
            root.position.set(0, iconRoom / 2 - down / 2 + SWATCH.size / 2 + k * (SWATCH.size + SWATCH.gap));
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                this.setColor(color);
                this.handlers.color(color);
            });
            this.colors.addChild(root);
            this.swatches.push({ color, root, ring, star });
        });
        // What to put on.
        const items: { draw: (g: PIXI.Graphics) => void; act: () => void; shape?: number; stripe?: Stripe }[] = [
            ...DECALS.map((_, kind) => ({ draw: (g: PIXI.Graphics) => drawShape(g, kind), act: () => this.pickShape(kind), shape: kind })),
            { draw: (g) => drawStripe(g, 'racing'), act: () => this.handlers.stripe('racing'), stripe: 'racing' as Stripe },
            { draw: (g) => drawStripe(g, 'side'), act: () => this.handlers.stripe('side'), stripe: 'side' as Stripe },
            { draw: drawUndo, act: () => this.handlers.undo() },
        ];
        const shapesDown = items.length * 48 + (items.length - 1) * 4;
        items.forEach((item, k) => {
            const root = new PIXI.Container();
            const lit = slice('btn_yellow', 48, 48, 0.55);
            lit.visible = false;
            const pad = slice('btn_idle', 48, 48, 0.55);
            const drawing = new PIXI.Graphics();
            item.draw(drawing);
            const icon = baked(drawing);
            root.addChild(pad, lit, icon);
            root.position.set(0, -shapesDown / 2 + 24 + k * 52);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                item.act();
            });
            this.shapesRow.addChild(root);
            if (item.shape !== undefined) {
                // (A gold star on the one the customer asked for.)
                const star = starBadge();
                star.position.set(SHAPE.size * 0.36, -SHAPE.size * 0.36);
                star.visible = false;
                root.addChild(star);
                this.shapes.push({ root, lit, star });
            }
            if (item.stripe) this.stripes.set(item.stripe, lit);
        });
        this.addChild(this.shapesRow);
        // Changing a picked detail.
        const edits: { draw: (g: PIXI.Graphics) => void; act: () => void; color?: number }[] = [
            { draw: (g) => void g.addChild(icon('rotate_left', 40)), act: () => this.handlers.turn(-1) },
            { draw: (g) => void g.addChild(icon('rotate_right', 40)), act: () => this.handlers.turn(1) },
            { draw: (g) => drawSize(g, -1), act: () => this.handlers.size(-1) },
            { draw: (g) => drawSize(g, 1), act: () => this.handlers.size(1) },
        ];
        const editsAcross = edits.length * SHAPE.size + (edits.length - 1) * SHAPE.gap;
        edits.forEach((item, k) => {
            const root = new PIXI.Container();
            const pad = slice('btn_blue', SHAPE.size, SHAPE.size, 0.65);
            const drawing = new PIXI.Graphics();
            item.draw(drawing);
            const icon = baked(drawing);
            root.addChild(pad, icon);
            root.position.set(-editsAcross / 2 + SHAPE.size / 2 + k * (SHAPE.size + SHAPE.gap), 0);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                item.act();
            });
            this.editRow.addChild(root);
        });
        // (A yellow edge round the row while a detail's picked: it's that one being changed.)
        const edge = baked(new PIXI.Graphics().lineStyle(4, 0xffd23c).drawRoundedRect(-editsAcross / 2 - 8, -SHAPE.size / 2 - 6, editsAcross + 16, SHAPE.size + 12, 14));
        this.editRow.addChildAt(edge, 0);
        this.editRow.visible = false;
        this.addChild(this.editRow);
        const actionItems = [
            { draw: drawBin, action: () => this.handlers.remove(), color: 0x8a1f1f },
            { draw: drawTick, action: () => this.handlers.done(), color: 0x1f7a2f },
        ];
        actionItems.forEach((item, k) => {
            const button = new PIXI.Container();
            const pad = slice(item.color === 0x1f7a2f ? 'btn_green' : 'btn_yellow', 50, 50, 0.6);
            if (item.color === 0x8a1f1f) pad.tint = 0xe85a5a;
            const drawing = new PIXI.Graphics();
            item.draw(drawing);
            const mark = baked(drawing);
            mark.position.set(0, 0);
            button.addChild(pad, mark);
            button.x = (k - 0.5) * 58;
            button.eventMode = 'static';
            button.cursor = 'pointer';
            button.on('pointerdown', () => {
                pop(button);
                item.action();
            });
            this.editActions.addChild(button);
        });
        this.editActions.visible = false;
        // Brush width: fine and wide white dots.
        [0, 1].forEach((kind) => {
            const root = new PIXI.Container();
            const lit = slice('btn_yellow', 48, 48, 0.58);
            const pad = slice('btn_idle', 48, 48, 0.58);
            const dot = baked(new PIXI.Graphics().beginFill(0xffffff).drawCircle(0, 0, kind === 0 ? 5 : 13).endFill());
            root.addChild(pad, lit, dot);
            root.x = (kind - 0.5) * 52;
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                this.setBrush(kind as 0 | 1);
                this.handlers.brush(kind as 0 | 1);
            });
            this.brushRow.addChild(root);
            this.brushLit.push(lit);
        });
        this.addChild(this.brushRow);
        this.setBrush(1);
        this.setColor(this.color);
        this.pickShape(0);
        this.setMode('paint');
    }

    /** Just the colours (the paint gun), or the colours and what to put on (the detail tool). */
    public setMode(mode: 'paint' | 'detail'): void {
        this.mode = mode;
        this.shapesRow.visible = mode === 'detail' && !this.editing;
        this.editRow.visible = mode === 'detail' && this.editing;
        this.brushRow.visible = mode === 'paint';
        this.editActions.visible = mode === 'detail' && this.editing;
        // Brushes and edit controls stay horizontal; the sticker palette is compact beside the colours.
        const row = mode === 'paint' ? this.brushRow : this.editing ? this.editRow : this.shapesRow;
        const bounds = row.getLocalBounds();
        const width = mode === 'paint' ? 104 : !this.editing ? 88 : bounds.width + 18;
        const height = mode === 'paint' ? 66 : bounds.height + PANEL.pad * 2 + 4;
        this.shapesRow.y = this.editRow.y = this.brushRow.y = 0;
        this.back.removeChildren().forEach((child) => child.destroy());
        this.back.skew.set(0, 0);
        const background = slice('panel', width, height);
        background.skew.set(0, 0);
        this.back.addChild(background);
    }

    /** The paint gun's brush in hand (lit). */
    public setBrush(kind: 0 | 1): void {
        this.brushLit.forEach((lit, k) => (lit.visible = k === kind));
    }

    /** A detail picked (its row of changes) or not (the shapes). */
    public setEditing(editing: boolean): void {
        if (editing === this.editing) return;
        this.editing = editing;
        this.setMode(this.mode);
        if (editing) gsap.fromTo(this.editRow.scale, { x: 0.85, y: 0.85 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(2.5)' });
    }

    /** The colour in hand. */
    public setColor(color: number): void {
        this.color = color;
        for (const swatch of this.swatches) swatch.ring.visible = swatch.color === color;
    }

    /** The colour the customer asked for (marked), if any. */
    public setRequested(color: number | undefined): void {
        for (const swatch of this.swatches) swatch.star.visible = swatch.color === color;
    }

    /** The sticker the customer asked for (marked, and in hand), if any. */
    public setRequestedShape(kind: number | undefined): void {
        this.shapes.forEach((shape, k) => (shape.star.visible = k === kind));
        if (kind !== undefined) this.pickShape(kind);
    }

    /** Which stripes are on (lit). */
    public setStripes(racing: boolean, side: boolean): void {
        this.stripes.get('racing')!.visible = racing;
        this.stripes.get('side')!.visible = side;
    }

    /** The shape in hand. */
    public get shapeKind(): number {
        return this.shape;
    }

    /** The shape in hand, chosen elsewhere (the garage's own panel). */
    public chooseShape(kind: number): void {
        this.pickShape(kind);
    }

    private pickShape(kind: number): void {
        this.shape = kind;
        this.shapes.forEach((shape, k) => (shape.lit.visible = k === kind));
        this.handlers.shape(kind);
    }

    public override destroy(): void {
        for (const swatch of this.swatches) gsap.killTweensOf(swatch.root.scale);
        this.colors.destroy({ children: true });
        for (const child of this.shapesRow.children) gsap.killTweensOf(child.scale);
        for (const child of this.editRow.children) gsap.killTweensOf(child.scale);
        for (const child of this.editActions.children) gsap.killTweensOf(child.scale);
        gsap.killTweensOf(this.editRow.scale);
        super.destroy({ children: true });
    }
}

function pop(target: PIXI.Container): void {
    gsap.fromTo(target.scale, { x: 0.85, y: 0.85 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
}

/** A little gold star: what the customer asked for. */
function starBadge(): PIXI.Sprite {
    const g = new PIXI.Graphics().lineStyle(2, 0x7a4a00).beginFill(0xffd23c);
    star(g, 0, 0, 11, 0.45);
    return baked(g.endFill());
}

function star(g: PIXI.Graphics, x: number, y: number, r: number, inner: number): void {
    const points: number[] = [];
    for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? r : r * inner;
        points.push(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.drawPolygon(points);
}

/** Each shape's picture (DECALS' order: star, ring, heart, diamond, checker). */
export function drawShape(g: PIXI.Graphics, kind: number): void {
    g.beginFill(0xffffff);
    switch (kind) {
        case 0:
            star(g, 0, 1, 19, 0.45);
            break;
        case 1:
            g.endFill().lineStyle(6, 0xffffff).drawCircle(0, 0, 14).lineStyle(0).beginFill(0xffffff).drawCircle(0, 0, 5);
            break;
        case 2:
            g.moveTo(0, 16).bezierCurveTo(-24, 0, -14, -20, 0, -8).bezierCurveTo(14, -20, 24, 0, 0, 16);
            break;
        case 3:
            g.drawPolygon([0, -18, 14, 0, 0, 18, -14, 0]);
            break;
        case 4:
            for (let x = 0; x < 4; x++) for (let y = 0; y < 4; y++) if ((x + y) % 2 === 0) g.drawRect(-16 + x * 8, -16 + y * 8, 8, 8);
            g.endFill().lineStyle(2, 0xffffff).drawRect(-16, -16, 32, 32);
            break;
    }
    g.endFill();
}

/** A stripe's picture: a little car from above with two stripes down it, or from the side with one along it. */
export function drawStripe(g: PIXI.Graphics, kind: Stripe): void {
    if (kind === 'racing') {
        g.lineStyle(3, 0xffffff).drawRoundedRect(-11, -19, 22, 38, 8).lineStyle(0);
        g.beginFill(0xffd23c).drawRect(-6, -18, 4, 36).drawRect(2, -18, 4, 36).endFill();
    } else {
        g.lineStyle(3, 0xffffff).drawRoundedRect(-20, -6, 40, 14, 5).moveTo(-10, -6).lineTo(-6, -14).lineTo(8, -14).lineTo(12, -6).lineStyle(0);
        g.beginFill(0xffd23c).drawRect(-19, 0, 38, 4).endFill();
        g.beginFill(0xffffff).drawCircle(-11, 10, 4).drawCircle(11, 10, 4).endFill();
    }
}

/** Smaller or bigger: a square inside a frame, small or filling it. */
export function drawSize(g: PIXI.Graphics, dir: -1 | 1): void {
    g.lineStyle(3, 0xffffff, 0.6).drawRect(-17, -17, 34, 34).lineStyle(0).beginFill(0xffffff);
    const half = dir < 0 ? 6 : 13;
    g.drawRect(-half, -half, half * 2, half * 2).endFill();
}

/** Take it off: a bin. */
export function drawBin(g: PIXI.Graphics): void {
    g.beginFill(0xffffff).drawRoundedRect(-11, -8, 22, 24, 3).drawRect(-15, -14, 30, 4).drawRect(-5, -18, 10, 4).endFill();
    g.beginFill(0x8a1f1f).drawRect(-6, -3, 3, 15).drawRect(3, -3, 3, 15).endFill();
}

/** Done: a tick. */
export function drawTick(g: PIXI.Graphics): void {
    g.lineStyle(7, 0xffffff).moveTo(-13, 1).lineTo(-4, 10).lineTo(14, -10);
}

/** Undo: an arrow curling back. */
export function drawUndo(g: PIXI.Graphics): void {
    g.lineStyle(5, 0xffffff).arc(2, 2, 12, Math.PI * 1.1, Math.PI * 2.4).lineStyle(0);
    g.beginFill(0xffffff).drawPolygon([-16, -6, -4, -2, -14, 6]).endFill();
}
