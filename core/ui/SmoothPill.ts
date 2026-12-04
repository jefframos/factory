// SmoothPill.ts
//
// Pills for small HUD labels (a countdown, a FREE): drawn on a canvas, three times over and mipmapped, a thick edge, so
// they stay smooth at any HUD scale (PIXI.Graphics comes out jagged at these sizes); and the kit's green button
// (Button01_l_Green's nine slices) as one.

import * as PIXI from 'pixi.js';
import { smoothDownscale } from './BakedIcon';

/** The pill's edge (px, at its size): thick enough to stay a clean line when the HUD's scaled down. */
const EDGE = 4.5;

const made = new Map<string, PIXI.Texture>();

/** A rounded pill `width` x `height` (its fill and edge as CSS colours), centred. */
export function smoothPill(width: number, height: number, fill: string, edge: string): PIXI.Sprite {
    const key = `${width}x${height}|${fill}|${edge}`;
    let texture = made.get(key);
    if (!texture) {
        const k = 3;
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil((width + EDGE + 1) * k);
        canvas.height = Math.ceil((height + EDGE + 1) * k);
        const g = canvas.getContext('2d')!;
        g.scale(k, k);
        g.beginPath();
        g.roundRect(EDGE / 2 + 0.5, EDGE / 2 + 0.5, width - 1, height - 1, (height - 1) / 2);
        g.fillStyle = fill;
        g.fill();
        g.lineWidth = EDGE;
        g.strokeStyle = edge;
        g.stroke();
        texture = smoothDownscale(PIXI.Texture.from(canvas));
        made.set(key, texture);
    }
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(1 / 3);
    return sprite;
}

/** The kit's green button (its texture: Button01_l_Green) as a pill `width` x about `height`, centred. */
export function greenPill(texture: PIXI.Texture, width: number, height: number): PIXI.NineSlicePlane {
    const scale = height / 120;
    const green = new PIXI.NineSlicePlane(texture, 36, 42, 37, 70);
    green.width = width / scale;
    green.height = 142;
    green.scale.set(scale);
    green.position.set(-width / 2, (-142 * scale) / 2);
    return green;
}
