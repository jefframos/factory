import { AssetPack } from '@assetpack/core';
import { pixiPipes } from '@assetpack/core/pixi';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, unlink } from 'node:fs/promises';
import { globSync } from 'glob';
import sharp from 'sharp';
import './build-wardrobe-icons.mjs';
import './build-economy-images.mjs';

// Same AssetPack pipeline as the factory image command, scoped to this copyable package, never .env.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = resolve(root, 'raw-assets/images');
const ui = resolve(raw, 'customization{tps}');
await mkdir(ui, { recursive: true });
const patterns = {
    stars: '<path d="M32 13L36 27L50 31L36 35L32 49L28 35L14 31L28 27Z M94 80L97 91L108 94L97 97L94 108L91 97L80 94L91 91Z" fill="white"/><circle cx="92" cy="27" r="3" fill="white"/><circle cx="26" cy="92" r="3" fill="white"/>',
    diamonds: '<path d="M32 8L56 32L32 56L8 32Z M96 72L120 96L96 120L72 96Z" fill="white"/>',
    dots: '<circle cx="32" cy="32" r="10" fill="white"/><circle cx="96" cy="96" r="10" fill="white"/>',
};
for (const [name, content] of Object.entries(patterns)) {
    await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128">${content}</svg>`))
        .png().toFile(resolve(ui, `Pattern_${name}.png`));
}
const compression = { jpg: false, png: false, webp: { quality: 85, alphaQuality: 100 }, avif: false };
for (const [entry, output] of [
    [raw, resolve(root, 'customization/assets/images')],
    [resolve(root, 'raw-assets/non-preload'), resolve(root, 'customization/assets/non-preload')],
]) {
    await mkdir(entry, { recursive: true });
    const pack = new AssetPack({
        entry, output,
        pipes: pixiPipes({
            cacheBust: false, resolutions: { default: 1 },
            formats: [{ identifier: 'webp', encoder: 'webp' }],
            compression,
            texturePacker: {
                texturePacker: {
                    nameStyle: 'short', removeFileExtension: true, allowTrim: false, allowRotation: false, padding: 4,
                },
                formats: [{ identifier: 'webp', encoder: 'webp' }], compression,
            },
        }),
    });
    await pack.run();
    for (const png of globSync('**/*.png', { cwd: output, absolute: true })) await unlink(png);
}
console.log('Customization UI atlas and on-demand images built inside customization/assets.');
