// RingGauge.ts
//
// A round gauge (the nitro's charge round its button, the magnet's time round its badge): a ring of segments, each a
// sprite of one arc drawn smooth on a canvas (made once a size, shared), turned round the circle; lit (tinted) as far as
// it's full, clockwise from the top, the rest dark. Nothing's redrawn: a change only tints the segments that changed.
// And a soft round glow, the same way (a canvas's radial gradient).

import * as PIXI from 'pixi.js';

const RES = 2;
const arcs = new Map<string, PIXI.Texture>();
const glows = new Map<number, PIXI.Texture>();

/** One segment: an arc `radius` out, `width` thick, a share of the circle less a gap (white: tinted), smooth. */
function arcTexture(radius: number, width: number, segments: number, gap: number): PIXI.Texture {
    const key = `${radius}:${width}:${segments}:${gap}`;
    const have = arcs.get(key);
    if (have) return have;
    const size = Math.ceil((radius + width) * 2 * RES);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    g.scale(RES, RES);
    const middle = size / RES / 2;
    const span = (Math.PI * 2) / segments;
    // (The gap's half each side, as an angle at the ring's middle.)
    const trim = gap / 2 / radius;
    g.strokeStyle = '#ffffff';
    g.lineWidth = width;
    g.lineCap = 'butt';
    g.beginPath();
    g.arc(middle, middle, radius, -Math.PI / 2 - span / 2 + trim, -Math.PI / 2 + span / 2 - trim);
    g.stroke();
    const texture = PIXI.Texture.from(canvas);
    arcs.set(key, texture);
    return texture;
}

/** A soft round glow `radius` across, white (tinted), fading out. */
export function glowSprite(radius: number): PIXI.Sprite {
    let texture = glows.get(radius);
    if (!texture) {
        const size = Math.ceil(radius * 2 * RES);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const g = canvas.getContext('2d')!;
        const fill = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        fill.addColorStop(0, 'rgba(255,255,255,0.9)');
        fill.addColorStop(0.55, 'rgba(255,255,255,0.45)');
        fill.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = fill;
        g.fillRect(0, 0, size, size);
        texture = PIXI.Texture.from(canvas);
        glows.set(radius, texture);
    }
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(1 / RES);
    return sprite;
}

export class RingGauge extends PIXI.Container {
    private readonly segments: PIXI.Sprite[] = [];
    private lit = -1;
    private color = -1;

    /** A ring `radius` out (its middle line), `width` thick, of `count` segments, `gap` apart; lit `lit` (one colour, or along these), dark `dark`. */
    public constructor(radius: number, width: number, count: number, gap: number, private readonly colors: number[], private readonly dark: number) {
        super();
        const texture = arcTexture(radius, width, count, gap);
        for (let k = 0; k < count; k++) {
            const segment = new PIXI.Sprite(texture);
            segment.anchor.set(0.5);
            segment.scale.set(1 / RES);
            segment.rotation = ((Math.PI * 2) / count) * k;
            segment.tint = dark;
            this.addChild(segment);
            this.segments.push(segment);
        }
    }

    /** How full (0 to 1: its segments lit clockwise from the top); `bright`: all lit ones this colour instead (full, burning). */
    public set(share: number, bright?: number): void {
        const count = this.segments.length;
        const lit = Math.ceil(Math.max(0, Math.min(1, share)) * count - 0.001);
        const color = bright ?? -1;
        if (lit === this.lit && color === this.color) return;
        this.lit = lit;
        this.color = color;
        this.segments.forEach((segment, k) => {
            if (k >= lit) segment.tint = this.dark;
            else if (bright !== undefined) segment.tint = bright;
            else segment.tint = this.colors.length > 1 ? this.colors[Math.min(this.colors.length - 1, Math.floor((k / count) * this.colors.length))] : this.colors[0];
        });
    }
}
