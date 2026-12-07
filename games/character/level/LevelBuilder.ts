// LevelBuilder.ts: builds a scene level (levels/*.json, LevelTypes.ts) into a THREE group and a PhysicsWorld: its
// boxes (LevelGeometry.ts: blocks, stairs, the track's rooms and corridors), signs, moving platforms and roads (the
// town's road tiles, core/roads/RoadGrid). The scene's own things (the gym's eggs, NPCs...) come from its markers:
// the game places those itself.

import * as THREE from 'three';
import { solveRoads } from 'core/roads/RoadGrid';
import { loader } from '../packs/runtime';
import { ECONOMY_MODELS, EconomyPickup, loadEconomyModel, type EconomyModelName } from '../economy/EconomyModels';
import type { Collider, PhysicsWorld } from '../game/Physics';
import { ROAD_KIT, levelBoxes, toLocal, type LevelBox, type SolvedPiece } from './LevelGeometry';
import type { LevelMarker, LevelMover, MarkerKind, SceneLevel } from './LevelTypes';

const levels = import.meta.glob<SceneLevel>('../levels/*.json', { eager: true, import: 'default' });
const roadModels = import.meta.glob<string>('../assets/models/roads/*.glb', { query: '?url', import: 'default' });

/** A level by name (levels/<name>.json); `?level=<name>` in the page's address picks another (default: gym). */
export function loadLevel(name = new URLSearchParams(location.search).get('level') ?? 'gym'): SceneLevel {
    const level = levels[`../levels/${name}.json`];
    if (!level) throw new Error(`Unknown level: ${name} (levels/${name}.json)`);
    return structuredClone(level);
}

/** Grabbable edges get a yellow lip (just proud of the top, no z-fighting) from this high. */
const LIP_FROM = 1.2;
const LIP_COLOR = '#ffd34d';

export interface BuiltMover { def: LevelMover; mesh: THREE.Mesh; collider: Collider }
/** A pickup marker's model (the economy pack's), spinning on its spot: the game collects it (`collected`, hide it). */
export interface BuiltPickup { marker: LevelMarker; model: EconomyModelName; pickup: EconomyPickup; collected: boolean }

export class LevelScene {
    public readonly group = new THREE.Group();
    public readonly boxes: LevelBox[];
    /** The track's pieces, solved (none: no track). */
    public readonly trackPieces: readonly SolvedPiece[];
    public readonly movers: BuiltMover[] = [];
    /** The pickup markers' models, as they load. */
    public readonly pickups: BuiltPickup[] = [];
    /** Pickups loaded (they load after the rest). */
    public readonly pickupsReady: Promise<void>;
    /** Roads loaded (they load after the rest). */
    public readonly roads: Promise<void>;
    private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
    private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
    private disposed = false;
    private time = 0;

    public constructor(public readonly level: SceneLevel, physics: PhysicsWorld) {
        this.group.name = `Level:${level.name}`;
        const half = level.ground.size / 2;
        physics.addStatic(new THREE.Vector3(-half, -1, -half), new THREE.Vector3(half, 0, half), false);
        const { boxes, track } = levelBoxes(level);
        this.boxes = boxes;
        this.trackPieces = track?.pieces ?? [];
        if (track?.problems.length) console.warn(`Level ${level.name}:`, track.problems.join('; '));
        for (const box of boxes) this.box(box, physics);
        for (const sign of level.signs) this.group.add(makeSign(sign.text, sign.x, sign.y, sign.z, sign.rotation ?? 0));
        for (const def of level.movers) {
            const mesh = new THREE.Mesh(this.unitBox, this.material(def.color));
            mesh.scale.set(def.w, def.h, def.d);
            mesh.position.set(def.x, def.y, def.z);
            mesh.castShadow = mesh.receiveShadow = true;
            this.group.add(mesh);
            const collider = physics.addStatic(new THREE.Vector3(def.x - def.w / 2, def.y - def.h / 2, def.z - def.d / 2),
                new THREE.Vector3(def.x + def.w / 2, def.y + def.h / 2, def.z + def.d / 2), false);
            this.movers.push({ def, mesh, collider });
        }
        this.roads = this.buildRoads();
        this.pickupsReady = this.buildPickups();
    }

    private async buildPickups(): Promise<void> {
        await Promise.all(this.markers('pickup').map(async (marker) => {
            const model = (marker.model && marker.model in ECONOMY_MODELS ? marker.model : 'coin') as EconomyModelName;
            const object = await loadEconomyModel(model, marker.size);
            if (this.disposed) return;
            const pickup = new EconomyPickup(object, ECONOMY_MODELS[model].kind === 'prop' ? 0 : undefined);
            if (ECONOMY_MODELS[model].kind === 'prop') pickup.spinSpeed = pickup.bobHeight = 0;
            pickup.view.position.set(marker.x, marker.y, marker.z);
            this.group.add(pickup.view);
            this.pickups.push({ marker, model, pickup, collected: false });
        }));
    }

    /** The track piece a point is in (its floor to its walls' top), if any: the corner camera's areas. */
    public pieceAt(x: number, y: number, z: number): SolvedPiece | undefined {
        return this.trackPieces.find((piece) => {
            const [lx, lz] = toLocal(piece.frame, x, z);
            return lx >= piece.x0 && lx <= piece.x1 && lz >= 0 && lz <= piece.length && y >= piece.frame.y - 1 && y <= piece.top;
        });
    }

    /** Markers of a kind (the gym's eggs, crates...). */
    public markers(kind: MarkerKind): LevelMarker[] { return this.level.markers.filter((marker) => marker.kind === kind); }
    public marker(kind: MarkerKind): LevelMarker | undefined { return this.level.markers.find((marker) => marker.kind === kind); }

    /** Moves the moving platforms (fixed step). */
    public fixedUpdate(delta: number): void {
        this.time += delta;
        for (const { pickup, collected } of this.pickups) if (!collected) pickup.update(delta);
        for (const { def, mesh, collider } of this.movers) {
            const x = def.x + Math.sin(this.time * def.speedX) * def.swingX;
            const y = def.y + (Math.sin(this.time * def.speedY) + 1) * def.liftY;
            mesh.position.set(x, y, def.z);
            collider.min.set(x - def.w / 2, y - def.h / 2, def.z - def.d / 2);
            collider.max.set(x + def.w / 2, y + def.h / 2, def.z + def.d / 2);
        }
    }

    public material(color: string): THREE.MeshStandardMaterial {
        let material = this.materials.get(color);
        if (!material) {
            material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
            this.materials.set(color, material);
        }
        return material;
    }

    private box(box: LevelBox, physics: PhysicsWorld): void {
        const [w, h, d] = [0, 1, 2].map((k) => box.max[k] - box.min[k]);
        const mesh = new THREE.Mesh(this.unitBox, this.material(box.color));
        mesh.scale.set(w, h, d);
        mesh.position.set((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        physics.addStatic(new THREE.Vector3(...box.min), new THREE.Vector3(...box.max), box.ledge);
        const top = box.max[1];
        if (box.kind !== 'block' || !box.ledge || top < LIP_FROM) return;
        const [x, z] = [mesh.position.x, mesh.position.z];
        for (const [lx, lz, lw, ld] of [[x, box.min[2], w + 0.02, 0.1], [x, box.max[2], w + 0.02, 0.1],
            [box.min[0], z, 0.1, d + 0.02], [box.max[0], z, 0.1, d + 0.02]]) {
            const lip = new THREE.Mesh(this.unitBox, this.material(LIP_COLOR));
            lip.scale.set(lw, 0.06, ld);
            lip.position.set(lx, top - 0.027, lz);
            this.group.add(lip);
        }
    }

    private async buildRoads(): Promise<void> {
        const roads = this.level.roads;
        if (!roads?.cells.length) return;
        const kit = { ...ROAD_KIT, tile: roads.tile };
        const placed = solveRoads(roads, kit);
        const sources = new Map<string, Promise<THREE.Object3D>>();
        const load = (name: string) => {
            let source = sources.get(name);
            if (!source) {
                const url = roadModels[`../assets/models/roads/${name}.glb`];
                if (!url) throw new Error(`Road model missing: ${name}`);
                source = url().then(async (href) => (await loader.loadAsync(href)).scene);
                sources.set(name, source);
            }
            return source;
        };
        const scale = roads.tile / ROAD_KIT.tile;
        for (const road of placed) {
            const model = (await load(road.model)).clone(true);
            if (this.disposed) return;
            model.position.set(road.x, ROAD_KIT.elevation, road.z);
            model.rotation.y = road.rotationY;
            model.scale.set(scale, 1, scale);
            model.traverse((child) => { if (child instanceof THREE.Mesh) child.receiveShadow = true; });
            this.group.add(model);
        }
    }

    public dispose(): void {
        this.disposed = true;
        this.group.removeFromParent();
        this.group.traverse((child) => {
            if (child instanceof THREE.Mesh && child.geometry !== this.unitBox) {
                if (child.material instanceof THREE.MeshBasicMaterial) { child.material.map?.dispose(); child.material.dispose(); }
            }
        });
        this.unitBox.dispose();
        for (const material of this.materials.values()) material.dispose();
    }
}

/** A floating sign: its text on a dark rounded plate (2.4 x 0.6). */
export function makeSign(text: string, x: number, y: number, z: number, rotation = 0): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is unavailable for signs');
    context.fillStyle = 'rgba(23, 37, 61, 0.85)';
    context.beginPath();
    context.roundRect(4, 4, 504, 120, 28);
    context.fill();
    context.fillStyle = '#fff6de';
    context.font = 'bold 64px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 256, 68);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    return mesh;
}
