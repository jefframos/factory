// Ragdoll.ts: the character gone limp (a boulder, a trap, a bike crash): a humanoid ragdoll (core/three/physics:
// a capsule body per part, ball joints held to a person's range) in a Rapier world of the level's solids (its boxes, and
// its ramps, terrain and loops as meshes: RagdollWorld.setLevel). Until Rapier has loaded, or on a rig it can't build,
// the older Verlet point chain instead. Either way: step() each fixed step, render() before drawing, restore() after.

import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { HumanoidRagdoll } from '../../../core/three/physics/HumanoidRagdoll';
import type { Collider } from './Physics';

/** The ragdoll's feel (the debug panel's sliders). */
export const RAGDOLL = {
    /** Each part's mass (kg; all the same). */
    partMass: 6,
    /** Each joint's pull back to the pose it fell in (1/s2): 0 limp, more holds its shape. */
    stiffness: 250,
    /** Each joint's turning damped (1/s): more, the limbs stop flailing sooner. */
    jointDamping: 30,
    linearDamping: 0.4,
    angularDamping: 1.5,
    /** A random spin (rad/s) on top of the knock. */
    spin: 5,
    /** Its parts' thickness (x the usual). */
    thickness: 1.15,
    /** Its parts collide with each other (not the ones jointed together, nor ones already touching as it falls). */
    selfCollide: true,
    friction: 0.6,
    /** How fast the camera catches up with it (1/s). */
    cameraEase: 6,
};

/**
 * The Rapier world ragdolls fall in: the level's static boxes (refreshed each time one starts, so moved or added ones
 * count) and its surface meshes (as triangle meshes, built once each). One world, any number of ragdolls; stepped once
 * a fixed step whatever their number.
 */
export class RagdollWorld {
    private static world?: RAPIER.World;
    private static loading?: Promise<void>;
    private static level?: { boxes: () => readonly Collider[]; meshes: readonly THREE.Mesh[] };
    private static boxes: RAPIER.Collider[] = [];
    private static readonly meshes = new Set<THREE.Mesh>();
    private static readonly active = new Set<object>();
    private static stepped?: object;
    /** How far into the next fixed step the frame is drawn (0..1; the game's accumulator / step): ragdolls are drawn
     *  between their last two steps, as the player is. */
    public static alpha = 1;

    /** Loads Rapier (once; the ragdolls are Verlet until it's done). */
    public static init(): Promise<void> {
        this.loading ??= RAPIER.init().then(() => {
            this.world = new RAPIER.World({ x: 0, y: -20, z: 0 });
            // (More solver passes: a chain of joints with limits and motors holds together better.)
            this.world.integrationParameters.numSolverIterations = 8;
        }).catch((error) => { console.warn('Ragdoll: no Rapier, Verlet ragdolls', error); });
        return this.loading;
    }

    /** The level's solids: its static boxes (read when a ragdoll starts) and its surface meshes. */
    public static setLevel(boxes: () => readonly Collider[], meshes: readonly THREE.Mesh[]): void {
        this.level = { boxes, meshes };
        this.meshes.clear();
    }

    /** A ragdoll starting: the world (its boxes brought up to date when none was falling), or none (not loaded yet). */
    public static begin(owner: object): RAPIER.World | undefined {
        const world = this.world;
        if (!world) return undefined;
        if (!this.active.size) this.refresh(world);
        this.active.add(owner);
        return world;
    }

    public static end(owner: object): void {
        this.active.delete(owner);
        if (this.stepped === owner) this.stepped = undefined;
    }

    /** A step (by whichever ragdoll's turn it is: the first still falling), the world's. */
    public static step(owner: object, delta: number): void {
        const world = this.world;
        if (!world) return;
        if (!this.stepped || !this.active.has(this.stepped)) this.stepped = owner;
        if (this.stepped !== owner) return;
        world.timestep = Math.min(delta, 1 / 30);
        world.step();
    }

    private static refresh(world: RAPIER.World): void {
        for (const collider of this.boxes) world.removeCollider(collider, false);
        this.boxes = [];
        const boxes = this.level?.boxes() ?? [];
        // (No level given: a floor at 0.)
        const solids = boxes.length ? boxes : [{ min: new THREE.Vector3(-500, -1, -500), max: new THREE.Vector3(500, 0, 500) }];
        for (const { min, max } of solids) {
            const [hx, hy, hz] = [(max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2];
            if (hx <= 0 || hy <= 0 || hz <= 0) continue;
            this.boxes.push(world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz)
                .setTranslation(min.x + hx, min.y + hy, min.z + hz).setFriction(RAGDOLL.friction)));
        }
        for (const mesh of this.level?.meshes ?? []) {
            if (this.meshes.has(mesh)) continue;
            this.meshes.add(mesh);
            mesh.updateWorldMatrix(true, false);
            const position = mesh.geometry.getAttribute('position');
            const vertices = new Float32Array(position.count * 3);
            const point = new THREE.Vector3();
            for (let i = 0; i < position.count; i++) {
                point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
                vertices.set([point.x, point.y, point.z], i * 3);
            }
            const index = mesh.geometry.getIndex();
            const indices = index ? Uint32Array.from(index.array as ArrayLike<number>) : Uint32Array.from({ length: position.count }, (_, i) => i);
            world.createCollider(RAPIER.ColliderDesc.trimesh(vertices, indices).setFriction(RAGDOLL.friction));
        }
    }
}

/** A character gone limp, knocked `impulse` (m/s): Rapier's humanoid ragdoll, else the Verlet one. */
export class Ragdoll {
    private readonly humanoid?: HumanoidRagdoll;
    private readonly verlet?: VerletRagdoll;
    /** The bones it moves, as they were (put back by restore()). */
    private readonly saved: { bone: THREE.Object3D; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
    /** The root as it was, and the pelvis then (the root's carried along with the pelvis, so the model's never culled
     *  off where it fell from, and the camera can follow it). */
    private readonly origin = new THREE.Vector3();
    private readonly pelvisFrom = new THREE.Vector3();

    public constructor(private readonly root: THREE.Object3D, impulse: THREE.Vector3, ground: (x: number, z: number, maxY: number) => number) {
        const world = RagdollWorld.begin(this);
        if (world) {
            try {
                const neutral = neutralPose(root);
                root.updateWorldMatrix(true, true);
                this.humanoid = new HumanoidRagdoll(world, root, {
                    partMass: RAGDOLL.partMass, linearDamping: RAGDOLL.linearDamping, angularDamping: RAGDOLL.angularDamping, thickness: RAGDOLL.thickness,
                    neutral,
                });
                for (const { bone } of this.humanoid.parts) {
                    this.saved.push({ bone, position: bone.position.clone(), quaternion: bone.quaternion.clone(), scale: bone.scale.clone() });
                }
                if (RAGDOLL.selfCollide) this.collideWithItself(this.humanoid);
                this.humanoid.push(impulse, RAGDOLL.spin);
                this.origin.copy(root.position);
                for (const { body } of this.humanoid.parts) {
                    const pose = { from: new THREE.Vector3(), fromTurn: new THREE.Quaternion(), to: new THREE.Vector3(), toTurn: new THREE.Quaternion() };
                    this.read(body, pose.to, pose.toTurn);
                    pose.from.copy(pose.to);
                    pose.fromTurn.copy(pose.toTurn);
                    this.poses.push(pose);
                }
                this.pelvisIndex = Math.max(0, this.humanoid.parts.findIndex((part) => part.name === 'pelvis'));
                this.pelvisFrom.copy(this.poses[this.pelvisIndex].to);
            } catch (error) {
                console.warn('Ragdoll: no humanoid ragdoll for this rig, Verlet instead', error);
                this.humanoid?.destroy();
                this.humanoid = undefined;
                RagdollWorld.end(this);
            }
        }
        if (!this.humanoid) this.verlet = new VerletRagdoll(root, impulse, ground);
    }

    public step(delta: number): void {
        if (this.verlet) { this.verlet.step(delta); return; }
        const humanoid = this.humanoid!;
        // (Its joints' motors: their limits are Rapier's own, solved with the step.)
        humanoid.hold(RAGDOLL.stiffness, RAGDOLL.jointDamping);
        RagdollWorld.step(this, delta);
        // (Its last two steps' poses, to draw between.)
        humanoid.parts.forEach(({ body }, i) => {
            const pose = this.poses[i];
            pose.from.copy(pose.to);
            pose.fromTurn.copy(pose.toTurn);
            this.read(body, pose.to, pose.toTurn);
        });
    }

    /**
     * The bones where its bodies are, between its last two steps (RagdollWorld.alpha). The root goes along with the
     * pelvis first (its parent's space taken as the world's: the character's is the scene), and every matrix under it
     * is brought up to date before the bones are posed against them (a stale one: the body drawn where the root was).
     */
    public render(): void {
        if (this.verlet) { this.verlet.render(); return; }
        const humanoid = this.humanoid!;
        const alpha = THREE.MathUtils.clamp(RagdollWorld.alpha, 0, 1);
        this.root.position.copy(this.origin).add(this.posed(this.pelvisIndex, alpha, this.at, this.turn).sub(this.pelvisFrom));
        this.root.updateWorldMatrix(true, true);
        // (Parents first (the parts are sorted so): each bone posed against its parent's matrix as just posed.)
        humanoid.parts.forEach((part, i) => {
            this.posed(i, alpha, this.at, this.turn);
            this.matrix.compose(this.at, this.turn, this.unit).multiply(part.offset);
            if (part.bone.parent) this.matrix.premultiply(this.inverse.copy(part.bone.parent.matrixWorld).invert());
            this.matrix.decompose(part.bone.position, part.bone.quaternion, part.bone.scale);
            part.bone.updateMatrixWorld(true);
        });
    }

    /** Where the camera looks while it's down (its feet's place, as the player's): under the pelvis, as drawn. */
    public focus(out: THREE.Vector3): THREE.Vector3 {
        if (this.verlet) return out.copy(this.root.position);
        this.posed(this.pelvisIndex, THREE.MathUtils.clamp(RagdollWorld.alpha, 0, 1), out, this.turn);
        out.y -= 0.35;
        return out;
    }

    /**
     * Its parts solid to each other: each its own collision group bit (Rapier's groups: membership << 16 | filter),
     * filtering out itself, the parts jointed to it, and any already overlapping it now (those would burst apart).
     * The level's solids are in every group, so they still hit everything.
     */
    private collideWithItself(humanoid: HumanoidRagdoll): void {
        const parts = humanoid.parts.slice(0, 16);
        const shapes = parts.map(({ body }) => {
            const collider = body.collider(0);
            // (The capsule's own place and turn: it sits turned in its body.)
            const p = collider.translation(), q = collider.rotation();
            const centre = new THREE.Vector3(p.x, p.y, p.z);
            const along = new THREE.Vector3(0, collider.halfHeight(), 0).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w));
            return { collider, a: centre.clone().sub(along), b: centre.clone().add(along), radius: collider.radius() };
        });
        const masks = parts.map((_, i) => 0xffff & ~(1 << i));
        const apart = (i: number, j: number) => { masks[i] &= ~(1 << j); masks[j] &= ~(1 << i); };
        for (let i = 0; i < parts.length; i++) {
            for (let j = i + 1; j < parts.length; j++) {
                const jointed = parts[i].parent === parts[j].body || parts[j].parent === parts[i].body;
                const gap = Math.sqrt(segmentDistanceSquared(shapes[i].a, shapes[i].b, shapes[j].a, shapes[j].b)) - shapes[i].radius - shapes[j].radius;
                if (jointed || gap < 0.01) apart(i, j);
            }
        }
        shapes.forEach(({ collider }, i) => collider.setCollisionGroups(((1 << i) << 16) | masks[i]));
    }

    /** Each part's pose at its last two steps. */
    private readonly poses: { from: THREE.Vector3; fromTurn: THREE.Quaternion; to: THREE.Vector3; toTurn: THREE.Quaternion }[] = [];
    private pelvisIndex = 0;
    private readonly at = new THREE.Vector3();
    private readonly turn = new THREE.Quaternion();
    private readonly unit = new THREE.Vector3(1, 1, 1);
    private readonly matrix = new THREE.Matrix4();
    private readonly inverse = new THREE.Matrix4();

    /** Part `i` between its last two steps (`alpha` of the way). */
    private posed(i: number, alpha: number, at: THREE.Vector3, turn: THREE.Quaternion): THREE.Vector3 {
        const pose = this.poses[i];
        if (!pose) return at.copy(this.root.position);
        turn.slerpQuaternions(pose.fromTurn, pose.toTurn, alpha);
        return at.lerpVectors(pose.from, pose.to, alpha);
    }

    private read(body: RAPIER.RigidBody, at: THREE.Vector3, turn: THREE.Quaternion): void {
        const p = body.translation();
        const q = body.rotation();
        at.set(p.x, p.y, p.z);
        turn.set(q.x, q.y, q.z, q.w);
    }

    /** Its bones as they were, its bodies out of the world. */
    public restore(): void {
        if (this.verlet) { this.verlet.restore(); return; }
        for (const { bone, position, quaternion, scale } of this.saved) {
            bone.position.copy(position);
            bone.quaternion.copy(quaternion);
            bone.scale.copy(scale);
        }
        this.root.position.copy(this.origin);
        this.root.updateWorldMatrix(true, true);
        this.humanoid!.destroy();
        RagdollWorld.end(this);
    }
}


interface Joint {
    bone: THREE.Bone;
    point: THREE.Vector3;
    previous: THREE.Vector3;
    origin: THREE.Vector3;
    localPosition: THREE.Vector3;
    localRotation: THREE.Quaternion;
    worldRotation: THREE.Quaternion;
    child?: Joint;
}

/** The fallback (no Rapier yet, or a rig it can't build): a short-lived Verlet point chain on the rig; restores the exact animated pose. */
class VerletRagdoll {
    private readonly joints: Joint[] = [];
    private readonly links: { a: Joint; b: Joint; length: number }[] = [];
    private readonly origin: THREE.Vector3;
    public constructor(private readonly root: THREE.Object3D, impulse: THREE.Vector3,
        private readonly ground: (x: number, z: number, maxY: number) => number) {
        this.origin = root.position.clone();
        root.updateWorldMatrix(true, true);
        root.traverse(object => {
            if (!(object instanceof THREE.Bone) || !/^(Hips|Spine\d*|Neck\d*|Head|(?:Left|Right)(?:Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase))$/.test(object.name)) return;
            const point = object.getWorldPosition(new THREE.Vector3());
            const kick = impulse.clone().add(new THREE.Vector3(Math.sin(this.joints.length * 2.4) * 1.8, 1, Math.cos(this.joints.length) * 1.5));
            this.joints.push({ bone: object, point, previous: point.clone().addScaledVector(kick, -1 / 120),
                origin: point.clone(), localPosition: object.position.clone(), localRotation: object.quaternion.clone(),
                worldRotation: object.getWorldQuaternion(new THREE.Quaternion()) });
        });
        if (this.joints.length < 8) throw new Error('Ragdoll requires a humanoid rig with hips, spine and limb bones');
        for (const joint of this.joints) {
            let ancestor = joint.bone.parent;
            while (ancestor && !this.joints.some(other => other.bone === ancestor)) ancestor = ancestor.parent;
            const parent = this.joints.find(other => other.bone === ancestor);
            if (parent) {
                this.link(parent, joint);
                parent.child ??= joint;
            }
        }
        for (const [a, b] of [['LeftArm', 'RightArm'], ['LeftUpLeg', 'RightUpLeg'], ['LeftArm', 'RightUpLeg'], ['RightArm', 'LeftUpLeg']]) {
            const left = this.joints.find(joint => joint.bone.name === a), right = this.joints.find(joint => joint.bone.name === b);
            if (left && right) this.link(left, right);
        }
    }
    private link(a: Joint, b: Joint): void { this.links.push({ a, b, length: a.point.distanceTo(b.point) }); }
    public step(delta: number): void {
        for (const joint of this.joints) {
            const velocity = joint.point.clone().sub(joint.previous).multiplyScalar(Math.exp(-1.3 * delta));
            joint.previous.copy(joint.point);
            joint.point.add(velocity).y -= 20 * delta * delta;
        }
        for (let pass = 0; pass < 7; pass++) {
            for (const { a, b, length } of this.links) {
                const offset = b.point.clone().sub(a.point);
                const distance = offset.length();
                if (distance > 1e-8) {
                    offset.multiplyScalar((distance - length) / distance * 0.5);
                    a.point.add(offset);
                    b.point.sub(offset);
                }
            }
            for (const joint of this.joints) {
                const floor = this.ground(joint.point.x, joint.point.z, joint.point.y + 0.65);
                if (joint.point.y < floor + 0.12) {
                    joint.point.y = floor + 0.12;
                    joint.previous.x += (joint.point.x - joint.previous.x) * 0.25;
                    joint.previous.z += (joint.point.z - joint.previous.z) * 0.25;
                }
            }
        }
    }
    public render(): void {
        const anchor = this.joints[0];
        this.root.position.copy(this.origin).add(anchor.point).sub(anchor.origin);
        this.root.updateWorldMatrix(true, true);
        for (const joint of this.joints) {
            const parent = joint.bone.parent;
            if (!parent) continue;
            joint.bone.position.copy(parent.worldToLocal(joint.point.clone()));
            let rotation = joint.worldRotation.clone();
            if (joint.child) {
                const from = joint.child.origin.clone().sub(joint.origin).normalize();
                const to = joint.child.point.clone().sub(joint.point).normalize();
                if (to.lengthSq() > 0) rotation = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(rotation);
            }
            joint.bone.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
            joint.bone.updateWorldMatrix(false, true);
        }
    }
    public restore(): void {
        for (const joint of this.joints) {
            joint.bone.position.copy(joint.localPosition);
            joint.bone.quaternion.copy(joint.localRotation);
        }
        this.root.position.copy(this.origin);
        this.root.updateWorldMatrix(true, true);
    }
}

/** The squared distance between segments ab and cd (closest points; Ericson's). */
function segmentDistanceSquared(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): number {
    const d1 = b.clone().sub(a), d2 = d.clone().sub(c), r = a.clone().sub(c);
    const aa = d1.dot(d1), ee = d2.dot(d2), f = d2.dot(r);
    let s = 0, t = 0;
    if (aa <= 1e-9 && ee <= 1e-9) return r.lengthSq();
    if (aa <= 1e-9) t = THREE.MathUtils.clamp(f / ee, 0, 1);
    else {
        const cc = d1.dot(r);
        if (ee <= 1e-9) s = THREE.MathUtils.clamp(-cc / aa, 0, 1);
        else {
            const bb = d1.dot(d2), denom = aa * ee - bb * bb;
            s = denom > 1e-9 ? THREE.MathUtils.clamp((bb * f - cc * ee) / denom, 0, 1) : 0;
            t = (bb * s + f) / ee;
            if (t < 0) { t = 0; s = THREE.MathUtils.clamp(-cc / aa, 0, 1); }
            else if (t > 1) { t = 1; s = THREE.MathUtils.clamp((bb - cc) / aa, 0, 1); }
        }
    }
    return a.clone().addScaledVector(d1, s).distanceToSquared(c.clone().addScaledVector(d2, t));
}

/**
 * The rig standing neutral (its skin's bind pose): every bone's world matrix then, for the joint limits (a person's
 * range from standing straight, not from the pose it was hit in). Its bones are put back as they were after.
 * None without a skin.
 */
function neutralPose(root: THREE.Object3D): Map<THREE.Object3D, THREE.Matrix4> | undefined {
    const skeletons = new Set<THREE.Skeleton>();
    // (By three's flags, not instanceof: a model from another copy of three still counts.)
    root.traverse((object) => { if ((object as THREE.SkinnedMesh).isSkinnedMesh) skeletons.add((object as THREE.SkinnedMesh).skeleton); });
    if (!skeletons.size) return undefined;
    const saved: { bone: THREE.Bone; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
    root.traverse((object) => {
        if ((object as THREE.Bone).isBone) saved.push({ bone: object as THREE.Bone, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() });
    });
    for (const skeleton of skeletons) skeleton.pose();
    root.updateWorldMatrix(true, true);
    const neutral = new Map<THREE.Object3D, THREE.Matrix4>();
    for (const { bone } of saved) neutral.set(bone, bone.matrixWorld.clone());
    for (const { bone, position, quaternion, scale } of saved) { bone.position.copy(position); bone.quaternion.copy(quaternion); bone.scale.copy(scale); }
    root.updateWorldMatrix(true, true);
    return neutral;
}
