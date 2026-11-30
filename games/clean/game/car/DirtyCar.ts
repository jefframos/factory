// DirtyCar.ts
//
// A car to clean: its model (tools/build-cars.mjs: one mesh, colours in its vertices, each vertex saying which wheel it's of)
// cut finer and rounded off (each piece smoothed, its shading soft but for its sharp edges: not low poly), so the dirt can be
// held at many points over it (a `dirt` amount at each, 1 dirty to 0 clean). The material draws that as mud, in patches (a
// noise over the car's own space), so it never looks like a soft gradient. The sponge takes dirt off where it touches, as
// much as it's moved; how clean the car is counts what can be reached, each bit by its area.
//
// Its wheels roll as it drives (the material turns them round their hubs, as far as it's gone); parked, where they stopped
// is kept in the car's own shape (settle), so the sponge and the dirt are where they're seen.
//
// The low model is kept, unseen, for the sponge to find the car under a finger (collider). Parked, it's also drawn off screen
// from where the player sees it (the camera, all the way round the turntable), each face in its own colour: only the faces
// that show are dirty and counted (what's under a bumper, inside an arch, behind a wheel can't be reached).

import * as THREE from 'three';

/** How the player sees the car: the camera's field (degrees), how far and how high (degrees) it is, where it looks. */
export interface CarView {
    fov: number;
    distance: number;
    tilt: number;
    targetY: number;
}
/** Sized so its length is this (world units), cut this many times finer (each time, a face into four). */
export const CAR = { length: 3.4, finer: 2 };
/**
 * The rounding: passes of Taubin smoothing (a step in to its neighbours' middle, `lambda`, then back out, `mu`: rounder,
 * not smaller), and the shading's crease (degrees: faces meeting sharper than this keep a hard edge).
 */
export const SMOOTH = { passes: 8, lambda: 0.5, mu: -0.53, crease: 60 };
/** The faces that show: drawn from this many turns of the table, this many pixels square; a face showing this many at least. */
const SEEN = { turns: 24, size: 320, least: 3 };
/**
 * The look, live (the debug panel's Tuning changes it as it's drawn): the mud's colours, how patchy (its noise's scales) and
 * how much it darkens the paint under it; wet where the sponge has been: drying in `wetDry` seconds, the paint that much
 * darker, a shine on it (strength, how tight) and a sheen at its edges.
 */
export const LOOK = {
    mudLight: '#7a5634', mudDark: '#3e2a18', mudScale: 3.2, mudFine: 9, mudDim: 0.25,
    wetDry: 2.6, wetDarken: 0.2, wetShine: 0.85, wetTight: 40, wetSheen: 0.22,
    /** Wet: drawn towards this darker blue (multiplied), this much, drying with it. */
    wetTint: '#4f78b4', wetTintAmount: 0.45,
};

/**
 * What each face is made of (tools/build-cars.mjs: _MAT), and how it looks: `refl` how much of the garage it mirrors face on
 * (more at a slant), `rough` how blurred that is, `spec` its highlight, `base` its own colour's share (glass is dark), `metal`
 * its colour tinting the reflection (chrome), `glow` light of its own. Mud dulls it all; water brings some back.
 */
export const STUFF = {
    paint: { refl: 0.06, rough: 0.08, spec: 0.9, base: 1, metal: 0, glow: 0 },
    glass: { refl: 0.22, rough: 0, spec: 1.3, base: 0.28, metal: 0, glow: 0 },
    chrome: { refl: 0.7, rough: 0.12, spec: 1, base: 1, metal: 1, glow: 0 },
    rubber: { refl: 0.02, rough: 0.9, spec: 0.04, base: 0.85, metal: 0, glow: 0 },
    plastic: { refl: 0.05, rough: 0.55, spec: 0.25, base: 1, metal: 0, glow: 0 },
    light: { refl: 0.15, rough: 0.05, spec: 1, base: 1, metal: 0, glow: 0.85 },
};
const STUFF_ORDER = ['paint', 'glass', 'chrome', 'rubber', 'plastic', 'light'] as const;
/** LOOK as the material reads it (every car's): brought up to date each frame (DirtyCar.update). */
const SHARED = {
    uMud: { value: new THREE.Color(LOOK.mudLight) },
    uDark: { value: new THREE.Color(LOOK.mudDark) },
    uMudScale: { value: LOOK.mudScale },
    uMudFine: { value: LOOK.mudFine },
    uMudDim: { value: LOOK.mudDim },
    uWetDry: { value: LOOK.wetDry },
    uWetDarken: { value: LOOK.wetDarken },
    uWetShine: { value: LOOK.wetShine },
    uWetTight: { value: LOOK.wetTight },
    uWetSheen: { value: LOOK.wetSheen },
    uWetTint: { value: new THREE.Color(LOOK.wetTint) },
    uWetTintAmount: { value: LOOK.wetTintAmount },
    /** The garage as the car mirrors it (DirtyCar.setEnvironment), and its blurriest level. */
    uEnv: { value: null as THREE.Texture | null },
    uEnvBlur: { value: 0 },
    uRefl: { value: STUFF_ORDER.map((k) => STUFF[k].refl) },
    uRough: { value: STUFF_ORDER.map((k) => STUFF[k].rough) },
    uSpec: { value: STUFF_ORDER.map((k) => STUFF[k].spec) },
    uBase: { value: STUFF_ORDER.map((k) => STUFF[k].base) },
    uMetal: { value: STUFF_ORDER.map((k) => STUFF[k].metal) },
    uGlow: { value: STUFF_ORDER.map((k) => STUFF[k].glow) },
};
/** What's not counted (nor dirty): faces turned down past this, and those this low (of the car's height). */
const UNDER = { facing: -0.55, low: 0.06 };

/** A wheel's hub (the car's own space) and its radius. */
interface Hub {
    x: number;
    y: number;
    z: number;
    r: number;
}

export class DirtyCar {
    /** The garage as every car mirrors it (a cube rendered once from where the car stands), its mip levels. */
    public static setEnvironment(texture: THREE.Texture, levels: number): void {
        SHARED.uEnv.value = texture;
        SHARED.uEnvBlur.value = levels;
    }

    /** The car: moved and turned by the scene (it drives in, the turntable turns it). */
    public readonly group = new THREE.Group();
    /** The low model, unseen: what a finger's ray is tested against. */
    public readonly collider: THREE.Mesh;
    private readonly mesh: THREE.Mesh;
    private readonly material: THREE.MeshLambertMaterial;
    private readonly uniforms = { wash: { value: 1 }, roll: { value: 0 }, time: { value: 0 }, paint: { value: new THREE.Color() }, painted: { value: 0 } };
    private readonly hubs: Map<number, Hub>;
    private readonly positions: Float32Array;
    private readonly normals: Float32Array;
    private readonly wheel: Float32Array;
    private readonly dirt: Float32Array;
    private readonly weight: Float32Array;
    private readonly dirtAttribute: THREE.BufferAttribute;
    /** When each point was last wet (seconds; the material dries it from then). */
    private readonly wetAt: Float32Array;
    private readonly wetAttribute: THREE.BufferAttribute;
    /** Points by grid cell (`cell` across): those near a spot, found quickly. */
    private readonly grid = new Map<number, number[]>();
    private readonly cell: number;
    private total = 0;
    private left = 0;
    /** Each low face became this many (as it was cut when it was made: Tuning may change CAR.finer since). */
    private readonly pieces: number;
    private shadow?: THREE.Mesh;
    /** The low faces the player can see (settle), once known. */
    private shows: Set<number> | null = null;

    /**
     * `reach`: the sponge's radius (the grid's cells are as big); `seen`: drawn for what the player can see, before it drives
     * in, so the dirt it arrives with is the dirt there is (no renderer: all of it but underneath).
     */
    public constructor(model: THREE.Object3D, reach: number, seen?: { renderer: THREE.WebGLRenderer; view: CarView }) {
        const low = merged(model);
        this.collider = new THREE.Mesh(low, new THREE.MeshBasicMaterial({ visible: false }));
        this.hubs = hubsOf(low);
        this.pieces = 4 ** CAR.finer;
        const geometry = finer(low, CAR.finer);
        smooth(geometry);
        this.positions = geometry.attributes.position.array as Float32Array;
        this.normals = geometry.attributes.normal.array as Float32Array;
        this.wheel = geometry.attributes.wheel.array as Float32Array;
        // Each point's hub (its wheel's), for the material to roll it round.
        const count = this.positions.length / 3;
        const hub = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            const h = this.hubs.get(this.wheel[i]);
            if (h) hub.set([h.x, h.y, h.z, h.r], i * 4);
        }
        geometry.setAttribute('hub', new THREE.BufferAttribute(hub, 4));
        this.dirt = new Float32Array(count);
        this.weight = new Float32Array(count);
        this.dirtAttribute = new THREE.BufferAttribute(this.dirt, 1);
        this.dirtAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('dirt', this.dirtAttribute);
        this.wetAt = new Float32Array(count).fill(-1000);
        this.wetAttribute = new THREE.BufferAttribute(this.wetAt, 1);
        this.wetAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('wetAt', this.wetAttribute);
        this.cell = reach;
        this.shows = seen ? facesSeen(low, seen.renderer, seen.view) : null;
        this.fill(this.shows);
        this.material = dirtyMaterial(this.uniforms);
        this.mesh = new THREE.Mesh(geometry, this.material);
        this.group.add(this.shadowUnder(low), this.mesh, this.collider);
    }

    /** A soft dark patch on the floor under it, as big as it (cheap: one quad, a gradient), that grounds it. */
    private shadowUnder(low: THREE.BufferGeometry): THREE.Mesh {
        low.computeBoundingBox();
        const box = low.boundingBox!;
        if (!shadowTexture) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 128;
            const g = canvas.getContext('2d')!;
            const fade = g.createRadialGradient(64, 64, 8, 64, 64, 64);
            fade.addColorStop(0, 'rgba(0,0,0,0.75)');
            fade.addColorStop(0.55, 'rgba(0,0,0,0.45)');
            fade.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = fade;
            g.fillRect(0, 0, 128, 128);
            shadowTexture = new THREE.CanvasTexture(canvas);
        }
        const shadow = new THREE.Mesh(
            new THREE.PlaneGeometry((box.max.x - box.min.x) * 1.25, (box.max.z - box.min.z) * 1.45),
            new THREE.MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false }),
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.012;
        shadow.renderOrder = -1;
        this.shadow = shadow;
        return shadow;
    }

    /** How clean it is (0 to 1). */
    public get clean(): number {
        return this.total > 0 ? 1 - Math.max(0, this.left) / this.total : 1;
    }

    /** The clock its wet places dry by, and the look as it's tuned (each frame). */
    public update(): void {
        this.uniforms.time.value = performance.now() / 1000;
        SHARED.uMud.value.set(LOOK.mudLight);
        SHARED.uDark.value.set(LOOK.mudDark);
        SHARED.uMudScale.value = LOOK.mudScale;
        SHARED.uMudFine.value = LOOK.mudFine;
        SHARED.uMudDim.value = LOOK.mudDim;
        SHARED.uWetDry.value = Math.max(0.1, LOOK.wetDry);
        SHARED.uWetDarken.value = LOOK.wetDarken;
        SHARED.uWetShine.value = LOOK.wetShine;
        SHARED.uWetTight.value = LOOK.wetTight;
        SHARED.uWetSheen.value = LOOK.wetSheen;
        SHARED.uWetTint.value.set(LOOK.wetTint);
        SHARED.uWetTintAmount.value = LOOK.wetTintAmount;
        STUFF_ORDER.forEach((k, i) => {
            SHARED.uRefl.value[i] = STUFF[k].refl;
            SHARED.uRough.value[i] = STUFF[k].rough;
            SHARED.uSpec.value[i] = STUFF[k].spec;
            SHARED.uBase.value[i] = STUFF[k].base;
            SHARED.uMetal.value[i] = STUFF[k].metal;
            SHARED.uGlow.value[i] = STUFF[k].glow;
        });
    }

    /**
     * A new colour for its paint, and only its paint (glass, chrome, tyres, trim and lights as they were): its shades kept (a
     * two-tone car stays two-tone, lighter and darker of the new colour). `null`: its own paint again.
     */
    public paint(color: THREE.ColorRepresentation | null): void {
        this.uniforms.painted.value = color === null ? 0 : 1;
        if (color !== null) this.uniforms.paint.value.set(color);
    }

    /** Debug: dirty all over again (where it was), unwashed. */
    public dirtyAgain(): void {
        this.uniforms.wash.value = 1;
        this.fill(this.shows);
    }

    /** Its wheels rolled as far as it's driven (world units, forward +x). */
    public setRoll(distance: number): void {
        this.uniforms.roll.value = distance;
    }

    /**
     * Parked: where its wheels stopped kept in its own shape (the sponge, the dirt and the ray all where it's seen). A wheel's
     * faces that rolled out of sight (`seen`: drawn again) stop counting, unseen; nothing that can be seen changes.
     */
    public settle(seen?: { renderer: THREE.WebGLRenderer; view: CarView }): void {
        const roll = this.uniforms.roll.value;
        if (roll) {
            const mesh = this.mesh.geometry;
            this.rollPoints(this.positions, this.normals, this.wheel, roll);
            mesh.attributes.position.needsUpdate = true;
            mesh.attributes.normal.needsUpdate = true;
            const low = this.collider.geometry;
            this.rollPoints(low.attributes.position.array as Float32Array, low.attributes.normal.array as Float32Array, low.attributes.wheel.array as Float32Array, roll);
            low.attributes.position.needsUpdate = true;
            low.computeBoundingSphere();
            low.computeBoundingBox();
            this.uniforms.roll.value = 0;
        }
        if (!seen) return;
        const shows = facesSeen(this.collider.geometry, seen.renderer, seen.view);
        const count = this.positions.length / 3;
        for (let i = 0; i < count; i += 3) {
            if (!this.wheel[i] || !this.weight[i] || shows.has(Math.floor(i / 3 / this.pieces))) continue;
            for (let k = 0; k < 3; k++) {
                this.left -= this.dirt[i + k] * this.weight[i + k];
                this.total -= this.weight[i + k];
                this.dirt[i + k] = 0;
                this.weight[i + k] = 0;
            }
        }
        this.dirtAttribute.needsUpdate = true;
    }

    /** Points of the wheels turned round their hubs, as the material turns them for `roll`. */
    private rollPoints(positions: Float32Array, normals: Float32Array, wheel: Float32Array, roll: number): void {
        for (let i = 0; i < wheel.length; i++) {
            const h = this.hubs.get(wheel[i]);
            if (!h) continue;
            const a = -roll / Math.max(h.r, 0.001);
            const c = Math.cos(a);
            const s = Math.sin(a);
            const x = positions[i * 3] - h.x;
            const y = positions[i * 3 + 1] - h.y;
            positions[i * 3] = x * c - y * s + h.x;
            positions[i * 3 + 1] = x * s + y * c + h.y;
            const nx = normals[i * 3];
            const ny = normals[i * 3 + 1];
            normals[i * 3] = nx * c - ny * s;
            normals[i * 3 + 1] = nx * s + ny * c;
        }
    }

    /**
     * The dirt as it starts: on every face that faces up enough, isn't under it, and (`shows`: the low faces that can be
     * seen) can be reached; each point's share of its face's area. And the grid of those points.
     */
    private fill(shows: Set<number> | null): void {
        const count = this.positions.length / 3;
        const pieces = this.pieces;
        let bottom = Infinity;
        let top = -Infinity;
        for (let i = 1; i < this.positions.length; i += 3) {
            bottom = Math.min(bottom, this.positions[i]);
            top = Math.max(top, this.positions[i]);
        }
        const height = top - bottom;
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const ab = new THREE.Vector3();
        const ac = new THREE.Vector3();
        this.total = 0;
        for (let i = 0; i < count; i += 3) {
            a.fromArray(this.positions, i * 3);
            b.fromArray(this.positions, i * 3 + 3);
            c.fromArray(this.positions, i * 3 + 6);
            ab.subVectors(b, a);
            ac.subVectors(c, a);
            const facing = ab.clone().cross(ac);
            const area = facing.length() / 2;
            const up = area > 0 ? facing.y / (area * 2) : 0;
            const low = (a.y + b.y + c.y) / 3 - bottom < UNDER.low * height;
            const showing = !shows || shows.has(Math.floor(i / 3 / pieces));
            const counted = up > UNDER.facing && !low && showing;
            for (let k = 0; k < 3; k++) {
                this.dirt[i + k] = counted ? 1 : 0;
                this.weight[i + k] = counted ? area / 3 : 0;
                this.total += counted ? area / 3 : 0;
            }
        }
        this.left = this.total;
        this.dirtAttribute.needsUpdate = true;
        this.grid.clear();
        for (let i = 0; i < count; i++) {
            if (!this.weight[i]) continue;
            const key = this.key(this.positions[i * 3], this.positions[i * 3 + 1], this.positions[i * 3 + 2]);
            const list = this.grid.get(key);
            if (list) list.push(i);
            else this.grid.set(key, [i]);
        }
    }

    private key(x: number, y: number, z: number): number {
        return cellKey(Math.floor(x / this.cell), Math.floor(y / this.cell), Math.floor(z / this.cell));
    }

    /**
     * The sponge at a point (the car's own space), facing `normal`: dirt off within `radius`, most at its middle, `amount`
     * of it (how much it was moved). Only what faces the sponge (not through the car to its other side). The clean that came.
     */
    public scrub(point: THREE.Vector3, normal: THREE.Vector3, radius: number, amount: number): number {
        const r2 = radius * radius;
        const before = this.left;
        const now = performance.now() / 1000;
        let changed = false;
        let wet = false;
        const span = Math.ceil(radius / this.cell);
        const cx = Math.floor(point.x / this.cell);
        const cy = Math.floor(point.y / this.cell);
        const cz = Math.floor(point.z / this.cell);
        for (let x = cx - span; x <= cx + span; x++) for (let y = cy - span; y <= cy + span; y++) for (let z = cz - span; z <= cz + span; z++) {
            const list = this.grid.get(cellKey(x, y, z));
            if (!list) continue;
            for (const i of list) {
                const dx = this.positions[i * 3] - point.x;
                const dy = this.positions[i * 3 + 1] - point.y;
                const dz = this.positions[i * 3 + 2] - point.z;
                const d2 = dx * dx + dy * dy + dz * dz;
                if (d2 > r2) continue;
                if (this.normals[i * 3] * normal.x + this.normals[i * 3 + 1] * normal.y + this.normals[i * 3 + 2] * normal.z < 0.15) continue;
                // Wet now (clean or not), drying from here.
                this.wetAt[i] = now;
                wet = true;
                const dirt = this.dirt[i];
                if (dirt <= 0) continue;
                const next = Math.max(0, dirt - amount * (1 - d2 / r2));
                this.left -= (dirt - next) * this.weight[i];
                this.dirt[i] = next;
                changed = true;
            }
        }
        if (changed) this.dirtAttribute.needsUpdate = true;
        if (wet) this.wetAttribute.needsUpdate = true;
        return this.total > 0 ? (before - this.left) / this.total : 0;
    }

    /** All that's left, gone (in `seconds`): the last of it washed off once it's nearly clean. */
    public finish(seconds: number): Promise<void> {
        return new Promise((done) => {
            const from = this.uniforms.wash.value;
            const start = performance.now();
            const step = () => {
                const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
                this.uniforms.wash.value = from * (1 - t);
                if (t < 1) requestAnimationFrame(step);
                else {
                    this.left = 0;
                    done();
                }
            };
            step();
        });
    }

    public dispose(): void {
        this.shadow?.geometry.dispose();
        (this.shadow?.material as THREE.Material | undefined)?.dispose();
        this.mesh.geometry.dispose();
        this.collider.geometry.dispose();
        this.material.dispose();
        (this.collider.material as THREE.Material).dispose();
    }
}

/** The shadow's gradient (every car's). */
let shadowTexture: THREE.CanvasTexture | null = null;

const cellKey = (x: number, y: number, z: number): number => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;

// ---------------------------------------------------------------- building it

/**
 * The model's meshes as one, in its own space, laid along x (its front +x), its middle over the origin, standing on y 0,
 * CAR.length long. Each face its own corners (flat); `wheel`: which wheel each corner's of (0: the body).
 */
function merged(model: THREE.Object3D): THREE.BufferGeometry {
    model.updateMatrixWorld(true);
    const positions: number[] = [];
    const colors: number[] = [];
    const wheels: number[] = [];
    const stuffs: number[] = [];
    const v = new THREE.Vector3();
    model.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
        const { position, color } = source.attributes;
        const wheel = source.attributes._wheel;
        const stuff = source.attributes._mat;
        for (let i = 0; i < position.count; i++) {
            v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
            positions.push(v.x, v.y, v.z);
            colors.push(color ? color.getX(i) : 0.8, color ? color.getY(i) : 0.8, color ? color.getZ(i) : 0.8);
            wheels.push(wheel ? Math.round(wheel.getX(i)) : 0);
            stuffs.push(stuff ? Math.round(stuff.getX(i)) : 0);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('wheel', new THREE.Float32BufferAttribute(wheels, 1));
    geometry.setAttribute('mat', new THREE.Float32BufferAttribute(stuffs, 1));
    geometry.computeBoundingBox();
    let box = geometry.boundingBox!;
    // (Its long side along x: the cars come along z; turned, they face +x.)
    if (box.max.z - box.min.z > box.max.x - box.min.x) geometry.rotateY(Math.PI / 2);
    geometry.computeBoundingBox();
    box = geometry.boundingBox!;
    const size = box.max.x - box.min.x;
    geometry.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    geometry.scale(CAR.length / size, CAR.length / size, CAR.length / size);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

/** Each wheel's hub (the middle of its points) and radius (half its height). */
function hubsOf(geometry: THREE.BufferGeometry): Map<number, Hub> {
    const position = geometry.attributes.position;
    const wheel = geometry.attributes.wheel;
    const boxes = new Map<number, THREE.Box3>();
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        const id = wheel.getX(i);
        if (!id) continue;
        if (!boxes.has(id)) boxes.set(id, new THREE.Box3());
        boxes.get(id)!.expandByPoint(v.fromBufferAttribute(position, i));
    }
    const hubs = new Map<number, Hub>();
    for (const [id, box] of boxes) {
        const middle = box.getCenter(new THREE.Vector3());
        hubs.set(id, { x: middle.x, y: middle.y, z: middle.z, r: (box.max.y - box.min.y) / 2 });
    }
    return hubs;
}

/** Each face cut into four (its corners and the middles of its sides), `times` times; its colour and wheel kept. */
function finer(source: THREE.BufferGeometry, times: number): THREE.BufferGeometry {
    let positions = Array.from(source.attributes.position.array as Float32Array);
    let colors = Array.from(source.attributes.color.array as Float32Array);
    let wheels = Array.from(source.attributes.wheel.array as Float32Array);
    let stuffs = Array.from(source.attributes.mat.array as Float32Array);
    for (let t = 0; t < times; t++) {
        const p: number[] = [];
        const c: number[] = [];
        const w: number[] = [];
        const s: number[] = [];
        for (let i = 0; i < positions.length; i += 9) {
            const A = positions.slice(i, i + 3);
            const B = positions.slice(i + 3, i + 6);
            const C = positions.slice(i + 6, i + 9);
            const mid = (u: number[], q: number[]) => [(u[0] + q[0]) / 2, (u[1] + q[1]) / 2, (u[2] + q[2]) / 2];
            const AB = mid(A, B);
            const BC = mid(B, C);
            const CA = mid(C, A);
            p.push(...A, ...AB, ...CA, ...AB, ...B, ...BC, ...CA, ...BC, ...C, ...AB, ...BC, ...CA);
            const color = colors.slice(i, i + 3);
            const wheel = wheels[i / 3];
            const stuff = stuffs[i / 3];
            for (let k = 0; k < 12; k++) {
                c.push(...color);
                w.push(wheel);
                s.push(stuff);
            }
        }
        positions = p;
        colors = c;
        wheels = w;
        stuffs = s;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('wheel', new THREE.Float32BufferAttribute(wheels, 1));
    geometry.setAttribute('mat', new THREE.Float32BufferAttribute(stuffs, 1));
    return geometry;
}

/**
 * Rounded off: the points that are the same place made one (each piece of the car its own: the body, a mirror, a wheel),
 * smoothed (Taubin: in to their neighbours' middle, back out, SMOOTH.passes times), and given soft normals but where faces
 * meet sharper than SMOOTH.crease (a hard edge kept). Faces keep their own corners (and colours) after.
 */
function smooth(geometry: THREE.BufferGeometry): void {
    const positions = geometry.attributes.position.array as Float32Array;
    const corners = positions.length / 3;
    // The same place, one point.
    const ids = new Int32Array(corners);
    const where = new Map<string, number>();
    const points: number[] = [];
    for (let i = 0; i < corners; i++) {
        const key = `${Math.round(positions[i * 3] * 1e4)},${Math.round(positions[i * 3 + 1] * 1e4)},${Math.round(positions[i * 3 + 2] * 1e4)}`;
        let id = where.get(key);
        if (id === undefined) {
            id = points.length / 3;
            where.set(key, id);
            points.push(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
        }
        ids[i] = id;
    }
    const count = points.length / 3;
    const p = new Float32Array(points);
    // Each point's neighbours (along the faces' sides).
    const near: Set<number>[] = Array.from({ length: count }, () => new Set());
    for (let f = 0; f < corners; f += 3) {
        const [a, b, c] = [ids[f], ids[f + 1], ids[f + 2]];
        near[a].add(b).add(c);
        near[b].add(a).add(c);
        near[c].add(a).add(b);
    }
    const lists = near.map((set) => Int32Array.from(set));
    const next = new Float32Array(p.length);
    const step = (by: number) => {
        for (let i = 0; i < count; i++) {
            const list = lists[i];
            if (!list.length) {
                next.set(p.subarray(i * 3, i * 3 + 3), i * 3);
                continue;
            }
            let x = 0;
            let y = 0;
            let z = 0;
            for (let k = 0; k < list.length; k++) {
                x += p[list[k] * 3];
                y += p[list[k] * 3 + 1];
                z += p[list[k] * 3 + 2];
            }
            const n = list.length;
            next[i * 3] = p[i * 3] + by * (x / n - p[i * 3]);
            next[i * 3 + 1] = p[i * 3 + 1] + by * (y / n - p[i * 3 + 1]);
            next[i * 3 + 2] = p[i * 3 + 2] + by * (z / n - p[i * 3 + 2]);
        }
        p.set(next);
    };
    for (let pass = 0; pass < SMOOTH.passes; pass++) {
        step(SMOOTH.lambda);
        step(SMOOTH.mu);
    }
    for (let i = 0; i < corners; i++) positions.set(p.subarray(ids[i] * 3, ids[i] * 3 + 3), i * 3);
    // Soft normals, hard where faces meet sharper than the crease: each corner's, from the faces at its point that are
    // within the crease of its own (each by its area).
    const faces = corners / 3;
    const faceNormal = new Float32Array(faces * 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let f = 0; f < faces; f++) {
        a.fromArray(positions, f * 9);
        b.fromArray(positions, f * 9 + 3).sub(a);
        c.fromArray(positions, f * 9 + 6).sub(a);
        b.cross(c);
        faceNormal.set([b.x, b.y, b.z], f * 3);
    }
    const facesAt: number[][] = Array.from({ length: count }, () => []);
    for (let i = 0; i < corners; i++) facesAt[ids[i]].push(Math.floor(i / 3));
    const crease = Math.cos(THREE.MathUtils.degToRad(SMOOTH.crease));
    const normals = new Float32Array(corners * 3);
    for (let i = 0; i < corners; i++) {
        const own = Math.floor(i / 3);
        const ox = faceNormal[own * 3];
        const oy = faceNormal[own * 3 + 1];
        const oz = faceNormal[own * 3 + 2];
        const ol = Math.hypot(ox, oy, oz) || 1;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        for (const g of facesAt[ids[i]]) {
            const gx = faceNormal[g * 3];
            const gy = faceNormal[g * 3 + 1];
            const gz = faceNormal[g * 3 + 2];
            const gl = Math.hypot(gx, gy, gz) || 1;
            if ((ox * gx + oy * gy + oz * gz) / (ol * gl) < crease) continue;
            nx += gx;
            ny += gy;
            nz += gz;
        }
        const l = Math.hypot(nx, ny, nz) || 1;
        normals[i * 3] = nx / l;
        normals[i * 3 + 1] = ny / l;
        normals[i * 3 + 2] = nz / l;
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.attributes.position.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}

// ---------------------------------------------------------------- what the player sees

/**
 * The low model's faces that the player can see: drawn (off screen) from the camera, the turntable turned SEEN.turns times,
 * each face in a colour of its own number; the numbers read back from the pixels. A face showing a few pixels at least.
 */
function facesSeen(low: THREE.BufferGeometry, renderer: THREE.WebGLRenderer, view: CarView): Set<number> {
    const faces = low.attributes.position.count / 3;
    const ids = new Float32Array(faces * 9);
    for (let f = 0; f < faces; f++) {
        const n = f + 1;
        for (let k = 0; k < 3; k++) {
            ids[f * 9 + k * 3] = (n & 255) / 255;
            ids[f * 9 + k * 3 + 1] = ((n >> 8) & 255) / 255;
            ids[f * 9 + k * 3 + 2] = ((n >> 16) & 255) / 255;
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', low.attributes.position);
    geometry.setAttribute('faceId', new THREE.BufferAttribute(ids, 3));
    // (Its own numbers as they are: no lights, no colour space, no tone.)
    const material = new THREE.ShaderMaterial({
        vertexShader: 'attribute vec3 faceId; varying vec3 vId; void main() { vId = faceId; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec3 vId; void main() { gl_FragColor = vec4(vId, 1.0); }',
        side: THREE.FrontSide,
    });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0, 0, 0);
    scene.add(new THREE.Mesh(geometry, material));
    const camera = new THREE.PerspectiveCamera(view.fov, 1, 0.1, 100);
    const target = new THREE.WebGLRenderTarget(SEEN.size, SEEN.size);
    const pixels = new Uint8Array(SEEN.size * SEEN.size * 4);
    const counts = new Map<number, number>();
    const tilt = THREE.MathUtils.degToRad(view.tilt);
    const before = renderer.getRenderTarget();
    for (let t = 0; t < SEEN.turns; t++) {
        const yaw = (t / SEEN.turns) * Math.PI * 2;
        camera.position.set(Math.sin(yaw) * Math.cos(tilt) * view.distance, view.targetY + Math.sin(tilt) * view.distance, Math.cos(yaw) * Math.cos(tilt) * view.distance);
        camera.lookAt(0, view.targetY, 0);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, SEEN.size, SEEN.size, pixels);
        for (let i = 0; i < pixels.length; i += 4) {
            const n = pixels[i] | (pixels[i + 1] << 8) | (pixels[i + 2] << 16);
            if (n) counts.set(n - 1, (counts.get(n - 1) ?? 0) + 1);
        }
    }
    renderer.setRenderTarget(before);
    target.dispose();
    material.dispose();
    geometry.deleteAttribute('position');
    geometry.dispose();
    const seen = new Set<number>();
    for (const [face, count] of counts) if (count >= SEEN.least) seen.add(face);
    return seen;
}

// ---------------------------------------------------------------- the look

/**
 * The paint (its vertices' colours), under mud where there's dirt: patches over the car's own space, darker in their
 * depths. The wheels turned round their hubs as far as it's rolled (`roll`).
 */
function dirtyMaterial(uniforms: { wash: { value: number }; roll: { value: number }; time: { value: number }; paint: { value: THREE.Color }; painted: { value: number } }): THREE.MeshLambertMaterial {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uWash = uniforms.wash;
        shader.uniforms.uRoll = uniforms.roll;
        shader.uniforms.uTime = uniforms.time;
        shader.uniforms.uPaint = uniforms.paint;
        shader.uniforms.uPainted = uniforms.painted;
        Object.assign(shader.uniforms, SHARED);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
attribute float dirt;
attribute float wheel;
attribute vec4 hub;
attribute float wetAt;
attribute float mat;
varying float vMat;
uniform float uRoll;
uniform float uTime;
uniform float uWetDry;
varying float vDirt;
varying float vWet;
varying vec3 vObj;
vec2 rollTurn(vec2 v, float a) { float c = cos(a); float s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }`)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
if (wheel > 0.5) objectNormal.xy = rollTurn(objectNormal.xy, -uRoll / max(hub.w, 0.001));`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
if (wheel > 0.5) transformed.xy = rollTurn(transformed.xy - hub.xy, -uRoll / max(hub.w, 0.001)) + hub.xy;
vDirt = dirt;
vMat = mat;
vWet = smoothstep(0.0, 1.0, 1.0 - (uTime - wetAt) / uWetDry);
vObj = transformed;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
uniform float uWash;
uniform vec3 uMud;
uniform vec3 uDark;
uniform float uMudScale;
uniform float uMudFine;
uniform float uMudDim;
uniform float uWetDarken;
uniform float uWetShine;
uniform float uWetTight;
uniform float uWetSheen;
uniform vec3 uWetTint;
uniform float uWetTintAmount;
uniform samplerCube uEnv;
uniform float uEnvBlur;
uniform vec3 uPaint;
uniform float uPainted;
uniform float uRefl[6];
uniform float uRough[6];
uniform float uSpec[6];
uniform float uBase[6];
uniform float uMetal[6];
uniform float uGlow[6];
varying float vMat;
/** How much mud's over this pixel (the colour's part sets it; the light's part reads it). */
float gMud;
varying float vDirt;
varying float vWet;
varying vec3 vObj;
float mudHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float mudNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(mudHash(i), mudHash(i + vec3(1, 0, 0)), f.x), mix(mudHash(i + vec3(0, 1, 0)), mudHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(mudHash(i + vec3(0, 0, 1)), mudHash(i + vec3(1, 0, 1)), f.x), mix(mudHash(i + vec3(0, 1, 1)), mudHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
            .replace('#include <color_fragment>', `#include <color_fragment>
if (uPainted > 0.5 && int(vMat + 0.5) == 0) {
    // Repainted (paint only): the new colour in its own shade (a two-tone car stays two-tone).
    float shade = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = uPaint * clamp(0.35 + shade * 1.3, 0.3, 1.4);
}
{
    float d = clamp(vDirt * uWash, 0.0, 1.0);
    float n = mudNoise(vObj * uMudScale) * 0.65 + mudNoise(vObj * uMudFine) * 0.35;
    float mud = smoothstep(0.05, 0.3, d * 1.2 - (1.0 - n) * 0.5);
    vec3 mudColor = mix(uDark, uMud, mudNoise(vObj * 5.0 + 7.0));
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - uMudDim * d), mudColor, mud * 0.94);
    gMud = mud * 0.94;
    // Wet: a little darker, and towards a deep blue, as water is; drying with it.
    diffuseColor.rgb *= 1.0 - uWetDarken * vWet;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uWetTint, uWetTintAmount * vWet);
}`)
            .replace('#include <opaque_fragment>', `{
    // What it's made of: the garage mirrored in it (more at a slant, blurred as it's rough, tinted if it's metal), its own
    // colour's share, a highlight, a glow. Mud dulls it; water brings some of it back.
    int stuff = int(vMat + 0.5);
    float rough = uRough[stuff];
    vec3 eye = normalize(vViewPosition);
    float facing = max(dot(normal, eye), 0.0);
    float mirror = uRefl[stuff] + (1.0 - uRefl[stuff]) * pow(1.0 - facing, 5.0) * (1.0 - rough);
    mirror *= max(1.0 - gMud, vWet * 0.6);
    vec3 bounce = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
    vec3 env = textureLod(uEnv, bounce, rough * uEnvBlur).rgb;
    env = mix(env, env * diffuseColor.rgb, uMetal[stuff]);
    outgoingLight = mix(outgoingLight * uBase[stuff], env, clamp(mirror, 0.0, 1.0));
    vec3 lit = normalize(normalize(vec3(0.35, 0.8, 0.45)) + eye);
    outgoingLight += vec3(1.0) * pow(max(dot(normal, lit), 0.0), mix(220.0, 6.0, rough)) * uSpec[stuff] * (1.0 - gMud);
    outgoingLight += diffuseColor.rgb * uGlow[stuff] * (1.0 - gMud);
}
{
    // Wet: a shine from the light above, and a sheen at the edges, drying away.
    vec3 toEye = normalize(vViewPosition);
    vec3 halfway = normalize(normalize(vec3(0.35, 0.8, 0.45)) + toEye);
    float shine = pow(max(dot(normal, halfway), 0.0), uWetTight);
    float sheen = pow(1.0 - max(dot(normal, toEye), 0.0), 3.0);
    outgoingLight += vec3(0.92, 0.96, 1.0) * (shine * uWetShine + sheen * uWetSheen) * vWet;
}
#include <opaque_fragment>`);
    };
    return material;
}
