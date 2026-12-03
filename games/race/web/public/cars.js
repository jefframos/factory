// The Cars tab: every vehicle there is (public/race/models/cars), each a card with its picture; a click puts it in the
// game or takes it out (green: in). The one clicked turns in the preview on the right. Each car graded by how cool it
// is (1 to 5 stars: the game balances on it), and one the starter car (a new player's). Saved to data/cars.json (the
// game's rivals come from it; Vite reloads the game). Ctrl+S saves.
//
// The pictures are rendered here once per model (three.js, off screen) and kept by the server (web/.thumbs).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { api, el, toast } from './shared.js';

// (The published cars are meshopt-packed: raw-assets/models-optimize.json.)
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loaded = new Map();
/** A vehicle's model (loaded once). */
function loadModel(name) {
    if (!loaded.has(name)) loaded.set(name, loader.loadAsync(`/models/cars/${name}.glb`).then((gltf) => gltf.scene));
    return loaded.get(name);
}

/** A scene lit for a car: sky and ground light, a sun. */
function litScene() {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x3a3f4a, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(4, 8, 5);
    scene.add(sun);
    return scene;
}

/** The camera at a three-quarter view of `object`, all of it in sight. */
function frame(camera, object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const radius = size.length() / 2;
    const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.82;
    camera.position.copy(centre).add(new THREE.Vector3(1, 0.55, 1.15).normalize().multiplyScalar(distance));
    camera.near = distance / 50;
    camera.far = distance * 10;
    camera.lookAt(centre);
    camera.updateProjectionMatrix();
    return centre;
}

/** Pictures of the vehicles that have none yet, one at a time, sent to the server; `done(name, url)` for each. */
async function renderThumbs(models, done) {
    const width = 320;
    const height = 240;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 100);
    for (const model of models) {
        try {
            const scene = litScene();
            const object = (await loadModel(model.name)).clone(true);
            scene.add(object);
            frame(camera, object);
            renderer.render(scene, camera);
            const blob = await new Promise((resolve) => renderer.domElement.toBlob(resolve, 'image/png'));
            await fetch(`/api/thumb?name=${encodeURIComponent(model.thumbName)}`, { method: 'POST', body: blob });
            done(model.name, URL.createObjectURL(blob));
        } catch (error) {
            console.warn('thumbnail', model.name, error);
        }
    }
    renderer.dispose();
}

/** The preview: the vehicle on a slow turntable, the mouse to turn it round and zoom. */
function makePreview(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = litScene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.6;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2a303b }));
    scene.add(floor);
    let shown = null;
    let wanted = '';
    const resize = () => {
        const size = canvas.clientWidth;
        if (!size) return;
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(size, size, false);
    };
    new ResizeObserver(resize).observe(canvas);
    renderer.setAnimationLoop(() => {
        controls.update();
        renderer.render(scene, camera);
    });
    return {
        async show(name) {
            wanted = name;
            const object = (await loadModel(name)).clone(true);
            if (wanted !== name) return;
            if (shown) scene.remove(shown);
            shown = object;
            scene.add(object);
            const box = new THREE.Box3().setFromObject(object);
            floor.position.y = box.min.y - 0.01;
            floor.scale.setScalar(box.getSize(new THREE.Vector3()).length() * 0.7);
            controls.target.copy(frame(camera, object));
            return box.getSize(new THREE.Vector3());
        },
    };
}

let dirty = false;
export const hasUnsavedCars = () => dirty;

export async function initCarsTab(root, { gameUrl }) {
    const data = await api('/api/cars');
    const models = await api('/api/models');
    let version = data.version;
    const vehicles = data.vehicles;
    const inGame = new Set(data.cars.filter((name) => vehicles.includes(name)));
    const byName = new Map(models.filter((model) => model.path.startsWith('cars/')).map((model) => [model.path.slice(5).replace(/\.glb$/, ''), model]));
    // (What was previewed and shown last time kept: the editor opens on it.)
    let previewing = vehicles.includes(localStorage.getItem('raceEditor.preview')) ? localStorage.getItem('raceEditor.preview') : data.cars[0] ?? vehicles[0];
    let filter = localStorage.getItem('raceEditor.filter') ?? 'all';
    let order = localStorage.getItem('raceEditor.order') ?? 'model';
    /** How cool each car is (1 to 5; none: not graded yet); the starter car. */
    const grades = { ...(data.grades ?? {}) };
    let starter = data.starter ?? null;

    // Left: how many are in, the buttons; the middle: the cards; right: the preview.
    const count = el('div', { class: 'count' });
    const status = el('div', { id: 'status' });
    const saveButton = el('button', { class: 'primary block', onclick: () => save() }, '💾 Save (Ctrl+S)');
    const orderButton = (value, label) => el('button', { class: 'block', dataset: { order: value }, onclick: () => { order = value; localStorage.setItem('raceEditor.order', value); render(); } }, label);
    const gradeSummary = el('p', { class: 'muted small' });
    /** Five stars: a click grades it (the same star again: not graded). */
    const starsFor = (name, size) => {
        const row = el('div', { class: 'stars', style: { fontSize: `${size}px` } });
        for (let k = 1; k <= 5; k++) {
            row.append(el('span', { class: 'star', dataset: { k }, title: `${k} of 5: how cool it is`, onclick: (event) => {
                event.stopPropagation();
                if (grades[name] === k) delete grades[name];
                else grades[name] = k;
                dirty = true;
                render();
            } }, '★'));
        }
        return row;
    };
    const paintStars = (row, name) => row.querySelectorAll('.star').forEach((star) => star.classList.toggle('on', Number(star.dataset.k) <= (grades[name] ?? 0)));
    const show = (value, label) => el('button', { class: 'block', dataset: { filter: value }, onclick: () => { filter = value; localStorage.setItem('raceEditor.filter', value); render(); } }, label);
    const left = el('aside', { class: 'sidebar left' },
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'In the game'),
            count,
            el('p', { class: 'muted small' }, 'Click a car to put it in the game or take it out (green: in). The rivals are drawn from these.'),
            saveButton,
            status,
            el('button', { class: 'block', onclick: () => window.open(gameUrl, 'race-game') }, '▶ Play')),
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'Pick'),
            el('button', { class: 'block', onclick: () => setAll((name) => name.startsWith('car-')) }, 'All the cars'),
            el('button', { class: 'block', onclick: () => setAll(() => true) }, 'Everything (trucks too)'),
            el('button', { class: 'block', onclick: () => setAll(() => false) }, 'None')),
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'Show'),
            show('all', 'All of them'),
            show('in', 'Only those in the game'),
            show('out', 'Only those left out')),
        el('section', { class: 'card-section stack' },
            el('h2', {}, 'Order'),
            orderButton('model', 'As the models come'),
            orderButton('cool', 'Coolest first'),
            gradeSummary));
    const grid = el('div', { class: 'cars-grid' });
    const middle = el('div', { class: 'stage-area' }, grid);
    const canvas = el('canvas', { id: 'preview' });
    const previewName = el('h3', {});
    const previewInfo = el('p', { class: 'muted small' });
    const previewToggle = el('button', { class: 'block', onclick: () => toggle(previewing) });
    const previewStars = el('div');
    const starterButton = el('button', { class: 'block', onclick: () => {
        starter = previewing;
        inGame.add(previewing);
        dirty = true;
        render();
    } });
    const right = el('aside', { class: 'sidebar right' },
        el('section', { class: 'card-section stack' }, el('h2', {}, 'Preview'), canvas, previewName, previewInfo,
            el('h2', {}, 'How cool (the game balances on it)'), previewStars, previewToggle, starterButton,
            el('p', { class: 'muted small' }, 'Drag to turn it, wheel to zoom.')));
    root.append(left, middle, right);
    const preview = makePreview(canvas);

    const cards = new Map();
    for (const name of vehicles) {
        const model = byName.get(name);
        const picture = model?.thumb ? el('img', { src: `/thumbs/${encodeURIComponent(model.thumb)}`, alt: name }) : el('div', { class: 'no-thumb' }, 'drawing…');
        const card = el('div', { class: 'car-card', title: 'Click: in the game or out', onclick: () => { toggle(name); showPreview(name); } },
            picture,
            el('div', { class: 'name' }, name, el('span', { class: 'kind' }, name.startsWith('truck') ? 'truck' : 'car')),
            starsFor(name, 17),
            el('div', { class: 'starter-badge' }, 'START'),
            el('div', { class: 'tick' }, '✓'));
        cards.set(name, card);
    }

    function render() {
        const shown = vehicles.filter((name) => filter === 'all' || (filter === 'in') === inGame.has(name));
        // (Coolest first: by grade, the ungraded last, the models' order within a grade.)
        if (order === 'cool') shown.sort((a, b) => (grades[b] ?? 0) - (grades[a] ?? 0));
        grid.replaceChildren(...shown.map((name) => cards.get(name)));
        for (const [name, card] of cards) {
            card.classList.toggle('in', inGame.has(name));
            card.classList.toggle('out', !inGame.has(name));
            card.classList.toggle('previewing', name === previewing);
            card.classList.toggle('starter', name === starter);
            paintStars(card.querySelector('.stars'), name);
        }
        for (const button of left.querySelectorAll('[data-order]')) button.classList.toggle('primary', button.dataset.order === order);
        const graded = [...inGame].filter((name) => grades[name]).length;
        gradeSummary.textContent = `${graded} of the ${inGame.size} in the game graded; the starter: ${starter ?? 'none yet (the first car)'}`;
        previewStars.replaceChildren(starsFor(previewing, 30));
        paintStars(previewStars.firstChild, previewing);
        starterButton.textContent = previewing === starter ? '★ The starter car' : 'Make it the starter car';
        starterButton.classList.toggle('primary', previewing === starter);
        for (const button of left.querySelectorAll('[data-filter]')) button.classList.toggle('primary', button.dataset.filter === filter);
        count.textContent = `${inGame.size} of ${vehicles.length}`;
        status.textContent = dirty ? 'Unsaved changes' : 'Saved';
        status.classList.toggle('dirty', dirty);
        previewToggle.textContent = inGame.has(previewing) ? '✓ In the game: take it out' : 'Left out: put it in the game';
        previewToggle.classList.toggle('primary', !inGame.has(previewing));
    }

    function toggle(name) {
        if (inGame.has(name) && name === starter) return toast('The starter car stays in the game: make another the starter first', 'error');
        if (inGame.has(name)) inGame.delete(name);
        else inGame.add(name);
        dirty = true;
        render();
    }

    function setAll(pick) {
        inGame.clear();
        for (const name of vehicles) if (pick(name) || name === starter) inGame.add(name);
        dirty = true;
        render();
    }

    async function showPreview(name) {
        previewing = name;
        localStorage.setItem('raceEditor.preview', name);
        previewName.textContent = name;
        render();
        const size = await preview.show(name);
        if (size && previewing === name) previewInfo.textContent = `${Math.max(size.x, size.z).toFixed(2)} long · ${Math.min(size.x, size.z).toFixed(2)} wide · ${size.y.toFixed(2)} tall (model units)`;
    }

    async function save() {
        if (!inGame.size) return toast('Pick at least one car', 'error');
        try {
            const result = await api('/api/cars', { method: 'PUT', body: JSON.stringify({ cars: vehicles.filter((name) => inGame.has(name)), grades, starter, version }) });
            version = result.version;
            dirty = false;
            render();
            toast(`Saved: ${inGame.size} vehicles in the game`);
        } catch (error) {
            toast(error.message, 'error');
        }
    }

    window.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            void save();
        }
    });

    render();
    void showPreview(previewing);
    // (The pictures still to draw, drawn in the background.)
    const reload = async () => {
        if (dirty) return;
        const fresh = await api('/api/cars');
        version = fresh.version;
        inGame.clear();
        for (const name of fresh.cars) if (vehicles.includes(name)) inGame.add(name);
        for (const key of Object.keys(grades)) delete grades[key];
        Object.assign(grades, fresh.grades ?? {});
        starter = fresh.starter ?? null;
        render();
    };
    const missing = vehicles.map((name) => byName.get(name)).filter((model) => model && !model.thumb).map((model) => ({ name: model.path.slice(5).replace(/\.glb$/, ''), thumbName: model.thumbName }));
    if (missing.length) {
        void renderThumbs(missing, (name, url) => {
            const card = cards.get(name);
            card?.querySelector('.no-thumb')?.replaceWith(el('img', { src: url, alt: name }));
        });
    }
    return { reload };
}
