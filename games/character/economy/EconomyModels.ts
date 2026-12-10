// EconomyModels.ts: the economy's 3D pack (assets/models/economy, made by tools/build-economy-models.mjs): pickups
// (the HUD's own item icons made thick: coins, gems, trophies, keys, energy, chests...) and props (real cash and gold
// piles). Each loads only when first asked for (then once), sized in metres here. EconomyPickup spins and bobs one.
//
//   const coin = await loadEconomyModel('coin');           // 0.6 m, centred, facing +z
//   const pile = await loadEconomyModel('gold-pile', 2.4); // 2.4 m across, standing on y 0
//   const pickup = new EconomyPickup(coin); scene.add(pickup.view); ... pickup.update(delta);

import * as THREE from 'three';
import { loader } from '../packs/runtime';
import { ECONOMY_MODELS, type EconomyModelName } from './EconomyModelList';
import { PickupSparkle } from './PickupSparkle';

export { ECONOMY_MODELS, ECONOMY_MODEL_NAMES, economyGlow, type EconomyModelKind, type EconomyModelName } from './EconomyModelList';
export { PICKUP_FX, PickupSparkle } from './PickupSparkle';

const urls = import.meta.glob<string>('../assets/models/economy/*.glb', { query: '?url', import: 'default' });
const sources = new Map<EconomyModelName, Promise<THREE.Object3D>>();

/** The model's source (loaded once); clone it with loadEconomyModel. */
function source(name: EconomyModelName): Promise<THREE.Object3D> {
    let model = sources.get(name);
    if (!model) {
        const url = urls[`../assets/models/economy/${name}.glb`];
        if (!url) throw new Error(`Economy model missing: ${name} (node games/character/tools/build-economy-models.mjs)`);
        model = url().then(async (href) => {
            const scene = (await loader.loadAsync(href)).scene;
            scene.traverse((child) => { if (child instanceof THREE.Mesh) child.castShadow = true; });
            return scene;
        });
        sources.set(name, model);
    }
    return model;
}

/** Loads ahead (a level's pickups before they're wanted). */
export function preloadEconomyModels(names: readonly EconomyModelName[]): Promise<unknown> {
    return Promise.all(names.map(source));
}

/** A copy of the model, `size` metres across its longest side (default: the pack's size for it). Materials and
 * geometry are shared with the source: don't dispose them per copy. */
export async function loadEconomyModel(name: EconomyModelName, size: number = ECONOMY_MODELS[name].size): Promise<THREE.Object3D> {
    const copy = (await source(name)).clone(true);
    const holder = new THREE.Group();
    holder.name = `economy:${name}`;
    holder.add(copy);
    holder.scale.setScalar(size);
    return holder;
}

/** A pickup floating over its spot: it spins and bobs (its view's position is the spot; the model rides above it). */
export class EconomyPickup {
    public readonly view = new THREE.Group();
    public spinSpeed = 2.2;
    public bobHeight = 0.12;
    public bobSpeed = 2.6;
    /** How high its middle floats over the spot. */
    public lift: number;
    /** A special one's halo and sparkles (a `glow`: economyGlow(name) for the pack's). */
    public readonly sparkle?: PickupSparkle;
    private time = Math.random() * Math.PI * 2;

    public constructor(public readonly model: THREE.Object3D, lift?: number, glow?: string) {
        this.lift = lift ?? model.scale.y * 0.5 + 0.35;
        this.view.add(model);
        model.position.y = this.lift;
        if (glow) {
            this.sparkle = new PickupSparkle(glow, model.scale.y);
            this.sparkle.view.position.y = this.lift;
            this.view.add(this.sparkle.view);
        }
    }

    public update(delta: number): void {
        this.time += delta;
        this.model.rotation.y += this.spinSpeed * delta;
        this.model.position.y = this.lift + Math.sin(this.time * this.bobSpeed) * this.bobHeight;
        if (this.sparkle) {
            this.sparkle.view.position.y = this.model.position.y;
            this.sparkle.update(delta);
        }
    }

    public dispose(): void { this.sparkle?.dispose(); }
}
