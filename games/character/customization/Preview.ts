import * as THREE from 'three';
import type { CharacterInstance, CharacterPack } from '../packs/types';
import { Aura, torsoPosition } from './Aura';
import type { WardrobeSave } from './Wardrobe';

/** Offscreen THREE preview uploaded into a PIXI sprite. All visible UI stays in the PIXI layout. */
export class Preview {
    public readonly canvas = document.createElement('canvas');
    private readonly renderer = new THREE.WebGLRenderer({
        canvas: this.canvas, alpha: true, antialias: true, preserveDrawingBuffer: true,
    });
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(35, 1, 0.05, 30);
    private readonly aura = new Aura(this.scene);
    private character?: CharacterInstance;
    private token = 0;
    private disposed = false;
    private distance = 4.5;
    private yaw = 0;
    private time = 0;
    private readonly effectPosition = new THREE.Vector3();

    public constructor(private readonly pack: CharacterPack) {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.setClearColor(0, 0);
        this.scene.add(new THREE.HemisphereLight('#ffffff', '#697992', 2.4));
        const key = new THREE.DirectionalLight('#fff0dd', 3);
        key.position.set(-3, 5, 5);
        this.scene.add(key);
        this.resize(320, 420);
    }

    public resize(width: number, height: number): void {
        this.renderer.setSize(Math.max(1, width), Math.max(1, height), false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
    }
    public rotate(delta: number): void { this.yaw += delta; }
    public zoom(delta: number): void { this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(delta * 0.001), 2.5, 7); }
    public render(delta: number): void {
        this.time += delta;
        const target = new THREE.Vector3(0, (this.character?.metrics.height ?? 1.8) * 0.5, 0);
        this.camera.position.copy(target).add(new THREE.Vector3(Math.sin(this.yaw) * this.distance, 0.25, Math.cos(this.yaw) * this.distance));
        this.camera.lookAt(target);
        this.character?.update(delta, 0, true, 0);
        if (this.character) {
            torsoPosition(this.character, this.effectPosition);
            const radius = Math.max(0.75, this.character.metrics.shoulderWidth / 2 + 0.4);
            this.effectPosition.x += Math.sin(this.time * 2) * radius;
            this.effectPosition.z += Math.cos(this.time * 2) * radius;
            this.aura.update(delta, this.effectPosition, true);
        }
        this.renderer.render(this.scene, this.camera);
    }
    public async show(state: WardrobeSave): Promise<void> {
        const token = ++this.token;
        const next = await this.pack.create(state.look);
        if (this.disposed || token !== this.token) { next.dispose(); return; }
        this.character?.dispose();
        this.character = next;
        this.scene.add(next.root);
        this.aura.set(state.aura);
        this.aura.reset();
    }
    public dispose(): void {
        this.disposed = true;
        ++this.token;
        this.character?.dispose();
        this.aura.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
    }
}
