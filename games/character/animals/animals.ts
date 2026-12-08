// animals.ts: the character package's animals, for any game. 24 animated low-poly animals (library3d's animal pack,
// built into animals/assets by tools/build-animals.mjs: idle, walk, run, eat, dance...), each in any colours (their
// palette recoloured: recolor.ts, real swatches, no tint), a look (golden, crystal: recoloured too, with a metal or
// glass finish; rainbow: a cycling colour), a hat (the block character's hats), any height. Models are fetched when
// first asked for (preloadAnimal to fetch ahead); each colouring is made once and cloned after.
//
//   const view = await createAnimal('cat', { colors: { body: ANIMAL_COLORS.blue }, height: 0.8, hat: 'Crown' });
//   scene.add(view.root); view.play('walk'); ... view.mixer.update(delta);

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { recolorModel, type ColorMap } from './recolor';

const animalUrls = import.meta.glob<string>('./assets/*.glb', { eager: true, query: '?url', import: 'default' });
const hatUrls = import.meta.glob<string>('../packs/block/assets/hats/*.glb', { eager: true, query: '?url', import: 'default' });
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -4);

/** Every animal there is (bunny, cat, cow, panda...). */
export const ANIMAL_IDS: readonly string[] = Object.keys(animalUrls).map(nameOf).sort();
/** Every hat there is (Crown, Pirate_Hat, Cowboy_Hat...). */
export const ANIMAL_HATS: readonly string[] = Object.keys(hatUrls).map(nameOf).sort();

/** Named colours that sit well with the pack's palette: `{ body: ANIMAL_COLORS.pink }`. */
export const ANIMAL_COLORS = {
    pink: '#ff9fd6', rose: '#ff6f9c', red: '#e8473f', orange: '#ff9a3c', yellow: '#ffd84a', lime: '#9be15d',
    green: '#4fb878', mint: '#7fe0c0', teal: '#2fb3b0', sky: '#7fd0ff', blue: '#4f8ff7', navy: '#34428f',
    purple: '#a77bff', lilac: '#c9a3ff', brown: '#9a6240', tan: '#e2b57f', white: '#f4f4f8', grey: '#9aa0ad', black: '#3a3c46',
} as const;

export type AnimalLook = 'normal' | 'golden' | 'crystal' | 'rainbow';
export type AnimalClip = 'idle' | 'walk' | 'run' | 'eat' | 'dance';
export type { ColorMap } from './recolor';

/** The looks: their colours (over the animal's own body and accent) and their finish. */
const LOOKS: Record<Exclude<AnimalLook, 'normal' | 'rainbow'>, { colors: ColorMap; finish: (m: THREE.MeshStandardMaterial) => void }> = {
    golden: {
        colors: { body: '#ffc93a', accent: '#e09a1c' },
        finish: m => { m.metalness = 0.7; m.roughness = 0.28; m.emissive = new THREE.Color('#3a2600'); },
    },
    crystal: {
        colors: { body: '#a6ecff', accent: '#6fcdf2' },
        finish: m => { m.transparent = true; m.opacity = 0.8; m.roughness = 0.08; m.emissive = new THREE.Color('#1f5f80'); },
    },
};

export interface AnimalOptions {
    /** Recolours (recolor.ts): `{ body: '#ff9fd6', accent: ANIMAL_COLORS.white, '3,2': '#000000' }`. */
    colors?: ColorMap;
    look?: AnimalLook;
    /** How tall (metres; default 0.8), standing on y = 0. */
    height?: number;
    /** A hat's name (ANIMAL_HATS). */
    hat?: string;
}

export interface AnimalView {
    /** Grounded at the origin, facing +z. */
    root: THREE.Group;
    mixer: THREE.AnimationMixer;
    /** Crossfades to a clip (unknown names fall back to idle). */
    play(name: AnimalClip | string): void;
    height: number;
}

function urlFor(urls: Record<string, string>, name: string, what: string): string {
    const entry = Object.entries(urls).find(([path]) => nameOf(path) === name);
    if (!entry) throw new Error(`No ${what}: ${name}`);
    return entry[1];
}

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltfs = new Map<string, Promise<GLTF>>();
function load(url: string): Promise<GLTF> {
    let found = gltfs.get(url);
    if (!found) {
        found = loader.loadAsync(url);
        found.catch(() => gltfs.delete(url));
        gltfs.set(url, found);
    }
    return found;
}

/** Fetches an animal (and a hat) ahead, so its first createAnimal doesn't wait on the download. */
export async function preloadAnimal(id: string, hat?: string): Promise<void> {
    await Promise.all([load(urlFor(animalUrls, id, 'animal')), hat ? load(urlFor(hatUrls, hat, 'hat')) : undefined]);
}

// ---- templates: one per animal, colours and look; instances are clones ----

const rainbowMaterials = new Set<THREE.MeshStandardMaterial>();
const templates = new Map<string, Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }>>();
function template(id: string, colors: ColorMap, look: AnimalLook) {
    const key = `${id}|${JSON.stringify(Object.entries(colors).sort())}|${look}`;
    let found = templates.get(key);
    if (!found) {
        found = load(urlFor(animalUrls, id, 'animal')).then(gltf => {
            const scene = gltf.scene.clone(true);
            const finish = look === 'golden' || look === 'crystal' ? LOOKS[look] : undefined;
            const map = { ...colors, ...finish?.colors };
            if (Object.keys(map).length) recolorModel(scene, map);
            const materials = new Map<THREE.Material, THREE.Material>();
            scene.traverse(o => {
                const mesh = o as THREE.Mesh;
                if (!mesh.isMesh) return;
                mesh.castShadow = true;
                if (!finish && look !== 'rainbow') return;
                const own = (m: THREE.Material) => {
                    let copy = materials.get(m);
                    if (!copy) {
                        const material = m.clone() as THREE.MeshStandardMaterial;
                        if (finish) finish.finish(material);
                        else { material.emissive = new THREE.Color('#3a1040'); rainbowMaterials.add(material); }
                        copy = material;
                        materials.set(m, copy);
                    }
                    return copy;
                };
                mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
            });
            return { scene, animations: gltf.animations };
        });
        found.catch(() => templates.delete(key));
        templates.set(key, found);
    }
    return found;
}

let rainbowTime = 0;
/** The rainbow look's colour cycle: call once a frame (every rainbow animal shares it). */
export function updateAnimalLooks(delta: number): void {
    if (!rainbowMaterials.size) return;
    rainbowTime += delta;
    let i = 0;
    for (const material of rainbowMaterials) material.color.setHSL((rainbowTime * 0.25 + i++ * 0.13) % 1, 0.85, 0.62);
}

/** One animal: `options.height` tall, grounded, facing +z, in its colours and look, hat on, playing idle. */
export async function createAnimal(id: string, options: AnimalOptions = {}): Promise<AnimalView> {
    const [made, hat] = await Promise.all([
        template(id, options.colors ?? {}, options.look ?? 'normal'),
        options.hat ? load(urlFor(hatUrls, options.hat, 'hat')) : Promise.resolve(undefined),
    ]);
    const model = made.scene.clone(true);
    const root = new THREE.Group();
    root.name = `animal:${id}`;
    const inner = new THREE.Group();
    inner.add(model);
    root.add(inner);
    const box = new THREE.Box3().setFromObject(model);
    const tall = Math.max(0.01, box.max.y - box.min.y);
    const height = options.height ?? 0.8;
    // (The hat first, while the model is still at its own size: addHat measures it.)
    if (hat) addHat(model, hat.scene, box);
    const scale = height / tall;
    inner.scale.setScalar(scale);
    inner.position.y = -box.min.y * scale;
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map(made.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
    let current: THREE.AnimationAction | undefined;
    const play = (name: string) => {
        const next = actions.get(name) ?? actions.get('idle');
        if (!next || next === current) return;
        next.reset().fadeIn(0.2).play();
        current?.fadeOut(0.2);
        current = next;
    };
    play('idle');
    return { root, mixer, play, height };
}

/**
 * A hat on the top of the head, sized to it. The head is found as the highest flat top that is big enough: the
 * upward-facing faces of the model grouped by height, the highest group with at least HEAD_SHARE of the biggest
 * group's area (so horns, ears and antlers, small tops above the head, are passed over). The models are cubes: the
 * head's top is one flat square.
 */
const HEAD_SHARE = 0.15;
function addHat(model: THREE.Object3D, source: THREE.Object3D, box: THREE.Box3): void {
    const tall = box.max.y - box.min.y;
    const tolerance = tall * 0.015;
    // (Each level: its height, area, area-weighted middle, x extent.)
    const levels: { y: number; area: number; sum: THREE.Vector3; minX: number; maxX: number }[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
    model.updateWorldMatrix(true, true);
    model.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const position = mesh.geometry.getAttribute('position');
        const index = mesh.geometry.getIndex();
        const count = index ? index.count : position.count;
        for (let i = 0; i + 2 < count; i += 3) {
            const [i0, i1, i2] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
            a.fromBufferAttribute(position, i0).applyMatrix4(mesh.matrixWorld);
            b.fromBufferAttribute(position, i1).applyMatrix4(mesh.matrixWorld);
            c.fromBufferAttribute(position, i2).applyMatrix4(mesh.matrixWorld);
            n.subVectors(b, a).cross(e.subVectors(c, a));
            const area = n.length() / 2;
            // (Facing up, flat, in the top half.)
            if (area < 1e-8 || Math.abs(n.y) / (area * 2) < 0.95) continue;
            const y = (a.y + b.y + c.y) / 3;
            if (y < box.min.y + tall * 0.5) continue;
            let level = levels.find(l => Math.abs(l.y - y) < tolerance);
            if (!level) { level = { y, area: 0, sum: new THREE.Vector3(), minX: Infinity, maxX: -Infinity }; levels.push(level); }
            level.area += area;
            level.sum.add(e.copy(a).add(b).add(c).multiplyScalar(area / 3));
            level.minX = Math.min(level.minX, a.x, b.x, c.x);
            level.maxX = Math.max(level.maxX, a.x, b.x, c.x);
        }
    });
    if (!levels.length) return;
    const biggest = Math.max(...levels.map(l => l.area));
    const head = levels.filter(l => l.area >= biggest * HEAD_SHARE).sort((p, q) => q.y - p.y)[0];
    const top = head.y;
    const centre = head.sum.clone().divideScalar(head.area);
    const minX = head.minX, maxX = head.maxX;
    const hat = source.clone(true);
    const hatBox = new THREE.Box3().setFromObject(hat);
    const hatWidth = Math.max(0.01, hatBox.max.x - hatBox.min.x);
    const scale = Math.max(0.5, maxX - minX) * 0.95 / hatWidth;
    hat.scale.multiplyScalar(scale);
    hat.position.set(centre.x - (hatBox.min.x + hatBox.max.x) / 2 * scale, top - hatBox.min.y * scale - tall * 0.02,
        centre.z - (hatBox.min.z + hatBox.max.z) / 2 * scale);
    hat.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    // (On the body node when there is one, so it bobs with the walk.)
    const body = model.getObjectByName('body');
    if (body) {
        body.updateWorldMatrix(true, false);
        const local = body.worldToLocal(model.localToWorld(hat.position.clone()));
        hat.position.copy(local);
        const bodyScale = new THREE.Vector3();
        body.getWorldScale(bodyScale);
        hat.scale.divide(bodyScale);
        body.add(hat);
    } else model.add(hat);
}
