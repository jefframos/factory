// shrink-textures.mjs
//
// Caps the textures of published models at `maxTextureSize` pixels (the longer side), so a model pack that embeds
// a big texture in every file (e.g. one 1024x1024 colour-gradient atlas inside each furniture GLB) doesn't make the
// game download it at full size over and over. Runs on the PUBLISHED copies (public/<game>/models) after
// build-models.mjs copies them, so the raw assets stay untouched.
//
// Runs at the end of every model build (`npm run models` / `models:compress`, `watch:models`, `all`; not
// `models:uncompress`), on models imported in the editor, and on its own with `node tools/models/shrink-textures.mjs`.
// Defaults to a 512px cap (only bigger textures change); a game sets its own in
// games/<game>/raw-assets/models-optimize.json, e.g. { "maxTextureSize": 256, "jpegQuality": 85 }, or turns it off
// with { "enabled": false }.
// - .glb: every embedded image larger than the cap is resized (keeping its aspect); an image without alpha is
//   re-encoded as JPEG (`jpegQuality`), one with alpha stays PNG (palette-quantised).
// - Loose .png / .jpg next to .gltf models: resized in place, same format and name (the .gltf points at them).
// Images already within the cap are left as they are.
// - WebP (`webp`, on by default): every embedded PNG / JPEG becomes WebP (EXT_texture_webp, three.js reads it as is),
//   lossless up to 256 px (palette and swatch textures keep their exact colours), lossy (`jpegQuality`) above, alpha
//   kept. Only when it's smaller.
// - `meshopt` (on by default; `meshoptLossless` too unless a game's file turns meshopt on itself): each .glb's geometry is also quantised gently (16-bit positions, 12-bit
//   normals, 14-bit UVs: no visible change, nothing simplified) and meshopt-compressed (EXT_meshopt_compression).
//   The game's loaders decode it (core/three/GLTFLoaders.ts; the editors' gltf.js). A file already compressed
//   is left alone, so re-running the step changes nothing. (.gltf models stay as they are.)
//   `meshoptLossless: true` with it: no quantising and no lossy filters, the vertices exactly as they were (only
//   packed): for a game that works on its meshes' vertices (the race paints its cars over theirs).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

// (meshopt and WebP on for every game: compression is not optional. Lossless geometry by default: nothing a game reads
// off its meshes changes; a game's own models-optimize.json can ask for the smaller, quantised kind.)
const DEFAULTS = { maxTextureSize: 512, jpegQuality: 85, fbxToGlb: false, fbxDropAttributes: ['color'], meshopt: true, meshoptLossless: true, webp: true };
/** Gentle quantisation (bits per component): well under what the eye or the world bend could show. */
const QUANTIZE = { quantizePosition: 16, quantizeNormal: 12, quantizeTexcoord: 14, quantizeColor: 8, quantizeWeight: 8, quantizeGeneric: 12 };

/** The game's settings (raw-assets/models-optimize.json over DEFAULTS), or null when it turned compression off. */
export function loadShrinkOptions(gameRoot) {
    const file = path.resolve(gameRoot, 'raw-assets/models-optimize.json');
    if (!fs.existsSync(file)) return { ...DEFAULTS };
    try {
        const options = JSON.parse(fs.readFileSync(file, 'utf8'));
        if (options.enabled === false) return null;
        // (A game that turned meshopt on itself, before it was the default, chose the quantised kind: kept.)
        const lossless = 'meshopt' in options && !('meshoptLossless' in options) ? { meshoptLossless: false } : {};
        return { ...DEFAULTS, ...lossless, ...options };
    } catch (e) {
        console.warn('⚠️  Could not read raw-assets/models-optimize.json — using the defaults:', e.message);
        return { ...DEFAULTS };
    }
}

/** Resizes one image buffer to fit `max`; returns { data, mimeType } or null when it's already small enough. */
async function shrinkImage(data, max, jpegQuality, keepFormat) {
    const image = sharp(data);
    const meta = await image.metadata();
    if (!meta.width || !meta.height || Math.max(meta.width, meta.height) <= max) return null;
    const resized = image.resize({ width: max, height: max, fit: 'inside' });
    const format = keepFormat ?? (meta.hasAlpha ? 'png' : 'jpeg');
    if (format === 'jpeg') return { data: await resized.jpeg({ quality: jpegQuality, mozjpeg: true }).toBuffer(), mimeType: 'image/jpeg' };
    if (format === 'webp') return { data: await resized.webp({ quality: jpegQuality }).toBuffer(), mimeType: 'image/webp' };
    return { data: await resized.png({ palette: true, compressionLevel: 9 }).toBuffer(), mimeType: 'image/png' };
}

/** One image as WebP (capped at `max`): lossless up to 256 px, else lossy; null when that isn't smaller. */
async function webpImage(data, max, quality) {
    const meta = await sharp(data).metadata();
    if (!meta.width || !meta.height) return null;
    const big = Math.max(meta.width, meta.height) > max;
    // (Already WebP and small enough: left alone, so running again never re-encodes it.)
    if (!big && meta.format === 'webp') return null;
    let image = sharp(data);
    if (big) image = image.resize({ width: max, height: max, fit: 'inside' });
    const side = Math.min(max, Math.max(meta.width, meta.height));
    const out = await image.webp(side <= 256 ? { lossless: true, effort: 6 } : { quality, alphaQuality: 100, effort: 6 }).toBuffer();
    return big || out.length < data.length ? { data: out, mimeType: 'image/webp' } : null;
}

/** Compresses a .glb in place (textures capped and made WebP, geometry meshopt); returns bytes saved. */
export async function shrinkGlb(file, options) {
    const before = fs.statSync(file).size;
    const document = await io.read(file);
    const saved = await shrinkDocument(document, options);
    if (!saved) return 0;
    await io.write(file, document);
    return before - fs.statSync(file).size;
}

/** The same on a .glb in memory (the build's imported models: tools/build/vite-compress-glb.mjs); null when unchanged. */
export async function shrinkGlbBuffer(buffer, options) {
    const document = await io.readBinary(new Uint8Array(buffer));
    if (!await shrinkDocument(document, options)) return null;
    return Buffer.from(await io.writeBinary(document));
}

async function shrinkDocument(document, options) {
    let changed = false;
    for (const texture of document.getRoot().listTextures()) {
        const image = texture.getImage();
        if (!image) continue;
        const mime = texture.getMimeType();
        const shrunk = options.webp && (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp')
            ? await webpImage(Buffer.from(image), options.maxTextureSize, options.jpegQuality)
            : await shrinkImage(Buffer.from(image), options.maxTextureSize, options.jpegQuality);
        if (!shrunk) continue;
        if (shrunk.mimeType === 'image/webp') document.createExtension(EXTTextureWebP).setRequired(true);
        texture.setImage(new Uint8Array(shrunk.data)).setMimeType(shrunk.mimeType);
        // A file name of the old type would mislead the loader.
        if (texture.getURI()) texture.setURI(texture.getURI().replace(/\.[^.]+$/, { 'image/jpeg': '.jpg', 'image/webp': '.webp' }[shrunk.mimeType] ?? '.png'));
        changed = true;
    }
    // (Only with meshes to pack: an animations-only file stays as it is.)
    if (options.meshopt && document.getRoot().listMeshes().length && !document.getRoot().listExtensionsUsed().some((e) => e.extensionName === EXTMeshoptCompression.EXTENSION_NAME)) {
        // (meshoptLossless: the geometry kept exactly as it is, only packed: for a game that reads its meshes, e.g. the
        // race's cars, painted over their own vertices.)
        if (!options.meshoptLossless) await document.transform(quantize(QUANTIZE));
        const method = options.meshoptLossless ? EXTMeshoptCompression.EncoderMethod.QUANTIZE : EXTMeshoptCompression.EncoderMethod.FILTER;
        document.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method });
        changed = true;
    }
    return changed;
}

/** Shrinks a loose image file in place (same name and format); returns bytes saved. */
export async function shrinkImageFile(file, options) {
    const ext = path.extname(file).toLowerCase();
    const format = ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg';
    const before = fs.statSync(file).size;
    const shrunk = await shrinkImage(fs.readFileSync(file), options.maxTextureSize, options.jpegQuality, format);
    if (!shrunk || shrunk.data.length >= before) return 0;
    fs.writeFileSync(file, shrunk.data);
    return before - shrunk.data.length;
}

/** Every .glb and loose texture under `dir` (the published models), shrunk; logs the total saved. */
export async function shrinkModelsFolder(dir, options) {
    let saved = 0;
    let files = 0;
    const walk = async (folder) => {
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
            const full = path.join(folder, entry.name);
            if (entry.isDirectory()) {
                await walk(full);
                continue;
            }
            const ext = path.extname(entry.name).toLowerCase();
            let gain = 0;
            try {
                if (ext === '.glb') gain = await shrinkGlb(full, options);
                else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) gain = await shrinkImageFile(full, options);
            } catch (e) {
                console.warn(`⚠️  Could not shrink ${path.relative(dir, full)}:`, e.message);
            }
            if (gain > 0) {
                saved += gain;
                files++;
            }
        }
    };
    await walk(dir);
    console.log(`🗜️  Textures capped at ${options.maxTextureSize}px${options.webp ? ' (WebP)' : ''}${options.meshopt ? ` + meshopt${options.meshoptLossless ? ' (lossless)' : ''}` : ''}: ${files} file(s), ${(saved / 1048576).toFixed(2)} MB saved`);
}

// Run on its own (node tools/models/shrink-textures.mjs): the current game's published models.
const thisFile = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === thisFile) {
    const dotenv = await import('dotenv');
    // .env picks the game, even over a GAME left set in the terminal (dotenv alone never overrides one).
    process.env.GAME = dotenv.config().parsed?.GAME ?? process.env.GAME;
    const game = process.env.GAME || process.env.GAME_NAME;
    const root = path.resolve(path.dirname(thisFile), '../..');
    const options = loadShrinkOptions(path.resolve(root, `games/${game}`));
    if (!options) console.log(`🗜️  Model compression is off for ${game} (raw-assets/models-optimize.json)`);
    else await shrinkModelsFolder(path.resolve(root, `public/${game}/models`), options);
}
