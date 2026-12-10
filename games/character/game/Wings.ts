// Wings.ts: a pair of wings on the character's back (from Eggs' wing shop): each pair gives extra jumps (`jumps`: the
// controller's maxJumps) at `lift` of a jump's speed (airJumpScale). The pair flutters while worn and beats forward on
// every air jump (flap()). Models: assets/models/wings/<id>.glb, each one wing (the right: root bottom-left, tip
// top-right, facing +z, 1 m across, its middle at 0), baked by games/eggs/tools/bake-wings.mjs from the library's icon.
//
//   const wings = new Wings(report);
//   wings.wear('fairy', character);           // undefined: off
//   wingJumps(controller, wings.design, base);  // the jumps it gives (base: none worn)
//   wings.update(delta);  if (air jump) wings.flap();

import * as THREE from 'three';
import { loader } from '../packs/runtime';
import type { CharacterInstance } from '../packs/types';
import { WINGS, wingDesign, type WingDesign } from './WingConfig';

const urls = import.meta.glob<string>('../assets/models/wings/*.glb', { query: '?url', import: 'default' });

export { WINGS, wingDesign, wingJumps, type WingDesign } from './WingConfig';

const CHEST_BONES = ['Spine2', 'UpperChest', 'Chest', 'Spine1', 'Spine'];

/**
 * Where the back is (z in the character's root space, at the shoulder blades: the body's furthest point back between
 * the shoulders, as posed now, skinning included) and the bone the wings ride (the chest's; none: the root).
 */
function backAnchor(character: CharacterInstance): { back: number; bone: THREE.Object3D } {
    const root = character.root;
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    const { shoulder, shoulderWidth, height } = character.metrics;
    const [low, high, half] = [shoulder - height * 0.22, shoulder + height * 0.02, shoulderWidth * 0.4];
    const point = new THREE.Vector3();
    let back = Infinity;
    root.traverse(object => {
        if (!(object instanceof THREE.Mesh) || !object.visible || object.name.startsWith('Wings:')) return;
        const positions = object.geometry.getAttribute('position');
        if (!positions) return;
        for (let i = 0; i < positions.count; i++) {
            object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld).applyMatrix4(toRoot);
            if (point.y >= low && point.y <= high && Math.abs(point.x) <= half && point.z < back) back = point.z;
        }
    });
    const scale = height / 1.8;
    const bone = CHEST_BONES.map(name => root.getObjectByName(name)).find(Boolean) ?? root;
    // (No body found there (an odd pack): the old guess.)
    return { back: Number.isFinite(back) && back < 0 ? back : -WINGS.back * scale, bone };
}

interface Worn { id: string; on: CharacterInstance; group: THREE.Group; pivots: THREE.Group[] }

export class Wings {
    /** The pair worn (its design). */
    public design?: WingDesign;
    /** The flutter and the flap (debug switches). */
    public flutter = true;
    public flapping = true;
    private readonly models = new Map<string, Promise<THREE.Object3D>>();
    private worn?: Worn;
    private token = 0;
    private clock = 0;
    private flapLeft = 0;
    private disposed = false;

    public constructor(private readonly report: (error: unknown) => void) {}

    /** One wing's model, loaded once. */
    private model(id: string): Promise<THREE.Object3D> {
        let model = this.models.get(id);
        if (!model) {
            const url = urls[`../assets/models/wings/${id}.glb`];
            if (!url) return Promise.reject(new Error(`Missing wing model: ${id}`));
            model = url().then(href => loader.loadAsync(href)).then(gltf => gltf.scene);
            this.models.set(id, model);
        }
        return model;
    }

    /** A loose pair (2 m across, a pivot at each root, the right first): a stand's display, a preview. */
    public async pair(id: string): Promise<THREE.Group & { userData: { pivots: THREE.Group[] } }> {
        const source = await this.model(id);
        const group = new THREE.Group() as THREE.Group & { userData: { pivots: THREE.Group[] } };
        group.userData.pivots = [1, -1].map(side => {
            const pivot = new THREE.Group();
            const wing = source.clone(true);
            // (The root, near the icon's bottom-left corner, at the pivot.)
            wing.position.set(0.42, 0.36, 0);
            pivot.add(wing);
            pivot.scale.x = side;
            group.add(pivot);
            return pivot;
        });
        return group;
    }

    /** Puts a pair on the character's back (undefined: takes it off); a new character (a rebuild) wears it again. */
    public wear(id: string | undefined, character: CharacterInstance | undefined): void {
        this.design = wingDesign(id);
        if (this.worn && (this.worn.id !== id || this.worn.on !== character)) {
            this.worn.group.removeFromParent();
            this.worn = undefined;
        }
        if (this.worn || !id || !character || this.disposed) return;
        const token = ++this.token;
        const worn: Worn = { id, on: character, group: new THREE.Group(), pivots: [] };
        worn.group.name = `Wings:${id}`;
        this.worn = worn;
        void this.pair(id).then(pair => {
            if (this.disposed || this.worn !== worn || token !== this.token) return;
            const scale = character.metrics.height / 1.8;
            worn.group.add(pair);
            pair.scale.setScalar(WINGS.size * scale);
            worn.pivots = pair.userData.pivots;
            worn.pivots.forEach((pivot, i) => { pivot.position.x = (i ? -1 : 1) * WINGS.root / WINGS.size; });
            // (On the back's surface (measured: every pack's body is its own depth), below the shoulders; riding the chest
            // bone, so the pair leans, runs and climbs with the body. The character faces +z, its back is -z.)
            const { back, bone } = backAnchor(character);
            worn.group.position.set(0, character.metrics.shoulder + WINGS.up * scale, back - WINGS.gap * scale);
            character.root.add(worn.group);
            character.root.updateMatrixWorld(true);
            bone.attach(worn.group);
        }).catch(this.report);
    }

    /** One beat (an air jump). */
    public flap(): void { this.flapLeft = WINGS.flap.seconds; }

    /** The flutter and the flap; `fast`: flying (a quick flutter). */
    public update(delta: number, fast = false): void {
        this.clock += delta * (fast ? 4 : 1);
        this.flapLeft = Math.max(0, this.flapLeft - delta);
        if (!this.worn) return;
        const flutter = this.flutter ? Math.sin(this.clock * WINGS.flutter.speed) * WINGS.flutter.angle * (fast ? 3 : 1) : 0;
        const flap = this.flapping && this.flapLeft > 0 ? Math.sin((1 - this.flapLeft / WINGS.flap.seconds) * Math.PI) * WINGS.flap.angle : 0;
        // (The left pivot is mirrored (scale.x -1): the same angle swings it the same way.)
        const angle = WINGS.spread + flutter - flap;
        this.worn.pivots.forEach((pivot, i) => { pivot.rotation.y = i ? -angle : angle; });
    }

    public dispose(): void {
        this.disposed = true;
        this.worn?.group.removeFromParent();
        this.worn = undefined;
    }
}
