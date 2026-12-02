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
import type { Jobs, Layer, Tool } from '../data/CarJobs';
import { PaintLayer, decodeStrokes, encodeStrokes, skirt, unwrap, type Dab, type Stroke } from './PaintLayer';
import type { Finish } from '../data/Finishes';

/**
 * The paint gun's dabs: how strong one is for how much was sprayed; how far apart they're put along a stroke (a share of
 * the brush, and at most); how far a finger can jump and the stroke still be drawn across the gap (a share of the brush).
 */
export const DABS = { strength: 1.5, spacing: 0.3, most: 0.1, jump: 5 };

/** A car's look as kept (My Cars): its paint (PaintLayer's strokes, as text), its details, its stripes. */
export interface CarStyle {
    /** The whole body repainted this colour (its shades kept: a two-tone car stays two-tone); none: its own paint. */
    body?: number | null;
    paint: string;
    decals: { kind: number; at: number[]; n: number[]; size: number; color: number; angle: number }[];
    racing: number | null;
    side: number | null;
}

/**
 * Every car (the player's, the rivals', painted or as they come, the garage's): lighter (times) and more vivid (its
 * colours pulled away from their grey: 1 as they are). The race's look (its synthwave night dims them).
 */
export const CAR_LOOK = { light: 1.2, vivid: 1.3 };
/** The look in a car's fragment shader: `outgoingLight` lighter and more vivid. */
const CAR_LOOK_GLSL = 'max(vec3(0.0), mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, uCarVivid)) * uCarLight';

/** CAR_LOOK on every car now (its debug changed). */
export function applyCarLook(): void {
    SHARED.uCarLight.value = CAR_LOOK.light;
    SHARED.uCarVivid.value = CAR_LOOK.vivid;
}

/**
 * The same look on a car model as it comes (a rival in its own colours: not the car wash's car): its materials changed
 * once (shared by every copy), the same uniforms.
 */
export function carLookOn(model: THREE.Object3D): void {
    model.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh) return;
        for (const material of ([] as THREE.Material[]).concat(mesh.material)) {
            if (material.userData.carLook) continue;
            material.userData.carLook = true;
            material.onBeforeCompile = (shader) => {
                shader.uniforms.uCarLight = SHARED.uCarLight;
                shader.uniforms.uCarVivid = SHARED.uCarVivid;
                shader.fragmentShader = shader.fragmentShader
                    .replace('void main() {', 'uniform float uCarLight;\nuniform float uCarVivid;\nvoid main() {')
                    .replace('#include <opaque_fragment>', `outgoingLight = ${CAR_LOOK_GLSL};\n#include <opaque_fragment>`);
            };
            material.needsUpdate = true;
        }
    });
}

/** Every car's shine (the garage mirrored in it, its highlight): 1 as it is; less for a picture. */
export function setShine(value: number): void {
    SHARED.uShine.value = value;
}

/** No paint yet (until a car's first painted: its texture's made then). */
const NO_PAINT = new THREE.DataTexture(new Uint8Array(4), 1, 1);
NO_PAINT.needsUpdate = true;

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
const SEEN = { turns: 24, size: 320, least: 24 };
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
    /** Crusted mud (the power washer's): its colours, its grain, how dark its cracks. */
    crustLight: '#6b5a44', crustDark: '#2e2419', crustScale: 13, crustCracks: 0.55,
    /** Grime on the glass (the cloth's): its colour, how thick, its spots' size. */
    grime: '#b7c0a8', grimeAmount: 0.62, grimeScale: 9,
    /** Wax: the paint's mirror and highlight once waxed, how dull it is before (wax cars), the haze while it's rubbed in. */
    waxRefl: 0.32, waxSpec: 1.4, waxDull: 0.45, waxHaze: 0.45,
};

/**
 * What each tool takes off (a unit rubbed, or a second held for the washer, times the scene's rate): the sponge loose dirt,
 * the washer crust (and some dirt), the cloth the glass's grime, the wax waxes. What's in the way stops it: dirt under crust
 * can't be sponged; grime under dirt can't be wiped; only clean paint takes wax.
 */
export const WORK: Record<Tool, Partial<Record<Layer, number>>> = {
    sponge: { dirt: 1, caked: 0.22 },
    washer: { caked: 2.2, dirt: 1.2 },
    cloth: { grime: 1 },
    wax: { bare: 1 },
    spray: { coat: 1 },
    detail: {},
    bucket: {},
};
/** Where crust is (a noise over the car, more low down and on the wheels): over this much of it, roughly. */
export const CRUST = { scale: 1.7, low: 0.55, wheels: 0.3, over: 0.78 };
/** In the way: crust over the dirt, dirt over the grime, any of it over the paint to wax. */
const BLOCK = { crust: 0.15, dirtOnGlass: 0.3, dirtyForWax: 0.08 };
/**
 * Done enough to count as done (what's left of a point under this can't be seen: the mud's patches, the crust's, the haze
 * all fade out before it's gone): taken to nothing, so a car that looks clean is clean.
 */
export const SNAP: Record<Layer, number> = { dirt: 0.35, caked: 0.3, grime: 0.25, bare: 0.2, coat: 0.2 };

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
    uCrustLight: { value: new THREE.Color(LOOK.crustLight) },
    uCrustDark: { value: new THREE.Color(LOOK.crustDark) },
    uCrustScale: { value: LOOK.crustScale },
    uCrustCracks: { value: LOOK.crustCracks },
    uGrime: { value: new THREE.Color(LOOK.grime) },
    uGrimeAmount: { value: LOOK.grimeAmount },
    uGrimeScale: { value: LOOK.grimeScale },
    /** How much it shines (the garage mirrored in it, its highlight): 1 as it is; less for a picture (the editor's: a shine washes a small picture out). */
    uShine: { value: 1 },
    /** Every car lighter (times) and its colours stronger (1: as it is; more: more vivid) (CAR_LOOK). */
    uCarLight: { value: 1 },
    uCarVivid: { value: 1 },
    uWaxRefl: { value: LOOK.waxRefl },
    uWaxSpec: { value: LOOK.waxSpec },
    uWaxDull: { value: LOOK.waxDull },
    uWaxHaze: { value: LOOK.waxHaze },
};

/** A layer to clean: how much at each point (1 all there, 0 gone), drawn by the material, and what's left of it all. */
interface LayerData {
    value: Float32Array;
    attribute: THREE.BufferAttribute;
    total: number;
    left: number;
}
const LAYERS: Layer[] = ['dirt', 'caked', 'grime', 'bare', 'coat'];

/**
 * The car's parts (what the map shows, what flashes and pays when it's done): its front and back (the ends), its sides
 * (left, right: as if sitting in it), its top (what faces up between the ends: roof, bonnet's back, windscreens), and each
 * wheel. Every point is in one.
 */
export const PARTS = ['front', 'back', 'left', 'right', 'top', 'wheelFL', 'wheelFR', 'wheelBL', 'wheelBR'] as const;
export type Part = (typeof PARTS)[number];
/** The ends: this share of its length at each; the top: faces turned up this much at least. */
const SPLIT = { ends: 0.24, up: 0.55 };
/**
 * Round the wheels: the body near a wheel (within `reach` of its radius from its hub, `side` of it across), facing at
 * least `facing` towards it (-1: any way), or down. Hard to get at on a phone, so it's the wheel's: dirty and scrubbable,
 * but not counted; clean as soon as its wheel's done.
 */
export const WELL = { reach: 1.6, side: 1.3, facing: -1, down: -0.3 };
/** Details (decals) on a car at most, and the stripes' sizes (the car's own space: racing stripes' gap and width over
 * its top; the side stripe's height, a share of the car's, and its thickness). */
export const DETAIL = { most: 12, racingGap: 0.07, racingWidth: 0.13, sideAt: 0.45, sideWidth: 0.045 };

/** A part's done at this share (what's left of it can be missed: it's cleaned off then); a wheel's sooner. */
export const PART_DONE = 0.95;
export const WHEEL_DONE = 0.75;
/**
 * The wheels, forgiving: a tool reaches this much further on them, and takes them off whichever way they face (a tyre's
 * tread is a band seen edge on: only its side or rim is ever under the finger).
 */
export const WHEELS = { reach: 1.6 };
/**
 * A tool with a hard spot (the power washer): each layer it takes only within its own share of the tool's reach (crust in
 * a bigger spot than dirt), full strength right across it and gone at its edge; nothing outside, not even wet (no soft
 * ring round it hiding the jet). Tools without one (the pads) fade smoothly all the way out.
 */
export const BRUSH: Partial<Record<Tool, Partial<Record<Layer, number>>>> = { washer: { caked: 0.8, dirt: 0.28 }, spray: { coat: 0.9 } };
/** A hard spot's wet patch: this much wider than what it's cleaning there. */
export const WET_SPOT = 1.35;
/** The share a part's done at. */
export const partDoneAt = (part: number): number => (PARTS[part].startsWith('wheel') ? WHEEL_DONE : PART_DONE);
/** The flash when a part's done: how long (s). */
const FLASH = { seconds: 1.1 };
/** A tool cleans what faces at least this much the way the face under the finger does (-1: anything; 0: up to square on). */
export const REACH = { facing: -0.15 };
/** What's not counted (nor dirty): faces turned down past this, and those this low (of the car's height). */
const UNDER = { facing: -0.3, low: 0.06 };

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
    private readonly uniforms = {
        wash: { value: 1 }, roll: { value: 0 }, time: { value: 0 }, paint: { value: new THREE.Color() }, painted: { value: 0 }, waxOn: { value: 0 },
        /** The new colour sprayed on (a paint job), and whether it has one. */
        coat: { value: new THREE.Color() }, coatOn: { value: 0 },
        /** Details: each one's place (xyz) and size (w), its across (xyz), its facing (xyz) and shape (w), its colour; how many. */
        decalAt: { value: Array.from({ length: DETAIL.most }, () => new THREE.Vector4()) },
        decalU: { value: Array.from({ length: DETAIL.most }, () => new THREE.Vector3()) },
        decalN: { value: Array.from({ length: DETAIL.most }, () => new THREE.Vector4()) },
        decalColor: { value: Array.from({ length: DETAIL.most }, () => new THREE.Color()) },
        decalCount: { value: 0 },
        /** The detail picked to be changed (-1: none): it glows and a dashed ring turns round it. */
        decalPick: { value: -1 },
        /** Stripes: racing (over its top) and side, each on (1) or off, and their colours; how tall the car is. */
        racing: { value: 0 }, racingColor: { value: new THREE.Color() }, side: { value: 0 }, sideColor: { value: new THREE.Color() }, carTop: { value: 1 },
        /** When each part was done (its flash), what's left to show up (a layer's number; -1: none), how strongly. */
        flash: { value: PARTS.map(() => -100) }, reveal: { value: -1 }, revealOn: { value: 0 },
        /** The paint gun's paint (PaintLayer's texture). */
        paintMap: { value: NO_PAINT as THREE.Texture },
        /** A rare finish on its paint (on: 1): how metal, how much of a mirror, how rough (times), its flakes; pearl's shift. */
        finish: { value: new THREE.Vector4(0, 0, 1, 0) }, finishOn: { value: 0 }, pearl: { value: 0 },
        /** When a gleam last swept across its paint (s, performance time). */
        gleamAt: { value: -100 },
        /** The before/after: on (1), and where the line is along it (x: dirty as it came past it, clean before it). */
        wipe: { value: 0 }, wipeOn: { value: 0 },
    };
    /** The colour the paint gun has now. */
    private sprayColor = 0xd8242a;
    /** What draws the paint (made once it's first painted), what it draws (the paint faces' patches), with what. */
    private paintLayer: PaintLayer | null = null;
    private readonly paintSkirt: THREE.BufferGeometry;
    private readonly renderer: THREE.WebGLRenderer | null;
    /** Every dab sprayed on, kept (My Cars); the last one (a stroke goes on from it; null: the finger was lifted). */
    private readonly strokes: Stroke[] = [];
    /** The dirt (mud or crust) each point came in with (the before/after puts it back for a moment); its length. */
    private readonly before: Float32Array;
    private readonly beforeAttribute: THREE.BufferAttribute;
    private readonly length: number;
    private lastDab: Dab | null = null;
    /** The details put on it, in order (the oldest goes when there are too many). */
    private readonly decals: { kind: number; at: THREE.Vector3; u: THREE.Vector3; n: THREE.Vector3; size: number; color: THREE.Color; angle: number }[] = [];
    /** Each point's part, each part's share of what there is to clean and what's left of it, and which are done. */
    private readonly part: Uint8Array;
    private readonly partTotal = new Float64Array(PARTS.length);
    private readonly partLeft = new Float64Array(PARTS.length);
    private readonly partDone = PARTS.map(() => false);
    /** Each part's middle (the car's own space). */
    private readonly partMiddle: THREE.Vector3[] = PARTS.map(() => new THREE.Vector3());
    private readonly hubs: Map<number, Hub>;
    private readonly positions: Float32Array;
    private readonly normals: Float32Array;
    private readonly wheel: Float32Array;
    /** What each point is made of (STUFF_ORDER). */
    private readonly mat: Float32Array;
    /** What's on it to clean, and each point's share of the car (its faces' area; 0: not counted). */
    private readonly layers: Record<Layer, LayerData>;
    private readonly weight: Float32Array;
    /** Each point's share of what counts (its weight, but 0 in a wheel's arch: that's done with its wheel). */
    private readonly score: Float32Array;
    /** In a wheel's arch: that wheel's part + 1 (0: not). */
    private readonly well: Uint8Array;
    /** Which points had each layer to start with (the parts' totals). */
    private readonly had = {} as Record<Layer, Uint8Array>;
    private readonly jobs: Jobs;
    /** When each point was last wet (seconds; the material dries it from then). */
    private readonly wetAt: Float32Array;
    private readonly wetAttribute: THREE.BufferAttribute;
    /** Points by grid cell (`cell` across): those near a spot, found quickly. */
    private readonly grid = new Map<number, number[]>();
    private readonly cell: number;
    /** Each low face became this many (as it was cut when it was made: Tuning may change CAR.finer since). */
    private readonly pieces: number;
    private shadow?: THREE.Mesh;
    /** The low faces the player can see (settle), once known. */
    private shows: Set<number> | null = null;

    /**
     * `reach`: the sponge's radius (the grid's cells are as big); `seen`: drawn for what the player can see, before it drives
     * in, so the dirt it arrives with is the dirt there is (no renderer: all of it but underneath).
     */
    public constructor(model: THREE.Object3D, reach: number, seen?: { renderer: THREE.WebGLRenderer; view: CarView }, jobs: Jobs = { caked: false, grime: false, wax: false }, length = CAR.length) {
        this.jobs = jobs;
        this.uniforms.waxOn.value = jobs.wax ? 1 : 0;
        this.uniforms.coatOn.value = jobs.paint !== undefined ? 1 : 0;
        if (jobs.paint !== undefined) this.uniforms.coat.value.set(jobs.paint);
        const low = merged(model, length);
        this.renderer = seen?.renderer ?? null;
        // The paint faces laid out in the paint's texture (not the wheels, the glass, the trim).
        const lowMat = low.attributes.mat.array as ArrayLike<number>;
        const lowWheel = low.attributes.wheel.array as ArrayLike<number>;
        const uv = unwrap(low, (f) => [0, 1, 2].every((k) => Math.round(lowMat[f * 3 + k]) === 0 && Math.round(lowWheel[f * 3 + k]) === 0));
        low.setAttribute('uvPaint', new THREE.BufferAttribute(uv, 2));
        this.collider = new THREE.Mesh(low, new THREE.MeshBasicMaterial({ visible: false }));
        this.hubs = hubsOf(low);
        this.pieces = 4 ** CAR.finer;
        const geometry = finer(low, CAR.finer);
        smooth(geometry);
        this.positions = geometry.attributes.position.array as Float32Array;
        this.normals = geometry.attributes.normal.array as Float32Array;
        this.wheel = geometry.attributes.wheel.array as Float32Array;
        this.mat = geometry.attributes.mat.array as Float32Array;
        this.paintSkirt = skirt(uv, this.positions, this.normals, this.pieces);
        // Each point's hub (its wheel's), for the material to roll it round.
        const count = this.positions.length / 3;
        const hub = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) {
            const h = this.hubs.get(this.wheel[i]);
            if (h) hub.set([h.x, h.y, h.z, h.r], i * 4);
        }
        geometry.setAttribute('hub', new THREE.BufferAttribute(hub, 4));
        this.weight = new Float32Array(count);
        this.score = new Float32Array(count);
        this.well = new Uint8Array(count);
        const layers = {} as Record<Layer, LayerData>;
        for (const name of LAYERS) {
            const value = new Float32Array(count);
            const attribute = new THREE.BufferAttribute(value, 1);
            attribute.setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, attribute);
            layers[name] = { value, attribute, total: 0, left: 0 };
        }
        this.layers = layers;
        this.before = new Float32Array(count);
        this.beforeAttribute = new THREE.BufferAttribute(this.before, 1);
        geometry.setAttribute('before', this.beforeAttribute);
        this.length = length;
        this.wetAt = new Float32Array(count).fill(-1000);
        this.wetAttribute = new THREE.BufferAttribute(this.wetAt, 1);
        this.wetAttribute.setUsage(THREE.DynamicDrawUsage);
        geometry.setAttribute('wetAt', this.wetAttribute);
        this.cell = reach;
        this.part = new Uint8Array(count);
        this.assignParts();
        // What never changes, packed into one attribute (a GPU has only 16): its wheel, what it's made of, its part, whether
        // it's in a wheel's arch.
        const kind = new Float32Array(count * 4);
        for (let i = 0; i < count; i++) kind.set([this.wheel[i], this.mat[i], this.part[i], this.well[i] ? 1 : 0], i * 4);
        geometry.setAttribute('kind', new THREE.BufferAttribute(kind, 4));
        geometry.deleteAttribute('wheel');
        geometry.deleteAttribute('mat');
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

    /** How clean it is (0 to 1): every layer it has, each by its area. */
    public get clean(): number {
        let total = 0;
        let left = 0;
        for (const name of LAYERS) {
            total += this.layers[name].total;
            left += Math.max(0, this.layers[name].left);
        }
        return total > 0 ? 1 - left / total : 1;
    }

    /** How much of a part's been done (0 to 1; 1 if there's nothing on it), and whether there's anything on it. */
    public partProgress(part: number): number {
        return this.partTotal[part] > 0 ? 1 - Math.max(0, this.partLeft[part]) / this.partTotal[part] : 1;
    }

    public partHas(part: number): boolean {
        return this.partTotal[part] > 0;
    }

    /** A part's middle (the car's own space). */
    public partMiddleLocal(part: number): THREE.Vector3 {
        return this.partMiddle[part].clone();
    }

    /** A part's middle (world). */
    public partMiddleWorld(part: number): THREE.Vector3 {
        return this.collider.localToWorld(this.partMiddle[part].clone());
    }

    /** Some of a part's points (world), for sparkles. */
    public partPoints(part: number, most: number): THREE.Vector3[] {
        const points: THREE.Vector3[] = [];
        const count = this.part.length;
        for (let tries = 0; tries < most * 30 && points.length < most; tries++) {
            const i = Math.floor(Math.random() * count);
            if (this.part[i] !== part || !this.weight[i]) continue;
            points.push(this.collider.localToWorld(new THREE.Vector3().fromArray(this.positions, i * 3)));
        }
        return points;
    }

    /** Every part done already, quietly (a car that comes in clean: the garage's): none of them flashes or counts as just done. */
    public allDone(): void {
        this.takeDone(true);
        this.uniforms.flash.value.fill(-100);
    }

    /** The parts done since it was last asked (each flashes now); `all`: every part, done or not (it's finished). */
    public takeDone(all = false): number[] {
        const now = performance.now() / 1000;
        const done: number[] = [];
        PARTS.forEach((_, k) => {
            if (this.partDone[k] || !this.partHas(k)) return;
            if (!all && this.partProgress(k) < partDoneAt(k)) return;
            this.partDone[k] = true;
            this.uniforms.flash.value[k] = now;
            this.cleanPart(k);
            done.push(k);
        });
        return done;
    }

    /** What's left of a layer, shown up (pulsing orange), this strongly (0: not). */
    public reveal(layer: Layer | null, strength: number): void {
        this.uniforms.reveal.value = layer ? LAYERS.indexOf(layer) : -1;
        this.uniforms.revealOn.value = layer ? strength : 0;
    }

    /** Whether it has this to clean at all. */
    public has(layer: Layer): boolean {
        return this.layers[layer].total > 0;
    }

    /** How much of this layer's been done (0 to 1; 1 if it has none). */
    public progress(layer: Layer): number {
        const data = this.layers[layer];
        return data.total > 0 ? 1 - Math.max(0, data.left) / data.total : 1;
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
        SHARED.uCrustLight.value.set(LOOK.crustLight);
        SHARED.uCrustDark.value.set(LOOK.crustDark);
        SHARED.uCrustScale.value = LOOK.crustScale;
        SHARED.uCrustCracks.value = LOOK.crustCracks;
        SHARED.uGrime.value.set(LOOK.grime);
        SHARED.uGrimeAmount.value = LOOK.grimeAmount;
        SHARED.uGrimeScale.value = LOOK.grimeScale;
        SHARED.uWaxRefl.value = LOOK.waxRefl;
        SHARED.uWaxSpec.value = LOOK.waxSpec;
        SHARED.uWaxDull.value = LOOK.waxDull;
        SHARED.uWaxHaze.value = LOOK.waxHaze;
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

    /** What's under the dirt: its paint's colour (or its own), and a rare one's shine (metal, mirror, flakes, pearl). */
    public setFinish(finish: Finish): void {
        this.paint(finish.color);
        const u = this.uniforms;
        u.finishOn.value = finish.rare ? 1 : 0;
        u.finish.value.set(finish.metal ?? 0, finish.refl ?? 0, finish.rough ?? 1, finish.flake ?? 0);
        u.pearl.value = finish.pearl ?? 0;
    }

    /** A gleam of light across its paint (a rare finish showing through). */
    public gleam(): void {
        this.uniforms.gleamAt.value = performance.now() / 1000;
    }

    /**
     * The before/after: the dirt it came in with back on, all of it, then wiped off along it by a bright line (`seconds`),
     * clean again. Resolves when it's done.
     */
    public beforeAfter(seconds: number): Promise<void> {
        const u = this.uniforms;
        const half = this.length / 2 + 0.2;
        u.wipeOn.value = 1;
        u.wipe.value = -half;
        const start = performance.now();
        return new Promise((done) => {
            const step = () => {
                const t = Math.min(1, (performance.now() - start) / (seconds * 1000));
                const eased = t * t * (3 - 2 * t);
                u.wipe.value = -half + eased * half * 2;
                if (t < 1) requestAnimationFrame(step);
                else {
                    u.wipeOn.value = 0;
                    done();
                }
            };
            requestAnimationFrame(step);
        });
    }

    /**
     * Debug: a tool over the whole car at once, one full pass: every point it can reach as if rubbed till it's done (what
     * it's for gone; the washer's dirt only partly, as it does), what's in the way still in the way.
     */
    public workAll(tool: Tool): void {
        const rates = WORK[tool];
        const dirt = this.layers.dirt.value;
        const caked = this.layers.caked.value;
        const count = this.weight.length;
        // (The layers in the order the tool takes them: crust before the dirt under it.)
        for (const name of ['caked', 'dirt', 'grime', 'bare', 'coat'] as Layer[]) {
            const rate = rates[name];
            if (!rate) continue;
            const data = this.layers[name];
            for (let i = 0; i < count; i++) {
                const has = data.value[i];
                if (has <= 0 || !this.weight[i]) continue;
                const inWay =
                    (name === 'dirt' && tool === 'sponge' && caked[i] > BLOCK.crust) ||
                    (name === 'grime' && dirt[i] > BLOCK.dirtOnGlass) ||
                    ((name === 'bare' || name === 'coat') && (dirt[i] > BLOCK.dirtyForWax || caked[i] > BLOCK.dirtyForWax));
                if (inWay) continue;
                let next = Math.max(0, has - rate);
                if (next < SNAP[name]) next = 0;
                data.left -= (has - next) * this.score[i];
                this.partLeft[this.part[i]] -= (has - next) * this.score[i];
                data.value[i] = next;
            }
            data.attribute.needsUpdate = true;
        }
        if (tool !== 'wax') {
            this.wetAt.fill(performance.now() / 1000);
            this.wetAttribute.needsUpdate = true;
        }
    }

    /** The colour the paint gun sprays now. */
    public setSprayColor(color: number): void {
        this.sprayColor = color;
    }

    /** The finger lifted: the next spray starts a stroke of its own (not drawn on from here). */
    public endStroke(): void {
        this.lastDab = null;
    }

    /** How many dabs it's been sprayed with (all kept). */
    public get dabCount(): number {
        return this.strokes.reduce((sum, stroke) => sum + stroke.dabs.length / 7, 0);
    }

    /** All the paint gun's paint off. */
    public clearPaint(): void {
        this.strokes.length = 0;
        this.lastDab = null;
        this.paintLayer?.clear();
    }

    /** Its look, to keep (My Cars). */
    public exportStyle(): CarStyle {
        const u = this.uniforms;
        return {
            paint: encodeStrokes(this.strokes),
            decals: this.decals.map((d) => ({
                kind: d.kind,
                at: d.at.toArray().map((v) => Math.round(v * 1000) / 1000),
                n: d.n.toArray().map((v) => Math.round(v * 1000) / 1000),
                size: Math.round(d.size * 1000) / 1000,
                color: d.color.getHex(),
                angle: Math.round(d.angle * 1000) / 1000,
            })),
            racing: u.racing.value ? u.racingColor.value.getHex() : null,
            side: u.side.value ? u.sideColor.value.getHex() : null,
            body: u.painted.value ? u.paint.value.getHex() : null,
        };
    }

    /** A kept look put back on (its paint drawn again, dab by dab: quick). */
    public importStyle(style: CarStyle): void {
        this.clearPaint();
        let dabs: Dab[] = [];
        try {
            dabs = style.paint ? decodeStrokes(style.paint) : [];
        } catch {
            dabs = [];
        }
        for (const dab of dabs) this.keep(dab, false);
        this.layer()?.paint(dabs);
        this.lastDab = null;
        this.decals.length = 0;
        for (const d of style.decals ?? []) {
            const n = new THREE.Vector3().fromArray(d.n).normalize();
            this.decals.push({ kind: d.kind, at: new THREE.Vector3().fromArray(d.at), u: levelAcross(n), n, size: d.size, color: new THREE.Color(d.color), angle: d.angle });
        }
        this.uniforms.decalPick.value = -1;
        this.syncDecals();
        this.setStripe('racing', style.racing ?? null);
        this.setStripe('side', style.side ?? null);
        // (Only a look that says: older kept looks leave a finish's colour as it is.)
        if (style.body !== undefined) this.paint(style.body);
    }

    /** The paint's texture (made the first time it's wanted; none without a renderer). */
    private layer(): PaintLayer | null {
        if (!this.paintLayer && this.renderer) {
            this.paintLayer = new PaintLayer(this.renderer, this.paintSkirt);
            this.uniforms.paintMap.value = this.paintLayer.texture;
        }
        return this.paintLayer;
    }

    /**
     * The paint gun at a point (the car's own space), facing `normal`: dabs from where it last was to here (a stroke
     * doesn't break up when the finger's quick), or one on the same spot (stronger) if it's not moved.
     */
    private spray(point: THREE.Vector3, normal: THREE.Vector3, radius: number, amount: number): void {
        const layer = this.layer();
        if (!layer) return;
        const a = Math.min(1, amount * DABS.strength);
        const color = this.sprayColor;
        const step = Math.min(radius * DABS.spacing, DABS.most);
        const last = this.lastDab;
        const out: Dab[] = [];
        const dab = (x: number, y: number, z: number, n: THREE.Vector3): Dab => ({ x, y, z, nx: n.x, ny: n.y, nz: n.z, r: radius, a, color });
        const gone = last ? Math.hypot(point.x - last.x, point.y - last.y, point.z - last.z) : Infinity;
        const same = !!last && last.color === color && last.r === radius;
        if (last && same && gone < step) {
            // Not moved: the same spot again (kept as one dab, stronger).
            out.push({ ...last, a });
            last.a = 1 - (1 - last.a) * (1 - a);
            const stroke = this.strokes[this.strokes.length - 1];
            stroke.dabs[stroke.dabs.length - 1] = last.a;
        } else if (last && same && gone <= radius * DABS.jump) {
            // Moved: dabs along the way.
            const steps = Math.ceil(gone / step);
            const from = new THREE.Vector3(last.nx, last.ny, last.nz);
            const n = new THREE.Vector3();
            for (let k = 1; k <= steps; k++) {
                const t = k / steps;
                n.copy(from).lerp(normal, t).normalize();
                out.push(dab(last.x + (point.x - last.x) * t, last.y + (point.y - last.y) * t, last.z + (point.z - last.z) * t, n));
            }
        } else out.push(dab(point.x, point.y, point.z, normal.clone().normalize()));
        if (!(same && gone < step)) for (const d of out) this.keep(d, true);
        layer.paint(out);
    }

    /** A dab kept (in a stroke of its colour and size: a new one if it's not the last's); the last, to go on from. */
    private keep(dab: Dab, last: boolean): void {
        let stroke = this.strokes[this.strokes.length - 1];
        if (!stroke || stroke.color !== dab.color || stroke.radius !== dab.r) {
            stroke = { color: dab.color, radius: dab.r, dabs: [] };
            this.strokes.push(stroke);
        }
        stroke.dabs.push(dab.x, dab.y, dab.z, dab.nx, dab.ny, dab.nz, dab.a);
        if (last) this.lastDab = { ...dab };
    }

    /**
     * A detail put on (the car's own space: where, which way it faces), this shape (DECALS' number), size and colour; it
     * lies level (its up as near the car's up as it can be).
     */
    public addDecal(kind: number, at: THREE.Vector3, normal: THREE.Vector3, size: number, color: number): void {
        const n = normal.clone().normalize();
        if (this.decals.length >= DETAIL.most) this.decals.shift();
        this.decals.push({ kind, at: at.clone(), u: levelAcross(n), n, size, color: new THREE.Color(color), angle: 0 });
        this.syncDecals();
    }

    /** Whether it has a detail of this shape on it. */
    public hasDecal(kind: number): boolean {
        return this.decals.some((decal) => decal.kind === kind);
    }

    /** The last detail taken off. */
    public undoDecal(): void {
        this.decals.pop();
        this.uniforms.decalPick.value = -1;
        this.syncDecals();
    }

    /** The detail under a point (the car's own space, the face there looking along `normal`): the newest on top; -1: none. */
    public decalAt(point: THREE.Vector3, normal: THREE.Vector3): number {
        for (let k = this.decals.length - 1; k >= 0; k--) {
            const decal = this.decals[k];
            const d = point.clone().sub(decal.at);
            if (Math.abs(d.dot(decal.n)) > decal.size * 0.6 || normal.dot(decal.n) < 0.25) continue;
            const u = turned(decal.u, decal.n, decal.angle);
            const v = new THREE.Vector3().crossVectors(decal.n, u);
            const x = d.dot(u) / decal.size;
            const y = d.dot(v) / decal.size;
            if (Math.max(Math.abs(x), Math.abs(y)) <= 1.1) return k;
        }
        return -1;
    }

    /** A detail's centre in world space, or null when it no longer exists. */
    public decalWorldPoint(index: number): THREE.Vector3 | null {
        const decal = this.decals[index];
        return decal ? this.collider.localToWorld(decal.at.clone()) : null;
    }

    /** The detail picked to be changed (it glows; -1: none). */
    public pickDecal(index: number): void {
        this.uniforms.decalPick.value = index >= 0 && index < this.decals.length ? index : -1;
    }

    /** A detail turned (radians), made bigger or smaller (times), moved (to a point and its facing), recoloured, or taken off. */
    public turnDecal(index: number, radians: number): void {
        const decal = this.decals[index];
        if (!decal) return;
        decal.angle += radians;
        this.syncDecals();
    }

    public sizeDecal(index: number, times: number, least: number, most: number): void {
        const decal = this.decals[index];
        if (!decal) return;
        decal.size = Math.max(least, Math.min(most, decal.size * times));
        this.syncDecals();
    }

    public moveDecal(index: number, at: THREE.Vector3, normal: THREE.Vector3): void {
        const decal = this.decals[index];
        if (!decal) return;
        decal.at.copy(at);
        decal.n.copy(normal).normalize();
        decal.u.copy(levelAcross(decal.n));
        this.syncDecals();
    }

    public colorDecal(index: number, color: number): void {
        const decal = this.decals[index];
        if (!decal) return;
        decal.color.set(color);
        this.syncDecals();
    }

    public removeDecal(index: number): void {
        if (!this.decals[index]) return;
        this.decals.splice(index, 1);
        this.uniforms.decalPick.value = -1;
        this.syncDecals();
    }

    /** Stripes on (a colour) or off (null): racing stripes over its top, or a stripe along its sides. */
    public setStripe(kind: 'racing' | 'side', color: number | null): void {
        const on = kind === 'racing' ? this.uniforms.racing : this.uniforms.side;
        on.value = color === null ? 0 : 1;
        if (color !== null) (kind === 'racing' ? this.uniforms.racingColor : this.uniforms.sideColor).value.set(color);
    }

    private syncDecals(): void {
        const u = this.uniforms;
        this.decals.forEach((decal, k) => {
            u.decalAt.value[k].set(decal.at.x, decal.at.y, decal.at.z, decal.size);
            u.decalU.value[k].copy(turned(decal.u, decal.n, decal.angle));
            u.decalN.value[k].set(decal.n.x, decal.n.y, decal.n.z, decal.kind);
            u.decalColor.value[k].copy(decal.color);
        });
        u.decalCount.value = this.decals.length;
    }

    /** Debug: these layers done at once (all their points clean, nothing of them left). */
    public cleanOut(layers: Layer[]): void {
        for (const name of layers) {
            const data = this.layers[name];
            data.value.fill(0);
            data.left = 0;
            data.attribute.needsUpdate = true;
        }
        this.recountParts();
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
                for (const name of LAYERS) {
                    const data = this.layers[name];
                    data.left -= data.value[i + k] * this.score[i + k];
                    if (data.value[i + k] > 0) data.total -= this.score[i + k];
                    data.value[i + k] = 0;
                }
                this.weight[i + k] = 0;
                this.score[i + k] = 0;
            }
        }
        for (const name of LAYERS) this.layers[name].attribute.needsUpdate = true;
        this.recountParts();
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
     * seen) can be reached; each point's share of its face's area. Its jobs: crust in patches (more low down and on the
     * wheels), grime on all its glass, all its paint to wax. And the grid of those points.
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
        for (const name of LAYERS) {
            this.layers[name].value.fill(0);
            this.layers[name].total = 0;
        }
        const seed = Math.random() * 100;
        const dirt = this.layers.dirt.value;
        const caked = this.layers.caked.value;
        const grime = this.layers.grime.value;
        const bare = this.layers.bare.value;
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
                const j = i + k;
                this.weight[j] = counted ? area / 3 : 0;
                this.score[j] = counted && !this.well[j] ? area / 3 : 0;
                if (!counted) continue;
                // (Some cars dirty only in patches, more low down.)
                const cover = this.jobs.cover ?? 1;
                if (cover >= 1) dirt[j] = 1;
                else {
                    const y = (this.positions[j * 3 + 1] - bottom) / height;
                    const n = valueNoise(this.positions[j * 3] * 1.3 + seed * 2, this.positions[j * 3 + 1] * 1.3, this.positions[j * 3 + 2] * 1.3);
                    if (n * 0.75 + (1 - y) * 0.45 > 1.05 - cover * 0.85) dirt[j] = 1;
                }
                const stuff = Math.round(this.mat[j]);
                if (this.jobs.grime && stuff === 1) grime[j] = 1;
                if (this.jobs.wax && stuff === 0) bare[j] = 1;
                if (this.jobs.paint !== undefined && stuff === 0) this.layers.coat.value[j] = 1;
                if (this.jobs.caked) {
                    const y = (this.positions[j * 3 + 1] - bottom) / height;
                    const n = valueNoise(this.positions[j * 3] * CRUST.scale + seed, this.positions[j * 3 + 1] * CRUST.scale, this.positions[j * 3 + 2] * CRUST.scale);
                    if (n + (1 - y) * CRUST.low + (this.wheel[j] ? CRUST.wheels : 0) > CRUST.over + CRUST.low * 0.5) caked[j] = 1;
                }
            }
        }
        for (const name of LAYERS) {
            const data = this.layers[name];
            const had = new Uint8Array(count);
            let total = 0;
            for (let j = 0; j < count; j++) {
                if (data.value[j] <= 0) continue;
                total += this.score[j];
                had[j] = 1;
            }
            this.had[name] = had;
            data.total = total;
            data.left = total;
            data.attribute.needsUpdate = true;
        }
        for (let j = 0; j < count; j++) this.before[j] = Math.max(dirt[j], caked[j]);
        this.beforeAttribute.needsUpdate = true;
        this.partDone.fill(false);
        this.uniforms.flash.value.fill(-100);
        this.recountParts();
        this.grid.clear();
        for (let i = 0; i < count; i++) {
            if (!this.weight[i]) continue;
            const key = this.key(this.positions[i * 3], this.positions[i * 3 + 1], this.positions[i * 3 + 2]);
            const list = this.grid.get(key);
            if (list) list.push(i);
            else this.grid.set(key, [i]);
        }
    }

    /** Each point's part: a wheel's by its hub (front or back, left or right), else by where it is and which way it faces. */
    private assignParts(): void {
        const box = new THREE.Box3();
        const v = new THREE.Vector3();
        const count = this.part.length;
        for (let i = 0; i < count; i++) box.expandByPoint(v.fromArray(this.positions, i * 3));
        const length = box.max.x - box.min.x;
        const front = box.max.x - length * SPLIT.ends;
        const back = box.min.x + length * SPLIT.ends;
        const middle = (box.min.z + box.max.z) / 2;
        const sums = PARTS.map(() => new THREE.Vector3());
        const counts = new Float64Array(PARTS.length);
        for (let i = 0; i < count; i++) {
            const x = this.positions[i * 3];
            const z = this.positions[i * 3 + 2];
            let part: Part;
            const hub = this.wheel[i] ? this.hubs.get(this.wheel[i]) : this.archOf(i);
            // (Right is +z: facing +x, standing up.)
            if (hub) part = hub.x > 0 ? (hub.z > middle ? 'wheelFR' : 'wheelFL') : hub.z > middle ? 'wheelBR' : 'wheelBL';
            else if (x > front) part = 'front';
            else if (x < back) part = 'back';
            else if (this.normals[i * 3 + 1] > SPLIT.up) part = 'top';
            else part = z > middle ? 'right' : 'left';
            const k = PARTS.indexOf(part);
            this.part[i] = k;
            if (!this.wheel[i] && hub) this.well[i] = k + 1;
            sums[k].add(v.fromArray(this.positions, i * 3));
            counts[k]++;
        }
        PARTS.forEach((_, k) => this.partMiddle[k].copy(counts[k] ? sums[k].divideScalar(counts[k]) : box.getCenter(v)));
        this.uniforms.carTop.value = box.max.y;
    }

    /** The wheel whose arch a point of the body is in (near its hub, facing into the arch), if any. */
    private archOf(i: number): Hub | undefined {
        const x = this.positions[i * 3];
        const y = this.positions[i * 3 + 1];
        const z = this.positions[i * 3 + 2];
        for (const hub of this.hubs.values()) {
            const dx = hub.x - x;
            const dy = hub.y - y;
            const round = Math.hypot(dx, dy);
            if (round > hub.r * WELL.reach || Math.abs(z - hub.z) > hub.r * WELL.side) continue;
            const nx = this.normals[i * 3];
            const ny = this.normals[i * 3 + 1];
            const towards = round > 1e-5 ? (nx * dx + ny * dy) / round : 0;
            if (towards > WELL.facing || ny < WELL.down) return hub;
        }
        return undefined;
    }

    /** A part done: what's left on it cleaned off (every layer; a wheel's surroundings with it), counted as done. */
    private cleanPart(part: number): void {
        const count = this.part.length;
        for (const name of LAYERS) {
            const data = this.layers[name];
            let any = false;
            for (let i = 0; i < count; i++) {
                if (this.part[i] !== part || data.value[i] <= 0) continue;
                data.left -= data.value[i] * this.score[i];
                this.partLeft[part] -= data.value[i] * this.score[i];
                data.value[i] = 0;
                any = true;
            }
            if (any) data.attribute.needsUpdate = true;
        }
    }

    /** Each part's total and what's left of it, from the layers as they are. */
    private recountParts(): void {
        this.partTotal.fill(0);
        this.partLeft.fill(0);
        const count = this.part.length;
        for (const name of LAYERS) {
            const value = this.layers[name].value;
            for (let i = 0; i < count; i++) {
                if (!this.weight[i]) continue;
                // (A point that had this layer: counted in its total once, what's left of it in its left.)
                const had = this.had[name][i];
                if (!had) continue;
                this.partTotal[this.part[i]] += this.score[i];
                this.partLeft[this.part[i]] += value[i] * this.score[i];
            }
        }
    }

    private key(x: number, y: number, z: number): number {
        return cellKey(Math.floor(x / this.cell), Math.floor(y / this.cell), Math.floor(z / this.cell));
    }

    /**
     * A tool at a point (the car's own space), facing `normal`: what it's for taken off within `radius`, most at its middle,
     * `amount` of it (how far it was rubbed, or how long the washer was held). Only what faces it (not through the car to its
     * other side). The clean that came, and how much it touched that it couldn't do (what's in the way: crust under the
     * sponge, dirt under the cloth, dirty paint under the wax).
     */
    public work(tool: Tool, point: THREE.Vector3, normal: THREE.Vector3, radius: number, amount: number): { gained: number; blocked: number } {
        const r2 = radius * radius;
        const wheelR2 = r2 * WHEELS.reach * WHEELS.reach;
        const before = this.clean;
        const now = performance.now() / 1000;
        const rates = WORK[tool];
        const dirt = this.layers.dirt;
        const caked = this.layers.caked;
        let blocked = 0;
        let wet = false;
        const wets = tool !== 'wax';
        const changed = new Set<Layer>();
        let sprayedSome = false;
        const span = Math.ceil((radius * WHEELS.reach) / this.cell);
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
                const onWheel = this.wheel[i] > 0;
                const limit = onWheel ? wheelR2 : r2;
                if (d2 > limit) continue;
                // (A hard spot: nothing outside its biggest.)
                const brush = BRUSH[tool];
                const d = Math.sqrt(d2);
                const reach = Math.sqrt(limit);
                if (brush && d > reach * Math.max(...Object.values(brush))) continue;
                // (Forgiving: what faces a little away from it still gets it (round an edge, a sill), not what's behind.)
                if (!onWheel && this.normals[i * 3] * normal.x + this.normals[i * 3 + 1] * normal.y + this.normals[i * 3 + 2] * normal.z < REACH.facing) continue;
                // Wet now (clean or not), drying from here. A tool with a hard spot (the washer): wet only a little past what
                // it's cleaning there (the spot of what's under it: crust's wide, dirt's tight; clean paint: dirt's).
                let wetHere = true;
                if (brush) {
                    let spot = 0;
                    for (const name of LAYERS) if (brush[name] && this.layers[name].value[i] > 0) spot = Math.max(spot, brush[name]!);
                    if (!spot) spot = brush.dirt ?? Math.min(...Object.values(brush));
                    wetHere = d <= reach * spot * WET_SPOT;
                }
                if (wets && wetHere) {
                    this.wetAt[i] = now;
                    wet = true;
                }
                const soft = amount * (1 - d2 / limit);
                // The paint gun on the paint (clean): sprayed on, in its colour, in its spot.
                if (tool === 'spray' && Math.round(this.mat[i]) === 0 && dirt.value[i] <= BLOCK.dirtyForWax && caked.value[i] <= BLOCK.dirtyForWax) {
                    const spot = reach * (brush?.coat ?? 1);
                    if (d <= spot) sprayedSome = true;
                }
                for (const name of LAYERS) {
                    const rate = rates[name];
                    const data = this.layers[name];
                    const has = data.value[i];
                    if (!rate || has <= 0) continue;
                    // (A hard spot: this layer's own, flat across, falling off only at its very edge.)
                    let strength = soft;
                    if (brush) {
                        const spot = reach * (brush[name] ?? 0);
                        if (d > spot) continue;
                        strength = amount * (1 - Math.pow(d / spot, 4));
                    }
                    // What's in the way.
                    const inWay =
                        (name === 'dirt' && tool === 'sponge' && caked.value[i] > BLOCK.crust) ||
                        (name === 'grime' && dirt.value[i] > BLOCK.dirtOnGlass) ||
                        ((name === 'bare' || name === 'coat') && (dirt.value[i] > BLOCK.dirtyForWax || caked.value[i] > BLOCK.dirtyForWax));
                    if (inWay) {
                        blocked += this.weight[i];
                        continue;
                    }
                    let next = Math.max(0, has - strength * rate);
                    if (next < SNAP[name]) next = 0;
                    data.left -= (has - next) * this.score[i];
                    this.partLeft[this.part[i]] -= (has - next) * this.score[i];
                    data.value[i] = next;
                    changed.add(name);
                }
                // The sponge on crust (nothing of it to take): in the way too.
                if (tool === 'sponge' && caked.value[i] > BLOCK.crust) blocked += this.weight[i];
            }
        }
        for (const name of changed) this.layers[name].attribute.needsUpdate = true;
        if (wet) this.wetAttribute.needsUpdate = true;
        // The paint gun's paint (where it reached clean paint), into the paint's texture: as fine as the brush.
        if (sprayedSome) this.spray(point, normal, radius * (BRUSH.spray?.coat ?? 1), amount);
        return { gained: this.clean - before, blocked };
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
                    // A paint job: what's not been sprayed yet, in its colour.
                    if (this.jobs.paint !== undefined && this.had.coat) this.layer()?.fillBare(this.jobs.paint);
                    for (const name of LAYERS) {
                        this.layers[name].left = 0;
                        this.layers[name].value.fill(0);
                        this.layers[name].attribute.needsUpdate = true;
                    }
                    this.partLeft.fill(0);
                    this.uniforms.wash.value = 1;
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
        if (this.paintLayer) this.paintLayer.dispose();
        else this.paintSkirt.dispose();
    }
}

/** Across a detail facing `n`, level (along the car where it can be), its up (n x across) up the car, not down. */
function levelAcross(n: THREE.Vector3): THREE.Vector3 {
    const forward = new THREE.Vector3(1, 0, 0);
    const u = forward.sub(n.clone().multiplyScalar(forward.dot(n)));
    if (u.lengthSq() < 1e-4) u.set(0, 0, 1).sub(n.clone().multiplyScalar(n.z));
    u.normalize();
    if (new THREE.Vector3().crossVectors(n, u).y < 0) u.negate();
    return u;
}

/** `u` turned round `n` by `angle`. */
function turned(u: THREE.Vector3, n: THREE.Vector3, angle: number): THREE.Vector3 {
    return u.clone().applyAxisAngle(n, angle);
}

/** The shadow's gradient (every car's). */
let shadowTexture: THREE.CanvasTexture | null = null;

const cellKey = (x: number, y: number, z: number): number => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;

/** A smooth noise over space (0 to 1): where the crust goes. */
function valueNoise(x: number, y: number, z: number): number {
    const hash = (a: number, b: number, c: number) => {
        const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
        return h - Math.floor(h);
    };
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const w = fz * fz * (3 - 2 * fz);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const x00 = lerp(hash(ix, iy, iz), hash(ix + 1, iy, iz), u);
    const x10 = lerp(hash(ix, iy + 1, iz), hash(ix + 1, iy + 1, iz), u);
    const x01 = lerp(hash(ix, iy, iz + 1), hash(ix + 1, iy, iz + 1), u);
    const x11 = lerp(hash(ix, iy + 1, iz + 1), hash(ix + 1, iy + 1, iz + 1), u);
    return lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
}

// ---------------------------------------------------------------- building it

/**
 * The model's meshes as one, in its own space, laid along x (its front +x), its middle over the origin, standing on y 0,
 * CAR.length long. Each face its own corners (flat); `wheel`: which wheel each corner's of (0: the body).
 */
function merged(model: THREE.Object3D, length = CAR.length): THREE.BufferGeometry {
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
    geometry.scale(length / size, length / size, length / size);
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
    let uvs = Array.from(source.attributes.uvPaint.array as Float32Array);
    for (let t = 0; t < times; t++) {
        const uv: number[] = [];
        for (let i = 0; i < uvs.length; i += 6) {
            const A = uvs.slice(i, i + 2);
            const B = uvs.slice(i + 2, i + 4);
            const C = uvs.slice(i + 4, i + 6);
            const mid = (u: number[], q: number[]) => [(u[0] + q[0]) / 2, (u[1] + q[1]) / 2];
            const AB = mid(A, B);
            const BC = mid(B, C);
            const CA = mid(C, A);
            uv.push(...A, ...AB, ...CA, ...AB, ...B, ...BC, ...CA, ...BC, ...C, ...AB, ...BC, ...CA);
        }
        uvs = uv;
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
    geometry.setAttribute('uvPaint', new THREE.Float32BufferAttribute(uvs, 2));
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
function dirtyMaterial(uniforms: DirtyCar['uniforms']): THREE.MeshLambertMaterial {
    const material = new THREE.MeshLambertMaterial({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uWash = uniforms.wash;
        shader.uniforms.uRoll = uniforms.roll;
        shader.uniforms.uTime = uniforms.time;
        shader.uniforms.uPaint = uniforms.paint;
        shader.uniforms.uPainted = uniforms.painted;
        shader.uniforms.uWaxOn = uniforms.waxOn;
        shader.uniforms.uDecalAt = uniforms.decalAt;
        shader.uniforms.uDecalU = uniforms.decalU;
        shader.uniforms.uDecalN = uniforms.decalN;
        shader.uniforms.uDecalColor = uniforms.decalColor;
        shader.uniforms.uDecalCount = uniforms.decalCount;
        shader.uniforms.uDecalPick = uniforms.decalPick;
        shader.uniforms.uRacing = uniforms.racing;
        shader.uniforms.uRacingColor = uniforms.racingColor;
        shader.uniforms.uSide = uniforms.side;
        shader.uniforms.uSideColor = uniforms.sideColor;
        shader.uniforms.uCarTop = uniforms.carTop;
        shader.uniforms.uFlash = uniforms.flash;
        shader.uniforms.uReveal = uniforms.reveal;
        shader.uniforms.uRevealOn = uniforms.revealOn;
        shader.uniforms.uPaintMap = uniforms.paintMap;
        shader.uniforms.uFinish = uniforms.finish;
        shader.uniforms.uFinishOn = uniforms.finishOn;
        shader.uniforms.uPearl = uniforms.pearl;
        shader.uniforms.uGleamAt = uniforms.gleamAt;
        shader.uniforms.uWipe = uniforms.wipe;
        shader.uniforms.uWipeOn = uniforms.wipeOn;
        Object.assign(shader.uniforms, SHARED);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>
attribute float dirt;
attribute float caked;
attribute float grime;
attribute float bare;
attribute float coat;
varying float vCoat;
attribute vec2 uvPaint;
varying vec2 vUvPaint;
attribute float before;
varying float vBefore;
varying vec3 vObjN;
varying float vCaked;
varying float vGrime;
varying float vBare;
varying float vPart;
varying float vArch;
attribute vec4 kind;
attribute vec4 hub;
attribute float wetAt;
varying float vMat;
uniform float uRoll;
uniform float uTime;
uniform float uWetDry;
varying float vDirt;
varying float vWet;
varying vec3 vObj;
vec2 rollTurn(vec2 v, float a) { float c = cos(a); float s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }`)
            .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
if (kind.x > 0.5) objectNormal.xy = rollTurn(objectNormal.xy, -uRoll / max(hub.w, 0.001));`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
if (kind.x > 0.5) transformed.xy = rollTurn(transformed.xy - hub.xy, -uRoll / max(hub.w, 0.001)) + hub.xy;
vDirt = dirt;
vCaked = caked;
vPart = kind.z;
vArch = kind.w;
vGrime = grime;
vBare = bare;
vCoat = coat;
vUvPaint = uvPaint;
vBefore = before;
vObjN = objectNormal;
vMat = kind.y;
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
varying float vCoat;
varying vec2 vUvPaint;
uniform sampler2D uPaintMap;
uniform vec4 uFinish;
uniform float uFinishOn;
uniform float uPearl;
uniform float uGleamAt;
uniform float uWipe;
uniform float uWipeOn;
varying float vBefore;
varying vec3 vObjN;
uniform vec4 uDecalAt[${DETAIL.most}];
uniform vec3 uDecalU[${DETAIL.most}];
uniform vec4 uDecalN[${DETAIL.most}];
uniform vec3 uDecalColor[${DETAIL.most}];
uniform int uDecalCount;
uniform int uDecalPick;
uniform float uRacing;
uniform vec3 uRacingColor;
uniform float uSide;
uniform vec3 uSideColor;
uniform float uCarTop;
float decalDot2(vec2 v) { return dot(v, v); }
/** A five-pointed star (Inigo Quilez's). */
float sdStar5(vec2 p, float r, float rf) {
    const vec2 k1 = vec2(0.809016994375, -0.587785252292);
    const vec2 k2 = vec2(-0.809016994375, -0.587785252292);
    p.x = abs(p.x);
    p -= 2.0 * max(dot(k1, p), 0.0) * k1;
    p -= 2.0 * max(dot(k2, p), 0.0) * k2;
    p.x = abs(p.x);
    p.y -= r;
    vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
/** A heart (Inigo Quilez's), point down. */
float sdHeart(vec2 p) {
    p.x = abs(p.x);
    if (p.y + p.x > 1.0) return sqrt(decalDot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
    return sqrt(min(decalDot2(p - vec2(0.0, 1.0)), decalDot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
/** A detail's shape (DECALS: star, ring, heart, diamond, checker), -1 to 1 across: under 0 inside. */
float decalShape(int kind, vec2 p) {
    if (kind == 0) return sdStar5(p * vec2(1.0, -1.0) * -1.0, 0.95, 0.45);
    if (kind == 1) return min(abs(length(p) - 0.68) - 0.16, length(p) - 0.26);
    if (kind == 2) return sdHeart(p * 0.62 + vec2(0.0, 0.52)) / 0.62;
    if (kind == 3) return (abs(p.x) * 0.75 + abs(p.y) - 0.92) * 0.7;
    return max(abs(p.x), abs(p.y)) - 0.86;
}
uniform float uPainted;
uniform float uRefl[6];
uniform float uRough[6];
uniform float uSpec[6];
uniform float uBase[6];
uniform float uMetal[6];
uniform float uGlow[6];
uniform vec3 uCrustLight;
uniform vec3 uCrustDark;
uniform float uCrustScale;
uniform float uCrustCracks;
uniform vec3 uGrime;
uniform float uGrimeAmount;
uniform float uGrimeScale;
uniform float uWaxOn;
uniform float uShine;
uniform float uCarLight;
uniform float uCarVivid;
uniform float uWaxRefl;
uniform float uWaxSpec;
uniform float uWaxDull;
uniform float uWaxHaze;
uniform float uTime;
uniform float uFlash[9];
uniform float uReveal;
uniform float uRevealOn;
varying float vPart;
varying float vArch;
varying float vMat;
varying float vCaked;
varying float vGrime;
varying float vBare;
/** How much mud's over this pixel (the colour's part sets it; the light's part reads it), grime, and wax. */
float gMud;
float gGrime;
float gWax;
/** How much of a picked detail's glow is on this pixel (its own light, so it shows in the shade too). */
float gPick;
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
gPick = 0.0;
if (int(vMat + 0.5) == 0) {
    // Paint sprayed on (the paint only): its colour, in the old one's shade, as far as it's been sprayed (a sprayed,
    // slightly mottled edge).
    vec4 sprayed = texture2D(uPaintMap, vUvPaint);
    if (sprayed.a > 0.003) {
        float cover = smoothstep(0.08, 0.8, sprayed.a * (1.0 + (mudNoise(vObj * 60.0) - 0.5) * 0.5 * (1.0 - sprayed.a)));
        float tone = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, sprayed.rgb / sprayed.a * clamp(0.35 + tone * 1.3, 0.3, 1.4), cover);
    }
    // Stripes: racing, over its top (two bands either side of the middle); along its sides.
    vec3 on = normalize(vObjN);
    if (uRacing > 0.5 && on.y > 0.3) {
        float z = abs(vObj.z);
        float band = smoothstep(${DETAIL.racingGap.toFixed(3)}, ${(DETAIL.racingGap + 0.008).toFixed(3)}, z) * (1.0 - smoothstep(${(DETAIL.racingGap + DETAIL.racingWidth).toFixed(3)}, ${(DETAIL.racingGap + DETAIL.racingWidth + 0.008).toFixed(3)}, z));
        diffuseColor.rgb = mix(diffuseColor.rgb, uRacingColor, band);
    }
    if (uSide > 0.5 && abs(on.z) > 0.45) {
        float band = 1.0 - smoothstep(${DETAIL.sideWidth.toFixed(3)}, ${(DETAIL.sideWidth + 0.008).toFixed(3)}, abs(vObj.y - uCarTop * ${DETAIL.sideAt.toFixed(3)}));
        diffuseColor.rgb = mix(diffuseColor.rgb, uSideColor, band);
    }
    // Details: each laid on the paint from its own facing (not through the car), a white edge round it.
    for (int k = 0; k < ${DETAIL.most}; k++) {
        if (k >= uDecalCount) break;
        vec3 d = vObj - uDecalAt[k].xyz;
        float size = uDecalAt[k].w;
        vec3 n = uDecalN[k].xyz;
        if (abs(dot(d, n)) > size * 0.6 || dot(on, n) < 0.25) continue;
        vec3 u = uDecalU[k];
        vec2 p = vec2(dot(d, u), dot(d, cross(n, u))) / size;
        bool picked = k == uDecalPick;
        if (max(abs(p.x), abs(p.y)) > (picked ? 1.6 : 1.2)) continue;
        int kind = int(uDecalN[k].w + 0.5);
        float sd = decalShape(kind, p);
        float fill = 1.0 - smoothstep(-0.02, 0.02, sd);
        float edge = (1.0 - smoothstep(0.05, 0.09, sd)) - fill;
        vec3 color = uDecalColor[k];
        if (kind == 4) color = mod(floor(p.x * 3.0 + 3.0) + floor(p.y * 3.0 + 3.0), 2.0) < 1.0 ? color : vec3(0.95);
        if (picked) {
            // Picked: a thick yellow glow round its shape, pulsing, and a dashed ring turning round it.
            float pulse = 0.6 + 0.4 * sin(uTime * 7.0);
            float glow = (1.0 - smoothstep(0.06, 0.3, sd)) - fill;
            float dash = step(0.5, fract(atan(p.y, p.x) * 1.909859 + uTime * 0.8));
            float ring = (1.0 - smoothstep(0.03, 0.07, abs(length(p) - 1.35))) * dash;
            gPick = max(gPick, clamp(glow, 0.0, 1.0) * pulse + ring);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.82, 0.15), clamp(glow, 0.0, 1.0) * pulse);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.3), ring);
            color = mix(color, vec3(1.0), 0.18 * pulse);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97), clamp(edge, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, color, fill);
    }
}
{
    // (The before/after: the dirt it came in with, past the wiping line.)
    float d = max(clamp(vDirt * uWash, 0.0, 1.0), uWipeOn * vBefore * step(uWipe, vObj.x));
    float n = mudNoise(vObj * uMudScale) * 0.65 + mudNoise(vObj * uMudFine) * 0.35;
    float mud = smoothstep(0.05, 0.3, d * 1.2 - (1.0 - n) * 0.5);
    vec3 mudColor = mix(uDark, uMud, mudNoise(vObj * 5.0 + 7.0));
    diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - uMudDim * d), mudColor, mud * 0.94);
    gMud = mud * 0.94;
    // Crust: thick, dark, grainy, cracked; in its own patches.
    float c = clamp(vCaked * uWash, 0.0, 1.0);
    float crust = smoothstep(0.08, 0.3, c * 1.25 - (1.0 - mudNoise(vObj * 2.3 + 3.0)) * 0.4);
    float grain = mudNoise(vObj * uCrustScale);
    float crack = 1.0 - smoothstep(0.0, 0.035, abs(mudNoise(vObj * uCrustScale * 0.45 + 11.0) - 0.5));
    vec3 crustColor = mix(uCrustDark, uCrustLight, grain) * (0.8 + 0.4 * mudNoise(vObj * uCrustScale * 2.7));
    crustColor *= 1.0 - uCrustCracks * crack;
    diffuseColor.rgb = mix(diffuseColor.rgb, crustColor, crust);
    gMud = max(gMud, crust);
    // Grime on the glass: a milky film, thicker in spots.
    float g = clamp(vGrime * uWash, 0.0, 1.0);
    gGrime = g * (0.55 + 0.45 * smoothstep(0.3, 0.75, mudNoise(vObj * uGrimeScale))) * uGrimeAmount;
    diffuseColor.rgb = mix(diffuseColor.rgb, uGrime, gGrime);
    // Wax (paint, on wax cars): how much it's had; a haze while it's half rubbed in.
    gWax = int(vMat + 0.5) == 0 ? uWaxOn * (1.0 - clamp(vBare * uWash, 0.0, 1.0)) : 0.0;
    float haze = clamp(1.0 - abs(vBare * 2.0 - 1.0), 0.0, 1.0) * uWaxOn * float(int(vMat + 0.5) == 0) * uWash;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), haze * uWaxHaze * 0.6);
    // Wet: a little darker, and towards a deep blue, as water is; drying with it.
    diffuseColor.rgb *= 1.0 - uWetDarken * vWet;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * uWetTint, uWetTintAmount * vWet);
}`)
            .replace('#include <opaque_fragment>', `{
    // What it's made of: the garage mirrored in it (more at a slant, blurred as it's rough, tinted if it's metal), its own
    // colour's share, a highlight, a glow. Mud dulls it; water brings some of it back.
    int stuff = int(vMat + 0.5);
    // (Waxed paint: smoother and more of a mirror; on a wax car, unwaxed paint duller.)
    float dull = stuff == 0 ? 1.0 - uWaxOn * uWaxDull * (1.0 - gWax) : 1.0;
    float rough = uRough[stuff] * (1.0 - gWax * 0.7);
    bool rare = stuff == 0 && uFinishOn > 0.5;
    if (rare) rough *= uFinish.z;
    vec3 eye = normalize(vViewPosition);
    float facing = max(dot(normal, eye), 0.0);
    float base = uRefl[stuff] + gWax * uWaxRefl;
    if (rare) base = max(base, uFinish.y);
    float mirror = base + (1.0 - base) * pow(1.0 - facing, 5.0) * (1.0 - rough);
    mirror *= max(1.0 - gMud, vWet * 0.6) * (1.0 - gGrime) * dull * uShine;
    vec3 bounce = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
    vec3 env = textureLod(uEnv, bounce, rough * uEnvBlur).rgb;
    env = mix(env, env * diffuseColor.rgb, rare ? uFinish.x : uMetal[stuff]);
    outgoingLight = mix(outgoingLight * uBase[stuff], env, clamp(mirror, 0.0, 1.0));
    vec3 lit = normalize(normalize(vec3(0.35, 0.8, 0.45)) + eye);
    outgoingLight += vec3(1.0) * pow(max(dot(normal, lit), 0.0), mix(220.0, 6.0, rough)) * uSpec[stuff] * (1.0 + gWax * uWaxSpec) * dull * (1.0 - gMud) * (1.0 - gGrime) * uShine;
    outgoingLight += diffuseColor.rgb * uGlow[stuff] * (1.0 - gMud);
    if (rare) {
        float clear = (1.0 - gMud) * (1.0 - gGrime);
        // Flakes: tiny glints, coming and going as it turns.
        float glint = step(0.972, mudHash(floor(vObj * 150.0) + floor(facing * 7.0)));
        outgoingLight += vec3(1.0, 0.96, 0.88) * glint * uFinish.w * 0.9 * clear;
        // Pearl: pink at a slant, a cool blue face on.
        vec3 shift = mix(vec3(1.0, 0.5, 0.85), vec3(0.45, 0.9, 1.0), facing);
        outgoingLight += shift * uPearl * 0.3 * clear;
    }
}
{
    // Wet: a shine from the light above, and a sheen at the edges, drying away.
    vec3 toEye = normalize(vViewPosition);
    vec3 halfway = normalize(normalize(vec3(0.35, 0.8, 0.45)) + toEye);
    float shine = pow(max(dot(normal, halfway), 0.0), uWetTight);
    float sheen = pow(1.0 - max(dot(normal, toEye), 0.0), 3.0);
    outgoingLight += vec3(0.92, 0.96, 1.0) * (shine * uWetShine + sheen * uWetSheen) * vWet;
}
{
    // A gleam sweeping across the paint (a rare finish showing through the dirt).
    float sinceGleam = uTime - uGleamAt;
    if (int(vMat + 0.5) == 0 && sinceGleam >= 0.0 && sinceGleam < 1.1) {
        float along = sinceGleam / 1.1 * 7.0 - 3.5;
        float bandGleam = exp(-pow((vObj.x + vObj.y * 0.7 - along) * 3.5, 2.0));
        outgoingLight += vec3(1.0, 0.92, 0.7) * bandGleam * 0.9 * (1.0 - gMud * 0.6);
    }
    // The before/after's line: bright where it's wiping.
    if (uWipeOn > 0.5) outgoingLight += vec3(1.0, 0.97, 0.85) * exp(-pow((vObj.x - uWipe) * 12.0, 2.0)) * 1.1;
    // A picked detail's glow, lit of its own.
    outgoingLight += vec3(1.0, 0.8, 0.2) * gPick * 0.45;
    // A part just done: a flash, and a band of light sweeping up it.
    float since = uTime - uFlash[int(vPart + 0.5)];
    if (since >= 0.0 && since < ${FLASH.seconds.toFixed(2)}) {
        float g = 1.0 - since / ${FLASH.seconds.toFixed(2)};
        float band = exp(-pow((vObj.y - since * 3.0 + 0.4) * 5.0, 2.0));
        outgoingLight += vec3(1.0, 0.98, 0.88) * (g * g * 0.5 + band * g * 0.9);
    }
    // What's left of the job in hand, shown up: pulsing orange.
    if (uRevealOn > 0.0) {
        float left = uReveal < 0.5 ? vDirt : uReveal < 1.5 ? vCaked : uReveal < 2.5 ? vGrime : uReveal < 3.5 ? vBare : vCoat;
        float pulse = 0.55 + 0.45 * sin(uTime * 6.0);
        outgoingLight += vec3(1.0, 0.42, 0.08) * smoothstep(0.05, 0.3, left) * pulse * uRevealOn * uWash * (1.0 - vArch);
    }
}
// Every car: lighter, its colours stronger (CAR_LOOK).
outgoingLight = ${CAR_LOOK_GLSL};
#include <opaque_fragment>`);
    };
    return material;
}
