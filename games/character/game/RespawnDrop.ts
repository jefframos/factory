// RespawnDrop.ts: being put back (lava, falling off the world, a respawn) as a moment, not a blink: the player appears
// a little over the spot in a column of light with a glowing ring on the ground under it, drops onto it, and gets the
// controls back a beat after landing (a burst of the ring as they land). While it lasts the game takes no movement or
// jumps from the player (`locked`), so running on into the lava doesn't put them straight back in.
//
//   const drop = new RespawnDrop(scene, controller);
//   drop.start(spot, heading);           // instead of controller.teleport(spot, heading)
//   drop.fixedUpdate(delta);             // each fixed step, after the controller's
//   drop.update(delta);                  // each frame (the light)
//   if (drop.locked) input = none;

import * as THREE from 'three';
import type { FreeController } from './FreeController';

export const RESPAWN_DROP = {
    /** How far over the spot it appears (m). */
    height: 3,
    /** Controls back this long after landing (s). */
    settle: 0.35,
    /** ...and at the latest this long after appearing (s; nothing under it, say). */
    maxLock: 2.2,
    /** The light: its colour, the beam's height and radius (m), the ring's radius (m). */
    color: '#ffe27a',
    beamHeight: 7,
    beamRadius: 0.75,
    ringRadius: 0.9,
    /** The light fades out over this long after landing (s). */
    fade: 0.7,
};

/** A soft vertical fade, bright at the foot, for the beam. */
function beamTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const gradient = context.createLinearGradient(0, 64, 0, 0);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 4, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** A glowing ring, its edge soft, for the ground. */
function ringTexture(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,0.25)');
    gradient.addColorStop(0.62, 'rgba(255,255,255,0.35)');
    gradient.addColorStop(0.78, 'rgba(255,255,255,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

export class RespawnDrop {
    private readonly group = new THREE.Group();
    private readonly beam: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
    private readonly ring: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    private readonly burst: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
    /** Since it appeared (s); since it landed (s, -1: not yet); the light's time since it landed (s, -1: still on). */
    private time = 0;
    private landedFor = -1;
    private fading = -1;
    private active = false;

    public constructor(scene: THREE.Scene, private readonly controller: FreeController, private readonly onLand?: () => void) {
        const glow = (map: THREE.Texture) => new THREE.MeshBasicMaterial({
            map, color: RESPAWN_DROP.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        });
        this.beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 32, 1, true), glow(beamTexture()));
        this.ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glow(ringTexture()));
        this.burst = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glow(ringTexture()));
        for (const flat of [this.ring, this.burst]) flat.rotation.x = -Math.PI / 2;
        this.beam.renderOrder = this.ring.renderOrder = this.burst.renderOrder = 2;
        this.group.add(this.beam, this.ring, this.burst);
        this.group.visible = false;
        scene.add(this.group);
    }

    /** Still dropping in, or just landed: no controls. */
    public get locked(): boolean { return this.active; }

    /** Put back at `spot` (its feet), facing `heading`: appears over it, drops onto it. */
    public start(spot: THREE.Vector3, heading: number): void {
        this.controller.teleport(spot.clone().setY(spot.y + RESPAWN_DROP.height), heading);
        this.group.position.copy(spot).setY(spot.y + 0.03);
        this.group.visible = true;
        this.time = 0;
        this.landedFor = -1;
        this.fading = -1;
        this.active = true;
        this.burst.visible = false;
    }

    /** Cancels it (the controls back, the light gone): a teleport elsewhere, a new run. */
    public stop(): void {
        this.active = false;
        this.group.visible = false;
    }

    public fixedUpdate(delta: number): void {
        if (!this.active) return;
        this.time += delta;
        const { controller } = this;
        if (this.landedFor < 0 && controller.grounded && this.time > 0.05) {
            this.landedFor = 0;
            this.fading = 0;
            this.burst.visible = true;
            // (Where it landed: the light there.)
            this.group.position.set(controller.position.x, controller.position.y + 0.03, controller.position.z);
            this.onLand?.();
        } else if (this.landedFor >= 0) this.landedFor += delta;
        if (this.landedFor >= RESPAWN_DROP.settle || this.time >= RESPAWN_DROP.maxLock) {
            this.active = false;
            if (this.fading < 0) this.fading = 0;
        }
    }

    /** The light, each frame. */
    public update(delta: number): void {
        if (!this.group.visible) return;
        const { beamHeight, beamRadius, ringRadius, fade } = RESPAWN_DROP;
        if (this.fading >= 0) this.fading += delta;
        // (On: in fast; after landing: out over `fade`.)
        const appear = Math.min(1, this.time / 0.12);
        const out = this.fading < 0 ? 1 : Math.max(0, 1 - this.fading / fade);
        const strength = appear * out;
        if (strength <= 0 && !this.active) { this.group.visible = false; return; }
        const pulse = 1 + Math.sin(this.time * 14) * 0.06;
        // (The beam narrows as it goes.)
        this.beam.scale.set(beamRadius * (0.6 + 0.4 * out) * pulse, beamHeight, beamRadius * (0.6 + 0.4 * out) * pulse);
        this.beam.position.y = beamHeight / 2;
        this.beam.material.opacity = 0.55 * strength;
        this.ring.scale.setScalar(ringRadius * pulse);
        this.ring.rotation.z += delta * 1.5;
        this.ring.material.opacity = strength;
        // (Landing: a ring bursting out and fading.)
        if (this.burst.visible) {
            const t = Math.max(0, this.fading);
            this.burst.scale.setScalar(ringRadius * (1 + t * 4));
            this.burst.material.opacity = Math.max(0, 1 - t / 0.45);
        }
    }

    public dispose(): void {
        this.group.removeFromParent();
        for (const mesh of [this.beam, this.ring, this.burst]) { mesh.geometry.dispose(); mesh.material.map?.dispose(); mesh.material.dispose(); }
    }
}
