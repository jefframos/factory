// tools.ts: the Tool Studio (tools.html): fitting tools to the characters' hands, out of the gym. A plain stage (sky,
// floor, grid), one character of the pack chosen, standing, walking or running in place, an orbit camera round it, and
// the item editor (weapons/ItemEditor: the equipment list, the swing and trail settings, the hand fit with drag
// handles, video recording, import, save). Saving (baking into weapons/items.json) needs the package's own dev server
// (npm --prefix games/character run dev, port 8010: its item API); elsewhere it previews and exports JSON.
// The level editor shows this page in its Tools tab.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ItemEditor } from './weapons/ItemEditor';
import { defaults } from './customization/catalog';
import type { CharacterInstance, CharacterPack } from './packs/types';
import { META_API } from './tools/item-editor-meta';
import { VehicleStudio } from './vehicles/VehicleStudio';
import './tools.css';

const PACKS: Record<string, () => Promise<{ default: CharacterPack }>> = {
    block: () => import('./packs/block'),
    dig: () => import('./packs/dig'),
    restaurant: () => import('./packs/restaurant'),
};
const VIEW = { position: new THREE.Vector3(2.4, 1.7, 2.8), target: new THREE.Vector3(0, 1, 0) };

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing tool studio element: ${id}`);
    return found;
}

const status = element('status', HTMLOutputElement);
const report = (error: unknown) => {
    console.error(error);
    status.classList.add('error');
    status.value = error instanceof Error ? error.message : String(error);
};
const say = (message: string) => { status.classList.remove('error'); status.value = message; };

const canvas = element('stage', HTMLCanvasElement);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9cce0');
scene.add(new THREE.HemisphereLight('#e5f4ff', '#7b8560', 2.5));
const sun = new THREE.DirectionalLight('#fff0d9', 3);
sun.position.set(4, 8, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#87aa89', roughness: 1 }));
floor.receiveShadow = true;
scene.add(floor);
const grid = new THREE.GridHelper(12, 24, '#5e8271', '#789b80');
grid.position.y = 0.003;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
camera.position.copy(VIEW.position);
const orbit = new OrbitControls(camera, canvas);
orbit.target.copy(VIEW.target);
orbit.enableDamping = true;

let character: CharacterInstance | undefined;
let pack: CharacterPack | undefined;
let loadToken = 0;
const equipment = new ItemEditor({
    scene, camera, canvas, orbit,
    character: () => character, pack: () => pack, grounded: () => true,
    report, status: say,
});
// (The drag handles and markers on: this page is for fitting.)
equipment.setVisible(true);

// ---------------------------------------------------------------- modes: Tools (hand fits), Vehicles (riders)

const vehicles = new VehicleStudio({ scene, camera, canvas, orbit, character: () => character, status: say, report });
let mode: 'tools' | 'vehicles' = 'tools';
/** Tools: the item panel, the tool in hand. Vehicles: the vehicle panel, the character seated (empty-handed). */
async function setMode(next: 'tools' | 'vehicles', vehicle?: string): Promise<void> {
    mode = next;
    const riding = next === 'vehicles';
    element('mode-tools', HTMLButtonElement).classList.toggle('active', !riding);
    element('mode-vehicles', HTMLButtonElement).classList.toggle('active', riding);
    element('weapons-panel', HTMLElement).hidden = riding;
    element('vehicles-panel', HTMLElement).hidden = !riding;
    element('motion-label', HTMLLabelElement).hidden = riding;
    if (riding) {
        equipment.setVisible(false);
        equipment.detach();
        character?.setArmed(false);
        await vehicles.setActive(true, vehicle);
    } else {
        await vehicles.setActive(false);
        equipment.setVisible(true);
        if (character) await equipment.equip();
    }
}

/** The chosen pack's character (its default look), the item equipped again on it. */
async function loadPack(id: string): Promise<void> {
    const token = ++loadToken;
    say('Loading character...');
    try {
        const load = PACKS[id];
        if (!load) throw new Error(`Unknown character pack: ${id}`);
        const next = (await load()).default;
        const made = await next.create(defaults(next));
        if (token !== loadToken) { made.dispose(); return; }
        equipment.detach();
        character?.dispose();
        character = made;
        pack = next;
        scene.add(made.root);
        if (mode === 'vehicles') say(`${next.label}: seated`);
        else {
            say(`${next.label}: pick a tool to fit`);
            await equipment.equip();
        }
    } catch (error) { if (token === loadToken) report(error); }
}

const packSelect = element('pack', HTMLSelectElement);
packSelect.addEventListener('change', () => { void loadPack(packSelect.value); });
const motion = element('motion-preview', HTMLSelectElement);
element('stage-reset', HTMLButtonElement).addEventListener('click', () => {
    camera.position.copy(VIEW.position);
    orbit.target.copy(VIEW.target);
});

const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
};
window.addEventListener('resize', resize);
resize();

let last = performance.now();
const frame = (now: number) => {
    const delta = Math.min((now - last) / 1000, 0.05) * equipment.playbackRate;
    last = now;
    // (Walking or running in place: the clip plays, the character stays on the stage.)
    // (Vehicles: seated, still.)
    if (character && mode === 'vehicles') {
        vehicles.update();
        character.update(delta, 0, true, 0);
    } else if (character && !equipment.frozen) character.update(delta, Number(motion.value), true, 0);
    equipment.update(delta);
    if (!equipment.dragging && orbit.enabled) orbit.update();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

// ---------------------------------------------------------------- meta: what the studio remembers (editor-meta.json)

/** The pack, preview, tool, fit target, speed and camera. Saved (on the package's dev server) a moment after each change. */
interface StudioMeta {
    pack?: string; motion?: string; item?: string; fitTarget?: string; speed?: string; mode?: 'tools' | 'vehicles'; vehicle?: string;
    camera?: { position: number[]; target: number[] };
}
const weaponSelect = element('weapon', HTMLSelectElement);
const fitTarget = element('item-fit-target', HTMLSelectElement);
const speed = element('item-preview-speed', HTMLSelectElement);
let restoring = true;
let metaTimer: ReturnType<typeof setTimeout> | undefined;
function saveMeta(): void {
    if (restoring) return;
    const meta: StudioMeta = {
        pack: packSelect.value, motion: motion.value, item: weaponSelect.value, fitTarget: fitTarget.value, speed: speed.value,
        mode, vehicle: vehicles.selected,
        camera: { position: camera.position.toArray(), target: orbit.target.toArray() },
    };
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => {
        void fetch(`${META_API}?section=tools`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(meta) })
            .catch(() => { /* not remembered: no harm */ });
    }, 400);
}
for (const control of [packSelect, motion, weaponSelect, fitTarget, speed, element('vehicle', HTMLSelectElement)]) control.addEventListener('change', saveMeta);
for (const [id, next] of [['mode-tools', 'tools'], ['mode-vehicles', 'vehicles']] as const) {
    element(id, HTMLButtonElement).addEventListener('click', () => { void setMode(next).then(saveMeta).catch(report); });
}
orbit.addEventListener('end', saveMeta);

/** A select's value, if it has that option. */
const choose = (select: HTMLSelectElement, value: unknown): boolean => {
    if (typeof value !== 'string' || ![...select.options].some((option) => option.value === value)) return false;
    select.value = value;
    return true;
};
const vector = (value: unknown): value is [number, number, number] => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);

async function restore(): Promise<void> {
    const meta: StudioMeta = await fetch(`${META_API}?section=tools`).then((response) => (response.ok ? response.json() as Promise<StudioMeta> : {})).catch(() => ({}));
    choose(packSelect, meta.pack);
    choose(motion, meta.motion);
    choose(speed, meta.speed);
    if (vector(meta.camera?.position) && vector(meta.camera?.target)) {
        camera.position.fromArray(meta.camera.position);
        orbit.target.fromArray(meta.camera.target);
    }
    await loadPack(packSelect.value);
    if (meta.item && meta.item !== 'none') await equipment.equipItem(meta.item).catch(() => false);
    if (choose(fitTarget, meta.fitTarget)) fitTarget.dispatchEvent(new Event('change'));
    if (meta.mode === 'vehicles') await setMode('vehicles', meta.vehicle);
}
void restore().finally(() => { restoring = false; });
