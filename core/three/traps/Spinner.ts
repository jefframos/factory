// Spinner.ts
//
// A sweeper (a Trap), the party-game kind: a round hub with striped bars spinning out of it, low enough to jump. A bar
// hitting a body throws it (the way the bar's going, and out); the hub's top is a safe place to stand (jump onto it and
// watch the bars go round under you). The hub is solid: the game stands a collider on it (`hubBox`).
//
//   const spinner = new Spinner({ arms: 2, armLength: 5, speed: 1.4 }).place(floor);
//   scene.add(spinner.view); physics.addStatic(spinner.hubBox.min, spinner.hubBox.max);
//   each step: spinner.update(delta); const push = spinner.touch(feet, height, radius); if (push) ...throw...

import * as THREE from 'three';
import type { Trap } from './Trap';

export interface SpinnerOptions {
    /** The hub: its radius and its top over the floor (m; stood on). */
    hubRadius?: number;
    hubHeight?: number;
    /** The bars: how many, how far out from the middle (m), their middle's height over the floor, their radius (m). */
    arms?: number;
    armLength?: number;
    armHeight?: number;
    armRadius?: number;
    /** Radians a second (negative: the other way), where it starts (radians). */
    speed?: number;
    start?: number;
    /** The bars' two stripe colours, the hub's. */
    stripes?: readonly [THREE.ColorRepresentation, THREE.ColorRepresentation];
    hub?: THREE.ColorRepresentation;
}

export const SPINNER_DEFAULTS: Required<SpinnerOptions> = {
    hubRadius: 1.3, hubHeight: 1.2, arms: 2, armLength: 5, armHeight: 0.55, armRadius: 0.24, speed: 1.4, start: 0,
    stripes: ['#ff5b4d', '#ffffff'], hub: '#ffc93d',
};

export class Spinner implements Trap {
    public readonly view = new THREE.Group();
    private readonly options: Required<SpinnerOptions>;
    private readonly rotor = new THREE.Group();
    private readonly cap: THREE.Mesh;
    private readonly disposables: { dispose(): void }[] = [];
    private angle: number;
    private readonly local = new THREE.Vector3();
    private readonly push = new THREE.Vector3();

    public constructor(options: SpinnerOptions = {}) {
        this.options = { ...SPINNER_DEFAULTS, ...options };
        const { hubRadius, hubHeight, arms, armLength, armHeight, armRadius, stripes, hub } = this.options;
        this.view.name = 'Spinner';
        this.angle = this.options.start;
        const material = (c: THREE.ColorRepresentation, roughness = 0.55, metalness = 0) => {
            const m = new THREE.MeshStandardMaterial({ color: c, roughness, metalness });
            this.disposables.push(m);
            return m;
        };
        const add = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, m: THREE.Material) => {
            this.disposables.push(geometry);
            const mesh = new THREE.Mesh(geometry, m);
            mesh.castShadow = mesh.receiveShadow = true;
            parent.add(mesh);
            return mesh;
        };
        // (The hub: a drum, a darker band where the bars come out, a cap on top that turns with them.)
        add(this.view, new THREE.CylinderGeometry(hubRadius, hubRadius * 1.08, hubHeight, 40).translate(0, hubHeight / 2, 0), material(hub));
        const band = add(this.view, new THREE.CylinderGeometry(hubRadius * 1.02, hubRadius * 1.02, armRadius * 2.6, 40), material('#3b3f4a', 0.5, 0.3));
        band.position.y = armHeight;
        this.cap = add(this.view, new THREE.CylinderGeometry(hubRadius * 0.98, hubRadius * 0.98, 0.08, 40), material('#ffffff', 0.7));
        this.cap.position.y = hubHeight + 0.04;
        // (A stripe across the cap: you see it turn.)
        const stripe = add(this.cap, new THREE.BoxGeometry(hubRadius * 1.8, 0.02, 0.3), material(stripes[0]));
        stripe.position.y = 0.05;
        // (The bars: striped in rings, from inside the hub out, a round end.)
        const segments = Math.max(3, Math.round(armLength / 0.5));
        const segment = (armLength - hubRadius * 0.5) / segments;
        const pieceGeometry = new THREE.CylinderGeometry(armRadius, armRadius, segment, 16).rotateZ(Math.PI / 2);
        const endGeometry = new THREE.SphereGeometry(armRadius, 16, 10);
        this.disposables.push(pieceGeometry, endGeometry);
        const [first, second] = [material(stripes[0]), material(stripes[1])];
        for (let a = 0; a < arms; a++) {
            const arm = new THREE.Group();
            arm.rotation.y = a / arms * Math.PI * 2;
            for (let s = 0; s < segments; s++) {
                const piece = new THREE.Mesh(pieceGeometry, s % 2 ? second : first);
                piece.position.x = hubRadius * 0.5 + segment * (s + 0.5);
                piece.castShadow = true;
                arm.add(piece);
            }
            const end = new THREE.Mesh(endGeometry, first);
            end.position.x = armLength;
            arm.add(end);
            this.rotor.add(arm);
        }
        this.rotor.position.y = armHeight;
        this.view.add(this.rotor);
        this.update(0);
    }

    /** Its middle on the floor (world). */
    public place(floor: THREE.Vector3): this {
        this.view.position.copy(floor);
        this.view.updateMatrixWorld(true);
        return this;
    }

    /** The hub's collider (world): the square inside the drum, floor to top. */
    public get hubBox(): { min: THREE.Vector3; max: THREE.Vector3 } {
        const { hubRadius, hubHeight } = this.options;
        const half = hubRadius * 0.72, at = this.view.position;
        return { min: new THREE.Vector3(at.x - half, at.y, at.z - half), max: new THREE.Vector3(at.x + half, at.y + hubHeight, at.z + half) };
    }

    public update(delta: number): void {
        this.angle += this.options.speed * delta;
        this.rotor.rotation.y = this.angle;
        this.cap.rotation.y = this.angle;
    }

    public touch(feet: THREE.Vector3, height: number, radius: number): THREE.Vector3 | undefined {
        const { arms, armLength, armHeight, armRadius, hubRadius, speed } = this.options;
        this.local.copy(feet).sub(this.view.position);
        // (Only bodies the bars' height crosses: over them (on the hub, mid-jump) they're safe.)
        if (this.local.y > armHeight + armRadius || this.local.y + height < armHeight - armRadius) return undefined;
        for (let a = 0; a < arms; a++) {
            // (Each bar along its x: about y, x goes to (cos t, 0, -sin t).)
            const t = this.angle + a / arms * Math.PI * 2;
            const ux = Math.cos(t), uz = -Math.sin(t);
            const along = THREE.MathUtils.clamp(this.local.x * ux + this.local.z * uz, hubRadius * 0.5, armLength);
            const dx = this.local.x - ux * along, dz = this.local.z - uz * along;
            if (Math.hypot(dx, dz) > radius + armRadius) continue;
            // (Thrown the way the bar's sweeping (d/dt of its direction, by its spin), and out a little; up.)
            const spin = Math.sign(speed) || 1;
            this.push.set(-Math.sin(t) * spin + ux * 0.45, 0, -Math.cos(t) * spin + uz * 0.45).normalize();
            this.push.y = 0.5;
            return this.push.normalize();
        }
        return undefined;
    }

    public dispose(): void {
        for (const item of this.disposables) item.dispose();
        this.view.removeFromParent();
    }
}
