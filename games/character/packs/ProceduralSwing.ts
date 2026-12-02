import * as THREE from 'three';
import { parseSwing, type SwingSettings } from './swing-config';

export interface Arm {
    upper: THREE.Bone;
    forearm: THREE.Bone;
    hand: THREE.Bone;
    upperBind: THREE.Quaternion;
    forearmBind: THREE.Quaternion;
    handLocal: THREE.Quaternion;
    upperAxis: THREE.Vector3;
    forearmAxis: THREE.Vector3;
    palmFrame: THREE.Quaternion;
    palmVector: THREE.Vector3;
    palmNormal: THREE.Vector3;
}

type Triple = [number, number, number];
interface Pose { hand: Triple; blade: Triple; twist: number; lean: number }

function poses(settings: SwingSettings): Pose[] {
    const two = settings.hands === 'two';
    const ready: Pose = { hand: two ? [0, -0.3, 0.65] : [0.7, -0.5, 0.4], blade: [0, 1, 0.15], twist: 0, lean: 0 };
    const impact: Pose = { hand: two ? [0, -0.1, 0.9] : [0.35, -0.1, 0.9], blade: [-0.15, -0.2, 1], twist: 12, lean: 9 };
    if (settings.style === 'overhead') return [
        ready,
        { hand: two ? [0.05, 1.05, 0.6] : [0.85, 0.85, 0.55], blade: [0, 0.65, -0.85], twist: -10, lean: -6 },
        { ...impact, blade: [0, -0.4, 1], twist: 6, lean: 12 },
        { hand: two ? [0, -0.55, 0.75] : [0.35, -0.6, 0.7], blade: [0, -0.85, 0.55], twist: 10, lean: 16 },
        ready,
    ];
    if (settings.style === 'reverse') return [
        ready,
        { hand: two ? [-0.4, 0.3, 0.8] : [-0.2, 0.3, 0.85], blade: [-0.7, 0.65, 0.3], twist: 20, lean: -2 },
        { hand: [0.1, -0.05, 1], blade: [0.2, -0.2, 1], twist: -10, lean: 8 },
        { hand: two ? [0.55, -0.6, 0.8] : [0.95, -0.6, 0.7], blade: [0.8, -0.6, 0.25], twist: -24, lean: 9 },
        ready,
    ];
    return [
        ready,
        { hand: two ? [0.55, 0.35, 0.75] : [1, 0.35, 0.65], blade: [0.7, 0.65, 0.3], twist: -24, lean: -3 },
        { hand: [0.05, -0.05, 1], blade: [-0.2, -0.2, 1], twist: 12, lean: 8 },
        { hand: two ? [-0.4, -0.6, 0.85] : [-0.35, -0.6, 0.85], blade: [-0.8, -0.6, 0.25], twist: 26, lean: 10 },
        ready,
    ];
}

function samplePose(settings: SwingSettings, phase: number): Pose {
    const keys = poses(settings);
    const strikeEnd = 1 - settings.recovery;
    const times = [0, settings.windup, settings.windup + (strikeEnd - settings.windup) * 0.6, strikeEnd, 1];
    let segment = 0;
    while (segment < 3 && phase > times[segment + 1]) segment++;
    const span = times[segment + 1] - times[segment];
    const t = THREE.MathUtils.clamp((phase - times[segment]) / span, 0, 1);
    // Time-aware Hermite tangents keep the strike moving through impact, then brake into recovery.
    const sample = (value: (pose: Pose) => number) => {
        const slope = (i: number) => i === 0 || i === 4 ? 0
            : (value(keys[i + 1]) - value(keys[i - 1])) / (times[i + 1] - times[i - 1]);
        const a = value(keys[segment]);
        const b = value(keys[segment + 1]);
        return (2 * t ** 3 - 3 * t ** 2 + 1) * a + (t ** 3 - 2 * t ** 2 + t) * slope(segment) * span
            + (-2 * t ** 3 + 3 * t ** 2) * b + (t ** 3 - t ** 2) * slope(segment + 1) * span;
    };
    return {
        hand: [sample((p) => p.hand[0]), sample((p) => p.hand[1]), sample((p) => p.hand[2])],
        blade: [sample((p) => p.blade[0]), sample((p) => p.blade[1]), sample((p) => p.blade[2])],
        twist: sample((p) => p.twist), lean: sample((p) => p.lean),
    };
}

function bone(root: THREE.Object3D, name: string): THREE.Bone {
    const result = root.getObjectByName(name);
    if (!(result instanceof THREE.Bone)) throw new Error(`Procedural swings require ${name}`);
    return result;
}

export function createArm(root: THREE.Object3D, side: 'Left' | 'Right'): Arm {
    const upper = bone(root, `${side}Arm`);
    const forearm = bone(root, `${side}ForeArm`);
    const hand = bone(root, `${side}Hand`);
    let skeleton: THREE.Skeleton | undefined;
    root.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh && object.skeleton.bones.includes(upper)) skeleton = object.skeleton;
    });
    const bind = (joint: THREE.Bone) => {
        const index = skeleton?.bones.indexOf(joint) ?? -1;
        const inverse = index < 0 ? undefined : skeleton?.boneInverses[index];
        if (!inverse) throw new Error(`Missing bind transform for ${joint.name}`);
        return inverse.clone().invert();
    };
    const upperBind = bind(upper);
    const forearmBind = bind(forearm);
    const handBind = bind(hand);
    const finger = root.getObjectByName(`${side}HandMiddle1`) ?? root.getObjectByName(`${side}HandIndex1`);
    const thumb = bone(root, `${side}HandThumb1`);
    if (!(finger instanceof THREE.Bone)) throw new Error(`Missing ${side} finger bind transform`);
    const handInverse = handBind.clone().invert();
    const palmVector = new THREE.Vector3().setFromMatrixPosition(bind(finger)).applyMatrix4(handInverse);
    const fingers = palmVector.clone().normalize();
    const thumbSide = new THREE.Vector3().setFromMatrixPosition(bind(thumb)).applyMatrix4(handInverse).projectOnPlane(fingers).normalize();
    const palmNormal = thumbSide.clone().cross(fingers).normalize();
    const axis = (from: THREE.Matrix4, to: THREE.Matrix4) => new THREE.Vector3()
        .setFromMatrixPosition(to).applyMatrix4(from.clone().invert()).normalize();
    const rotation = (matrix: THREE.Matrix4) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix));
    return {
        upper, forearm, hand, upperBind: rotation(upperBind), forearmBind: rotation(forearmBind),
        handLocal: rotation(forearmBind.clone().invert().multiply(handBind)),
        upperAxis: axis(upperBind, forearmBind), forearmAxis: axis(forearmBind, handBind),
        palmFrame: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(palmNormal, thumbSide, fingers)),
        palmVector, palmNormal,
    };
}

/** Hip/knee/ankle chain shaped like an `Arm` so `solveArm` can place feet. Palm fields are unused. */
export function createLeg(root: THREE.Object3D, side: 'Left' | 'Right'): Arm {
    const upper = bone(root, `${side}UpLeg`);
    const forearm = bone(root, `${side}Leg`);
    const hand = bone(root, `${side}Foot`);
    let skeleton: THREE.Skeleton | undefined;
    root.traverse((object) => {
        if (object instanceof THREE.SkinnedMesh && object.skeleton.bones.includes(upper)) skeleton = object.skeleton;
    });
    const bind = (joint: THREE.Bone) => {
        const index = skeleton?.bones.indexOf(joint) ?? -1;
        const inverse = index < 0 ? undefined : skeleton?.boneInverses[index];
        if (!inverse) throw new Error(`Missing bind transform for ${joint.name}`);
        return inverse.clone().invert();
    };
    const upperBind = bind(upper);
    const forearmBind = bind(forearm);
    const footBind = bind(hand);
    const axis = (from: THREE.Matrix4, to: THREE.Matrix4) => new THREE.Vector3()
        .setFromMatrixPosition(to).applyMatrix4(from.clone().invert()).normalize();
    const rotation = (matrix: THREE.Matrix4) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix));
    return {
        upper, forearm, hand, upperBind: rotation(upperBind), forearmBind: rotation(forearmBind),
        handLocal: rotation(forearmBind.clone().invert().multiply(footBind)),
        upperAxis: axis(upperBind, forearmBind), forearmAxis: axis(forearmBind, footBind),
        palmFrame: new THREE.Quaternion(), palmVector: new THREE.Vector3(), palmNormal: new THREE.Vector3(0, 1, 0),
    };
}

export type SetWorldRotation = (joint: THREE.Bone, rotation: THREE.Quaternion, weight: number) => void;

/** Two-bone arm IK. Without a hand rotation the wrist keeps its bind bend relative to the forearm. */
export function solveArm(
root: THREE.Object3D, arm: Arm, target: THREE.Vector3, rotation: THREE.Quaternion | undefined,
pole: THREE.Vector3, weight: number, alignGrip: boolean, setWorld: SetWorldRotation,
): void {
    const shoulder = arm.upper.getWorldPosition(new THREE.Vector3());
    const elbow = arm.forearm.getWorldPosition(new THREE.Vector3());
    const wrist = arm.hand.getWorldPosition(new THREE.Vector3());
    const a = shoulder.distanceTo(elbow);
    const b = elbow.distanceTo(wrist);
    if (a < 0.001 || b < 0.001) throw new Error('Procedural arm segments must have nonzero length');
    const direction = target.clone().sub(shoulder);
    const distance = THREE.MathUtils.clamp(direction.length(), Math.abs(a - b) + 0.001, (a + b) * 0.98);
    if (direction.lengthSq() < 0.000001) direction.copy(pole).negate();
    direction.normalize();
    const bend = pole.clone().projectOnPlane(direction);
    if (bend.lengthSq() < 0.000001) bend.set(0, 0, 1).projectOnPlane(direction);
    bend.normalize();
    const along = (a * a + distance * distance - b * b) / (2 * distance);
    const offset = Math.sqrt(Math.max(0, a * a - along * along));
    const elbowTarget = shoulder.clone().addScaledVector(direction, along).addScaledVector(bend, offset);
    const handTarget = shoulder.clone().addScaledVector(direction, distance);
    const rootRotation = root.getWorldQuaternion(new THREE.Quaternion());
    const aim = (joint: THREE.Bone, bind: THREE.Quaternion, axis: THREE.Vector3, desired: THREE.Vector3) => {
        const reference = rootRotation.clone().multiply(bind);
        const delta = new THREE.Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(reference), desired.normalize());
        setWorld(joint, delta.multiply(reference), weight);
    };
    // Aim from bind orientation each frame; never accumulate local Euler twists.
    aim(arm.upper, arm.upperBind, arm.upperAxis, elbowTarget.sub(shoulder));
    const actualElbow = arm.forearm.getWorldPosition(new THREE.Vector3());
    const forearmDirection = handTarget.sub(actualElbow).normalize();
    if (alignGrip && rotation) {
        // Carry grip roll in the forearm instead of correcting an unrelated bind roll at the wrist.
        const reference = rotation.clone().multiply(arm.handLocal.clone().invert());
        const correction = new THREE.Quaternion().setFromUnitVectors(
            arm.forearmAxis.clone().applyQuaternion(reference), forearmDirection,
        );
        setWorld(arm.forearm, correction.multiply(reference), weight);
    } else {
        aim(arm.forearm, arm.forearmBind, arm.forearmAxis, forearmDirection);
    }
    const parentRotation = arm.forearm.getWorldQuaternion(new THREE.Quaternion());
    if (!rotation) {
        setWorld(arm.hand, parentRotation.multiply(arm.handLocal), weight);
        return;
    }
    const local = parentRotation.clone().invert().multiply(rotation);
    const angle = arm.handLocal.angleTo(local);
    const limited = arm.handLocal.clone().slerp(local, Math.min(1, THREE.MathUtils.degToRad(alignGrip ? 35 : 90) / Math.max(angle, 0.00001)));
    setWorld(arm.hand, parentRotation.multiply(limited), weight);
}

export class ProceduralSwing {
    private elapsed = 0;
    private speed = 1;
    private settings?: SwingSettings;
    private support?: THREE.Object3D;
    private stance?: { settings: SwingSettings; support: THREE.Object3D };
    private stanceWeight = 0;
    private arms?: { right: Arm; left: Arm };
    private readonly original = new Map<THREE.Bone, THREE.Quaternion>();

    public constructor(private readonly root: THREE.Object3D) {}
    public get active(): boolean { return this.settings !== undefined; }
    public get striking(): boolean {
        if (!this.settings) return false;
        const phase = this.elapsed / this.settings.duration;
        return phase >= this.settings.windup && phase <= 1 - this.settings.recovery;
    }

    public start(settings: SwingSettings, support?: THREE.Object3D, speed = 1): void {
        const parsed = parseSwing(settings);
        if (!Number.isFinite(speed) || speed <= 0) throw new Error('Swing playback speed must be positive and finite');
        if (!this.root.getObjectByName('WeaponSocket')) throw new Error('Equip an item before starting a procedural swing');
        if (parsed.hands === 'two' && !support) throw new Error('Two-handed swings require an item support-hand target');
        this.arms ??= { right: createArm(this.root, 'Right'), left: createArm(this.root, 'Left') };
        this.settings = parsed;
        this.support = support;
        this.elapsed = 0;
        this.speed = speed;
        if (parsed.hands === 'two' && support) this.setStance(parsed, support);
        else this.setStance();
    }

    public setStance(settings?: SwingSettings, support?: THREE.Object3D): void {
        if (!settings || settings.hands !== 'two') {
            this.stance = undefined;
            this.stanceWeight = 0;
            return;
        }
        if (!support) throw new Error('Two-handed ready stance requires a support-hand target');
        this.arms ??= { right: createArm(this.root, 'Right'), left: createArm(this.root, 'Left') };
        if (!this.stance) this.stanceWeight = 0;
        this.stance = { settings: parseSwing(settings), support };
    }

    public restore(): void {
        for (const [joint, rotation] of this.original) joint.quaternion.copy(rotation);
        this.original.clear();
    }

    public suspend(): void {
        this.restore();
        this.stanceWeight = 0;
    }

    public cancel(clearStance = true): void {
        this.restore();
        this.settings = undefined;
        this.support = undefined;
        if (clearStance) this.stance = undefined;
        this.stanceWeight = 0;
    }

    private setWorld(joint: THREE.Bone, rotation: THREE.Quaternion, weight: number): void {
        if (!this.original.has(joint)) this.original.set(joint, joint.quaternion.clone());
        const parent = joint.parent;
        if (!parent) throw new Error(`Procedural joint ${joint.name} has no parent`);
        const local = parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation);
        joint.quaternion.slerp(local, weight);
        joint.updateWorldMatrix(false, true);
    }

    private solve(arm: Arm, target: THREE.Vector3, rotation: THREE.Quaternion, pole: THREE.Vector3, weight: number, alignGrip = false): void {
        solveArm(this.root, arm, target, rotation, pole, weight, alignGrip, (joint, value, amount) => this.setWorld(joint, value, amount));
    }

    public update(delta: number): void {
        this.stanceWeight = Math.min(1, this.stanceWeight + delta / 0.16);
        if (this.settings) {
            this.elapsed += delta * this.speed;
            if (this.elapsed >= this.settings.duration) {
                this.settings = undefined;
                this.support = undefined;
            }
        }
        const settings = this.settings ?? this.stance?.settings;
        const arms = this.arms;
        if (!settings || !arms) return;
        this.root.updateWorldMatrix(true, true);
        const phase = this.settings ? this.elapsed / settings.duration : 0;
        const strikeEnd = 1 - settings.recovery;
        const two = settings.hands === 'two';
        const entry = THREE.MathUtils.smoothstep(phase, 0, settings.windup * 0.65);
        const exit = 1 - THREE.MathUtils.smoothstep(phase, strikeEnd + settings.recovery * 0.5, 1);
        const weight = two ? THREE.MathUtils.smoothstep(this.stanceWeight, 0, 1) : entry * exit;
        const pose = samplePose(settings, phase);
        const rootRotation = this.root.getWorldQuaternion(new THREE.Quaternion());
        const right = new THREE.Vector3(-1, 0, 0).applyQuaternion(rootRotation);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rootRotation);
        const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(rootRotation);
        const spine = bone(this.root, 'Spine');
        const chest = this.root.getObjectByName('UpperChest') ?? this.root.getObjectByName('Spine1') ?? this.root.getObjectByName('Chest');
        const core = (joint: THREE.Bone, fraction: number) => {
            const rotation = joint.getWorldQuaternion(new THREE.Quaternion());
            const twist = new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(pose.twist * settings.body * fraction));
            const lean = new THREE.Quaternion().setFromAxisAngle(right, THREE.MathUtils.degToRad(-pose.lean * settings.body * fraction));
            this.setWorld(joint, lean.multiply(twist).multiply(rotation), 1);
        };
        core(spine, chest instanceof THREE.Bone ? 0.55 : 1);
        if (chest instanceof THREE.Bone) core(chest, 0.45);
        const head = bone(this.root, 'Head');
        const gaze = new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(-pose.twist * settings.body * 0.6));
        this.setWorld(head, gaze.multiply(head.getWorldQuaternion(new THREE.Quaternion())), 1);
        const amplitude = settings.arc / (settings.style === 'overhead' ? 150 : 120);
        const blade = new THREE.Vector3().addScaledVector(right, pose.blade[0] * amplitude)
            .addScaledVector(up, pose.blade[1]).addScaledVector(forward, pose.blade[2]).normalize();
        const diagonal = settings.style !== 'overhead';
        const cutNormal = diagonal
            ? up.clone().addScaledVector(right, settings.style === 'reverse' ? 0.95 : -0.95).normalize()
            : right.clone().negate();
        // A fixed cutting-plane normal avoids changing wrist roll as the blade crosses the torso.
        const across = cutNormal.projectOnPlane(blade).normalize();
        const fingerDirection = across.clone().cross(blade).normalize();
        const socketRotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, blade, fingerDirection));
        const rightShoulder = arms.right.upper.getWorldPosition(new THREE.Vector3());
        const leftShoulder = arms.left.upper.getWorldPosition(new THREE.Vector3());
        const length = rightShoulder.distanceTo(arms.right.forearm.getWorldPosition(new THREE.Vector3()))
            + arms.right.forearm.getWorldPosition(new THREE.Vector3()).distanceTo(arms.right.hand.getWorldPosition(new THREE.Vector3()));
        const center = rightShoulder.clone().lerp(leftShoulder, 0.5);
        const reach = settings.reach / 0.75;
        const handTarget = center.addScaledVector(right, pose.hand[0] * length)
            .addScaledVector(up, pose.hand[1] * length + settings.height)
            .addScaledVector(forward, Math.max(0.4, pose.hand[2] * reach) * length);
        const socket = this.root.getObjectByName('WeaponSocket');
        if (!socket) { this.cancel(); throw new Error('The equipped item was removed during its procedural swing'); }
        const handRotation = socketRotation.multiply(socket.quaternion.clone().invert());
        const pole = right.clone().multiplyScalar(1).addScaledVector(forward, 0.8).addScaledVector(up, -0.2);
        this.solve(arms.right, handTarget, handRotation, pole, weight, diagonal);
        const support = this.support ?? this.stance?.support;
        if (two && support) {
            this.root.updateWorldMatrix(true, true);
            const target = support.getWorldPosition(new THREE.Vector3());
            const supportRotation = support.getWorldQuaternion(new THREE.Quaternion());
            const desired = supportRotation.multiply(arms.left.palmFrame.clone().invert());
            const palmOffset = arms.left.palmVector.clone().multiply(arms.left.hand.getWorldScale(new THREE.Vector3())).applyQuaternion(desired)
                .addScaledVector(arms.left.palmNormal.clone().applyQuaternion(desired), 0.045);
            target.sub(palmOffset);
            this.solve(arms.left, target, desired, right.clone().negate().addScaledVector(forward, 0.8).addScaledVector(up, -0.2), weight, diagonal);
        }
    }
}
