// BakedIcon.ts
//
// An icon shown much smaller than its art (a 256 px video icon on a 34 px badge): shrunk on the GPU in one go it comes out
// crunchy (no mipmaps, every few pixels skipped). Here it's shrunk once on a canvas, halving step by step (each step
// smooth), to a small copy at twice the size it's shown at, mipmapped for whatever the HUD's scale does after. One per
// art and size.
//
//     bakedIcon('ItemIcon_Video', 34)        // an atlas frame
//     bakedIcon(texture, 20)                 // or a texture (a url's: it bakes once loaded)

import * as PIXI from 'pixi.js';

/** The copy's pixels per shown pixel. */
const RESOLUTION = 2;
const baked = new Map<string, Promise<PIXI.Texture>>();

/** Mipmaps on a texture's base (smooth when it's drawn smaller than it is); WebGL 2 makes them for any size. */
export function smoothDownscale(texture: PIXI.Texture): PIXI.Texture {
    const base = texture.baseTexture;
    if (base.mipmap !== PIXI.MIPMAP_MODES.ON) {
        base.mipmap = PIXI.MIPMAP_MODES.ON;
        base.update();
    }
    return texture;
}

function loaded(texture: PIXI.Texture): Promise<PIXI.Texture> {
    if (texture.baseTexture.valid) return Promise.resolve(texture);
    return new Promise((resolve) => texture.baseTexture.once('loaded', () => resolve(texture)));
}

/** The art of `texture` (its frame in its atlas) shrunk smoothly to `pixels` across its longer side. */
function bake(texture: PIXI.Texture, pixels: number): PIXI.Texture {
    const source = (texture.baseTexture.resource as { source?: CanvasImageSource } | undefined)?.source;
    const { frame } = texture;
    // (A rotated atlas frame, or no image to read: as it is.)
    if (!source || texture.rotate) return texture;
    const longer = Math.max(frame.width, frame.height, 1);
    let width = frame.width;
    let height = frame.height;
    let canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(source, frame.x, frame.y, frame.width, frame.height, 0, 0, width, height);
    const goal = Math.max(1, pixels / longer);
    let scale = 1;
    while (scale * 0.5 > goal) {
        scale *= 0.5;
        canvas = step(canvas, Math.max(1, Math.round(frame.width * scale)), Math.max(1, Math.round(frame.height * scale)));
    }
    width = Math.max(1, Math.round(frame.width * Math.min(1, goal)));
    height = Math.max(1, Math.round(frame.height * Math.min(1, goal)));
    canvas = step(canvas, width, height);
    return smoothDownscale(PIXI.Texture.from(canvas));
}

function step(from: HTMLCanvasElement, width: number, height: number): HTMLCanvasElement {
    const to = document.createElement('canvas');
    to.width = width;
    to.height = height;
    const context = to.getContext('2d')!;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(from, 0, 0, width, height);
    return to;
}

/** The texture, baked down for showing `size` px across (once loaded). */
export function bakedTexture(art: PIXI.Texture | string, size: number): Promise<PIXI.Texture> {
    const texture = typeof art === 'string' ? PIXI.Texture.from(art) : art;
    const pixels = Math.ceil(size * RESOLUTION);
    const key = `${texture.baseTexture.uid}:${texture.frame.x},${texture.frame.y},${texture.frame.width},${texture.frame.height}@${pixels}`;
    let made = baked.get(key);
    if (!made) {
        made = loaded(texture).then((ready) => bake(ready, pixels));
        baked.set(key, made);
    }
    return made;
}

/**
 * A centred sprite of the art, `size` px across its longer side, from its baked-down copy. `shown`: how big it really ends up
 * on screen, when that's not `size` (inside something scaled: the little wheel's pockets).
 */
export function bakedIcon(art: PIXI.Texture | string, size: number, shown = size): PIXI.Sprite {
    const texture = typeof art === 'string' ? PIXI.Texture.from(art) : art;
    // (Not loaded yet: nothing, rather than its 1 px placeholder blown up.)
    const sprite = new PIXI.Sprite(texture.baseTexture.valid ? texture : PIXI.Texture.EMPTY);
    sprite.anchor.set(0.5);
    const fit = () => sprite.scale.set(size / Math.max(1, sprite.texture.width, sprite.texture.height));
    fit();
    void bakedTexture(texture, shown).then((small) => {
        if (sprite.destroyed) return;
        sprite.texture = small;
        fit();
    });
    return sprite;
}
