// GymGrass.ts: the level's grass patches (LevelTypes `grass`), cut by a mower's blade: Mow's grass (games/mow
// world/GrassField.ts, world/GrassBlades.ts, mowing/MowingSystem.ts), one patch at a time, for the gym.
//
// A patch is a grid of `cell`-sized cells, each one clump of real blades (clumpGeometry: curved, tapering, each its own
// height, lean and shade, dark at the root, bright at the tip) in one InstancedMesh; one material sways them in the wind
// (a wave rolling across, gusts, a flutter) and parts them round the player and the blade (setPushers).
// Cutting (cut()): everything uncut in a capsule from the vehicle's middle out to its blade, the blade's radius across,
// goes: its instance swapped out (the last one takes its slot), its cell shown as mowed lawn on the ground under the
// patch (a texture with a texel a cell), lighter or darker by the way the mower was heading, so going up and down leaves
// stripes as on a real lawn. Each cut throws green chips (GRASS_FX.chips).
// The gym's grass grows back: once a patch is all cut, a few seconds later it grows again (GRASS_FX.grow: rising).

import * as THREE from 'three';
import { BendService } from 'core/services/BendService';
import type { LevelGrass } from '../level/LevelTypes';

/** The grass's effects, each with its switch (the Effects panel). */
export const GRASS_FX = { sway: true, chips: true, grow: true };

export const GRASS_DEFAULTS = { cell: 0.5, height: 0.5, color: '#4f9e3a', cutColor: '#9fd07a', lawn: '#3f7f31' } as const;
/** A patch all cut grows back this long after (s), over this long (s). */
const REGROW = { after: 4, over: 0.8 };
/** A cut cell's shade by the way the mower was heading: along +z / -z, +x / -x (Mow's PATH_SHADES). */
const PATH_SHADES = { up: 0.86, down: 1.12, left: 0.93, right: 1.05 };
/** A clump's spread (m across) per cell, and its random extra. */
const CLUMP_SPREAD = 1.6;
const CLUMP_JITTER = 0.35;
const CHIPS = { max: 90, perCell: 1, perCut: 8, life: 0.7, size: 0.07 };

/** Seeded random in [0, 1). */
function seeded(seed: number): () => number {
    let s = seed;
    return () => {
        s = (s * 9301 + 49297) % 233280;
        return s / 233280;
    };
}

/**
 * Mow's clump (GrassBlades.clumpGeometry): `blades` blades in a unit space (roots within ~0.45 of the middle, at most 1
 * tall), each a strip narrowing to its tip, bowed; vertex colours carry the root-to-tip gradient and each blade's shade.
 */
export function clumpGeometry(blades = 9, segments = 4, seed = 7): THREE.BufferGeometry {
    const random = seeded(seed);
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    for (let b = 0; b < blades; b++) {
        const ring = Math.sqrt((b + 0.5) / blades) * 0.42;
        const around = b * 2.39996 + random() * 0.6;
        const rootX = Math.cos(around) * ring;
        const rootZ = Math.sin(around) * ring;
        const height = 0.62 + random() * 0.38 - ring * 0.25;
        const width = 0.09 + random() * 0.06;
        const facing = random() * Math.PI * 2;
        const sideX = Math.cos(facing);
        const sideZ = Math.sin(facing);
        const bow = (random() - 0.35) * 0.45;
        const shade = 0.86 + random() * 0.26;
        const base = positions.length / 3;
        for (let k = 0; k <= segments; k++) {
            const t = k / segments;
            const y = height * t;
            const curve = bow * t * t;
            const cx = rootX - sideZ * curve;
            const cz = rootZ + sideX * curve;
            const light = (0.4 + 0.78 * Math.pow(t, 0.8)) * shade;
            if (k === segments) {
                positions.push(cx, y, cz);
                colors.push(light, light, light);
                break;
            }
            const half = (width / 2) * Math.pow(1 - t, 0.85);
            positions.push(cx - sideX * half, y, cz - sideZ * half, cx + sideX * half, y, cz + sideZ * half);
            colors.push(light, light, light, light, light, light);
        }
        for (let k = 0; k < segments - 1; k++) {
            const a = base + k * 2;
            indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const last = base + (segments - 1) * 2;
        indices.push(last, last + 1, last + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
}

const uniforms = {
    uTime: { value: 0 },
    /** The wind: its way on the ground (x, z), its strength (the share of a blade's height its tip moves); 0: still. */
    uWind: { value: new THREE.Vector3(0.86, -0.5, 0.32) },
    /** Up to two things parting the grass: (x, z, radius); radius 0: none. */
    uPushA: { value: new THREE.Vector3() },
    uPushB: { value: new THREE.Vector3() },
};

const VERTEX_HEAD = /* glsl */ `
    uniform float uTime;
    uniform vec3 uWind;
    uniform vec3 uPushA;
    uniform vec3 uPushB;
    vec2 grassPush(vec2 root, vec3 pusher) {
        if (pusher.z <= 0.0) return vec2(0.0);
        vec2 away = root - pusher.xy;
        float near = 1.0 - smoothstep(pusher.z * 0.3, pusher.z, length(away));
        return normalize(away + vec2(1e-4)) * near * 1.1;
    }
`;

/** Mow's sway (GrassBlades VERTEX_BODY), without its world bend: worked out in the world, turned back into the instance's frame. */
const VERTEX_BODY = /* glsl */ `
    #ifdef USE_INSTANCING
        vec3 gRoot = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
        vec2 gAcross = instanceMatrix[0].xz;
        vec2 gAlong = instanceMatrix[2].xz;
        float gHeight = length(instanceMatrix[1].xyz);
        float gH = clamp(position.y, 0.0, 1.0);
        vec2 gDir = uWind.xy;
        float gWave = sin(dot(gRoot.xz, gDir) * 0.45 - uTime * 2.1) * 0.5 + 0.5;
        float gGust = smoothstep(0.3, 0.95, 0.5 + 0.26 * sin(gRoot.x * 0.21 - uTime * 0.8) + 0.26 * sin(gRoot.z * 0.17 + gRoot.x * 0.06 + uTime * 0.55));
        vec2 gSway = gDir * uWind.z * (0.3 + 0.7 * gGust) * (0.55 + 0.45 * gWave);
        gSway += vec2(sin(uTime * 3.1 + gRoot.x * 2.3 + gRoot.z), cos(uTime * 2.7 + gRoot.z * 2.1 - gRoot.x)) * 0.045 * step(0.001, uWind.z);
        gSway += grassPush(gRoot.xz, uPushA) + grassPush(gRoot.xz, uPushB);
        float gLen = min(length(gSway), 1.2);
        gSway = normalize(gSway + vec2(1e-5)) * gLen;
        vec2 gDisp = gSway * gH * gH * gHeight;
        transformed.x += dot(gDisp, gAcross) / max(dot(gAcross, gAcross), 1e-5);
        transformed.z += dot(gDisp, gAlong) / max(dot(gAlong, gAlong), 1e-5);
        transformed.y *= 1.0 - 0.32 * gLen * gLen * gH;
    #endif
`;

function bladeMaterial(): THREE.MeshBasicMaterial {
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    material.customProgramCacheKey = () => 'gym-grass-blades';
    material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`);
    };
    return material;
}

/** One patch: its cells (uncut: their instance slot; cut: -1), its blades, its lawn and the lawn's cut map. */
class Patch {
    public readonly cols: number;
    public readonly rows: number;
    public readonly cell: number;
    public readonly x0: number;
    public readonly z0: number;
    /** Each cell's instance slot (-1: cut), and which cell each slot holds. */
    private readonly slotOf: Int32Array;
    private readonly cellOf: Int32Array;
    private readonly matrices: THREE.Matrix4[] = [];
    private readonly colors: THREE.Color[] = [];
    public readonly blades: THREE.InstancedMesh;
    public readonly lawn: THREE.Mesh;
    private readonly cutMap: THREE.DataTexture;
    private readonly lawnColor: THREE.Color;
    private readonly cutColor: THREE.Color;
    public left: number;
    /** All cut: seconds since; growing back: its progress (0..1). */
    public bare = 0;
    public growing = -1;

    public constructor(public readonly def: LevelGrass, geometry: THREE.BufferGeometry, material: THREE.Material) {
        this.cell = def.cell ?? GRASS_DEFAULTS.cell;
        this.cols = Math.max(1, Math.round(def.w / this.cell));
        this.rows = Math.max(1, Math.round(def.d / this.cell));
        this.x0 = def.x - this.cols * this.cell / 2;
        this.z0 = def.z - this.rows * this.cell / 2;
        const count = this.cols * this.rows;
        this.slotOf = new Int32Array(count);
        this.cellOf = new Int32Array(count);
        this.left = count;
        this.blades = new THREE.InstancedMesh(geometry, material, count);
        this.blades.name = 'Grass';
        const random = seeded(Math.abs(Math.round(def.x * 73 + def.z * 131)) + 1);
        const color = new THREE.Color(def.color ?? GRASS_DEFAULTS.color);
        const tint = new THREE.Color();
        const height = def.height ?? GRASS_DEFAULTS.height;
        const q = new THREE.Quaternion();
        for (let i = 0; i < count; i++) {
            const ix = i % this.cols;
            const iz = Math.floor(i / this.cols);
            const spread = this.cell * (CLUMP_SPREAD + random() * CLUMP_JITTER);
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI * 2);
            const matrix = new THREE.Matrix4().compose(
                new THREE.Vector3(this.x0 + (ix + 0.2 + random() * 0.6) * this.cell, 0, this.z0 + (iz + 0.2 + random() * 0.6) * this.cell),
                q, new THREE.Vector3(spread, height * (0.8 + random() * 0.4), spread));
            this.matrices.push(matrix);
            this.blades.setMatrixAt(i, matrix);
            this.colors.push(tint.copy(color).multiplyScalar(0.9 + random() * 0.2).clone());
            this.blades.setColorAt(i, this.colors[i]);
            this.slotOf[i] = i;
            this.cellOf[i] = i;
        }
        this.blades.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.blades.computeBoundingSphere();
        this.blades.frustumCulled = false;
        // The lawn under it: uncut, the lawn's colour; cut, the cut colour striped by heading (a texel a cell).
        // (Its texels in sRGB, as the colours are written.)
        this.lawnColor = new THREE.Color().setStyle(GRASS_DEFAULTS.lawn, THREE.NoColorSpace);
        this.cutColor = new THREE.Color().setStyle(def.cutColor ?? GRASS_DEFAULTS.cutColor, THREE.NoColorSpace);
        this.cutMap = new THREE.DataTexture(new Uint8Array(count * 4), this.cols, this.rows, THREE.RGBAFormat);
        this.cutMap.colorSpace = THREE.SRGBColorSpace;
        this.cutMap.magFilter = THREE.LinearFilter;
        this.clearLawn();
        // (Segmented, so it follows the world bend (core BendService) when that's on.)
        const [lawnW, lawnD] = [this.cols * this.cell, this.rows * this.cell];
        this.lawn = new THREE.Mesh(new THREE.PlaneGeometry(lawnW, lawnD, BendService.segmentsForSpan(lawnW), BendService.segmentsForSpan(lawnD)),
            new THREE.MeshStandardMaterial({ map: this.cutMap, roughness: 1 }));
        // (Flat, facing up, its texture's rows along +z: the plane's y flipped, then laid down (its +y to -z, so -y to +z).)
        this.lawn.rotation.x = -Math.PI / 2;
        this.lawn.scale.y = -1;
        this.lawn.position.set(def.x, 0.012, def.z);
        this.lawn.receiveShadow = true;
        this.lawn.name = 'Lawn';
    }

    private texel(index: number, color: THREE.Color, shade: number): void {
        const data = this.cutMap.image.data as Uint8Array;
        const c = (v: number) => Math.round(THREE.MathUtils.clamp(v * shade, 0, 1) * 255);
        data.set([c(color.r), c(color.g), c(color.b), 255], index * 4);
    }

    private clearLawn(): void {
        for (let i = 0; i < this.cols * this.rows; i++) this.texel(i, this.lawnColor, 1);
        this.cutMap.needsUpdate = true;
    }

    /** Cuts the cells inside the capsule; their middles' sum for the chips. Returns how many. */
    public cut(ax: number, az: number, bx: number, bz: number, radius: number, sum: THREE.Vector3): number {
        if (this.growing >= 0 || this.left === 0) return 0;
        const { cell, x0, z0, cols, rows } = this;
        const minIx = Math.max(0, Math.floor((Math.min(ax, bx) - radius - x0) / cell));
        const maxIx = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + radius - x0) / cell));
        const minIz = Math.max(0, Math.floor((Math.min(az, bz) - radius - z0) / cell));
        const maxIz = Math.min(rows - 1, Math.floor((Math.max(az, bz) + radius - z0) / cell));
        if (minIx > maxIx || minIz > maxIz) return 0;
        const abx = bx - ax;
        const abz = bz - az;
        const length2 = abx * abx + abz * abz;
        const shade = length2 < 1e-6 ? 1 : Math.abs(abz) >= Math.abs(abx) ? (abz > 0 ? PATH_SHADES.up : PATH_SHADES.down) : (abx > 0 ? PATH_SHADES.right : PATH_SHADES.left);
        const r2 = radius * radius;
        let cut = 0;
        for (let iz = minIz; iz <= maxIz; iz++) {
            for (let ix = minIx; ix <= maxIx; ix++) {
                const index = iz * cols + ix;
                if (this.slotOf[index] < 0) continue;
                const x = x0 + (ix + 0.5) * cell;
                const z = z0 + (iz + 0.5) * cell;
                const t = length2 > 0 ? THREE.MathUtils.clamp(((x - ax) * abx + (z - az) * abz) / length2, 0, 1) : 0;
                const dx = x - (ax + abx * t);
                const dz = z - (az + abz * t);
                if (dx * dx + dz * dz > r2) continue;
                this.remove(index);
                this.texel(index, this.cutColor, shade);
                sum.x += x;
                sum.z += z;
                cut++;
            }
        }
        if (cut) {
            this.cutMap.needsUpdate = true;
            this.blades.instanceMatrix.needsUpdate = true;
            if (this.blades.instanceColor) this.blades.instanceColor.needsUpdate = true;
        }
        return cut;
    }

    /** A cell's instance out: the last one standing takes its slot, the count drops. */
    private remove(index: number): void {
        const slot = this.slotOf[index];
        const last = this.left - 1;
        if (slot !== last) {
            const moved = this.cellOf[last];
            const matrix = new THREE.Matrix4();
            const color = new THREE.Color();
            this.blades.getMatrixAt(last, matrix);
            this.blades.setMatrixAt(slot, matrix);
            if (this.blades.instanceColor) { this.blades.getColorAt(last, color); this.blades.setColorAt(slot, color); }
            this.cellOf[slot] = moved;
            this.slotOf[moved] = slot;
        }
        this.slotOf[index] = -1;
        this.left = last;
        this.blades.count = last;
    }

    /** Everything back (grown again): every cell its own instance, the lawn uncut; `scale` its height (growing). */
    public regrow(scale: number): void {
        const count = this.cols * this.rows;
        const matrix = new THREE.Matrix4();
        const squash = new THREE.Matrix4().makeScale(1, Math.max(0.001, scale), 1);
        for (let i = 0; i < count; i++) {
            if (this.left !== count) { this.slotOf[i] = i; this.cellOf[i] = i; }
            this.blades.setMatrixAt(i, matrix.copy(this.matrices[i]).multiply(squash));
        }
        if (this.left !== count) {
            // (Its colours back in their own slots: shuffled by the cutting.)
            for (let i = 0; i < count; i++) this.blades.setColorAt(i, this.colors[i]);
            if (this.blades.instanceColor) this.blades.instanceColor.needsUpdate = true;
            this.left = count;
            this.blades.count = count;
            this.clearLawn();
        }
        this.blades.instanceMatrix.needsUpdate = true;
    }

    public dispose(): void {
        this.blades.removeFromParent();
        this.blades.dispose();
        this.lawn.removeFromParent();
        this.lawn.geometry.dispose();
        (this.lawn.material as THREE.Material).dispose();
        this.cutMap.dispose();
    }
}

export class GymGrass {
    public readonly group = new THREE.Group();
    private readonly patches: Patch[] = [];
    private readonly geometry = clumpGeometry();
    private readonly material = bladeMaterial();
    private readonly chips: THREE.InstancedMesh;
    private readonly chipState: { position: THREE.Vector3; velocity: THREE.Vector3; spin: THREE.Euler; life: number }[] = [];
    private readonly sum = new THREE.Vector3();

    /** `grown`: a patch grew back (all cut, then a moment later). */
    public constructor(defs: readonly LevelGrass[], private readonly grown?: () => void) {
        this.group.name = 'Grass';
        for (const def of defs) {
            const patch = new Patch(def, this.geometry, this.material);
            this.patches.push(patch);
            this.group.add(patch.lawn, patch.blades);
        }
        this.chips = new THREE.InstancedMesh(new THREE.PlaneGeometry(CHIPS.size, CHIPS.size * 1.6),
            new THREE.MeshBasicMaterial({ color: GRASS_DEFAULTS.cutColor, side: THREE.DoubleSide }), CHIPS.max);
        this.chips.count = 0;
        this.chips.frustumCulled = false;
        this.group.add(this.chips);
    }

    public get empty(): boolean { return this.patches.length === 0; }

    /**
     * Cuts what's uncut in a capsule from (ax, az) to (bx, bz), `radius` across (a vehicle's middle out to its blade).
     * Returns how many cells; throws chips where they were.
     */
    public cut(ax: number, az: number, bx: number, bz: number, radius: number, y = 0): number {
        let total = 0;
        this.sum.set(0, 0, 0);
        for (const patch of this.patches) {
            const cut = patch.cut(ax, az, bx, bz, radius, this.sum);
            if (cut && patch.left === 0) patch.bare = 0;
            total += cut;
        }
        if (total && GRASS_FX.chips) this.throwChips(this.sum.x / total, y, this.sum.z / total, Math.min(CHIPS.perCut, total * CHIPS.perCell), radius);
        return total;
    }

    /** Who parts the grass this frame: the player (feet) and the blade (its middle, its radius). */
    public setPushers(player: THREE.Vector3 | undefined, playerRadius: number, blade: THREE.Vector3 | undefined, bladeRadius: number): void {
        uniforms.uPushA.value.set(player?.x ?? 0, player?.z ?? 0, player ? playerRadius : 0);
        uniforms.uPushB.value.set(blade?.x ?? 0, blade?.z ?? 0, blade ? bladeRadius : 0);
    }

    private throwChips(x: number, y: number, z: number, count: number, spread: number): void {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 1.5 + Math.random() * 2.5;
            const chip = {
                position: new THREE.Vector3(x + Math.cos(angle) * spread * 0.4, y + 0.15, z + Math.sin(angle) * spread * 0.4),
                velocity: new THREE.Vector3(Math.cos(angle) * speed, 2.5 + Math.random() * 2.5, Math.sin(angle) * speed),
                spin: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
                life: CHIPS.life * (0.7 + Math.random() * 0.6),
            };
            if (this.chipState.length >= CHIPS.max) this.chipState.shift();
            this.chipState.push(chip);
        }
    }

    /** Each frame: the wind's time, the chips flying, a bare patch growing back. */
    public update(delta: number): void {
        uniforms.uTime.value += delta;
        uniforms.uWind.value.z = GRASS_FX.sway ? 0.32 : 0;
        const matrix = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const scale = new THREE.Vector3();
        let n = 0;
        for (let i = this.chipState.length - 1; i >= 0; i--) {
            const chip = this.chipState[i];
            chip.life -= delta;
            if (chip.life <= 0 || chip.position.y < 0) { this.chipState.splice(i, 1); continue; }
            chip.velocity.y -= 14 * delta;
            chip.position.addScaledVector(chip.velocity, delta);
            chip.spin.x += 9 * delta;
            chip.spin.z += 7 * delta;
            scale.setScalar(Math.min(1, chip.life / 0.25));
            this.chips.setMatrixAt(n++, matrix.compose(chip.position, q.setFromEuler(chip.spin), scale));
        }
        this.chips.count = n;
        if (n) this.chips.instanceMatrix.needsUpdate = true;
        for (const patch of this.patches) {
            if (patch.growing >= 0) {
                patch.growing = Math.min(1, patch.growing + delta / REGROW.over);
                const t = patch.growing;
                patch.regrow(GRASS_FX.grow ? 1 - (1 - t) * (1 - t) : 1);
                if (t >= 1) patch.growing = -1;
            } else if (patch.left === 0 && (patch.bare += delta) >= REGROW.after) {
                patch.growing = 0;
                patch.regrow(GRASS_FX.grow ? 0 : 1);
                this.grown?.();
            }
        }
    }

    /** How much is left standing, and of how much (all patches). */
    public get progress(): { left: number; total: number } {
        return this.patches.reduce((sum, patch) => ({ left: sum.left + patch.left, total: sum.total + patch.cols * patch.rows }), { left: 0, total: 0 });
    }

    public dispose(): void {
        for (const patch of this.patches) patch.dispose();
        this.geometry.dispose();
        this.material.dispose();
        this.chips.removeFromParent();
        this.chips.geometry.dispose();
        (this.chips.material as THREE.Material).dispose();
        this.group.removeFromParent();
    }
}
