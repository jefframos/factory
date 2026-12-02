// bakeCache.ts
//
// Drawings baked into textures once and shared: the same shape asked for again (by its key) gets the same texture, never
// drawn or baked again. For the UI's many copies of one shape (a padlock's disc, a ring, a card's frame).

import * as PIXI from 'pixi.js';
import { Game } from 'core/Game';

const cache = new Map<string, { texture: PIXI.Texture; anchor: PIXI.IPointData }>();

/** A sprite of the drawing `draw` makes (baked once for `key`, smoothed, at three times the size), its anchor the drawing's 0, 0. */
export function bakedOnce(key: string, draw: () => PIXI.Container): PIXI.Sprite {
    let made = cache.get(key);
    if (!made) {
        const g = draw();
        const box = g.getLocalBounds().clone().pad(2);
        const texture = Game.renderer.generateTexture(g, { region: box, resolution: 3, multisample: PIXI.MSAA_QUALITY.HIGH });
        made = { texture, anchor: { x: -box.x / box.width, y: -box.y / box.height } };
        cache.set(key, made);
        g.destroy({ children: true });
    }
    const sprite = new PIXI.Sprite(made.texture);
    sprite.anchor.copyFrom(made.anchor);
    return sprite;
}
