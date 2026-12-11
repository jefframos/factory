import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { findHumanoidBones, type HumanoidBone } from './HumanoidRig';

/** How a humanoid ragdoll is built. */
export type HumanoidRagdollOptions = {
    /** Every part's mass (kg) - all the same: the solver can't hold a big mass ratio across a joint. */
    partMass?: number;
    linearDamping?: number;
    angularDamping?: number;
    /** The parts' thickness, a multiple of the usual. */
    thickness?: number;
    /** Its colliders' Rapier collision groups (default: they hit everything but each other). */
    collisionGroups?: number;
    /** Bones given by hand (the rest are found by name, see HumanoidRig). */
    bones?: Partial<Record<HumanoidBone, THREE.Object3D>>;
};

/**
 * How far a joint turns from its pose as built (radians), as a person's would: bend about the body's
 * left-right axis (+ = the part's far end goes back for a part hanging down, forward for one pointing
 * up), spread about its front-back axis (+ = out to its own side), twist about the part itself.
 */
export type HumanoidJointLimits = { bend: [number, number]; spread: [number, number]; twist: [number, number] };

/** One body part: the bone it moves, the bones it spans (to: or as far again up), its radius (a share of the height), the part it hangs on, its joint's limits. */
type PartDef = { name: string; from: HumanoidBone; to: HumanoidBone[]; radius: number; parent?: string; reach?: number; limits?: HumanoidJointLimits };

const deg = (value: number) => (value * Math.PI) / 180;
const range = (min: number, max: number): [number, number] => [deg(min), deg(max)];

const PARTS: PartDef[] = [
    { name: 'pelvis', from: 'hips', to: ['spine', 'chest'], radius: 0.085 },
    { name: 'chest', from: 'spine', to: ['neck', 'head'], radius: 0.095, parent: 'pelvis', limits: { bend: range(-25, 50), spread: range(-25, 25), twist: range(-30, 30) } },
    { name: 'head', from: 'head', to: ['headTop'], radius: 0.07, parent: 'chest', reach: 0.14, limits: { bend: range(-40, 50), spread: range(-30, 30), twist: range(-60, 60) } },
    ...(['L', 'R'] as const).flatMap((side): PartDef[] => {
        // Spread is out to the part's own side: the right side's mirrored.
        const out = (min: number, max: number) => (side === 'L' ? range(min, max) : range(-max, -min));

        return [
            { name: `upperArm${side}`, from: `upperArm${side}`, to: [`lowerArm${side}`], radius: 0.033, parent: 'chest', limits: { bend: range(-150, 50), spread: out(-20, 150), twist: range(-70, 70) } },
            { name: `lowerArm${side}`, from: `lowerArm${side}`, to: [`hand${side}`], radius: 0.03, parent: `upperArm${side}`, reach: 0.06, limits: { bend: range(-145, 3), spread: out(-3, 3), twist: range(-60, 60) } },
            { name: `upperLeg${side}`, from: `upperLeg${side}`, to: [`lowerLeg${side}`], radius: 0.045, parent: 'pelvis', limits: { bend: range(-110, 30), spread: out(-15, 60), twist: range(-35, 35) } },
            { name: `lowerLeg${side}`, from: `lowerLeg${side}`, to: [`foot${side}`], radius: 0.038, parent: `upperLeg${side}`, reach: 0.04, limits: { bend: range(-3, 140), spread: out(-3, 3), twist: range(-8, 8) } },
        ];
    }),
];

const UP = new THREE.Vector3(0, 1, 0);

/** A built part: its body, the bone it moves, and that bone's pose on the body (body x offset = the bone's world matrix). */
export type HumanoidRagdollPart = {
    name: string;
    body: RAPIER.RigidBody;
    bone: THREE.Object3D;
    offset: THREE.Matrix4;
    radius: number;
    /** The part it hangs on, and its turn on it as built (parent's turn x rest = its own). */
    parent?: RAPIER.RigidBody;
    rest?: THREE.Quaternion;
    /** Its joint's limits, and the body's left-right and front-back axes in the part's own space (as built). */
    limits?: HumanoidJointLimits;
    side?: THREE.Vector3;
    front?: THREE.Vector3;
};

/**
 * A humanoid model as a ragdoll, in a Rapier world of the caller's: a capsule body per part (pelvis,
 * chest, head, upper / lower arms and legs - from the model's bones, found by name, see HumanoidRig),
 * joined by ball joints held to a person's range (knees and elbows bend one way; see limit), made where the model
 * stands now. Step the world, then sync() poses the bones from the bodies (bones without a body -
 * spine middles, shoulders, hands, feet - ride along with their parents). Works on rigid models
 * (meshes on the bones) and skinned ones alike.
 */
export class HumanoidRagdoll {
    public readonly parts: HumanoidRagdollPart[] = [];
    /** The height it was made at (m, about - from its bones). */
    public readonly height: number;
    private readonly joints: RAPIER.ImpulseJoint[] = [];

    public constructor(private readonly rapier: RAPIER.World, public readonly model: THREE.Object3D, options: HumanoidRagdollOptions = {}) {
        const bones = { ...findHumanoidBones(model), ...options.bones };
        const at = (bone?: THREE.Object3D) => bone?.getWorldPosition(new THREE.Vector3());

        model.updateMatrixWorld(true);

        const head = at(bones.head);
        const hips = at(bones.hips);
        const foot = at(bones.footL ?? bones.lowerLegL);

        if (!head || !hips || !foot) {
            throw new Error('HumanoidRagdoll: the model needs at least Hips, Head and a leg (see HumanoidRig names).');
        }

        // Head to hips to foot is about four fifths of a person's height.
        this.height = (head.distanceTo(hips) + hips.distanceTo(foot)) * 1.23;

        const mass = options.partMass ?? 6;
        const thickness = options.thickness ?? 1;
        const groups = options.collisionGroups ?? 0x0002fffd;
        const byName = new Map<string, HumanoidRagdollPart>();
        const starts = new Map<string, THREE.Vector3>();

        for (const def of PARTS) {
            const bone = bones[def.from];
            const start = at(bone);

            if (!bone || !start) {
                continue;
            }

            // The far end: the next bone; none (or for a head / hand / foot) on along the bone below's way.
            const end = def.to.map((name) => at(bones[name])).find(Boolean) ?? start.clone().add(this.awayFrom(bone, start).multiplyScalar((def.reach ?? 0.1) * this.height));

            if (def.reach && def.to.some((name) => bones[name])) {
                end.add(end.clone().sub(start).normalize().multiplyScalar(def.reach * this.height * 0.5));
            }

            const radius = def.radius * this.height * thickness;
            const length = start.distanceTo(end);
            const centre = start.clone().add(end).multiplyScalar(0.5);
            const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
            const body = rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
                .setTranslation(centre.x, centre.y, centre.z)
                .setRotation({ x: turn.x, y: turn.y, z: turn.z, w: turn.w })
                .setLinearDamping(options.linearDamping ?? 0.1)
                .setAngularDamping(options.angularDamping ?? 0.4));

            rapier.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.01, length / 2 - radius), radius)
                .setMass(mass)
                .setFriction(0.5)
                .setRestitution(0.3)
                .setCollisionGroups(groups), body);

            const offset = new THREE.Matrix4().compose(centre, turn, new THREE.Vector3(1, 1, 1)).invert().multiply(bone.matrixWorld);
            const part: HumanoidRagdollPart = { name: def.name, body, bone, offset, radius };

            this.parts.push(part);
            byName.set(def.name, part);
            starts.set(def.name, start);
        }

        // The body's own axes (left, up, front), for the joint limits.
        const up = head.clone().sub(hips).normalize();
        const leftLeg = at(bones.upperLegL ?? bones.upperArmL);
        const rightLeg = at(bones.upperLegR ?? bones.upperArmR);
        const left = leftLeg && rightLeg ? leftLeg.sub(rightLeg) : new THREE.Vector3(1, 0, 0).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()));
        const front = left.clone().cross(up).normalize();

        left.copy(up).cross(front).normalize();

        // Ball joints where each part meets the one it hangs on (its bone's place).
        for (const def of PARTS) {
            const part = byName.get(def.name);
            const parent = def.parent ? byName.get(def.parent) : undefined;
            const point = starts.get(def.name);

            if (!part || !parent || !point) {
                continue;
            }

            const joint = rapier.createImpulseJoint(RAPIER.JointData.spherical(this.local(part.body, point), this.local(parent.body, point)), part.body, parent.body, true);

            joint.setContactsEnabled(false);
            this.joints.push(joint);
            part.parent = parent.body;
            part.rest = this.turn(parent.body).invert().multiply(this.turn(part.body));
            part.limits = def.limits;

            // The axes in the part's own space, square to the part (its own +Y).
            const own = this.turn(part.body).invert();
            const across = (axis: THREE.Vector3) => {
                const local = axis.clone().applyQuaternion(own);

                return local.addScaledVector(UP, -local.dot(UP)).normalize();
            };

            part.side = across(left);
            part.front = UP.clone().cross(part.side).normalize();

            if (part.front.dot(across(front)) < 0) {
                part.front.negate();
            }
        }

        // Parents first, so each bone is posed after the one it hangs from.
        const depth = (object: THREE.Object3D) => {
            let count = 0;

            for (let node = object.parent; node; node = node.parent) {
                count++;
            }

            return count;
        };

        this.parts.sort((a, b) => depth(a.bone) - depth(b.bone));
    }

    /** A part's body by name: pelvis, chest, head, upperArmL / R, lowerArmL / R, upperLegL / R, lowerLegL / R. */
    public body(name: string): RAPIER.RigidBody | undefined {
        return this.parts.find((part) => part.name === name)?.body;
    }

    /** A point on a part's body (world) in its own space - for a joint or a rope tied there. */
    public local(body: RAPIER.RigidBody, point: THREE.Vector3): THREE.Vector3 {
        const position = body.translation();
        const rotation = body.rotation();

        return point.clone().sub(new THREE.Vector3(position.x, position.y, position.z)).applyQuaternion(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w).invert());
    }

    /** A point given in a part's own space, where it is now (world). */
    public world(body: RAPIER.RigidBody, point: THREE.Vector3): THREE.Vector3 {
        const position = body.translation();
        const rotation = body.rotation();

        return point.clone().applyQuaternion(new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w)).add(new THREE.Vector3(position.x, position.y, position.z));
    }

    /** The part nearest a point (world). */
    public nearest(point: THREE.Vector3): HumanoidRagdollPart | undefined {
        let best: HumanoidRagdollPart | undefined;
        let bestDistance = Infinity;

        for (const part of this.parts) {
            const position = part.body.translation();
            const distance = point.distanceToSquared(new THREE.Vector3(position.x, position.y, position.z));

            if (distance < bestDistance) {
                best = part;
                bestDistance = distance;
            }
        }

        return best;
    }

    /** A kick: `velocity` (m/s) more on the part nearest `point`, given there (it spins). */
    public knock(point: THREE.Vector3, velocity: THREE.Vector3): void {
        const part = this.nearest(point);

        if (part) {
            // Given within reach of the part (a hit far off its middle would spin a thin limb wildly).
            const centre = part.body.translation();
            const lever = point.clone().sub(new THREE.Vector3(centre.x, centre.y, centre.z)).clampLength(0, part.radius * 1.5);

            part.body.applyImpulseAtPoint(velocity.clone().multiplyScalar(part.body.mass()), lever.add(new THREE.Vector3(centre.x, centre.y, centre.z)), true);
        }
    }

    /** Every part `velocity` (m/s) more, and a random spin up to `spin` (radians/s). */
    public push(velocity: THREE.Vector3, spin = 0): void {
        for (const { body } of this.parts) {
            const now = body.linvel();
            const turning = body.angvel();

            body.setLinvel({ x: now.x + velocity.x, y: now.y + velocity.y, z: now.z + velocity.z }, true);
            body.setAngvel({ x: turning.x + (Math.random() - 0.5) * spin, y: turning.y + (Math.random() - 0.5) * spin, z: turning.z + (Math.random() - 0.5) * spin }, true);
        }
    }

    /**
     * Before a step (limp): each joint's turning against its parent damped (damping, 1/s) and the
     * joint pulled toward its pose as built (stiffness, 1/s2) - 0 and 0 = fully floppy. Done on the
     * two parts' spins, shared equally (so it never overshoots, whatever the part's shape).
     */
    public hold(delta: number, stiffness: number, damping: number): void {
        if (delta <= 0 || (stiffness <= 0 && damping <= 0)) {
            return;
        }

        // The share of the parts' spin difference taken out this step (never all of it).
        const damp = 0.5 * (1 - Math.exp(-Math.max(0, damping) * delta));
        // Kept stable on long steps (a spring on spins overshoots past this).
        const pull = 0.5 * Math.min(Math.max(0, stiffness) * delta, 0.2 / delta);
        const target = new THREE.Quaternion();
        const error = new THREE.Quaternion();
        const change = new THREE.Vector3();

        for (const part of this.parts) {
            if (!part.parent || !part.rest) {
                continue;
            }

            const spin = part.body.angvel();
            const parentSpin = part.parent.angvel();

            change.set(parentSpin.x - spin.x, parentSpin.y - spin.y, parentSpin.z - spin.z).multiplyScalar(damp);

            if (pull > 0) {
                target.copy(this.turn(part.parent)).multiply(part.rest);
                error.copy(target).multiply(this.turn(part.body).invert());

                if (error.w < 0) {
                    error.set(-error.x, -error.y, -error.z, -error.w);
                }

                const sin = Math.sqrt(error.x * error.x + error.y * error.y + error.z * error.z);

                if (sin > 1e-6) {
                    change.add(new THREE.Vector3(error.x, error.y, error.z).multiplyScalar(pull * 2 * Math.atan2(sin, error.w) / sin));
                }
            }

            part.body.setAngvel({ x: spin.x + change.x, y: spin.y + change.y, z: spin.z + change.z }, true);
            part.parent.setAngvel({ x: parentSpin.x - change.x, y: parentSpin.y - change.y, z: parentSpin.z - change.z }, true);
        }
    }

    /**
     * Before a step (limp): every joint kept within its limits (see PARTS) - a joint past one has its
     * turning that way stopped and is eased back, on the two parts' spins (shared equally).
     */
    public limit(delta: number): void {
        if (delta <= 0) {
            return;
        }

        const own = new THREE.Quaternion();
        const turned = new THREE.Quaternion();
        const twist = new THREE.Quaternion();
        const swing = new THREE.Vector3();
        const relative = new THREE.Vector3();
        const change = new THREE.Vector3();

        // Twice round: a parent's correction moves its other joints.
        for (let pass = 0; pass < 2; pass++) {
            for (const part of this.parts) {
                const { parent, rest, limits, side, front } = part;

                if (!parent || !rest || !limits || !side || !front) {
                    continue;
                }

                own.copy(this.turn(part.body));
                // Its turn from its pose as built, in its own space: twist about itself, then swing.
                turned.copy(rest).invert().multiply(this.turn(parent).invert()).multiply(own);

                if (turned.w < 0) {
                    turned.set(-turned.x, -turned.y, -turned.z, -turned.w);
                }

                const twistLength = Math.hypot(turned.y, turned.w);

                twist.set(0, twistLength > 1e-6 ? turned.y / twistLength : 0, 0, twistLength > 1e-6 ? turned.w / twistLength : 1);

                const twistAngle = 2 * Math.atan2(twist.y, twist.w);
                const swung = turned.clone().multiply(twist.clone().invert());

                if (swung.w < 0) {
                    swung.set(-swung.x, -swung.y, -swung.z, -swung.w);
                }

                const sin = Math.hypot(swung.x, swung.y, swung.z);

                swing.set(swung.x, swung.y, swung.z).multiplyScalar(sin > 1e-6 ? (2 * Math.atan2(sin, swung.w)) / sin : 0);

                const spin = part.body.angvel();
                const parentSpin = parent.angvel();

                relative.set(spin.x - parentSpin.x, spin.y - parentSpin.y, spin.z - parentSpin.z).applyQuaternion(own.clone().invert());
                change.set(0, 0, 0);

                const hold = (axis: THREE.Vector3, value: number, [min, max]: [number, number]) => {
                    const rate = relative.dot(axis);

                    if (value > max) {
                        const allowed = Math.max(-8, (-0.25 * (value - max)) / delta);

                        if (rate > allowed) {
                            change.addScaledVector(axis, allowed - rate);
                        }
                    } else if (value < min) {
                        const allowed = Math.min(8, (0.25 * (min - value)) / delta);

                        if (rate < allowed) {
                            change.addScaledVector(axis, allowed - rate);
                        }
                    }
                };

                hold(side, swing.dot(side), limits.bend);
                hold(front, swing.dot(front), limits.spread);
                hold(UP, twistAngle, limits.twist);

                if (change.lengthSq() === 0) {
                    continue;
                }

                change.applyQuaternion(own).multiplyScalar(0.5);
                part.body.setAngvel({ x: spin.x + change.x, y: spin.y + change.y, z: spin.z + change.z }, true);
                parent.setAngvel({ x: parentSpin.x - change.x, y: parentSpin.y - change.y, z: parentSpin.z - change.z }, true);
            }
        }
    }

    /** Kinematic (the bodies follow the bones - see follow) or dynamic (limp - physics moves them, sync poses the bones). */
    public setKinematic(kinematic: boolean): void {
        for (const { body } of this.parts) {
            body.setBodyType(kinematic ? RAPIER.RigidBodyType.KinematicPositionBased : RAPIER.RigidBodyType.Dynamic, true);
        }
    }

    /** Kinematic: each body to where its bone is now, by the next step (so it still knocks things). */
    public follow(): void {
        const matrix = new THREE.Matrix4();
        const position = new THREE.Vector3();
        const rotation = new THREE.Quaternion();
        const scale = new THREE.Vector3();

        for (const part of this.parts) {
            matrix.copy(part.offset).invert().premultiply(part.bone.matrixWorld).decompose(position, rotation, scale);
            part.body.setNextKinematicTranslation(position);
            part.body.setNextKinematicRotation(rotation);
        }
    }

    /** The bones where the bodies are (each body's bone, the others riding along with their parents). */
    public sync(): void {
        const world = new THREE.Matrix4();
        const parentInverse = new THREE.Matrix4();

        for (const part of this.parts) {
            const position = part.body.translation();
            const rotation = part.body.rotation();

            world.compose(new THREE.Vector3(position.x, position.y, position.z), new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w), new THREE.Vector3(1, 1, 1)).multiply(part.offset);

            if (part.bone.parent) {
                parentInverse.copy(part.bone.parent.matrixWorld).invert();
                world.premultiply(parentInverse);
            }

            world.decompose(part.bone.position, part.bone.quaternion, part.bone.scale);
            part.bone.updateMatrixWorld(true);
        }
    }

    /** Its bodies and joints out of the world (the model stays - remove it yourself). */
    public destroy(): void {
        this.joints.forEach((joint) => this.rapier.getImpulseJoint(joint.handle) && this.rapier.removeImpulseJoint(joint, true));
        this.parts.forEach((part) => this.rapier.getRigidBody(part.body.handle) && this.rapier.removeRigidBody(part.body));
        this.joints.length = 0;
        this.parts.length = 0;
    }

    private turn(body: RAPIER.RigidBody): THREE.Quaternion {
        const rotation = body.rotation();

        return new THREE.Quaternion(rotation.x, rotation.y, rotation.z, rotation.w);
    }

    /** The way on past a bone from the bone above it (its parent's place to its own), else its own up. */
    private awayFrom(bone: THREE.Object3D, start: THREE.Vector3): THREE.Vector3 {
        const parent = bone.parent?.getWorldPosition(new THREE.Vector3());
        const away = parent ? start.clone().sub(parent) : new THREE.Vector3();

        return away.lengthSq() > 1e-8 ? away.normalize() : new THREE.Vector3(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
    }
}
