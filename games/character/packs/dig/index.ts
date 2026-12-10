import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import rigUrl from './assets/characterMedium.fbx?url';
import fits from './hatfits.json';
import { AnimatedCharacter, disposeObject, loader, requiredAsset, validateLook } from '../runtime';
import type { AnimationSet, CharacterPack, CustomizationField } from '../types';
import { faceArtworkOffset } from '../face-layout';

const assets = import.meta.glob<string>('./assets/**/*.{glb,png}', { eager: true, query: '?url', import: 'default' });
const options = (folder: string) => Object.keys(assets).filter((name) => name.includes(`/${folder}/`)).map((name) => {
    const value = name.split('/').pop()!.replace(/\.[^.]+$/, '');
    return { value, label: value.replace(/[_-]/g, ' ') };
});

const fields: CustomizationField[] = [
    { id: 'color', label: 'Body color', default: '#76e31c' },
    { id: 'face', label: 'Face', default: 'face-brave-1', options: options('faces') },
    { id: 'hat', label: 'Hat', default: 'Mining_Helmet', options: [{ value: 'none', label: 'No hat' }, ...options('hats')] },
];

type HatFit = typeof fits.default;
const hatFits: Record<string, Partial<HatFit>> = fits.hats;

const pack: CharacterPack = {
    id: 'dig',
    label: 'Dig / Bandit',
    fields,
    async create(look) {
        validateLook(fields, look);
        const model = await new FBXLoader().loadAsync(rigUrl);
        try {
            const oldMaterials = new Set<THREE.Material>();
            model.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                [object.material].flat().forEach((material) => oldMaterials.add(material));
                object.material = new THREE.MeshStandardMaterial({ color: look.color, roughness: 0.8 });
            });
            oldMaterials.forEach((material) => material.dispose());
            const headBone = model.getObjectByName('Head');
            if (!headBone) throw new Error('Dig rig is missing Head');
            model.updateMatrixWorld(true);
            const scale = headBone.getWorldScale(new THREE.Vector3());
            const holder = new THREE.Group();
            holder.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z);
            holder.position.set(0, 50 / scale.y, 0);
            headBone.add(holder);
            const head = new THREE.Mesh(
                new RoundedBoxGeometry(120, 120, 120, 4, 30),
                new THREE.MeshStandardMaterial({ color: look.color }),
            );
            holder.add(head);
            const texture = await new THREE.TextureLoader().loadAsync(requiredAsset(assets, `/faces/${look.face}.png`));
            texture.colorSpace = THREE.SRGBColorSpace;
            const face = new THREE.Mesh(new THREE.PlaneGeometry(102, 102), new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.5 }));
            face.position.z = 61.2;
            face.position.y = faceArtworkOffset(look.face) * 102;
            head.add(face);
            if (look.hat !== 'none') {
                const hatModel = (await loader.loadAsync(requiredAsset(assets, `/hats/${look.hat}.glb`))).scene;
                holder.add(hatModel);
                const fit = { ...fits.default, ...hatFits[look.hat] };
                // Measure in the hat's authored units, not the head bone's inherited transform.
                holder.remove(hatModel);
                hatModel.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(hatModel);
                const size = box.getSize(new THREE.Vector3());
                const center = box.getCenter(new THREE.Vector3());
                hatModel.position.set(-center.x, -box.min.y, -center.z);
                const hat = new THREE.Group();
                hat.name = 'WardrobeHat';
                hat.add(hatModel);
                hat.scale.setScalar(120 * fit.scale / Math.max(size.x, size.z));
                hat.position.set(120 * fit.x, 60 + 120 * fit.y, 120 * fit.z);
                hat.rotation.y = THREE.MathUtils.degToRad(fit.rotationY);
                holder.add(hat);
            }
            model.updateMatrixWorld(true);
            // Same native rig/head proportions as Dig; a common display scale for both packs.
            model.scale.multiplyScalar(0.005);
            const clip = async (file: string): Promise<THREE.AnimationClip> => {
                const gltf = await loader.loadAsync(requiredAsset(assets, `/animations/${file}.glb`));
                const source = gltf.animations.find((animation) => animation.duration > 0.1);
                if (!source) throw new Error(`Dig animation has no playable clip: ${file}`);
                // Keep the rig's authored vertical pose, but remove horizontal root motion.
                const tracks = source.tracks.filter((track) => !track.name.endsWith('.position') || !/^(Root|HipsCtrl)\./.test(track.name))
                    .map((track) => track.clone());
                return new THREE.AnimationClip(file, source.duration, tracks);
            };
            const [idle, walk, run, jump, fall, land, roll, mine, slash, shoot, aim] = await Promise.all([
                clip('idle'), clip('Walking'), clip('Running'), clip('JumpingUp'), clip('FallingIdle'), clip('Landing'),
                clip('Roll'), clip('StandingPICKAXE'), clip('SwordAttack'), clip('PistolShoot'), clip('PistolAim'),
            ]);
            // (Seated: riding a vehicle. Its horizontal root motion goes like the others'.)
            const sit = await clip('Sitting');
            const clips: AnimationSet = { idle, walk, run, jump, fall, land, roll, mine, slash, shoot, aim, sit };
            return new AnimatedCharacter(model, clips);
        } catch (error) {
            disposeObject(model);
            throw error;
        }
    },
};

export default pack;
