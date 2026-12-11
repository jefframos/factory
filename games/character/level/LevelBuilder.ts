// LevelBuilder.ts: builds a scene level (levels/*.json, LevelTypes.ts) into a THREE group and a PhysicsWorld: its
// boxes (LevelGeometry.ts: blocks, stairs, the track's rooms and corridors), signs, moving platforms and roads (the
// town's road tiles, core/roads/RoadGrid). The scene's own things (the gym's eggs, NPCs...) come from its markers:
// the game places those itself.

import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import * as THREE from 'three';
import { solveRoads } from 'core/roads/RoadGrid';
import { BendService } from 'core/services/BendService';
import { loader } from '../packs/runtime';
import { ECONOMY_MODELS, EconomyPickup, economyGlow, loadEconomyModel, type EconomyModelName } from '../economy/EconomyModels';
import type { Collider, PhysicsWorld } from '../game/Physics';
import { ROAD_KIT, levelBoxes, toLocal, type LevelBox, type SolvedPiece } from './LevelGeometry';
import type { LevelBoost, LevelLoop, LevelMarker, LevelMover, LevelPool, LevelRail, LevelTerrain, MarkerKind, SceneLevel } from './LevelTypes';
import { createSurfacePool } from '../game/SurfacePool';
import { courseOf } from './CourseShape';
import { RAMP_DEFAULTS, rampTriangles } from './RampShape';
import { BUMP_DEFAULTS, bumpTriangles } from './BumpShape';
import { terrainTriangles } from './TerrainShape';
import { RAIL_DEFAULTS, railPosts } from './RailShape';
import { buildRail, type BuiltRail } from '../game/RailGrind';
import { makeSignPlate } from './SignPlate';
import { warningStripe } from './WarningStripe';
import { LOOP_DEFAULTS, boostFrame, loopPad, loopPath, loopTriangles, type LoopSample } from './LoopShape';

const levels = import.meta.glob<SceneLevel>('../levels/*.json', { eager: true, import: 'default' });
const roadModels = import.meta.glob<string>('../assets/models/roads/*.glb', { query: '?url', import: 'default' });

/** A level by name (levels/<name>.json); `?level=<name>` in the page's address picks another (default: gym). */
export function loadLevel(name = new URLSearchParams(location.search).get('level') ?? 'gym'): SceneLevel {
    const level = levels[`../levels/${name}.json`];
    if (!level) throw new Error(`Unknown level: ${name} (levels/${name}.json)`);
    const copy = structuredClone(level);
    // (An old level's fixed boulder course: the gym's original, now the level's own.)
    copy.course = courseOf(copy);
    return copy;
}

/** Grabbable edges get a yellow lip (just proud of the top, no z-fighting) from this high. */
const LIP_FROM = 1.2;
const LIP_COLOR = '#ffd34d';

export interface BuiltMover { def: LevelMover; mesh: THREE.Mesh; collider: Collider }
/** A pool's surface (game/SurfacePool): the game decides what it does (game/GymShowcase: water slows, lava sends back). */
export interface BuiltPool { def: LevelPool; mesh: THREE.Mesh }
/** How high the pools' surfaces sit (just over the ground and its grid). */
export const POOL_TOP = 0.02;
/** A pickup marker's model (the economy pack's), spinning on its spot: the game collects it (`collected`, hide it). */
export interface BuiltPickup { marker: LevelMarker; model: EconomyModelName; pickup: EconomyPickup; collected: boolean }

/** A loop built: its def, its path (vehicles ride it: game/GymVehicles.ts), its mesh (walked on: MeshCollision). */
export interface BuiltLoop { def: LevelLoop; path: LoopSample[]; mesh: THREE.Mesh }
/** A boost pad built (its arrows scroll its way: BOOST_FX). */
export interface BuiltBoost { def: LevelBoost; mesh: THREE.Mesh }

/** A block or moving platform as the camera sees it: its meshes (a block's yellow lips too) and its collider (the
 *  camera fades it out of the way, core/three/effects/CameraOcclusion, and so doesn't pull in for it). */
export interface LevelOccluder { objects: THREE.Object3D[]; collider: Collider }

/** The boost pads' look: their arrows scroll along (off: still). */
export const BOOST_FX = { scroll: true };

export class LevelScene {
    public readonly group = new THREE.Group();
    public readonly boxes: LevelBox[];
    /** The track's pieces, solved (none: no track). */
    public readonly trackPieces: readonly SolvedPiece[];
    public readonly movers: BuiltMover[] = [];
    public readonly pools: BuiltPool[] = [];
    /** The ramps' meshes (and the speed bumps'): the game walks and drives on them (MeshCollision: their slopes ground,
     *  their sides walls). */
    public readonly ramps: THREE.Mesh[] = [];
    /** The terrains' meshes (hills and mountains: ground where they're gentle enough, walls where not, as the ramps). */
    public readonly terrains: THREE.Mesh[] = [];
    /** The grind rails (game/RailGrind rides them). */
    public readonly rails: BuiltRail[] = [];
    /** The loops (their meshes are ground and walls too, as the ramps). */
    public readonly loops: BuiltLoop[] = [];
    public readonly boosts: BuiltBoost[] = [];
    /** The blocks and moving platforms: what may stand between the camera and the player. */
    public readonly occluders: LevelOccluder[] = [];
    /** The pickup markers' models, as they load. */
    public readonly pickups: BuiltPickup[] = [];
    /** Pickups loaded (they load after the rest). */
    public readonly pickupsReady: Promise<void>;
    /** Roads loaded (they load after the rest). */
    public readonly roads: Promise<void>;
    private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
    /** The rounded blocks' own geometries. */
    private readonly roundedBoxes: THREE.BufferGeometry[] = [];
    /** Unit boxes cut into segments along x and z (by the block's size), so long blocks follow the world bend. */
    private readonly segmentedBoxes = new Map<string, THREE.BoxGeometry>();
    private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
    private disposed = false;
    private time = 0;

    /** `roads: false`: the level's roads are the game's own to lay (the bike's: its own kit, game/city.json). */
    public constructor(public readonly level: SceneLevel, physics: PhysicsWorld, options: { roads?: boolean } = {}) {
        this.group.name = `Level:${level.name}`;
        const half = level.ground.size / 2;
        const [gx, gz] = [level.ground.x ?? 0, level.ground.z ?? 0];
        physics.addStatic(new THREE.Vector3(gx - half, -1, gz - half), new THREE.Vector3(gx + half, 0, gz + half), false);
        const { boxes, track } = levelBoxes(level);
        this.boxes = boxes;
        this.trackPieces = track?.pieces ?? [];
        if (track?.problems.length) console.warn(`Level ${level.name}:`, track.problems.join('; '));
        for (const box of boxes) {
            this.box(box, physics);
            // (A block's warning stripe: with its block (the camera fades them together).)
            const stripe = box.source.list === 'blocks' ? warningStripe(level.blocks[box.source.index]) : undefined;
            if (stripe) { this.group.add(stripe); this.occluders[this.occluders.length - 1].objects.push(stripe); }
        }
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
            this.occluders.push({ objects: [mesh], collider });
        }
        for (const def of level.pools ?? []) this.pool(def);
        for (const def of level.ramps ?? []) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(rampTriangles(def), 3));
            geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(geometry, this.material(def.color ?? RAMP_DEFAULTS.color));
            mesh.name = 'Ramp';
            mesh.castShadow = mesh.receiveShadow = true;
            this.group.add(mesh);
            this.ramps.push(mesh);
        }
        for (const def of level.bumps ?? []) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(bumpTriangles(def), 3));
            geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(geometry, this.material(def.color ?? BUMP_DEFAULTS.color));
            mesh.name = 'Bump';
            mesh.castShadow = mesh.receiveShadow = true;
            this.group.add(mesh);
            this.ramps.push(mesh);
        }
        for (const def of level.terrains ?? []) this.terrain(def, physics);
        for (const def of level.rails ?? []) this.rail(def, physics);
        for (const def of level.loops ?? []) this.loop(def);
        for (const def of level.boosts ?? []) this.boost(def);
        this.roads = options.roads === false ? Promise.resolve() : this.buildRoads();
        this.pickupsReady = this.buildPickups();
    }

    private async buildPickups(): Promise<void> {
        await Promise.all(this.markers('pickup').map(async (marker) => {
            const model = (marker.model && marker.model in ECONOMY_MODELS ? marker.model : 'coin') as EconomyModelName;
            const object = await loadEconomyModel(model, marker.size);
            if (this.disposed) return;
            const prop = ECONOMY_MODELS[model].kind === 'prop';
            const pickup = new EconomyPickup(object, prop ? 0 : undefined, prop ? undefined : economyGlow(model));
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
        if (BOOST_FX.scroll) for (const { mesh } of this.boosts) (mesh.material as THREE.MeshBasicMaterial).map!.offset.y = -this.time * 1.6;
    }

    /** A terrain (level/TerrainShape): one mesh, each triangle its own colour (grass, rock, snow), flat shaded. */
    private terrain(def: LevelTerrain, physics: PhysicsWorld): void {
        const { positions, colors } = terrainTriangles(def);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
        mesh.name = 'Terrain';
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        this.terrains.push(mesh);
        // (A floor under it, as the level's ground: what falls (eggs, crates: the physics doesn't know the hills) stops.)
        physics.addStatic(new THREE.Vector3(def.x - def.w / 2, -1, def.z - def.d / 2), new THREE.Vector3(def.x + def.w / 2, 0, def.z + def.d / 2), false);
    }

    /** A grind rail: a pipe along its path, on posts down to the ground. Not solid: it's ridden, not walked into. */
    private rail(def: LevelRail, physics: PhysicsWorld): void {
        const built = buildRail(def);
        if (!built) return;
        const curve = new THREE.CatmullRomCurve3(built.path.map(({ pos }) => new THREE.Vector3(...pos)), false, 'centripetal');
        const pipe = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(2, built.path.length), built.radius, 10, false),
            new THREE.MeshStandardMaterial({ color: def.color ?? RAIL_DEFAULTS.color, metalness: 0.6, roughness: 0.35 }));
        pipe.name = 'Rail';
        pipe.castShadow = pipe.receiveShadow = true;
        this.group.add(pipe);
        // (Its ends capped: a ball each.)
        for (const end of [built.path[0].pos, built.path[built.path.length - 1].pos]) {
            const cap = new THREE.Mesh(new THREE.SphereGeometry(built.radius, 10, 8), pipe.material);
            cap.position.set(...end);
            cap.name = 'RailCap';
            this.group.add(cap);
        }
        for (const post of railPosts(def, built.path)) {
            const mesh = new THREE.Mesh(this.unitBox, this.material(RAIL_DEFAULTS.postColor));
            const width = built.radius * 1.3;
            mesh.scale.set(width, post.top, width);
            mesh.position.set(post.x, post.top / 2, post.z);
            mesh.castShadow = mesh.receiveShadow = true;
            this.group.add(mesh);
            // (Solid, up to the pipe's underside: walked into, not through. The pipe itself: RailGrind.pushOut.)
            physics.addStatic(new THREE.Vector3(post.x - width / 2, 0, post.z - width / 2),
                new THREE.Vector3(post.x + width / 2, Math.max(0.01, post.top - built.radius), post.z + width / 2), false);
        }
        this.rails.push(built);
    }

    private loop(def: LevelLoop): void {
        const path = loopPath(def);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(loopTriangles(def, path), 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, this.material(def.color ?? LOOP_DEFAULTS.color));
        mesh.name = 'Loop';
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        this.loops.push({ def, path, mesh });
        // (Its way in's own boost pad.)
        const pad = loopPad(def);
        if (pad) this.boost(pad);
    }

    /** A boost pad: a dark plate, bright chevrons along its way (a canvas texture, repeated along it). */
    private boost(def: LevelBoost): void {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const g = canvas.getContext('2d');
        if (!g) throw new Error('2D canvas is unavailable for boost pads');
        g.fillStyle = '#1b2540';
        g.fillRect(0, 0, 128, 128);
        g.strokeStyle = '#ffcf3a';
        g.lineWidth = 20;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        // (A chevron pointing up the texture: its way.)
        g.moveTo(20, 96);
        g.lineTo(64, 40);
        g.lineTo(108, 96);
        g.stroke();
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(1, Math.max(1, Math.round(def.length / def.w * 2)));
        texture.anisotropy = 4;
        const plane = new THREE.PlaneGeometry(def.w, def.length, BendService.segmentsForSpan(def.w), BendService.segmentsForSpan(def.length));
        const mesh = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: texture }));
        // (Flat on the ground; the plane's +y (the texture's up) along its way.)
        const { forward } = boostFrame(def);
        mesh.rotation.set(-Math.PI / 2, Math.atan2(forward[0], forward[1]) + Math.PI, 0, 'YXZ');
        mesh.position.set(def.x, (def.base ?? 0) + 0.025, def.z);
        mesh.receiveShadow = true;
        mesh.name = 'Boost';
        this.group.add(mesh);
        this.boosts.push({ def, mesh });
    }

    /** A unit box for a block `w` x `d` (the unit box itself when it's short enough not to need segments). */
    private boxGeometry(w: number, d: number): THREE.BufferGeometry {
        const [sx, sz] = [BendService.segmentsForSpan(w, 2), BendService.segmentsForSpan(d, 2)];
        if (sx === 1 && sz === 1) return this.unitBox;
        const key = `${sx}x${sz}`;
        let geometry = this.segmentedBoxes.get(key);
        if (!geometry) {
            geometry = new THREE.BoxGeometry(1, 1, 1, sx, 1, sz);
            this.segmentedBoxes.set(key, geometry);
        }
        return geometry;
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
        // (Rounded: a toy block of its own (lava's), not the shared unit box scaled.)
        const round = box.round ? Math.min(box.round, w / 2, h / 2, d / 2) : 0;
        const geometry = round > 0 ? new RoundedBoxGeometry(w, h, d, 3, round) : this.boxGeometry(w, d);
        if (round > 0) this.roundedBoxes.push(geometry);
        const mesh = new THREE.Mesh(geometry, this.material(box.color));
        if (round <= 0) mesh.scale.set(w, h, d);
        mesh.position.set((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2);
        mesh.castShadow = mesh.receiveShadow = true;
        this.group.add(mesh);
        const collider = physics.addStatic(new THREE.Vector3(...box.min), new THREE.Vector3(...box.max), box.ledge);
        const occluder: LevelOccluder = { objects: [mesh], collider };
        this.occluders.push(occluder);
        const top = box.max[1];
        if (box.kind !== 'block' || !box.ledge || round > 0 || top < LIP_FROM) return;
        const [x, z] = [mesh.position.x, mesh.position.z];
        for (const [lx, lz, lw, ld] of [[x, box.min[2], w + 0.02, 0.1], [x, box.max[2], w + 0.02, 0.1],
            [box.min[0], z, 0.1, d + 0.02], [box.max[0], z, 0.1, d + 0.02]]) {
            const lip = new THREE.Mesh(this.unitBox, this.material(LIP_COLOR));
            lip.scale.set(lw, 0.06, ld);
            lip.position.set(lx, top - 0.027, lz);
            this.group.add(lip);
            occluder.objects.push(lip);
        }
    }

    /** A pool: its surface (the stones standing in it: brighter, more molten at their feet). */
    private pool(def: LevelPool): void {
        const [x0, x1, z0, z1] = [def.x - def.w / 2, def.x + def.w / 2, def.z - def.d / 2, def.z + def.d / 2];
        const inside = this.boxes.filter(box => box.min[0] < x1 && box.max[0] > x0 && box.min[2] < z1 && box.max[2] > z0 && box.min[1] < 0.5);
        const distance = (x: number, z: number) => {
            let d = Math.min(x - x0, x1 - x, z - z0, z1 - z);
            for (const box of inside) d = Math.min(d, Math.hypot(Math.max(box.min[0] - x, 0, x - box.max[0]), Math.max(box.min[2] - z, 0, z - box.max[2])));
            return Math.max(0, d);
        };
        const mesh = createSurfacePool(def.kind, def.w, def.d, def.x, def.z, distance);
        mesh.position.y = POOL_TOP;
        mesh.name = `Pool:${def.kind}`;
        this.group.add(mesh);
        this.pools.push({ def, mesh });
    }

    /** The pool a spot is in (on the ground, within `margin` of it; a negative margin: that far inside), of `kind` (or kinds). */
    public poolAt(x: number, y: number, z: number, margin = 0, kind?: LevelPool['kind'] | readonly LevelPool['kind'][]): LevelPool | undefined {
        if (y > 0.35) return undefined;
        const kinds = typeof kind === 'string' ? [kind] : kind;
        return this.pools.find(({ def }) => (!kinds || kinds.includes(def.kind)) && Math.abs(x - def.x) <= def.w / 2 + margin && Math.abs(z - def.z) <= def.d / 2 + margin)?.def;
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
        for (const { pickup } of this.pickups) pickup.dispose();
        // (The stripes' own geometry; their material is shared.)
        this.group.traverse((child) => { if (child instanceof THREE.Mesh && child.name === 'Warning') child.geometry.dispose(); });
        for (const mesh of this.terrains) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
        this.group.traverse((child) => {
            if (child instanceof THREE.Mesh && child.name === 'Rail') { child.geometry.dispose(); (child.material as THREE.Material).dispose(); }
            // (Its caps share its material: their geometry only.)
            else if (child instanceof THREE.Mesh && child.name === 'RailCap') child.geometry.dispose();
        });
        for (const { mesh } of this.pools) { (mesh.userData.free as () => void)(); mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
        this.unitBox.dispose();
        for (const geometry of this.segmentedBoxes.values()) geometry.dispose();
        for (const geometry of this.roundedBoxes) geometry.dispose();
        for (const material of this.materials.values()) material.dispose();
    }
}

/** A floating sign: its text on a plate 0.6 m tall, as wide as its text (level/SignPlate.ts). */
export function makeSign(text: string, x: number, y: number, z: number, rotation = 0): THREE.Mesh {
    return makeSignPlate(text, x, y, z, rotation, 0.6);
}
