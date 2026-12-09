import * as PIXI from 'pixi.js';
import fontUrl from './assets/fonts/Baloo2-ExtraBold.woff2?url';

const atlasUrls = import.meta.glob<string>('./assets/images/**/*.webp.json', { eager: true, query: '?url', import: 'default' });
const imageUrls = import.meta.glob<string>('./assets/images/**/*.webp', { eager: true, query: '?url', import: 'default' });
const thumbnails = import.meta.glob<string>('./assets/non-preload/**/*.webp', { eager: true, query: '?url', import: 'default' });

interface Atlas {
    frames: Record<string, { frame: { x: number; y: number; w: number; h: number }; rotated?: boolean; trimmed?: boolean }>;
    meta: { image: string };
}
let loading: Promise<Record<string, PIXI.Texture>> | undefined;
let controlsLoading: Promise<Record<string, PIXI.Texture>> | undefined;
let economyLoading: Promise<Record<string, PIXI.Texture>> | undefined;
let fontLoading: Promise<void> | undefined;

/** URL lookup does not fetch the image; only visible PIXI cards request their textures. */
export function thumbnailUrl(key: string): string | undefined {
    return thumbnails[`./assets/non-preload/${key}.webp`];
}

export async function loadImageTexture(url: string): Promise<PIXI.Texture> {
    const image = new Image();
    image.src = url;
    await image.decode();
    return PIXI.Texture.from(image);
}

export function loadUiAtlas(): Promise<Record<string, PIXI.Texture>> {
    loading ??= load('customization').catch((error: unknown) => { loading = undefined; throw error; });
    return loading;
}

export function loadControlsAtlas(): Promise<Record<string, PIXI.Texture>> {
    controlsLoading ??= load('controls').catch((error: unknown) => { controlsLoading = undefined; throw error; });
    return controlsLoading;
}

export function loadEconomyAtlas(): Promise<Record<string, PIXI.Texture>> {
    economyLoading ??= load('economy').catch((error: unknown) => { economyLoading = undefined; throw error; });
    return economyLoading;
}

async function loadFont(): Promise<void> {
    const font = await new FontFace('CharacterWardrobe', `url("${fontUrl}")`).load();
    document.fonts.add(font);
}

async function load(bundle: 'customization' | 'controls' | 'economy'): Promise<Record<string, PIXI.Texture>> {
    const pages = Object.entries(atlasUrls).filter(([path]) => path.startsWith(`./assets/images/${bundle}.`));
    if (!pages.length) throw new Error(`${bundle} UI atlas is missing. Run npm --prefix games\\character run image`);
    fontLoading ??= loadFont().catch((error: unknown) => { fontLoading = undefined; throw error; });
    await fontLoading;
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
        for (const [name, entry] of Object.entries(atlas.frames)) {
            if (entry.rotated || entry.trimmed) throw new Error(`UI frames must be untrimmed and unrotated: ${name}`);
            const { x, y, w, h } = entry.frame;
            output[name] = new PIXI.Texture(PIXI.BaseTexture.from(image), new PIXI.Rectangle(x, y, w, h));
        }
    }
    return output;
}
