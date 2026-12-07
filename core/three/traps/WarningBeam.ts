// WarningBeam.ts
//
// A laser line along a trap's path (an arrow's flight, a dart's): a see-through red cylinder (a bright core in a soft
// glow) from where it fires to where it goes, so the danger's line shows. Its state tells when:
//  - safe: green (cross now);
//  - warn(k): blinking red, faster as k goes 0 to 1 (about to fire);
//  - fire: solid red (it's flying).
//
//   const beam = new WarningBeam(from, to);  scene.add(beam.view);
//   each frame: beam.safe() | beam.warn(k) | beam.fire();  beam.update(delta);

import * as THREE from 'three';

export const WARNING_BEAM = { radius: 0.05, glow: 2.6, color: '#ff2a1a', safeColor: '#2bff6a', safe: 0.45, warnLow: 0.12, warnHigh: 0.75,
    fire: 0.85, blink: [5, 16] };

export class WarningBeam {
    public readonly view = new THREE.Group();
    private readonly core: THREE.MeshBasicMaterial;
    private readonly glow: THREE.MeshBasicMaterial;
    private readonly geometry: THREE.CylinderGeometry;
    private state: 'safe' | 'warn' | 'fire' = 'safe';
    private level = 0;
    private clock = 0;
    private readonly red = new THREE.Color(WARNING_BEAM.color);
    private readonly green = new THREE.Color(WARNING_BEAM.safeColor);

    /** From `from` to `to` (world, or its parent's space); `radius`: the core's (the glow's WARNING_BEAM.glow times it). */
    public constructor(from: THREE.Vector3, to: THREE.Vector3, radius = WARNING_BEAM.radius) {
        this.view.name = 'WarningBeam';
        const length = from.distanceTo(to);
        this.geometry = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
        const material = () => new THREE.MeshBasicMaterial({
            color: WARNING_BEAM.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
        this.core = material();
        this.glow = material();
        const core = new THREE.Mesh(this.geometry, this.core);
        core.scale.set(radius, length, radius);
        const glow = new THREE.Mesh(this.geometry, this.glow);
        glow.scale.set(radius * WARNING_BEAM.glow, length, radius * WARNING_BEAM.glow);
        core.renderOrder = glow.renderOrder = 3;
        this.view.add(glow, core);
        // (Its length along y: turned from up to from→to, its middle halfway.)
        this.view.position.copy(from).add(to).multiplyScalar(0.5);
        this.view.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
        this.paint(WARNING_BEAM.safe);
    }

    public safe(): void { this.state = 'safe'; }
    /** About to fire: `k` 0 (just started warning) to 1 (firing now). */
    public warn(k: number): void { this.state = 'warn'; this.level = THREE.MathUtils.clamp(k, 0, 1); }
    public fire(): void { this.state = 'fire'; }

    public update(delta: number): void {
        this.clock += delta;
        if (this.state === 'fire') { this.paint(WARNING_BEAM.fire); return; }
        if (this.state === 'safe') { this.paint(WARNING_BEAM.safe, this.green); return; }
        // (A blink, quickening as it nears firing.)
        const [slow, fast] = WARNING_BEAM.blink;
        const on = Math.sin(this.clock * Math.PI * 2 * THREE.MathUtils.lerp(slow, fast, this.level)) > 0;
        this.paint(on ? WARNING_BEAM.warnHigh : WARNING_BEAM.warnLow);
    }

    public dispose(): void {
        this.geometry.dispose();
        this.core.dispose();
        this.glow.dispose();
        this.view.removeFromParent();
    }

    private paint(opacity: number, color = this.red): void {
        this.core.color.copy(color);
        this.glow.color.copy(color);
        this.core.opacity = opacity;
        this.glow.opacity = opacity * 0.35;
    }
}
