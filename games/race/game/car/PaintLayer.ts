// PaintLayer.ts
//
// The paint gun's paint, in a texture (so it goes on as finely as the brush, not in the car's points' blocks). Each of the
// car's paint faces gets a patch of its own in one square texture (laid flat, packed in rows: `unwrap`); a spray's dabs
// are drawn into it in that flat space, each texel painted by how near its place on the car is to the dab (and only if
// it faces it). The car's material reads it back. Each patch is drawn a little bigger than its face (its `skirt`), so
// where the car's faces meet there's no seam of bare paint.
//
// Dabs are kept (`Dab`) so a car's paint can be saved and drawn again (`encodeStrokes` / `decodeStrokes`: small).

import * as THREE from 'three';

/**
 * The texture's size (texels a side); the room between patches and how far each is drawn past its face (texels); dabs
 * drawn at once (one draw); the dab's falloff (higher: harder edge).
 */
export const PAINT = { size: 1024, gap: 4, grow: 1.5, batch: 32, hardness: 4 };

/** One dab: where (the car's own space), which way it faces, how big, how strongly (0 to 1), its colour (0xrrggbb). */
export interface Dab {
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    r: number;
    a: number;
    color: number;
}

/** Dabs of one colour and size in a row (a stroke), as kept. */
export interface Stroke {
    color: number;
    radius: number;
    /** x, y, z, nx, ny, nz, a for each dab. */
    dabs: number[];
}

/**
 * Lays the low model's paint faces (each `paintable`) flat in the texture, packed in rows, all at one scale. Gives each
 * face's corners' place in it (0..1); a face not painted gets a corner of the texture nothing's ever drawn in.
 */
export function unwrap(low: THREE.BufferGeometry, paintable: (face: number) => boolean): Float32Array {
    const position = low.attributes.position.array as ArrayLike<number>;
    const faces = position.length / 9;
    const uv = new Float32Array(faces * 6).fill(0.5 / PAINT.size);
    // Each face flat: its longest side along x from (0, 0), the third corner above it.
    const flat: { face: number; order: number[]; w: number; cx: number; h: number }[] = [];
    const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    for (let f = 0; f < faces; f++) {
        if (!paintable(f)) continue;
        for (let k = 0; k < 3; k++) p[k].set(position[f * 9 + k * 3], position[f * 9 + k * 3 + 1], position[f * 9 + k * 3 + 2]);
        const sides = [p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])];
        const longest = sides.indexOf(Math.max(...sides));
        const order = [longest, (longest + 1) % 3, (longest + 2) % 3];
        ab.subVectors(p[order[1]], p[order[0]]);
        ac.subVectors(p[order[2]], p[order[0]]);
        const w = ab.length();
        if (w < 1e-6) continue;
        const cx = ac.dot(ab) / w;
        const h = Math.sqrt(Math.max(0, ac.lengthSq() - cx * cx));
        flat.push({ face: f, order, w, cx, h });
    }
    flat.sort((a, b) => b.h - a.h);
    // The scale (texels a unit): as big as fits, from a guess at how much room they take.
    const area = flat.reduce((sum, t) => sum + t.w * t.h, 0);
    let scale = Math.sqrt((PAINT.size * PAINT.size * 0.8) / Math.max(area, 1e-6));
    const at: { x: number; y: number }[] = [];
    for (let tries = 0; tries < 80; tries++) {
        if (pack(flat, scale, at)) break;
        scale *= 0.95;
    }
    flat.forEach((t, k) => {
        const { x, y } = at[k];
        const corners = [
            [x, y],
            [x + t.w * scale, y],
            [x + t.cx * scale, y + t.h * scale],
        ];
        t.order.forEach((corner, k2) => {
            uv[t.face * 6 + corner * 2] = corners[k2][0] / PAINT.size;
            uv[t.face * 6 + corner * 2 + 1] = corners[k2][1] / PAINT.size;
        });
    });
    return uv;
}

/** Rows (tallest first), left to right, `gap` apart. False if they don't fit. */
function pack(flat: { w: number; h: number }[], scale: number, at: { x: number; y: number }[]): boolean {
    const n = PAINT.size;
    const gap = PAINT.gap;
    let x = gap;
    let y = gap;
    let rowH = 0;
    at.length = 0;
    for (const t of flat) {
        const w = t.w * scale;
        const h = t.h * scale;
        if (x + w + gap > n) {
            x = gap;
            y += rowH + gap;
            rowH = 0;
        }
        if (w + gap * 2 > n || y + h + gap > n) return false;
        at.push({ x, y });
        x += Math.ceil(w) + gap;
        rowH = Math.max(rowH, Math.ceil(h));
    }
    return true;
}

/**
 * What's drawn into the texture: each paint face of the low model as its patch, a little bigger (PAINT.grow texels past
 * each side), its place on the car (the finer car's, smoothed: its corners `pieces` points apart) and facing carried out
 * to the bigger patch's corners.
 */
export function skirt(uv: Float32Array, positions: Float32Array, normals: Float32Array, pieces: number): THREE.BufferGeometry {
    const faces = uv.length / 6;
    const outUv: number[] = [];
    const outP: number[] = [];
    const outN: number[] = [];
    const n = PAINT.size;
    const empty = 0.5 / n;
    const q = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
    const grown = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
    const e1 = new THREE.Vector2();
    const e2 = new THREE.Vector2();
    for (let f = 0; f < faces; f++) {
        if (uv[f * 6] === empty && uv[f * 6 + 1] === empty && uv[f * 6 + 2] === empty) continue;
        for (let k = 0; k < 3; k++) q[k].set(uv[f * 6 + k * 2] * n, uv[f * 6 + k * 2 + 1] * n);
        // Which way round (outward is to the right of each side if clockwise).
        const turn = Math.sign((q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[1].y - q[0].y) * (q[2].x - q[0].x)) || 1;
        for (let k = 0; k < 3; k++) {
            const prev = q[(k + 2) % 3];
            const here = q[k];
            const next = q[(k + 1) % 3];
            // The outward normals of the two sides meeting here.
            e1.subVectors(here, prev).normalize();
            e1.set(e1.y * turn, -e1.x * turn);
            e2.subVectors(next, here).normalize();
            e2.set(e2.y * turn, -e2.x * turn);
            const push = e1.clone().add(e2).divideScalar(Math.max(0.2, 1 + e1.dot(e2))).multiplyScalar(PAINT.grow);
            if (push.length() > PAINT.grow * 4) push.setLength(PAINT.grow * 4);
            grown[k].copy(here).add(push);
        }
        // The car's place and facing at the bigger corners: carried on from the face's own (by where they are in it).
        const corner = (k: number) => (f * 3 * pieces + k * pieces) * 3;
        const area = (q[1].x - q[0].x) * (q[2].y - q[0].y) - (q[1].y - q[0].y) * (q[2].x - q[0].x);
        if (!(Math.abs(area) > 1e-6) || grown.some((g) => !Number.isFinite(g.x) || !Number.isFinite(g.y))) continue;
        for (let k = 0; k < 3; k++) {
            const g = grown[k];
            const w1 = ((g.x - q[0].x) * (q[2].y - q[0].y) - (g.y - q[0].y) * (q[2].x - q[0].x)) / area;
            const w2 = ((q[1].x - q[0].x) * (g.y - q[0].y) - (q[1].y - q[0].y) * (g.x - q[0].x)) / area;
            const w0 = 1 - w1 - w2;
            const weights = [w0, w1, w2];
            outUv.push(g.x / n, g.y / n);
            for (let axis = 0; axis < 3; axis++) {
                let pv = 0;
                let nv = 0;
                for (let c = 0; c < 3; c++) {
                    pv += positions[corner(c) + axis] * weights[c];
                    nv += normals[corner(c) + axis] * weights[c];
                }
                outP.push(pv);
                outN.push(nv);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
    geometry.setAttribute('uvPaint', new THREE.Float32BufferAttribute(outUv, 2));
    return geometry;
}

const VERTEX = `
attribute vec2 uvPaint;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
    vPos = position;
    vNormal = normal;
    gl_Position = vec4(uvPaint * 2.0 - 1.0, 0.0, 1.0);
}`;

const DABS = `
uniform vec4 uDabP[${PAINT.batch}];
uniform vec4 uDabN[${PAINT.batch}];
uniform vec3 uDabC[${PAINT.batch}];
uniform int uCount;
varying vec3 vPos;
varying vec3 vNormal;
void main() {
    vec3 n = normalize(vNormal);
    vec4 paint = vec4(0.0);
    for (int i = 0; i < ${PAINT.batch}; i++) {
        if (i >= uCount) break;
        vec4 p = uDabP[i];
        float d = distance(vPos, p.xyz) / p.w;
        if (d >= 1.0) continue;
        float facing = smoothstep(-0.15, 0.1, dot(n, uDabN[i].xyz));
        float a = uDabN[i].w * (1.0 - pow(d, ${PAINT.hardness.toFixed(1)})) * facing;
        paint = vec4(uDabC[i] * a, a) + paint * (1.0 - a);
    }
    if (paint.a <= 0.0) discard;
    gl_FragColor = paint;
}`;

const FLOOD = `
uniform vec3 uColor;
void main() {
    gl_FragColor = vec4(uColor, 1.0);
}`;

/** The paint's texture, and what draws into it. Made once a car's first painted (it needs the renderer). */
export class PaintLayer {
    private readonly target: THREE.WebGLRenderTarget;
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private readonly mesh: THREE.Mesh;
    private readonly dabs: THREE.ShaderMaterial;
    private readonly flood: THREE.ShaderMaterial;
    private readonly color = new THREE.Color();

    public constructor(private readonly renderer: THREE.WebGLRenderer, geometry: THREE.BufferGeometry) {
        this.target = new THREE.WebGLRenderTarget(PAINT.size, PAINT.size, {
            depthBuffer: false,
            stencilBuffer: false,
            generateMipmaps: false,
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
        });
        this.dabs = new THREE.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: DABS,
            uniforms: {
                uDabP: { value: Array.from({ length: PAINT.batch }, () => new THREE.Vector4()) },
                uDabN: { value: Array.from({ length: PAINT.batch }, () => new THREE.Vector4()) },
                uDabC: { value: Array.from({ length: PAINT.batch }, () => new THREE.Color()) },
                uCount: { value: 0 },
            },
            // Over what's there (premultiplied).
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.OneFactor,
            blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
        });
        this.flood = new THREE.ShaderMaterial({
            vertexShader: VERTEX,
            fragmentShader: FLOOD,
            uniforms: { uColor: { value: new THREE.Color() } },
            // Under what's there (only where it's bare).
            blending: THREE.CustomBlending,
            blendSrc: THREE.OneMinusDstAlphaFactor,
            blendDst: THREE.OneFactor,
            blendSrcAlpha: THREE.OneMinusDstAlphaFactor,
            blendDstAlpha: THREE.OneFactor,
            depthTest: false,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
        });
        this.mesh = new THREE.Mesh(geometry, this.dabs);
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
        this.clear();
    }

    public get texture(): THREE.Texture {
        return this.target.texture;
    }

    /** All the paint off. */
    public clear(): void {
        this.draw(() => {
            const before = this.renderer.getClearColor(new THREE.Color());
            const alpha = this.renderer.getClearAlpha();
            this.renderer.setClearColor(0x000000, 0);
            this.renderer.clear(true, false, false);
            this.renderer.setClearColor(before, alpha);
        });
    }

    /** These dabs drawn on, in order. */
    public paint(dabs: readonly Dab[]): void {
        if (!dabs.length) return;
        const u = this.dabs.uniforms;
        this.mesh.material = this.dabs;
        this.draw(() => {
            for (let from = 0; from < dabs.length; from += PAINT.batch) {
                const count = Math.min(PAINT.batch, dabs.length - from);
                for (let k = 0; k < count; k++) {
                    const dab = dabs[from + k];
                    u.uDabP.value[k].set(dab.x, dab.y, dab.z, dab.r);
                    u.uDabN.value[k].set(dab.nx, dab.ny, dab.nz, dab.a);
                    (u.uDabC.value[k] as THREE.Color).setHex(dab.color);
                }
                u.uCount.value = count;
                this.renderer.render(this.scene, this.camera);
            }
        });
    }

    /** Every bit of paint not painted yet, this colour (a paint job finished off). */
    public fillBare(color: number): void {
        this.flood.uniforms.uColor.value.copy(this.color.setHex(color));
        this.mesh.material = this.flood;
        this.draw(() => this.renderer.render(this.scene, this.camera));
        this.mesh.material = this.dabs;
    }

    /** Into the texture (and back to wherever the renderer was drawing). */
    private draw(work: () => void): void {
        const target = this.renderer.getRenderTarget();
        const autoClear = this.renderer.autoClear;
        const xr = this.renderer.xr.enabled;
        this.renderer.xr.enabled = false;
        this.renderer.autoClear = false;
        this.renderer.setRenderTarget(this.target);
        work();
        this.renderer.setRenderTarget(target);
        this.renderer.autoClear = autoClear;
        this.renderer.xr.enabled = xr;
    }

    public dispose(): void {
        this.target.dispose();
        this.mesh.geometry.dispose();
        this.dabs.dispose();
        this.flood.dispose();
    }
}

// ---------------------------------------------------------------- keeping strokes

/** Where's kept to a thousandth of a unit; facing to 1/127; strength to 1/255. Between dabs in a stroke, at most this far. */
const Q = { place: 1000, facing: 127, strength: 255, step: 127 };

/**
 * Strokes as text (base64): each a header (its colour, its size, how many dabs, its first dab's place) then each dab as
 * bytes (its move from the last, its facing, its strength). A dab too far from the last for a byte starts a new stroke.
 */
export function encodeStrokes(strokes: readonly Stroke[]): string {
    const bytes: number[] = [];
    const push16 = (v: number) => {
        const n = Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff;
        bytes.push(n >> 8, n & 0xff);
    };
    const i8 = (v: number) => Math.max(-127, Math.min(127, Math.round(v))) & 0xff;
    for (const stroke of strokes) {
        const d = stroke.dabs;
        let k = 0;
        while (k < d.length) {
            // A run of dabs close enough to go as moves.
            let end = k + 7;
            let px = Math.round(d[k] * Q.place);
            let py = Math.round(d[k + 1] * Q.place);
            let pz = Math.round(d[k + 2] * Q.place);
            const run: number[] = [];
            while (end < d.length) {
                const x = Math.round(d[end] * Q.place);
                const y = Math.round(d[end + 1] * Q.place);
                const z = Math.round(d[end + 2] * Q.place);
                if (Math.abs(x - px) > Q.step || Math.abs(y - py) > Q.step || Math.abs(z - pz) > Q.step || run.length / 3 >= 30000) break;
                run.push(x - px, y - py, z - pz);
                px = x;
                py = y;
                pz = z;
                end += 7;
            }
            const count = (end - k) / 7;
            bytes.push((stroke.color >> 16) & 0xff, (stroke.color >> 8) & 0xff, stroke.color & 0xff);
            push16(stroke.radius * Q.place);
            push16(count);
            push16(d[k] * Q.place);
            push16(d[k + 1] * Q.place);
            push16(d[k + 2] * Q.place);
            for (let j = 0; j < count; j++) {
                const at = k + j * 7;
                if (j > 0) bytes.push(i8(run[(j - 1) * 3]), i8(run[(j - 1) * 3 + 1]), i8(run[(j - 1) * 3 + 2]));
                bytes.push(i8(d[at + 3] * Q.facing), i8(d[at + 4] * Q.facing), i8(d[at + 5] * Q.facing));
                bytes.push(Math.max(0, Math.min(255, Math.round(d[at + 6] * Q.strength))));
            }
            k = end;
        }
    }
    let text = '';
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.slice(i, i + 0x8000));
    return btoa(text);
}

/** Back to dabs, in order. */
export function decodeStrokes(text: string): Dab[] {
    const raw = atob(text);
    const b = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    let at = 0;
    const read16 = () => {
        const v = (b[at] << 8) | b[at + 1];
        at += 2;
        return v >= 0x8000 ? v - 0x10000 : v;
    };
    const read8 = () => {
        const v = b[at++];
        return v >= 0x80 ? v - 0x100 : v;
    };
    const dabs: Dab[] = [];
    while (at + 13 <= b.length) {
        const color = (b[at] << 16) | (b[at + 1] << 8) | b[at + 2];
        at += 3;
        const r = read16() / Q.place;
        const count = read16() & 0xffff;
        let x = read16();
        let y = read16();
        let z = read16();
        for (let j = 0; j < count && at < b.length; j++) {
            if (j > 0) {
                x += read8();
                y += read8();
                z += read8();
            }
            const nx = read8() / Q.facing;
            const ny = read8() / Q.facing;
            const nz = read8() / Q.facing;
            const a = b[at++] / Q.strength;
            dabs.push({ x: x / Q.place, y: y / Q.place, z: z / Q.place, nx, ny, nz, r, a, color });
        }
    }
    return dabs;
}
