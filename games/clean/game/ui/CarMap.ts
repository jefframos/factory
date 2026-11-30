// CarMap.ts
//
// The car seen from above, without a word (top right): its front (pointed at by a little arrow), back, sides, top, and its
// four wheels, each coloured by how clean it is (mud brown to clean blue, green and flashing once it's done). The part with
// most left to do pulses yellow round its edge; tapping a part takes the camera to it, so what's been missed can be found.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { PARTS } from '../car/DirtyCar';

/** Each part's shape on the map (its middle and size; the front's up). */
const SHAPES: Record<(typeof PARTS)[number], { x: number; y: number; w: number; h: number; r: number }> = {
    front: { x: 0, y: -66, w: 84, h: 40, r: 18 },
    back: { x: 0, y: 66, w: 84, h: 40, r: 18 },
    left: { x: -33, y: 0, w: 18, h: 88, r: 7 },
    right: { x: 33, y: 0, w: 18, h: 88, r: 7 },
    top: { x: 0, y: 0, w: 44, h: 88, r: 10 },
    wheelFL: { x: -50, y: -50, w: 14, h: 30, r: 6 },
    wheelFR: { x: 50, y: -50, w: 14, h: 30, r: 6 },
    wheelBL: { x: -50, y: 50, w: 14, h: 30, r: 6 },
    wheelBR: { x: 50, y: 50, w: 14, h: 30, r: 6 },
};
const COLOR = { dirty: 0x7a5634, clean: 0xcfe9ff, done: 0x5cf03c, none: 0x56606c, edge: 0x0a2a4a, lit: 0xffd23c };
/** How big it is (its box). */
export const MAP = { width: 150, height: 210 };

interface Piece {
    shape: PIXI.Graphics;
    flash: PIXI.Graphics;
    shown: number;
    done: boolean;
}

export class CarMap extends PIXI.Container {
    private readonly pieces: Piece[] = [];
    private readonly ring = new PIXI.Graphics();
    private lit = -1;
    private time = 0;

    /** `onPick`: a part tapped (its number in PARTS). */
    public constructor(private readonly onPick: (part: number) => void) {
        super();
        const back = new PIXI.Graphics().beginFill(0x0a2a4a, 0.62).drawRoundedRect(-MAP.width / 2, -MAP.height / 2, MAP.width, MAP.height, 18).endFill();
        // The front: an arrow above it.
        back.beginFill(0xbfeaff, 0.8).drawPolygon([0, -MAP.height / 2 + 4, 9, -MAP.height / 2 + 14, -9, -MAP.height / 2 + 14]).endFill();
        this.addChild(back);
        PARTS.forEach((name, k) => {
            const s = SHAPES[name];
            const shape = new PIXI.Graphics();
            shape.position.set(s.x, s.y);
            const flash = new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(-s.w / 2, -s.h / 2, s.w, s.h, s.r).endFill();
            flash.alpha = 0;
            shape.addChild(flash);
            shape.eventMode = 'static';
            shape.cursor = 'pointer';
            // (A little more room to tap than it shows.)
            shape.hitArea = new PIXI.Rectangle(-s.w / 2 - 4, -s.h / 2 - 4, s.w + 8, s.h + 8);
            shape.on('pointerdown', () => this.onPick(k));
            this.addChild(shape);
            this.pieces.push({ shape, flash, shown: -2, done: false });
        });
        this.addChild(this.ring);
    }

    /** A new car: every part as it is (`has`: whether there's anything on it). */
    public reset(): void {
        for (const piece of this.pieces) {
            piece.shown = -2;
            piece.done = false;
            gsap.killTweensOf([piece.flash, piece.shape.scale]);
            piece.flash.alpha = 0;
            piece.shape.scale.set(1);
        }
        this.lit = -1;
        this.ring.clear();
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
            const s = SHAPES[PARTS[k]];
            const color = !there ? COLOR.none : finished ? COLOR.done : mix(COLOR.dirty, COLOR.clean, Math.min(1, share / done));
            piece.shape.clear().lineStyle(3, COLOR.edge).beginFill(color, there ? 1 : 0.4).drawRoundedRect(-s.w / 2, -s.h / 2, s.w, s.h, s.r).endFill();
        });
        if (worst !== this.lit) {
            this.lit = worst;
            this.ring.clear();
            if (worst >= 0) {
                const s = SHAPES[PARTS[worst]];
                this.ring.lineStyle(4, COLOR.lit).drawRoundedRect(s.x - s.w / 2 - 4, s.y - s.h / 2 - 4, s.w + 8, s.h + 8, s.r + 4);
            }
        }
        this.ring.alpha = 0.55 + Math.sin(this.time * 6) * 0.45;
    }

    /** A part's done: it flashes white and pops. */
    public flash(part: number): void {
        const piece = this.pieces[part];
        if (!piece) return;
        gsap.killTweensOf([piece.flash, piece.shape.scale]);
        gsap.fromTo(piece.flash, { alpha: 1 }, { alpha: 0, duration: 0.7, ease: 'power2.out' });
        gsap.fromTo(piece.shape.scale, { x: 1.35, y: 1.35 }, { x: 1, y: 1, duration: 0.6, ease: 'elastic.out(1.1, 0.45)' });
    }

    public override destroy(): void {
        for (const piece of this.pieces) gsap.killTweensOf([piece.flash, piece.shape.scale]);
        super.destroy({ children: true });
    }
}

/** Between two colours. */
function mix(a: number, b: number, t: number): number {
    const ch = (c: number, s: number) => (c >> s) & 255;
    const m = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t) << s;
    return m(16) | m(8) | m(0);
}
