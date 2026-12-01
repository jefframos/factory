import * as THREE from 'three';
import { disposeObject, loader, requiredAsset } from '../packs/runtime';
import type { ItemDefinition, ItemFit } from './catalog';
import { applyItemFit } from './transforms';

const assets = import.meta.glob<string>('./assets/*.glb', { eager: true, query: '?url', import: 'default' });
export const itemAssetUrl = (asset: string): string => requiredAsset(assets, `/${asset}`);

export class WeaponPreview {
    private holder?: THREE.Group;
    private token = 0;
    private muzzle?: THREE.Mesh;
    private support?: THREE.Group;
    private flashTime = 0;
    public constructor(private readonly assetUrl = itemAssetUrl) {}
    public get target(): THREE.Group | undefined { return this.holder; }
    public get supportTarget(): THREE.Group | undefined { return this.support; }

    public setFit(fit: ItemFit): void {
        if (this.holder) {
            applyItemFit(this.holder, fit);
        }
    }

    public async equip(character: THREE.Group, item?: ItemDefinition, fit?: ItemFit): Promise<void> {
        const token = ++this.token;
        if (this.holder?.parent) disposeObject(this.holder.parent);
        this.holder = undefined;
        this.muzzle = undefined;
        this.support = undefined;
        if (!item) return;
        const source = (await loader.loadAsync(this.assetUrl(item.asset))).scene;
        if (token !== this.token) {
            disposeObject(source);
            return;
        }
        const hand = character.getObjectByName('RightHand');
        // Dig's mitten rig has an index chain but no middle-finger chain.
        const middle = character.getObjectByName('RightHandMiddle1') ?? character.getObjectByName('RightHandIndex1');
        const thumb = character.getObjectByName('RightHandThumb1');
        if (!(hand instanceof THREE.Bone) || !middle || !thumb) {
            disposeObject(source);
            throw new Error('Weapon attachment requires RightHand, a middle/index finger and RightHandThumb1');
        }
        let skeleton: THREE.Skeleton | undefined;
        character.traverse((object) => {
            if (object instanceof THREE.SkinnedMesh && object.skeleton.bones.includes(hand)) skeleton = object.skeleton;
        });
        const bindInverse = (bone: THREE.Object3D) => {
            const index = skeleton?.bones.findIndex((candidate) => candidate === bone) ?? -1;
            return index < 0 ? undefined : skeleton?.boneInverses[index];
        };
        const handInverse = bindInverse(hand);
        const fingerInverse = bindInverse(middle);
        const thumbInverse = bindInverse(thumb);
        if (!handInverse || !fingerInverse || !thumbInverse) {
            disposeObject(source);
            throw new Error('Weapon attachment requires hand and finger bind transforms');
        }
        character.updateMatrixWorld(true);
        const origin = hand.getWorldPosition(new THREE.Vector3());
        // Bind-space directions keep the grip independent of finger animation at equip time.
        const bindDirection = (inverse: THREE.Matrix4) => new THREE.Vector3()
            .setFromMatrixPosition(inverse.clone().invert()).applyMatrix4(handInverse)
            .applyMatrix4(hand.matrixWorld).sub(origin);
        const fingers = bindDirection(fingerInverse);
        const palmLength = fingers.length();
        const forward = fingers.normalize();
        const up = bindDirection(thumbInverse).projectOnPlane(forward).normalize();
        const across = up.clone().cross(forward).normalize();
        if (palmLength < 0.001 || across.lengthSq() < 0.5) {
            disposeObject(source);
            throw new Error('Weapon attachment has a degenerate hand bind frame');
        }
        // Tools are authored along +Y; the pistol barrel is +Z, along the pointing fingers.
        const frame = new THREE.Matrix4().makeBasis(across, up, forward);
        frame.setPosition(origin.clone().addScaledVector(forward, palmLength).addScaledVector(across, 0.045));
        const attachment = new THREE.Group();
        attachment.name = 'WeaponSocket';
        const local = hand.matrixWorld.clone().invert().multiply(frame);
        local.decompose(attachment.position, attachment.quaternion, attachment.scale);
        hand.add(attachment);
        // Geometry is in world-sized units; the bind transform cancels the rig's FBX scale.
        const holder = new THREE.Group();
        attachment.add(holder);
        holder.add(source);
        this.holder = holder;
        try {
            attachment.updateWorldMatrix(true, true);
            const box = new THREE.Box3();
            source.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                object.castShadow = true;
                object.geometry.computeBoundingBox();
                if (object.geometry.boundingBox) {
                    box.union(object.geometry.boundingBox.clone().applyMatrix4(
                        attachment.matrixWorld.clone().invert().multiply(object.matrixWorld),
                    ));
                }
            });
            const size = box.getSize(new THREE.Vector3());
            const max = Math.max(size.x, size.y, size.z);
            if (!Number.isFinite(max) || max <= 0) throw new Error(`Item has no geometry: ${item.id}`);
            source.scale.multiplyScalar(1 / max);
            const support = new THREE.Group();
            support.name = 'SupportHandTarget';
            support.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8),
                new THREE.MeshBasicMaterial({ color: '#ffc16f', wireframe: true, depthTest: false })));
            support.add(new THREE.AxesHelper(0.15));
            applyItemFit(support, item.offHand);
            support.visible = false;
            holder.add(support);
            this.support = support;
            if (item.action === 'shoot' && item.motion === 'clip') {
                const flash = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 6), new THREE.MeshBasicMaterial({ color: '#ffe6a0', toneMapped: false }));
                flash.rotation.x = Math.PI / 2;
                flash.position.set(0, box.max.y / max * 0.5, box.max.z / max + 0.06);
                flash.visible = false;
                holder.add(flash);
                this.muzzle = flash;
            }
            this.setFit(fit ?? item.fit);
        } catch (error) {
            disposeObject(attachment);
            this.holder = undefined;
            throw error;
        }
    }

    public fire(): void { this.flashTime = 0.07; }
    public update(delta: number): void {
        this.flashTime = Math.max(0, this.flashTime - delta);
        if (this.muzzle) this.muzzle.visible = this.flashTime > 0;
    }
    public dispose(): void {
        ++this.token;
        if (this.holder?.parent) disposeObject(this.holder.parent);
        this.holder = undefined;
        this.muzzle = undefined;
        this.support = undefined;
    }
}
