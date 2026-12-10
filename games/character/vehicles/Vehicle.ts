// Vehicle.ts: a vehicle in the scene and its rider. The model (assets/models/vehicles/<model>.glb) fitted to its
// `height`, turned so its front is +z and stood on the ground, inside `view` (the game moves and turns `view`). A rider
// sits in it as in Mow: the pack's sitting clip (setSeated), the hips on the seat (measured on the pose each frame, so
// every pack sits the same) and the hands on the wheel (the HoldLayer's 'seat' pose). Its wheels roll with the distance
// it moves (roll()): wheel nodes of its own; a race car's, split off its one mesh by their `_wheel` vertex ids (the race
// game's cars: games/race/tools/build-cars.mjs), the front pair steering; or, for a model whose tyres are one mesh
// (Mow's lawn tractor), four built in their place (Mow's TractorRide.buildWheels()). The Tool Studio and the gym both use it.
//
//   const vehicle = await Vehicle.create(def);
//   scene.add(vehicle.view);
//   vehicle.seat(character);              // each frame, before character.update(): hips on the seat
//   vehicle.roll(metres);                 // each frame it moved (forward +)
//   vehicle.steer(radians); vehicle.suspend(front, rear);   // a bike's bars and springs (its named parts)
//   vehicle.breakApart(velocity) ... vehicle.stepDebris(delta, ground) ... vehicle.rebuild();
//   vehicle.unseat(character);

import * as THREE from 'three';
import { loader } from '../packs/runtime';
import type { CharacterInstance } from '../packs/types';
import type { VehicleDef, VehiclePoint } from './VehicleTypes';

const urls = import.meta.glob<string>('../assets/models/vehicles/*.glb', { query: '?url', import: 'default' });
const sources = new Map<string, Promise<THREE.Object3D>>();
/** Built wheels this much bigger than the tyres they stand in for (the old tyre doesn't show through). */
const WHEEL_GROW = 1.08;

function source(model: string): Promise<THREE.Object3D> {
    let loaded = sources.get(model);
    if (!loaded) {
        const url = urls[`../assets/models/vehicles/${model}.glb`];
        if (!url) throw new Error(`Vehicle model missing: assets/models/vehicles/${model}.glb`);
        loaded = url().then(async (href) => {
            const scene = (await loader.loadAsync(href)).scene;
            scene.traverse((child) => {
                if (child instanceof THREE.Mesh) { child.castShadow = true; child.receiveShadow = true; }
            });
            return scene;
        });
        sources.set(model, loaded);
    }
    return loaded;
}

/** The vehicle models there are (the Tool Studio's list). */
export const VEHICLE_MODELS: readonly string[] = Object.keys(urls).map((path) => path.replace(/^.*\/(.+)\.glb$/, '$1')).sort();

/** The character's hips bone (found once). */
const hipsBones = new WeakMap<CharacterInstance, THREE.Object3D | null>();
function hipsBone(character: CharacterInstance): THREE.Object3D | null {
    let bone = hipsBones.get(character);
    if (bone === undefined) {
        bone = null;
        character.root.traverse((child) => { if (!bone && /(^|[:_])hips$/i.test(child.name)) bone = child; });
        hipsBones.set(character, bone);
    }
    return bone;
}

export class Vehicle {
    /** Moved and turned by the game (its rotation.y the heading). */
    public readonly view = new THREE.Group();
    /** The fitted model (its own scale and turn). */
    public readonly model: THREE.Object3D;
    /** Its footprint, fitted: half its width (x) and length (z), its height. */
    public readonly half = new THREE.Vector3();
    private readonly wheels: THREE.Object3D[] = [];
    /** A race car's wheels that steer (its front pair: the model's +z ones, or -z turned round), each on its own y. */
    private readonly frontWheels: THREE.Object3D[] = [];
    private readonly rearWheels: THREE.Object3D[] = [];
    /** The named moving parts (a bike's): the steering head, the fork's slider, the swingarm; their rest poses. */
    private readonly steerPivot?: THREE.Object3D;
    private readonly slider?: THREE.Object3D;
    private readonly swingarm?: THREE.Object3D;
    private readonly rest = new Map<THREE.Object3D, { parent: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion }>();
    /** The steering head's rest pose in the vehicle's frame (the hands follow it). */
    private readonly pivotRest = new THREE.Matrix4();
    /** The swingarm's length (its pivot to the back axle, model units). */
    private armLength = 0.5;
    /** The wheels' radius in the model's own units (scaled by the fit). */
    private wheelRadius = 0.3;
    /** A mower's blade (its def's `blade`): Mow's circular saw, spinning flat just over the ground. */
    private blade?: THREE.Group;

    private constructor(public def: VehicleDef, model: THREE.Object3D) {
        this.model = model;
        this.view.name = `Vehicle:${def.id}`;
        this.view.add(model);
        this.findWheels();
        this.steerPivot = model.getObjectByName('SteerPivot');
        this.slider = model.getObjectByName('ForkSlider');
        this.swingarm = model.getObjectByName('Swingarm');
        const back = model.getObjectByName('WheelBack');
        if (back && this.swingarm) this.armLength = Math.max(0.1, back.position.length());
        // (Everything that can move or fly off: its place to go back to.)
        model.traverse((child) => {
            if (child !== model && child.parent && /^(Wheel|SteerPivot|ForkSlider|Swingarm|Part_|Body$)/.test(child.name)) {
                this.rest.set(child, { parent: child.parent, position: child.position.clone(), quaternion: child.quaternion.clone() });
            }
        });
        this.fit();
    }

    /**
     * Its blade placed (its def's, which the studio edits) and spun while `running`: fast while it cuts (`spin` 1),
     * slower idling (0); still when parked. Made the first time it's wanted; gone when the def has none.
     */
    public updateBlade(delta: number, running: boolean, spin = 0): void {
        const def = this.def.blade;
        if (!def) { if (this.blade) { disposeBlade(this.blade); this.blade = undefined; } return; }
        if (!this.blade || this.blade.userData.radius !== def.radius) {
            if (this.blade) disposeBlade(this.blade);
            this.blade = sawBlade(def.radius);
            this.view.add(this.blade);
        }
        this.blade.position.set(def.x, def.y, def.z);
        const saw = this.blade.getObjectByName('Saw')!;
        if (running) saw.rotation.y -= (9 + 17 * THREE.MathUtils.clamp(spin, 0, 1)) * delta;
    }

    public static async create(def: VehicleDef): Promise<Vehicle> {
        return new Vehicle(def, (await source(def.model)).clone(true));
    }

    /** Fits the model again (after its height or turn changed: the studio). */
    public fit(def: VehicleDef = this.def): void {
        this.def = def;
        const model = this.model;
        model.position.set(0, 0, 0);
        model.rotation.set(0, def.rotationY, 0);
        model.scale.setScalar(1);
        model.updateMatrixWorld(true);
        const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        if (size.y > 1e-4) model.scale.setScalar(def.height / size.y);
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const centre = box.getCenter(new THREE.Vector3());
        model.position.set(-centre.x, -box.min.y, -centre.z);
        box.translate(model.position);
        this.half.set(Math.max(-box.min.x, box.max.x), box.max.y, Math.max(-box.min.z, box.max.z));
        if (this.steerPivot) {
            const rest = this.rest.get(this.steerPivot);
            if (rest) this.steerPivot.quaternion.copy(rest.quaternion);
            this.view.updateMatrixWorld(true);
            this.pivotRest.copy(this.view.matrixWorld).invert().multiply(this.steerPivot.matrixWorld);
        }
    }

    /** Has a bike's parts: bars that steer, springs. */
    public get steers(): boolean { return !!this.steerPivot; }

    private readonly turn = new THREE.Quaternion();
    private readonly yAxis = new THREE.Vector3(0, 1, 0);
    private readonly xAxis = new THREE.Vector3(1, 0, 0);
    /** The bars and front wheel turned (radians, + left) on the steering head's own axis; a car's front wheels. */
    public steer(angle: number): void {
        const pivot = this.steerPivot;
        const rest = pivot && this.rest.get(pivot);
        if (!pivot || !rest) {
            // (Turned round (its front the model's -z): the other pair, the other way.)
            const front = Math.cos(this.def.rotationY) >= 0;
            for (const wheel of front ? this.frontWheels : this.rearWheels) wheel.rotation.y = front ? angle : -angle;
            for (const wheel of front ? this.rearWheels : this.frontWheels) wheel.rotation.y = 0;
            return;
        }
        pivot.quaternion.copy(rest.quaternion).multiply(this.turn.setFromAxisAngle(this.yAxis, angle));
    }

    /** The springs compressed (m, 0 at rest): the fork's slider up its tubes, the swingarm swung up. */
    public suspend(front: number, rear: number): void {
        const slider = this.slider && this.rest.get(this.slider);
        if (this.slider && slider) this.slider.position.copy(slider.position).addScaledVector(this.yAxis, front / this.model.scale.x);
        const arm = this.swingarm && this.rest.get(this.swingarm);
        // (The back of the arm (its -z end) up: + on its x, by the travel over its length.)
        if (this.swingarm && arm) {
            this.swingarm.quaternion.copy(arm.quaternion).multiply(this.turn.setFromAxisAngle(this.xAxis, rear / (this.armLength * this.model.scale.x)));
        }
    }

    // ------------------------------------------------------------ crashing: the parts fly off, then go back

    private debris: { part: THREE.Object3D; velocity: THREE.Vector3; spin: THREE.Vector3; radius: number }[] = [];
    public get broken(): boolean { return this.debris.length > 0; }

    /**
     * Its parts (Part_*, the wheels, the fork, the swingarm, the body) thrown off into the scene with `velocity` (the
     * vehicle's, m/s) and some scatter. stepDebris() moves them; rebuild() puts them back.
     */
    public breakApart(velocity: THREE.Vector3): void {
        if (this.broken) return;
        const scene = this.view.parent;
        if (!scene) return;
        this.view.updateMatrixWorld(true);
        const centre = this.view.getWorldPosition(new THREE.Vector3());
        // (Deepest first: a wheel off its fork before the fork goes.)
        const parts = [...this.rest.keys()].filter((part) => /^(Wheel(Front|Back)$|SteerPivot|Swingarm|Part_|Body$)/.test(part.name))
            .sort((a, b) => depth(b) - depth(a));
        for (const part of parts) {
            scene.attach(part);
            const at = part.getWorldPosition(new THREE.Vector3());
            const out = at.clone().sub(centre).setY(0.4).normalize();
            const kick = new THREE.Vector3((Math.random() - 0.5) * 3, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 3).addScaledVector(out, 2);
            const size = new THREE.Box3().setFromObject(part).getSize(new THREE.Vector3());
            this.debris.push({
                part, velocity: velocity.clone().multiplyScalar(0.7).add(kick),
                spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12),
                radius: Math.max(0.05, Math.min(size.x, size.y, size.z) / 2),
            });
        }
    }

    /** The flying parts: gravity, a bounce on `ground(x, z, aboveY)`, tumbling to a stop. */
    public stepDebris(delta: number, ground: (x: number, z: number, maxY: number) => number): void {
        for (const piece of this.debris) {
            const { part, velocity, spin, radius } = piece;
            velocity.y -= 20 * delta;
            part.position.addScaledVector(velocity, delta);
            part.rotation.x += spin.x * delta;
            part.rotation.y += spin.y * delta;
            part.rotation.z += spin.z * delta;
            const floor = ground(part.position.x, part.position.z, part.position.y + 0.5) + radius;
            if (part.position.y < floor) {
                part.position.y = floor;
                if (velocity.y < 0) velocity.y *= -0.3;
                velocity.x *= 0.7;
                velocity.z *= 0.7;
                spin.multiplyScalar(0.6);
            }
        }
    }

    /** Back together (where `view` is now). */
    public rebuild(): void {
        for (const { part } of this.debris.reverse()) {
            const rest = this.rest.get(part);
            if (!rest) continue;
            rest.parent.add(part);
            part.position.copy(rest.position);
            part.quaternion.copy(rest.quaternion);
            part.scale.setScalar(1);
        }
        this.debris = [];
        this.steer(0);
        this.suspend(0, 0);
    }

    // ------------------------------------------------------------ wheels

    /** Its own wheel nodes (named wheel), else a race car's split off its mesh, else four built in place of a merged tyre mesh. */
    private findWheels(): void {
        this.model.traverse((child) => { if (/wheel/i.test(child.name) && !(child instanceof THREE.Mesh && child.parent && /wheel/i.test(child.parent.name))) this.wheels.push(child); });
        if (this.wheels.length) {
            const box = new THREE.Box3().setFromObject(this.wheels[0]);
            this.wheelRadius = Math.max(0.05, box.getSize(new THREE.Vector3()).y / 2);
            return;
        }
        if (this.splitWheels()) return;
        this.buildWheels();
    }

    /**
     * A race car's wheels (its mesh's `_wheel` vertex ids: 0 the body, 1, 2 ... a wheel each, tyre and rim): each wheel's
     * faces made a mesh of their own, on a pivot at the middle of its points (its hub) that rolls on x and, the front
     * pair, steers on y; the body keeps the rest. False when the model has none.
     */
    private splitWheels(): boolean {
        const model = this.model;
        const meshes: THREE.Mesh[] = [];
        model.traverse((child) => { if (child instanceof THREE.Mesh && child.geometry.getAttribute('_wheel')) meshes.push(child); });
        if (!meshes.length) return false;
        model.updateMatrixWorld(true);
        const toModel = new THREE.Matrix4();
        const point = new THREE.Vector3();
        const hubs: { pivot: THREE.Object3D; z: number }[] = [];
        let radii = 0;
        for (const mesh of meshes) {
            const geometry = mesh.geometry;
            const wheel = geometry.getAttribute('_wheel');
            const position = geometry.getAttribute('position');
            const index = geometry.index;
            const count = index ? index.count : position.count;
            const at = (i: number) => (index ? index.getX(i) : i);
            // (Each face's wheel: its first corner's.)
            const faces = new Map<number, number[]>();
            for (let i = 0; i + 2 < count; i += 3) {
                const id = Math.round(wheel.getX(at(i)));
                let list = faces.get(id);
                if (!list) faces.set(id, list = []);
                list.push(at(i), at(i + 1), at(i + 2));
            }
            if (faces.size < 2) continue;
            const part = (indices: number[]) => {
                const piece = new THREE.BufferGeometry();
                for (const [name, attribute] of Object.entries(geometry.attributes)) piece.setAttribute(name, attribute);
                piece.setIndex(indices);
                piece.computeBoundingBox();
                piece.computeBoundingSphere();
                return piece;
            };
            toModel.copy(model.matrixWorld).invert().multiply(mesh.matrixWorld);
            for (const [id, indices] of faces) {
                if (id === 0) continue;
                const box = new THREE.Box3();
                for (const i of indices) box.expandByPoint(point.fromBufferAttribute(position, i));
                const pivot = new THREE.Group();
                pivot.name = `Wheel${id}`;
                // (Rolled on its axle, then steered: y outside x.)
                pivot.rotation.order = 'YXZ';
                box.getCenter(pivot.position);
                const piece = new THREE.Mesh(part(indices), mesh.material);
                piece.name = `Wheel${id}Mesh`;
                piece.position.copy(pivot.position).negate();
                piece.castShadow = true;
                piece.receiveShadow = true;
                pivot.add(piece);
                mesh.add(pivot);
                this.wheels.push(pivot);
                const inModel = box.clone().applyMatrix4(toModel);
                radii += inModel.getSize(point).y / 2;
                hubs.push({ pivot, z: inModel.getCenter(point).z });
            }
            mesh.geometry = part(faces.get(0) ?? []);
        }
        if (!this.wheels.length) return false;
        this.wheelRadius = Math.max(0.05, radii / this.wheels.length);
        const middle = hubs.reduce((sum, hub) => sum + hub.z, 0) / hubs.length;
        for (const hub of hubs) (hub.z > middle ? this.frontWheels : this.rearWheels).push(hub.pivot);
        return true;
    }

    /**
     * Replaces a merged tyre mesh (the biggest mesh in a tyre material) with four spinning wheels: its vertices split by
     * corner (front / back, left / right), each corner's box gives a wheel's centre, radius and width, a little bigger so
     * the old tyre doesn't show through. Each wheel: a faceted tyre, a light hub and a bar across the hub, so the turn
     * shows. Children of the model (its scale and turn).
     */
    private buildWheels(): void {
        const model = this.model;
        model.updateMatrixWorld(true);
        let tyres: THREE.Mesh | undefined;
        let most = 0;
        model.traverse((child) => {
            if (!(child instanceof THREE.Mesh)) return;
            const material = Array.isArray(child.material) ? child.material[0] : child.material;
            const count = child.geometry.getAttribute('position')?.count ?? 0;
            if (/tire|tyre|wheel/i.test(material?.name ?? '') && count > most) { most = count; tyres = child; }
        });
        if (!tyres) return;
        const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(tyres.matrixWorld);
        const position = tyres.geometry.getAttribute('position');
        const points: THREE.Vector3[] = [];
        const all = new THREE.Box3();
        for (let i = 0; i < position.count; i++) {
            const point = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toModel);
            points.push(point);
            all.expandByPoint(point);
        }
        const centre = all.getCenter(new THREE.Vector3());
        const corners = [0, 1, 2, 3].map(() => new THREE.Box3());
        for (const point of points) corners[(point.x > centre.x ? 1 : 0) + (point.z > centre.z ? 2 : 0)].expandByPoint(point);
        tyres.visible = false;
        const tyreMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.9, flatShading: true });
        const hubMaterial = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.6, flatShading: true });
        let radii = 0;
        for (const box of corners) {
            if (box.isEmpty()) continue;
            const size = box.getSize(new THREE.Vector3());
            const radius = (Math.max(size.y, size.z) / 2) * WHEEL_GROW;
            const width = size.x * WHEEL_GROW;
            const wheel = new THREE.Group();
            wheel.name = 'BuiltWheel';
            box.getCenter(wheel.position);
            const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), tyreMaterial);
            tyre.rotation.z = Math.PI / 2;
            const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width * 1.06, 10), hubMaterial);
            hub.rotation.z = Math.PI / 2;
            const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 1.1, radius * 0.16, radius * 0.8), tyreMaterial);
            for (const mesh of [tyre, hub, bar]) mesh.castShadow = true;
            wheel.add(tyre, hub, bar);
            model.add(wheel);
            this.wheels.push(wheel);
            radii += radius;
        }
        if (this.wheels.length) this.wheelRadius = radii / this.wheels.length;
    }

    /** Rolls the wheels `distance` metres (forward +, backward -). */
    public roll(distance: number): void {
        if (!this.wheels.length || distance === 0) return;
        // (The model's units are scaled by the fit; turned round, its forward is its -z.)
        const turn = distance / (this.wheelRadius * this.model.scale.x) * (Math.cos(this.def.rotationY) >= 0 ? 1 : -1);
        for (const wheel of this.wheels) wheel.rotation.x += turn;
    }

    // ------------------------------------------------------------ the rider

    /** A point of its frame (`mirror`: the right side's) in the world. */
    public world(point: VehiclePoint, out: THREE.Vector3, mirror = false): THREE.Vector3 {
        this.view.updateWorldMatrix(true, false);
        return out.set(mirror ? -point.x : point.x, point.y, point.z).applyMatrix4(this.view.matrixWorld);
    }

    private readonly pose: { kind: 'seat'; left: THREE.Vector3; right: THREE.Vector3; leftFoot?: THREE.Vector3; rightFoot?: THREE.Vector3 } =
        { kind: 'seat', left: new THREE.Vector3(), right: new THREE.Vector3() };
    private readonly hips = new THREE.Vector3();
    private readonly grip = new THREE.Matrix4();

    /** A hand on the bars: its point in the vehicle's frame carried round with the steering head (turned, sprung). */
    private hand(point: VehiclePoint, out: THREE.Vector3, mirror: boolean): THREE.Vector3 {
        const pivot = this.steerPivot;
        if (!pivot) return this.world(point, out, mirror);
        pivot.updateWorldMatrix(true, false);
        this.grip.copy(pivot.matrixWorld).multiply(this.pivotRestInverse);
        return out.set(mirror ? -point.x : point.x, point.y, point.z).applyMatrix4(this.grip);
    }
    private get pivotRestInverse(): THREE.Matrix4 { return this.pivotRestInv.copy(this.pivotRest).invert(); }
    private readonly pivotRestInv = new THREE.Matrix4();

    /**
     * The rider in the seat: the sitting clip, their root placed and turned with the vehicle so the hips (as the last
     * frame's pose has them) land on the seat, and the hands reaching for the wheel. Call each frame before
     * character.update().
     */
    public seat(character: CharacterInstance): void {
        const { def, view } = this;
        const root = character.root;
        character.setSeated(true);
        // Where the hips are from the root, in the pose (sitting lowers and moves them).
        const bone = hipsBone(character);
        root.updateWorldMatrix(true, true);
        if (bone) root.worldToLocal(bone.getWorldPosition(this.hips));
        else this.hips.set(0, character.metrics.height * 0.3, 0);
        this.hips.x = 0;
        root.quaternion.copy(view.quaternion);
        this.world(def.seat, root.position).sub(this.hips.multiply(root.scale).applyQuaternion(view.quaternion));
        this.hand(def.hands, this.pose.left, false);
        this.hand(def.hands, this.pose.right, true);
        // (On its pegs, a bike's; else the sitting clip's legs.)
        if (def.feet) {
            this.world(def.feet, this.pose.leftFoot ??= new THREE.Vector3());
            this.world(def.feet, this.pose.rightFoot ??= new THREE.Vector3(), true);
        } else this.pose.leftFoot = this.pose.rightFoot = undefined;
        character.setHold(this.pose);
    }

    public unseat(character: CharacterInstance): void {
        character.setSeated(false);
        // (Upright again, facing its way: the seat gave it the vehicle's lean and pitch, and the game only sets its turn.)
        character.root.rotation.set(0, this.view.rotation.y, 0, 'XYZ');
        character.setHold({ kind: 'none' });
    }

    public dispose(): void {
        if (this.broken) this.rebuild();
        if (this.blade) disposeBlade(this.blade);
        this.view.removeFromParent();
    }
}

/**
 * Mow's circular saw (games/mow MowerBlades.ts): a disc of `radius` with big rounded teeth (clearly a saw, never sharp),
 * a dark hub and a coloured ring, flat, over a faint disc where it sweeps. 'Saw' spins.
 */
function sawBlade(radius: number): THREE.Group {
    const shape = new THREE.Shape();
    const teeth = 12;
    const steps = teeth * 12;
    for (let i = 0; i <= steps; i++) {
        const angle = i / steps * Math.PI * 2;
        const t = (i % 12) / 12;
        // (A tooth: up quickly, then down slowly, rounded at the top and the gullet.)
        const bump = t < 0.3 ? Math.sin(t / 0.3 * Math.PI / 2) : Math.cos((t - 0.3) / 0.7 * Math.PI / 2) ** 2;
        const r = radius * (1 - 0.16 + 0.16 * bump);
        if (i === 0) shape.moveTo(Math.cos(angle) * r, Math.sin(angle) * r); else shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    const disc = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false, curveSegments: 1 });
    disc.rotateX(-Math.PI / 2);
    const group = new THREE.Group();
    group.name = 'Blade';
    group.userData.radius = radius;
    const saw = new THREE.Group();
    saw.name = 'Saw';
    saw.add(new THREE.Mesh(disc, new THREE.MeshStandardMaterial({ color: 0xd5dbe2, metalness: 0.6, roughness: 0.35 })));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, 0.06, 20), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6 }));
    hub.position.y = 0.02;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.32, 0.018, 6, 24), new THREE.MeshStandardMaterial({ color: 0xff8a2a, roughness: 0.5 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.04;
    saw.add(hub, ring);
    const sweep = new THREE.Mesh(new THREE.CircleGeometry(radius, 32), new THREE.MeshBasicMaterial({ color: 0xd5dbe2, transparent: true, opacity: 0.18, depthWrite: false }));
    sweep.rotation.x = -Math.PI / 2;
    sweep.position.y = -0.01;
    group.add(saw, sweep);
    return group;
}

function disposeBlade(blade: THREE.Group): void {
    blade.removeFromParent();
    blade.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
    });
}

const depth = (object: THREE.Object3D): number => { let n = 0; for (let o = object.parent; o; o = o.parent) n++; return n; };
