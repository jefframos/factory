import * as THREE from 'three';
import { catalogFor, defaults } from '../customization/catalog';
import type { CharacterInstance, CharacterPack } from '../packs/types';
import { bodyDefaults } from '../packs/block/defaults';

const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.debug.onShaderError = (gl, _program, vertex, fragment) => {
    throw new Error(`Thumbnail shader compilation failed: ${gl.getShaderInfoLog(vertex)} ${gl.getShaderInfoLog(fragment)}`);
};
renderer.setSize(256, 256);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0, 0);
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight('#ffffff', '#697992', 2.4));
const light = new THREE.DirectionalLight('#fff0dd', 3);
light.position.set(-3, 5, 5);
scene.add(light);
const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 30);
let character: CharacterInstance | undefined;
const packs = new Map<string, CharacterPack>();

async function pack(id: string): Promise<CharacterPack> {
    let result = packs.get(id);
    if (!result) {
        result = id === 'block' ? (await import('../packs/block')).default
            : id === 'restaurant' ? (await import('../packs/restaurant')).default
            : id === 'dig' ? (await import('../packs/dig')).default : undefined;
        if (!result) throw new Error(`Unknown thumbnail pack: ${id}`);
        packs.set(id, result);
    }
    return result;
}

const api = {
    async jobs() {
        const jobs: { pack: string; item: string; key: string; body?: 'boy' | 'girl' }[] = [];
        for (const id of ['block', 'restaurant', 'dig']) {
            for (const item of catalogFor(await pack(id))) {
                if (item.hidden || item.section === 'body') continue;
                if (item.thumbnailsByBody) {
                    for (const body of ['boy', 'girl'] as const) {
                        jobs.push({ pack: id, item: item.id, key: item.thumbnailsByBody[body], body });
                    }
                } else if (item.thumbnail) jobs.push({ pack: id, item: item.id, key: item.thumbnail });
            }
        }
        return jobs;
    },
    async render(id: string, itemId: string, thumbnailBody?: 'boy' | 'girl'): Promise<string> {
        const source = await pack(id);
        const item = catalogFor(source).find((entry) => entry.id === itemId);
        if (!item) throw new Error(`Unknown thumbnail: ${itemId}`);
        character?.dispose();
        const body = source.id === 'block' && (thumbnailBody || item.look.body) ? bodyDefaults(thumbnailBody ?? item.look.body) : {};
        character = await source.create({ ...defaults(source), ...body, ...item.look,
            ...(item.section === 'hair' && !thumbnailBody ? { hairColor: '#51405f', hairColorTip: '#51405f' } : {}),
        });
        character.update(0.2, 0, true, 0);
        character.root.rotation.y = -0.3;
        scene.add(character.root);
        character.root.updateMatrixWorld(true);
        const head = character.root.getObjectByName('Head');
        const focusShoes = item.section === 'shoes';
        const isolated = item.section !== 'body' && item.section !== 'face';
        renderer.clippingPlanes = [];
        if (item.section === 'headAccessories' || item.section === 'handAccessories') {
            const accessory = character.root.getObjectByName(item.look.watch ? 'Watch' : 'Glasses');
            if (!accessory) throw new Error(`Missing accessory thumbnail geometry: ${item.id}`);
            character.root.attach(accessory);
            accessory.position.set(0, 0, 0);
            accessory.quaternion.identity();
            accessory.scale.setScalar(1);
            const dial = accessory.getObjectByName('WatchDial');
            if (dial) {
                accessory.updateWorldMatrix(true, true);
                const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(dial.getWorldQuaternion(new THREE.Quaternion()));
                accessory.quaternion.setFromUnitVectors(normal, new THREE.Vector3(0, 0, 1));
            }
        }
        if (isolated) {
            const region = item.section === 'top' ? 2 : item.section === 'pants' ? 3 : focusShoes ? 4 : item.section === 'hair' ? 5 : undefined;
            character.root.traverse((object) => {
                if (!(object instanceof THREE.Mesh)) return;
                let ancestor: THREE.Object3D | null = object;
                let accessory = false;
                while (ancestor) {
                    if (ancestor.name === 'WardrobeHat' && item.section === 'hats'
                        || ancestor.name === 'Watch' && !!item.look.watch
                        || ancestor.name === 'Glasses' && !!item.look.glasses) accessory = true;
                    ancestor = ancestor.parent;
                }
                const materials = [object.material].flat();
                const names = item.section === 'hair' ? ['hair'] : item.section === 'top' ? ['shirt', 'collar']
                    : item.section === 'pants' ? ['pants'] : focusShoes ? ['shoes', 'sole', 'laces'] : [];
                const regions = object.geometry.getAttribute('clothingRegion');
                if (source.id === 'restaurant' && regions && region !== undefined) {
                    const indices = object.geometry.index;
                    const kept: number[] = [];
                    const point = new THREE.Vector3();
                    const matches = (i: number) => {
                        const part = regions.getX(i);
                        if (!item.look.outfit) return part === region;
                        if ([2, 3, 4].includes(part)) return true;
                        object.getVertexPosition(i, point).applyMatrix4(object.matrixWorld);
                        return part === 0 && point.y < character!.metrics.shoulder;
                    };
                    for (let i = 0; i < (indices?.count ?? regions.count); i += 3) {
                        const triangle = [0, 1, 2].map((n) => indices ? indices.getX(i + n) : i + n);
                        if (triangle.every(matches)) kept.push(...triangle);
                    }
                    object.geometry.setIndex(kept);
                    object.geometry.clearGroups();
                    object.visible = kept.length > 0;
                } else {
                    object.visible = accessory || materials.some((material) => names.includes(material.name));
                }
            });
        }
        character.root.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        character.root.traverseVisible((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            const point = new THREE.Vector3();
            const indices = object.geometry.index;
            const vertices = object.geometry.getAttribute('position');
            for (let i = 0; i < (indices?.count ?? vertices.count); i++) {
                object.getVertexPosition(indices ? indices.getX(i) : i, point).applyMatrix4(object.matrixWorld);
                bounds.expandByPoint(point);
            }
        });
        if (bounds.isEmpty()) throw new Error(`Empty isolated thumbnail geometry: ${item.id}`);
        const target = item.section === 'face' && head ? head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0))
            : bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const distance = item.section === 'face' ? 1.4 : Math.max(size.x, size.y) * 0.6 / Math.tan(THREE.MathUtils.degToRad(16)) + size.z / 2;
        const angle = focusShoes ? new THREE.Vector3(0.55, 0.45, 1) : new THREE.Vector3(0.3, 0.12, 1);
        camera.position.copy(target).addScaledVector(angle.normalize(), distance);
        camera.lookAt(target);
        renderer.render(scene, camera);
        if (isolated) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 256;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Cannot crop item thumbnail: Canvas 2D unavailable');
            context.drawImage(renderer.domElement, 0, 0);
            const pixels = context.getImageData(0, 0, 256, 256).data;
            let left = 256, top = 256, right = -1, bottom = -1;
            for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
                if (pixels[(y * 256 + x) * 4 + 3] < 8) continue;
                left = Math.min(left, x); right = Math.max(right, x);
                top = Math.min(top, y); bottom = Math.max(bottom, y);
            }
            if (right < left || bottom < top) throw new Error(`Empty item thumbnail: ${item.id}`);
            const width = right - left + 1, height = bottom - top + 1;
            const scale = 232 / Math.max(width, height);
            context.clearRect(0, 0, 256, 256);
            context.drawImage(renderer.domElement, left, top, width, height,
                (256 - width * scale) / 2, (256 - height * scale) / 2, width * scale, height * scale);
            return canvas.toDataURL('image/png').split(',')[1];
        }
        return renderer.domElement.toDataURL('image/png').split(',')[1];
    },
};
declare global { interface Window { customizationThumbnails: typeof api } }
window.customizationThumbnails = api;
