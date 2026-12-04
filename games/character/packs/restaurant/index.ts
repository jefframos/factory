import * as THREE from 'three';
import { AnimatedCharacter, animationSet, disposeObject, loader, requiredAsset, validateLook } from '../runtime';
import type { CharacterPack, CustomizationField } from '../types';
import { applyClothingPatterns, CLOTHING_PATTERNS, SHOE_PATTERNS } from '../clothing-patterns';

const assets = import.meta.glob<string>(['./assets/*.glb', './source/Hat_*.glb'], { eager: true, query: '?url', import: 'default' });
const fields: CustomizationField[] = [
    { id: 'outfit', label: 'Clothing / accessories', default: '01', options: [
        { value: '01', label: 'Casual T-shirt' }, { value: '02', label: 'Jacket' },
        { value: '03', label: 'Summer shorts' }, { value: '04', label: 'Coat and moustache' },
        { value: '05', label: 'Glasses and shorts' }, { value: '06', label: 'Clown costume' },
        { value: '07', label: 'Costume and moustache' }, { value: '08', label: 'Headphones and gloves' },
    ] },
    { id: 'hat', label: 'Hat', default: 'none', options: [
        { value: 'none', label: 'No hat' }, { value: 'Hat_010', label: 'Hat 010' },
        { value: 'Hat_049', label: 'Hat 049' }, { value: 'Hat_057', label: 'Hat 057' },
    ] },
    { id: 'skin', label: 'Skin', default: '#eab084' },
    { id: 'top', label: 'Top', default: '#3f86e0' },
    { id: 'bottom', label: 'Bottom', default: '#39414f' },
    { id: 'topPattern', label: 'Shirt pattern', default: 'solid', options: [...CLOTHING_PATTERNS] },
    { id: 'pantsPattern', label: 'Pants pattern', default: 'solid', options: [...CLOTHING_PATTERNS] },
    { id: 'shoes', label: 'Shoes', default: '#f4f1ea' },
    { id: 'shoePattern', label: 'Sneaker design', default: 'runner', options: [...SHOE_PATTERNS] },
    { id: 'shoeAccent', label: 'Sneaker accent', default: '#16bfc9' },
    { id: 'hair', label: 'Hair', default: '#3a2a20' },
];

const pack: CharacterPack = {
    id: 'restaurant',
    label: 'Restaurant',
    fields,
    async create(look) {
        validateLook(fields, look);
        const model = (await loader.loadAsync(requiredAsset(assets, `/person-${look.outfit}.glb`))).scene;
        try {
            const palette = ['skin', 'top', 'bottom', 'shoes', 'hair'].map((part) => new THREE.Color(look[part]));
            model.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                const from = object.geometry.getAttribute('color');
                if (!from || from.itemSize !== 4) throw new Error('Restaurant mesh has no customization part mask');
                const colors = new Float32Array(from.count * 3);
                const regions = new Float32Array(from.count);
                for (let i = 0; i < from.count; i++) {
                    // Restaurant's COLOR_0 alpha encodes fixed/skin/top/bottom/shoes/hair.
                    const part = Math.round(from.getW(i) * 16);
                    regions[i] = part;
                    if (part === 0) colors.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
                    else {
                        const color = palette[part - 1];
                        if (!color) throw new Error(`Unknown Restaurant color part: ${part}`);
                        const shade = from.getX(i) * 2;
                        colors.set([color.r * shade, color.g * shade, color.b * shade], i * 3);
                    }
                }
                object.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
                object.geometry.setAttribute('clothingRegion', new THREE.BufferAttribute(regions, 1));
                for (const material of [object.material].flat()) {
                    if (material instanceof THREE.MeshStandardMaterial) material.vertexColors = true;
                }
            });
            applyClothingPatterns(model, look);
            if (look.hat !== 'none') {
                const hat = (await loader.loadAsync(requiredAsset(assets, `/source/${look.hat}.glb`))).scene;
                try {
                    const bones = new Map<string, THREE.Bone>();
                    model.traverse((object) => { if (object instanceof THREE.Bone) bones.set(object.name, object); });
                    const meshes: THREE.SkinnedMesh[] = [];
                    hat.traverse((object) => { if (object instanceof THREE.SkinnedMesh) meshes.push(object); });
                    if (!meshes.length) throw new Error('Restaurant hat has no skinned mesh');
                    for (const mesh of meshes) {
                        mesh.name = 'WardrobeHat';
                        const original = mesh.skeleton;
                        const mapped = original.bones.map((bone) => {
                            const target = bones.get(bone.name);
                            if (!target) throw new Error(`Restaurant hat bone not found: ${bone.name}`);
                            return target;
                        });
                        // Share the body's animated bones, retaining the accessory's inverse bind matrices.
                        mesh.bind(new THREE.Skeleton(mapped, original.boneInverses.map((matrix) => matrix.clone())), mesh.bindMatrix);
                        original.dispose();
                        model.add(mesh);
                    }
                } finally {
                    disposeObject(hat);
                }
            }
            const animations = await loader.loadAsync(requiredAsset(assets, '/people-anims.glb'));
            model.scale.setScalar(1.05);
            return new AnimatedCharacter(model, animationSet(animations.animations));
        } catch (error) {
            disposeObject(model);
            throw error;
        }
    },
};

export default pack;
