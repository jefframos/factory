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
        const jobs: { pack: string; item: string; key: string }[] = [];
        for (const id of ['block', 'restaurant', 'dig']) {
            for (const item of catalogFor(await pack(id))) {
                if (item.thumbnail) jobs.push({ pack: id, item: item.id, key: item.thumbnail });
            }
        }
        return jobs;
    },
    async render(id: string, itemId: string): Promise<string> {
        const source = await pack(id);
        const item = catalogFor(source).find((entry) => entry.id === itemId);
        if (!item) throw new Error(`Unknown thumbnail: ${itemId}`);
        character?.dispose();
        const body = source.id === 'block' && item.look.body ? bodyDefaults(item.look.body) : {};
        character = await source.create({ ...defaults(source), ...body, ...item.look });
        character.update(0.2, 0, true, 0);
        character.root.rotation.y = -0.3;
        scene.add(character.root);
        character.root.updateMatrixWorld(true);
        const head = character.root.getObjectByName('Head');
        const focusHead = item.section === 'hair' || item.section === 'hats' || item.section === 'accessories' || item.section === 'face';
        const focusShoes = item.section === 'shoes';
        renderer.clippingPlanes = focusShoes ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.25)] : [];
        if (focusShoes && source.id === 'block') {
            character.root.traverse((object) => {
                if (object instanceof THREE.Mesh) {
                    object.visible = [object.material].flat().some((material) => ['shoes', 'sole', 'laces'].includes(material.name));
                }
            });
        }
        const focusClothing = item.section === 'top' || item.section === 'pants';
        const target = focusHead && head ? head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.06, 0))
            : focusShoes ? new THREE.Vector3(0, 0.13, 0.06)
            : new THREE.Vector3(0, character.metrics.height * (item.section === 'top' ? 0.58 : item.section === 'pants' ? 0.25 : 0.5), 0);
        camera.position.copy(target).add(focusShoes ? new THREE.Vector3(0.8, 0.5, 1.4)
            : new THREE.Vector3(0.1, 0.08, item.section === 'face' ? 1.4 : focusHead ? 2 : focusClothing ? 2.8 : 4.3));
        camera.lookAt(target);
        renderer.render(scene, camera);
        if (focusShoes) {
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 256;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Cannot crop shoe thumbnail: Canvas 2D unavailable');
            context.drawImage(renderer.domElement, 0, 0);
            const pixels = context.getImageData(0, 0, 256, 256).data;
            let left = 256, top = 256, right = -1, bottom = -1;
            for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
                if (pixels[(y * 256 + x) * 4 + 3] < 8) continue;
                left = Math.min(left, x); right = Math.max(right, x);
                top = Math.min(top, y); bottom = Math.max(bottom, y);
            }
            if (right < left || bottom < top) throw new Error(`Empty shoe thumbnail: ${item.id}`);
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
