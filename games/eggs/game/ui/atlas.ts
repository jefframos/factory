// atlas.ts: eggs' own UI atlas (assets/ui/eggs.webp, built by tools/build-assets.mjs from library3d/2d's Layer Lab
// sprites), read the same way the character package reads its atlases. Frames by file name: 'ItemIcon_Shop'...

import * as PIXI from 'pixi.js';

const atlasUrls = import.meta.glob<string>('../../assets/ui/*.webp.json', { eager: true, query: '?url', import: 'default' });
const imageUrls = import.meta.glob<string>('../../assets/ui/*.webp', { eager: true, query: '?url', import: 'default' });

interface Atlas {
    frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; rotated?: boolean; trimmed?: boolean }>;
    meta: { image: string };
}

export async function loadEggsAtlas(): Promise<Record<string, PIXI.Texture>> {
    const pages = Object.entries(atlasUrls);
    if (!pages.length) throw new Error('Eggs UI atlas is missing. Run npm --prefix games/eggs run assets');
    const output: Record<string, PIXI.Texture> = {};
    for (const [path, url] of pages) {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`UI atlas request failed (${response.status})`);
        const atlas: Atlas = await response.json();
        const imagePath = path.slice(0, path.lastIndexOf('/') + 1) + atlas.meta.image;
        const imageUrl = imageUrls[imagePath];
        if (!imageUrl) throw new Error(`Missing atlas page: ${atlas.meta.image}`);
        const image = new Image();
        image.src = imageUrl;
        await image.decode();
        const base = PIXI.BaseTexture.from(image);
        for (const [name, entry] of Object.entries(atlas.frames)) {
            if (entry.rotated || entry.trimmed) throw new Error(`UI frames must be untrimmed and unrotated: ${name}`);
            const { x, y, w, h } = entry.frame;
            output[name] = new PIXI.Texture(base, new PIXI.Rectangle(x, y, w, h));
        }
    }
    return output;
}
