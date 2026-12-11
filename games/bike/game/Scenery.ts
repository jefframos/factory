// Scenery.ts: the level's city: its `props` (buildings, street lights...: models under assets/models, placed as
// character/level/PropFit.ts says, solid as their colliders: the camera pulls in for them, the bike can't ride through)
// and its roads (the level's road cells laid with the city kit's Kenney tiles, game/city.json). The editor shows the
// same (games/character/web: the props and the Roads tool).
//
// A model imported from the library (editor: assets/models/library/<id>/) may bring files beside it (textures): they
// load from their own built URLs.

import * as THREE from 'three';
import { createGLTFLoader } from 'core/three/GLTFLoaders';
import { solveRoads, type RoadKit } from 'core/roads/RoadGrid';
import type { PhysicsWorld } from '../../character/game/Physics';
import type { LevelProp, LevelRoads } from '../../character/level/LevelTypes';
import { placeProp, propCollider } from '../../character/level/PropFit';
import city from './city.json';

const MODELS = '../assets/models/';
const models = import.meta.glob<string>('../assets/models/**/*.{glb,gltf}', { query: '?url', import: 'default' });
/** What models bring beside them (a gltf's .bin, textures). */
const files = import.meta.glob<string>('../assets/models/**/*.{bin,png,jpg,jpeg,webp,ktx2}', { query: '?url', import: 'default', eager: true });

export const ROAD_KIT = city.roads as RoadKit & { modelSize: number; elevation: number };

export class Scenery {
    public readonly group = new THREE.Group();
    private readonly sources = new Map<string, Promise<THREE.Object3D>>();
    private disposed = false;

    public constructor(private readonly physics: PhysicsWorld) {
        this.group.name = 'Scenery';
    }

    /** The props placed (solid) and the roads laid (an unknown model: reported, skipped). */
    public async build(props: readonly LevelProp[], roads: LevelRoads | undefined, report: (error: unknown) => void): Promise<void> {
        await Promise.all([
            ...props.map(async (prop) => {
                try { this.place(prop, await this.load(prop.model)); } catch (error) { report(error); }
            }),
            ...solveRoads(roads, { ...ROAD_KIT, tile: roads?.tile ?? ROAD_KIT.tile }).map(async (road) => {
                try {
                    const view = (await this.load(road.model)).clone(true);
                    if (this.disposed) return;
                    const scale = (roads?.tile ?? ROAD_KIT.tile) / ROAD_KIT.modelSize;
                    view.scale.set(scale, 1, scale);
                    view.rotation.y = road.rotationY;
                    view.position.set(road.x, ROAD_KIT.elevation, road.z);
                    view.traverse((child) => { if (child instanceof THREE.Mesh) child.receiveShadow = true; });
                    this.group.add(view);
                } catch (error) { report(error); }
            }),
        ]);
    }

    private load(path: string): Promise<THREE.Object3D> {
        let source = this.sources.get(path);
        if (!source) {
            const key = MODELS + path;
            const url = models[key];
            if (!url) return Promise.reject(new Error(`No model "${path}" in games/bike/assets/models`));
            source = url().then((href) => {
                // (Its files, as the loader asks for them (beside its built URL): their own built URLs.)
                const folder = key.slice(0, key.lastIndexOf('/') + 1);
                const near = new URL(href, location.href).href.replace(/[^/]*$/, '');
                const manager = new THREE.LoadingManager();
                manager.setURLModifier((asked) => {
                    const full = new URL(asked, location.href).href;
                    return full.startsWith(near) ? files[folder + decodeURI(full.slice(near.length))] ?? asked : asked;
                });
                const loader = createGLTFLoader();
                loader.manager = manager;
                return loader.loadAsync(href);
            }).then((gltf) => gltf.scene);
            this.sources.set(path, source);
        }
        return source;
    }

    private place(prop: LevelProp, source: THREE.Object3D): void {
        if (this.disposed) return;
        const view = placeProp(source, prop);
        view.traverse((child) => { if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true; });
        this.group.add(view);
        // (Measured from fresh world matrices (placeProp's): a background tab may not have rendered.)
        const solid = propCollider(view, prop);
        if (solid) this.physics.addStatic(solid.min, solid.max, false);
    }

    public dispose(): void {
        this.disposed = true;
        this.group.removeFromParent();
        // (The clones share their sources' geometry and materials: those go once.)
        const disposed = new Set<unknown>();
        this.group.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            for (const thing of [child.geometry, ...(Array.isArray(child.material) ? child.material : [child.material])]) {
                if (disposed.has(thing)) continue;
                disposed.add(thing);
                (thing as { dispose(): void }).dispose();
                for (const value of Object.values(thing as object)) if (value instanceof THREE.Texture && !disposed.has(value)) { disposed.add(value); value.dispose(); }
            }
        });
    }
}
