// SurfacePool.ts: an animated pool surface: water, lava or poison. One unlit shader, two ways of drawing:
//
//   - water: shallow and clear by the shore, deepening in colour further out (`distance`: how far each spot is from the
//     shore, worked out once into a small texture); caustic light rippling over it, wave lines drifting, sparkles, a
//     band of foam lapping at the shore, sky reflected at grazing angles. See-through in the shallows.
//   - molten (lava, poison): bright and runny by the shore, cooling to dark crust plates further out, the cracks between
//     them glowing; the flow drifts and churns, bubbles swell and pop, a hot rim glows where it meets the land. Opaque.
//
// Takes the scene's fog and the world bend (three's own projection chunk, which core BendService hooks).
// userData: setMoving(on) (still: a debug switch), free() (its texture).
//
//   const pool = createSurfacePool('poison', 12, 10, x, z, (px, pz) => distanceToShore);
//   scene.add(pool);  pool.position.y = 0.02;

import * as THREE from 'three';
import { BendService } from 'core/services/BendService';

const vertexShader = `
#include <fog_pars_vertex>
varying vec3 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec3 transformed = position;
    #include <project_vertex>
    #include <fog_vertex>
}
`;

const fragmentShader = `
#include <fog_pars_fragment>
uniform float time;
uniform float uMolten;
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uBright;
uniform vec3 uCrust;
uniform vec3 uSky;
uniform float uScale;
uniform float uRim;
uniform vec2 uCrustCover;
uniform float uGlow;
uniform float uLines;
uniform float uCaustics;
uniform float uBubbles;
uniform vec2 uAlpha;
uniform sampler2D uShoreDistance;
uniform vec2 uAreaMin;
uniform vec2 uAreaSize;
varying vec3 vWorld;

// Hashes of a cell's id (whole numbers), without sin: fract(sin(x) * 43758) goes to noise for big x on real GPUs (sin's
// rough there, and the compiler may round the same corner differently from either of the cells sharing it), so
// neighbouring cells disagree on their shared corners and the pattern breaks in squares at the cells' borders. Ids are
// wrapped to 0..288 first: small, exact.
vec2 cellId(vec2 i) { return mod(i, 289.0); }
float hash(vec2 i) {
    vec3 p3 = fract(vec3(cellId(i).xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
vec2 hash2(vec2 i) {
    vec3 p3 = fract(vec3(cellId(i).xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
}
// Distance to the nearest and second-nearest of a field of wandering points (x, y): their difference is 0 on the edges.
// (Each point keeps within 0.25 of its cell's middle: then the two nearest are always among the 3x3 cells searched;
// wandering further, the second can be two cells off and the edges jump at the cells' borders: square seams.)
vec2 cells(vec2 p, float wander) {
    vec2 i = floor(p), f = fract(p);
    float f1 = 8.0, f2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = 0.5 + 0.25 * sin(wander + 6.2831 * hash2(i + g));
        float d = length(g + o - f);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return vec2(f1, f2);
}
// Bubbles: one in some of the cells of a grid, each swelling then popping (a ring spreading and fading) on its own beat.
// (Each kept inside its own cell, ring and all, so none is cut off at a cell's border.)
float bubbles(vec2 p, float rate) {
    vec2 i = floor(p), f = fract(p);
    float seed = hash(i + 3.7);
    if (seed > rate) return 0.0;
    float phase = fract(time * (0.25 + 0.3 * seed) + seed * 7.0);
    vec2 centre = 0.35 + 0.3 * hash2(i);
    float d = length(f - centre);
    // Swelling (0..0.7 of its beat): a bright dome growing; popping (0.7..1): a ring spreading out and fading.
    float swell = smoothstep(0.0, 0.7, phase);
    float dome = (1.0 - smoothstep(0.05 * swell, 0.15 * swell, d)) * step(phase, 0.7) * swell;
    float pop = clamp((phase - 0.7) / 0.3, 0.0, 1.0);
    float ring = (1.0 - smoothstep(0.01, 0.04, abs(d - 0.1 - 0.16 * pop))) * step(0.7, phase) * (1.0 - pop);
    return max(dome * 0.9, ring);
}

void main() {
    // (The patterns from the pool's middle: small numbers wherever it is in the world.)
    vec2 xz = vWorld.xz - uAreaMin - uAreaSize * 0.5;
    // How far out: 0 at the shore, 1 at deepAt and beyond.
    float out_ = texture2D(uShoreDistance, (vWorld.xz - uAreaMin) / uAreaSize).r;
    vec2 p = xz * uScale;
    vec2 warp = vec2(fbm(p * 0.55 + time * 0.05), fbm(p * 0.55 + vec2(5.2, 1.3) - time * 0.04));
    // Contour lines of a slowly drifting field (the UFO sea's wave lines).
    vec2 w = xz * 0.35;
    float field = sin(w.x * 1.7 + sin(w.y * 1.3 + time * 0.5) * 1.6 + time * 0.35)
        + sin(w.y * 2.1 + sin(w.x * 1.1 - time * 0.4) * 1.8 - time * 0.3);
    float lines = 1.0 - smoothstep(0.0, 0.06, abs(fract(field * 1.2 + warp.x) - 0.5));
    float rimWidth = uRim * (1.0 + 0.45 * sin(time * 0.9 + xz.x * 0.6 + xz.y * 0.45) + 0.4 * (warp.y - 0.5));
    vec3 color;
    float alpha;

    if (uMolten < 0.5) {
        // Water: shallow to deep.
        color = mix(uShallow, uMid, smoothstep(0.0, 0.45, out_));
        color = mix(color, uDeep, smoothstep(0.35, 1.0, out_));
        // Caustics: two layers of cell edges drifting across each other, brightest in the shallows.
        vec2 q = p * 1.4 + warp * 0.8;
        vec2 c1 = cells(q + vec2(time * 0.08, time * 0.03), time * 0.6);
        vec2 c2 = cells(q * 1.25 + vec2(3.1, 1.7) - vec2(time * 0.05, time * 0.07), time * 0.5 + 2.0);
        // (Where the two layers' edges cross, brightest; each alone, faint; patchy, as light through ripples is.)
        float e1 = 1.0 - smoothstep(0.0, 0.16, c1.y - c1.x);
        float e2 = 1.0 - smoothstep(0.0, 0.14, c2.y - c2.x);
        float caustic = (e1 * e2 * 1.6 + (e1 + e2) * 0.22) * smoothstep(0.25, 0.75, fbm(p * 0.8 - time * 0.06));
        color += uBright * caustic * uCaustics * (1.0 - 0.7 * out_);
        color += uBright * lines * uLines * (0.4 + 0.6 * out_);
        // Sparkles: the sun glinting off the ripples.
        float glint = pow(max(0.0, noise(p * 9.0 + warp * 3.0 + time * 1.3) - 0.8) / 0.2, 6.0);
        color += vec3(1.0) * glint * 0.5;
        // The sky at grazing angles.
        vec3 view = normalize(cameraPosition - vWorld);
        float fresnel = pow(1.0 - clamp(view.y, 0.0, 1.0), 3.0);
        color = mix(color, uSky, fresnel * 0.45);
        // Foam at the shore, coming and going, broken up; a second thin line further out, washing in.
        float foam = 1.0 - smoothstep(rimWidth * 0.55, rimWidth, out_);
        float wash = fract(time * 0.22);
        float line2 = (1.0 - smoothstep(0.0, 0.025, abs(out_ - rimWidth * (2.6 - 1.6 * wash)))) * (1.0 - wash) * smoothstep(0.45, 0.7, noise(p * 2.2 + warp * 2.0 + time * 0.2));
        foam = max(foam * (0.75 + 0.25 * noise(p * 5.0 - time * 0.4)), line2 * 0.4);
        color = mix(color, uBright, foam);
        alpha = max(mix(uAlpha.x, uAlpha.y, smoothstep(0.0, 0.5, out_)), foam);
    } else {
        // Molten: plates of crust drifting on it, the cracks between them glowing; runnier and brighter by the shore.
        vec2 q = p + warp * 1.5 + vec2(time * 0.05, time * 0.025);
        vec2 c = cells(q, time * 0.35);
        float heat = fbm(q * 1.8 - time * 0.12);
        float edge = c.y - c.x;
        float crack = 1.0 - smoothstep(0.012, 0.045 + 0.06 * (1.0 - out_), edge);
        float cover = mix(uCrustCover.x, uCrustCover.y, smoothstep(0.0, 0.8, out_));
        // (Plates break up where it's hottest: runny pools of liquid among them.)
        float crust = smoothstep(0.03, 0.2, edge + (0.45 - heat) * 0.35) * cover;
        // The liquid: deep colour far out, hot by the shore, hotter still where it churns.
        vec3 liquid = mix(uShallow, uMid, smoothstep(0.0, 0.6, out_));
        liquid = mix(liquid, uBright, smoothstep(0.55, 0.85, heat) * 0.55);
        liquid += uBright * lines * uLines * (1.0 - crust);
        // The crust: dark, darker far out, its edges heated.
        vec3 plates = mix(uCrust, uDeep, clamp(smoothstep(0.2, 1.0, out_) * 0.6 + noise(q * 4.0) * 0.4, 0.0, 1.0));
        // (Their edges heated by the cracks.)
        plates = mix(plates, uMid, (1.0 - smoothstep(0.03, 0.16, edge)) * 0.6);
        color = mix(liquid, plates, crust * (1.0 - crack));
        color = mix(color, uBright, crack * (0.75 + 0.25 * (1.0 - out_)));
        // Bubbles, in the liquid more than through the crust.
        float b = max(bubbles(p * 1.1 + warp, uBubbles), bubbles(p * 1.7 + vec2(4.3, 8.1) - warp, uBubbles * 0.8));
        color = mix(color, uBright, b * (1.0 - crust * 0.5));
        color *= uGlow * (0.92 + 0.1 * sin(time * 1.4 + heat * 7.0));
        // The hot rim where it meets the land.
        color = mix(color, uBright, (1.0 - smoothstep(0.0, rimWidth, out_)) * 0.8);
        alpha = uAlpha.y;
    }
    gl_FragColor = vec4(color, alpha);
    #include <fog_fragment>
}
`;

export interface SurfaceLook {
    /** Water (clear, caustics, foam) or molten (crust plates, glowing cracks, bubbles). */
    style: 'water' | 'molten';
    /**
     * shallow / mid / deep: by the shore, partway out, far out (molten: the liquid hot, cooler, and the crust's far-out
     * shade); bright: foam and caustics, or the cracks, bubbles and rim; crust: the plates (molten); sky: reflected (water).
     */
    colors: { shallow: string; mid: string; deep: string; bright: string; crust: string; sky: string };
    /** Crust cover by the shore and far out (0 to 1; molten); the overall glow (1: as the colours). */
    crust: [number, number]; glow: number;
    /** See-through: by the shore, far out (1: solid). */
    alpha: [number, number];
    /** Wave lines' strength; caustics' strength (water); bubbles (molten: the share of cells with one, 0 to 1). */
    lines: number; caustics: number; bubbles: number;
    /** How far out (m) it's fully "deep"; the shore band's width (m: foam, or the hot rim); the pattern's scale; the flow's speed. */
    deepAt: number; rim: number; scale: number; speed: number;
    /** The shore texture's size (texels along the longer side). */
    resolution: number;
}

/** The pool kinds' looks. */
export const SURFACE_LOOKS: Record<'water' | 'lava' | 'poison' | 'shark', SurfaceLook> = {
    water: {
        style: 'water',
        colors: { shallow: '#7fe6e4', mid: '#27b2d8', deep: '#0f5ea6', bright: '#effdff', crust: '#000000', sky: '#d4f1ff' },
        crust: [0, 0], glow: 1, alpha: [0.55, 0.9], lines: 0.05, caustics: 0.3, bubbles: 0,
        deepAt: 4, rim: 0.12, scale: 0.6, speed: 0.6, resolution: 128,
    },
    // (Deep water: dark a step from the shore, nearly opaque, the light barely reaching down.)
    shark: {
        style: 'water',
        colors: { shallow: '#3fc4d6', mid: '#126fae', deep: '#062a58', bright: '#e6fbff', crust: '#000000', sky: '#bfe2f5' },
        crust: [0, 0], glow: 1, alpha: [0.8, 0.97], lines: 0.06, caustics: 0.14, bubbles: 0,
        deepAt: 2.2, rim: 0.12, scale: 0.5, speed: 0.7, resolution: 128,
    },
    lava: {
        style: 'molten',
        colors: { shallow: '#ff6a00', mid: '#ff2a00', deep: '#3a0400', bright: '#ffd24a', crust: '#8e1000', sky: '#000000' },
        crust: [0.25, 0.75], glow: 1.15, alpha: [1, 1], lines: 0.1, caustics: 0, bubbles: 0.45,
        deepAt: 4, rim: 0.12, scale: 0.55, speed: 1, resolution: 128,
    },
    poison: {
        style: 'molten',
        colors: { shallow: '#9cff1a', mid: '#4fe000', deep: '#163a08', bright: '#eaff8a', crust: '#2f7a0c', sky: '#000000' },
        crust: [0.25, 0.7], glow: 1.05, alpha: [1, 1], lines: 0.08, caustics: 0, bubbles: 0.7,
        deepAt: 4, rim: 0.12, scale: 0.6, speed: 0.75, resolution: 128,
    },
};

/** The colour as written on screen (a ShaderMaterial skips colour management). */
function screenColor(hex: string): THREE.Vector3 {
    const value = new THREE.Color(hex).getHex(THREE.SRGBColorSpace);
    return new THREE.Vector3(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/**
 * A pool `width` by `depth`, its middle at (`centreX`, `centreZ`) (y 0: the caller lifts it), `kind` a look or one of
 * its own; `distance`: how far a spot is from the shore (m; default: from the pool's own edge).
 */
export function createSurfacePool(kind: keyof typeof SURFACE_LOOKS | SurfaceLook, width: number, depth: number, centreX: number, centreZ: number,
    distance?: (x: number, z: number) => number): THREE.Mesh {
    const look = typeof kind === 'string' ? SURFACE_LOOKS[kind] ?? SURFACE_LOOKS.water : kind;
    const minX = centreX - width / 2;
    const minZ = centreZ - depth / 2;
    const shore = distance ?? ((x: number, z: number) => Math.max(0, Math.min(x - minX, minX + width - x, z - minZ, minZ + depth - z)));
    const columns = width >= depth ? look.resolution : Math.max(2, Math.round(look.resolution * width / depth));
    const rows = depth >= width ? look.resolution : Math.max(2, Math.round(look.resolution * depth / width));
    const data = new Uint8Array(columns * rows);
    for (let r = 0; r < rows; r++) {
        const z = minZ + ((r + 0.5) / rows) * depth;
        for (let c = 0; c < columns; c++) {
            const x = minX + ((c + 0.5) / columns) * width;
            data[r * columns + c] = Math.round(Math.min(1, shore(x, z) / look.deepAt) * 255);
        }
    }
    const texture = new THREE.DataTexture(data, columns, rows, THREE.RedFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const colors = look.colors;
    const seeThrough = Math.min(look.alpha[0], look.alpha[1]) < 1;
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
            time: { value: 0 },
            uMolten: { value: look.style === 'molten' ? 1 : 0 },
            uShallow: { value: screenColor(colors.shallow) },
            uMid: { value: screenColor(colors.mid) },
            uDeep: { value: screenColor(colors.deep) },
            uBright: { value: screenColor(colors.bright) },
            uCrust: { value: screenColor(colors.crust) },
            uSky: { value: screenColor(colors.sky) },
            uScale: { value: look.scale },
            uRim: { value: look.rim / look.deepAt },
            uCrustCover: { value: new THREE.Vector2(look.crust[0], look.crust[1]) },
            uGlow: { value: look.glow },
            uLines: { value: look.lines },
            uCaustics: { value: look.caustics },
            uBubbles: { value: look.bubbles },
            uAlpha: { value: new THREE.Vector2(look.alpha[0], look.alpha[1]) },
            uShoreDistance: { value: texture },
            uAreaMin: { value: new THREE.Vector2(minX, minZ) },
            uAreaSize: { value: new THREE.Vector2(width, depth) },
        }]),
        vertexShader,
        fragmentShader,
        fog: true,
        transparent: seeThrough,
        depthWrite: !seeThrough,
    });
    // (UniformsUtils.merge clones textures: the one made here, so free() frees the one drawn.)
    material.uniforms.uShoreDistance.value = texture;
    // (Segmented, so it follows the world bend when that's on.)
    const plane = new THREE.PlaneGeometry(width, depth, BendService.segmentsForSpan(width), BendService.segmentsForSpan(depth));
    const mesh = new THREE.Mesh(plane.rotateX(-Math.PI / 2), material);
    mesh.position.set(centreX, 0, centreZ);
    let moving = true;
    mesh.onBeforeRender = () => {
        if (moving) material.uniforms.time.value = performance.now() / 1000 * look.speed;
    };
    mesh.userData.setMoving = (on: boolean) => { moving = on; };
    mesh.userData.free = () => texture.dispose();
    return mesh;
}
