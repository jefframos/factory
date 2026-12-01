import * as THREE from 'three';
import fits from './hatfits.json';
import hair from './assets/hair/catalog.json';
import { AnimatedCharacter, animationSet, disposeObject, loader, requiredAsset, validateLook } from '../runtime';
import type { CharacterPack, CustomizationField } from '../types';
import { addAccessories } from './accessories';
import { addFace } from './face';

const assets = import.meta.glob<string>('./assets/**/*.{glb,png}', { eager: true, query: '?url', import: 'default' });
const choices = (folder: string) => Object.keys(assets).filter((name) => name.includes(`/${folder}/`)).map((name) => {
    const value = name.split('/').pop()!.replace(/\.[^.]+$/, '');
    return { value, label: value.replace(/[_-]/g, ' ') };
});

const fields: CustomizationField[] = [
    { id: 'body', label: 'Body type', default: 'boy', options: [
        { value: 'boy', label: 'Boy' }, { value: 'girl', label: 'Girl' },
    ] },
    { id: 'skin', label: 'Skin', default: '#eab084' },
    { id: 'shirt', label: 'Shirt', default: '#36a3bd' },
    { id: 'pants', label: 'Pants', default: '#33466b' },
    { id: 'shoes', label: 'Shoes', default: '#eef1ed' },
    { id: 'eyes', label: 'Eyes / brows', default: 'bright', options: [
        { value: 'simple', label: 'Simple' }, { value: 'bright', label: 'Bright' },
        { value: 'happy', label: 'Happy' }, { value: 'focused', label: 'Focused' },
        { value: 'wink', label: 'Wink' }, { value: 'sleepy', label: 'Sleepy' },
    ] },
    { id: 'mouth', label: 'Mouth', default: 'smile', options: [
        { value: 'smile', label: 'Smile' }, { value: 'grin', label: 'Grin' },
        { value: 'open', label: 'Open smile' }, { value: 'neutral', label: 'Neutral' },
        { value: 'surprised', label: 'Surprised' },
    ] },
    { id: 'eyeSpacing', label: 'Eye spacing', default: '0.17', range: { min: 0.11, max: 0.23, step: 0.005 } },
    { id: 'eyeHeight', label: 'Eye height', default: '0.055', range: { min: -0.005, max: 0.1, step: 0.005 } },
    { id: 'eyeSize', label: 'Eye size', default: '0.1', range: { min: 0.07, max: 0.12, step: 0.005 } },
    { id: 'mouthHeight', label: 'Mouth height', default: '-0.09', range: { min: -0.14, max: -0.035, step: 0.005 } },
    { id: 'mouthSize', label: 'Mouth width', default: '0.19', range: { min: 0.12, max: 0.25, step: 0.005 } },
    { id: 'hat', label: 'Hat', default: 'none', options: [{ value: 'none', label: 'No hat' }, ...choices('hats')] },
    { id: 'hair', label: 'Hair front', default: 'none', options: [
        { value: 'none', label: 'No front section' }, ...hair.front,
    ] },
    { id: 'hairBack', label: 'Hair back', default: 'none', options: [
        { value: 'none', label: 'No back section' }, ...hair.back,
    ] },
    { id: 'hairColor', label: 'Hair color', default: '#593825' },
    { id: 'glasses', label: 'Glasses', default: 'none', options: [
        { value: 'none', label: 'No glasses' }, { value: 'frames', label: 'Frames (library)' },
        { value: 'shades', label: 'Shades (library)' },
    ] },
    { id: 'watch', label: 'Watch', default: 'none', options: [
        { value: 'none', label: 'No watch' }, { value: 'round', label: 'Round watch' },
        { value: 'digital', label: 'Digital watch' },
    ] },
    { id: 'accessoryColor', label: 'Accessory color', default: '#263044' },
];

type HatFit = typeof fits.default;
const hatFits: Record<string, Partial<HatFit>> = fits.hats;

const pack: CharacterPack = {
    id: 'block',
    label: 'Studio Humanoid',
    fields,
    async create(look) {
        validateLook(fields, look);
        const model = (await loader.loadAsync(requiredAsset(assets, look.body === 'girl' ? '/studio-girl.glb' : '/block-humanoid.glb'))).scene;
        try {
            model.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                for (const material of [object.material].flat()) {
                    if (!(material instanceof THREE.MeshStandardMaterial) || !['skin', 'shirt', 'pants', 'shoes', 'sole', 'collar'].includes(material.name)) {
                        throw new Error(`Unexpected Studio Humanoid material: ${material.name}`);
                    }
                    const region = material.name === 'sole' ? 'shoes' : material.name === 'collar' ? 'shirt' : material.name;
                    material.color.set(look[region]);
                    if (material.name === 'sole') material.color.multiplyScalar(0.38);
                    if (material.name === 'collar') material.color.multiplyScalar(0.75);
                }
            });
            const faceSocket = model.getObjectByName('FaceSocket');
            const hatSocket = model.getObjectByName('HatSocket');
            if (!faceSocket || !hatSocket) throw new Error('Studio Humanoid is missing its face/hat sockets');
            addFace(faceSocket, look);
            if (look.hat !== 'none') {
                const hatModel = (await loader.loadAsync(requiredAsset(assets, `/hats/${look.hat}.glb`))).scene;
                // Attach before measuring so a later failure still disposes the loaded accessory.
                const hat = new THREE.Group();
                hatSocket.add(hat);
                hat.add(hatModel);
                hatModel.updateMatrixWorld(true);
                const box = new THREE.Box3();
                const inverse = hat.matrixWorld.clone().invert();
                hatModel.traverse((object) => {
                    if (!(object instanceof THREE.Mesh)) return;
                    object.geometry.computeBoundingBox();
                    if (object.geometry.boundingBox) {
                        box.union(object.geometry.boundingBox.clone().applyMatrix4(inverse.clone().multiply(object.matrixWorld)));
                    }
                });
                const size = box.getSize(new THREE.Vector3());
                if (box.isEmpty() || Math.max(size.x, size.z) <= 0) throw new Error(`Hat has no usable geometry: ${look.hat}`);
                const center = box.getCenter(new THREE.Vector3());
                hatModel.position.set(-center.x, -box.min.y, -center.z);
                const fit = { ...fits.default, ...hatFits[look.hat] };
                const headWidth = 0.504;
                hat.scale.setScalar(headWidth * fit.scale / Math.max(size.x, size.z));
                hat.position.set(headWidth * fit.x, headWidth * fit.y, headWidth * fit.z);
                hat.rotation.y = THREE.MathUtils.degToRad(fit.rotationY);
            }
            await addAccessories(model, look, assets);
            const animations = await loader.loadAsync(requiredAsset(assets, '/animations.glb'));
            return new AnimatedCharacter(model, animationSet(animations.animations));
        } catch (error) {
            disposeObject(model);
            throw error;
        }
    },
};

export default pack;
