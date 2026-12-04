import * as THREE from 'three';
import fits from './hatfits.json';
import hair from './assets/hair/catalog.json';
import { AnimatedCharacter, animationSet, disposeObject, loader, requiredAsset, validateLook } from '../runtime';
import type { CharacterPack, CustomizationField } from '../types';
import { addAccessories } from './accessories';
import { addFace } from './face';
import { applyClothingPatterns, CLOTHING_PATTERNS, SHOE_PATTERNS } from '../clothing-patterns';
import { bodyDefaults } from './defaults';

const starter = bodyDefaults('boy');
const authoredFaces = new Set([
    'face-rosy-smile', 'face-sparkle-girl', 'face-playful-wink', 'face-sweet-laugh',
    'face-confident-girl', 'face-soft-smile', 'face-heart-girl', 'face-cheeky-girl',
]);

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
    { id: 'shirt', label: 'Shirt', default: starter.shirt },
    { id: 'pants', label: 'Pants', default: starter.pants },
    { id: 'topPattern', label: 'Shirt pattern', default: starter.topPattern, options: [...CLOTHING_PATTERNS] },
    { id: 'pantsPattern', label: 'Pants pattern', default: 'solid', options: [...CLOTHING_PATTERNS] },
    { id: 'shoes', label: 'Shoes', default: '#eef1ed' },
    { id: 'shoePattern', label: 'Sneaker design', default: 'runner', options: [...SHOE_PATTERNS] },
    { id: 'shoeAccent', label: 'Sneaker accent', default: '#16bfc9' },
    { id: 'expression', label: 'Face artwork', default: 'brave', options: [
        { value: 'brave', label: 'Dig adventurous grin' }, { value: 'custom', label: 'Custom eyes / mouth' },
        ...choices('faces').filter((choice) => choice.value !== 'face-brave-1')
            .sort((a, b) => Number(authoredFaces.has(a.value)) - Number(authoredFaces.has(b.value)))
            .map((choice) => {
                const label = choice.label.replace(/^face /, '');
                return { value: choice.value, label: `${label.charAt(0).toUpperCase()}${label.slice(1)}` };
            }),
    ] },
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
    { id: 'eyeHeight', label: 'Eye height', default: '0.035', range: { min: -0.005, max: 0.1, step: 0.005 } },
    { id: 'eyeSize', label: 'Eye size', default: '0.1', range: { min: 0.07, max: 0.12, step: 0.005 } },
    { id: 'mouthHeight', label: 'Mouth height', default: '-0.09', range: { min: -0.14, max: -0.035, step: 0.005 } },
    { id: 'mouthSize', label: 'Mouth width', default: '0.19', range: { min: 0.12, max: 0.25, step: 0.005 } },
    { id: 'hat', label: 'Hat', default: 'none', options: [{ value: 'none', label: 'No hat' }, ...choices('hats')] },
    { id: 'hair', label: 'Hair front', default: starter.hair, options: [
        { value: 'none', label: 'No front section' }, ...hair.front,
    ] },
    { id: 'hairBack', label: 'Hair back', default: starter.hairBack, options: [
        { value: 'none', label: 'No back section' }, ...hair.back,
    ] },
    { id: 'hairColor', label: 'Hair color', default: starter.hairColor },
    { id: 'hairColorTip', label: 'Hair tip color', default: starter.hairColorTip },
    { id: 'hairScale', label: 'Hair fit scale', default: '1.035', range: { min: 0.95, max: 1.15, step: 0.005 } },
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
                    if (!(material instanceof THREE.MeshStandardMaterial) || !['skin', 'shirt', 'pants', 'shoes', 'sole', 'collar', 'laces'].includes(material.name)) {
                        throw new Error(`Unexpected Studio Humanoid material: ${material.name}`);
                    }
                    const region = material.name === 'sole' ? 'shoes' : material.name === 'collar' ? 'shirt' : material.name;
                    material.color.set(material.name === 'laces' || material.name === 'sole' ? '#f5f4ed' : look[region]);
                    if (material.name === 'collar') material.color.multiplyScalar(0.75);
                }
            });
            applyClothingPatterns(model, look);
            const faceSocket = model.getObjectByName('FaceSocket');
            const hatSocket = model.getObjectByName('HatSocket');
            if (!faceSocket || !hatSocket) throw new Error('Studio Humanoid is missing its face/hat sockets');
            await addFace(faceSocket, look, assets);
            if (look.hat !== 'none') {
                const hatModel = (await loader.loadAsync(requiredAsset(assets, `/hats/${look.hat}.glb`))).scene;
                // Attach before measuring so a later failure still disposes the loaded accessory.
                const hat = new THREE.Group();
                hat.name = 'WardrobeHat';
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
