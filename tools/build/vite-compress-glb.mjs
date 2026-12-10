// vite-compress-glb.mjs: every .glb a build bundles is compressed on the way out (`npm run build`, `build-all`).
//
// The models a game fetches from public/<game>/models are compressed by `npm run models` (tools/models/build-models.mjs).
// The ones a game imports (`import url from './x.glb?url'`, import.meta.glob: the character package's bodies, hair,
// hats, animals and animations, a game's own) never went through it and shipped raw: uncompressed geometry, PNG
// textures. This does the same to them (tools/models/shrink-textures.mjs): textures as WebP (lossless up to 256 px:
// palette swatches keep their exact colours), capped at 1024 px; geometry meshopt-packed losslessly (the vertices exactly
// as they were: the character package reads its meshes). Every game's loader decodes meshopt (core/three/GLTFLoaders.ts,
// the character package's, eggs' gltf.ts).
//
// Results are cached by content (node_modules/.cache/glb-compress), so only a changed model is compressed again.
// NO_COMPRESS=true turns it off.

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const OPTIONS = { maxTextureSize: 1024, jpegQuality: 85, meshopt: true, meshoptLossless: true, webp: true };
/** Bump when the compression changes, so cached results are made again. */
const VERSION = 'glb-1';

/** @returns {import('vite').Plugin} */
export function compressGlb(root) {
    const cacheDir = path.resolve(root, 'node_modules/.cache/glb-compress');
    return {
        name: 'compress-glb',
        apply: 'build',
        async generateBundle(_, bundle) {
            if (process.env.NO_COMPRESS === 'true') return;
            const assets = Object.values(bundle).filter(a => a.type === 'asset' && a.fileName.toLowerCase().endsWith('.glb'));
            if (!assets.length) return;
            // (Loaded only when there is something to do: sharp and meshoptimizer are heavy.)
            const { shrinkGlbBuffer } = await import(pathToFileURL(path.resolve(root, 'tools/models/shrink-textures.mjs')).href);
            fs.mkdirSync(cacheDir, { recursive: true });
            let before = 0, after = 0, made = 0;
            const work = async (asset) => {
                const source = Buffer.from(asset.source);
                const key = crypto.createHash('sha1').update(VERSION).update(JSON.stringify(OPTIONS)).update(source).digest('hex');
                const cached = path.join(cacheDir, `${key}.glb`);
                let out;
                if (fs.existsSync(cached)) out = fs.readFileSync(cached);
                else {
                    try {
                        out = (await shrinkGlbBuffer(source, OPTIONS)) ?? source;
                    } catch (error) {
                        this.warn(`Could not compress ${asset.fileName}: ${error.message}`);
                        out = source;
                    }
                    // (Never bigger than it was.)
                    if (out.length > source.length) out = source;
                    fs.writeFileSync(cached, out);
                    made++;
                }
                before += source.length;
                after += out.length;
                asset.source = new Uint8Array(out);
            };
            // (A few at a time.)
            const queue = [...assets];
            await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await work(queue.shift()); }));
            const mb = (n) => (n / 1048576).toFixed(2);
            console.log(`\n🗜️  ${assets.length} bundled .glb compressed (${made} new): ${mb(before)} MB → ${mb(after)} MB`);
        },
    };
}
