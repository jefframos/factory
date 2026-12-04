// LavaSurface.ts: the lava (each wing's floor). Molten rock flowing slowly: plates of dark cooling crust drifting on it,
// glowing cracks between them (cells, warped by a slow noise so nothing lines up), the hot red and orange underneath
// pulsing, more molten and bright by the blocks and walls (how far each spot is from them is worked out once into a small
// texture), a yellow-hot rim right at their feet. Unlit; takes the scene's fog. userData: setMoving(on), free().

import * as THREE from 'three';
import { LAVA } from './LavaConfig';

const vertexShader = `
#include <fog_pars_vertex>
varying vec2 vWorldXZ;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldXZ = world.xz;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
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
// The nearest and second-nearest cell centres' distances (the plates, and the cracks where they meet).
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
    // How far out from the blocks: 0 at their feet, 1 at deepAt and beyond.
    float out_ = texture2D(uShoreDistance, (vWorldXZ - uAreaMin) / uAreaSize).r;
    vec2 p = vWorldXZ * uScale;
    vec2 warp = vec2(fbm(p * 0.55 + time * 0.05), fbm(p * 0.55 + vec2(5.2, 1.3) - time * 0.04));
    vec2 q = p + warp * 1.5 + vec2(time * 0.05, time * 0.025);
    vec2 c = cells(q);
    float heat = fbm(q * 1.8 - time * 0.12);
    // (Cracks: thin where the plates meet, wider and hotter by the blocks.)
    float edge = c.y - c.x;
    float crack = 1.0 - smoothstep(0.02, 0.1 + 0.12 * (1.0 - out_), edge);
    // (Crust: the plates' middles, more of it further out; by the blocks it's melted.)
    float crust = smoothstep(0.05, 0.45, edge + heat * 0.25 - 0.15) * mix(uCrustCover.x, uCrustCover.y, smoothstep(0.0, 0.7, out_));
    vec3 molten = mix(uHot, uOrange, smoothstep(0.3, 0.8, heat));
    molten = mix(molten, uYellow, crack * 0.85);
    vec3 crusty = mix(uCrustDark, uCrust, heat);
    vec3 color = mix(molten, crusty, crust * (1.0 - crack));
    // (Breathing: the heat swells and settles, out of step from spot to spot.)
    color *= uGlow * (0.9 + 0.15 * sin(time * 1.4 + heat * 7.0));
    // (Yellow-hot right at the blocks' feet.)
    float rim = 1.0 - smoothstep(0.0, uRim * (1.0 + 0.4 * sin(time * 0.9 + vWorldXZ.x * 0.3)), out_);
    color = mix(color, uYellow, rim * 0.8);
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
}
`;

/** The colour as written on screen (a ShaderMaterial skips colour management). */
function screenColor(hex: string): THREE.Vector3 {
    const value = new THREE.Color(hex).getHex(THREE.SRGBColorSpace);
    return new THREE.Vector3(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/**
 * Lava `width` by `depth`, its middle at (`centreX`, `centreZ`) (y is the caller's), molten by the blocks: `distance`
 * gives how far a spot is from them (units).
 */
export function createLava(width: number, depth: number, centreX: number, centreZ: number,
    distance: (x: number, z: number) => number): THREE.Mesh {
    const minX = centreX - width / 2;
    const minZ = centreZ - depth / 2;
    const columns = width >= depth ? LAVA.resolution : Math.max(2, Math.round(LAVA.resolution * width / depth));
    const rows = depth >= width ? LAVA.resolution : Math.max(2, Math.round(LAVA.resolution * depth / width));
    const data = new Uint8Array(columns * rows);
    for (let r = 0; r < rows; r++) {
        const z = minZ + ((r + 0.5) / rows) * depth;
        for (let c = 0; c < columns; c++) {
            const x = minX + ((c + 0.5) / columns) * width;
            data[r * columns + c] = Math.round(Math.min(1, distance(x, z) / LAVA.deepAt) * 255);
        }
    }
    const texture = new THREE.DataTexture(data, columns, rows, THREE.RedFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const colors = LAVA.colors;
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
            time: { value: 0 },
            uCrustDark: { value: screenColor(colors.crustDark) },
            uCrust: { value: screenColor(colors.crust) },
            uHot: { value: screenColor(colors.hot) },
            uOrange: { value: screenColor(colors.orange) },
            uYellow: { value: screenColor(colors.yellow) },
            uScale: { value: LAVA.scale },
            uRim: { value: LAVA.rim / LAVA.deepAt },
            uCrustCover: { value: new THREE.Vector2(LAVA.crust[0], LAVA.crust[1]) },
            uGlow: { value: LAVA.glow },
            uShoreDistance: { value: texture },
            uAreaMin: { value: new THREE.Vector2(minX, minZ) },
            uAreaSize: { value: new THREE.Vector2(width, depth) },
        }]),
        vertexShader,
        fragmentShader,
        fog: true,
    });
    material.uniforms.uShoreDistance.value = texture;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2), material);
    mesh.position.set(centreX, 0, centreZ);
    let moving = true;
    mesh.onBeforeRender = () => {
        if (moving) material.uniforms.time.value = performance.now() / 1000 * LAVA.speed;
    };
    mesh.userData.setMoving = (on: boolean) => { moving = on; };
    mesh.userData.free = () => texture.dispose();
    return mesh;
}
