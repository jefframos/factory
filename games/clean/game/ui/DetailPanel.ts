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
    /** Kept, as the player's own (My Cars): whether there was room. */
    keep: () => boolean;
}

export class DetailPanel extends PIXI.Container {
    private readonly back = new PIXI.Container();
    private readonly swatches: { color: number; root: PIXI.Container; ring: PIXI.Sprite; star: PIXI.Sprite }[] = [];
    private readonly shapesRow = new PIXI.Container();
    private readonly shapes: { root: PIXI.Container; lit: PIXI.Sprite }[] = [];
    private readonly stripes = new Map<Stripe, PIXI.Sprite>();
    private readonly editRow = new PIXI.Container();
    /** The paint gun's brushes (over the colours, with the gun in hand): precise and wide; the one in hand lit. */
    private readonly brushRow = new PIXI.Container();
    private readonly brushLit: PIXI.Sprite[] = [];
    /** Keep this car (My Cars): a heart, beside the panel's top row; a tick on it when it's kept. */
    private readonly keepButton = new PIXI.Container();
    private readonly keptTick: PIXI.Sprite;
    private mode: 'paint' | 'detail' = 'paint';
    private editing = false;
    private color = PAINTS[0];
    private shape = 0;

    public constructor(private readonly handlers: DetailHandlers) {
        super();
        this.addChild(this.back);
        // The colours.
        const across = PAINTS.length * SWATCH.size + (PAINTS.length - 1) * SWATCH.gap;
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
            root.position.set(-across / 2 + SWATCH.size / 2 + k * (SWATCH.size + SWATCH.gap), 0);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                this.setColor(color);
                this.handlers.color(color);
            });
            this.addChild(root);
            this.swatches.push({ color, root, ring, star });
        });
        // What to put on.
        const items: { draw: (g: PIXI.Graphics) => void; act: () => void; shape?: number; stripe?: Stripe }[] = [
            ...DECALS.map((_, kind) => ({ draw: (g: PIXI.Graphics) => drawShape(g, kind), act: () => this.pickShape(kind), shape: kind })),
            { draw: (g) => drawStripe(g, 'racing'), act: () => this.handlers.stripe('racing'), stripe: 'racing' as Stripe },
            { draw: (g) => drawStripe(g, 'side'), act: () => this.handlers.stripe('side'), stripe: 'side' as Stripe },
            { draw: drawUndo, act: () => this.handlers.undo() },
        ];
        const shapesAcross = items.length * SHAPE.size + (items.length - 1) * SHAPE.gap;
        items.forEach((item, k) => {
            const root = new PIXI.Container();
            const lit = baked(new PIXI.Graphics().lineStyle(4, 0xffd23c).beginFill(0xffd23c, 0.18).drawRoundedRect(-SHAPE.size / 2, -SHAPE.size / 2, SHAPE.size, SHAPE.size, 12).endFill());
            lit.visible = false;
            const pad = baked(new PIXI.Graphics().beginFill(0x1c3a5a).drawRoundedRect(-SHAPE.size / 2 + 3, -SHAPE.size / 2 + 3, SHAPE.size - 6, SHAPE.size - 6, 10).endFill());
            const drawing = new PIXI.Graphics();
            item.draw(drawing);
            const icon = baked(drawing);
            root.addChild(lit, pad, icon);
            root.position.set(-shapesAcross / 2 + SHAPE.size / 2 + k * (SHAPE.size + SHAPE.gap), 0);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            root.on('pointerdown', () => {
                pop(root);
                item.act();
            });
            this.shapesRow.addChild(root);
            if (item.shape !== undefined) this.shapes.push({ root, lit });
            if (item.stripe) this.stripes.set(item.stripe, lit);
        });
        this.addChild(this.shapesRow);
        // Changing a picked detail.
        const edits: { draw: (g: PIXI.Graphics) => void; act: () => void; color?: number }[] = [
            { draw: (g) => void g.addChild(icon('rotate_left', 40)), act: () => this.handlers.turn(-1) },
            { draw: (g) => void g.addChild(icon('rotate_right', 40)), act: () => this.handlers.turn(1) },
            { draw: (g) => drawSize(g, -1), act: () => this.handlers.size(-1) },
            { draw: (g) => drawSize(g, 1), act: () => this.handlers.size(1) },
            { draw: drawBin, act: () => this.handlers.remove(), color: 0x8a1f1f },
            { draw: drawTick, act: () => this.handlers.done(), color: 0x1f7a2f },
        ];
        const editsAcross = edits.length * SHAPE.size + (edits.length - 1) * SHAPE.gap;
        edits.forEach((item, k) => {
            const root = new PIXI.Container();
            const pad = baked(new PIXI.Graphics().beginFill(item.color ?? 0x1c3a5a).drawRoundedRect(-SHAPE.size / 2 + 3, -SHAPE.size / 2 + 3, SHAPE.size - 6, SHAPE.size - 6, 10).endFill());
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
        // The brushes: a small dot (precise) and a big one (wide).
        [0, 1].forEach((kind) => {
            const root = new PIXI.Container();
            const lit = baked(new PIXI.Graphics().lineStyle(4, 0xffd23c).beginFill(0xffd23c, 0.18).drawRoundedRect(-SHAPE.size / 2, -SHAPE.size / 2, SHAPE.size, SHAPE.size, 12).endFill());
            const pad = baked(new PIXI.Graphics().beginFill(0x1c3a5a).drawRoundedRect(-SHAPE.size / 2 + 3, -SHAPE.size / 2 + 3, SHAPE.size - 6, SHAPE.size - 6, 10).endFill());
            const dot = baked(new PIXI.Graphics().beginFill(0xffffff).drawCircle(0, 0, kind === 0 ? 5 : 16).endFill());
            root.addChild(lit, pad, dot);
            root.x = (kind - 0.5) * (SHAPE.size + SHAPE.gap);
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
        // Keep it: a white heart on green.
        const keepPad = baked(new PIXI.Graphics().lineStyle(4, 0x0a2a4a).beginFill(0x2fb350).drawRoundedRect(-SHAPE.size / 2, -SHAPE.size / 2, SHAPE.size, SHAPE.size, 14).endFill());
        const heartDrawing = new PIXI.Graphics().beginFill(0xffffff);
        heart(heartDrawing, 0, 2, 17);
        const heartIcon = baked(heartDrawing.endFill());
        const tickDrawing = new PIXI.Graphics().lineStyle(4, 0x0a2a4a).beginFill(0xffd23c).drawCircle(0, 0, 13).endFill();
        tickDrawing.lineStyle(4, 0x0a2a4a, 1, 0.5).moveTo(-6, 0).lineTo(-1, 5).lineTo(7, -5);
        this.keptTick = baked(tickDrawing);
        this.keptTick.position.set(SHAPE.size / 2 - 4, -SHAPE.size / 2 + 4);
        this.keptTick.visible = false;
        this.keepButton.addChild(keepPad, heartIcon, this.keptTick);
        this.keepButton.eventMode = 'static';
        this.keepButton.cursor = 'pointer';
        this.keepButton.on('pointerdown', () => {
            gsap.killTweensOf(this.keepButton);
            gsap.killTweensOf(this.keepButton.scale);
            if (this.handlers.keep()) {
                pop(this.keepButton);
                this.keptTick.visible = true;
                gsap.fromTo(this.keptTick.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
            } else {
                // No room: a shake.
                const x = this.keepButton.x;
                gsap.fromTo(this.keepButton, { x: x - 8 }, { x, duration: 0.4, ease: 'elastic.out(1.2, 0.3)' });
            }
        });
        this.addChild(this.keepButton);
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
        const swatchesAcross = PAINTS.length * SWATCH.size + (PAINTS.length - 1) * SWATCH.gap;
        const width = Math.max(swatchesAcross, this.shapesRow.width) + PANEL.pad * 2;
        // (Two rows either way: the colours at the foot; over them the shapes (detail) or the brushes (paint).)
        const rows = SWATCH.size + PANEL.rowGap + SHAPE.size;
        const height = rows + PANEL.pad * 2;
        for (const swatch of this.swatches) swatch.root.y = height / 2 - PANEL.pad - SWATCH.size / 2;
        this.shapesRow.y = this.editRow.y = this.brushRow.y = -height / 2 + PANEL.pad + SHAPE.size / 2;
        this.back.removeChildren().forEach((child) => child.destroy());
        this.back.addChild(slice('panel', width, height));
        this.keepButton.position.set(width / 2 + 10 + SHAPE.size / 2, this.brushRow.y);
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

    /** A new car in: not kept yet (no tick). */
    public resetKept(): void {
        this.keptTick.visible = false;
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

    private pickShape(kind: number): void {
        this.shape = kind;
        this.shapes.forEach((shape, k) => (shape.lit.visible = k === kind));
        this.handlers.shape(kind);
    }

    public override destroy(): void {
        for (const swatch of this.swatches) gsap.killTweensOf(swatch.root.scale);
        for (const child of this.shapesRow.children) gsap.killTweensOf(child.scale);
        for (const child of this.editRow.children) gsap.killTweensOf(child.scale);
        gsap.killTweensOf(this.editRow.scale);
        gsap.killTweensOf(this.keepButton);
        gsap.killTweensOf(this.keepButton.scale);
        gsap.killTweensOf(this.keptTick.scale);
        super.destroy({ children: true });
    }
}

function pop(target: PIXI.Container): void {
    gsap.fromTo(target.scale, { x: 0.85, y: 0.85 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
}

/** A heart, `r` across its top lobes' width / 2, its point down (y up the screen's down). */
function heart(g: PIXI.Graphics, x: number, y: number, r: number): void {
    const lobe = r * 0.52;
    g.drawCircle(x - lobe, y - r * 0.3, lobe);
    g.drawCircle(x + lobe, y - r * 0.3, lobe);
    g.drawPolygon([x - r * 1.02, y - r * 0.18, x + r * 1.02, y - r * 0.18, x, y + r * 0.95]);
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
function drawShape(g: PIXI.Graphics, kind: number): void {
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
function drawStripe(g: PIXI.Graphics, kind: Stripe): void {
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
function drawSize(g: PIXI.Graphics, dir: -1 | 1): void {
    g.lineStyle(3, 0xffffff, 0.6).drawRect(-17, -17, 34, 34).lineStyle(0).beginFill(0xffffff);
    const half = dir < 0 ? 6 : 13;
    g.drawRect(-half, -half, half * 2, half * 2).endFill();
}

/** Take it off: a bin. */
function drawBin(g: PIXI.Graphics): void {
    g.beginFill(0xffffff).drawRoundedRect(-11, -8, 22, 24, 3).drawRect(-15, -14, 30, 4).drawRect(-5, -18, 10, 4).endFill();
    g.beginFill(0x8a1f1f).drawRect(-6, -3, 3, 15).drawRect(3, -3, 3, 15).endFill();
}

/** Done: a tick. */
function drawTick(g: PIXI.Graphics): void {
    g.lineStyle(7, 0xffffff).moveTo(-13, 1).lineTo(-4, 10).lineTo(14, -10);
}

/** Undo: an arrow curling back. */
function drawUndo(g: PIXI.Graphics): void {
    g.lineStyle(5, 0xffffff).arc(2, 2, 12, Math.PI * 1.1, Math.PI * 2.4).lineStyle(0);
    g.beginFill(0xffffff).drawPolygon([-16, -6, -4, -2, -14, 6]).endFill();
}
