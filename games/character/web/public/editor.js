// The level editor: a scene level (levels/*.json, the character package's level/LevelTypes.ts) in 3D, built from the
// game's own level/LevelGeometry.ts (blocks, stairs, the track's rooms and corridors) and core/roads/RoadGrid.ts (road
// tiles), so what's shown is what the game builds.
//
// 👆 Select: click a thing to select it; drag the gizmo to move it (snapped to SNAP); its numbers in the inspector.
// Del deletes, Ctrl+D copies, Esc lets go. ＋ Block / Stairs / Sign / Ladder / Moving platform / Marker add one where the
// view's middle meets the ground.
// Track: ＋ Room / ＋ Corridor put a piece on the selected piece's way out (or the last one's); the gold arrows are the
// ways out: click one to add a room there (Shift: a corridor). Select a piece to set its size, where its way in sits,
// and its way out: through the end or a side wall, how far along, and how high (stairs climb to it). ⚙ Track: where it
// starts, its walls, doors, colours.
// 🛣 Roads: click or drag on the ground to lay road tiles (each one's piece and turn from its neighbours); Shift takes
// them up. Orbit with the right button meanwhile.
// Ctrl+Z / Ctrl+Y undo and redo; Ctrl+S saves (the game reloads with it).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { createGLTFLoader } from './gltf.js';
import { api, el, toast, isModalOpen } from './shared.js';
import { levelBoxes, newPiece, ROAD_KIT } from '/level/LevelGeometry.ts';
import { MARKER_KINDS } from '/level/LevelTypes.ts';
import { ECONOMY_MODELS } from '/economy/EconomyModelList.ts';
import { roadCellAt, roadCellKey, solveRoads } from '/core/roads/RoadGrid.ts';

const SNAP = 0.25;
const UNDO_LIMIT = 100;
const MARKER_COLORS = { spawn: '#ffffff', weapons: '#e0b45a', eggs: '#f2a7c3', 'giant-egg': '#f2c14e', crate: '#c98f52',
    target: '#e58a4d', npc: '#f18536', 'hat-shop': '#b990f4', pickup: '#ffd24b' };
const SELECT_COLOR = '#4c8dff';

// ---------------------------------------------------------------- state

let level;
let levelName = localStorage.getItem('levelEditor.level') ?? 'gym';
let selection = null;
let tool = 'select';
let dirty = false;
const undoStack = [];
const redoStack = [];
let gameUrl = 'http://localhost:8000/';

// ---------------------------------------------------------------- the view

const canvas = document.getElementById('canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9cce0');
scene.add(new THREE.HemisphereLight('#e5f4ff', '#7b8560', 2.5));
const sun = new THREE.DirectionalLight('#fff0d9', 2.6);
sun.position.set(20, 40, 14);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
camera.position.set(18, 26, 34);
const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, 0, 0);
orbit.enableDamping = true;
const world = new THREE.Group();
scene.add(world);
const roadsGroup = new THREE.Group();
scene.add(roadsGroup);
const overlay = new THREE.Group();
scene.add(overlay);
const proxy = new THREE.Object3D();
scene.add(proxy);
const gizmo = new TransformControls(camera, canvas);
gizmo.setTranslationSnap(SNAP);
gizmo.addEventListener('dragging-changed', (event) => {
    orbit.enabled = !event.value;
    if (!event.value) moveSelected();
});
scene.add(gizmo.getHelper ? gizmo.getHelper() : gizmo);

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const materials = new Map();
const material = (color, opacity = 1) => {
    const key = `${color}|${opacity}`;
    let found = materials.get(key);
    if (!found) {
        found = new THREE.MeshStandardMaterial({ color, roughness: 0.85, transparent: opacity < 1, opacity });
        materials.set(key, found);
    }
    return found;
};

function resize() {
    const { clientWidth: width, clientHeight: height } = canvas.parentElement;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---------------------------------------------------------------- building the scene

/** Clears a group, disposing what it made (not the shared box and materials). */
function clear(group) {
    for (const child of [...group.children]) {
        child.traverse((object) => {
            // (Loaded models' copies share their source's geometry and textures: left alone.)
            if (object.userData.shared) return;
            if (object.geometry && object.geometry !== unitBox) object.geometry.dispose();
            if (object.material?.map) { object.material.map.dispose(); object.material.dispose(); }
        });
        group.remove(child);
    }
}

function boxMesh(min, max, color, select, opacity = 1) {
    const mesh = new THREE.Mesh(unitBox, material(color, opacity));
    mesh.scale.set(Math.max(0.01, max[0] - min[0]), Math.max(0.01, max[1] - min[1]), Math.max(0.01, max[2] - min[2]));
    mesh.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    mesh.userData.select = select;
    return mesh;
}

function label(text, color = '#fff6de', width = 2.4) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = 'rgba(23, 37, 61, 0.85)';
    context.beginPath();
    context.roundRect(4, 4, 504, 120, 28);
    context.fill();
    context.fillStyle = color;
    context.font = 'bold 60px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(text, 256, 68);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Mesh(new THREE.PlaneGeometry(width, width / 4), new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }));
}

let solvedTrack;

function build() {
    pickupBuild++;
    clear(world);
    clear(overlay);
    const size = level.ground.size;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: level.ground.color, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.userData.ground = true;
    world.add(ground);
    if (level.ground.grid) {
        const grid = new THREE.GridHelper(size, size, '#5e8271', '#789b80');
        grid.position.y = 0.005;
        world.add(grid);
    }
    const { boxes, track } = levelBoxes(level);
    solvedTrack = track;
    for (const box of boxes) {
        const select = box.source.list === 'track' ? { list: 'track', index: box.source.index } : box.source;
        world.add(boxMesh(box.min, box.max, box.color, select, box.kind === 'ceiling' ? 0.35 : 1));
    }
    level.signs.forEach((sign, index) => {
        const mesh = label(sign.text);
        mesh.position.set(sign.x, sign.y, sign.z);
        mesh.rotation.y = sign.rotation ?? 0;
        mesh.userData.select = { list: 'signs', index };
        world.add(mesh);
    });
    level.ladders.forEach((ladder, index) => {
        world.add(boxMesh([ladder.x - 0.3, 0, ladder.z], [ladder.x + 0.3, ladder.top + 0.5, ladder.z + 0.15], '#8b5a2b', { list: 'ladders', index }));
    });
    level.movers.forEach((mover, index) => {
        const { x, y, z, w, h, d } = mover;
        world.add(boxMesh([x - w / 2, y - h / 2, z - d / 2], [x + w / 2, y + h / 2, z + d / 2], mover.color, { list: 'movers', index }));
        // (Where it swings and bobs.)
        const reach = boxMesh([x - mover.swingX - w / 2, y - h / 2, z - d / 2], [x + mover.swingX + w / 2, y + h / 2 + mover.liftY * 2, z + d / 2],
            mover.color, null, 0.18);
        overlay.add(reach);
    });
    level.markers.forEach((marker, index) => {
        const color = marker.color ?? MARKER_COLORS[marker.kind] ?? '#ffffff';
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1, 16), material(color));
        pin.rotation.x = Math.PI;
        pin.position.set(marker.x, marker.y + 0.5, marker.z);
        pin.userData.select = { list: 'markers', index };
        world.add(pin);
        const tag = label(marker.kind.toUpperCase(), '#fff6de', 1.6);
        tag.position.set(marker.x, marker.y + 1.4, marker.z);
        tag.userData.select = { list: 'markers', index };
        tag.userData.billboard = true;
        world.add(tag);
        if (marker.kind === 'pickup') void showPickup(marker, index);
    });
    if (level.track) buildTrackOverlay();
    buildRoads();
    showSelection();
    renderProblems();
    renderPieceList();
}

/** The track's extras: each piece's name, its way out (a gold arrow: click to add on), the start. */
function buildTrackOverlay() {
    const start = level.track.start;
    const startPin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.2, 4), material('#35b36a'));
    startPin.rotation.x = Math.PI;
    startPin.position.set(start.x, start.y + 0.6, start.z);
    startPin.userData.select = { list: 'trackStart', index: 0 };
    world.add(startPin);
    if (!solvedTrack) return;
    solvedTrack.pieces.forEach((solved, index) => {
        const tag = label(solved.piece.id, '#fff6de', 2.4);
        const middle = [(solved.bounds.min[0] + solved.bounds.max[0]) / 2, (solved.bounds.min[2] + solved.bounds.max[2]) / 2];
        tag.position.set(middle[0], solved.top + 0.8, middle[1]);
        tag.userData.billboard = true;
        tag.userData.select = { list: 'track', index };
        overlay.add(tag);
        // (Each way out with nothing built on it: gold (click: a room on it), or green: it opens into another piece.)
        for (const exit of solved.exits) {
            if (exit.child) continue;
            const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 16), material(exit.join ? '#4cd17a' : '#ffd34d'));
            const angle = exit.turns * Math.PI / 2;
            arrow.position.set(exit.at[0] + Math.sin(angle) * 0.9, exit.at[1] + 1, exit.at[2] + Math.cos(angle) * 0.9);
            // (A cone points up its +y: laid along the way out.)
            arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)));
            if (!exit.join) arrow.userData.exitOf = { index, exit: exit.index };
            overlay.add(arrow);
        }
    });
}

// ---------------------------------------------------------------- pickups (the economy pack)

const pickupSources = new Map();
let pickupBuild = 0;

/** A pickup marker's model over its pin (as the game floats it). */
async function showPickup(marker, index) {
    const build = pickupBuild;
    const name = ECONOMY_MODELS[marker.model] ? marker.model : 'coin';
    let source = pickupSources.get(name);
    if (!source) {
        source = loader.loadAsync(`/economy/${name}.glb`).then((gltf) => gltf.scene);
        pickupSources.set(name, source);
    }
    const model = (await source).clone(true);
    if (build !== pickupBuild) return;
    const { kind, size: defaultSize } = ECONOMY_MODELS[name];
    const size = marker.size ?? defaultSize;
    model.scale.setScalar(size);
    model.position.set(marker.x, marker.y + (kind === 'prop' ? 0 : size * 0.5 + 0.35), marker.z);
    model.traverse((object) => { object.userData.shared = true; object.userData.select = { list: 'markers', index }; });
    world.add(model);
}

// ---------------------------------------------------------------- roads

const loader = createGLTFLoader();
const roadSources = new Map();
let roadBuild = 0;

function roadModel(name) {
    let source = roadSources.get(name);
    if (!source) {
        source = loader.loadAsync(`/roads/${name}.glb`).then((gltf) => gltf.scene);
        roadSources.set(name, source);
    }
    return source;
}

async function buildRoads() {
    const build = ++roadBuild;
    clear(roadsGroup);
    const roads = level.roads;
    if (!roads) return;
    const kit = { ...ROAD_KIT, tile: roads.tile };
    const scale = roads.tile / ROAD_KIT.tile;
    for (const road of solveRoads(roads, kit)) {
        const model = (await roadModel(road.model)).clone(true);
        if (build !== roadBuild) return;
        model.traverse((child) => { child.userData.shared = true; });
        model.position.set(road.x, ROAD_KIT.elevation, road.z);
        model.rotation.y = road.rotationY;
        model.scale.set(scale, 1, scale);
        roadsGroup.add(model);
    }
    if (tool === 'roads') roadsGroup.add(roadGrid());
}

/** The road tiles' grid over the ground (Roads tool). */
function roadGrid() {
    const tile = level.roads.tile;
    const half = Math.ceil(level.ground.size / tile / 2 + 1);
    const points = [];
    for (let i = -half; i <= half + 1; i++) {
        const at = (i - 0.5) * tile;
        points.push(new THREE.Vector3(at, 0.06, (-half - 0.5) * tile), new THREE.Vector3(at, 0.06, (half + 0.5) * tile));
        points.push(new THREE.Vector3((-half - 0.5) * tile, 0.06, at), new THREE.Vector3((half + 0.5) * tile, 0.06, at));
    }
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#2b5db8' }));
    return lines;
}

const hoverCell = boxMesh([-0.5, 0, -0.5], [0.5, 0.08, 0.5], '#4c8dff', null, 0.35);
hoverCell.visible = false;
scene.add(hoverCell);

function paintRoad(point, erase) {
    const roads = level.roads ?? (level.roads = { tile: ROAD_KIT.tile, cells: [] });
    const [i, j] = roadCellAt(point.x, point.z, roads.tile);
    const key = roadCellKey(i, j);
    const index = roads.cells.findIndex(([ci, cj]) => roadCellKey(ci, cj) === key);
    if (erase ? index < 0 : index >= 0) return;
    if (erase) roads.cells.splice(index, 1);
    else roads.cells.push([i, j]);
    markDirty();
    void buildRoads();
}

// ---------------------------------------------------------------- selection

/** The selected thing's data. */
function selected() {
    if (!selection) return null;
    if (selection.list === 'track') return level.track?.pieces[selection.index] ?? null;
    if (selection.list === 'trackStart') return level.track?.start ?? null;
    return level[selection.list]?.[selection.index] ?? null;
}

/** Where the gizmo sits for the selected thing (its x, y, z keys). */
function anchorOf(item, list) {
    if (list === 'blocks' || list === 'stairs') return [item.x, item.base ?? 0, item.z];
    if (list === 'ladders') return [item.x, 0, item.z];
    return [item.x, item.y ?? 0, item.z];
}

function select(next) {
    selection = next && (next.list === 'track' || next.list === 'trackStart' || level[next.list]?.[next.index] !== undefined) ? next : null;
    showSelection();
    renderInspector();
    renderPieceList();
}

function showSelection() {
    clear(selectionGroup);
    gizmo.detach();
    const item = selected();
    if (!item) return;
    if (selection.list === 'track') {
        const solved = solvedTrack?.pieces[selection.index];
        if (solved) {
            const helper = new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(...solved.bounds.min), new THREE.Vector3(...solved.bounds.max)), SELECT_COLOR);
            selectionGroup.add(helper);
        }
        return;
    }
    const [x, y, z] = anchorOf(item, selection.list);
    proxy.position.set(x, y, z);
    gizmo.attach(proxy);
    const highlight = new THREE.Box3();
    world.traverse((object) => {
        const tag = object.userData.select;
        if (object.isMesh && tag && tag.list === selection.list && tag.index === selection.index) highlight.expandByObject(object);
    });
    if (!highlight.isEmpty()) selectionGroup.add(new THREE.Box3Helper(highlight.expandByScalar(0.05), SELECT_COLOR));
}
const selectionGroup = new THREE.Group();
scene.add(selectionGroup);

const snap = (value) => Math.round(value / SNAP) * SNAP;

/** The gizmo let go: the selected thing moves there. */
function moveSelected() {
    const item = selected();
    if (!item || selection.list === 'track') return;
    const [x, y, z] = [snap(proxy.position.x), snap(proxy.position.y), snap(proxy.position.z)];
    edit(() => {
        item.x = x;
        item.z = z;
        if (selection.list === 'blocks' || selection.list === 'stairs') { if (y > 0) item.base = y; else delete item.base; }
        else if (selection.list !== 'ladders') item.y = y;
    });
}

// ---------------------------------------------------------------- editing

function markDirty() {
    dirty = true;
    document.getElementById('dirty').textContent = '● unsaved';
}

/** A change: undoable; the view rebuilt. */
function edit(change, rebuild = true) {
    undoStack.push(JSON.stringify(level));
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    redoStack.length = 0;
    change();
    markDirty();
    if (rebuild) build();
    renderInspector();
}

function undo(from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(level));
    level = JSON.parse(from.pop());
    markDirty();
    if (selection && !selected()) selection = null;
    build();
    renderInspector();
}

/** Where the view's middle meets the ground (snapped). */
function viewPoint() {
    return { x: snap(orbit.target.x), z: snap(orbit.target.z) };
}

const ADD = {
    block: ({ x, z }) => ['blocks', { x, z, w: 2, d: 2, h: 1, color: '#6b9db2' }],
    stairs: ({ x, z }) => ['stairs', { x, z, turns: 0, count: 6, width: 2, rise: 0.25, run: 0.5, color: '#d6c9b0' }],
    sign: ({ x, z }) => ['signs', { text: 'SIGN', x, y: 2.5, z }],
    mover: ({ x, z }) => ['movers', { x, y: 0.5, z, w: 2.4, h: 0.4, d: 2.4, color: '#61b9cf', swingX: 2, speedX: 0.6, liftY: 0, speedY: 0.4 }],
    marker: ({ x, z }) => {
        const kind = document.getElementById('markerKind').value;
        return ['markers', kind === 'pickup' ? { kind, model: 'coin', x, y: 0, z } : { kind, x, y: 0, z }];
    },
};

function add(kind) {
    const at = viewPoint();
    if (kind === 'ladder') {
        // (A ladder needs a block behind it: one comes with it.)
        edit(() => {
            level.blocks.push({ x: at.x, z: at.z - 1, w: 2, d: 2, h: 3, color: '#9aa3ad' });
            level.ladders.push({ x: at.x, z: at.z, top: 3 });
        });
        select({ list: 'ladders', index: level.ladders.length - 1 });
        return;
    }
    const [list, item] = ADD[kind](at);
    edit(() => level[list].push(item));
    select({ list, index: level[list].length - 1 });
}

function ensureTrack() {
    if (level.track) return;
    const at = viewPoint();
    level.track = { start: { x: at.x, y: 0, z: at.z, turns: 0 }, wall: { height: 4, thickness: 0.3, color: '#e8d6b8' },
        floorColor: '#9c6b43', stairColor: '#d6c9b0', door: { width: 2.4, height: 3 }, pieces: [] };
}

/**
 * A new piece on a way out: `at` ({ index: the piece's, exit: which way out }), default the selected piece's (else the
 * last's) first open way out; none open: put in after it (in the chain). `fit`: a join corridor (it runs on to the
 * first piece ahead and opens into it).
 */
function addPiece(kind, at, fit = false) {
    edit(() => {
        ensureTrack();
        const pieces = level.track.pieces;
        const index = at?.index ?? (selection?.list === 'track' ? selection.index : pieces.length - 1);
        const open = solvedTrack?.pieces[index]?.exits.find((exit) => !exit.child && !exit.join);
        const exit = at?.exit ?? open?.index ?? 0;
        let n = pieces.length + 1;
        while (pieces.some((piece) => piece.id === `${kind}-${n}`)) n++;
        const piece = newPiece(kind, `${kind}-${n}`);
        if (fit) { piece.fit = true; piece.id = `join-${n}`; }
        if (index < 0) { pieces.push(piece); selection = { list: 'track', index: 0 }; return; }
        if (exit === 0) {
            // (Its first way out: straight after it in the list (what follows it there comes from elsewhere, or after it).)
            pieces.splice(index + 1, 0, piece);
            selection = { list: 'track', index: index + 1 };
        } else {
            // (A branch: at the end of the list, saying where it comes from.)
            piece.from = { piece: pieces[index].id, exit };
            pieces.push(piece);
            selection = { list: 'track', index: pieces.length - 1 };
        }
    });
    select(selection);
}

/** Renames a piece, and what comes from it. */
function renamePiece(piece, id) {
    if (!id || level.track.pieces.some((other) => other !== piece && other.id === id)) { toast('That name is taken', 'error'); renderInspector(); return; }
    edit(() => {
        for (const other of level.track.pieces) if (other.from?.piece === piece.id) other.from.piece = id;
        piece.id = id;
    });
}

/** Adds a way out to a piece (a branch). */
function addBranch(piece) {
    edit(() => { (piece.branches ??= []).push({ side: 'left', offset: Math.round(piece.length / 2 * 4) / 4, rise: 0 }); });
}

/** Takes a branch away (`k`: its way out's number, 1...), and renumbers what comes from the ones after it. */
function removeBranch(piece, k) {
    edit(() => {
        piece.branches.splice(k - 1, 1);
        if (!piece.branches.length) delete piece.branches;
        for (const other of level.track.pieces) {
            if (other.from?.piece !== piece.id) continue;
            if (other.from.exit === k) delete other.from;
            else if (other.from.exit > k) other.from.exit--;
        }
    });
}

function removeSelected() {
    if (!selection || selection.list === 'trackStart') return;
    const { list, index } = selection;
    edit(() => {
        if (list === 'track') level.track.pieces.splice(index, 1);
        else level[list].splice(index, 1);
    });
    select(null);
}

function duplicateSelected() {
    const item = selected();
    if (!item || selection.list === 'trackStart') return;
    if (selection.list === 'track') {
        edit(() => {
            const copy = structuredClone(item);
            copy.id = `${item.id}-copy`;
            level.track.pieces.splice(selection.index + 1, 0, copy);
        });
        select({ list: 'track', index: selection.index + 1 });
        return;
    }
    const list = selection.list;
    edit(() => level[list].push({ ...structuredClone(item), x: item.x + 1, z: item.z + 1 }));
    select({ list, index: level[list].length - 1 });
}

// ---------------------------------------------------------------- panels

const fields = document.getElementById('fields');

/** A number field: `object[key]`, saved as you type. */
function numberField(object, key, title, step = 0.25, options = {}) {
    const input = el('input', { type: 'number', step, value: object[key] ?? options.empty ?? '' });
    input.addEventListener('change', () => {
        const value = input.valueAsNumber;
        if (!Number.isFinite(value)) return;
        edit(() => {
            const clamped = Math.min(options.max ?? Infinity, Math.max(options.min ?? -Infinity, value));
            if (options.optional && clamped === options.empty) delete object[key];
            else object[key] = clamped;
        });
    });
    return el('label', { class: 'field' }, el('span', {}, title), input);
}
function textField(object, key, title) {
    const input = el('input', { type: 'text', value: object[key] ?? '' });
    input.addEventListener('change', () => edit(() => { object[key] = input.value; }));
    return el('label', { class: 'field' }, el('span', {}, title), input);
}
function colorField(object, key, title, fallback = '#ffffff') {
    const input = el('input', { type: 'color', value: object[key] ?? fallback });
    input.addEventListener('change', () => edit(() => { object[key] = input.value; }));
    return el('label', { class: 'field' }, el('span', {}, title), input);
}
function checkField(object, key, title, invert = false) {
    const input = el('input', { type: 'checkbox' });
    input.checked = invert ? object[key] === false : !!object[key];
    input.addEventListener('change', () => edit(() => {
        if (invert) { if (input.checked) object[key] = false; else delete object[key]; }
        else if (input.checked) object[key] = true; else delete object[key];
    }));
    return el('label', { class: 'field' }, el('span', {}, title), input);
}
function selectField(object, key, title, choices) {
    const input = el('select', {}, choices.map(([value, text]) => new Option(text, value)));
    input.value = String(object[key]);
    input.addEventListener('change', () => edit(() => {
        const number = Number(input.value);
        object[key] = typeof object[key] === 'number' && Number.isFinite(number) ? number : input.value;
    }));
    return el('label', { class: 'field' }, el('span', {}, title), input);
}
const TURNS = [[0, '+Z (0)'], [1, '+X (1)'], [2, '-Z (2)'], [3, '-X (3)']];
const buttons = (...list) => el('div', { class: 'row-buttons' }, list.map(([text, action, title]) => el('button', { onclick: action, title }, text)));
const heading = (text) => el('div', { class: 'section-title' }, text);

function renderInspector() {
    const item = selected();
    const title = document.getElementById('inspectorTitle');
    fields.replaceChildren();
    if (!item) {
        title.textContent = `Level: ${level.name}`;
        fields.append(textField(level, 'name', 'Name'), heading('Ground'),
            numberField(level.ground, 'size', 'Size (m)', 1, { min: 4 }), colorField(level.ground, 'color', 'Colour'),
            checkField(level.ground, 'grid', 'Grid'), heading('Game features'),
            checkField(level.features ?? (level.features = {}), 'boulders', 'Boulder course'), heading('Roads'),
            numberField(level.roads ?? (level.roads = { tile: ROAD_KIT.tile, cells: [] }), 'tile', 'Road tile (m)', 0.5, { min: 2 }),
            buttons(['Clear roads', () => edit(() => { level.roads.cells = []; })]),
            el('p', { class: 'muted small' }, 'Click a thing to select it. Del deletes, Ctrl+D copies.'));
        return;
    }
    const list = selection.list;
    if (list === 'blocks') {
        title.textContent = 'Block';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'), numberField(item, 'base', 'Base (up)', 0.25, { optional: true, empty: 0, min: 0 }),
            numberField(item, 'w', 'Width (x)', 0.1, { min: 0.1 }), numberField(item, 'd', 'Depth (z)', 0.1, { min: 0.1 }),
            numberField(item, 'h', 'Height', 0.1, { min: 0.05 }), colorField(item, 'color', 'Colour'), checkField(item, 'ledge', 'No grabbing its edges', true));
    } else if (list === 'stairs') {
        title.textContent = 'Stairs';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'), numberField(item, 'base', 'Base (up)', 0.25, { optional: true, empty: 0, min: 0 }),
            selectField(item, 'turns', 'Goes toward', TURNS), numberField(item, 'count', 'Steps', 1, { min: 1 }),
            numberField(item, 'rise', 'Rise each (≤ 0.36)', 0.05, { min: 0.05, max: 0.36 }), numberField(item, 'run', 'Run each', 0.05, { min: 0.2 }),
            numberField(item, 'width', 'Width', 0.1, { min: 0.4 }), colorField(item, 'color', 'Colour'));
    } else if (list === 'signs') {
        title.textContent = 'Sign';
        fields.append(textField(item, 'text', 'Text'), numberField(item, 'x', 'x'), numberField(item, 'y', 'y'), numberField(item, 'z', 'z'),
            numberField(item, 'rotation', 'Turn (rad)', Math.PI / 4, { optional: true, empty: 0 }));
    } else if (list === 'ladders') {
        title.textContent = 'Ladder';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z (the block face)'), numberField(item, 'top', 'Top', 0.25, { min: 0.5 }),
            el('p', { class: 'muted small' }, 'It needs a block behind it, its +z face at this z and its top at the ladder\'s.'));
    } else if (list === 'movers') {
        title.textContent = 'Moving platform';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'y', 'y'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width'), numberField(item, 'h', 'Height', 0.1), numberField(item, 'd', 'Depth'),
            numberField(item, 'swingX', 'Swing along x', 0.25), numberField(item, 'speedX', 'Swing speed', 0.05),
            numberField(item, 'liftY', 'Bob up', 0.05), numberField(item, 'speedY', 'Bob speed', 0.05), colorField(item, 'color', 'Colour'));
    } else if (list === 'markers') {
        title.textContent = 'Marker';
        fields.append(selectField(item, 'kind', 'Kind', MARKER_KINDS.map((kind) => [kind, kind])),
            numberField(item, 'x', 'x'), numberField(item, 'y', 'y'), numberField(item, 'z', 'z'));
        if (item.kind === 'pickup') {
            item.model ??= 'coin';
            fields.append(selectField(item, 'model', 'Model', Object.entries(ECONOMY_MODELS).map(([name, { label }]) => [name, label])),
                numberField(item, 'size', 'Size (m)', 0.05, { min: 0.05, optional: true, empty: ECONOMY_MODELS[item.model]?.size }));
        } else fields.append(colorField(item, 'color', 'Colour (targets)', MARKER_COLORS[item.kind]));
    } else if (list === 'trackStart') {
        renderTrackSettings();
        return;
    } else if (list === 'track') {
        renderPiece(item, selection.index);
        return;
    }
    fields.append(buttons(['Copy', duplicateSelected, 'Ctrl+D'], ['Delete', removeSelected, 'Del']));
}

function renderTrackSettings() {
    const track = level.track;
    document.getElementById('inspectorTitle').textContent = 'Track';
    fields.append(heading('Start (the first way in)'), numberField(track.start, 'x', 'x'), numberField(track.start, 'y', 'y (floor)'),
        numberField(track.start, 'z', 'z'), selectField(track.start, 'turns', 'Facing', TURNS),
        heading('Walls'), numberField(track.wall, 'height', 'Height', 0.25, { min: 1 }), numberField(track.wall, 'thickness', 'Thickness', 0.05, { min: 0.05 }),
        colorField(track.wall, 'color', 'Colour'), heading('Doorways'), numberField(track.door, 'width', 'Width', 0.1, { min: 0.8 }),
        numberField(track.door, 'height', 'Height', 0.1, { min: 1.8 }), heading('Colours'), colorField(track, 'floorColor', 'Floors'),
        colorField(track, 'stairColor', 'Stairs'),
        buttons(['Remove the whole track', () => { if (confirm('Remove every room and corridor?')) { edit(() => { delete level.track; }); select(null); } }]));
}

/** A way out's fields: through which wall, where, how far up. */
function exitFields(exit, sides) {
    const help = exit.side === 'end' ? 'Across the end wall, from its middle (+ is left)' : 'Along the wall, from the way in';
    return [selectField(exit, 'side', 'Through', sides), numberField(exit, 'offset', exit.side === 'end' ? 'Across' : 'Along', 0.25),
        el('p', { class: 'muted small' }, help), numberField(exit, 'rise', 'Up (stairs climb to it)', 0.25, { min: 0 })];
}

/** What a way out leads to, in words. */
function exitState(solvedExit) {
    if (!solvedExit) return 'Closed';
    if (solvedExit.child) return `On to ${solvedExit.child}`;
    if (solvedExit.join) return `Opens into ${solvedExit.join}`;
    return 'Open: nothing built on it yet';
}

function renderPiece(piece, index) {
    document.getElementById('inspectorTitle').textContent = `${piece.kind === 'room' ? 'Room' : 'Corridor'} ${index + 1}`;
    const solved = solvedTrack?.pieces[index];
    const sides = [['end', 'The far end'], ['left', 'The left wall'], ['right', 'The right wall']];
    const name = el('input', { type: 'text', value: piece.id });
    name.addEventListener('change', () => renamePiece(piece, name.value.trim()));
    // (Where it comes from: the piece before (default), or any way out of an earlier piece.)
    const from = el('select', {}, [new Option('The piece before (its way out 1)', ''),
        ...level.track.pieces.slice(0, index).flatMap((other) => ['', ...(other.branches ?? [])].map((_exit, k) =>
            new Option(`${other.id}, way out ${k + 1}`, `${other.id}|${k}`)))]);
    from.value = piece.from ? `${piece.from.piece}|${piece.from.exit}` : '';
    from.addEventListener('change', () => edit(() => {
        if (!from.value) delete piece.from;
        else { const [id, k] = from.value.split('|'); piece.from = { piece: id, exit: Number(k) }; }
    }));
    const ways = [];
    if (piece.fit) {
        ways.push(el('p', { class: 'muted small' }, `Runs on to the first piece ahead and opens into it: ${solved?.exits[0]?.join ? `into ${solved.exits[0].join}, ${Math.round(solved.length * 100) / 100} m long` : 'nothing ahead yet (it reaches only pieces before it in the list)'}.`));
    } else {
        ways.push(el('div', { class: 'section-title' }, `Way out 1: ${exitState(solved?.exits.find((exit) => exit.index === 0))}`),
            ...exitFields(piece.exit, [...sides, ['none', 'None (closed)']]));
        (piece.branches ?? []).forEach((branch, b) => {
            ways.push(el('div', { class: 'section-title' }, `Way out ${b + 2}: ${exitState(solved?.exits.find((exit) => exit.index === b + 1))}`),
                ...exitFields(branch, sides), buttons(['Remove this way out', () => removeBranch(piece, b + 1)]));
        });
        ways.push(buttons(['＋ Way out', () => addBranch(piece), 'Another way out: the track branches']));
    }
    fields.append(el('label', { class: 'field' }, el('span', {}, 'Name'), name), selectField(piece, 'kind', 'Kind', [['room', 'Room'], ['corridor', 'Corridor']]),
        el('label', { class: 'field' }, el('span', {}, 'Comes from'), from),
        checkField(piece, 'fit', 'Join: runs on to the piece ahead'),
        heading('Size'), numberField(piece, 'width', 'Width', 0.25, { min: 1 }),
        ...(piece.fit ? [] : [numberField(piece, 'length', 'Length', 0.25, { min: 1 })]),
        numberField(piece, 'height', 'Wall height', 0.25, { optional: true, empty: undefined, min: 1 }),
        numberField(piece, 'entry', 'Way in across (+ left)', 0.25),
        heading('Ways out'), ...ways,
        heading('Look'), checkField(piece, 'noFloor', 'No floor (a pit)'), checkField(piece, 'ceiling', 'Ceiling'),
        colorField(piece, 'floorColor', 'Floor', level.track.floorColor), colorField(piece, 'wallColor', 'Walls', level.track.wall.color),
        buttons(['▲', () => movePiece(index, -1), 'Earlier'], ['▼', () => movePiece(index, 1), 'Later'],
            ['Copy', duplicateSelected, 'Ctrl+D'], ['Delete', removeSelected, 'Del']));
}

function movePiece(index, by) {
    const pieces = level.track.pieces;
    const to = index + by;
    if (to < 0 || to >= pieces.length) return;
    edit(() => { [pieces[index], pieces[to]] = [pieces[to], pieces[index]]; });
    select({ list: 'track', index: to });
}

function renderPieceList() {
    const list = document.getElementById('pieceList');
    list.replaceChildren(...(level.track?.pieces ?? []).map((piece, index) => el('li', {
        class: selection?.list === 'track' && selection.index === index ? 'selected' : '',
        onclick: () => select({ list: 'track', index }),
    }, `${index + 1}. ${piece.from ? '↳ ' : ''}${piece.id}`, el('span', { class: 'kind' }, piece.fit ? 'join'
        : `${piece.exit.side}${piece.exit.rise ? ` ↑${piece.exit.rise}` : ''}${piece.branches?.length ? ` +${piece.branches.length}` : ''}`))));
}

function renderProblems() {
    const problems = [...(solvedTrack?.problems ?? [])];
    for (const ladder of level.ladders) {
        const backed = level.blocks.some((block) => Math.abs(block.z + block.d / 2 - ladder.z) < 1e-6 && block.x - block.w / 2 < ladder.x
            && block.x + block.w / 2 > ladder.x && Math.abs((block.base ?? 0) + block.h - ladder.top) < 1e-6);
        if (!backed) problems.push(`The ladder at ${ladder.x}, ${ladder.z} has no block behind it (the game stops)`);
    }
    for (const stairs of level.stairs) if (stairs.rise > 0.36) problems.push('Some stairs are too steep to walk up');
    if (!level.markers.some((marker) => marker.kind === 'spawn')) problems.push('No spawn marker: the player starts at 0, 0');
    const host = document.getElementById('problems');
    host.replaceChildren(...(problems.length ? problems.map((text) => el('li', {}, text)) : [el('li', { class: 'ok' }, 'None')]));
}

// ---------------------------------------------------------------- pointer

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let down;
let painting = false;

function cast(event) {
    const box = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
}
function groundAt(event) {
    cast(event);
    return raycaster.ray.intersectPlane(groundPlane, new THREE.Vector3());
}

canvas.addEventListener('pointerdown', (event) => {
    down = { x: event.clientX, y: event.clientY };
    if (tool === 'roads' && event.button === 0) {
        const point = groundAt(event);
        if (!point) return;
        painting = true;
        undoStack.push(JSON.stringify(level));
        redoStack.length = 0;
        paintRoad(point, event.shiftKey);
    }
});
canvas.addEventListener('pointermove', (event) => {
    if (tool !== 'roads') return;
    const point = groundAt(event);
    hoverCell.visible = !!point;
    if (!point) return;
    const tile = (level.roads ?? { tile: ROAD_KIT.tile }).tile;
    const [i, j] = roadCellAt(point.x, point.z, tile);
    hoverCell.position.set(i * tile, 0.04, j * tile);
    hoverCell.scale.set(tile, 0.08, tile);
    if (painting) paintRoad(point, event.shiftKey);
});
window.addEventListener('pointerup', (event) => {
    if (painting) { painting = false; build(); return; }
    if (!down || event.target !== canvas || gizmo.dragging) { down = undefined; return; }
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = undefined;
    if (moved > 4 || event.button !== 0 || tool !== 'select') return;
    cast(event);
    const hits = raycaster.intersectObjects([...overlay.children, ...world.children], false);
    for (const hit of hits) {
        if (hit.object.userData.exitOf !== undefined) {
            // (Click: a room on it; Shift: a corridor; Alt: a join corridor (runs on to the piece ahead).)
            if (event.altKey) addPiece('corridor', hit.object.userData.exitOf, true);
            else addPiece(event.shiftKey ? 'corridor' : 'room', hit.object.userData.exitOf);
            return;
        }
        if (hit.object.userData.select) { select(hit.object.userData.select); return; }
        if (hit.object.userData.ground) break;
    }
    select(null);
});

function setTool(next) {
    tool = next;
    for (const button of document.querySelectorAll('[data-tool]')) button.classList.toggle('active', button.dataset.tool === tool);
    orbit.mouseButtons = tool === 'roads'
        ? { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    hoverCell.visible = false;
    if (tool === 'roads') select(null);
    document.getElementById('hint').textContent = tool === 'roads'
        ? 'Roads: click or drag to lay tiles, Shift to take them up. Right drag turns the view.'
        : 'Click to select; drag the gizmo to move. Gold arrows (open ways out): click for a room, Shift a corridor, Alt a join corridor. Green: opens into another piece.';
    void buildRoads();
}

// ---------------------------------------------------------------- keys, buttons

window.addEventListener('keydown', (event) => {
    if (isModalOpen() || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    const ctrl = event.ctrlKey || event.metaKey;
    if (ctrl && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); }
    else if (ctrl && event.key.toLowerCase() === 'z') { event.preventDefault(); undo(undoStack, redoStack); }
    else if (ctrl && event.key.toLowerCase() === 'y') { event.preventDefault(); undo(redoStack, undoStack); }
    else if (ctrl && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicateSelected(); }
    else if (event.key === 'Delete' || event.key === 'Backspace') removeSelected();
    else if (event.key === 'Escape') select(null);
    else if (event.key.toLowerCase() === 'v') setTool('select');
    else if (event.key.toLowerCase() === 'r') setTool('roads');
    else if (event.key.toLowerCase() === 'b') add('block');
});

for (const button of document.querySelectorAll('[data-tool]')) button.addEventListener('click', () => setTool(button.dataset.tool));
for (const button of document.querySelectorAll('[data-add]')) button.addEventListener('click', () => add(button.dataset.add));
document.getElementById('addRoom').addEventListener('click', () => addPiece('room'));
document.getElementById('addCorridor').addEventListener('click', () => addPiece('corridor'));
document.getElementById('addJoin').addEventListener('click', () => addPiece('corridor', undefined, true));
document.getElementById('trackSettings').addEventListener('click', () => {
    if (!level.track) edit(() => ensureTrack());
    select({ list: 'trackStart', index: 0 });
});
document.getElementById('undo').addEventListener('click', () => undo(undoStack, redoStack));
document.getElementById('redo').addEventListener('click', () => undo(redoStack, undoStack));
document.getElementById('save').addEventListener('click', () => void save());
document.getElementById('play').addEventListener('click', () => window.open(`${gameUrl}?level=${encodeURIComponent(levelName)}`, 'level-game'));
document.getElementById('markerKind').append(...MARKER_KINDS.map((kind) => new Option(kind, kind)));
document.getElementById('levelSelect').addEventListener('change', async (event) => {
    if (dirty && !confirm('Leave this level without saving?')) { event.target.value = levelName; return; }
    await open(event.target.value);
});
document.getElementById('newLevel').addEventListener('click', async () => {
    const name = prompt('The new level\'s name (letters, digits, - and _)? It starts as a copy of this one.');
    if (!name || !/^[\w-]+$/.test(name)) return;
    try {
        await api(`/api/scene?name=${name}`, { method: 'PUT', body: JSON.stringify({ ...level, name }) });
        await refreshLevels();
        await open(name);
    } catch (error) { toast(error.message, 'error'); }
});
window.addEventListener('beforeunload', (event) => { if (dirty) event.preventDefault(); });

async function save() {
    try {
        await api(`/api/scene?name=${levelName}`, { method: 'PUT', body: JSON.stringify(level) });
        dirty = false;
        document.getElementById('dirty').textContent = '';
        toast('Saved', 'success');
    } catch (error) { toast(error.message, 'error'); }
}

async function refreshLevels() {
    const names = await api('/api/scenes');
    const picker = document.getElementById('levelSelect');
    picker.replaceChildren(...names.map((name) => new Option(name, name)));
    if (!names.includes(levelName)) levelName = names[0] ?? 'gym';
    picker.value = levelName;
}

async function open(name) {
    level = await api(`/api/scene?name=${name}`);
    level.roads ??= { tile: ROAD_KIT.tile, cells: [] };
    levelName = name;
    localStorage.setItem('levelEditor.level', name);
    document.getElementById('levelSelect').value = name;
    undoStack.length = redoStack.length = 0;
    dirty = false;
    document.getElementById('dirty').textContent = '';
    selection = null;
    build();
    renderInspector();
}

// ---------------------------------------------------------------- start

function frame() {
    orbit.update();
    // (Labels face the camera.)
    for (const group of [world, overlay]) for (const child of group.children) if (child.userData.billboard) child.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
}

try {
    gameUrl = (await api('/api/config')).gameUrl ?? gameUrl;
} catch { /* the default */ }
await refreshLevels();
await open(levelName);
resize();
setTool('select');
frame();
