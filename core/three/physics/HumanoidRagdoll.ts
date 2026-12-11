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
    /**
     * The rig's neutral pose (its bones' world matrices standing straight: its bind pose, say): the joints' limits are
     * a person's range from it. Without it the pose it's built in counts as standing straight.
     */
    neutral?: ReadonlyMap<THREE.Object3D, THREE.Matrix4>;
};

/** A turn about an axis of the body standing neutral (x its left, y up, z its front), + by the right hand, in degrees. */
type Range = { axis: [number, number, number]; min: number; max: number };
/**
 * A joint's range from standing neutral: a ball joint's twist about the part itself and turns about two of the body's
 * axes; or a hinge (a knee, an elbow: one way only, nothing else) and how far it bends (degrees).
 */
type JointRange = { twist: [number, number]; turns: [Range, Range] } | { hinge: 'knee' | 'elbow'; bend: [number, number] };

/** One body part: the bone it moves, the bones it spans (to: or as far again up), its radius (a share of the height), the part it hangs on, its joint's range. */
type PartDef = { name: string; from: HumanoidBone; to: HumanoidBone[]; radius: number; parent?: string; reach?: number; joint?: JointRange };

const X: [number, number, number] = [1, 0, 0];
const Y: [number, number, number] = [0, 1, 0];
const Z: [number, number, number] = [0, 0, 1];
const turn = (axis: [number, number, number], min: number, max: number): Range => ({ axis, min, max });

// About +x (its left), + takes a part hanging down back (a leg: extending; a shin: the knee bending) and one pointing
// up forward (the chest, the head: bending forward). About +z (its front), + takes a part hanging down to its left
// and the left arm up. About +y (up), + takes the left arm back and the right arm forward.
const PARTS: PartDef[] = [
    { name: 'pelvis', from: 'hips', to: ['spine', 'chest'], radius: 0.085 },
    { name: 'chest', from: 'spine', to: ['neck', 'head'], radius: 0.095, parent: 'pelvis', joint: { twist: [-30, 30], turns: [turn(X, -25, 50), turn(Z, -25, 25)] } },
    { name: 'head', from: 'head', to: ['headTop'], radius: 0.07, parent: 'chest', reach: 0.14, joint: { twist: [-60, 60], turns: [turn(X, -40, 50), turn(Z, -30, 30)] } },
    ...(['L', 'R'] as const).flatMap((side): PartDef[] => {
        const left = side === 'L';
        // (Mirrored: the right side's turns about y and z are the left's the other way round.)
        const mirror = (min: number, max: number): [number, number] => (left ? [min, max] : [-max, -min]);

        return [
            { name: `upperArm${side}`, from: `upperArm${side}`, to: [`lowerArm${side}`], radius: 0.033, parent: 'chest',
                joint: { twist: [-80, 80], turns: [turn(Y, ...mirror(-120, 50)), turn(Z, ...mirror(-60, 150))] } },
            { name: `lowerArm${side}`, from: `lowerArm${side}`, to: [`hand${side}`], radius: 0.03, parent: `upperArm${side}`, reach: 0.06,
                joint: { hinge: 'elbow', bend: [-3, 145] } },
            { name: `upperLeg${side}`, from: `upperLeg${side}`, to: [`lowerLeg${side}`], radius: 0.045, parent: 'pelvis',
                joint: { twist: [-35, 35], turns: [turn(X, -110, 30), turn(Z, ...mirror(-15, 60))] } },
            { name: `lowerLeg${side}`, from: `lowerLeg${side}`, to: [`foot${side}`], radius: 0.038, parent: `upperLeg${side}`, reach: 0.04,
                joint: { hinge: 'knee', bend: [-3, 140] } },
        ];
    }),
];

const deg = (value: number) => (value * Math.PI) / 180;
/** The joints' raw calls used here (Rapier's wasm set: its JS wrapper offers limits and motors on hinges only, but the
 *  engine takes them per axis on any joint). Axes: Rapier's raw ones (3, 4, 5: the angular x, y, z). */
type RawJoints = {
    jointFrameX1(handle: number): { x: number; y: number; z: number; w: number; free(): void };
    jointSetLimits(handle: number, axis: number, min: number, max: number): void;
    jointConfigureMotorModel(handle: number, axis: number, model: number): void;
    jointConfigureMotorPosition(handle: number, axis: number, target: number, stiffness: number, damping: number): void;
};
/** Rapier's joint axes (its raw ones: the angular three). */
const ANGULAR = [3, 4, 5] as const;

/** A built part: its body, the bone it moves, and that bone's pose on the body (body x offset = the bone's world matrix). */
export type HumanoidRagdollPart = {
    name: string;
    body: RAPIER.RigidBody;
    bone: THREE.Object3D;
    offset: THREE.Matrix4;
    radius: number;
    /** The part it hangs on, and the joint to it. */
    parent?: RAPIER.RigidBody;
    joint?: RAPIER.ImpulseJoint;
    /** Its joint's limits (radians; a ball joint's about its frame's x (along the part: twist), y, z; a hinge's one) and
     *  the pose it was built in (the motors' targets: where `hold` pulls it back to). */
    limits?: [number, number][];
    targets?: number[];
    /** Its joint's a hinge (a knee, an elbow). */
    hinge?: boolean;
};

/**
 * A humanoid model as a ragdoll, in a Rapier world of the caller's: a capsule body per part (pelvis, chest, head,
 * upper / lower arms and legs - from the model's bones, found by name, see HumanoidRig), made where the model stands
 * now. Each joint is Rapier's own: a ball joint whose turns are held to a person's range by the solver (knees and
 * elbows bend one way, nothing spins round; see PARTS), with a motor on each of them pulling back toward the pose it
 * went limp in (`hold`: its stiffness). So the limits and the stiffness are solved with the contacts, not fought
 * against them. Step the world, then sync() poses the bones from the bodies (bones without a body - spine middles,
 * shoulders, hands, feet - ride along with their parents). Works on rigid models (meshes on the bones) and skinned
 * ones alike.
 *
 * Every body's frame is the body standing neutral (its left, up, front) carried on its bone, so standing neutral all
 * the parts' frames are the same, and a joint's turns are measured from there about the body's own axes.
 */
export class HumanoidRagdoll {
    public readonly parts: HumanoidRagdollPart[] = [];
    /** The height it was made at (m, about - from its bones). */
    public readonly height: number;
    private readonly joints: RAPIER.ImpulseJoint[] = [];
    private stiffness = -1;
    private damping = -1;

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

        // The body standing neutral: its left, up and front (a frame: x, y, z).
        const neutral = options.neutral;
        const still = (bone?: THREE.Object3D) => (bone && neutral?.get(bone) ? new THREE.Vector3().setFromMatrixPosition(neutral.get(bone)!) : at(bone));
        const up = (still(bones.head) ?? head).sub(still(bones.hips) ?? hips).normalize();
        const leftLeg = still(bones.upperLegL ?? bones.upperArmL);
        const rightLeg = still(bones.upperLegR ?? bones.upperArmR);
        const left = leftLeg && rightLeg ? leftLeg.sub(rightLeg) : new THREE.Vector3(1, 0, 0).applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()));
        const front = left.clone().cross(up).normalize();

        left.copy(up).cross(front).normalize();

        const standing = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, front));
        const rotationOf = (matrix: THREE.Matrix4) => {
            const rotation = new THREE.Quaternion();

            matrix.decompose(new THREE.Vector3(), rotation, new THREE.Vector3());

            return rotation;
        };

        const mass = options.partMass ?? 6;
        const thickness = options.thickness ?? 1;
        const groups = options.collisionGroups ?? 0x0002fffd;
        const byName = new Map<string, HumanoidRagdollPart>();
        const starts = new Map<string, THREE.Vector3>();
        const along = new Map<string, THREE.Vector3>();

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
            // (Its frame: standing neutral, carried on its bone (the bone's turn since then).)
            const boneNow = rotationOf(bone.matrixWorld);
            const boneNeutral = neutral?.get(bone) ? rotationOf(neutral.get(bone)!) : boneNow;
            const frame = boneNow.clone().multiply(boneNeutral.clone().invert()).multiply(standing);
            const body = rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
                .setTranslation(centre.x, centre.y, centre.z)
                .setRotation({ x: frame.x, y: frame.y, z: frame.z, w: frame.w })
                .setLinearDamping(options.linearDamping ?? 0.1)
                .setAngularDamping(options.angularDamping ?? 0.4)
                .setCcdEnabled(true));
            // (The capsule along the part, in its frame.)
            const way = end.clone().sub(start).normalize();
            const capsule = frame.clone().invert().multiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way));

            rapier.createCollider(RAPIER.ColliderDesc.capsule(Math.max(0.01, length / 2 - radius), radius)
                .setRotation({ x: capsule.x, y: capsule.y, z: capsule.z, w: capsule.w })
                .setMass(mass)
                .setFriction(0.6)
                .setRestitution(0.1)
                .setCollisionGroups(groups), body);

            const offset = new THREE.Matrix4().compose(centre, frame, new THREE.Vector3(1, 1, 1)).invert().multiply(bone.matrixWorld);
            const part: HumanoidRagdollPart = { name: def.name, body, bone, offset, radius };

            this.parts.push(part);
            byName.set(def.name, part);
            starts.set(def.name, start);
            along.set(def.name, way.applyQuaternion(frame.clone().invert()));
        }

        // Where each part meets the one it hangs on (its bone's place): Rapier's joint there, its frame's x along the
        // part, its turns held to the part's range (PARTS) and motored back toward the pose it's built in.
        for (const def of PARTS) {
            const part = byName.get(def.name);
            const parent = def.parent ? byName.get(def.parent) : undefined;
            const point = starts.get(def.name);
            const axis = along.get(def.name);

            if (!part || !parent || !point || !axis || !def.joint) {
                continue;
            }

            // (The pose it's built in, relative to its parent: standing neutral it's none (all the frames the same).)
            const relative = this.turn(parent.body).invert().multiply(this.turn(part.body));

            if (relative.w < 0) {
                relative.set(-relative.x, -relative.y, -relative.z, -relative.w);
            }

            // (Its range, widened to take in the pose it's built in: a pose it was animated into is one it can be in,
            // and a joint starting past a limit would be yanked back at once.)
            const widen = ([min, max]: [number, number], now: number): [number, number] => [Math.min(min, now - 0.05), Math.max(max, now + 0.05)];

            if ('hinge' in def.joint) {
                // A hinge: about the axis square to the part and the body's front (an elbow bends the forearm forward,
                // a knee the shin back), + its bend.
                const forward = new THREE.Vector3(0, 0, 1);
                const hingeAxis = def.joint.hinge === 'elbow' ? axis.clone().cross(forward).normalize() : forward.clone().cross(axis).normalize();
                const hinge = rapier.createImpulseJoint(RAPIER.JointData.revolute(this.local(parent.body, point), this.local(part.body, point), hingeAxis),
                    parent.body, part.body, true) as RAPIER.RevoluteImpulseJoint;
                const now = 2 * Math.atan2(relative.x * hingeAxis.x + relative.y * hingeAxis.y + relative.z * hingeAxis.z, relative.w);
                const limit = widen(def.joint.bend.map(deg) as [number, number], now);

                hinge.setContactsEnabled(false);
                hinge.setLimits(limit[0], limit[1]);
                hinge.configureMotorModel(RAPIER.MotorModel.AccelerationBased);
                this.joints.push(hinge);
                Object.assign(part, { parent: parent.body, joint: hinge, hinge: true, limits: [limit], targets: [now] });
                continue;
            }

            const lockedMoves = RAPIER.JointAxesMask.X | RAPIER.JointAxesMask.Y | RAPIER.JointAxesMask.Z;
            const joint = rapier.createImpulseJoint(RAPIER.JointData.generic(this.local(parent.body, point), this.local(part.body, point), axis, lockedMoves),
                parent.body, part.body, true);

            joint.setContactsEnabled(false);
            this.joints.push(joint);
            part.parent = parent.body;
            part.joint = joint;

            // Its frame (Rapier's, from the axis: the same in both parts' spaces); which of its y and z each of the
            // part's two ranges is about (and which way round).
            const raw = (rapier.impulseJoints as unknown as { raw: RawJoints }).raw;
            const frameRaw = raw.jointFrameX1(joint.handle);
            const jointFrame = new THREE.Quaternion(frameRaw.x, frameRaw.y, frameRaw.z, frameRaw.w);

            frameRaw.free();

            const frameAxis = (index: number) => new THREE.Vector3(index === 0 ? 1 : 0, index === 1 ? 1 : 0, index === 2 ? 1 : 0).applyQuaternion(jointFrame);
            const limits: [number, number][] = [def.joint.twist.map(deg) as [number, number], [-Math.PI * 0.95, Math.PI * 0.95], [-Math.PI * 0.95, Math.PI * 0.95]];

            if (frameAxis(0).dot(axis) < 0) {
                limits[0] = [-limits[0][1], -limits[0][0]];
            }

            const taken = new Set<number>();

            for (const range of def.joint.turns) {
                const direction = new THREE.Vector3(...range.axis);
                const [index, dot] = [1, 2].filter((i) => !taken.has(i))
                    .map((i): [number, number] => [i, frameAxis(i).dot(direction)])
                    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];

                taken.add(index);
                limits[index] = dot >= 0 ? [deg(range.min), deg(range.max)] : [-deg(range.max), -deg(range.min)];
            }

            // The pose it's built in, per axis of its frame (the motors' targets); the limits taking it in.
            const built = jointFrame.clone().invert().multiply(relative).multiply(jointFrame);

            if (built.w < 0) {
                built.set(-built.x, -built.y, -built.z, -built.w);
            }

            part.targets = [built.x, built.y, built.z].map((imaginary) => 2 * Math.asin(THREE.MathUtils.clamp(imaginary, -1, 1)));
            part.targets.forEach((now, i) => { limits[i] = widen(limits[i], now); });
            part.limits = limits;

            ANGULAR.forEach((rawAxis, i) => {
                raw.jointSetLimits(joint.handle, rawAxis, limits[i][0], limits[i][1]);
                raw.jointConfigureMotorModel(joint.handle, rawAxis, RAPIER.MotorModel.AccelerationBased);
            });
        }

        this.hold(0, 0);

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
     * How hard each joint pulls back toward the pose it went limp in (stiffness, 1/s2; 0: limp) and how its turning is
     * damped (1/s: joint friction): its motors' (Rapier's, solved with the limits and contacts). Cheap to call every
     * step: only a change reaches the joints.
     */
    public hold(stiffness: number, damping: number): void {
        if (stiffness === this.stiffness && damping === this.damping) {
            return;
        }

        this.stiffness = stiffness;
        this.damping = damping;

        const raw = (this.rapier.impulseJoints as unknown as { raw: RawJoints }).raw;

        for (const { joint, targets, hinge } of this.parts) {
            if (!joint || !targets) {
                continue;
            }

            if (hinge) {
                (joint as RAPIER.RevoluteImpulseJoint).configureMotorPosition(targets[0], Math.max(0, stiffness), Math.max(0, damping));
                continue;
            }

            ANGULAR.forEach((rawAxis, i) => raw.jointConfigureMotorPosition(joint.handle, rawAxis, targets[i], Math.max(0, stiffness), Math.max(0, damping)));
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
