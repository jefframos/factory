// SegmentBar.ts
//
// A rating's bar (an arcade racer's: slanted segments, green to red along it), drawn cheap: plain rectangles on textures
// made once a size (kept, shared by every bar that size), the whole bar then skewed (so every edge, every gap and every
// cut-off leans alike):
//  - the track: dark all along (what can never be reached shows it: near black);
//  - the reach: the colours dark, cut off where the car's upgrades can take it;
//  - the lit: the colours bright (a shine along their top), cut off at the rating now;
//  - the next: the bright colours again over the next upgrade's segments, its alpha breathing (the upgrades');
//  - the gaps: one overlay of the gaps between segments, over it all.
// A change of value only moves where the cut-offs are (the textures' frames); nothing's drawn again.

import * as PIXI from 'pixi.js';

/** The segments: how many along the bar, the gap between them, the lean (sideways over the height), their colours along it, the dark reach's brightness, the track's and the unreachable's colours. */
export const SEGMENT_LOOK = { count: 30, gap: 3, slant: 0.35, colors: ['#2fe04a', '#c8e83a', '#ffb02a', '#ff4a3a'], reach: 0.3, track: '#070a12', beyond: '#0b0f18' };

interface Textures {
    track: PIXI.Texture;
    reach: PIXI.Texture;
    lit: PIXI.Texture;
    gaps: PIXI.Texture;
}

const made = new Map<string, Textures>();
/** Pixels per design unit in the textures (sharp scaled up); the track's edge round the segments (design units). */
const RES = 2;
const EDGE = 3;

function canvas(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void): PIXI.Texture {
    const c = document.createElement('canvas');
    c.width = Math.ceil(width * RES);
    c.height = Math.ceil(height * RES);
    const g = c.getContext('2d')!;
    g.scale(RES, RES);
    draw(g);
    return PIXI.Texture.from(c);
}

/** The textures for a bar this size (made once, shared): its segments `w` by `h`, the track's edge round them. */
function texturesFor(w: number, h: number): Textures {
    const key = `${Math.round(w)}x${Math.round(h)}`;
    const have = made.get(key);
    if (have) return have;
    const width = w + EDGE * 2;
    const height = h + EDGE * 2;
    const colours = (g: CanvasRenderingContext2D) => {
        const fill = g.createLinearGradient(EDGE, 0, EDGE + w, 0);
        SEGMENT_LOOK.colors.forEach((color, k) => fill.addColorStop(k / (SEGMENT_LOOK.colors.length - 1), color));
        g.fillStyle = fill;
        g.fillRect(EDGE, EDGE, w, h);
    };
    const textures: Textures = {
        track: canvas(width, height, (g) => {
            g.fillStyle = SEGMENT_LOOK.track;
            g.fillRect(0, 0, width, height);
            g.fillStyle = SEGMENT_LOOK.beyond;
            g.fillRect(EDGE, EDGE, w, h);
        }),
        reach: canvas(width, height, (g) => {
            colours(g);
            g.fillStyle = `rgba(0, 0, 0, ${1 - SEGMENT_LOOK.reach})`;
            g.fillRect(EDGE, EDGE, w, h);
        }),
        lit: canvas(width, height, (g) => {
            colours(g);
            // (A shine along the top.)
            g.fillStyle = 'rgba(255, 255, 255, 0.28)';
            g.fillRect(EDGE, EDGE, w, h * 0.3);
        }),
        gaps: canvas(width, height, (g) => {
            // (The track's colour in the gaps between the segments.)
            g.fillStyle = SEGMENT_LOOK.track;
            const step = w / SEGMENT_LOOK.count;
            for (let k = 1; k < SEGMENT_LOOK.count; k++) g.fillRect(EDGE + k * step - SEGMENT_LOOK.gap / 2, EDGE, SEGMENT_LOOK.gap, h);
        }),
    };
    made.set(key, textures);
    return textures;
}

export class SegmentBar extends PIXI.Container {
    private textures: Textures | null = null;
    /** The bar itself, skewed (the parts on it, upright). */
    private readonly body = new PIXI.Container();
    private readonly track = new PIXI.Sprite();
    private readonly reach = new PIXI.Sprite();
    private readonly lit = new PIXI.Sprite();
    private readonly next = new PIXI.Sprite();
    private readonly gaps = new PIXI.Sprite();
    private w = 0;
    private h = 0;
    private shown = { lit: -1, next: -1, reach: -1 };

    public constructor() {
        super();
        for (const sprite of [this.track, this.reach, this.lit, this.next, this.gaps]) {
            sprite.anchor.set(0, 0.5);
            sprite.scale.set(1 / RES);
        }
        this.body.addChild(this.track, this.reach, this.lit, this.next, this.gaps);
        // (Leaning: its top to the right, round its middle line.)
        this.body.skew.x = -Math.atan(SEGMENT_LOOK.slant);
        this.addChild(this.body);
    }

    /** Its size (design units: as wide as it reaches, leaning and all): its textures for that (made once a size). */
    public setSize(width: number, height: number): void {
        if (Math.round(width) === Math.round(this.w) && Math.round(height) === Math.round(this.h)) return;
        this.w = width;
        this.h = height;
        // (The lean takes this much of its width: the upright bar's that much narrower, moved in by half of it.)
        const lean = height * SEGMENT_LOOK.slant;
        this.textures = texturesFor(width - lean, height);
        this.body.x = lean / 2 - EDGE;
        this.track.texture = this.textures.track;
        this.gaps.texture = this.textures.gaps;
        this.shown = { lit: -1, next: -1, reach: -1 };
    }

    /** How far each part goes, in segments (of SEGMENT_LOOK.count): lit now, the next upgrade's, the most it can reach. */
    public setValues(lit: number, next: number, reach: number): void {
        const t = this.textures;
        if (!t || (lit === this.shown.lit && next === this.shown.next && reach === this.shown.reach)) return;
        this.shown = { lit, next, reach };
        const step = (this.w - this.h * SEGMENT_LOOK.slant) / SEGMENT_LOOK.count;
        // (Where segment `k` ends, in the texture's pixels: the middle of the gap after it; the last, the edge's.)
        const cut = (k: number) => Math.round((k >= SEGMENT_LOOK.count ? EDGE * 2 + SEGMENT_LOOK.count * step : EDGE + k * step) * RES);
        // (A part's texture: its picture cut to this stretch; the one it had let go (its picture's kept: shared).)
        const frame = (sprite: PIXI.Sprite, texture: PIXI.Texture, from: number, to: number) => {
            const old = sprite.texture;
            const right = Math.min(texture.baseTexture.realWidth, to);
            sprite.texture = new PIXI.Texture(texture.baseTexture, new PIXI.Rectangle(from, 0, Math.max(1, right - from), texture.baseTexture.realHeight));
            if (old && old !== PIXI.Texture.EMPTY && old !== texture) old.destroy(false);
        };
        frame(this.reach, t.reach, 0, cut(reach));
        this.reach.visible = reach > 0;
        frame(this.lit, t.lit, 0, cut(lit));
        this.lit.visible = lit > 0;
        frame(this.next, t.lit, cut(lit), cut(next));
        this.next.x = cut(lit) / RES;
        this.next.visible = next > lit;
    }

    /** The next upgrade's segments' brightness (breathing). */
    public setPulse(alpha: number): void {
        this.next.alpha = alpha;
    }
}
