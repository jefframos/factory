// Animals.ts: eggs' creatures in 3D, on the character package's animals (games/character/animals: models, palette
// recolours, looks, hats). A species is a model in its colours (a legendary: the same model recoloured) with a hat; a
// look (golden, crystal, rainbow) and a size come with each creature. Here: the pens' animals ambling about, the egg
// (its shell shows the look before it hatches) and the cards' portraits, drawn once per species from the model itself.

import * as THREE from 'three';
import { createAnimal as createPackAnimal, preloadAnimal as preloadPackAnimal, updateAnimalLooks, type AnimalView } from '../../../character/animals';
import type { Appearance, Size, Species } from '../../simulator/config/balance';
import { ANIMALS, EGGS_FX, variantColors } from '../EggsConfig';
import { eggTexture, type EggDesign } from './EggDesign';

export type { AnimalView };

/** The rainbow eggs' shells (the animals' rainbow is the package's). */
const rainbowMaterials = new Set<THREE.MeshStandardMaterial>();
let rainbowTime = 0;
/** The rainbow look's colour cycle, animals and eggs (once a frame). */
export function updateLooks(delta: number): void {
    rimTime += delta;
    rimUniforms.uRimStrength.value = EGGS_FX.rarityGlow ? ANIMALS.rimStrength * (0.8 + Math.sin(rimTime * 2.4) * 0.2) : 0;
    if (!EGGS_FX.rainbowCycle) return;
    updateAnimalLooks(delta);
    rainbowTime += delta;
    let i = 0;
    for (const material of rainbowMaterials) material.color.setHSL((rainbowTime * 0.25 + i++ * 0.13) % 1, 0.85, 0.62);
}

/** Fetches a species' model (and hat) ahead, so its first hatch doesn't wait on the download. */
export function preloadAnimal(species: Species): Promise<void> { return preloadPackAnimal(species.model, species.hat); }

/** A species in a look, size and colour variant: grounded, `ANIMALS.height[size]` tall, facing +z, hat on; rarer ones with a rim. */
export async function createAnimal(species: Species, look: Appearance, size: Size, variant = 0): Promise<AnimalView> {
    // (Golden and crystal paint the body and accent their own way (gold, ice); the species' colours would win the same
    // swatches (the first move of a cell is taken), so they're left out there. A legendary's own colours stay.)
    const finish = look === 'golden' || look === 'crystal';
    const colors = finish ? species.colors : variantColors(species, variant);
    const view = await createPackAnimal(species.model, { colors, look, height: (ANIMALS.height[size] ?? 0.8) * (species.scale ?? 1), hat: species.hat });
    const rim = ANIMALS.rim[species.rarity];
    // (Not on a rainbow: its colour already cycles, and a copy of its material wouldn't.)
    if (rim && look !== 'rainbow') withRim(view.root, rim);
    return view;
}

// ---- the rarer animals' rim of light (fresnel) ----

/** Shared by every rim: its strength (EGGS_FX.rarityGlow off: 0) and a slow pulse. */
const rimUniforms = { uRimStrength: { value: ANIMALS.rimStrength } };
let rimTime = 0;
/** Rim copies of the package's materials (shared by every copy of a model), by material and colour. */
const rimMaterials = new Map<THREE.Material, Map<string, THREE.Material>>();

function rimMaterial(source: THREE.Material, color: string): THREE.Material {
    let byColor = rimMaterials.get(source);
    if (!byColor) rimMaterials.set(source, byColor = new Map());
    let material = byColor.get(color);
    if (material) return material;
    material = source.clone();
    const rim = new THREE.Color(color);
    const previousKey = material.customProgramCacheKey.bind(material);
    material.customProgramCacheKey = () => `${previousKey()}|rim`;
    material.onBeforeCompile = shader => {
        shader.uniforms.uRimColor = { value: rim };
        shader.uniforms.uRimStrength = rimUniforms.uRimStrength;
        shader.fragmentShader = `uniform vec3 uRimColor;\nuniform float uRimStrength;\n${shader.fragmentShader}`.replace('#include <opaque_fragment>', `
            float _rim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
            outgoingLight += uRimColor * _rim * uRimStrength;
            #include <opaque_fragment>`);
    };
    byColor.set(color, material);
    return material;
}

function withRim(root: THREE.Object3D, color: string): void {
    root.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // (Only the animal's own palette-textured materials: its hat stays as it is.)
        const own = (m: THREE.Material) => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial && (m as THREE.MeshStandardMaterial).map ? rimMaterial(m, color) : m;
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
    });
}

// ---- the sanctuary's animals ----

interface PenAnimal {
    id: string;
    view: AnimalView;
    pen: number;
    target: THREE.Vector3;
    wait: number;
}

/** The placed animals, all in the one big pen: each arrives at its spot, then ambles anywhere in it with the rest. */
export class PenAnimals {
    public readonly group = new THREE.Group();
    private readonly animals = new Map<string, PenAnimal>();
    private readonly loading = new Set<string>();
    private disposed = false;

    public constructor(private readonly penCentre: (index: number) => THREE.Vector3,
        private readonly area: () => { minX: number; maxX: number; minZ: number; maxZ: number },
        private readonly report: (error: unknown) => void) {
        this.group.name = 'PenAnimals';
    }

    /** Pen index → creature (undefined: empty). Adds, moves and removes to match. */
    public sync(placed: readonly { id: string; species: Species; look: Appearance; size: Size; variant?: number }[]): void {
        const wanted = new Map(placed.map((c, pen) => [c.id, { ...c, pen }]));
        for (const [id, animal] of this.animals) {
            if (!wanted.has(id)) {
                this.group.remove(animal.view.root);
                animal.view.mixer.stopAllAction();
                this.animals.delete(id);
            }
        }
        for (const [id, c] of wanted) {
            const existing = this.animals.get(id);
            if (existing) {
                if (existing.pen !== c.pen) {
                    existing.pen = c.pen;
                    existing.view.root.position.copy(this.penCentre(c.pen));
                    existing.target.copy(existing.view.root.position);
                }
                continue;
            }
            if (this.loading.has(id)) continue;
            this.loading.add(id);
            createAnimal(c.species, c.look, c.size, c.variant).then(view => {
                this.loading.delete(id);
                if (this.disposed || !this.wanted(id)) return;
                const pen = this.pendingPens.get(id) ?? c.pen;
                view.root.position.copy(this.arrivals.get(id) ?? this.penCentre(pen));
                this.arrivals.delete(id);
                view.root.rotation.y = Math.random() * Math.PI * 2;
                this.group.add(view.root);
                this.animals.set(id, { id, view, pen, target: view.root.position.clone(), wait: Math.random() * 2 });
            }).catch(error => { this.loading.delete(id); this.report(error); });
        }
        this.pendingPens = new Map([...wanted].map(([id, c]) => [id, c.pen]));
    }
    private pendingPens = new Map<string, number>();
    /** Where a new animal first stands, when it isn't its spot (it hatched in the pen's middle). */
    private readonly arrivals = new Map<string, THREE.Vector3>();
    public arriveAt(id: string, at: THREE.Vector3): void { this.arrivals.set(id, at.clone().setY(0)); }
    private wanted(id: string): boolean { return this.pendingPens.has(id); }

    /** Where an animal stands now (for the camera), if shown. */
    public positionOf(id: string): THREE.Vector3 | undefined { return this.animals.get(id)?.view.root.position; }

    public update(delta: number): void {
        for (const animal of this.animals.values()) {
            animal.view.mixer.update(delta);
            if (!EGGS_FX.animalWander) continue;
            const root = animal.view.root;
            const to = new THREE.Vector3().subVectors(animal.target, root.position).setY(0);
            const distance = to.length();
            if (distance > 0.05) {
                const step = Math.min(distance, ANIMALS.wander.speed * delta * Math.max(0.6, animal.view.height));
                root.position.addScaledVector(to.normalize(), step);
                const heading = Math.atan2(to.x, to.z);
                root.rotation.y += Math.atan2(Math.sin(heading - root.rotation.y), Math.cos(heading - root.rotation.y)) * Math.min(1, delta * 6);
                animal.view.play('walk');
            } else if ((animal.wait -= delta) <= 0) {
                const [a, b] = ANIMALS.wander.pause;
                animal.wait = a + Math.random() * (b - a);
                // (Anywhere in the pen, a big one kept further from the fence; not too far each time: it strolls.)
                const pen = this.area(), room = animal.view.height * 0.35;
                const reach = 4;
                animal.target.set(
                    THREE.MathUtils.clamp(root.position.x + (Math.random() * 2 - 1) * reach, pen.minX + room, pen.maxX - room), 0,
                    THREE.MathUtils.clamp(root.position.z + (Math.random() * 2 - 1) * reach, pen.minZ + room, pen.maxZ - room));
                const roll = Math.random();
                animal.view.play(roll < 0.5 ? 'idle' : roll < 0.8 ? 'eat' : 'dance');
            }
        }
    }

    public dispose(): void {
        this.disposed = true;
        for (const animal of this.animals.values()) animal.view.mixer.stopAllAction();
        this.animals.clear();
    }
}

// ---- the egg ----

const eggGeometry = (() => {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i <= 16; i++) {
        const t = i / 16, a = t * Math.PI;
        const r = Math.sin(a) * (1 - 0.22 * t) * 0.37;
        points.push(new THREE.Vector2(Math.max(0.0001, r), -Math.cos(a) * 0.42 + 0.42));
    }
    return new THREE.LatheGeometry(points, 20);
})();

const EGG_SIZE: Record<Size, number> = { tiny: 0.8, normal: 1, giant: 1.45, colossal: 1.9 };

/** The egg's dark edge (an inverted hull this much bigger), so it never melts into the grass. */
const EGG_OUTLINE = { scale: 1.07, color: '#1b1020' };

/**
 * An egg showing what's inside: its shell painted with its design (EggDesign: rarity colour, biome pattern) in the
 * look's finish (golden: gold metal over the pattern; crystal: see-through; rainbow: the colours cycle), a dark
 * outline round it (EGGS_FX.eggOutline), bigger when big.
 */
export function eggMesh(look: Appearance, size: Size, design: EggDesign): THREE.Group {
    const group = new THREE.Group();
    // (Rainbow: the pattern on white, the colour cycling over it.)
    const map = eggTexture(look === 'rainbow' ? { ...design, base: '#ffffff', accent: '#ffe3f6' } : design);
    const shell = look === 'golden'
        ? new THREE.MeshStandardMaterial({ map, color: '#ffd75a', metalness: 0.65, roughness: 0.25, emissive: '#5a3c00' })
        : look === 'crystal' ? new THREE.MeshStandardMaterial({ map, color: '#c8f6ff', roughness: 0.05, transparent: true, opacity: 0.85, emissive: '#2b7090' })
            : new THREE.MeshStandardMaterial({ map, color: '#ffffff', roughness: 0.4, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.18 });
    if (look === 'rainbow') rainbowMaterials.add(shell);
    const egg = new THREE.Mesh(eggGeometry, shell);
    egg.castShadow = true;
    group.add(egg);
    if (EGGS_FX.eggOutline) {
        const edge = new THREE.Mesh(eggGeometry, new THREE.MeshBasicMaterial({ color: EGG_OUTLINE.color, side: THREE.BackSide }));
        edge.scale.setScalar(EGG_OUTLINE.scale);
        edge.position.y = -0.42 * (EGG_OUTLINE.scale - 1);
        edge.name = 'EggOutline';
        group.add(edge);
    }
    group.scale.setScalar(EGG_SIZE[size]);
    return group;
}

/** Drops an egg's own materials (geometry is shared) and its rainbow cycling. */
export function disposeEgg(egg: THREE.Object3D): void {
    egg.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material as THREE.MeshStandardMaterial;
        rainbowMaterials.delete(material);
        material.dispose();
        if (mesh.geometry !== eggGeometry) mesh.geometry.dispose();
    });
}

// ---- portraits (the cards' pictures) ----

const PORTRAIT = 512;

/** Draws each species once, three-quarter view, into a small canvas: what the HUD's cards show. */
export class Portraits {
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    /** Big and antialiased: the HUD shows them ~250 px wide on a phone's double-density screen. */
    private readonly target = new THREE.WebGLRenderTarget(PORTRAIT, PORTRAIT, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
    private readonly cache = new Map<string, Promise<HTMLCanvasElement>>();
    private queue = Promise.resolve();

    public constructor(private readonly renderer: THREE.WebGLRenderer) {
        this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a9a7a', 2.6));
        const sun = new THREE.DirectionalLight('#ffffff', 2);
        sun.position.set(2, 4, 3);
        this.scene.add(sun);
    }

    /** A species' picture, in a colour variant (0: its own). */
    public get(species: Species, variant = 0): Promise<HTMLCanvasElement> {
        return this.object(`species:${species.id}:${variant}`, async () => {
            const view = await createAnimal(species, 'normal', 'normal', variant);
            view.mixer.update(0.3);
            view.mixer.stopAllAction();
            return view.root;
        });
    }

    /** Any model's picture, drawn once per key. */
    public object(key: string, make: () => Promise<THREE.Object3D> | THREE.Object3D): Promise<HTMLCanvasElement> {
        let found = this.cache.get(key);
        if (!found) {
            found = new Promise<HTMLCanvasElement>((resolve, reject) => {
                // (One at a time: they share the scene and the target.)
                this.queue = this.queue.then(async () => this.draw(await make())).then(resolve, reject);
            });
            this.cache.set(key, found);
        }
        return found;
    }

    private async draw(root: THREE.Object3D): Promise<HTMLCanvasElement> {
        this.scene.add(root);
        root.rotation.y = 0.6;
        root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(root);
        const centre = box.getCenter(new THREE.Vector3());
        // (Framed tight on its largest side, so a thin carrot fills the picture as much as a round cow.)
        const size = box.getSize(new THREE.Vector3());
        const span = Math.max(size.y, Math.max(size.x, size.z) * 0.92);
        const distance = span / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 1.12 + Math.max(size.x, size.z) / 2;
        this.camera.position.set(centre.x, centre.y + distance * 0.22, centre.z + distance);
        this.camera.lookAt(centre);
        const previous = this.renderer.getRenderTarget();
        const clear = this.renderer.getClearAlpha();
        this.renderer.setRenderTarget(this.target);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear();
        this.renderer.render(this.scene, this.camera);
        const pixels = new Uint8Array(PORTRAIT * PORTRAIT * 4);
        this.renderer.readRenderTargetPixels(this.target, 0, 0, PORTRAIT, PORTRAIT, pixels);
        this.renderer.setRenderTarget(previous);
        this.renderer.setClearAlpha(clear);
        this.scene.remove(root);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = PORTRAIT;
        const g = canvas.getContext('2d')!;
        const image = g.createImageData(PORTRAIT, PORTRAIT);
        // (WebGL's rows run bottom up.)
        const row = PORTRAIT * 4;
        for (let y = 0; y < PORTRAIT; y++) image.data.set(pixels.subarray((PORTRAIT - 1 - y) * row, (PORTRAIT - y) * row), y * row);
        g.putImageData(image, 0, 0);
        return canvas;
    }

    public dispose(): void { this.target.dispose(); }
}
