// ShoreSea.ts
//
// A sea round land, from the UFO game's (games/ufo/game/world/Water.ts), shared: bright by the shore, darkening the further
// out, slow wave lines drifting over it and a rim lapping at the land. Water, or lava (bright by the land, cooling to a dark
// crust out, a glowing yellow rim). How far each spot is from the shore is worked out once into a small texture, from any
// distance function (a polygon's edge, boxes' footprints...). Unlit; takes the scene's fog.

import * as THREE from 'three';

export type SeaLook = 'water' | 'lava';

export interface ShoreSeaOptions {
    look?: SeaLook;
    /** How far out (units) it's as dark as it gets. */
    deepAt?: number;
    /** The rim's width at the shore (units). */
    rim?: number;
    /** The wave lines' scale (bigger: closer together) and brightness. */
    waveScale?: number;
    lines?: number;
    /** How fast it moves (1: the UFO sea's). */
    speed?: number;
    /** The distance texture's texels along the longer side. */
    resolution?: number;
    segments?: number;
}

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
uniform vec3 uShallow;
uniform vec3 uMid;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform float uLines;
uniform float uWaveScale;
uniform float uRim;
uniform sampler2D uShoreDistance;
uniform vec2 uAreaMin;
uniform vec2 uAreaSize;
varying vec2 vWorldXZ;
void main() {
    // How far out: 0 at the shore, 1 at deepAt and beyond.
    float out_ = texture2D(uShoreDistance, (vWorldXZ - uAreaMin) / uAreaSize).r;
    vec3 color = mix(uShallow, uMid, smoothstep(0.0, 0.28, out_));
    color = mix(color, uDeep, smoothstep(0.2, 1.0, out_));

    // Wave lines: thin contours of a slowly drifting field.
    vec2 p = vWorldXZ * uWaveScale;
    float field = sin(p.x * 1.7 + sin(p.y * 1.3 + time * 0.13) * 1.6 + time * 0.09)
        + sin(p.y * 2.1 + sin(p.x * 1.1 - time * 0.11) * 1.8 - time * 0.07);
    float lines = 1.0 - smoothstep(0.0, 0.05, abs(fract(field * 1.6) - 0.5));
    color += lines * uLines * (1.0 - out_ * 0.6);

    // The rim at the shore, coming and going.
    float lap = uRim * (1.0 + 0.5 * sin(time * 0.9 + vWorldXZ.x * 0.14 + vWorldXZ.y * 0.11));
    color = mix(color, uFoam, (1.0 - smoothstep(lap * 0.5, lap, out_)) * 0.75);
    gl_FragColor = vec4(color, 1.0);
    #include <fog_fragment>
}
`;

/** The colour as written on screen (a ShaderMaterial skips colour management), times these. */
function tone(color: THREE.Color, r: number, g: number, b: number): THREE.Vector3 {
    const hex = color.getHex(THREE.SRGBColorSpace);
    return new THREE.Vector3((((hex >> 16) & 255) / 255) * r, (((hex >> 8) & 255) / 255) * g, ((hex & 255) / 255) * b);
}

/** Distance (XZ) from a point to the nearest of these boxes' footprints (0 inside one). */
export function boxesDistance(boxes: readonly { min: THREE.Vector3; max: THREE.Vector3 }[]): (x: number, z: number) => number {
    return (x, z) => {
        let best = Infinity;
        for (const box of boxes) {
            const dx = Math.max(box.min.x - x, 0, x - box.max.x);
            const dz = Math.max(box.min.z - z, 0, z - box.max.z);
            best = Math.min(best, Math.hypot(dx, dz));
        }
        return best;
    };
}

/** Distance (XZ) from a point to a closed polygon's edge. */
export function polygonDistance(shore: readonly { x: number; z: number }[]): (x: number, z: number) => number {
    return (x, z) => {
        let best = Infinity;
        for (let i = 0; i < shore.length; i++) {
            const a = shore[i];
            const b = shore[(i + 1) % shore.length];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
            best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
        }
        return best;
    };
}

/**
 * The sea, `width` by `depth`, its middle at (`centreX`, `centreZ`) (put it there; y is the caller's), coloured round
 * `distance` (to the shore, units). `color`: the look's base colour.
 */
export function createShoreSea(color: string, width: number, depth: number, centreX: number, centreZ: number,
    distance: (x: number, z: number) => number, options: ShoreSeaOptions = {}): THREE.Mesh {
    const o = { look: 'water' as SeaLook, deepAt: 130, rim: 1.6, waveScale: 0.075, lines: undefined as number | undefined,
        speed: 1, resolution: 128, segments: 1, ...options };
    const lava = o.look === 'lava';
    const base = new THREE.Color(color);
    const minX = centreX - width / 2;
    const minZ = centreZ - depth / 2;
    const columns = width >= depth ? o.resolution : Math.max(2, Math.round(o.resolution * width / depth));
    const rows = depth >= width ? o.resolution : Math.max(2, Math.round(o.resolution * depth / width));
    const data = new Uint8Array(columns * rows);
    for (let r = 0; r < rows; r++) {
        const z = minZ + ((r + 0.5) / rows) * depth;
        for (let c = 0; c < columns; c++) {
            const x = minX + ((c + 0.5) / columns) * width;
            data[r * columns + c] = Math.round(Math.min(1, distance(x, z) / o.deepAt) * 255);
        }
    }
    const texture = new THREE.DataTexture(data, columns, rows, THREE.RedFormat);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const material = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
            time: { value: 0 },
            uShallow: { value: lava ? tone(base, 1.0, 1.25, 1.4) : tone(base, 0.95, 1.22, 1.12) },
            uMid: { value: lava ? tone(base, 0.85, 0.5, 0.4) : tone(base, 0.32, 0.72, 1.12) },
            uDeep: { value: lava ? tone(base, 0.38, 0.14, 0.1) : tone(base, 0.1, 0.24, 0.62) },
            uFoam: { value: lava ? new THREE.Vector3(1.0, 0.86, 0.36) : new THREE.Vector3(0.92, 0.98, 1.0) },
            uLines: { value: o.lines ?? (lava ? 0.16 : 0.055) },
            uWaveScale: { value: o.waveScale },
            uRim: { value: o.rim / o.deepAt },
            uShoreDistance: { value: texture },
            uAreaMin: { value: new THREE.Vector2(minX, minZ) },
            uAreaSize: { value: new THREE.Vector2(width, depth) },
        }]),
        vertexShader,
        fragmentShader,
        fog: true,
    });
    // (merge clones values: the texture's the same one, kept to free.)
    material.uniforms.uShoreDistance.value = texture;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth, o.segments, o.segments).rotateX(-Math.PI / 2), material);
    mesh.position.set(centreX, 0, centreZ);
    let moving = true;
    mesh.onBeforeRender = () => {
        if (moving) material.uniforms.time.value = performance.now() / 1000 * o.speed;
    };
    mesh.userData.setMoving = (on: boolean) => { moving = on; };
    mesh.userData.free = () => texture.dispose();
    return mesh;
}
