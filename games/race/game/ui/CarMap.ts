// CarMap.ts
//
// The car seen from above (top right, "COVERAGE" on its tab): a little top-down car (its bonnet up, a cabin with its
// windscreens, its sides, its boot, four tyres), each part coloured by how clean it is (mud brown to clean blue, green and
// flashing once it's done). The part with most left to do pulses yellow round its edge; tapping a part takes the camera to
// it, so what's been missed can be found. Every shape's baked smooth (hudArt's baked), and tinted, not redrawn.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { PARTS } from '../car/DirtyCar';
import { baked, foldable, setTabScale, slice, titleTab } from './hudArt';
import { text } from './parts';

/** How far down the car sits in its panel (under the title tab). */
const Y = 14;
/** Each part's outline (the map's own space; the front's up, the car's left on the left). */
const PATHS: Record<(typeof PARTS)[number], (g: PIXI.Graphics) => void> = {
    front: (g) => g.moveTo(-38, -40 + Y).lineTo(-38, -64 + Y).bezierCurveTo(-38, -84 + Y, -21, -91 + Y, 0, -91 + Y).bezierCurveTo(21, -91 + Y, 38, -84 + Y, 38, -64 + Y).lineTo(38, -40 + Y).closePath(),
    back: (g) => g.moveTo(-38, 50 + Y).lineTo(-38, 70 + Y).bezierCurveTo(-38, 86 + Y, -21, 91 + Y, 0, 91 + Y).bezierCurveTo(21, 91 + Y, 38, 86 + Y, 38, 70 + Y).lineTo(38, 50 + Y).closePath(),
    top: (g) => g.drawRoundedRect(-25, -36 + Y, 50, 84, 12),
    left: (g) => g.drawRoundedRect(-38, -36 + Y, 11, 84, 5),
    right: (g) => g.drawRoundedRect(27, -36 + Y, 11, 84, 5),
    wheelFL: (g) => g.drawRoundedRect(-51, -66 + Y, 11, 26, 5),
    wheelFR: (g) => g.drawRoundedRect(40, -66 + Y, 11, 26, 5),
    wheelBL: (g) => g.drawRoundedRect(-51, 48 + Y, 11, 26, 5),
    wheelBR: (g) => g.drawRoundedRect(40, 48 + Y, 11, 26, 5),
};
const COLOR = { dirty: 0x7a5634, clean: 0x40b9ff, done: 0x08b84b, none: 0x56606c, edge: 0x0b1628, lit: 0xffd04b };
/** How big it is (its box). */
export const MAP = { width: 156, height: 236 };

interface Piece {
    root: PIXI.Container;
    fill: PIXI.Sprite;
    flash: PIXI.Container;
    ring: PIXI.Container;
    shown: number;
    done: boolean;
}

export class CarMap extends PIXI.Container {
    private readonly pieces: Piece[] = [];
    private lit = -1;
    private title!: PIXI.Container;
    /** All but the title tab (it folds away). */
    private readonly inner = new PIXI.Container();
    private time = 0;

    /** `onPick`: a part tapped (its number in PARTS). */
    public constructor(private readonly onPick: (part: number) => void) {
        super();
        const back = slice('panel', MAP.width, MAP.height);
        const title = titleTab(140, text('COVERAGE', 22, 0x12263e, 0xfff3b0, 3));
        // (Its right edge on the panel's: the panel's on the screen's right.)
        title.position.set(MAP.width / 2 - 140 / 2 - 6, -MAP.height / 2);
        this.title = title;
        // The body under the parts: their seams.
        const body = baked(new PIXI.Graphics().beginFill(COLOR.edge).drawRoundedRect(-42, -95 + Y, 84, 190, 30).endFill());
        this.inner.addChild(back, body);
        this.addChild(this.inner);
        // The tyres first (the body over their inner edges), then the body's parts.
        const order = [5, 6, 7, 8, 0, 1, 2, 3, 4];
        for (const k of order) {
            const draw = PATHS[PARTS[k]];
            const shape = (fill: number, line = 0, width = 0) => {
                const g = new PIXI.Graphics();
                if (width) g.lineStyle(width, line, 1, 0.5);
                g.beginFill(fill, width ? 0 : 1);
                draw(g);
                return baked(g.endFill());
            };
            const root = new PIXI.Container();
            // (Its own middle: it pops from there.)
            const probe = new PIXI.Graphics().beginFill(0xffffff);
            draw(probe);
            const box = probe.endFill().getLocalBounds().clone();
            probe.destroy();
            const middle = new PIXI.Point(box.x + box.width / 2, box.y + box.height / 2);
            root.pivot.copyFrom(middle);
            root.position.copyFrom(middle);
            const edge = shape(COLOR.edge, COLOR.edge, 3);
            const fill = shape(0xffffff);
            const flash = shape(0xffffff);
            flash.alpha = 0;
            const ring = shape(0, COLOR.lit, 4);
            ring.visible = false;
            root.addChild(edge, fill, flash, ring);
            root.eventMode = 'static';
            root.cursor = 'pointer';
            // (A little more room to tap than it shows.)
            root.hitArea = box.pad(4);
            root.on('pointerdown', () => this.onPick(k));
            this.inner.addChild(root);
            this.pieces[k] = { root, fill, flash, ring, shown: -2, done: false };
        }
        // The windscreens over the cabin (not a part: a darker glass).
        const glass = new PIXI.Graphics().beginFill(COLOR.edge, 0.35);
        glass.drawPolygon([-21, -32 + Y, 21, -32 + Y, 17, -18 + Y, -17, -18 + Y]);
        glass.drawPolygon([-17, 32 + Y, 17, 32 + Y, 21, 44 + Y, -21, 44 + Y]);
        const glassBaked = baked(glass.endFill());
        glassBaked.eventMode = 'none';
        this.inner.addChild(glassBaked);
        this.addChild(title);
        foldable(title, this.inner);
    }

    /**
     * The map drawn at `scale` of its size: its title tab kept at full size (as the other panels' tabs), its right edge on
     * the panel's.
     */
    public fitTitle(scale: number): void {
        const keep = 1 / Math.max(0.01, scale);
        setTabScale(this.title, keep);
        this.title.x = MAP.width / 2 - (140 / 2 + 6) * keep;
    }

    /** A new car: every part as it is. */
    public reset(): void {
        for (const piece of this.pieces) {
            piece.shown = -2;
            piece.done = false;
            gsap.killTweensOf([piece.flash, piece.root.scale]);
            piece.flash.alpha = 0;
            piece.root.scale.set(1);
            piece.ring.visible = false;
        }
        this.lit = -1;
    }

    /** Each part's share done (`progress`), whether there's anything on it (`has`); the one with most left lit up. */
    public update(delta: number, progress: (part: number) => number, has: (part: number) => boolean, doneAt: (part: number) => number): void {
        this.time += delta;
        let worst = -1;
        let least = Infinity;
        this.pieces.forEach((piece, k) => {
            const there = has(k);
            const done = doneAt(k);
            const share = there ? progress(k) : -1;
            const finished = there && share >= done;
            if (there && !finished && share < least) {
                least = share;
                worst = k;
            }
            const shown = there ? Math.floor(share * 50) : -1;
            if (shown === piece.shown && finished === piece.done) return;
            piece.shown = shown;
            piece.done = finished;
            piece.fill.tint = !there ? COLOR.none : finished ? COLOR.done : mix(COLOR.dirty, COLOR.clean, Math.min(1, share / done));
            piece.fill.alpha = there ? 1 : 0.5;
        });
        if (worst !== this.lit) {
            if (this.lit >= 0) this.pieces[this.lit].ring.visible = false;
            this.lit = worst;
            if (worst >= 0) this.pieces[worst].ring.visible = true;
        }
        if (this.lit >= 0) this.pieces[this.lit].ring.alpha = 0.55 + Math.sin(this.time * 6) * 0.45;
    }

    /** A part's done: it flashes white and pops. */
    public flash(part: number): void {
        const piece = this.pieces[part];
        if (!piece) return;
        gsap.killTweensOf([piece.flash, piece.root.scale]);
        gsap.fromTo(piece.flash, { alpha: 1 }, { alpha: 0, duration: 0.7, ease: 'power2.out' });
        gsap.fromTo(piece.root.scale, { x: 1.3, y: 1.3 }, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1.1, 0.45)' });
    }

    public override destroy(): void {
        for (const piece of this.pieces) gsap.killTweensOf([piece.flash, piece.root.scale]);
        super.destroy({ children: true });
    }
}

/** Between two colours. */
function mix(a: number, b: number, t: number): number {
    const ch = (c: number, s: number) => (c >> s) & 255;
    const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s;
    return m(16) | m(8) | m(0);
}
