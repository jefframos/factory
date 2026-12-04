import * as THREE from 'three';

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

/** Short-lived, articulated Verlet ragdoll on the current rig; restores the exact animated pose. */
export class Ragdoll {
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
