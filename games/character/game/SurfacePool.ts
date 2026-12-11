// SurfacePool.ts: an animated pool surface, lava or water (the Lava game's molten floor, and Eggs' shallow water: the
// same shader in blues, see-through). Plates of crust drift on it, cracks glow between them, the colour breathes; it's
// brighter and more molten by the shore (`distance`: how far each spot is from it, worked out once into a small
// texture). Unlit; takes the scene's fog. userData: setMoving(on) (still: a debug switch), free() (its texture).
//
//   const pool = createSurfacePool('water', 12, 10, x, z, (px, pz) => distanceToShore);
//   scene.add(pool);  pool.position.y = 0.02;

import * as THREE from 'three';
import { BendService } from 'core/services/BendService';

const vertexShader = `
#include <fog_pars_vertex>
varying vec2 vWorldXZ;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldXZ = world.xz;
    // (three's own projection chunk, so the world bend (core BendService) can hook it.)
    vec3 transformed = position;
    #include <project_vertex>
    #include <fog_vertex>
}
`;

const fragmentShader = `
#include <fog_pars_fragment>
uniform float time;
uniform vec3 uCrustDark;
uniform vec3 uCrust;
uniform vec3 uHot;
uniform vec3 uOrange;
uniform vec3 uYellow;
uniform float uScale;
uniform float uRim;
uniform vec2 uCrustCover;
uniform float uGlow;
uniform float uAlpha;
uniform sampler2D uShoreDistance;
uniform vec2 uAreaMin;
uniform vec2 uAreaSize;
varying vec2 vWorldXZ;

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 hash2(vec2 p) {
    p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
    return fract(sin(p) * 43758.5453);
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
vec2 cells(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    float f1 = 8.0, f2 = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 o = 0.5 + 0.38 * sin(time * 0.35 + 6.2831 * hash2(i + g));
        float d = length(g + o - f);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
    }
    return vec2(f1, f2);
}

void main() {
    float out_ = texture2D(uShoreDistance, (vWorldXZ - uAreaMin) / uAreaSize).r;
    vec2 p = vWorldXZ * uScale;
    vec2 warp = vec2(fbm(p * 0.55 + time * 0.05), fbm(p * 0.55 + vec2(5.2, 1.3) - time * 0.04));
    vec2 q = p + warp * 1.5 + vec2(time * 0.05, time * 0.025);
    vec2 c = cells(q);
    float heat = fbm(q * 1.8 - time * 0.12);
    float edge = c.y - c.x;
    float crack = 1.0 - smoothstep(0.02, 0.1 + 0.12 * (1.0 - out_), edge);
    float crust = smoothstep(0.05, 0.45, edge + heat * 0.25 - 0.15) * mix(uCrustCover.x, uCrustCover.y, smoothstep(0.0, 0.7, out_));
    vec3 molten = mix(uHot, uOrange, smoothstep(0.3, 0.8, heat));
    molten = mix(molten, uYellow, crack * 0.85);
    vec3 crusty = mix(uCrustDark, uCrust, heat);
    vec3 color = mix(molten, crusty, crust * (1.0 - crack));
    color *= uGlow * (0.9 + 0.15 * sin(time * 1.4 + heat * 7.0));
    float rim = 1.0 - smoothstep(0.0, uRim * (1.0 + 0.4 * sin(time * 0.9 + vWorldXZ.x * 0.3)), out_);
    color = mix(color, uYellow, rim * 0.8);
    gl_FragColor = vec4(color, uAlpha);
    #include <fog_fragment>
}
`;

export interface SurfaceLook {
    colors: { crustDark: string; crust: string; hot: string; orange: string; yellow: string };
    /** Crust cover by the shore and far out (0 to 1); the overall glow (1: as the colours); 1: solid. */
    crust: [number, number]; glow: number; alpha: number;
    /** How far out (m) it's fully "deep"; the bright rim's width (m); the pattern's scale; the flow's speed. */
    deepAt: number; rim: number; scale: number; speed: number;
    /** The shore texture's size (texels along the longer side). */
    resolution: number;
}

/** The two looks: the Lava game's molten rock, Eggs' shallow lagoon water. */
export const SURFACE_LOOKS: Record<'lava' | 'water', SurfaceLook> = {
    lava: {
        colors: { crustDark: '#6a0400', crust: '#b00a02', hot: '#ff0c00', orange: '#ff2a06', yellow: '#ff8a2a' },
        crust: [0.1, 0.55], glow: 1.25, alpha: 1, deepAt: 5, rim: 0.35, scale: 0.55, speed: 1, resolution: 128,
    },
    water: {
        colors: { crustDark: '#5cc9df', crust: '#8fe6f2', hot: '#1fa9c9', orange: '#45cde0', yellow: '#e8fdff' },
        crust: [0.08, 0.25], glow: 1, alpha: 0.86, deepAt: 5, rim: 0.35, scale: 0.55, speed: 0.35, resolution: 128,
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
    const look = typeof kind === 'string' ? SURFACE_LOOKS[kind] : kind;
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
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
            time: { value: 0 },
            uCrustDark: { value: screenColor(colors.crustDark) },
            uCrust: { value: screenColor(colors.crust) },
            uHot: { value: screenColor(colors.hot) },
            uOrange: { value: screenColor(colors.orange) },
            uYellow: { value: screenColor(colors.yellow) },
            uScale: { value: look.scale },
            uRim: { value: look.rim / look.deepAt },
            uCrustCover: { value: new THREE.Vector2(look.crust[0], look.crust[1]) },
            uGlow: { value: look.glow },
            uAlpha: { value: look.alpha },
            uShoreDistance: { value: texture },
            uAreaMin: { value: new THREE.Vector2(minX, minZ) },
            uAreaSize: { value: new THREE.Vector2(width, depth) },
        }]),
        vertexShader,
        fragmentShader,
        fog: true,
        transparent: look.alpha < 1,
        depthWrite: look.alpha >= 1,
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
