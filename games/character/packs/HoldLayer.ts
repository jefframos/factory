import * as THREE from 'three';
import { createArm, createLeg, solveArm, type Arm } from './ProceduralSwing';
import type { HoldPose } from './types';

const FADE = 0.18;

/** The poses with world targets for the hands (and feet): hanging, on a ladder, seated, grinding a rail. */
const limbPose = (pose: HoldPose): pose is Extract<HoldPose, { left: THREE.Vector3 }> =>
    pose.kind === 'ledge' || pose.kind === 'ladder' || pose.kind === 'seat' || pose.kind === 'grind';
const REACH_TIME = 0.4;

/** Limb IK applied after animation for carrying objects, hanging from ledges and climbing ladders. */
export class HoldLayer {
    private pose: HoldPose = { kind: 'none' };
    private lastPose: HoldPose = { kind: 'none' };
    private weight = 0;
    private reach = 0;
    private arms?: { right: Arm; left: Arm };
    private legs?: { right: Arm; left: Arm };
    private footWeight = 0;
    private readonly rightFoot = new THREE.Vector3();
    private readonly leftFoot = new THREE.Vector3();
    private feetSeeded = false;
    private readonly original = new Map<THREE.Bone, THREE.Quaternion>();
    private readonly right = new THREE.Vector3();
    private readonly left = new THREE.Vector3();
    private readonly anchor = new THREE.Vector3();
    private anchorValid = false;
    private seeded = false;

    public constructor(private readonly root: THREE.Object3D) {}

    public get active(): boolean { return this.pose.kind !== 'none'; }
    /** Hanging, on a ladder or seated: the host should hold a still body pose instead of jump/fall. */
    public get climbing(): boolean { return limbPose(this.pose); }

    public set(pose: HoldPose, from?: THREE.Vector3): void {
        const changed = pose.kind !== this.pose.kind;
        this.pose = pose;
        if (pose.kind === 'none') return;
        this.lastPose = pose;
        this.arms ??= { right: createArm(this.root, 'Right'), left: createArm(this.root, 'Left') };
        if (limbPose(pose) && pose.leftFoot && pose.rightFoot) {
            this.legs ??= { right: createLeg(this.root, 'Right'), left: createLeg(this.root, 'Left') };
        }
        if (!changed) return;
        this.reach = REACH_TIME;
        if (from) {
            this.root.updateWorldMatrix(true, false);
            const local = this.root.worldToLocal(from.clone());
            this.right.copy(local);
            this.left.copy(local);
            this.seeded = true;
        } else if (this.weight === 0) this.seeded = false;
    }

    public holdPoint(target: THREE.Vector3): boolean {
        if (!this.anchorValid) return false;
        target.copy(this.anchor);
        return true;
    }

    public restore(): void {
        for (const [joint, rotation] of this.original) joint.quaternion.copy(rotation);
        this.original.clear();
    }

    private setWorld(joint: THREE.Bone, rotation: THREE.Quaternion, weight: number): void {
        if (!this.original.has(joint)) this.original.set(joint, joint.quaternion.clone());
        const parent = joint.parent;
        if (!parent) throw new Error(`Procedural joint ${joint.name} has no parent`);
        const local = parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation);
        joint.quaternion.slerp(local, weight);
        joint.updateWorldMatrix(false, true);
    }

    private updateFeet(delta: number): void {
        const pose = this.pose;
        const feet = limbPose(pose) && pose.leftFoot && pose.rightFoot ? pose : undefined;
        this.footWeight = THREE.MathUtils.clamp(this.footWeight + (feet ? delta : -delta) / FADE, 0, 1);
        const legs = this.legs;
        if (!legs || this.footWeight === 0) {
            this.feetSeeded = false;
            return;
        }
        this.root.updateWorldMatrix(true, true);
        if (feet?.leftFoot && feet.rightFoot) {
            const right = this.root.worldToLocal(feet.rightFoot.clone());
            const left = this.root.worldToLocal(feet.leftFoot.clone());
            if (!this.feetSeeded) {
                this.rightFoot.copy(legs.right.hand.getWorldPosition(new THREE.Vector3()));
                this.root.worldToLocal(this.rightFoot);
                this.leftFoot.copy(legs.left.hand.getWorldPosition(new THREE.Vector3()));
                this.root.worldToLocal(this.leftFoot);
                this.feetSeeded = true;
            }
            const rate = 1 - Math.exp(-(this.reach > 0 ? 9 : 30) * delta);
            this.rightFoot.lerp(right, rate);
            this.leftFoot.lerp(left, rate);
        }
        const rotation = this.root.getWorldQuaternion(new THREE.Quaternion());
        const local = (object: THREE.Object3D) => this.root.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
        const side = Math.sign(local(legs.right.upper).x - local(legs.left.upper).x) || -1;
        const weight = THREE.MathUtils.smoothstep(this.footWeight, 0, 1);
        const setWorld = (joint: THREE.Bone, value: THREE.Quaternion, amount: number) => this.setWorld(joint, value, amount);
        // Knees point forward (toward the wall or ladder) and slightly outward; seated, up and forward.
        // (Grinding: knees bent forward a little, a crouch.)
        const lift = pose.kind === 'seat' ? 1.2 : pose.kind === 'grind' ? 0.35 : 0;
        solveArm(this.root, legs.right, this.root.localToWorld(this.rightFoot.clone()), undefined,
            new THREE.Vector3(side * 0.25, lift, 1).applyQuaternion(rotation), weight, false, setWorld);
        solveArm(this.root, legs.left, this.root.localToWorld(this.leftFoot.clone()), undefined,
            new THREE.Vector3(-side * 0.25, lift, 1).applyQuaternion(rotation), weight, false, setWorld);
    }

    public update(delta: number): void {
        this.weight = THREE.MathUtils.clamp(this.weight + (this.active ? delta : -delta) / FADE, 0, 1);
        this.reach = Math.max(0, this.reach - delta);
        this.anchorValid = false;
        this.updateFeet(delta);
        const arms = this.arms;
        if (this.weight === 0 || !arms) {
            if (!this.active) this.seeded = false;
            return;
        }
        const pose = this.active ? this.pose : this.lastPose;
        this.root.updateWorldMatrix(true, true);
        const local = (object: THREE.Object3D) => this.root.worldToLocal(object.getWorldPosition(new THREE.Vector3()));
        const rightShoulder = local(arms.right.upper);
        const leftShoulder = local(arms.left.upper);
        const elbow = local(arms.right.forearm);
        const length = rightShoulder.distanceTo(elbow) + elbow.distanceTo(local(arms.right.hand));
        const side = Math.sign(rightShoulder.x - leftShoulder.x) || -1;
        const rightTarget = new THREE.Vector3();
        const leftTarget = new THREE.Vector3();
        let useLeft = true;
        if (pose.kind === 'one-hand') {
            rightTarget.set(rightShoulder.x * 0.55, rightShoulder.y - length * 0.5, rightShoulder.z + length * 0.62);
            useLeft = false;
        } else if (pose.kind === 'two-hand') {
            const middle = rightShoulder.clone().lerp(leftShoulder, 0.5);
            const forward = Math.min(pose.radius + 0.1, length * 0.8);
            const width = Math.max(pose.radius * 0.92, Math.abs(rightShoulder.x - leftShoulder.x) * 0.35);
            rightTarget.set(side * width, middle.y - length * 0.45, middle.z + forward);
            leftTarget.set(-side * width, middle.y - length * 0.45, middle.z + forward);
        } else if (limbPose(pose)) {
            rightTarget.copy(this.root.worldToLocal(pose.right.clone()));
            leftTarget.copy(this.root.worldToLocal(pose.left.clone()));
        }
        if (!this.seeded) {
            this.right.copy(rightTarget);
            this.left.copy(leftTarget);
            this.seeded = true;
        }
        // Slow blending after a pose change animates the reach; afterwards targets track tightly.
        const rate = 1 - Math.exp(-(this.reach > 0 ? 9 : 40) * delta);
        this.right.lerp(rightTarget, rate);
        this.left.lerp(leftTarget, rate);
        const rotation = this.root.getWorldQuaternion(new THREE.Quaternion());
        const pole = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(rotation);
        const ledge = pose.kind === 'ledge';
        const ladder = pose.kind === 'ladder';
        const weight = THREE.MathUtils.smoothstep(this.weight, 0, 1);
        const setWorld = (joint: THREE.Bone, value: THREE.Quaternion, amount: number) => this.setWorld(joint, value, amount);
        solveArm(this.root, arms.right, this.root.localToWorld(this.right.clone()), undefined,
            ledge ? pole(side * 0.8, -0.6, -0.5) : ladder ? pole(side, -0.8, -0.3) : pole(side * 0.7, -1, -0.2), weight, false, setWorld);
        if (useLeft) {
            solveArm(this.root, arms.left, this.root.localToWorld(this.left.clone()), undefined,
                ledge ? pole(-side * 0.8, -0.6, -0.5) : ladder ? pole(-side, -0.8, -0.3) : pole(-side * 0.7, -1, -0.2), weight, false, setWorld);
        }
        const rightHand = arms.right.hand.getWorldPosition(new THREE.Vector3());
        if (pose.kind === 'one-hand') {
            const knuckle = arms.right.palmVector.clone().applyMatrix4(arms.right.hand.matrixWorld);
            this.anchor.copy(rightHand).lerp(knuckle, 0.6);
            this.anchor.y += pose.radius * 0.8;
            this.anchorValid = this.active;
        } else if (pose.kind === 'two-hand') {
            this.anchor.copy(rightHand).lerp(arms.left.hand.getWorldPosition(new THREE.Vector3()), 0.5);
            this.anchorValid = this.active;
        }
    }
}
