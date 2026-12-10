// World.ts: the hub and the lane. The scenery is library3d's (the KayKit Forest Nature pack's trees, bushes, rocks and
// grass; the desert plants pack's palms), merged into assets/models/nature.glb by tools/build-assets.mjs and drawn
// instanced; the pad, pens, stand and bar are simple shapes. The lane runs down +z from the throw pad, one coloured
// strip per biome with its own scenery; a locked biome is greyed behind a gate with its power on a sign. Pens on the left (fenced when owned, the next one for sale), the treat stand and the
// training bar on the right. Positions come from EggsConfig's HUB.

import * as THREE from 'three';
import { gltfLoader } from './gltf';
import natureUrl from '../../assets/models/nature.glb?url';
import foodsUrl from '../../assets/models/foods.glb?url';
import type { Biome } from '../../simulator/config/balance';
import { GROUND, HUB, RIVALS, RUN, TREATS, WINGS, laneSpans, planFor, stepsFor } from '../EggsConfig';
import { bendSegments, bendUniforms } from './Bend';
import { createLava } from '../../../lava/game/LavaSurface';
import { detour, type Rect } from './Detour';

/**
 * Egg Run's treadmill (simple shapes: the library has none on its own): a deck with a striped belt (its texture scrolls),
 * side rails, two uprights, a handlebar and a console, facing +z (the runner looks down the lane). `belt`: the texture
 * to scroll; `top`: the belt's height (the runner stands on it).
 */
export function treadmillMesh(): { group: THREE.Group; belt: THREE.Texture; top: number } {
    const group = new THREE.Group();
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#25282f';
    context.fillRect(0, 0, 32, 64);
    context.fillStyle = '#4b505c';
    context.fillRect(0, 0, 32, 10);
    const belt = new THREE.CanvasTexture(canvas);
    belt.colorSpace = THREE.SRGBColorSpace;
    belt.wrapS = belt.wrapT = THREE.RepeatWrapping;
    belt.repeat.set(1, 7);
    const top = 0.27;
    const frame = matte('#e04b3f'), dark = matte('#3b3f4a'), metal = matte('#c9ced6', { metalness: 0.4, roughness: 0.45 });
    const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
        mesh.position.set(x, y, z);
        group.add(mesh);
        return mesh;
    };
    box(1.3, 0.22, 2.9, dark, 0, 0.11, 0);
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: belt, roughness: 0.9 }));
    surface.position.y = top - 0.04;
    group.add(surface);
    for (const x of [-0.6, 0.6]) {
        box(0.14, 0.12, 2.9, frame, x, 0.26, 0);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.25, 8), metal);
        post.position.set(x * 0.92, 0.85, 1.32);
        group.add(post);
        // (Side handles, from the uprights back a little.)
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8).rotateX(Math.PI / 2), metal);
        handle.position.set(x * 0.92, 1.05, 1.0);
        group.add(handle);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.15, 8).rotateZ(Math.PI / 2), metal);
    bar.position.set(0, 1.42, 1.32);
    group.add(bar);
    const console = box(0.95, 0.4, 0.12, frame, 0, 1.6, 1.36);
    console.rotation.x = -0.35;
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.22), new THREE.MeshBasicMaterial({ color: '#7fd3ff' }));
    screen.position.set(0, 0, -0.065);
    screen.rotation.y = Math.PI;
    console.add(screen);
    group.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
    return { group, belt, top };
}

/** Seeded random for the scenery (same layout every time). */
function random(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), a | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Collects copies of one shape and draws them as one instanced mesh. */
class Scatter {
    private readonly items = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] }>();
    public add(key: string, geometry: THREE.BufferGeometry, material: THREE.Material, matrix: THREE.Matrix4): void {
        let item = this.items.get(key);
        if (!item) this.items.set(key, item = { geometry, material, matrices: [] });
        item.matrices.push(matrix.clone());
    }
    /** A library model (every mesh of it), `height` metres tall, standing at (x, z), `y` up (on a terrace). */
    public model(model: NatureModel | undefined, x: number, z: number, height: number, yaw = 0, squash = 1, y = 0): void {
        if (!model) return;
        const at = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)),
            new THREE.Vector3(height, height * squash, height));
        model.parts.forEach((part, i) => this.add(`${model.name}#${i}`, part.geometry, part.material, at.clone().multiply(part.base)));
    }
    public build(parent: THREE.Object3D): void {
        for (const { geometry, material, matrices } of this.items.values()) {
            const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
            matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            parent.add(mesh);
        }
    }
}

/** One library model: its meshes, each with the matrix that stands it on the ground at 1 m tall. */
interface NatureModel {
    name: string;
    parts: { geometry: THREE.BufferGeometry; material: THREE.Material; base: THREE.Matrix4 }[];
}

/** nature.glb's models by name (Tree_1_A, Bush_2_A, Rock_3_A, Grass_1_A, PalmTree_1, Plant_3...). */
export async function loadNature(url: string = natureUrl): Promise<Map<string, NatureModel>> {
    const gltf = await gltfLoader.loadAsync(url);
    const models = new Map<string, NatureModel>();
    gltf.scene.updateMatrixWorld(true);
    for (const holder of gltf.scene.children) {
        const box = new THREE.Box3().setFromObject(holder);
        const tall = Math.max(0.001, box.max.y - box.min.y);
        const centre = box.getCenter(new THREE.Vector3());
        const normalise = new THREE.Matrix4().makeScale(1 / tall, 1 / tall, 1 / tall)
            .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z));
        const parts: NatureModel['parts'] = [];
        holder.traverse(o => {
            const mesh = o as THREE.Mesh;
            if (!mesh.isMesh) return;
            const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            parts.push({ geometry: mesh.geometry, material, base: normalise.clone().multiply(mesh.matrixWorld) });
        });
        models.set(holder.name, { name: holder.name, parts });
    }
    return models;
}

/** foods.glb's treats by id ('carrot'...), each 1 m tall, its middle at the origin (they spin in the air). */
export async function loadFoods(): Promise<Map<string, THREE.Object3D>> {
    const gltf = await gltfLoader.loadAsync(foodsUrl);
    const foods = new Map<string, THREE.Object3D>();
    for (const holder of [...gltf.scene.children]) {
        const box = new THREE.Box3().setFromObject(holder);
        const tall = Math.max(0.001, box.max.y - box.min.y);
        const centre = box.getCenter(new THREE.Vector3());
        const unit = new THREE.Group();
        holder.position.sub(centre);
        unit.add(holder);
        unit.scale.setScalar(1 / tall);
        const wrap = new THREE.Group();
        wrap.name = holder.name;
        wrap.add(unit);
        wrap.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
        foods.set(holder.name, wrap);
    }
    return foods;
}

/** A copy of a treat, `size` metres tall, centred. */
export function foodMesh(foods: Map<string, THREE.Object3D>, id: string, size: number): THREE.Object3D {
    const source = foods.get(id);
    if (!source) throw new Error(`Missing treat model: ${id}`);
    const copy = source.clone(true);
    copy.scale.setScalar(size);
    return copy;
}

const matrix = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
/** The guide path's arrows: at most this many, this far apart (m). */
const TRAIL_MAX = 24, TRAIL_GAP = 1.4;

/** A polygon grown outwards by `width` (mitred corners): an outline to draw under it. */
function outlinePolygon(points: THREE.Vector2[], width: number): THREE.Vector2[] {
    const area = points.reduce((sum, p, i) => { const q = points[(i + 1) % points.length]; return sum + p.x * q.y - q.x * p.y; }, 0);
    const side = area > 0 ? 1 : -1;
    const normal = (a: THREE.Vector2, b: THREE.Vector2) => new THREE.Vector2(b.y - a.y, a.x - b.x).normalize().multiplyScalar(side);
    return points.map((p, i) => {
        const before = points[(i + points.length - 1) % points.length], after = points[(i + 1) % points.length];
        const n1 = normal(before, p), n2 = normal(p, after);
        const miter = n1.clone().add(n2);
        const scale = width / Math.max(0.3, (1 + n1.dot(n2)) / 2) / 2;
        return p.clone().add(miter.multiplyScalar(scale));
    });
}
const quat = new THREE.Quaternion();
function place(x: number, y: number, z: number, sx: number, sy = sx, sz = sx, yaw = 0, tilt = 0): THREE.Matrix4 {
    quat.setFromEuler(new THREE.Euler(tilt, yaw, 0));
    return matrix.compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(sx, sy, sz));
}

/** A flat-shaded matte material. */
export function matte(color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra });
}

/** A HUD sprite (one frame of a UI atlas) to draw on a sign: the same icons as the HUD's. */
export interface SignIcon { image: CanvasImageSource; x: number; y: number; w: number; h: number }

/** A camera-facing sign: words in the game's font on a rounded plate, a HUD icon left of them when given. */
export function signTexture(lines: { text: string; color?: string; size?: number }[], plate = '#1d2b45', icon?: SignIcon): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const g = canvas.getContext('2d')!;
    g.fillStyle = plate;
    g.globalAlpha = 0.88;
    g.beginPath();
    g.roundRect(8, 8, 496, 240, 60);
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 10;
    g.strokeStyle = '#ffffff';
    g.stroke();
    // (Laid out from the measured words: the icon, a gap, the words, all centred and shrunk to fit inside the plate.)
    const font = (size: number) => `${size}px CharacterWardrobe, system-ui, sans-serif`;
    const widest = Math.max(...lines.map(line => { g.font = font(line.size ?? 90); return g.measureText(line.text).width; }));
    const total = lines.reduce((sum, line) => sum + (line.size ?? 90), 0);
    const iconHeight = 170, boltWidth = icon ? iconHeight * icon.w / icon.h : 0, gap = icon ? 22 : 0;
    const fit = Math.min(1, 440 / (boltWidth + gap + widest), 210 / total);
    const blockWidth = (boltWidth + gap) * fit + widest * fit;
    const left = 256 - blockWidth / 2;
    const textX = left + (boltWidth + gap) * fit + widest * fit / 2;
    let y = 128 - total * fit / 2;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const line of lines) {
        const size = (line.size ?? 90) * fit;
        g.font = font(size);
        g.lineWidth = size / 6;
        g.strokeStyle = '#17120e';
        g.strokeText(line.text, textX, y + size / 2);
        g.fillStyle = line.color ?? '#ffffff';
        g.fillText(line.text, textX, y + size / 2);
        y += size;
    }
    if (icon) g.drawImage(icon.image, icon.x, icon.y, icon.w, icon.h, left, 128 - iconHeight * fit / 2, boltWidth * fit, iconHeight * fit);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export function makeSign(texture: THREE.Texture, width: number): THREE.Sprite {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
    sprite.scale.set(width, width / 2, 1);
    return sprite;
}

export interface BiomeStrip {
    biome: Biome;
    start: number;
    end: number;
    ground: THREE.Mesh;
    gate: THREE.Group;
    open: boolean;
    /** Egg Run: the solid box across the strip's start while it's locked (the game adds it to the physics). */
    block: { min: THREE.Vector3; max: THREE.Vector3 };
}

/** Launch: the pad, the lane behind a fence (only treats go there). Run: no pad, the lane open to walk, fenced along. */
export type WorldMode = 'launch' | 'run';

export class World {
    public readonly group = new THREE.Group();
    public readonly strips: BiomeStrip[] = [];
    /** Solid boxes keeping the player in the hub (added to the physics by the game; `ledge`: its top edges can be
     *  grabbed, the climb towers'). */
    public readonly walls: { min: THREE.Vector3; max: THREE.Vector3; ledge?: boolean }[] = [];
    /** Egg Run's lava pools (RUN.layout): stepping in sends the player back. */
    public readonly lava: { x0: number; x1: number; z0: number; z1: number }[] = [];
    /** Egg Run's shallow water (the wide biomes': RUN.layout water): walked through, slower. */
    public readonly water: { x0: number; x1: number; z0: number; z1: number }[] = [];
    /** The lane's half-width by distance down it: each biome's own (its plan's width) from its start; a lava gap, the
     *  biome before's. */
    private zones: { from: number; half: number }[] = [];
    /** Egg Run's lava strips between biomes (RUN.gap): jumped, not walked round (kept out of `obstacles`). */
    public readonly gaps: { x0: number; x1: number; z0: number; z1: number }[] = [];
    private readonly lavaMeshes: THREE.Mesh[] = [];
    private readonly penGroup = new THREE.Group();
    private penCount = '';
    private readonly marker: THREE.Mesh;
    /** The one treat on the stand's counter. */
    private readonly standTreat = new THREE.Group();
    private standTreatId = '';
    /** The guide's path: arrows on the grass from the player to where to go, drifting that way. */
    private readonly trail: THREE.InstancedMesh;
    private readonly trailOutline: THREE.InstancedMesh;
    private readonly trailFrom = new THREE.Vector3();
    private readonly trailTo = new THREE.Vector3();
    private trailOn = false;
    private time = 0;
    /** Egg Run's steps and climb towers (footprint, height): guardians and the made-up players keep off them. */
    public readonly steps: { x0: number; x1: number; z0: number; z1: number; h: number }[] = [];
    /** Egg Run's treadmill belt, and how fast it runs now (m/s; 0: still). */
    private belt?: THREE.Texture;
    private beltSpeed = 0;
    /** How high the treadmill's belt is (the runner stands on it). */
    public treadTop = 0;

    public constructor(biomes: readonly Biome[], private readonly nature: Map<string, NatureModel>,
        private readonly foods: Map<string, THREE.Object3D>, private readonly icon: (name: string) => SignIcon,
        public readonly mode: WorldMode = 'launch',
        /** Egg Run: each biome's climb tower and lava pools (RUN.layout; a preset with extraNests). */
        private readonly layout = false,
        /** Egg Run: this many rival pens (RIVALS; a preset with `rivals`). */
        private readonly rivals = 0) {
        this.group.name = 'World';
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(GROUND.half * 2, GROUND.half * 2, bendSegments(GROUND.half * 2), bendSegments(GROUND.half * 2)).rotateX(-Math.PI / 2), matte(GROUND.color));
        ground.receiveShadow = true;
        ground.position.y = -0.01;
        this.group.add(ground, this.penGroup);
        if (mode === 'launch') this.buildPad();
        this.buildLane(biomes);
        this.buildShop();
        this.buildTraining();
        this.buildBorder();
        this.buildBounds();
        this.buildPenWalls();
        for (let i = 0; i < rivals; i++) this.buildRivalPen(i);
        // (The wing stands' sign, over the back row.)
        const wingSign = makeSign(signTexture([{ text: 'WINGS', size: 100 }], '#7c3aed', this.icon('PictoIcon_Wing')), 3.4);
        const wingAt = rivals ? RIVALS.wings.sign : WINGS.sign;
        wingSign.position.set(wingAt.x, wingAt.y, wingAt.z);
        if (rivals) this.buildBoard();
        this.group.add(wingSign);
        // (The guide's marker: a bobbing arrow over where to go next.)
        const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4).rotateX(Math.PI), matte('#ffd23f', { emissive: '#6b4a00' }));
        arrow.visible = false;
        this.marker = arrow;
        this.group.add(arrow);
        const chevron = [new THREE.Vector2(-0.5, -0.2), new THREE.Vector2(0, 0.3), new THREE.Vector2(0.5, -0.2),
            new THREE.Vector2(0.5, -0.5), new THREE.Vector2(0, 0), new THREE.Vector2(-0.5, -0.5)];
        // (Flat on the grass, pointing +z before it's turned; a black outline under each, drawn first.)
        const flat = (points: THREE.Vector2[]) => new THREE.ShapeGeometry(new THREE.Shape(points)).rotateX(-Math.PI / 2).scale(0.9, 1, -0.9);
        const outline = flat(outlinePolygon(chevron, 0.1));
        outline.translate(0, -0.005, 0);
        const fill = flat(chevron);
        this.trail = new THREE.InstancedMesh(fill,
            new THREE.MeshBasicMaterial({ color: '#ffe066', depthWrite: false, side: THREE.DoubleSide }), TRAIL_MAX);
        this.trailOutline = new THREE.InstancedMesh(outline,
            new THREE.MeshBasicMaterial({ color: '#17120e', depthWrite: false, side: THREE.DoubleSide }), TRAIL_MAX);
        // (The fill shares the outline's matrices.)
        this.trail.instanceMatrix = this.trailOutline.instanceMatrix;
        for (const [mesh, order] of [[this.trailOutline, 1], [this.trail, 2]] as const) {
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.renderOrder = order;
            this.group.add(mesh);
        }
    }

    // ---- where things are ----

    public get padCentre(): THREE.Vector3 { return new THREE.Vector3(HUB.pad.x, 0, HUB.pad.z); }
    /** Where an egg with no pen free hatches (then goes to the bag): beside the pad, in the start view, not on the player. */
    public get bagSpot(): THREE.Vector3 { return new THREE.Vector3(HUB.pad.x - 2.6, 0, HUB.pad.z + 3); }
    /** Where to stand to shop: in front of the counter. */
    public get shopSpot(): THREE.Vector3 { return new THREE.Vector3(HUB.shop.x - HUB.shop.front, 0, HUB.shop.z); }
    public get trainingSpot(): THREE.Vector3 { return new THREE.Vector3(HUB.training.x, 0, HUB.training.z); }
    public onPad(p: THREE.Vector3): boolean { return Math.hypot(p.x - HUB.pad.x, p.z - HUB.pad.z) < HUB.pad.radius + 0.4; }
    /** In front of the counter (it faces the pad, -x). */
    public nearShop(p: THREE.Vector3): boolean { return Math.hypot(p.x - (HUB.shop.x - HUB.shop.front), p.z - HUB.shop.z) < HUB.shop.reach; }
    /** On Egg Run's treadmill (its belt, give or take). */
    public onTreadmill(p: THREE.Vector3): boolean {
        return Math.abs(p.x - HUB.training.x) < 0.75 && Math.abs(p.z - HUB.training.z) < 1.5;
    }
    /** The belt runs (m/s); 0 stops it. */
    public setBelt(speed: number): void { this.beltSpeed = speed; }
    public nearTraining(p: THREE.Vector3): boolean { return Math.hypot(p.x - HUB.training.x, p.z - HUB.training.z) < HUB.training.reach; }

    /**
     * Spot `index` in the big pen: where an animal arrives (its egg hops there) before it wanders off. Rows across the pen
     * from the gate side (+x) back, so the first animals are nearest the hub.
     */
    public penCentre(index: number): THREE.Vector3 {
        const { x, z, width, depth, spacing } = HUB.pens;
        const columns = Math.max(1, Math.floor(depth / spacing));
        const col = index % columns, row = Math.floor(index / columns);
        const across = (columns - 1) * spacing;
        return new THREE.Vector3(x + width / 2 - spacing / 2 - row * spacing, 0, z + across / 2 - col * spacing);
    }

    /** Inside the big pen (past its fence, `margin` m in). */
    public inPen(p: THREE.Vector3, margin = 0.3): boolean {
        const a = this.penArea(margin);
        return p.x > a.minX && p.x < a.maxX && p.z > a.minZ && p.z < a.maxZ;
    }
    /** The pen's middle (an egg carried in drops there to hatch). */
    public get penMiddle(): THREE.Vector3 { return new THREE.Vector3(HUB.pens.x, 0, HUB.pens.z); }
    /** Just inside the pen's gate (the guide's goal for an egg carried home). */
    public get penGate(): THREE.Vector3 { return new THREE.Vector3(HUB.pens.x + HUB.pens.width / 2 - 1.5, 0, HUB.pens.z); }

    /** The pen's fence is solid (knee high: the way in is the gate, facing the hub). */
    private buildPenWalls(): void { this.penWalls(HUB.pens.x, HUB.pens.z, 1); }

    /** A pen's solid fence (the player's and the rivals', all alike): knee high, the gate's gap on its `side` (+x or -x). */
    private penWalls(x: number, z: number, side: 1 | -1): void {
        const { width, depth, gate } = HUB.pens;
        const x0 = x - width / 2, x1 = x + width / 2, z0 = z - depth / 2, z1 = z + depth / 2, t = 0.15, h = 0.8;
        const wall = (ax: number, az: number, bx: number, bz: number) =>
            this.walls.push({ min: new THREE.Vector3(ax, 0, az), max: new THREE.Vector3(bx, h, bz) });
        const gx = side > 0 ? x1 : x0, back = side > 0 ? x0 : x1;
        wall(x0 - t, z0 - t, x1 + t, z0 + t);
        wall(x0 - t, z1 - t, x1 + t, z1 + t);
        wall(back - t, z0, back + t, z1);
        wall(gx - t, z0, gx + t, z - gate / 2);
        wall(gx - t, z + gate / 2, gx + t, z1);
    }

    /**
     * A pen's look (the player's and the rivals', all alike): its floor, a fence all round with the gate open on `side`,
     * and a sign over the gate (`lines`, the paw icon).
     */
    private penLook(parent: THREE.Group, x: number, z: number, side: 1 | -1, lines: { text: string; color?: string; size?: number }[]): THREE.Sprite {
        const { width, depth, gate } = HUB.pens;
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth, bendSegments(width), bendSegments(depth)).rotateX(-Math.PI / 2), matte('#a8d97a'));
        floor.position.set(x, 0.01, z);
        floor.receiveShadow = true;
        parent.add(floor);
        const scatter = new Scatter();
        const x0 = x - width / 2, x1 = x + width / 2, z0 = z - depth / 2, z1 = z + depth / 2;
        fenceSide(scatter, x0, z0, x1, z0, 0);
        fenceSide(scatter, x0, z1, x1, z1, 0);
        fenceSide(scatter, x0, z0, x0, z1, side < 0 ? gate : 0);
        fenceSide(scatter, x1, z0, x1, z1, side > 0 ? gate : 0);
        scatter.build(parent);
        const sign = makeSign(signTexture(lines, '#1d2b45', this.icon('PictoIcon_Paw')), 2.4);
        sign.position.set((side > 0 ? x1 : x0) + side * 0.3, 2.2, z);
        parent.add(sign);
        return sign;
    }

    /** The sign lines of a pen with an owner (rivals mode): the name over the count. */
    private static ownedLines(owner: string, count: string): { text: string; color?: string; size?: number }[] {
        return [{ text: owner, size: owner.length > 9 ? 52 : 64 }, { text: count, color: '#ffd23f', size: 96 }];
    }

    // ---- the giant scoreboard (RIVALS.board) ----

    private board?: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture; key: string };

    /** At the back of the aisle, facing the lane (seen coming home): a big screen on two posts, framed. */
    private buildBoard(): void {
        const { x, z, width, height, bottom } = RIVALS.board;
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = Math.round(1024 * height / width);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height, bendSegments(width), bendSegments(height)),
            new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
        screen.position.set(x, bottom + height / 2, z);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.8, height + 0.8, 0.5, bendSegments(width), bendSegments(height)), matte('#1d2b45'));
        frame.position.set(x, bottom + height / 2, z - 0.3);
        frame.castShadow = true;
        const post = new THREE.BoxGeometry(0.7, bottom + height / 2, 0.7);
        const posts = [-1, 1].map(side => {
            const mesh = new THREE.Mesh(post, matte('#3b4a66'));
            mesh.position.set(x + side * width * 0.35, (bottom + height / 2) / 2, z - 0.6);
            mesh.castShadow = true;
            return mesh;
        });
        this.group.add(frame, screen, ...posts);
        this.walls.push({ min: new THREE.Vector3(x - width / 2 - 0.4, 0, z - 1), max: new THREE.Vector3(x + width / 2 + 0.4, 4, z + 0.1) });
        this.board = { canvas, texture, key: '' };
        this.setBoard([]);
    }

    /** The giant scoreboard's rows: everyone by speed (the HUD's TOP SPEED, big), the player's row green. */
    public setBoard(rows: readonly { name: string; power: number; you: boolean; aura?: string }[]): void {
        const board = this.board;
        if (!board) return;
        const key = rows.map(r => `${r.name}|${r.power}|${r.aura ?? ''}`).join(',');
        if (key === board.key) return;
        board.key = key;
        const { canvas } = board;
        const g = canvas.getContext('2d')!;
        const W = canvas.width, H = canvas.height;
        const sky = g.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#24306b');
        sky.addColorStop(1, '#141a3d');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);
        const font = (size: number) => `${size}px CharacterWardrobe, system-ui, sans-serif`;
        const words = (text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') => {
            g.font = font(size);
            g.textAlign = align;
            g.textBaseline = 'middle';
            g.lineWidth = size / 5;
            g.strokeStyle = '#0d0a08';
            g.lineJoin = 'round';
            g.strokeText(text, x, y);
            g.fillStyle = color;
            g.fillText(text, x, y);
        };
        const icon = this.icon('ItemIcon_Energy_Blue');
        const iconH = 96;
        g.drawImage(icon.image, icon.x, icon.y, icon.w, icon.h, W / 2 - 250, 24, iconH * icon.w / icon.h, iconH);
        words('TOP SPEED', W / 2 + 40, 72, 92, '#ffd23f', 'center');
        const top = 150, rowH = Math.min(100, (H - top - 20) / Math.max(5, rows.length));
        rows.slice(0, 6).forEach((row, i) => {
            const y = top + i * rowH + rowH / 2;
            g.globalAlpha = row.you ? 0.95 : 0.35;
            g.fillStyle = row.you ? '#3fa34d' : '#000000';
            g.beginPath();
            g.roundRect(30, y - rowH / 2 + 6, W - 60, rowH - 12, 24);
            g.fill();
            g.globalAlpha = 1;
            if (row.aura) {
                g.fillStyle = row.aura;
                g.beginPath();
                g.arc(78, y, 22, 0, Math.PI * 2);
                g.fill();
            }
            const medal = ['#ffd23f', '#d6dde8', '#e08a4a'][i] ?? '#ffffff';
            words(`${i + 1}`, 150, y, 64, medal, 'center');
            words(row.name, 210, y, row.name.length > 12 ? 50 : 60, '#ffffff');
            words(formatSpeed(row.power), W - 60, y, 64, '#7fd3ff', 'right');
        });
        board.texture.needsUpdate = true;
    }

    // ---- the rivals' pens (RIVALS) ----

    /** Rival pen `index`: its middle, the gate's spot outside (in the aisle) and just inside, and its floor (`margin` m in). */
    public rivalPen(index: number, margin = 0.8) {
        const [x, z, side] = RIVALS.pens[index];
        const { width, depth } = HUB.pens;
        const gx = x + side * width / 2;
        return {
            middle: new THREE.Vector3(x, 0, z),
            outside: new THREE.Vector3(gx + side * 1.6, 0, z),
            inside: new THREE.Vector3(gx - side * 1.2, 0, z),
            area: { minX: x - width / 2 + margin, maxX: x + width / 2 - margin, minZ: z - depth / 2 + margin, maxZ: z + depth / 2 - margin },
        };
    }

    private readonly rivalPens: { group: THREE.Group; sign?: THREE.Sprite; key: string }[] = [];

    /** Rival pen `index`, as the player's: floor, fence, the gate facing the aisle; its sign once it has an owner. */
    private buildRivalPen(index: number): void {
        const [x, z, side] = RIVALS.pens[index];
        const group = new THREE.Group();
        this.group.add(group);
        this.penLook(group, x, z, side, [{ text: '...', size: 90 }]).name = 'sign';
        this.penWalls(x, z, side);
        this.rivalPens[index] = { group, sign: group.getObjectByName('sign') as THREE.Sprite, key: '' };
    }

    /** Rival pen `index`'s sign: its owner's name over how many animals they have (as the player's pen's sign). */
    public nameRivalPen(index: number, name: string, count: number): void {
        const pen = this.rivalPens[index];
        const key = `${name}|${count}`;
        if (!pen?.sign || pen.key === key) return;
        pen.key = key;
        const material = pen.sign.material;
        material.map?.dispose();
        material.map = signTexture(World.ownedLines(name, String(count)), '#1d2b45', this.icon('PictoIcon_Paw'));
        material.needsUpdate = true;
    }

    /** The big pen's floor (the animals wander anywhere in it, `margin` m in from the fence). */
    public penArea(margin = 0.8): { minX: number; maxX: number; minZ: number; maxZ: number } {
        const { x, z, width, depth } = HUB.pens;
        return { minX: x - width / 2 + margin, maxX: x + width / 2 - margin, minZ: z - depth / 2 + margin, maxZ: z + depth / 2 - margin };
    }

    /** The strip at this distance down the lane (or the last one). */
    public stripAt(z: number): BiomeStrip {
        // (In a lava gap between two: the next one.)
        return this.strips.find(s => z >= s.start && z < s.end)
            ?? (z >= this.strips[0].start ? this.strips.find(s => z < s.end) : undefined) ?? this.strips[this.strips.length - 1];
    }

    /** The guide's arrow over a spot (undefined: hidden). */
    public pointAt(spot: THREE.Vector3 | undefined): void {
        this.marker.visible = !!spot;
        if (spot) this.marker.position.set(spot.x, 2.6, spot.z);
    }

    // ---- state shown ----

    /** Opens (colours) the biomes now open, greys the rest behind their gates. */
    public setOpen(open: readonly string[]): void {
        for (const strip of this.strips) {
            const isOpen = open.includes(strip.biome.id);
            if (isOpen === strip.open) continue;
            strip.open = isOpen;
            const material = strip.ground.material as THREE.MeshStandardMaterial;
            material.color.set(strip.biome.color);
            if (!isOpen) material.color.lerp(new THREE.Color('#8b8f96'), 0.55);
            strip.gate.visible = !isOpen;
        }
    }

    /**
     * The one big pen: its floor, a fence all round with a gate gap facing the hub, and a sign over the gate with how many
     * spots it has (`owned` of `max`; more in the shop). `_nextCost`: kept for callers, the shop shows it.
     */
    /** The player's pen and its sign: the animals in it out of the room there is (bought in the shop). */
    public setPens(animals: number, room: number): void {
        const key = `${animals}/${room}`;
        if (key === this.penCount) return;
        this.penCount = key;
        this.penGroup.children.slice().forEach(child => { this.penGroup.remove(child); disposeTree(child); });
        // (With rivals, every pen's sign has its owner's name: this one is the player's.)
        const count = key;
        this.penLook(this.penGroup, HUB.pens.x, HUB.pens.z, 1, this.rivals ? World.ownedLines('YOU', count) : [{ text: count, color: '#ffd23f', size: 100 }]);
    }

    /** The guide's path on the grass, from the player to a spot (undefined: none). */
    public guidePath(from: THREE.Vector3, to: THREE.Vector3 | undefined): void {
        this.trailOn = !!to;
        if (!to) { this.trail.count = this.trailOutline.count = 0; return; }
        this.trailFrom.set(from.x, 0, from.z);
        // (Round a lava pool, the steps or a climb tower in the way: towards the corner to go by first.)
        const by = detour(from, to, this.obstacles, 0.8);
        this.trailTo.set(by?.x ?? to.x, 0, by?.z ?? to.z);
    }

    /** What to go round on the ground (Egg Run): the lava pools, the steps and climb towers. */
    public get obstacles(): Rect[] { return [...this.lava, ...this.steps]; }

    private readonly trailMatrix = new THREE.Matrix4();
    private readonly trailQuaternion = new THREE.Quaternion();
    private readonly trailPoint = new THREE.Vector3();
    private readonly trailScale = new THREE.Vector3();
    private updateTrail(): void {
        if (!this.trailOn) return;
        const length = this.trailFrom.distanceTo(this.trailTo);
        const start = 1.3, end = length - 1.2;
        if (end <= start) { this.trail.count = this.trailOutline.count = 0; return; }
        const yaw = Math.atan2(this.trailTo.x - this.trailFrom.x, this.trailTo.z - this.trailFrom.z);
        this.trailQuaternion.setFromAxisAngle(UP, yaw);
        const shift = (this.time * 1.6) % TRAIL_GAP;
        let count = 0;
        for (let d = start + shift; d < end && count < TRAIL_MAX; d += TRAIL_GAP) {
            // (Grows in at the player's end, fades out at the goal's.)
            const size = Math.min(1, (d - start) / 0.8, (end - d) / 0.8);
            this.trailPoint.lerpVectors(this.trailFrom, this.trailTo, d / length).setY(0.05);
            this.trailScale.setScalar(Math.max(0.05, size));
            this.trailMatrix.compose(this.trailPoint, this.trailQuaternion, this.trailScale);
            this.trailOutline.setMatrixAt(count++, this.trailMatrix);
        }
        this.trail.count = this.trailOutline.count = count;
        this.trailOutline.instanceMatrix.needsUpdate = true;
    }

    /** The treat on the counter: the next one to buy, or the last when all are bought. */
    public setStandTreat(gearTier: number): void {
        if (this.mode === 'run') return;
        const treat = TREATS[Math.min(gearTier, TREATS.length - 1)];
        if (treat.id === this.standTreatId) return;
        this.standTreatId = treat.id;
        for (const child of [...this.standTreat.children]) { this.standTreat.remove(child); }
        const item = foodMesh(this.foods, treat.id, 0.7);
        item.traverse(o => { o.castShadow = true; });
        this.standTreat.add(item);
    }

    public update(delta: number): void {
        this.time += delta;
        this.standTreat.rotation.y += delta * 0.8;
        this.standTreat.position.y = 1.5 + Math.sin(this.time * 2) * 0.06;
        this.updateTrail();
        // (The belt's stripes run back under the runner: its texture repeats 7 times over 2.7 m.)
        if (this.belt) this.belt.offset.y = (this.belt.offset.y - delta * this.beltSpeed * 7 / 2.7) % 1;
        if (this.marker.visible) {
            this.marker.position.y = 2.6 + Math.sin(this.time * 4) * 0.25;
            this.marker.rotation.y += delta * 2;
        }
    }

    // ---- building ----

    private buildPad(): void {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(HUB.pad.radius, HUB.pad.radius + 0.15, 0.16, 32), matte('#f3d36b'));
        pad.position.set(HUB.pad.x, 0.06, HUB.pad.z);
        pad.receiveShadow = true;
        const ring = new THREE.Mesh(new THREE.RingGeometry(HUB.pad.radius - 0.35, HUB.pad.radius - 0.15, 40).rotateX(-Math.PI / 2), matte('#ffffff'));
        ring.position.set(HUB.pad.x, 0.15, HUB.pad.z);
        // (Chevrons on the pad pointing down the lane.)
        const chevron = new THREE.Shape([new THREE.Vector2(-0.6, 0), new THREE.Vector2(0, 0.6), new THREE.Vector2(0.6, 0),
            new THREE.Vector2(0.6, -0.25), new THREE.Vector2(0, 0.35), new THREE.Vector2(-0.6, -0.25)]);
        const arrows = new THREE.Mesh(new THREE.ShapeGeometry(chevron).rotateX(-Math.PI / 2).rotateY(Math.PI), matte('#e58a2e'));
        arrows.position.set(HUB.pad.x, 0.16, HUB.pad.z + 0.3);
        this.group.add(pad, ring, arrows);
    }

    private buildLane(biomes: readonly Biome[]): void {
        const spans = this.spans(biomes);
        this.zones = spans.map((span, i) => ({ from: i ? span.start : -Infinity, half: (this.mode === 'run' ? planFor(span.id).width : this.lane.width) / 2 }));
        const scatter = new Scatter();
        const rnd = random(7);
        biomes.forEach((biome, i) => {
            const { start: z0, length } = spans[i], z1 = z0 + length;
            const width = this.halfAt(z0 + 0.1) * 2;
            const apron = this.mode === 'run' ? 90 : 40;
            const ground = new THREE.Mesh(new THREE.PlaneGeometry(width + apron, length, bendSegments(width + apron), bendSegments(length)).rotateX(-Math.PI / 2), matte(biome.color));
            ground.position.set(0, 0, (z0 + z1) / 2);
            ground.receiveShadow = true;
            this.group.add(ground);
            // (Distance stripes across the lane at each biome's start.)
            const stripe = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.35, bendSegments(width)).rotateX(-Math.PI / 2), matte('#ffffff', { transparent: true, opacity: 0.7 }));
            stripe.position.set(0, 0.02, z0 + 0.2);
            this.group.add(stripe);
            const gate = new THREE.Group();
            // (Egg Run: at the near edge of the lava gap before the biome, so a locked one stops you before the lava.)
            const gateZ = this.mode === 'run' && i > 0 ? z0 - RUN.gap.depth : z0;
            // (Across the lane where the gate stands: in a lava gap, the biome before's width.)
            const gateWidth = this.halfAt(gateZ - 0.1) * 2;
            const glass = new THREE.Mesh(new THREE.PlaneGeometry(gateWidth + 6, 4, bendSegments(gateWidth + 6)), new THREE.MeshBasicMaterial({
                color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide,
            }));
            glass.position.set(0, 2, gateZ);
            const sign = makeSign(signTexture([{ text: biome.name.toUpperCase(), size: 66 }, { text: `${biome.power}`, color: '#ffd23f', size: 100 }], '#1d2b45', this.icon('ItemIcon_Energy_Blue')), 6);
            sign.position.set(0, 4.6, gateZ);
            gate.add(glass, sign);
            gate.visible = false;
            this.group.add(gate);
            if (i > 0) {
                const name = makeSign(signTexture([{ text: biome.name.toUpperCase(), size: 80 }]), 4);
                // (Egg Run: over the lane, the ravine's walls are where a sign beside it would stand.)
                if (this.mode === 'run') name.position.set(0, 6.4, z0 + 0.2);
                else name.position.set(-width / 2 - 2.5, 2.4, z0 + 1);
                this.group.add(name);
                if (this.mode === 'run') this.buildGap(z0);
            }
            const block = { min: new THREE.Vector3(-gateWidth / 2, 0, gateZ - 0.3), max: new THREE.Vector3(gateWidth / 2, 4, gateZ + 0.3) };
            this.strips.push({ biome, start: z0, end: z1, ground, gate, open: true, block });
            this.dress(scatter, biome.id, z0, z1, rnd, width);
        });
        if (this.mode === 'run') {
            // (Egg Run: a fence down both sides of the lane, and its end, solid behind.)
            if (this.layout) this.buildLayout(biomes, scatter);
            const last = spans[spans.length - 1], end = last.start + last.length, front = HUB.bounds.front;
            // (A ravine, not a fence: terraced earth walls both sides and a cliff across the end (buildRavine).)
            this.buildRavine(scatter, biomes, end);
            // (Solid both sides, each biome's width (from its start), and across the end: taller than the most wings can
            // jump, so no one walks out over the terraces.)
            const tall = 16;
            this.zones.forEach((zone, k) => {
                const z0 = k ? zone.from : front, z1 = k < this.zones.length - 1 ? this.zones[k + 1].from : end + 3, x = zone.half;
                this.walls.push({ min: new THREE.Vector3(-x - 3, 0, z0), max: new THREE.Vector3(-x, tall, z1) });
                this.walls.push({ min: new THREE.Vector3(x, 0, z0), max: new THREE.Vector3(x + 3, tall, z1) });
            });
            const endHalf = this.halfAt(end - 0.1);
            this.walls.push({ min: new THREE.Vector3(-endHalf - 3, 0, end), max: new THREE.Vector3(endHalf + 3, 40, end + 3) });
            // (Each biome's steps up to its top nest: stone with a grass top, solid.)
            biomes.forEach((biome, i) => {
                const plan = planFor(biome.id), top = plan.nests.find(n => n.raised)!;
                const zc = spans[i].start + top.share * spans[i].length, half = RUN.stepDepth / 2;
                const stone = matte('#9aa3ad'), turf = matte(biome.color);
                for (const [x0, x1, h] of stepsFor(plan.side, plan.stepsShift)) {
                    const block = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h - 0.12, RUN.stepDepth), stone);
                    block.position.set((x0 + x1) / 2, (h - 0.12) / 2, zc);
                    const grass = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 + 0.06, 0.12, RUN.stepDepth + 0.06), turf);
                    grass.position.set((x0 + x1) / 2, h - 0.06, zc);
                    for (const mesh of [block, grass]) { mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); }
                    this.walls.push({ min: new THREE.Vector3(x0, 0, zc - half), max: new THREE.Vector3(x1, h, zc + half) });
                    this.steps.push({ x0, x1, z0: zc - half, z1: zc + half, h });
                }
            });
        }
        scatter.build(this.group);
    }

    /**
     * Egg Run's layout (RUN.layout), each biome's: its stone blocks (the jump course, the tower and its hop block: solid,
     * their edges grabbable, a grass top) and its lava pools (the lava game's lava, bent with the world, a stone rim).
     */
    private buildLayout(biomes: readonly Biome[], scatter: Scatter): void {
        const spans = this.spans(biomes);
        biomes.forEach((biome, i) => {
            const spec = RUN.layout[biome.id];
            if (!spec) return;
            const { start: z0, length } = spans[i];
            for (const t of spec.blocks) {
                const tz = z0 + t.share * length;
                // (The wide biomes' ridges and islands: the biome's earth, its grass on top; spires: its own rock.)
                const earth = RAVINE.earth[biome.id] ?? RAVINE.earth.meadow, rock = SPIRE_TONES[biome.id] ?? stoneTones;
                const block = t.kind === 'ridge' ? stoneBlock(t.w, t.h, t.d, earth.grass, earth.layers)
                    : t.kind === 'island' ? stoneBlock(t.w, t.h, t.d, ISLAND.top, [ISLAND.sand])
                    : t.kind === 'spire' ? stoneBlock(t.w, t.h, t.d, earth.grass, rock)
                    : stoneBlock(t.w, t.h, t.d, biome.color);
                block.position.set(t.x, 0, tz);
                this.group.add(block);
                const x0 = t.x - t.w / 2, x1 = t.x + t.w / 2, tz0 = tz - t.d / 2, tz1 = tz + t.d / 2;
                this.walls.push({ min: new THREE.Vector3(x0, 0, tz0), max: new THREE.Vector3(x1, t.h, tz1), ledge: true });
                this.steps.push({ x0, x1, z0: tz0, z1: tz1, h: t.h });
            }
            const stone = matte('#6f6a66');
            for (const pool of spec.lava) {
                const cz = z0 + pool.share * length;
                const px0 = pool.x - pool.w / 2, px1 = pool.x + pool.w / 2, pz0 = cz - pool.d / 2, pz1 = cz + pool.d / 2;
                const lava = createLava(pool.w, pool.d, pool.x, cz, (x, z) => Math.max(0, Math.min(x - px0, px1 - x, z - pz0, pz1 - z)));
                bendLava(lava, pool.w, pool.d);
                lava.position.y = 0.03;
                lava.name = 'LavaPool';
                this.group.add(lava);
                this.lavaMeshes.push(lava);
                this.lava.push({ x0: px0, x1: px1, z0: pz0, z1: pz1 });
                // (The rim: four low stones round it, to step over.)
                const rim = 0.25;
                for (const [w, d, x, z] of [[pool.w + rim * 2, rim, pool.x, pz0 - rim / 2], [pool.w + rim * 2, rim, pool.x, pz1 + rim / 2],
                    [rim, pool.d, px0 - rim / 2, cz], [rim, pool.d, px1 + rim / 2, cz]]) {
                    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, d), stone);
                    edge.position.set(x, 0.07, z);
                    edge.receiveShadow = true;
                    this.group.add(edge);
                }
            }
            // (Shallow water: the lava's surface in blues (waterLook), no rim: the sand runs into it.)
            for (const pool of spec.water) {
                const cz = z0 + pool.share * length;
                const px0 = pool.x - pool.w / 2, px1 = pool.x + pool.w / 2, pz0 = cz - pool.d / 2, pz1 = cz + pool.d / 2;
                // (The islands and blocks standing in it: foam at their feet, as the lava's glow at the blocks'.)
                const inside = spec.blocks.filter(b => Math.abs(b.x - pool.x) < (b.w + pool.w) / 2 && Math.abs(z0 + b.share * length - cz) < (b.d + pool.d) / 2)
                    .map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: z0 + b.share * length - b.d / 2, z1: z0 + b.share * length + b.d / 2 }));
                const water = createLava(pool.w, pool.d, pool.x, cz, (x, z) => Math.max(0, Math.min(x - px0, px1 - x, z - pz0, pz1 - z,
                    ...inside.map(b => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1))))));
                bendLava(water, pool.w, pool.d);
                waterLook(water);
                water.position.y = 0.04;
                water.name = 'WaterPool';
                this.group.add(water);
                this.lavaMeshes.push(water);
                this.water.push({ x0: px0, x1: px1, z0: pz0, z1: pz1 });
            }
            // (Trees and boulders in the lane: solid round their trunk or body, gone round.)
            const look = LANE_PROPS[biome.id] ?? LANE_PROPS.lagoon;
            const rnd = random(31 + i);
            for (const prop of spec.props) {
                const x = prop.x, z = z0 + prop.share * length;
                const tall = prop.kind === 'tree' ? look.treeHeight[0] + rnd() * (look.treeHeight[1] - look.treeHeight[0]) : prop.size;
                const names = prop.kind === 'tree' ? look.trees : look.rocks;
                const top = this.topAt(x, z);
                scatter.model(this.nature.get(names[Math.floor(rnd() * names.length)]), x, z, tall, rnd() * Math.PI * 2, 1, top);
                const r = prop.kind === 'tree' ? 0.45 : prop.size * 0.42, h = prop.kind === 'tree' ? 3.5 : prop.size * 0.8;
                this.walls.push({ min: new THREE.Vector3(x - r, top, z - r), max: new THREE.Vector3(x + r, top + h, z + r) });
                if (!top) this.steps.push({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, h });
            }
        });
    }

    /** The lane's half-width at this distance down it (each biome's own; a lava gap, the biome before's). */
    public halfAt(z: number): number {
        let half = this.zones[0]?.half ?? this.lane.width / 2;
        for (const zone of this.zones) if (z >= zone.from) half = zone.half;
        return half;
    }

    /** In shallow water (on the ground). */
    public inWater(p: THREE.Vector3): boolean {
        if (p.y > 0.35) return false;
        return this.water.some(w => p.x > w.x0 && p.x < w.x1 && p.z > w.z0 && p.z < w.z1) && this.topAt(p.x, p.z) === 0;
    }

    /** Where each biome starts down the lane and how long it is: Egg Run's each its own (BIOME_PLANS), Launch's all alike. */
    private spans(biomes: readonly Biome[]): { id: string; start: number; length: number }[] {
        if (this.mode === 'run') return laneSpans(biomes.map(b => b.id));
        const { start, length } = this.lane;
        return biomes.map((b, i) => ({ id: b.id, start: start + i * length, length }));
    }

    /** The lane's size: Egg Run's own (RUN.lane, wide open), Launch's (HUB.lane). */
    public get lane(): { start: number; length: number; width: number } { return this.mode === 'run' ? RUN.lane : HUB.lane; }

    /** In a lava pool or a gap's lava (on the ground, `margin` m in from its rim). */
    public inLava(p: THREE.Vector3, margin = 0.15): boolean {
        if (p.y > 0.35) return false;
        return [...this.lava, ...this.gaps].some(l => p.x > l.x0 + margin && p.x < l.x1 - margin && p.z > l.z0 + margin && p.z < l.z1 - margin);
    }

    /** The gap before the biome starting at `z0` (RUN.gap): lava across the lane, a stone bridge along the right wall, stone edges. */
    private buildGap(z0: number): void {
        // (Across the biome before's width: the narrower, so its bridge meets that biome's wall.)
        const width = this.halfAt(z0 - 0.1) * 2;
        const { depth, bridge } = RUN.gap;
        const x0 = -width / 2, x1 = width / 2 - bridge, gz0 = z0 - depth, gz1 = z0;
        const w = x1 - x0, cx = (x0 + x1) / 2, cz = (gz0 + gz1) / 2;
        const lava = createLava(w, depth, cx, cz, (x, z) => Math.max(0, Math.min(x - x0 + 2, x1 - x, z - gz0, gz1 - z)));
        bendLava(lava, w, depth);
        lava.position.y = 0.03;
        lava.name = 'LavaGap';
        this.group.add(lava);
        this.lavaMeshes.push(lava);
        this.gaps.push({ x0, x1, z0: gz0, z1: gz1 });
        const stone = matte('#6f6a66');
        const rim = 0.25;
        // (Its two long edges and the bridge side: low stones, as a pool's rim; the bridge: a stone slab, walkable.)
        for (const [bw, bh, bd, x, z] of [[w, 0.14, rim, cx, gz0 - rim / 2], [w, 0.14, rim, cx, gz1 + rim / 2], [rim, 0.14, depth, x1 + rim / 2, cz],
            [bridge - rim, 0.08, depth + rim * 2, x1 + rim + (bridge - rim) / 2, cz]]) {
            const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd, bendSegments(bw)), bw === bridge - rim ? matte('#9aa3ad') : stone);
            box.position.set(x, bh / 2, z);
            box.receiveShadow = true;
            this.group.add(box);
        }
    }

    /** The top of the tower or steps under (x, z), 0 on the ground. */
    public topAt(x: number, z: number): number {
        let top = 0;
        for (const b of this.steps) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) top = Math.max(top, b.h);
        return top;
    }

    /**
     * Egg Run's ravine: both sides of the lane (and across its far end) rise in three terraces of the biome's earth, a
     * grass top on each, every RAVINE.segment m a little higher or lower (uneven). Solid behind (the lane's walls); the
     * side scenery stands on the terraces (ravineTop).
     */
    private buildRavine(scatter: Scatter, biomes: readonly Biome[], end: number): void {
        const front = HUB.bounds.front, unit = new THREE.BoxGeometry(1, 1, 1);
        const materials = new Map<string, THREE.Material>();
        const mat = (color: string) => { let m = materials.get(color); if (!m) materials.set(color, m = matte(color)); return m; };
        const box = (color: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
            scatter.add(`ravine${color}`, unit, mat(color), place((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0));
        const spans = this.spans(biomes);
        const earth = (z: number) => RAVINE.earth[(spans.find(sp => z < sp.start + sp.length) ?? spans[spans.length - 1])?.id] ?? RAVINE.earth.meadow;
        const deep = RAVINE.reach;
        // (Where the lane widens (a wide biome's start), a segment is cut in two: each piece its own width.)
        const cuts = this.zones.slice(1).map(zone => zone.from);
        for (let seg = 0, z = front; z < end; seg++, z += RAVINE.segment) {
            // (Each box only its own strip: overlapping boxes share faces that flicker (z-fighting).)
            const zEnd = Math.min(end, z + RAVINE.segment);
            const pieces = [z, ...cuts.filter(c => c > z && c < zEnd), zEnd];
            for (let p = 0; p < pieces.length - 1; p++) {
                const za = pieces[p], zb = pieces[p + 1], half = this.halfAt((za + zb) / 2);
                const look = earth(pieces.length > 2 ? (za + zb) / 2 : z + RAVINE.segment / 2);
                for (const side of [-1, 1]) {
                    const heights = ravineHeights(seg, side);
                    heights.forEach((h, k) => {
                        const inner = half + k * RAVINE.step, outer = k < heights.length - 1 ? inner + RAVINE.step : half + deep;
                        const [x0, x1] = side < 0 ? [-outer, -inner] : [inner, outer];
                        box(look.layers[k % look.layers.length], x0, x1, 0, h - RAVINE.grass, za, zb);
                        box(look.grass, x0, x1, h - RAVINE.grass, h, za, zb);
                    });
                }
            }
        }
        // (Across the far end: a cliff, the lane's end. The wide biomes' (phase4): tall, in tiers (END_CLIFF), so the lane
        // is plainly closed; the volcano's has the volcano itself behind it. The first three's: as the sides.)
        const look = earth(end - 1), lastId = spans[spans.length - 1]?.id ?? '', x = this.halfAt(end - 0.1) + deep;
        const across = planFor(lastId).width > RUN.lane.width ? END_CLIFF.heights.map((h, k) => h + ravineHeights(999, k)[0] * 0.4) : ravineHeights(999, 1);
        const step = planFor(lastId).width > RUN.lane.width ? END_CLIFF.step : RAVINE.step;
        // (In pieces a few metres across: the world's bend moves only a box's corners, so one box the cliff's whole width
        // would sag in the middle, under what stands on it. Each piece a little higher or lower: rugged.)
        const wide = planFor(lastId).width > RUN.lane.width, piece = wide ? 4 : 2 * x;
        across.forEach((h, k) => {
            const z0 = end + k * step, z1 = k < across.length - 1 ? z0 + step : end + deep;
            const deepCut = wide && k === across.length - 1 ? 6 : z1 - z0;
            for (let za = z0; za < z1 - 0.01; za += deepCut) {
                const zb = Math.min(z1, za + deepCut);
                for (let xa = -x, p = 0; xa < x - 0.01; xa += piece, p++) {
                    const xb = Math.min(x, xa + piece), top = wide ? h + (ravineHeights(1000 + p, k)[0] - 2.9) * 0.6 : h;
                    box(look.layers[k % look.layers.length], xa, xb, 0, top - RAVINE.grass, za, zb);
                    box(look.grass, xa, xb, top - RAVINE.grass, top, za, zb);
                }
            }
        });
        if (wide) this.buildEnd(scatter, lastId, end, across, step);
    }

    /** On the end cliff's tiers: the biome's rocks and trees; behind it, mountains of its own rock (the volcano's with
     *  embers on its peaks). */
    private buildEnd(scatter: Scatter, biome: string, end: number, tiers: number[], step: number): void {
        const rnd = random(77), look = LANE_PROPS[biome] ?? LANE_PROPS.lagoon, half = this.halfAt(end - 0.1);
        tiers.forEach((h, k) => {
            for (let i = 0; i < 9; i++) {
                const x = (rnd() - 0.5) * (half * 2 + 10), z = end + k * step + 0.6 + rnd() * (step - 1.2);
                const tree = rnd() < 0.45, names = tree ? look.trees : look.rocks;
                scatter.model(this.nature.get(names[Math.floor(rnd() * names.length)]), x, z, tree ? look.treeHeight[1] : 1.5 + rnd() * 2, rnd() * 6, 1, h - 0.3);
            }
        });
        // (The mountains: the pack's own rocks, huge, overlapping, a peak in the middle and lower ones either side.)
        const top = tiers[tiers.length - 1] - 1, rock = () => this.nature.get(look.rocks[Math.floor(rnd() * look.rocks.length)]);
        for (const [x, z, height] of END_CLIFF.mountains) {
            scatter.model(rock(), x + (rnd() - 0.5) * 4, end + z, height * (0.9 + rnd() * 0.2), rnd() * 6, 1, top);
        }
        if (biome !== 'volcano') return;
        for (let i = 0; i < 14; i++) {
            const [x, z, height] = END_CLIFF.mountains[i % 3];
            scatter.model(this.nature.get(['Rock_Ember_1', 'Rock_Ember_2'][i % 2]), x + (rnd() - 0.5) * 10, end + z + (rnd() - 0.5) * 6,
                3 + rnd() * 3, rnd() * 6, 1, top + height * 0.72);
        }
    }

    /** How high the ground is at (x, z): a ravine terrace beside Egg Run's lane, else 0. */
    public ravineTop(x: number, z: number): number {
        if (this.mode !== 'run') return 0;
        const out = Math.abs(x) - this.halfAt(z), front = HUB.bounds.front;
        if (out < 0 || z < front) return 0;
        const k = Math.min(2, Math.floor(out / RAVINE.step));
        return ravineHeights(Math.floor((z - front) / RAVINE.segment), Math.sign(x))[k];
    }

    /** Scenery down both sides of a strip (and a little in it), by biome: library models, plus small flowers. */
    private dress(scatter: Scatter, biome: string, z0: number, z1: number, rnd: () => number, width: number): void {
        // (The wide biomes are longer: as much scenery a metre as the first three's.)
        const more = Math.max(1, (z1 - z0) / 50);
        const many = (n: number) => Math.round(n * more);
        // (Standing on the ground, or on a ravine terrace beside Egg Run's lane.)
        const put = (model: NatureModel | undefined, x: number, z: number, height: number, yaw = 0) => scatter.model(model, x, z, height, yaw, 1, this.ravineTop(x, z));
        const n = (name: string) => this.nature.get(name);
        const pick = (names: string[]) => n(names[Math.floor(rnd() * names.length)]);
        const side = (spread = 16) => (rnd() < 0.5 ? -1 : 1) * (width / 2 + 1 + rnd() * spread);
        const inLane = () => (rnd() - 0.5) * (width - 3);
        const z = () => z0 + 1 + rnd() * (z1 - z0 - 2);
        const yaw = () => rnd() * Math.PI * 2;
        const bushes = ['Bush_1_A', 'Bush_2_A', 'Bush_3_A', 'Bush_4_A'];
        const rocks = ['Rock_1_A', 'Rock_2_A', 'Rock_3_A'];
        const grass = ['Grass_1_A', 'Grass_2_A'];
        for (let i = 0; i < 40; i++) put(pick(grass), rnd() < 0.5 ? inLane() : side(), z(), 0.35 + rnd() * 0.3, yaw());
        if (biome === 'meadow') {
            for (let i = 0; i < 24; i++) put(pick(bushes), side(12), z(), 0.8 + rnd() * 0.8, yaw());
            for (let i = 0; i < 12; i++) put(pick(['Tree_1_A', 'Tree_1_B', 'Tree_4_A', 'Tree_4_B']), side(18) * 1.15, z(), 4 + rnd() * 2, yaw());
            for (let i = 0; i < 6; i++) put(pick(rocks), side(), z(), 0.5 + rnd() * 0.5, yaw());
            // (Smooth: round heads and stems, smooth-shaded, not faceted like the rest of the low-poly set.)
            const smooth = { flatShading: false, roughness: 0.75 };
            const stem = new THREE.CylinderGeometry(0.03, 0.03, 0.4, 10), flower = new THREE.SphereGeometry(0.14, 20, 14), leaf = matte('#5fae3e', smooth);
            const petals = ['#ff6f91', '#ffd23f', '#ffffff', '#b28dff'].map(c => matte(c, smooth));
            for (let i = 0; i < 70; i++) {
                const x = rnd() < 0.6 ? inLane() : side(), zz = z(), p = Math.floor(rnd() * petals.length);
                const y = this.ravineTop(x, zz);
                scatter.add('m-stem', stem, leaf, place(x, y + 0.2, zz, 1));
                scatter.add(`m-flower${p}`, flower, petals[p], place(x, y + 0.42, zz, 1));
            }
        } else if (biome === 'forest') {
            const trees = ['Tree_2_A', 'Tree_2_C', 'Tree_3_A', 'Tree_3_B', 'Tree_1_A', 'Tree_Bare_1_A'];
            for (let i = 0; i < 40; i++) {
                const x = i < 7 ? inLane() * 0.9 : side();
                // (In the lane: a clear middle; none at all in Egg Run, where the player runs through it.)
                if (i < 7 && (Math.abs(x) < 3 || this.mode === 'run')) continue;
                put(pick(trees), x, z(), 4.5 + rnd() * 2.5, yaw());
            }
            // (Egg Run: no rocks in the lane (they'd want colliders and block nests): all along the sides.)
            for (let i = 0; i < 20; i++) put(pick(rocks), rnd() < 0.5 && this.mode !== 'run' ? inLane() : side(), z(), 0.5 + rnd() * 0.9, yaw());
            for (let i = 0; i < 18; i++) put(pick(bushes), side(), z(), 0.9 + rnd() * 0.9, yaw());
            const shroom = new THREE.SphereGeometry(0.25, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), cap = matte('#e04b3f');
            for (let i = 0; i < 20; i++) scatter.add('f-shroom', shroom, cap, place(inLane(), 0.12, z(), 0.8 + rnd() * 0.8));
        } else if (biome === 'lagoon') {
            // (phase4's lagoon: palms, big leafy plants and bushes along the sides, mossy rocks; starfish on the sand.)
            for (let i = 0; i < many(18); i++) put(pick(['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4']), side(14), z(), 6 + rnd() * 3, yaw());
            for (let i = 0; i < many(20); i++) put(pick(['Plant_1', 'Plant_3', 'Plant_4']), side(), z(), 1 + rnd() * 0.9, yaw());
            for (let i = 0; i < many(14); i++) put(pick(bushes), side(), z(), 1.1 + rnd() * 1, yaw());
            for (let i = 0; i < many(8); i++) put(pick(['Rock_Moss_1', 'Rock_Moss_2']), side(), z(), 0.6 + rnd() * 0.8, yaw());
            const star = new THREE.ExtrudeGeometry(starShape(0.22, 0.09), { depth: 0.04, bevelEnabled: false }).rotateX(-Math.PI / 2);
            const stars = ['#ff8a5c', '#ff6fb1', '#ffb02e'].map(c => matte(c));
            for (let i = 0; i < many(30); i++) {
                const x = rnd() < 0.7 ? inLane() : side(), zz = z(), c = Math.floor(rnd() * stars.length);
                const size = 0.7 + rnd() * 0.6;
                scatter.add(`l-star${c}`, star, stars[c], place(x, this.ravineTop(x, zz) + 0.02, zz, size, size, size, yaw()));
            }
        } else if (biome === 'desert') {
            // (phase4: Quaternius' cacti and sandstone rocks, a few dead trees; nature-more.glb. In Egg Run's lane: the
            // plan's own (buildLayout), solid.)
            for (let i = 0; i < many(26); i++) put(pick(['Cactus_1', 'Cactus_2', 'Cactus_3', 'Cactus_5']), side(14), z(), 1.6 + rnd() * 1.8, yaw());
            for (let i = 0; i < many(12); i++) put(pick(['CactusFlowers_2', 'CactusFlowers_3']), rnd() < 0.4 && this.mode !== 'run' ? inLane() : side(), z(), 0.6 + rnd() * 0.4, yaw());
            for (let i = 0; i < many(16); i++) put(pick(['Rock_Sand_1', 'Rock_Sand_2', 'Rock_Sand_3']), side(), z(), 0.6 + rnd() * 1.2, yaw());
            for (let i = 0; i < many(5); i++) put(n('Dead_Tree_3'), side(16), z(), 3 + rnd() * 1.5, yaw());
        } else if (biome === 'glacier') {
            for (let i = 0; i < many(24); i++) put(pick(['PineTree_Snow_1', 'PineTree_Snow_2', 'PineTree_Snow_4']), side(16), z(), 5 + rnd() * 2.5, yaw());
            for (let i = 0; i < many(16); i++) put(pick(['Bush_Snow_1', 'Bush_Snow_2']), side(), z(), 0.8 + rnd() * 0.8, yaw());
            for (let i = 0; i < many(14); i++) put(pick(['Rock_Snow_1', 'Rock_Snow_2', 'Rock_Snow_3']), side(), z(), 0.6 + rnd() * 1, yaw());
            for (let i = 0; i < many(5); i++) put(pick(['TreeStump_Snow', 'WoodLog_Snow']), side(), z(), 0.5 + rnd() * 0.3, yaw());
            // (Little snowballs across the ground.)
            const ball = new THREE.SphereGeometry(0.18, 10, 8), snow = matte('#ffffff', { flatShading: false, roughness: 0.9 });
            for (let i = 0; i < many(40); i++) {
                const x = rnd() < 0.6 ? inLane() : side(), zz = z();
                scatter.add('g-snow', ball, snow, place(x, this.ravineTop(x, zz) + 0.08, zz, 0.6 + rnd() * 0.8));
            }
        } else if (biome === 'volcano') {
            for (let i = 0; i < many(14); i++) put(pick(['Burnt_Tree_1', 'Burnt_Tree_3']), side(16), z(), 3.5 + rnd() * 2, yaw());
            for (let i = 0; i < many(22); i++) put(pick(['Rock_Ash_4', 'Rock_Ash_5', 'Rock_Ash_6']), side(), z(), 0.8 + rnd() * 1.6, yaw());
            for (let i = 0; i < many(8); i++) put(pick(['Rock_Ember_1', 'Rock_Ember_2']), side(), z(), 0.5 + rnd() * 0.6, yaw());
            // (Glowing embers on the ground.)
            const ember = new THREE.SphereGeometry(0.12, 8, 6), glow = matte('#ff7a2e', { emissive: '#ff4a12' });
            for (let i = 0; i < many(40); i++) {
                const x = rnd() < 0.6 ? inLane() : side(), zz = z();
                scatter.add('v-ember', ember, glow, place(x, this.ravineTop(x, zz) + 0.05, zz, 0.6 + rnd() * 0.8));
            }
        } else {
            // (Quaternius' palms, big leafy plants, flowers, mossy rocks and logs; KayKit's bushes between them.)
            for (let i = 0; i < 16; i++) put(pick(['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4']), side(14), z(), 6 + rnd() * 3, yaw());
            // (Egg Run: the big plants and mossy rocks only along the sides: nothing to walk through in the lane.)
            for (let i = 0; i < 26; i++) put(pick(['Plant_1', 'Plant_3', 'Plant_4']), rnd() < 0.4 && this.mode !== 'run' ? inLane() : side(), z(), 1 + rnd() * 0.9, yaw());
            for (let i = 0; i < 18; i++) put(pick(bushes), side(), z(), 1.2 + rnd() * 1.1, yaw());
            for (let i = 0; i < 22; i++) put(pick(['Flowers', 'Plant_5']), inLane(), z(), 0.5 + rnd() * 0.4, yaw());
            for (let i = 0; i < 8; i++) put(pick(['Rock_Moss_1', 'Rock_Moss_2']), rnd() < 0.5 && this.mode !== 'run' ? inLane() : side(), z(), 0.6 + rnd() * 0.8, yaw());
            for (let i = 0; i < 5; i++) put(pick(['WoodLog_Moss', 'TreeStump_Moss']), side(), z(), 0.6 + rnd() * 0.3, yaw());
        }
    }

    private buildShop(): void {
        const { x, z } = HUB.shop;
        const stand = new THREE.Group();
        const counter = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 1.2), matte('#c98b4f'));
        counter.position.set(0, 0.5, 0);
        const roofA = matte('#ff6b6b'), roofB = matte('#ffffff');
        for (let i = 0; i < 6; i++) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 1.8), i % 2 ? roofB : roofA);
            stripe.position.set(-1.3 + i * 0.52, 2.5, -0.1);
            stripe.rotation.x = -0.25;
            stand.add(stripe);
        }
        for (const px of [-1.4, 1.4]) {
            const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), matte('#7a4f2c'));
            pole.position.set(px, 1.2, 0.5);
            stand.add(pole);
        }
        // (The counter shows one treat, the next to buy (setStandTreat), turning slowly.)
        this.standTreat.position.set(0, 1.5, 0.1);
        stand.add(this.standTreat);
        const sign = makeSign(signTexture([{ text: this.mode === 'run' ? 'SHOP' : 'TREATS', size: 100 }], '#c2410c'), 2.6);
        sign.position.set(0, 3.3, 0);
        stand.add(counter, sign);
        stand.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
        stand.position.set(x, 0, z);
        stand.rotation.y = -Math.PI / 2;
        this.group.add(stand);
        // (Solid: the counter and the poles under the awning (turned, it runs along z).)
        this.walls.push({ min: new THREE.Vector3(x - 0.75, 0, z - 1.6), max: new THREE.Vector3(x + 0.65, 2.4, z + 1.6) });
        // (Where to stand: a green circle on the grass in front of it, as these games mark a place to step into.)
        const { front, reach } = HUB.shop;
        const spot = new THREE.Group();
        const fill = new THREE.Mesh(new THREE.CircleGeometry(reach, 40).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: '#5dff7a', transparent: true, opacity: 0.22, depthWrite: false }));
        const edge = new THREE.Mesh(new THREE.RingGeometry(reach - 0.14, reach, 48).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: '#7dff8f', transparent: true, opacity: 0.85, depthWrite: false }));
        fill.position.y = 0.03;
        edge.position.y = 0.035;
        spot.add(fill, edge);
        spot.position.set(x - front, 0, z);
        this.shopRing = spot;
        this.group.add(spot);
    }

    private shopRing?: THREE.Group;
    private shopPulse = 0;
    /** The shop's circle: brighter and pulsing while the player stands in it. */
    public setShopRing(inside: boolean, delta: number): void {
        const ring = this.shopRing;
        if (!ring) return;
        this.shopPulse += delta;
        const s = inside ? 1.04 + Math.sin(this.shopPulse * 8) * 0.03 : 1 + Math.sin(this.shopPulse * 2.5) * 0.02;
        ring.scale.set(s, 1, s);
        ((ring.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = inside ? 0.4 : 0.22;
    }

    private buildTraining(): void {
        const { x, z } = HUB.training;
        if (this.mode === 'run') {
            const treadmill = treadmillMesh();
            this.belt = treadmill.belt;
            this.treadTop = treadmill.top;
            treadmill.group.position.set(x, 0, z);
            // (The speed stat's own icon, as on the HUD's pill; right above the treadmill, clear of its console.)
            const sign = makeSign(signTexture([{ text: 'RUN', size: 100 }], '#1d4ed8', this.icon('ItemIcon_Energy_Blue')), 2.2);
            sign.position.set(x, 3.6, z);
            this.group.add(treadmill.group, sign);
            return;
        }
        const gym = new THREE.Group();
        const metal = matte('#5b6b7f', { metalness: 0.4, roughness: 0.5 });
        for (const px of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), metal);
            post.position.set(px, 1.3, 0);
            gym.add(post);
        }
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8).rotateZ(Math.PI / 2), metal);
        bar.position.set(0, 2.55, 0);
        const mat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 2.2), matte('#3b82f6'));
        mat.position.set(0, 0.04, 0);
        const sign = makeSign(signTexture([{ text: 'TRAIN', size: 100 }], '#1d4ed8', this.icon('ItemIcon_Energy_Blue')), 2.6);
        sign.position.set(0, 3.5, 0);
        gym.add(bar, mat, sign);
        gym.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
        gym.position.set(x, 0, z);
        this.group.add(gym);
    }

    /**
     * The hub's edge: a mountain line of big library rocks behind the bushes on the left, right and back, a low wooden
     * fence across the front (the lane stays in view over it). Invisible boxes, taller than a jump, behind each.
     */
    /** Where the player can walk: the hub's bounds, bigger with rivals (their pens and the giant scoreboard). */
    public get bounds(): { left: number; right: number; back: number; front: number } { return this.rivals ? RIVALS.bounds : HUB.bounds; }

    private buildBounds(): void {
        const { left, right, back, front } = this.bounds;
        const scatter = new Scatter();
        const rnd = random(23);
        const rock = () => this.nature.get(['Rock_1_A', 'Rock_2_A', 'Rock_3_A'][Math.floor(rnd() * 3)]);
        const ridge = (x0: number, z0: number, x1: number, z1: number, out: THREE.Vector2) => {
            const length = Math.hypot(x1 - x0, z1 - z0), steps = Math.ceil(length / 2.6);
            for (let i = 0; i <= steps; i++) {
                const t = i / steps, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
                scatter.model(rock(), x + out.x * (1 + rnd()), z + out.y * (1 + rnd()), 3.5 + rnd() * 2.5, rnd() * 6, 0.8 + rnd() * 0.4);
                scatter.model(rock(), x + out.x * (4 + rnd() * 2), z + out.y * (4 + rnd() * 2), 6 + rnd() * 4, rnd() * 6, 0.9 + rnd() * 0.5);
            }
        };
        ridge(left, back, left, front + 2, new THREE.Vector2(-1, 0));
        ridge(right, back, right, front + 2, new THREE.Vector2(1, 0));
        ridge(left, back, right, back, new THREE.Vector2(0, -1));
        // (The front fence: posts and two rails, knee high.)
        const wood = matte('#b9824f');
        const post = new THREE.BoxGeometry(0.18, 1, 0.18), rail = new THREE.BoxGeometry(1, 0.12, 0.08);
        // (Egg Run: a gap the lane's width, the way out.)
        const gap = this.mode === 'run' ? this.lane.width / 2 : 0;
        for (let x = left; x <= right; x += 2) {
            if (gap && Math.abs(x) < gap) continue;
            scatter.add('fence-post', post, wood, place(x, 0.5, front, 1));
            if (x + 2 <= right + 0.01 && !(gap && Math.abs(x + 2) < gap)) for (const y of [0.4, 0.8]) scatter.add('fence-rail', rail, wood, place(x + 1, y, front, 2, 1, 1));
        }
        scatter.build(this.group);
        const wall = (x0: number, z0: number, x1: number, z1: number) =>
            this.walls.push({ min: new THREE.Vector3(Math.min(x0, x1), 0, Math.min(z0, z1)), max: new THREE.Vector3(Math.max(x0, x1), 4, Math.max(z0, z1)) });
        wall(left - 3, back - 3, left, front + 3);
        wall(right, back - 3, right + 3, front + 3);
        wall(left - 3, back - 3, right + 3, back);
        if (gap) {
            wall(left - 3, front, -gap, front + 0.6);
            wall(gap, front, right + 3, front + 0.6);
        } else wall(left - 3, front, right + 3, front + 0.6);
    }

    /** Bushes and trees around the hub so it reads as a place (library models). */
    private buildBorder(): void {
        const scatter = new Scatter();
        const rnd = random(11);
        const bush = () => this.nature.get(['Bush_1_A', 'Bush_2_A', 'Bush_3_A', 'Bush_4_A'][Math.floor(rnd() * 4)]);
        const tree = () => this.nature.get(['Tree_1_A', 'Tree_4_A', 'Tree_4_B', 'Tree_1_B'][Math.floor(rnd() * 4)]);
        // (A hedge inside the hub's edge, and trees past it: as many as fit its size.)
        const { left, right, back, front } = this.bounds;
        const deep = front - back, wide = right - left;
        for (let xx = left + 2; xx <= right - 2.5; xx += 1.4) scatter.model(bush(), xx, back + 2.5 + (rnd() - 0.5), 1 + rnd() * 0.5, rnd() * 6);
        for (let zz = back + 2.5; zz <= front - 1.2; zz += 1.4) {
            scatter.model(bush(), left + 2 + (rnd() - 0.5), zz, 1 + rnd() * 0.5, rnd() * 6);
            scatter.model(bush(), right - 2.5 + (rnd() - 0.5), zz, 1 + rnd() * 0.5, rnd() * 6);
        }
        const sideTrees = Math.round(deep / 2.55), backTrees = Math.round(wide / 3.7);
        for (let i = 0; i < sideTrees; i++) scatter.model(tree(), left - 2 - rnd() * 14, back - 1.5 + rnd() * (deep + 4.3), 4.5 + rnd() * 2, rnd() * 6);
        for (let i = 0; i < Math.round(sideTrees * 0.7); i++) scatter.model(tree(), right + 1.5 + rnd() * 14, back - 1.5 + rnd() * (deep + 4.3), 4.5 + rnd() * 2, rnd() * 6);
        for (let i = 0; i < backTrees; i++) scatter.model(tree(), left - 2 + rnd() * (wide + 4), back - 1.5 - rnd() * 14, 4.5 + rnd() * 2, rnd() * 6);
        scatter.build(this.group);
    }
}

export function disposeTree(root: THREE.Object3D): void {
    root.traverse(o => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach(m => m.dispose()); else material?.dispose();
        const sprite = o as THREE.Sprite;
        if (sprite.isSprite) (sprite.material.map)?.dispose();
    });
}

/**
 * A stone block (the jump course's pillars, the tower, its hop block), its footprint centred on its origin, standing on
 * it: courses of grey stone a little inset in turn, a grass top in the biome's colour. Its collider is the plain box.
 */
const stoneTones = ['#8e959c', '#a2a9af', '#979ea4'];
function stoneBlock(w: number, h: number, d: number, grass: string, tones: readonly string[] = stoneTones): THREE.Group {
    const group = new THREE.Group();
    group.name = 'StoneBlock';
    const courses = Math.max(1, Math.round(h / 0.9)), ch = (h - 0.12) / courses;
    for (let c = 0; c < courses; c++) {
        const inset = c % 2 ? 0.05 : 0;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w - inset, ch - 0.02, d - inset, bendSegments(w), 1, bendSegments(d)), matte(tones[c % tones.length]));
        mesh.position.y = ch * c + ch / 2;
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.12, d + 0.04, bendSegments(w), 1, bendSegments(d)), matte(grass));
    top.position.y = h - 0.06;
    top.castShadow = top.receiveShadow = true;
    group.add(top);
    return group;
}

/** The lava game's lava, bent with the world (its own shader: the bend is put into it here). */
function bendLava(mesh: THREE.Mesh, width: number, depth: number): void {
    // (The lava's one quad bends only at its corners: a long strip's middle would sink under the curved ground. As the
    // ground, a vertex every few metres; same size and UVs.)
    mesh.geometry.dispose();
    mesh.geometry = new THREE.PlaneGeometry(width, depth, bendSegments(width), bendSegments(depth)).rotateX(-Math.PI / 2);
    const material = mesh.material as THREE.ShaderMaterial;
    material.uniforms.uBendOrigin = bendUniforms.uBendOrigin;
    material.uniforms.uBendStrength = bendUniforms.uBendStrength;
    const from = 'vec4 world = modelMatrix * vec4(position, 1.0);';
    if (!material.vertexShader.includes(from)) throw new Error('Lava shader changed: the bend can\'t be put in');
    material.vertexShader = `uniform vec3 uBendOrigin;\nuniform float uBendStrength;\n${material.vertexShader}`.replace(from, `${from}
    vec2 _bend = world.xz - uBendOrigin.xz;
    world.y -= dot(_bend, _bend) * uBendStrength;`);
    material.needsUpdate = true;
}

/** Egg Run's ravine (World.buildRavine): terraces `step` m deep, `segment` m long, reaching `reach` m out; each
 *  biome's earth (one colour a terrace) and grass. */
/** A speed for the board: whole numbers, thousands as 1.2K. */
function formatSpeed(value: number): string {
    return value >= 1e6 ? `${(value / 1e6).toFixed(1)}M` : value >= 1e4 ? `${Math.round(value / 1e3)}K` : value >= 1e3 ? `${(value / 1e3).toFixed(1)}K` : `${Math.floor(value)}`;
}

const fenceWood = matte('#b9824f');
const fencePost = new THREE.BoxGeometry(0.16, 0.8, 0.16);
const fenceRail = new THREE.BoxGeometry(1, 0.1, 0.08);

/** One side of a pen's fence from (ax, az) to (bx, bz): posts about every 1.5 m, two rails between; `gap` m left open in its middle (a gate). */
function fenceSide(scatter: Scatter, ax: number, az: number, bx: number, bz: number, gap: number): void {
    const length = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.round(length / 1.5)), yaw = Math.atan2(bz - az, bx - ax);
    const mid = length / 2;
    for (let i = 0; i <= steps; i++) {
        const d = (i / steps) * length;
        if (gap && Math.abs(d - mid) < gap / 2 - 0.01) continue;
        scatter.add('pen-post', fencePost, fenceWood, place(ax + (bx - ax) * d / length, 0.4, az + (bz - az) * d / length, 1));
        const next = ((i + 1) / steps) * length;
        if (i === steps || (gap && Math.abs((d + next) / 2 - mid) < gap / 2)) continue;
        const cx = ax + (bx - ax) * (d + next) / 2 / length, cz = az + (bz - az) * (d + next) / 2 / length;
        for (const y of [0.35, 0.65]) scatter.add('pen-rail', fenceRail, fenceWood, place(cx, y, cz, next - d, 1, 1, -yaw));
    }
}

const RAVINE = {
    step: 1.6, segment: 4, reach: 45, grass: 0.3,
    earth: {
        meadow: { layers: ['#c98b52', '#d9a066', '#b97a44'], grass: '#7cc44f' },
        forest: { layers: ['#8a5a3a', '#9c6b45', '#7a4c30'], grass: '#4f9a3c' },
        jungle: { layers: ['#c0623c', '#d4774a', '#a9553a'], grass: '#5fbf4a' },
        lagoon: { layers: ['#d9be82', '#e8d29a', '#cfae6e'], grass: '#6fcf5a' },
        desert: { layers: ['#e0b070', '#ecc386', '#d09c5c'], grass: '#f2d394' },
        glacier: { layers: ['#9fb8cc', '#b8cfe0', '#8aa6bc'], grass: '#f4f9ff' },
        volcano: { layers: ['#3a2a28', '#4a3632', '#2e2220'], grass: '#5a3a34' },
    } as Record<string, { layers: string[]; grass: string }>,
};

/** The wide biomes' (phase4) end of the lane: a cliff in tiers (m high, `step` m deep each), mountains of the
 *  biome's rock behind it. */
const END_CLIFF = {
    heights: [6, 10.5, 15, 20], step: 3,
    /** The mountains behind: [x, m past the lane's end, height] each (the first three: the peaks, embers on the volcano's). */
    mountains: [[0, 34, 34], [-26, 30, 26], [27, 32, 28], [-12, 40, 30], [13, 42, 31], [-48, 26, 20], [48, 28, 22], [-36, 44, 24],
        [38, 46, 25], [0, 56, 26]] as [number, number, number][],
};

/** The wide biomes' spires: their own rock, in courses. */
const SPIRE_TONES: Record<string, string[]> = {
    lagoon: ['#a9b2b8', '#c3cacf', '#98a2a9'],
    desert: ['#d9a35f', '#c98f4a', '#e0b070'],
    glacier: ['#bfe6ff', '#a8d8f5', '#d6f0ff'],
    volcano: ['#3a3036', '#2e262b', '#463a40'],
};
/** The lagoon's islands: sand, grass on top. */
const ISLAND = { sand: '#ecd6a0', top: '#7fd06a' };
/** What stands in a wide biome's lane (World.buildLayout) and on its end cliff: trees (m tall, from-to) and boulders. */
const LANE_PROPS: Record<string, { trees: string[]; rocks: string[]; treeHeight: [number, number] }> = {
    lagoon: { trees: ['PalmTree_1', 'PalmTree_2', 'PalmTree_3', 'PalmTree_4'], rocks: ['Rock_Moss_1', 'Rock_Moss_2'], treeHeight: [5.5, 8] },
    desert: { trees: ['Cactus_1', 'Cactus_2', 'Cactus_3', 'Cactus_5'], rocks: ['Rock_Sand_1', 'Rock_Sand_2', 'Rock_Sand_3'], treeHeight: [2.6, 3.8] },
    glacier: { trees: ['PineTree_Snow_1', 'PineTree_Snow_2', 'PineTree_Snow_4'], rocks: ['Rock_Snow_1', 'Rock_Snow_2', 'Rock_Snow_3'], treeHeight: [5, 7.5] },
    volcano: { trees: ['Burnt_Tree_1', 'Burnt_Tree_3'], rocks: ['Rock_Ash_4', 'Rock_Ash_5', 'Rock_Ash_6'], treeHeight: [4, 6] },
};

/** The lava's surface as shallow water: its colours turned to blues (the cracks: light caustics; by the shore: foam), a
 *  little see-through, slower. */
const WATER = { hot: '#1fa9c9', orange: '#45cde0', yellow: '#e8fdff', crust: '#8fe6f2', crustDark: '#5cc9df', cover: [0.08, 0.25], glow: 1, speed: 0.35, alpha: 0.86 };
function waterLook(mesh: THREE.Mesh): void {
    const m = mesh.material as THREE.ShaderMaterial, u = m.uniforms;
    const set = (name: string, hex: string) => {
        const value = new THREE.Color(hex).getHex(THREE.SRGBColorSpace);
        (u[name].value as THREE.Vector3).set(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
    };
    set('uHot', WATER.hot); set('uOrange', WATER.orange); set('uYellow', WATER.yellow); set('uCrust', WATER.crust); set('uCrustDark', WATER.crustDark);
    (u.uCrustCover.value as THREE.Vector2).set(WATER.cover[0], WATER.cover[1]);
    u.uGlow.value = WATER.glow;
    const from = 'gl_FragColor = vec4(color, 1.0);';
    if (!m.fragmentShader.includes(from)) throw new Error('Lava shader changed: the water can\'t be made');
    m.fragmentShader = m.fragmentShader.replace(from, `gl_FragColor = vec4(color, ${WATER.alpha.toFixed(2)});`);
    m.transparent = true;
    m.needsUpdate = true;
    mesh.onBeforeRender = () => { u.time.value = performance.now() / 1000 * WATER.speed; };
}

/** A five-pointed star (the lagoon's starfish), `outer` and `inner` radius. */
function starShape(outer: number, inner: number): THREE.Shape {
    const points = Array.from({ length: 10 }, (_, i) => {
        const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? inner : outer;
        return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
    });
    return new THREE.Shape(points);
}

/** A ravine segment's three terrace heights (m), uneven: the same for the same segment and side. */
function ravineHeights(segment: number, side: number): [number, number, number] {
    const noise = (k: number) => {
        let h = Math.imul(segment * 374761393 + (side > 0 ? 668265263 : 1274126177) + k * 2246822519, 3266489917) >>> 0;
        h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
        return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
    };
    const h0 = 2.2 + noise(0) * 1.4, h1 = h0 + 1.2 + noise(1) * 1.1, h2 = h1 + 1 + noise(2) * 1.6;
    return [h0, h1, h2];
}
