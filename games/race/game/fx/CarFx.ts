// CarFx.ts
//
// The cars' effects on the road, in the map's colours (MapStyles' fx):
//
//  - WheelTrails: a light trail behind each back wheel of the player's car, flat on the road, following the way it
//    steered (a history of where it was across the road), fading to nothing. Faint all the time; boosting (nitro, a pad,
//    a wind tunnel) they turn the nitro's colour, wider, longer and brighter: the turbo. A glow at each exhaust then too.
//  - SkidMarks: marks left on the road by a car's back wheels while it slides (a bend taken hard, a quick swerve, a knock):
//    any car's. Quads in one buffer, the oldest written over; fading out.
//  - SpeedLines: streaks rushing past the camera, round the edges of the view, while boosting.

import * as THREE from 'three';
import type { Sample, TrackGenerator } from '../track/TrackGenerator';
import type { FxLook } from '../track/MapStyles';

/**
 * The effects (units, seconds): each on or off; the back wheels (how far back from the car's middle, how far apart from
 * it, how high over the road the trails are). The trails: width, length, brightness, plain and boosting; how quickly they
 * change. The exhaust glows' size. Skids: from how hard a bend (lateral push over grip), a swerve (steering speed), a
 * knock (sliding speed); a mark's width, life, strength. Speed lines: how many, how fast, how long, how wide, how far
 * from the middle of the view (in and out).
 */
export const CAR_FX = {
    trails: true, wheelBack: 1.15, wheelApart: 0.66, trailLift: 0.06,
    trailWidth: 0.14, trailLength: 5, trailAlpha: 0.5, nitroWidth: 0.42, nitroLength: 17, nitroAlpha: 1, boostEase: 5,
    flames: true, flameSize: 1.3,
    skids: true, skidFrom: 30, steerSkid: 9, slideSkid: 2, skidWidth: 0.24, skidLife: 3.5, skidAlpha: 0.55,
    speedLines: true, lineCount: 70, lineSpeed: 110, lineLength: 7, lineWidth: 0.045, lineInner: 2.6, lineOuter: 7.5,
};

const tmp: Sample = { pos: new THREE.Vector3(), ahead: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), turn: 0, kind: 'road' };

/** A soft round glow (white, tinted). */
function glowTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const g = canvas.getContext('2d')!;
    const glow = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, 'rgba(255,255,255,1)');
    glow.addColorStop(0.3, 'rgba(255,255,255,0.55)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 64, 64);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

/** A mesh of quads whose corners are written each frame: positions and colours (with alpha). */
function quads(count: number, material: THREE.Material): { mesh: THREE.Mesh; position: THREE.BufferAttribute; color: THREE.BufferAttribute } {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.BufferAttribute(new Float32Array(count * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const color = new THREE.BufferAttribute(new Float32Array(count * 4 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const index: number[] = [];
    for (let k = 0; k < count; k++) index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2);
    geometry.setAttribute('position', position);
    geometry.setAttribute('color', color);
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return { mesh, position, color };
}

const additive = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

/** Where a back wheel is on the road: `side` -1 left, 1 right; `lift` over the road; into `out`, the road's frame there in `tmp`. */
function wheelAt(track: TrackGenerator, s: number, across: number, side: number, lift: number, out: THREE.Vector3): Sample {
    track.at(s - CAR_FX.wheelBack, tmp);
    out.copy(tmp.pos).addScaledVector(tmp.right, across + side * CAR_FX.wheelApart).addScaledVector(tmp.up, lift);
    return tmp;
}

export class WheelTrails {
    public readonly group = new THREE.Group();
    private static readonly rows = 28;
    private readonly ribbon = quads(WheelTrails.rows * 2, additive());
    private readonly glow = glowTexture();
    private readonly flames: THREE.Sprite[] = [];
    private readonly history: { s: number; across: number }[] = [];
    private readonly plain = new THREE.Color();
    private readonly nitro = new THREE.Color();
    private readonly mixed = new THREE.Color();
    private boost = 0;
    private time = 0;

    public constructor(car: THREE.Object3D) {
        this.group.add(this.ribbon.mesh);
        // (The exhaust glows: at the car's back (+z in its space), either side.)
        for (const side of [-1, 1]) {
            const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
            flame.position.set(side * 0.5, 0.45, 1.75);
            flame.visible = false;
            car.add(flame);
            this.flames.push(flame);
        }
    }

    public setLook(fx: FxLook): void {
        this.plain.setHex(fx.trail);
        this.nitro.setHex(fx.nitro);
        for (const flame of this.flames) (flame.material as THREE.SpriteMaterial).color.setHex(fx.nitro);
    }

    /** Back to nothing (a new race, a jump). */
    public clear(): void {
        this.history.length = 0;
    }

    /** Each frame: the car's place (along, across), boosting or not, floating so high (a wind tunnel). */
    public update(track: TrackGenerator, s: number, across: number, boosting: boolean, float: number, dt: number): void {
        this.time += dt;
        this.boost += ((boosting ? 1 : 0) - this.boost) * (1 - Math.exp(-CAR_FX.boostEase * dt));
        const last = this.history[this.history.length - 1];
        if (last && (s < last.s - 2 || s > last.s + 40)) this.history.length = 0;
        this.history.push({ s, across });
        const b = this.boost;
        const length = CAR_FX.trailLength + (CAR_FX.nitroLength - CAR_FX.trailLength) * b;
        while (this.history.length > 2 && this.history[1].s < s - CAR_FX.wheelBack - length - 2) this.history.shift();
        this.ribbon.mesh.visible = CAR_FX.trails;
        for (const flame of this.flames) {
            flame.visible = CAR_FX.flames && b > 0.05;
            flame.scale.setScalar(CAR_FX.flameSize * b * (0.8 + Math.random() * 0.4));
            (flame.material as THREE.SpriteMaterial).opacity = Math.min(1, b * 1.4);
        }
        if (!CAR_FX.trails) return;
        const width = CAR_FX.trailWidth + (CAR_FX.nitroWidth - CAR_FX.trailWidth) * b;
        const alpha = CAR_FX.trailAlpha + (CAR_FX.nitroAlpha - CAR_FX.trailAlpha) * b;
        this.mixed.copy(this.plain).lerp(this.nitro, b);
        const rows = WheelTrails.rows;
        const position = this.ribbon.position;
        const color = this.ribbon.color;
        const centre = new THREE.Vector3();
        let quad = 0;
        for (const side of [-1, 1]) {
            let prevL: THREE.Vector3 | null = null;
            let prevR: THREE.Vector3 | null = null;
            let prevA = 0;
            for (let i = 0; i <= rows; i++) {
                const t = i / rows;
                const at = s - length * t;
                const frame = wheelAt(track, at, this.acrossAt(at), side, CAR_FX.trailLift + float * (1 - t), centre);
                // (Narrowing and fading to its tail; a flicker boosting.)
                const w = (width / 2) * (1 - t * 0.75);
                const l = centre.clone().addScaledVector(frame.right, -w);
                const r = centre.clone().addScaledVector(frame.right, w);
                const a = alpha * (1 - t) * (1 - t) * (b > 0.05 ? 0.85 + Math.sin(this.time * 50 + i) * 0.15 : 1);
                if (prevL && prevR) {
                    const v = quad * 4;
                    position.setXYZ(v, prevL.x, prevL.y, prevL.z);
                    position.setXYZ(v + 1, prevR.x, prevR.y, prevR.z);
                    position.setXYZ(v + 2, l.x, l.y, l.z);
                    position.setXYZ(v + 3, r.x, r.y, r.z);
                    for (const [k, value] of [[0, prevA], [1, prevA], [2, a], [3, a]] as const) color.setXYZW(v + k, this.mixed.r * value, this.mixed.g * value, this.mixed.b * value, value);
                    quad++;
                }
                prevL = l;
                prevR = r;
                prevA = a;
            }
        }
        position.needsUpdate = true;
        color.needsUpdate = true;
    }

    /** Where across the road the car was when it was at `s` (its history, between entries). */
    private acrossAt(s: number): number {
        const history = this.history;
        for (let k = history.length - 1; k > 0; k--) {
            const a = history[k - 1];
            const b = history[k];
            if (a.s <= s) return a.across + ((b.across - a.across) * (s - a.s)) / Math.max(1e-4, b.s - a.s);
        }
        return history[0]?.across ?? 0;
    }

    public dispose(): void {
        this.ribbon.mesh.geometry.dispose();
        (this.ribbon.mesh.material as THREE.Material).dispose();
        for (const flame of this.flames) {
            flame.removeFromParent();
            flame.material.dispose();
        }
        this.glow.dispose();
        this.group.removeFromParent();
    }
}

export class SkidMarks {
    private static readonly max = 900;
    private readonly material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    private readonly marks = quads(SkidMarks.max, this.material);
    public readonly mesh = this.marks.mesh;
    private readonly ages = new Float32Array(SkidMarks.max).fill(Infinity);
    private readonly strength = new Float32Array(SkidMarks.max);
    private readonly color = new THREE.Color();
    private next = 0;
    /** Each car's back wheels where they last left a mark (their edges), by the car. */
    private readonly last = new Map<object, ({ a: THREE.Vector3; b: THREE.Vector3 } | null)[]>();

    public setLook(fx: FxLook): void {
        this.color.setHex(fx.skid);
        this.material.blending = fx.skidGlow ? THREE.AdditiveBlending : THREE.NormalBlending;
        this.material.needsUpdate = true;
    }

    /** A car (`key`) at `s`, `across`, sliding this much (0: not: its marks end; 1: hard). */
    public mark(key: object, track: TrackGenerator, s: number, across: number, amount: number): void {
        if (!CAR_FX.skids || amount <= 0) {
            this.last.delete(key);
            return;
        }
        const wheels = this.last.get(key) ?? [null, null];
        this.last.set(key, wheels);
        const centre = new THREE.Vector3();
        [-1, 1].forEach((side, k) => {
            const frame = wheelAt(track, s, across, side, 0.03, centre);
            if (frame.kind === 'tube') {
                wheels[k] = null;
                return;
            }
            const half = CAR_FX.skidWidth / 2;
            const edges = { a: centre.clone().addScaledVector(frame.right, -half), b: centre.clone().addScaledVector(frame.right, half) };
            const before = wheels[k];
            if (!before) {
                wheels[k] = edges;
                return;
            }
            const gap = before.a.distanceTo(edges.a);
            if (gap < 0.35) return;
            if (gap > 6) {
                wheels[k] = edges;
                return;
            }
            const q = this.next;
            this.next = (this.next + 1) % SkidMarks.max;
            const v = q * 4;
            const position = this.marks.position;
            position.setXYZ(v, before.a.x, before.a.y, before.a.z);
            position.setXYZ(v + 1, before.b.x, before.b.y, before.b.z);
            position.setXYZ(v + 2, edges.a.x, edges.a.y, edges.a.z);
            position.setXYZ(v + 3, edges.b.x, edges.b.y, edges.b.z);
            position.needsUpdate = true;
            this.ages[q] = 0;
            this.strength[q] = Math.min(1, amount);
            wheels[k] = edges;
        });
    }

    /** Each frame: the marks fading as they age. */
    public update(dt: number): void {
        const color = this.marks.color;
        const life = CAR_FX.skidLife;
        for (let q = 0; q < SkidMarks.max; q++) {
            if (this.ages[q] === Infinity) continue;
            this.ages[q] += dt;
            const t = this.ages[q] / life;
            const a = t >= 1 ? 0 : CAR_FX.skidAlpha * this.strength[q] * (1 - t);
            if (t >= 1) this.ages[q] = Infinity;
            for (let k = 0; k < 4; k++) color.setXYZW(q * 4 + k, this.color.r, this.color.g, this.color.b, a);
        }
        color.needsUpdate = true;
    }

    /** Every mark gone (a new race). */
    public clear(): void {
        this.ages.fill(Infinity);
        this.marks.color.array.fill(0);
        this.marks.color.needsUpdate = true;
        this.last.clear();
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        this.material.dispose();
        this.mesh.removeFromParent();
    }
}

export class SpeedLines {
    public readonly group = new THREE.Group();
    private readonly lines = quads(200, additive());
    private readonly data: { angle: number; radius: number; z: number; length: number }[] = [];
    private readonly color = new THREE.Color();
    private rush = 0;

    public constructor() {
        this.group.add(this.lines.mesh);
        this.lines.mesh.renderOrder = 6;
        (this.lines.mesh.material as THREE.MeshBasicMaterial).fog = false;
    }

    public setLook(fx: FxLook): void {
        this.color.setHex(fx.lines);
    }

    private spawn(line: { angle: number; radius: number; z: number; length: number }, anywhere: boolean): void {
        line.angle = Math.random() * Math.PI * 2;
        line.radius = CAR_FX.lineInner + Math.random() * (CAR_FX.lineOuter - CAR_FX.lineInner);
        line.z = anywhere ? -Math.random() * 70 : -60 - Math.random() * 15;
        line.length = CAR_FX.lineLength * (0.6 + Math.random() * 0.8);
    }

    /** Each frame: on the camera, rushing past while `boosting` (eased in and out). */
    public update(camera: THREE.Camera, boosting: boolean, dt: number): void {
        this.rush += ((boosting && CAR_FX.speedLines ? 1 : 0) - this.rush) * (1 - Math.exp(-4 * dt));
        this.group.visible = this.rush > 0.01;
        if (!this.group.visible) return;
        this.group.position.copy(camera.position);
        this.group.quaternion.copy(camera.quaternion);
        const count = Math.min(200, Math.round(CAR_FX.lineCount));
        while (this.data.length < count) {
            const line = { angle: 0, radius: 0, z: 0, length: 0 };
            this.spawn(line, true);
            this.data.push(line);
        }
        const position = this.lines.position;
        const color = this.lines.color;
        for (let k = 0; k < 200; k++) {
            const v = k * 4;
            if (k >= count) {
                for (let c = 0; c < 4; c++) color.setXYZW(v + c, 0, 0, 0, 0);
                continue;
            }
            const line = this.data[k];
            line.z += CAR_FX.lineSpeed * dt;
            if (line.z > 0) this.spawn(line, false);
            const x = Math.cos(line.angle) * line.radius;
            const y = Math.sin(line.angle) * line.radius;
            const tx = -Math.sin(line.angle) * CAR_FX.lineWidth;
            const ty = Math.cos(line.angle) * CAR_FX.lineWidth;
            const head = line.z;
            const tail = line.z - line.length;
            position.setXYZ(v, x - tx, y - ty, head);
            position.setXYZ(v + 1, x + tx, y + ty, head);
            position.setXYZ(v + 2, x - tx, y - ty, tail);
            position.setXYZ(v + 3, x + tx, y + ty, tail);
            // (Faint far off, bright near, gone as it passes; its tail fading.)
            const a = this.rush * Math.min(1, (line.z + 70) / 25) * Math.min(1, -line.z / 3);
            const c = this.color;
            color.setXYZW(v, c.r * a, c.g * a, c.b * a, a);
            color.setXYZW(v + 1, c.r * a, c.g * a, c.b * a, a);
            for (const k2 of [2, 3]) color.setXYZW(v + k2, 0, 0, 0, 0);
        }
        position.needsUpdate = true;
        color.needsUpdate = true;
    }

    public dispose(): void {
        this.lines.mesh.geometry.dispose();
        (this.lines.mesh.material as THREE.Material).dispose();
        this.group.removeFromParent();
    }
}
