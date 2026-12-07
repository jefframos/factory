// Stomper.ts
//
// A heavy block that slams down onto a spot and slowly rises again (a Trap): a body has to time its jump onto the spot
// (or its run under it) for when it's up. Each cycle: held up, a shake (the warning), the slam (fast), a moment down,
// the rise. A dark shadow on the floor under it darkens as it comes, so where and when it lands reads from anywhere. A
// piston rod up to `ceiling` holds it.
//
//   const stomper = new Stomper({ width: 2.2, depth: 2.2, rise: 2.6, period: 3 }).place(floor);   // floor: the spot's middle
//   scene.add(stomper.view); ... stomper.update(delta); stomper.touch(feet, height, radius);
//   stomper.onSlam = () => ...;                                                                     // a thud, a shake

import * as THREE from 'three';
import { cycleTime, type Trap } from './Trap';

export interface StomperOptions {
    /** Its footprint (m, x and z) and how thick it is. */
    width?: number;
    depth?: number;
    height?: number;
    /** How high its bottom's held over the floor when up (m). */
    rise?: number;
    /** How far up its rod goes (m over the floor; 0: no rod). */
    ceiling?: number;
    /** A whole cycle (s), and where in it it starts (0 to 1). */
    period?: number;
    phase?: number;
    /** Seconds of the cycle: the shake before, the slam, down. The rise is the rest after the hold: see Stomper.timing. */
    warn?: number;
    slam?: number;
    down?: number;
    rising?: number;
    color?: THREE.ColorRepresentation;
    /** The bottom's colour (its face that hits). */
    face?: THREE.ColorRepresentation;
}

export const STOMPER_DEFAULTS: Required<StomperOptions> = {
    width: 2, depth: 2, height: 1.1, rise: 2.6, ceiling: 0, period: 3.2, phase: 0, warn: 0.55, slam: 0.14, down: 0.45,
    rising: 0.8, color: '#7d8590', face: '#b8302a',
};

export class Stomper implements Trap {
    public readonly view = new THREE.Group();
    /** It hit the floor (each cycle): a thud, a shake. */
    public onSlam?: () => void;
    private readonly options: Required<StomperOptions>;
    private readonly block = new THREE.Group();
    private readonly shadow: THREE.Mesh;
    private readonly shadowMaterial: THREE.MeshBasicMaterial;
    private readonly disposables: { dispose(): void }[] = [];
    private clock = 0;
    /** Its bottom over the floor now (m). */
    private bottom = 0;
    private falling = false;
    private wasDown = false;
    private readonly local = new THREE.Vector3();
    private readonly push = new THREE.Vector3();

    public constructor(options: StomperOptions = {}) {
        this.options = { ...STOMPER_DEFAULTS, ...options };
        const { width, depth, height, ceiling, rise, color, face } = this.options;
        this.view.name = 'Stomper';
        const bodyGeometry = new THREE.BoxGeometry(width, height, depth).translate(0, height / 2, 0);
        const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.45 });
        const body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        body.castShadow = true;
        // (The face that hits: a red plate under it, so its danger side shows.)
        const faceGeometry = new THREE.BoxGeometry(width * 0.98, 0.12, depth * 0.98).translate(0, 0.06, 0);
        const faceMaterial = new THREE.MeshStandardMaterial({ color: face, roughness: 0.6, emissive: face, emissiveIntensity: 0.25 });
        const plate = new THREE.Mesh(faceGeometry, faceMaterial);
        this.block.add(body, plate);
        this.disposables.push(bodyGeometry, bodyMaterial, faceGeometry, faceMaterial);
        if (ceiling > rise + height) {
            const length = ceiling - height;
            const rodGeometry = new THREE.CylinderGeometry(0.12, 0.12, length, 10).translate(0, height + length / 2, 0);
            const rodMaterial = new THREE.MeshStandardMaterial({ color: '#4c4f55', roughness: 0.4, metalness: 0.7 });
            this.block.add(new THREE.Mesh(rodGeometry, rodMaterial));
            this.disposables.push(rodGeometry, rodMaterial);
        }
        // (Its shadow on the floor: darker the nearer it comes.)
        const shadowGeometry = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
        this.shadowMaterial = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0, depthWrite: false });
        this.shadow = new THREE.Mesh(shadowGeometry, this.shadowMaterial);
        this.shadow.position.y = 0.02;
        this.shadow.renderOrder = 2;
        this.disposables.push(shadowGeometry, this.shadowMaterial);
        this.view.add(this.block, this.shadow);
        this.bottom = rise;
        this.update(0);
    }

    /** Its spot: the floor's middle under it (world). */
    public place(floor: THREE.Vector3, turn = 0): this {
        this.view.position.copy(floor);
        this.view.rotation.y = turn;
        this.view.updateMatrixWorld(true);
        return this;
    }

    /** The cycle's seconds: held up, then the shake, the slam, down, the rise. */
    public get timing(): { hold: number; warn: number; slam: number; down: number; rising: number } {
        const { period, warn, slam, down, rising } = this.options;
        return { hold: Math.max(0, period - warn - slam - down - rising), warn, slam, down, rising };
    }

    public update(delta: number): void {
        const { rise, period, phase } = this.options;
        const { hold, warn, slam, down } = this.timing;
        this.clock += delta;
        let t = cycleTime(this.clock, period, phase);
        let shake = 0, near = 0;
        this.falling = false;
        if (t < hold) {
            this.bottom = rise;
        } else if ((t -= hold) < warn) {
            this.bottom = rise;
            shake = t / warn;
            near = 0.25 + 0.25 * shake;
        } else if ((t -= warn) < slam) {
            // (Accelerating down: eased in.)
            const k = t / slam;
            this.bottom = rise * (1 - k * k);
            this.falling = true;
            near = 0.5 + 0.4 * k;
        } else if ((t -= slam) < down) {
            this.bottom = 0;
            near = 0.9;
        } else {
            t -= down;
            const k = THREE.MathUtils.smoothstep(t / Math.max(1e-3, this.options.rising), 0, 1);
            this.bottom = rise * Math.min(1, k);
            near = 0.9 * (1 - k);
        }
        const isDown = this.bottom <= 1e-3;
        if (isDown && !this.wasDown) this.onSlam?.();
        this.wasDown = isDown;
        this.block.position.set(shake > 0 ? Math.sin(this.clock * 70) * 0.05 * shake : 0, this.bottom, 0);
        this.shadowMaterial.opacity = 0.12 + 0.45 * near;
    }

    public touch(feet: THREE.Vector3, height: number, radius: number): THREE.Vector3 | undefined {
        const { width, depth } = this.options;
        // (Only while it's coming down or down: held up or rising, it's safe under it.)
        if (!this.falling && this.bottom > 1e-3) return undefined;
        this.local.copy(feet);
        this.view.worldToLocal(this.local);
        const outX = Math.abs(this.local.x) - width / 2, outZ = Math.abs(this.local.z) - depth / 2;
        if (outX > radius || outZ > radius) return undefined;
        // (Under it: the body's top over its bottom, its feet under its top.)
        if (this.local.y + height < this.bottom || this.local.y > this.bottom + this.options.height) return undefined;
        // (Shoved out the nearest side, and up.)
        if (outX > outZ) this.push.set(Math.sign(this.local.x) || 1, 0, 0);
        else this.push.set(0, 0, Math.sign(this.local.z) || 1);
        this.push.applyQuaternion(this.view.quaternion).setY(0).normalize();
        this.push.y = 0.5;
        return this.push.normalize();
    }

    public dispose(): void {
        for (const item of this.disposables) item.dispose();
        this.view.removeFromParent();
    }
}
