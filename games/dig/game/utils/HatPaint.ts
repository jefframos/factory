// HatPaint.ts
//
// A hat's colour variants (ui/dig.json wardrobe.hats: `model` + `recolor`): the same model, its main colour turned to
// another hue. Only the pixels near the hat's own hue (`from`) turn, so its trim (a gold buckle, white fur, a black
// band) keeps its colours; their brightness and saturation stay, so the shading does too. In game (DigPlayer) and on its
// card (ModelIcons.hatSprite).

import * as THREE from 'three';

/** Turns the hat's hue `from` (degrees) to `to`. */
export interface HatRecolor {
    from: number;
    to: number;
}

/** Pixels within this many degrees of `from` turn fully, fading out to WINDOW.fade; greyer than `grey` (0..1) don't. */
const WINDOW = { full: 30, fade: 48, grey: 0.18 };

const textures = new Map<string, THREE.Texture>();

/** Recolours RGBA pixels in place. */
export function recolorPixels(data: Uint8ClampedArray, { from, to }: HatRecolor): void {
    const shift = (((to - from) % 360) + 360) % 360;
    const color = new THREE.Color();
    const hsl = { h: 0, s: 0, l: 0 };
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i] / 255;
        const g = data[i + 1] / 255;
        const b = data[i + 2] / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max <= 0.06 || (max - min) / max < WINDOW.grey) continue;
        color.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
        color.getHSL(hsl, THREE.LinearSRGBColorSpace);
        const away = Math.abs((((hsl.h * 360 - from) % 360) + 540) % 360 - 180);
        if (away >= WINDOW.fade) continue;
        const weight = away <= WINDOW.full ? 1 : 1 - (away - WINDOW.full) / (WINDOW.fade - WINDOW.full);
        color.setHSL((hsl.h + (shift * weight) / 360) % 1, hsl.s, hsl.l, THREE.LinearSRGBColorSpace);
        data[i] = color.r * 255;
        data[i + 1] = color.g * 255;
        data[i + 2] = color.b * 255;
    }
}

/** The texture recoloured (one per texture and recolour). */
function recolorTexture(texture: THREE.Texture, recolor: HatRecolor): THREE.Texture {
    const key = `${texture.uuid}|${recolor.from}>${recolor.to}`;
    const made = textures.get(key);
    if (made) return made;
    const image = texture.image as CanvasImageSource & { width: number; height: number };
    if (!image?.width) return texture;
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    recolorPixels(pixels.data, recolor);
    context.putImageData(pixels, 0, 0);
    const copy = texture.clone();
    copy.image = canvas;
    copy.needsUpdate = true;
    textures.set(key, copy);
    return copy;
}

/** Recolours a loaded hat: each of its materials copied (the model cache's are shared) with its texture recoloured. */
export function recolorHat(object: THREE.Object3D, recolor: HatRecolor): void {
    object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const materials: THREE.Material[] = Array.isArray(child.material) ? child.material : [child.material];
        const painted = materials.map((material) => {
            const map = (material as THREE.MeshStandardMaterial).map;
            if (!map) return material;
            const copy = material.clone() as THREE.MeshStandardMaterial;
            copy.map = recolorTexture(map, recolor);
            return copy;
        });
        child.material = painted.length === 1 ? painted[0] : painted;
    });
}
