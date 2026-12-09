// editor.js: the lava room editor's page. Two pages:
//  - Map: the whole house, the 50 rooms in order (a board, climbing from room 1 at the bottom to the tower's top), each
//    a layout; a teleporter after every 5th. Each room scored (score.js) against the curve the house aims at. Click a
//    room to pick its layout, double-click to open it.
//  - Room: one layout drawn from plain shapes (no game assets), editable with gizmos as the other editors: W move, E
//    rotate, R size, D duplicate, Del delete, Ctrl+Z undo, Ctrl+S save; and the numbers in the panel.
// Saved layouts are marked `edited` (games/lava/rooms/<id>.json): rebaking from code keeps them.
//
// The room's frame: x across (the walls at +-HALF), z along (in at 0, out at `length`), y up. Seen from above with the
// way in at the bottom, +x is on the left (the player's left, running along +z).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { REACH, FEATURES, features, fit, jump, routeSteps, colliderBox, scoreRoom, targetScore, HOUSE_CURVE } from './score.js';

/** The game's numbers (game/Wing.ts, LavaConfig.ts). */
const HALF = 7.85, ENTRY_X = -3.65, DOOR = { from: 6.5, to: 1.9 }, CEILING = 14;
const DOOR_WIDE = DOOR.from - DOOR.to;
const PENDULUM = { length: 4.2, amplitude: 0.95, head: 1.25 }, STOMPER_RISE = 2.6;
/** LavaConfig TRAMPOLINES and SPINNERS: the pad's size, its bounce's height over the pad; the spinner's hub and bars. */
const TRAMPOLINE = { radius: 1.1, height: 0.55, reach: 2.25 };
const SPINNER = { hubRadius: 0.9, hubHeight: 0.9, armLength: 2.2, armHeight: 0.5, speed: 1.3 };
const COLORS = { floor: '#c9b79c', hidden: '#ffffff', mover: '#1fc8d6', hazard: '#ff3b30', way: '#58f08a', out: '#6aa8ff',
    gem: '#4ee6ff', coin: '#ffd23f', decor: '#6b7282', lava: '#ff5a1f', prop: '#c58f5a' };
const TOY_COLORS = ['#3a86ff', '#2ec27e', '#8f5bff', '#ffc93c', '#ff5fa2', '#1fc8d6'];
const LAYERS = { walls: 'Walls', route: 'Route', off: 'Off route', decor: 'Decor', pickups: 'Pickups', hazards: 'Hazards', labels: 'Labels' };
const SNAP = 0.1, TURN = Math.PI / 2, FINE_TURN = THREE.MathUtils.degToRad(15);
const DIRECTIONS = ['z', 'x', '-z', '-x'];
const UNDO_LIMIT = 100;
const round = v => Math.round(v * 1000) / 1000;

// ---- state ----
const state = {
    rooms: [], house: undefined, houseDirty: false, page: 'map', mapPick: undefined,
    id: undefined, room: undefined, drafts: {}, undo: [], selected: undefined, snap: true, view: '3d', mapView: '3d', corridorPick: undefined,
};

// ---- the session: where you were, kept in this browser (localStorage), as the restaurant editor does ----
// The page, the map's view, the picked room or corridor, the layout open and the piece selected in it, the gizmo's mode,
// snap, the layers shown, and the camera: per place (the map, each layout, each view).
const SESSION_KEY = 'lava-editor.session';
let session = { page: 'map', mapView: '3d', mode: 'translate', snap: true, view: '3d', layers: {}, cameras: {} };
try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    if (saved && typeof saved === 'object') session = { ...session, ...saved, layers: saved.layers ?? {}, cameras: saved.cameras ?? {} };
} catch {
    // (Nothing kept, or not readable: start fresh.)
}
let restoring = true, sessionTimer;
function rememberSession() {
    if (restoring) return;
    clearTimeout(sessionTimer);
    sessionTimer = setTimeout(writeSession, 250);
}
/** The camera's place key: the map, or a layout in a view. */
const cameraPlace = () => (state.page === 'map' ? 'map' : `room:${state.id}:${state.view}`);
function writeSession() {
    if (restoring) return;
    const r = v => Math.round(v * 100) / 100;
    session = {
        ...session, page: state.page, mapView: state.mapView, mapPick: state.mapPick, corridorPick: state.corridorPick, id: state.id,
        selected: state.selected, view: state.view, mode: gizmo.mode, snap: state.snap,
        layers: Object.fromEntries(Object.entries(layers).map(([name, group]) => [name, state.page === 'map' ? session.layers[name] ?? true : group.visible])),
        cameras: { ...session.cameras, [cameraPlace()]: { position: camera.position.toArray().map(r), target: controls.target.toArray().map(r), zoom: r(camera.zoom) } },
    };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* (Full or blocked: not kept.) */ }
}
/** The camera where it was last time here; false if it's never been here. */
function restoreCamera() {
    const saved = session.cameras[cameraPlace()];
    if (!saved) return false;
    camera.position.fromArray(saved.position);
    controls.target.fromArray(saved.target);
    camera.zoom = saved.zoom ?? 1;
    camera.updateProjectionMatrix();
    controls.update();
    return true;
}

// ---- the scene ----
const host = document.getElementById('view');
const mapHost = document.getElementById('map');
const boardHost = document.getElementById('board');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a1d25');
scene.add(new THREE.HemisphereLight('#ffffff', '#40342c', 1.6));
const sun = new THREE.DirectionalLight('#ffffff', 1.6);
sun.position.set(-8, 20, -6);
scene.add(sun);
const perspective = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
const top = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
top.up.set(0, 0, 1);
let camera = perspective;
let controls = new OrbitControls(camera, renderer.domElement);
const layers = Object.fromEntries(Object.keys(LAYERS).map(name => [name, new THREE.Group()]));
for (const group of Object.values(layers)) scene.add(group);
/** Each selectable piece's main mesh (the gizmo's), by its key. */
const pickables = new Map();
let highlight, drag;

const gizmo = new TransformControls(camera, renderer.domElement);
scene.add(gizmo.getHelper());
gizmo.addEventListener('dragging-changed', event => {
    controls.enabled = !event.value;
    if (event.value) {
        pushUndo();
        const object = gizmo.object;
        drag = { key: state.selected, start: structuredClone(editTarget(state.selected)), position: object.position.clone(), yaw: yawOf(object) };
    } else {
        drag = undefined;
        rebuild();
    }
});
gizmo.addEventListener('objectChange', () => {
    if (!drag) return;
    const object = gizmo.object;
    const yaw = wrapAngle(yawOf(object) - drag.yaw);
    const quarter = (((Math.round(yaw / TURN)) % 4) + 4) % 4;
    applyEdit(drag.key, drag.start, {
        mode: gizmo.mode, dx: object.position.x - drag.position.x, dy: object.position.y - drag.position.y, dz: object.position.z - drag.position.z,
        sx: object.scale.x, sy: object.scale.y, sz: object.scale.z, yaw, quarter,
    });
    markDirty();
    showRoomPanel();
});

function resize() {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h);
    perspective.aspect = w / h;
    perspective.updateProjectionMatrix();
    fitTop();
}
function fitTop() {
    const { clientWidth: w, clientHeight: h } = host;
    const length = state.room?.length ?? 30;
    const half = Math.max((length + 6) / 2, ((HALF * 2 + 6) / 2) * (h / Math.max(1, w)));
    top.left = -half * (w / Math.max(1, h)); top.right = half * (w / Math.max(1, h)); top.top = half; top.bottom = -half;
    top.updateProjectionMatrix();
}
function setView(next) {
    state.view = next;
    const length = state.room?.length ?? 30;
    controls.dispose();
    camera = next === 'top' ? top : perspective;
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.addEventListener('change', rememberSession);
    gizmo.camera = camera;
    if (next === 'top') {
        top.position.set(0, 80, length / 2);
        controls.target.set(0, 0, length / 2);
        controls.enableRotate = false;
        top.zoom = 1;
        fitTop();
    } else {
        perspective.position.set(-HALF * 1.6, 16, -10);
        controls.target.set(0, 2, length / 2);
    }
    controls.update();
    if (state.page === 'room') restoreCamera();
    document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === next));
    rememberSession();
}
renderer.setAnimationLoop(() => {
    controls.update();
    // (Zoomed out on the map: the far plane goes with the camera, so the whole house stays drawn.)
    if (camera === perspective && state.page === 'map') {
        const far = Math.max(500, camera.position.distanceTo(controls.target) * 3 + 400);
        if (Math.abs(far - camera.far) > 50) { camera.far = far; camera.updateProjectionMatrix(); }
    }
    renderer.render(scene, camera);
});
new ResizeObserver(resize).observe(host);

/** An object's turn round the vertical (the full -180..180°, not rotation.y's ±90). */
const forward = new THREE.Vector3();
function yawOf(object) {
    forward.set(0, 0, 1).applyQuaternion(object.quaternion);
    return Math.atan2(forward.x, forward.z);
}
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---- keys: what a piece is ----
// `list:index` (route:3, toys:0, movers:1, props:2, gems:0...), `hazards:h:d` (a def of a hazard), `hazards:h` (boulders),
// `spawn`.
function parse(key) {
    const [list, a, b] = key.split(':');
    return { list, index: Number(a), def: b === undefined ? undefined : Number(b) };
}
function typeOf(key) {
    if (key === 'spawn') return 'spawn';
    const { list, index } = parse(key);
    if (list === 'route') return 'hop';
    if (list === 'hazards') return state.room.hazards[index]?.kind;
    return list;
}
/** The record a key edits (an object or an [x, y, z] array, edited in place). */
function editTarget(key) {
    const room = state.room;
    if (key === 'spawn') return room;
    const { list, index, def } = parse(key);
    if (list === 'hazards') return def === undefined ? room.hazards[index] : room.hazards[index]?.defs[def];
    return room[list]?.[index];
}
/** What each kind can do with the gizmo: t move, r rotate, s size. */
const CAN = { hop: 'trs', toys: 'trs', blocks: 'trs', hidden: 'trs', floors: 'trs', movers: 'trs', visuals: 'trs', props: 'tr', decor: 'tr',
    gems: 't', coins: 't', clusters: 't', spawn: 'tr', axes: 'tr', stompers: 'ts', arrows: 'trs', boulders: 't', trampolines: 'ts', spinners: 'ts' };
const NAMES = { hop: 'Jump block', toys: 'Block', blocks: 'Block', hidden: 'Invisible step', floors: 'Entry floor', movers: 'Moving block',
    visuals: 'Visual (no collider)', props: 'Furniture', decor: 'Decor', gems: 'Gem', coins: 'Coin', clusters: 'Coin row', spawn: 'Spawn',
    axes: 'Swinging axe', stompers: 'Stomper', arrows: 'Arrow trap', boulders: 'Boulder ramp', trampolines: 'Trampoline', spinners: 'Spinner' };

// ---- editing ----
/** The gizmo moved, turned or sized a piece: from what it was when the drag began. */
function applyEdit(key, start, e) {
    const type = typeOf(key), r = editTarget(key);
    const move = e.mode === 'translate', turn = e.mode === 'rotate', size = e.mode === 'scale';
    const R = round;
    const swap = () => { if (e.quarter % 2) { r.w = start.d; r.d = start.w; } else { r.w = start.w; r.d = start.d; } };
    const sizeWD = () => { r.w = R(Math.max(0.2, start.w * e.sx)); r.d = R(Math.max(0.2, start.d * e.sz)); };
    switch (type) {
        case 'spawn':
            if (move) r.spawn = [R(start.spawn[0] + e.dx), R(start.spawn[1] + e.dy), R(start.spawn[2] + e.dz)];
            if (turn) r.heading = R(wrapAngle(start.heading + e.yaw));
            break;
        case 'hop': case 'toys': {
            // (Standing on the floor: up grows it; lifted (a base): up moves it.)
            const base = start.base ?? 0;
            if (move) {
                r.x = R(start.x + e.dx); r.z = R(start.z + e.dz);
                if (base > 0) { r.base = R(Math.max(0, base + e.dy)); r.top = R(r.base + start.top - base); } else r.top = R(Math.max(0.1, start.top + e.dy));
            }
            if (size) { sizeWD(); r.top = R(base + Math.max(0.1, (start.top - base) * e.sy)); }
            if (turn) swap();
            break;
        }
        case 'blocks': case 'hidden':
            if (move) {
                r.x = R(start.x + e.dx); r.z = R(start.z + e.dz);
                if (start.base > 0) r.base = R(Math.max(0, start.base + e.dy)); else r.h = R(Math.max(0.1, start.h + e.dy));
            }
            if (size) { sizeWD(); r.h = R(Math.max(0.05, start.h * e.sy)); }
            if (turn) swap();
            break;
        case 'floors':
            if (move) { r.x = R(start.x + e.dx); r.top = R(Math.max(0.1, start.top + e.dy)); }
            if (size) sizeWD();
            if (turn) swap();
            break;
        case 'movers':
            if (move) { r.x = R(start.x + e.dx); r.y = R(start.y + e.dy); r.z = R(start.z + e.dz); }
            if (size) { sizeWD(); r.h = R(Math.max(0.1, start.h * e.sy)); }
            if (turn) swap();
            break;
        case 'visuals':
            if (move) { r.x = R(start.x + e.dx); r.y = R(start.y + e.dy); r.z = R(start.z + e.dz); }
            if (size) { sizeWD(); r.h = R(Math.max(0.05, start.h * e.sy)); }
            if (turn) r.ry = R(wrapAngle(start.ry + e.yaw));
            break;
        case 'props': case 'decor':
            if (move) {
                r.x = R(start.x + e.dx); r.y = R(Math.max(0, start.y + e.dy)); r.z = R(start.z + e.dz);
                if (start.top !== undefined) r.top = R(start.top + (r.y - start.y));
            }
            if (turn) r.turns = (start.turns + e.quarter) % 4;
            break;
        case 'gems': case 'coins':
            if (move) { r[0] = R(start[0] + e.dx); r[1] = R(start[1] + e.dy); r[2] = R(start[2] + e.dz); }
            break;
        case 'clusters':
            if (move) { r.x = R(start.x + e.dx); r.top = R(start.top + e.dy); r.z = R(start.z + e.dz); }
            break;
        case 'axes':
            if (move) { r.x = R(start.x + e.dx); r.top = R(Math.max(0, start.top + e.dy)); r.z = R(start.z + e.dz); }
            if (turn) r.axis = e.quarter % 2 ? (start.axis === 'x' ? 'z' : 'x') : start.axis;
            break;
        case 'stompers':
            if (move) { r.x = R(start.x + e.dx); r.top = R(Math.max(0, start.top + e.dy)); r.z = R(start.z + e.dz); }
            if (size) { r.width = R(Math.max(0.6, start.width * e.sx)); r.depth = R(Math.max(0.6, start.depth * e.sz)); }
            break;
        case 'arrows':
            if (move) r.at = [R(start.at[0] + e.dx), R(start.at[1] + e.dy), R(start.at[2] + e.dz)];
            if (turn) r.direction = DIRECTIONS[(DIRECTIONS.indexOf(start.direction) + e.quarter) % 4];
            if (size) {
                const factor = [e.sx, e.sy, e.sz].reduce((most, v) => (Math.abs(v - 1) > Math.abs(most - 1) ? v : most), 1);
                r.range = R(Math.max(1, start.range * factor));
            }
            break;
        case 'trampolines': case 'spinners': {
            if (move) { r.x = R(start.x + e.dx); r.top = R(Math.max(0, start.top + e.dy)); r.z = R(start.z + e.dz); }
            if (size) {
                const factor = [e.sx, e.sz].reduce((most, v) => (Math.abs(v - 1) > Math.abs(most - 1) ? v : most), 1);
                if (type === 'trampolines') r.radius = R(Math.max(0.5, (start.radius ?? TRAMPOLINE.radius) * factor));
                else r.armLength = R(Math.max(1, (start.armLength ?? SPINNER.armLength) * factor));
            }
            break;
        }
        case 'boulders':
            if (move) {
                r.ramp = { ...start.ramp, x: R(start.ramp.x + e.dx), fromZ: R(start.ramp.fromZ + e.dz), toZ: R(start.ramp.toZ + e.dz),
                    fromTop: R(start.ramp.fromTop + e.dy), toTop: R(start.ramp.toTop + e.dy) };
                r.foot = [R(start.foot[0] + e.dx), R(start.foot[1] + e.dy), R(start.foot[2] + e.dz)];
            }
            break;
    }
}

function pushUndo() {
    state.undo.push(JSON.stringify(state.room));
    if (state.undo.length > UNDO_LIMIT) state.undo.shift();
}
function undo() {
    const previous = state.undo.pop();
    if (!previous) return;
    state.room = JSON.parse(previous);
    state.drafts[state.id] = state.room;
    if (state.selected && !exists(state.selected)) state.selected = undefined;
    markDirty();
    rebuild();
}
const exists = key => key === 'spawn' || editTarget(key) !== undefined;
function markDirty() {
    state.drafts[state.id] = state.room;
    document.getElementById('save').classList.add('dirty');
    document.querySelector(`#room-list .room[data-id="${state.id}"] span`)?.classList.add('unsaved');
}

/** Where a key sits on the route (its index), if on it. */
function routeIndexOf(key) {
    const { list, index } = parse(key);
    if (list === 'route') return index;
    return state.room.route.findIndex(step => (step.kind === 'mover' && list === 'movers' && step.index === index)
        || (step.kind === 'step' && list === 'props' && step.prop === index)
        || (step.kind === 'path' && step.colliders.some(c => c.list === list && c.index === index)));
}

/** Takes a piece out, keeping every reference to the lists right. */
function removePiece(key) {
    const room = state.room;
    if (key === 'spawn') return;
    const { list, index, def } = parse(key);
    if (list === 'hazards') {
        const hazard = room.hazards[index];
        if (def !== undefined && hazard.defs.length > 1) hazard.defs.splice(def, 1);
        else room.hazards.splice(index, 1);
        return;
    }
    if (list === 'route') { room.route.splice(index, 1); return; }
    room[list].splice(index, 1);
    for (let i = room.route.length - 1; i >= 0; i--) {
        const step = room.route[i];
        if (step.kind === 'mover' && list === 'movers') {
            if (step.index === index) room.route.splice(i, 1); else if (step.index > index) step.index--;
        } else if (step.kind === 'step' && list === 'props') {
            if (step.prop === index) room.route.splice(i, 1); else if (step.prop > index) step.prop--;
        } else if (step.kind === 'path') {
            step.colliders = step.colliders.filter(c => !(c.list === list && c.index === index));
            for (const c of step.colliders) if (c.list === list && c.index > index) c.index--;
            if (!step.colliders.length) room.route.splice(i, 1);
        }
    }
}

function deleteSelected() {
    if (!state.selected || state.selected === 'spawn') return;
    pushUndo();
    removePiece(state.selected);
    state.selected = undefined;
    markDirty();
    rebuild();
}

/** A copy beside it (on the route: right after it). */
function duplicateSelected() {
    const key = state.selected;
    if (!key || key === 'spawn') return;
    pushUndo();
    const room = state.room;
    const { list, index, def } = parse(key);
    const copy = structuredClone(editTarget(key));
    const shift = (record, dz) => {
        if (Array.isArray(record)) record[2] = round(record[2] + dz);
        else if (record.at) record.at[2] = round(record.at[2] + dz);
        else if (record.ramp) return;
        else record.z = round(record.z + dz);
    };
    shift(copy, 2.5);
    if (list === 'hazards') {
        if (def === undefined) return;
        room.hazards[index].defs.push(copy);
        select(`hazards:${index}:${room.hazards[index].defs.length - 1}`);
    } else if (list === 'route') {
        room.route.splice(index + 1, 0, copy);
        select(`route:${index + 1}`);
    } else {
        room[list].push(copy);
        const newKey = `${list}:${room[list].length - 1}`;
        const at = routeIndexOf(key);
        if (list === 'movers' && at >= 0) room.route.splice(at + 1, 0, { kind: 'mover', index: room[list].length - 1 });
        select(newKey);
    }
    markDirty();
    rebuild();
}

/** The selected piece's place, to add beside: its x, top and far edge (z); else the route's end. */
function anchor() {
    const steps = routeSteps(state.room);
    const at = state.selected ? routeIndexOf(state.selected) : -1;
    const step = steps[at >= 0 ? at : steps.length - 1];
    if (!step) return { x: 0, top: 0.5, z: 2, after: state.room.route.length - 1 };
    return { x: step.at[0], top: step.at[1], z: step.reach.maxZ, after: step.index };
}

function addPiece(kind) {
    const room = state.room;
    pushUndo();
    const a = anchor();
    const color = TOY_COLORS[room.route.length % TOY_COLORS.length];
    const hazard = (name, def) => {
        let h = room.hazards.findIndex(x => x.kind === name);
        if (h < 0) { room.hazards.push({ kind: name, defs: [] }); h = room.hazards.length - 1; }
        room.hazards[h].defs.push(def);
        return `hazards:${h}:${room.hazards[h].defs.length - 1}`;
    };
    let key;
    if (kind === 'hop') {
        room.route.splice(a.after + 1, 0, { kind: 'hop', x: round(a.x), z: round(a.z + 1.6), w: 1.2, d: 1.2, top: round(a.top), color });
        key = `route:${a.after + 1}`;
    } else if (kind === 'mover') {
        room.movers.push({ x: round(a.x), y: round(a.top - 0.4), z: round(a.z + 2), w: 1.6, h: 0.8, d: 1.6, axis: 'x', amount: 1.5, speed: 1.2,
            model: null, turns: 0, color: COLORS.mover });
        room.route.splice(a.after + 1, 0, { kind: 'mover', index: room.movers.length - 1 });
        key = `movers:${room.movers.length - 1}`;
    } else if (kind === 'toy') {
        room.toys.push({ x: round(a.x > 0 ? a.x - 3 : a.x + 3), z: round(a.z), w: 1.2, d: 1.2, top: round(a.top), color, base: 0 });
        key = `toys:${room.toys.length - 1}`;
    } else if (kind === 'gem') {
        room.gems.push([round(a.x), round(a.top + 1), round(a.z)]);
        key = `gems:${room.gems.length - 1}`;
    } else if (kind === 'coin') {
        room.coins.push([round(a.x), round(a.top + 0.8), round(a.z)]);
        key = `coins:${room.coins.length - 1}`;
    } else if (kind === 'axe') key = hazard('axes', { x: round(a.x), z: round(a.z + 1), top: round(a.top), axis: 'x', back: [round(a.x), round(a.top), round(a.z - 1)] });
    else if (kind === 'stomper') key = hazard('stompers', { x: round(a.x), z: round(a.z + 1), width: 2.2, depth: 2.2, top: round(a.top), back: [round(a.x), round(a.top), round(a.z - 1)] });
    else if (kind === 'trampoline') key = hazard('trampolines', { x: round(a.x), z: round(a.z + 1.5), top: round(a.top) });
    else if (kind === 'spinner') key = hazard('spinners', { x: round(a.x), z: round(a.z + 3), top: round(a.top), armLength: 2.2, speed: 1.3 });
    else if (kind === 'arrows') {
        key = hazard('arrows', { at: [-7.8, round(a.top + 1), round(a.z)], direction: 'x', range: 15.7, period: 4.2, offset: 0, back: [round(a.x), round(a.top), round(a.z - 2)] });
    }
    markDirty();
    state.selected = key;
    rebuild();
}

/** On the route one place earlier (-1) or later (+1). */
function moveOnRoute(by) {
    const at = routeIndexOf(state.selected);
    const to = at + by;
    if (at < 0 || to < 0 || to >= state.room.route.length) return;
    pushUndo();
    const [step] = state.room.route.splice(at, 1);
    state.room.route.splice(to, 0, step);
    if (parse(state.selected).list === 'route') state.selected = `route:${to}`;
    markDirty();
    rebuild();
}
/** A jump block off the route (a block), or a block onto it (where its z puts it). */
function toggleRoute() {
    const room = state.room;
    const { list, index } = parse(state.selected);
    pushUndo();
    if (list === 'route' && room.route[index].kind === 'hop') {
        const { x, z, w, d, top, color } = room.route[index];
        room.route.splice(index, 1);
        room.toys.push({ x, z, w, d, top, color, base: 0 });
        state.selected = `toys:${room.toys.length - 1}`;
    } else if (list === 'toys') {
        const { x, z, w, d, top, color } = room.toys[index];
        removePiece(state.selected);
        const steps = routeSteps(room);
        const at = steps.findIndex(s => s.at[2] > z);
        const place = at < 0 ? room.route.length : at;
        room.route.splice(place, 0, { kind: 'hop', x, z, w, d, top, color });
        state.selected = `route:${place}`;
    }
    markDirty();
    rebuild();
}

// ---- drawing helpers ----
const edgeMaterial = new THREE.LineBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35 });

function box(layer, { x, z, w, d, y0, y1 }, color, key, { opacity = 1, edges = true, wire = false, main = true } = {}) {
    const h = Math.max(0.03, y1 - y0);
    const geometry = new THREE.BoxGeometry(w, h, d);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.8, transparent: opacity < 1, opacity, wireframe: wire, depthWrite: opacity >= 1 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y0 + h / 2, z);
    if (edges && !wire) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
    mesh.userData.key = key;
    layers[layer].add(mesh);
    if (key && main && !pickables.has(key)) pickables.set(key, mesh);
    return mesh;
}
function mesh(layer, geometry, material, at, key) {
    const result = new THREE.Mesh(geometry, material);
    result.position.set(...at);
    result.userData.key = key;
    layers[layer].add(result);
    if (key && !pickables.has(key)) pickables.set(key, result);
    return result;
}
function line(layer, points, color, { opacity = 1, dashed = false } = {}) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => (p.isVector3 ? p : new THREE.Vector3(...p))));
    const material = dashed
        ? new THREE.LineDashedMaterial({ color, dashSize: 0.4, gapSize: 0.25, transparent: true, opacity })
        : new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
    const result = new THREE.Line(geometry, material);
    if (dashed) result.computeLineDistances();
    layers[layer].add(result);
    return result;
}
function label(text, at, { color = '#ffffff', background = 'rgba(10,12,18,0.72)', size = 0.55, layer = 'labels' } = {}) {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const font = '600 44px system-ui, sans-serif';
    context.font = font;
    canvas.width = Math.ceil(context.measureText(text).width) + 28;
    canvas.height = 60;
    context.font = font;
    context.fillStyle = background;
    context.beginPath();
    context.roundRect(0, 0, canvas.width, canvas.height, 14);
    context.fill();
    context.fillStyle = color;
    context.textBaseline = 'middle';
    context.fillText(text, 14, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
    sprite.scale.set((size * canvas.width) / canvas.height, size, 1);
    sprite.position.set(...at);
    sprite.renderOrder = 10;
    (typeof layer === 'string' ? layers[layer] : layer).add(sprite);
    return sprite;
}
function doorway(x, z, alongX, color) {
    const high = 3.2, t = 0.18;
    for (const s of [-1, 1]) box('walls', { x: alongX ? x + s * DOOR_WIDE / 2 : x, z: alongX ? z : z + s * DOOR_WIDE / 2, w: t, d: t, y0: 0, y1: high }, color, undefined, { edges: false });
    box('walls', { x, z, w: alongX ? DOOR_WIDE : t, d: alongX ? t : DOOR_WIDE, y0: high, y1: high + t }, color, undefined, { edges: false });
}

function clearScene() {
    gizmo.detach();
    pickables.clear();
    for (const group of Object.values(layers)) {
        group.traverse(object => {
            object.geometry?.dispose();
            if (object.material && object.material !== edgeMaterial) {
                object.material.map?.dispose();
                object.material.dispose();
            }
        });
        group.clear();
    }
}

// ---- a room ----
function draw() {
    clearScene();
    const data = state.room;
    const L = data.length;
    const lava = box('walls', { x: 0, z: L / 2, w: HALF * 2, d: L, y0: -0.06, y1: 0 }, COLORS.lava, undefined, { edges: false });
    lava.material.emissive = new THREE.Color('#7a1d00');
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2, CEILING, L)),
        new THREE.LineBasicMaterial({ color: '#5c6478', transparent: true, opacity: 0.5 }));
    shell.position.set(0, CEILING / 2, L / 2);
    layers.walls.add(shell);
    for (const s of [-1, 1]) box('walls', { x: s * HALF, z: L / 2, w: 0.08, d: L, y0: 0, y1: 2 }, '#8792a8', undefined, { opacity: 0.18, edges: false });
    for (let z = 0; z <= L; z += 5) {
        line('walls', [[-HALF, 0.01, z], [HALF, 0.01, z]], '#ffffff', { opacity: 0.12 });
        label(`${z} m`, [HALF + 0.9, 0.2, z], { size: 0.45, color: '#9aa3ad', background: 'rgba(0,0,0,0)' });
    }
    doorway(ENTRY_X, 0, true, COLORS.way);
    if (data.exit === 'end') doorway(data.exitX, L, true, COLORS.out);
    else if (data.exit === 'right') doorway(HALF, L - (DOOR.from + DOOR.to) / 2, false, COLORS.out);
    else if (data.exit === 'left') doorway(-HALF, HALF + ENTRY_X, false, COLORS.out);

    const spawn = mesh('route', new THREE.ConeGeometry(0.35, 0.9, 16).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: COLORS.way }),
        [data.spawn[0], data.spawn[1] + 0.5, data.spawn[2]], 'spawn');
    spawn.rotation.y = data.heading;

    // (The route: each step, numbered, joined in order: red where a jump's past the base jump.)
    const { steps } = scoreRoom(data);
    const onRoute = new Set();
    for (const s of steps) {
        if (s.step.kind === 'hop') box('route', s.boxes[0], s.step.color, `route:${s.index}`);
        else if (s.step.kind === 'path') {
            s.step.colliders.forEach((c, i) => {
                onRoute.add(`${c.list}:${c.index}`);
                const record = data[c.list][c.index];
                const hidden = c.list === 'hidden';
                box('route', s.boxes[i], hidden ? COLORS.hidden : record.color ?? COLORS.floor, `${c.list}:${c.index}`, hidden ? { opacity: 0.22 } : {});
            });
        } else if (s.step.kind === 'step') {
            onRoute.add(`props:${s.step.prop}`);
            box('route', s.boxes[0], COLORS.prop, `props:${s.step.prop}`);
        } else if (s.step.kind === 'mover') {
            const m = data.movers[s.step.index];
            onRoute.add(`movers:${s.step.index}`);
            drawMover(m, s.step.index, s.reach.high);
        }
        label(String(s.number), [s.at[0], s.at[1] + 0.55, s.at[2]], { size: 0.6 });
    }
    const points = [[data.spawn[0], data.spawn[1] + 0.1, data.spawn[2]], ...steps.map(s => [s.at[0], s.at[1] + 0.1, s.at[2]])];
    for (let i = 1; i < points.length; i++) {
        const past = i >= 2 && jump(steps[i - 2], steps[i - 1]).past;
        line('route', [points[i - 1], points[i]], past ? '#ff3b30' : '#ffffff', { opacity: 0.85, dashed: !past });
    }
    if (data.exit !== 'none' && steps.length) {
        const out = data.exit === 'end' ? [data.exitX, 0, L] : data.exit === 'right' ? [HALF, 0, L - (DOOR.from + DOOR.to) / 2] : [-HALF, 0, HALF + ENTRY_X];
        const last = points.at(-1);
        line('route', [last, [out[0], last[1], out[2]]], COLORS.out, { opacity: 0.85, dashed: true });
    }

    // (Off the route.)
    for (const list of ['toys', 'blocks', 'hidden', 'floors']) {
        data[list].forEach((record, index) => {
            if (onRoute.has(`${list}:${index}`)) return;
            const hidden = list === 'hidden';
            box('off', colliderBox(list, record), hidden ? COLORS.hidden : record.color ?? COLORS.floor, `${list}:${index}`, { opacity: hidden ? 0.15 : 0.6 });
        });
    }
    data.movers.forEach((m, index) => { if (!onRoute.has(`movers:${index}`)) drawMover(m, index, m.y + m.h / 2, 'off'); });
    data.props.forEach((prop, index) => {
        if (onRoute.has(`props:${index}`)) return;
        const item = box('off', { x: prop.x, z: prop.z, w: 1, d: 1, y0: prop.y, y1: prop.y + 1 }, COLORS.prop, `props:${index}`, { opacity: 0.6 });
        item.rotation.y = (prop.turns ?? 0) * TURN;
        label(prop.name, [prop.x, prop.y + 1.5, prop.z], { size: 0.35, color: '#e2b98d' });
    });
    data.visuals.forEach((v, index) => {
        const item = box('off', { x: v.x, z: v.z, w: v.w, d: v.d, y0: v.y - v.h / 2, y1: v.y + v.h / 2 }, v.color, `visuals:${index}`, { opacity: 0.5 });
        item.rotation.set(v.rx ?? 0, v.ry ?? 0, v.rz ?? 0);
    });
    data.decor.forEach((item, index) => {
        const thing = box('decor', { x: item.x, z: item.z, w: 0.8, d: 0.8, y0: item.y, y1: item.y + 0.8 }, COLORS.decor, `decor:${index}`, { wire: !item.solid, opacity: 0.7 });
        thing.rotation.y = (item.turns ?? 0) * TURN;
    });
    for (const sign of data.signs) label(`“${sign.text}”`, [sign.x, sign.y, sign.z], { size: 0.45, color: '#ffe8a3' });

    // (Pickups.)
    data.gems.forEach((at, index) => mesh('pickups', new THREE.OctahedronGeometry(0.28), new THREE.MeshStandardMaterial({ color: COLORS.gem, emissive: '#0b5a66' }), at, `gems:${index}`));
    const coinGeometry = () => new THREE.CylinderGeometry(0.18, 0.18, 0.05, 16).rotateX(Math.PI / 2);
    const coinMaterial = () => new THREE.MeshStandardMaterial({ color: COLORS.coin, emissive: '#5a4300' });
    data.coins.forEach((at, index) => mesh('pickups', coinGeometry(), coinMaterial(), at, `coins:${index}`));
    data.clusters.forEach((c, index) => {
        for (let i = 0; i < c.count; i++) {
            const offset = (i - (c.count - 1) / 2) * 0.6;
            mesh('pickups', coinGeometry(), coinMaterial(), [c.x + (c.alongX ? offset : 0), c.top + 0.6, c.z + (c.alongX ? 0 : offset)], `clusters:${index}`);
        }
    });

    data.hazards.forEach((hazard, h) => drawHazard(hazard, h));

    // (The selection: the gizmo on it, a box round it.)
    if (state.selected && !pickables.has(state.selected)) state.selected = undefined;
    attachGizmo();
}

function drawMover(m, index, high, layer = 'route') {
    const key = `movers:${index}`;
    const body = { x: m.x, z: m.z, w: m.w, d: m.d, y0: m.y - m.h / 2, y1: m.y + m.h / 2 };
    box(layer, body, m.color ?? COLORS.mover, key);
    const along = m.axis === 'x' ? [1, 0, 0] : m.axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    for (const sign of [-1, 1]) {
        const shift = along.map(v => v * m.amount * sign);
        box(layer, { ...body, x: body.x + shift[0], z: body.z + shift[2], y0: body.y0 + shift[1], y1: body.y1 + shift[1] }, COLORS.mover, key, { wire: true, main: false });
    }
    label(`${m.axis} ±${m.amount} m`, [m.x, high + 1.1, m.z], { size: 0.4, color: COLORS.mover });
}

function drawHazard(hazard, h) {
    const red = COLORS.hazard;
    if (hazard.kind === 'arrows') {
        hazard.defs.forEach((def, i) => {
            const key = `hazards:${h}:${i}`;
            const dir = { x: [1, 0, 0], '-x': [-1, 0, 0], z: [0, 0, 1], '-z': [0, 0, -1] }[def.direction] ?? [1, 0, 0];
            const from = new THREE.Vector3(...def.at);
            // (The slit first: the gizmo's; the beam along its way, turned with it.)
            const slit = box('hazards', { x: from.x, z: from.z, w: 0.5, d: 0.5, y0: from.y - 0.25, y1: from.y + 0.25 }, '#7a1a14', key);
            slit.rotation.y = Math.atan2(dir[0], dir[2]);
            const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, def.range, 8).rotateX(Math.PI / 2).translate(0, 0, def.range / 2),
                new THREE.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.55 }));
            beam.userData.key = key;
            slit.add(beam);
            label(`arrows ${def.period}s${def.offset ? ` +${def.offset}` : ''}`, [from.x + dir[0] * 1.5, from.y + 0.6, from.z + dir[2] * 1.5], { size: 0.4, color: '#ff8a80' });
        });
    } else if (hazard.kind === 'axes') {
        hazard.defs.forEach((def, i) => {
            const key = `hazards:${h}:${i}`;
            const bottom = new THREE.Vector3(def.x, def.top + PENDULUM.head, def.z);
            // (The blade at the bottom of its swing (the gizmo's), the rod, the arc and the pivot with it.)
            const blade = box('hazards', { x: bottom.x, z: bottom.z, w: 1.4, d: 0.15, y0: bottom.y - 0.7, y1: bottom.y + 0.5 }, red, key, { opacity: 0.85 });
            blade.rotation.y = def.axis === 'x' ? 0 : TURN;
            const arc = [];
            for (let k = 0; k <= 24; k++) {
                const a = -PENDULUM.amplitude + (2 * PENDULUM.amplitude * k) / 24;
                arc.push(new THREE.Vector3(Math.sin(a) * PENDULUM.length, PENDULUM.length * (1 - Math.cos(a)), 0));
            }
            const swing = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc), new THREE.LineBasicMaterial({ color: red }));
            const rod = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, PENDULUM.length, 0)]),
                new THREE.LineBasicMaterial({ color: red, transparent: true, opacity: 0.6 }));
            const pivot = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: '#7a1a14' }));
            // (The blade's middle is 0.1 under the head's: the arc and pivot from the head.)
            pivot.position.y = PENDULUM.length + 0.1;
            for (const part of [swing, rod]) part.position.y = 0.1;
            blade.add(swing, rod, pivot);
            label(`axe swings ${def.axis}${def.phase ? ` +${def.phase}` : ''}`, [def.x, bottom.y + PENDULUM.length + 0.8, def.z], { size: 0.4, color: '#ff8a80' });
        });
    } else if (hazard.kind === 'stompers') {
        hazard.defs.forEach((def, i) => {
            const key = `hazards:${h}:${i}`;
            const head = box('hazards', { x: def.x, z: def.z, w: def.width, d: def.depth, y0: def.top + STOMPER_RISE, y1: def.top + STOMPER_RISE + 0.6 }, red, key, { opacity: 0.75 });
            const shadow = new THREE.Mesh(new THREE.PlaneGeometry(def.width, def.depth).rotateX(-Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.35, depthWrite: false }));
            shadow.position.y = -STOMPER_RISE - 0.3 + 0.03;
            head.add(shadow);
            label(`stomper${def.phase ? ` +${def.phase}` : ''}`, [def.x, def.top + STOMPER_RISE + 1.2, def.z], { size: 0.4, color: '#ff8a80' });
        });
    } else if (hazard.kind === 'trampolines') {
        hazard.defs.forEach((def, i) => {
            const key = `hazards:${h}:${i}`;
            const r = def.radius ?? TRAMPOLINE.radius;
            // (The pad (the gizmo's), its springs' skirt, the bounce's reach over it: a ghost column.)
            const pad = mesh('hazards', new THREE.CylinderGeometry(r, r * 1.05, TRAMPOLINE.height, 32).translate(0, TRAMPOLINE.height / 2, 0),
                new THREE.MeshStandardMaterial({ color: '#ff5e9a', roughness: 0.7 }), [def.x, def.top, def.z], key);
            const reach = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, TRAMPOLINE.reach, 20, 1, true).translate(0, TRAMPOLINE.height + TRAMPOLINE.reach / 2, 0),
                new THREE.MeshBasicMaterial({ color: '#ff9cc2', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }));
            reach.userData.key = key;
            pad.add(reach);
            label(`trampoline${def.side ? ' · detour' : ''}`, [def.x, def.top + TRAMPOLINE.height + TRAMPOLINE.reach + 0.4, def.z], { size: 0.4, color: '#ff9cc2' });
        });
    } else if (hazard.kind === 'spinners') {
        hazard.defs.forEach((def, i) => {
            const key = `hazards:${h}:${i}`;
            const reachOut = def.armLength ?? SPINNER.armLength;
            // (The hub (the gizmo's), the bars' sweep: a ring at their height.)
            const hub = mesh('hazards', new THREE.CylinderGeometry(SPINNER.hubRadius, SPINNER.hubRadius * 1.08, SPINNER.hubHeight, 28).translate(0, SPINNER.hubHeight / 2, 0),
                new THREE.MeshStandardMaterial({ color: '#ffc93d', roughness: 0.6 }), [def.x, def.top, def.z], key);
            const sweep = new THREE.Mesh(new THREE.RingGeometry(SPINNER.hubRadius, reachOut, 40).rotateX(-Math.PI / 2),
                new THREE.MeshBasicMaterial({ color: COLORS.hazard, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
            sweep.position.y = SPINNER.armHeight;
            sweep.userData.key = key;
            const bar = new THREE.Mesh(new THREE.BoxGeometry(reachOut * 2, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: '#ff5b4d' }));
            bar.position.y = SPINNER.armHeight;
            bar.userData.key = key;
            hub.add(sweep, bar);
            label(`spinner ${def.speed ?? SPINNER.speed}/s${def.side ? ' · detour' : ''}`, [def.x, def.top + SPINNER.hubHeight + 1.2, def.z], { size: 0.4, color: '#ff8a80' });
        });
    } else if (hazard.kind === 'boulders') {
        const key = `hazards:${h}`;
        const { ramp, foot } = hazard;
        const ball = mesh('hazards', new THREE.SphereGeometry(0.8, 20, 12), new THREE.MeshStandardMaterial({ color: '#7b6a5c' }),
            [ramp.x, ramp.toTop + 0.8, ramp.toZ - 0.8], key);
        const length = ramp.toZ - ramp.fromZ, rise = ramp.toTop - ramp.fromTop;
        const slope = new THREE.Mesh(new THREE.PlaneGeometry(ramp.width, Math.hypot(length, rise)),
            new THREE.MeshBasicMaterial({ color: red, transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
        slope.position.set(0, (ramp.fromTop + ramp.toTop) / 2 + 0.05 - (ramp.toTop + 0.8), (ramp.fromZ + ramp.toZ) / 2 - (ramp.toZ - 0.8));
        slope.rotation.x = -Math.PI / 2 + Math.atan2(rise, length);
        slope.userData.key = key;
        ball.add(slope);
        line('hazards', [[ramp.x, ramp.toTop + 0.3, ramp.toZ], [foot[0], foot[1] + 0.3, foot[2]]], red, { dashed: true });
        label('boulders roll down', [ramp.x, ramp.toTop + 2, ramp.toZ], { size: 0.4, color: '#ff8a80' });
    }
}

// ---- selection and the gizmo ----
function attachGizmo() {
    if (highlight) {
        scene.remove(highlight);
        highlight.dispose();
        highlight = undefined;
    }
    gizmo.detach();
    const key = state.selected;
    const object = key && pickables.get(key);
    if (!object) return;
    const bounds = new THREE.Box3();
    layers.walls.parent.updateMatrixWorld(true);
    for (const group of Object.values(layers)) group.traverse(o => { if (o.isMesh && o.userData.key === key) bounds.expandByObject(o); });
    highlight = new THREE.Box3Helper(bounds.expandByScalar(0.08), '#ffe14d');
    scene.add(highlight);
    const type = typeOf(key);
    const can = CAN[type] ?? '';
    const letter = { translate: 't', rotate: 'r', scale: 's' }[gizmo.mode];
    if (!can.includes(letter)) return;
    gizmo.attach(object);
    gizmo.showX = gizmo.showZ = gizmo.mode !== 'rotate';
    gizmo.showY = true;
    if (gizmo.mode === 'translate' && type === 'floors') gizmo.showZ = false;
    if (gizmo.mode === 'scale' && type === 'stompers') gizmo.showY = false;
    const fine = type === 'visuals' || type === 'spawn';
    gizmo.setTranslationSnap(state.snap ? SNAP : null);
    gizmo.setRotationSnap(state.snap || !fine ? (fine ? FINE_TURN : TURN) : null);
    gizmo.setScaleSnap(state.snap ? 0.05 : null);
}

function select(key) {
    state.selected = key;
    attachGizmo();
    showRoomPanel();
    rememberSession();
}
function setMode(mode) {
    gizmo.setMode(mode);
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    attachGizmo();
    rememberSession();
}
function rebuild() {
    draw();
    showRoomPanel();
}
function focusSelected() {
    const object = state.selected && pickables.get(state.selected);
    if (!object) return;
    const at = object.getWorldPosition(new THREE.Vector3());
    const offset = camera.position.clone().sub(controls.target);
    controls.target.copy(at);
    if (camera === perspective) camera.position.copy(at).add(offset.setLength(Math.min(offset.length(), 12)));
    else camera.position.set(at.x, camera.position.y, at.z);
}

// (A click (not a drag): the piece under the pointer.)
const raycaster = new THREE.Raycaster();
let down;
renderer.domElement.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
/** What's under the pointer on the map: a room's number (`n`) or a corridor's (the room before it: `corridor`). */
function mapHitAt(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), camera);
    return raycaster.intersectObject(mapGroup, true).find(h => h.object.isMesh && (h.object.userData.n || h.object.userData.corridor))?.object.userData ?? {};
}
const mapRoomAt = event => mapHitAt(event).n;
renderer.domElement.addEventListener('dblclick', event => {
    if (state.page !== 'map') return;
    const n = mapRoomAt(event);
    const layout = n && state.house.rooms[n - 1].layout;
    if (layout) void openRoom(layout);
});
renderer.domElement.addEventListener('pointerup', event => {
    if (!down || gizmo.dragging || event.button !== 0 || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4) return;
    if (state.page === 'map') {
        const hit = mapHitAt(event);
        if (hit.corridor) pickCorridor(hit.corridor); else pickMapRoom(hit.n, false);
        return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const pickable = Object.entries(layers).filter(([name, group]) => group.visible && name !== 'labels' && name !== 'walls').map(([, group]) => group);
    const hit = raycaster.intersectObjects(pickable, true).find(h => h.object.isMesh && h.object.userData.key);
    select(hit?.object.userData.key);
});

// ---- the room panel ----
const info = document.getElementById('info');
const f = v => (Math.round(v * 100) / 100).toFixed(2);
const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** Which house rooms use a layout. */
const usedIn = id => (state.house?.rooms ?? []).filter(r => r.layout === id).map(r => r.n);

function scoreBlock(result, target) {
    const parts = result.parts.map(p => `<tr><td>${p.label}</td><td>${f(p.points)}</td><td class="note">${p.detail}</td></tr>`).join('');
    const where = target === undefined ? '' : ` · aim <b>${f(target)}</b> <span class="${fit(result.score, target) === 'on' ? 'ok' : 'bad'}">${fit(result.score, target)}</span>`;
    return `<h2>Difficulty</h2><div><b style="font-size:20px">${f(result.score)}</b> / 10${where}</div>
        <table><tr><th>what</th><th>pts</th><th></th></tr>${parts}</table>`;
}

function showRoomPanel() {
    if (state.page !== 'room' || !state.room) return;
    const data = state.room;
    const result = scoreRoom(data);
    const steps = result.steps;
    const used = usedIn(state.id);
    const target = used.length ? targetScore(used[0]) : undefined;
    const rows = steps.map((s, i) => {
        if (i === 0) return `<tr class="step" data-key="${s.key ?? ''}"><td>${s.number}</td><td>${s.step.kind}</td><td colspan="2" class="note">first</td></tr>`;
        const j = jump(steps[i - 1], s);
        return `<tr class="step" data-key="${s.key ?? ''}"><td>${s.number}</td><td>${s.step.kind}</td><td class="${j.gap > REACH.gap ? 'bad' : ''}">${f(j.gap)}</td><td class="${j.rise > REACH.rise ? 'bad' : ''}">${f(j.rise)}</td></tr>`;
    }).join('');
    info.innerHTML = `
        ${selectedBlock()}
        ${scoreBlock(result, target)}
        <h2>Room</h2>
        <div class="kv">
            <span>Layout</span><span>${escape(data.id)}.json${data.edited ? ' (edited)' : ''}</span>
            <span>Made</span><span>${data.source === 'hand' ? 'by hand (game/wings)' : data.source === 'generated' ? `generated, difficulty ${data.difficulty}` : data.source === 'feature' ? 'a feature room variant (tools/fill-house.mjs)' : 'in the editor'}</span>
            <span>In the house</span><span>${used.length ? `room ${used.join(', ')}` : 'not used'}</span>
        </div>
        ${fieldsHtml(data, ['name', 'length', 'exit', 'exitX'], 'room')}
        <h2>Jumps</h2>
        <div class="note">From the step before, at best. The base jump reaches a ${REACH.gap} m gap and a ${REACH.rise} m rise; red is past it (a trampoline, a mover or a ledge).</div>
        <table><tr><th>#</th><th>kind</th><th>gap m</th><th>rise m</th></tr>${rows}</table>`;
    const on = state.selected && routeIndexOf(state.selected);
    info.querySelectorAll('tr.step').forEach((row, i) => {
        row.classList.toggle('on', on === i);
        row.addEventListener('click', () => row.dataset.key && select(row.dataset.key));
    });
    wireFields();
    info.querySelector('[data-action=delete]')?.addEventListener('click', deleteSelected);
    info.querySelector('[data-action=duplicate]')?.addEventListener('click', duplicateSelected);
    info.querySelector('[data-action=earlier]')?.addEventListener('click', () => moveOnRoute(-1));
    info.querySelector('[data-action=later]')?.addEventListener('click', () => moveOnRoute(1));
    info.querySelector('[data-action=route]')?.addEventListener('click', toggleRoute);
    info.querySelector('[data-action=focus]')?.addEventListener('click', focusSelected);
}

function selectedBlock() {
    const key = state.selected;
    if (!key) return '<h2>Selected</h2><div class="note">Click a piece. Add pieces with “+ Add…”.</div>';
    const type = typeOf(key);
    const record = editTarget(key);
    const at = routeIndexOf(key);
    const onRoute = at >= 0;
    const buttons = [
        '<button data-action="focus" title="F">Focus</button>',
        key !== 'spawn' ? '<button data-action="duplicate" title="D">Duplicate</button>' : '',
        key !== 'spawn' ? '<button data-action="delete" title="Delete">Delete</button>' : '',
        onRoute ? '<button data-action="earlier">◀ Earlier</button><button data-action="later">Later ▶</button>' : '',
        type === 'hop' ? '<button data-action="route">Take off the route</button>' : '',
        type === 'toys' && !onRoute ? '<button data-action="route">Put on the route</button>' : '',
    ].join('');
    const title = `${NAMES[type] ?? type}${onRoute ? ` · route step ${at + 1}` : ''}${key !== 'spawn' && record?.name ? ` · ${escape(record.name)}` : ''}`;
    const shown = key === 'spawn' ? { spawn: record.spawn, heading: record.heading } : record;
    return `<h2>Selected</h2><div><b>${title}</b></div><div class="buttons">${buttons}</div>${fieldsHtml(shown, undefined, key)}`;
}

/** Inputs for a record's plain fields (numbers, colours, axes, switches, [x, y, z]s; one level into objects). */
const SKIP = new Set(['kind', 'colliders', 'model', 'name', 'index', 'prop']);
function fieldsHtml(record, only, scope) {
    if (!record) return '';
    const rows = [];
    const field = (path, value) => {
        const name = path.join('.');
        const id = `${scope}|${name}`;
        let input;
        if (typeof value === 'boolean') input = `<input type="checkbox" data-field="${id}" ${value ? 'checked' : ''}>`;
        else if (typeof value === 'number') input = `<input type="number" step="0.1" data-field="${id}" value="${value}">`;
        else if (name === 'axis') input = select(['x', 'y', 'z'], value);
        else if (name === 'direction') input = select(DIRECTIONS.concat([]), value);
        else if (name === 'exit') input = select(['end', 'right', 'left', 'none'], value);
        else if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)) input = `<input type="color" data-field="${id}" value="${value}">`;
        else if (typeof value === 'string') input = `<input data-field="${id}" value="${escape(value)}">`;
        else if (Array.isArray(value) && value.length === 3 && value.every(v => typeof v === 'number')) {
            input = `<span class="xyz">${value.map((v, i) => `<input type="number" step="0.1" data-field="${id}.${i}" value="${v}">`).join('')}</span>`;
        }
        if (input) rows.push(`<label class="field"><span>${name}</span>${input}</label>`);
        function select(options, current) {
            return `<select data-field="${id}">${options.map(o => `<option ${o === current ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
        }
    };
    const entries = Array.isArray(record) ? [['at', record]] : Object.entries(record);
    for (const [name, value] of entries) {
        if (SKIP.has(name) && scope !== 'room') continue;
        if (only && !only.includes(name)) continue;
        if (value && typeof value === 'object' && !Array.isArray(value)) for (const [inner, v] of Object.entries(value)) field([name, inner], v);
        else field([name], value);
    }
    return rows.join('');
}
function wireFields() {
    info.querySelectorAll('[data-field]').forEach(input => input.addEventListener('change', () => {
        const [scope, path] = input.dataset.field.split('|');
        const target = scope === 'room' || scope === 'spawn' ? state.room : editTarget(scope);
        if (!target) return;
        pushUndo();
        const parts = path.split('.');
        let holder = Array.isArray(target) && parts[0] === 'at' ? { at: target } : target;
        for (const part of parts.slice(0, -1)) holder = holder[part];
        const last = parts.at(-1);
        const value = input.type === 'checkbox' ? input.checked : input.type === 'number' ? Number(input.value) : input.value;
        if (input.type === 'number' && !Number.isFinite(value)) return;
        holder[last] = value;
        markDirty();
        if (scope === 'room' && path === 'length') fitTop();
        rebuild();
    }));
}

// ---- the map: the house in 3D ----
// Each room where the game puts it (game/Wing.ts frameAfter): a room, then its safe room (out through the room's end),
// which turns right or left into the next; each floor set so its way in meets the way out before (the safe room's
// stairs climb `rise`). Drawn in miniature (the route's blocks, the hazards), joined in order; teleporters after every
// 5th; the summit. Rooms whose footprints cross (at heights that meet) are flagged: the game loads a few at a time, but
// none may overlap, whatever the turns.
const SAFE_LENGTH = HALF * 2 + 4, RISE = 2, EMPTY_LENGTH = 30;
/** A room's height (game Wing.ts): its walls from WALLS_BELOW under its floor (frame) to its ceiling's top. */
const WALLS_BELOW = 3, ROOM_HEIGHT = 14.3;
/** The game's hub (House.ts HUB_AREAS: [minX, maxX, minZ, maxZ], its floor's top) and the sky hub's length (after the last room). */
const HUB_AREAS = [[-56, 30, -15.85, 0], [-56, -20, -46, -15.85], [10, 30, 0, 24]], HUB_TOP = 0.5, SKY_HUB_LENGTH = 20;
const CHART = { h: 190, pad: 34 };
const mapGroup = new THREE.Group();
scene.add(mapGroup);
let mapHighlight;
const FIT_COLORS = { on: '#58f08a', near: '#ffcf3d', off: '#ff6b5e' };

function roomData(id) {
    return id ? state.drafts[id] ?? state.rooms.find(r => r.id === id)?.data : undefined;
}

/** A frame's (x, z) in the world (Wing.ts toWorld). */
function toWorld(frame, x, z) {
    const angle = frame.turns * TURN, cos = Math.round(Math.cos(angle)), sin = Math.round(Math.sin(angle));
    return [frame.x + x * cos + z * sin, frame.z - x * sin + z * cos];
}
/** The frame after a wing (Wing.ts frameAfter): 'right' at its far end, 'left' at its near end, else straight on. */
function frameAfter(frame, length, exit) {
    if (exit === 'right') { const [x, z] = toWorld(frame, HALF, length - HALF); return { x, z, turns: (frame.turns + 1) % 4 }; }
    if (exit === 'left') { const [x, z] = toWorld(frame, -HALF, HALF); return { x, z, turns: (frame.turns + 3) % 4 }; }
    const [x, z] = toWorld(frame, 0, length);
    return { x, z, turns: frame.turns };
}
/** A corridor's (a safe room's) way out (world x, z): its doorway's middle, by its turn. */
function corridorExit(frame, turn) {
    if (turn === 'right') return toWorld(frame, HALF, SAFE_LENGTH - (DOOR.from + DOOR.to) / 2);
    if (turn === 'left') return toWorld(frame, -HALF, HALF + ENTRY_X);
    return toWorld(frame, 0, SAFE_LENGTH);
}
const CORRIDOR_TYPES = ['left', 'straight', 'right'];
const CORRIDOR_LABELS = { left: '↰ LEFT', straight: '↑ STRAIGHT', right: '↱ RIGHT' };
/** A room's corridor after it: its turn (the plan's, else the zigzag's), its stairs. */
const turnOf = r => r.turn ?? ((r.n - 1) % 2 === 0 ? 'right' : 'left');

/** A wing's floor (world): min and max x, z. */
function footprint(frame, length) {
    const [ax, az] = toWorld(frame, -HALF, 0), [bx, bz] = toWorld(frame, HALF, length);
    return { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) };
}

/** Every room and safe room placed, and the pairs that overlap. */
function placeHouse() {
    const rooms = state.house.rooms;
    const placed = [];
    let frame = { x: 0, z: 0, turns: 0 }, landing = 0;
    rooms.forEach((r, i) => {
        const data = roomData(r.layout);
        const length = data?.length ?? EMPTY_LENGTH;
        const steps = data ? routeSteps(data) : [];
        // (As the game's House.ts: the way in at the room's `start` (the hand-made rooms' tuned heights), else its first top.)
        const start = data?.start ?? steps[0]?.reach.high ?? 0.5, end = steps.at(-1)?.reach.high ?? 0.5;
        const high = steps.length ? Math.max(...steps.map(s => s.reach.high)) : 0.5;
        const y = i === 0 ? 0 : landing - start;
        const exit = data?.exit === 'right' || data?.exit === 'left' ? data.exit : 'end';
        const turn = turnOf(r);
        const rise = r.rise ?? RISE;
        const room = { r, data, steps, frame, y, length, start, end, high, area: footprint(frame, length), score: data ? scoreRoom(data).score : undefined };
        const last = i === rooms.length - 1;
        if (!last) {
            const safeFrame = frameAfter(frame, length, exit);
            room.safe = { frame: safeFrame, y, floor: y + end, landing: y + end + rise, turn, area: footprint(safeFrame, SAFE_LENGTH) };
            frame = frameAfter(safeFrame, SAFE_LENGTH, turn);
        }
        landing = y + end + rise;
        placed.push(room);
    });
    // (Overlaps: footprints crossing (by more than a touch) where their heights meet: each room's walls from WALLS_BELOW
    // under its floor to its ceiling (rooms stacked one over another are fine; House.ts checks the same).)
    const pieces = placed.flatMap(p => [
        { label: `room ${p.r.n}`, n: p.r.n, area: p.area, low: p.y - WALLS_BELOW, high: p.y + ROOM_HEIGHT, order: p.r.n * 2 },
        ...(p.safe ? [{ label: `safe room after ${p.r.n}`, n: p.r.n, area: p.safe.area, low: p.y - WALLS_BELOW, high: p.y + ROOM_HEIGHT, order: p.r.n * 2 + 1 }] : []),
    ]);
    // (The hub: on the ground, as high as a room.)
    HUB_AREAS.forEach(([minX, maxX, minZ, maxZ], i) => pieces.push({ label: 'the start hub', n: 0, area: { minX, maxX, minZ, maxZ }, low: -WALLS_BELOW, high: ROOM_HEIGHT, order: -10 - i * 2 }));
    const overlaps = [];
    const SHRINK = 0.1;
    for (let i = 0; i < pieces.length; i++) {
        for (let j = i + 1; j < pieces.length; j++) {
            const a = pieces[i], b = pieces[j];
            if (Math.abs(a.order - b.order) === 1) continue;
            const minX = Math.max(a.area.minX, b.area.minX) + SHRINK, maxX = Math.min(a.area.maxX, b.area.maxX) - SHRINK;
            const minZ = Math.max(a.area.minZ, b.area.minZ) + SHRINK, maxZ = Math.min(a.area.maxZ, b.area.maxZ) - SHRINK;
            const low = Math.max(a.low, b.low), high = Math.min(a.high, b.high);
            if (minX < maxX && minZ < maxZ && low < high) overlaps.push({ a, b, box: { minX, maxX, minZ, maxZ, low, high } });
        }
    }
    return { placed, overlaps };
}

function clearMap() {
    mapGroup.traverse(object => {
        object.geometry?.dispose();
        if (object.material && object.material !== edgeMaterial) { object.material.map?.dispose(); object.material.dispose(); }
    });
    mapGroup.clear();
    mapHighlight = undefined;
}
function mapBox(minX, maxX, minZ, maxZ, y0, y1, color, { opacity = 1, n, edges = false } = {}) {
    const geometry = new THREE.BoxGeometry(Math.max(0.02, maxX - minX), Math.max(0.02, y1 - y0), Math.max(0.02, maxZ - minZ));
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.85, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
    const result = new THREE.Mesh(geometry, material);
    result.position.set((minX + maxX) / 2, (y0 + y1) / 2, (minZ + maxZ) / 2);
    if (edges) result.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial));
    if (n !== undefined) result.userData.n = n;
    mapGroup.add(result);
    return result;
}
/** A local box of a room (frame) as a world box. */
function worldBox(frame, y, b, color, n) {
    const [ax, az] = toWorld(frame, b.x - b.w / 2, b.z - b.d / 2), [bx, bz] = toWorld(frame, b.x + b.w / 2, b.z + b.d / 2);
    return mapBox(Math.min(ax, bx), Math.max(ax, bx), Math.min(az, bz), Math.max(az, bz), y + b.y0, y + b.y1, color, { n });
}

let house3d;
function drawMap(refocus = false) {
    clearMap();
    house3d = placeHouse();
    const { placed, overlaps } = house3d;
    for (const p of placed) {
        const { r, data, frame, y, area } = p;
        const n = r.n;
        const target = targetScore(n);
        const ring = p.score === undefined ? '#5c6478' : FIT_COLORS[fit(p.score, target)];
        // (The room: its lava, a low see-through shell coloured by how it sits on the curve, its route, its hazards.)
        mapBox(area.minX, area.maxX, area.minZ, area.maxZ, y - 0.15, y, data ? '#7a2a0c' : '#2a2f3a', { n });
        const shell = mapBox(area.minX, area.maxX, area.minZ, area.maxZ, y, y + p.high + 1.5, ring, { opacity: 0.08, n });
        shell.add(new THREE.LineSegments(new THREE.EdgesGeometry(shell.geometry), new THREE.LineBasicMaterial({ color: ring })));
        if (data) {
            for (const s of p.steps) {
                if (s.step.kind === 'mover') {
                    const m = data.movers[s.step.index];
                    worldBox(frame, y, { x: m.x, z: m.z, w: m.w, d: m.d, y0: m.y - m.h / 2, y1: m.y + m.h / 2 }, COLORS.mover, n);
                } else for (const b of s.boxes) worldBox(frame, y, b, s.step.color ?? COLORS.floor, n);
            }
            for (const hazard of data.hazards) {
                const spots = hazard.defs?.map(d => (d.at ? [d.at[0], d.at[1], d.at[2]] : [d.x, d.top + 1, d.z])) ?? [[hazard.ramp.x, hazard.ramp.toTop + 0.8, hazard.ramp.toZ]];
                for (const [x, hy, z] of spots) {
                    const [wx, wz] = toWorld(frame, x, z);
                    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 8), new THREE.MeshBasicMaterial({ color: COLORS.hazard }));
                    ball.position.set(wx, y + hy, wz);
                    ball.userData.n = n;
                    mapGroup.add(ball);
                }
            }
        }
        const [cx, cz] = toWorld(frame, 0, p.length / 2);
        label(`${n}${p.score === undefined ? ' · empty' : ` · ${f(p.score)}`}`, [cx, y + p.high + 3.6, cz], { size: 1.3, layer: mapGroup, color: ring });
        const tags = features(data);
        if (tags.length) label(tags.map(tag => FEATURES[tag].name).join(' · '), [cx, y + p.high + 2.2, cz], { size: 0.8, layer: mapGroup, color: '#ffd9a8' });
        if (r.summit) {
            const crown = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3, 5), new THREE.MeshStandardMaterial({ color: '#ffc83d', emissive: '#5a4300' }));
            crown.position.set(cx, y + p.high + 6, cz);
            crown.userData.n = n;
            mapGroup.add(crown);
        }
        // (Its safe room: the landing, the teleporter on it.)
        if (p.safe) {
            const s = p.safe;
            const hall = mapBox(s.area.minX, s.area.maxX, s.area.minZ, s.area.maxZ, y, s.landing, '#4a5263', { opacity: 0.55, edges: true });
            hall.userData.corridor = n;
            // (Its way on: an arrow from the landing's middle to its doorway.)
            const [fx, fz] = toWorld(s.frame, 0, HALF + 2);
            const [ex, ez] = corridorExit(s.frame, s.turn);
            const from = new THREE.Vector3(fx, s.landing + 0.6, fz), to = new THREE.Vector3(ex, s.landing + 0.6, ez);
            const arrow = new THREE.ArrowHelper(to.clone().sub(from).normalize(), from, from.distanceTo(to), '#ffe14d', 2.2, 1.6);
            mapGroup.add(arrow);
            label(CORRIDOR_LABELS[s.turn], [fx, s.landing + 3, fz], { size: 0.9, layer: mapGroup, color: '#ffe9a8' });
            if (r.teleporter) {
                const [tx, tz] = toWorld(s.frame, 0, HALF);
                const portal = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.35, 12, 32), new THREE.MeshStandardMaterial({ color: '#8f5bff', emissive: '#3a1a80' }));
                portal.position.set(tx, s.landing + 2.4, tz);
                portal.userData.corridor = n;
                mapGroup.add(portal);
                label('TELEPORTER', [tx, s.landing + 5, tz], { size: 0.9, layer: mapGroup, color: '#c9a8ff' });
            }
        }
    }
    // (Where the game starts: the hub (House.ts HUB_AREAS, its floor at HUB_TOP), the way into room 1 off its front;
    // and after the last room, straight on out of its end, the sky hub (the gold trophy).)
    for (const [minX, maxX, minZ, maxZ] of HUB_AREAS) {
        const hub = mapBox(minX, maxX, minZ, maxZ, 0, HUB_TOP, '#6b4a33', { opacity: 0.75, edges: true });
        hub.userData.hub = true;
    }
    label('START HUB', [0, HUB_TOP + 3, -8], { size: 1.6, layer: mapGroup, color: '#ffe9a8' });
    const summit = placed.at(-1);
    if (summit) {
        const skyFrame = frameAfter(summit.frame, summit.length, summit.data?.exit === 'right' || summit.data?.exit === 'left' ? summit.data.exit : 'end');
        const sky = footprint(skyFrame, SKY_HUB_LENGTH);
        mapBox(sky.minX, sky.maxX, sky.minZ, sky.maxZ, summit.y, summit.y + summit.end, '#c9a640', { opacity: 0.6, edges: true });
        const [sx, sz] = toWorld(skyFrame, 0, SKY_HUB_LENGTH / 2);
        label('SKY HUB', [sx, summit.y + summit.end + 3, sz], { size: 1.4, layer: mapGroup, color: '#ffe14d' });
    }
    // (The way: each room's way in to its way out, through its safe room to the next.)
    const way = [];
    for (const p of placed) {
        const [ix, iz] = toWorld(p.frame, ENTRY_X, 0);
        const exitX = p.data?.exit === 'end' ? p.data.exitX : 0;
        const [ox, oz] = toWorld(p.frame, exitX, p.length);
        way.push([ix, p.y + p.start + 0.3, iz], [ox, p.y + p.end + 0.3, oz]);
        if (p.safe) { const [sx, sz] = toWorld(p.safe.frame, 0, HALF); way.push([sx, p.safe.landing + 0.3, sz]); }
    }
    const path = new THREE.Line(new THREE.BufferGeometry().setFromPoints(way.map(p => new THREE.Vector3(...p))),
        new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }));
    mapGroup.add(path);
    for (const o of overlaps) {
        mapBox(o.box.minX, o.box.maxX, o.box.minZ, o.box.maxZ, o.box.low, o.box.high, '#ff1a1a', { opacity: 0.45, edges: true });
    }
    drawBoard();
    if (state.corridorPick) pickCorridor(state.corridorPick, refocus); else pickMapRoom(state.mapPick, refocus);
    drawChart();
}

/** The corridor after room `n` picked: a yellow box round it; the camera on it (`focus`). */
function pickCorridor(n, focus = false) {
    state.corridorPick = n;
    state.mapPick = undefined;
    if (mapHighlight) { scene.remove(mapHighlight); mapHighlight.dispose(); mapHighlight = undefined; }
    const s = house3d?.placed[n - 1]?.safe;
    if (s) {
        const bounds = new THREE.Box3(new THREE.Vector3(s.area.minX, s.y - 0.2, s.area.minZ), new THREE.Vector3(s.area.maxX, s.landing + 2, s.area.maxZ));
        mapHighlight = new THREE.Box3Helper(bounds.expandByScalar(0.3), '#ffe14d');
        scene.add(mapHighlight);
        if (focus) {
            const centre = bounds.getCenter(new THREE.Vector3());
            const offset = camera.position.clone().sub(controls.target).setLength(40);
            controls.target.copy(centre);
            camera.position.copy(centre).add(offset);
        }
    }
    drawChart();
    markBoard();
    showMapPanel();
    rememberSession();
}

// ---- the map in 2D: a board ----
// The whole climb at a glance: room 1 at the bottom, back and forth up to the tower's top; each room a card with its
// layout's top view (the way along, left to right), its score against the aim, its features; teleporters and the summit.
const NODE = { w: 156, h: 118, gapX: 44, gapY: 50, cols: 5 };

/** A layout's little top view: the way along, left to right. */
function thumb(data, w, h) {
    if (!data) return '';
    const sx = w / data.length, sy = h / (HALF * 2);
    const rect = (b, color, opacity = 1) => `<rect x="${(b.z - b.d / 2) * sx}" y="${(HALF - (b.x + b.w / 2)) * sy}" width="${Math.max(1, b.d * sx)}" height="${Math.max(1, b.w * sy)}" fill="${color}" opacity="${opacity}"/>`;
    const parts = [`<rect width="${w}" height="${h}" rx="3" fill="#5a1d08"/>`];
    for (const t of data.toys) parts.push(rect(t, '#8a8f99', 0.6));
    for (const s of routeSteps(data)) {
        if (s.step.kind === 'mover') parts.push(rect({ x: (s.reach.minX + s.reach.maxX) / 2, z: (s.reach.minZ + s.reach.maxZ) / 2, w: s.reach.maxX - s.reach.minX, d: s.reach.maxZ - s.reach.minZ }, COLORS.mover, 0.9));
        else for (const b of s.boxes) parts.push(rect(b, s.step.color ?? '#d9c9ae'));
    }
    for (const hazard of data.hazards) {
        const spots = hazard.defs?.map(d => (d.at ? [d.at[0], d.at[2]] : [d.x, d.z])) ?? [[hazard.ramp.x, hazard.ramp.toZ]];
        for (const [x, z] of spots) parts.push(`<circle cx="${z * sx}" cy="${(HALF - x) * sy}" r="3" fill="${COLORS.hazard}"/>`);
    }
    return parts.join('');
}

function drawBoard() {
    if (state.page !== 'map' || state.mapView !== '2d') return;
    const rooms = state.house.rooms;
    const rows = Math.ceil(rooms.length / NODE.cols);
    const width = NODE.cols * NODE.w + (NODE.cols - 1) * NODE.gapX + 40;
    const height = rows * NODE.h + (rows - 1) * NODE.gapY + 40;
    const place = n => {
        const i = n - 1, row = Math.floor(i / NODE.cols), col = i % NODE.cols;
        const c = row % 2 === 0 ? col : NODE.cols - 1 - col;
        return { x: 20 + c * (NODE.w + NODE.gapX), y: 20 + (rows - 1 - row) * (NODE.h + NODE.gapY) };
    };
    const overlapping = new Set((house3d?.overlaps ?? []).flatMap(o => [o.a.n, o.b.n]));
    const centres = rooms.map(r => { const p = place(r.n); return `${p.x + NODE.w / 2},${p.y + NODE.h / 2}`; }).join(' ');
    const nodes = rooms.map(r => {
        const p = place(r.n);
        const data = roomData(r.layout);
        const score = data ? scoreRoom(data).score : undefined;
        const stroke = r.summit ? '#ffc83d' : r.teleporter ? '#8f5bff' : '#3a4152';
        const badge = score === undefined ? '' : `<rect x="${NODE.w - 52}" y="6" width="46" height="18" rx="9" fill="${FIT_COLORS[fit(score, targetScore(r.n))]}"/><text x="${NODE.w - 29}" y="19" font-size="11" font-weight="700" fill="#111" text-anchor="middle">${f(score)}</text>`;
        const tags = features(data).map((tag, k) => `<text x="${8 + k * 13}" y="${NODE.h - 7}" font-size="11" font-weight="800" fill="${FEATURES[tag].color}"><title>${FEATURES[tag].name}</title>${FEATURES[tag].letter}</text>`).join('');
        const tag = r.summit ? 'TOWER TOP' : r.teleporter ? '◎ TELEPORTER' : '';
        return `<g class="node" data-n="${r.n}" transform="translate(${p.x},${p.y})">
            <rect class="card" data-stroke="${stroke}" width="${NODE.w}" height="${NODE.h}" rx="10" fill="${data ? '#232834' : '#1b1e26'}" stroke="${stroke}" stroke-width="2" ${data ? '' : 'stroke-dasharray="5 4"'}/>
            <text x="10" y="20" font-size="15" font-weight="800" fill="#fff">${r.n}</text>
            <text x="34" y="19" font-size="11" fill="#b6bdc9">${escape(data ? (data.name ?? r.layout) : 'empty')}</text>
            ${badge}
            <g transform="translate(8,30)">${thumb(data, NODE.w - 16, 56)}</g>
            ${tags}
            <text x="${NODE.w - 8}" y="${NODE.h - 7}" font-size="10" font-weight="700" text-anchor="end" fill="${r.summit ? '#ffc83d' : '#b48cff'}">${tag}</text>
            ${overlapping.has(r.n) ? `<text x="${NODE.w / 2}" y="${NODE.h - 22}" font-size="10" font-weight="800" fill="#ff4d4d" text-anchor="middle">OVERLAPS</text>` : ''}
        </g>`;
    }).join('');
    // (The corridors: a chip on the way from each room to the next, its turn; purple with a teleporter.)
    const chips = rooms.slice(0, -1).map(r => {
        const a = place(r.n), b = place(r.n + 1);
        const x = (a.x + b.x) / 2 + NODE.w / 2, y = (a.y + b.y) / 2 + NODE.h / 2;
        const fill = r.teleporter ? '#5b34b8' : '#2c3141';
        return `<g class="chip" data-corridor="${r.n}" transform="translate(${x - 40},${y - 11})" style="cursor:pointer">
            <rect width="80" height="22" rx="11" fill="${fill}" stroke="#3a4152" stroke-width="2" data-stroke="#3a4152"/>
            <text x="40" y="15" font-size="11" font-weight="700" fill="#ffe9a8" text-anchor="middle">${CORRIDOR_LABELS[turnOf(r)]}</text></g>`;
    }).join('');
    boardHost.innerHTML = `<svg width="${width}" height="${height}" font-family="system-ui, sans-serif">
        <polyline points="${centres}" fill="none" stroke="#3a4152" stroke-width="6" stroke-linejoin="round"/>${nodes}${chips}</svg>`;
    boardHost.querySelectorAll('.chip').forEach(chip => chip.addEventListener('click', () => pickCorridor(Number(chip.dataset.corridor), true)));
    boardHost.querySelectorAll('.node').forEach(node => {
        const n = Number(node.dataset.n);
        node.addEventListener('click', () => pickMapRoom(n, true));
        node.addEventListener('dblclick', () => { const layout = state.house.rooms[n - 1].layout; if (layout) void openRoom(layout); });
    });
    markBoard();
}
/** The picked room's card outlined (in place: a double-click's second click lands on the same card). */
function markBoard() {
    boardHost.querySelectorAll('.node').forEach(node => {
        const card = node.querySelector('rect.card');
        const mine = Number(node.dataset.n) === state.mapPick;
        card.setAttribute('stroke', mine ? '#ffe14d' : card.dataset.stroke);
        card.setAttribute('stroke-width', mine ? '3' : '2');
    });
    boardHost.querySelectorAll('.chip').forEach(chip => {
        const rect = chip.querySelector('rect');
        const mine = Number(chip.dataset.corridor) === state.corridorPick;
        rect.setAttribute('stroke', mine ? '#ffe14d' : rect.dataset.stroke);
    });
}
function setMapView(view) {
    state.mapView = view;
    document.querySelectorAll('[data-map]').forEach(b => b.classList.toggle('on', b.dataset.map === view));
    boardHost.style.display = state.page === 'map' && view === '2d' ? 'block' : 'none';
    if (view === '2d') drawBoard();
    if (view === '3d' && state.mapPick) pickMapRoom(state.mapPick, true);
    rememberSession();
}

/** The picked room: a yellow box round it; the camera's eye on it (`focus`). */
function pickMapRoom(n, focus = false) {
    state.mapPick = n;
    state.corridorPick = undefined;
    if (mapHighlight) { scene.remove(mapHighlight); mapHighlight.dispose(); mapHighlight = undefined; }
    const p = n && house3d?.placed[n - 1];
    if (p) {
        const bounds = new THREE.Box3(new THREE.Vector3(p.area.minX, p.y - 0.2, p.area.minZ), new THREE.Vector3(p.area.maxX, p.y + p.high + 1.6, p.area.maxZ));
        mapHighlight = new THREE.Box3Helper(bounds.expandByScalar(0.3), '#ffe14d');
        scene.add(mapHighlight);
        if (focus) {
            const centre = bounds.getCenter(new THREE.Vector3());
            const offset = camera.position.clone().sub(controls.target).setLength(Math.max(30, p.length * 1.4));
            controls.target.copy(centre);
            camera.position.copy(centre).add(offset);
        }
    }
    drawChart();
    markBoard();
    showMapPanel();
    rememberSession();
}

/** The camera over the whole house. */
function viewHouse() {
    if (!house3d) return;
    const bounds = new THREE.Box3();
    for (const p of house3d.placed) {
        bounds.expandByPoint(new THREE.Vector3(p.area.minX, p.y, p.area.minZ));
        bounds.expandByPoint(new THREE.Vector3(p.area.maxX, p.y + p.high + 4, p.area.maxZ));
    }
    const centre = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3()).length();
    controls.target.copy(centre);
    camera.position.copy(centre).add(new THREE.Vector3(-0.6, 0.7, -0.5).setLength(size * 0.75));
    camera.far = Math.max(500, size * 4);
    camera.updateProjectionMatrix();
}

/** The curve strip over the map: the aim, each room's score (click one to pick it). */
function drawChart() {
    if (state.page !== 'map' || !state.house) return;
    const rooms = state.house.rooms;
    const width = Math.max(600, mapHost.clientWidth || 900);
    const count = rooms.length;
    const cx = n => CHART.pad + ((n - 1) / Math.max(1, count - 1)) * (width - CHART.pad * 2);
    const cy = s => 10 + CHART.h - 20 - (s / 10) * (CHART.h - 30);
    const scores = rooms.map(r => { const data = roomData(r.layout); return data ? scoreRoom(data).score : undefined; });
    const aim = rooms.map(r => `${cx(r.n)},${cy(targetScore(r.n))}`).join(' ');
    const parts = [
        ...[0, 5, 10].map(s => `<line x1="${CHART.pad}" x2="${width - CHART.pad}" y1="${cy(s)}" y2="${cy(s)}" stroke="#2c313d"/><text x="8" y="${cy(s) + 4}" fill="#6f7785" font-size="11">${s}</text>`),
        ...rooms.filter(r => r.teleporter).map(r => `<line x1="${cx(r.n + 0.5)}" x2="${cx(r.n + 0.5)}" y1="8" y2="${CHART.h - 10}" stroke="#8f5bff" stroke-dasharray="3 4"/>`),
        `<polyline points="${aim}" fill="none" stroke="#6aa8ff" stroke-width="2" opacity="0.85"/>`,
        ...rooms.map((r, i) => `<g class="dot" data-n="${r.n}">${state.mapPick === r.n ? `<circle cx="${cx(r.n)}" cy="${cy(scores[i] ?? 0)}" r="8" fill="none" stroke="#ffe14d" stroke-width="2"/>` : ''}
            <circle cx="${cx(r.n)}" cy="${cy(scores[i] ?? 0)}" r="5" fill="${scores[i] === undefined ? '#3a4152' : FIT_COLORS[fit(scores[i], targetScore(r.n))]}"><title>Room ${r.n}: ${scores[i] === undefined ? 'empty' : f(scores[i])} (aim ${f(targetScore(r.n))})</title></circle>
            ${features(roomData(r.layout)).map((tag, k) => `<text x="${cx(r.n)}" y="${cy(scores[i] ?? 0) + 17 + k * 10}" fill="${FEATURES[tag].color}" font-size="9" font-weight="700" text-anchor="middle">${FEATURES[tag].letter}</text>`).join('')}
            <text x="${cx(r.n)}" y="${CHART.h - 1}" fill="#6f7785" font-size="9" text-anchor="middle">${r.n % 5 === 0 || r.n === 1 ? r.n : ''}</text></g>`),
        `<text x="${CHART.pad}" y="18" font-size="11">${Object.values(FEATURES).map(x => `<tspan fill="${x.color}" font-weight="700">${x.letter}</tspan><tspan fill="#9aa3ad"> ${x.name}   </tspan>`).join('')}</text>`,
        `<text x="${width - CHART.pad}" y="18" fill="#9aa3ad" font-size="11" text-anchor="end">blue: the aim · dots: each room (green on it, yellow near, red off; grey empty) · purple: teleporters</text>`,
    ];
    mapHost.innerHTML = `<svg width="${width}" height="${CHART.h}" font-family="system-ui, sans-serif">${parts.join('')}</svg>`;
    mapHost.querySelectorAll('.dot').forEach(dot => dot.addEventListener('click', () => pickMapRoom(Number(dot.dataset.n), true)));
}

/** Layouts by score, for swapping: the next easier or harder than `score`, or the nearest to `aim`. */
function swapLayout(r, how) {
    const scored = state.rooms.map(x => ({ id: x.id, score: scoreRoom(roomData(x.id)).score })).filter(x => x.id !== r.layout);
    const now = r.layout ? scoreRoom(roomData(r.layout)).score : targetScore(r.n);
    let pick;
    if (how === 'easier') pick = scored.filter(x => x.score < now).sort((a, b) => b.score - a.score)[0];
    else if (how === 'harder') pick = scored.filter(x => x.score > now).sort((a, b) => a.score - b.score)[0];
    else pick = scored.sort((a, b) => Math.abs(a.score - targetScore(r.n)) - Math.abs(b.score - targetScore(r.n)))[0];
    if (!pick) return;
    r.layout = pick.id;
    houseChanged();
}
function houseChanged() {
    state.houseDirty = true;
    document.getElementById('save-map').classList.add('dirty');
    drawMap();
    list();
}

/** Each feature: the rooms that have it; two in a row are flagged (spread them out). */
function spreadHtml() {
    const rows = Object.entries(FEATURES).map(([kind, x]) => {
        const rooms = state.house.rooms.filter(r => features(roomData(r.layout)).includes(kind)).map(r => r.n);
        if (!rooms.length) return '';
        const close = rooms.filter((n, i) => i > 0 && n - rooms[i - 1] === 1);
        return `<div><b style="color:${x.color}">${x.letter}</b> ${x.name}: ${rooms.map(n => (close.includes(n) || close.includes(n + 1) ? `<span class="bad">${n}</span>` : n)).join(', ')}</div>`;
    }).join('');
    return `${rows || '<div class="note">No hazards or movers yet.</div>'}<div class="note">Red: back to back, spread them out.</div>`;
}

/** A corridor's panel: its shape (left, straight, right: the house after it follows), its stairs, a teleporter. */
function showCorridorPanel(r, summary, overlaps) {
    const turn = turnOf(r);
    const mine = overlaps.filter(o => o.a.label === `safe room after ${r.n}` || o.b.label === `safe room after ${r.n}`);
    info.innerHTML = `
        <h2>Corridor after room ${r.n}</h2>
        <div class="note">The safe room between room ${r.n} and room ${r.n + 1}: the only place the way turns. Every room after it follows its shape.</div>
        <div class="buttons">${CORRIDOR_TYPES.map(type => `<button data-turn="${type}" class="${type === turn ? 'on' : ''}">${CORRIDOR_LABELS[type]}</button>`).join('')}</div>
        <label class="field"><span>Stairs up</span><input type="number" step="0.5" min="0" id="corridor-rise" value="${r.rise ?? RISE}"></label>
        <label class="field"><span>Teleporter</span><input type="checkbox" id="corridor-teleporter" ${r.teleporter ? 'checked' : ''}></label>
        ${mine.length ? `<div class="bad">Overlaps: ${mine.map(o => (o.a.label === `safe room after ${r.n}` ? o.b.label : o.a.label)).join(', ')}</div>` : ''}
        <div class="buttons">
            <button id="corridor-before">◀ Room ${r.n}</button><button id="corridor-after">Room ${r.n + 1} ▶</button>
        </div>
        ${summary}`;
    info.querySelectorAll('[data-turn]').forEach(button => button.addEventListener('click', () => { r.turn = button.dataset.turn; houseChanged(); }));
    document.getElementById('corridor-rise').addEventListener('change', event => { const v = Number(event.target.value); if (Number.isFinite(v)) { r.rise = v; houseChanged(); } });
    document.getElementById('corridor-teleporter').addEventListener('change', event => { r.teleporter = event.target.checked; houseChanged(); });
    document.getElementById('corridor-before').addEventListener('click', () => pickMapRoom(r.n, true));
    document.getElementById('corridor-after').addEventListener('click', () => pickMapRoom(r.n + 1, true));
    document.getElementById('view-house').addEventListener('click', viewHouse);
}

function showMapPanel() {
    if (state.page !== 'map') return;
    const house = state.house;
    const overlaps = house3d?.overlaps ?? [];
    const scored = house.rooms.map(r => ({ r, data: roomData(r.layout) })).filter(x => x.data);
    const fits = scored.map(({ r, data }) => fit(scoreRoom(data).score, targetScore(r.n)));
    const summary = `<h2>House</h2><div class="kv">
        <span>Rooms</span><span>${house.rooms.length} (${scored.length} with a layout)</span>
        <span>Teleporters</span><span>after ${house.rooms.filter(r => r.teleporter).map(r => r.n).join(', ') || 'none'}</span>
        <span>On the curve</span><span><span class="ok">${fits.filter(x => x === 'on').length} on</span> · ${fits.filter(x => x === 'near').length} near · <span class="bad">${fits.filter(x => x === 'off').length} off</span></span>
        <span>Overlaps</span><span class="${overlaps.length ? 'bad' : 'ok'}">${overlaps.length ? `${overlaps.length}` : 'none'}</span>
        </div>
        ${overlaps.map(o => `<div class="bad">${o.a.label} × ${o.b.label}</div>`).join('')}
        <h2>Spread</h2>${spreadHtml()}
        <div class="note">The aim climbs over the house and, in each stretch of ${HOUSE_CURVE.every}, ramps up to a peak before the teleporter, then eases back: hard, a breather, harder.</div>
        <div class="buttons"><button id="view-house">See the whole house</button></div>`;
    if (state.corridorPick) { showCorridorPanel(house.rooms[state.corridorPick - 1], summary, overlaps); return; }
    const r = state.mapPick && house.rooms[state.mapPick - 1];
    if (!r) {
        info.innerHTML = `<h2>Room</h2><div class="note">Click a room (in 3D, or a dot on the curve); double-click to open its layout.</div>${summary}`;
        document.getElementById('view-house').addEventListener('click', viewHouse);
        return;
    }
    const data = roomData(r.layout);
    const result = data && scoreRoom(data);
    const target = targetScore(r.n);
    const options = ['<option value="">(empty)</option>', ...state.rooms
        .map(x => ({ x, score: scoreRoom(roomData(x.id)).score }))
        .sort((a, b) => a.score - b.score)
        .map(({ x, score }) => {
            const others = usedIn(x.id).filter(n => n !== r.n);
            const tags = features(roomData(x.id)).map(tag => FEATURES[tag].name).join(', ');
            return `<option value="${x.id}" ${x.id === r.layout ? 'selected' : ''}>${f(score)} · ${escape(x.name)}${tags ? ` [${tags}]` : ''}${others.length ? ` (also ${others.join(', ')})` : ''}</option>`;
        })];
    const last = r.n === house.rooms.length;
    info.innerHTML = `
        <h2>Room ${r.n}${r.summit ? ' · the tower’s top' : ''}</h2>
        <div>${features(data).map(tag => `<b style="color:${FEATURES[tag].color}">${FEATURES[tag].name}</b>`).join(' · ') || '<span class="note">no hazards</span>'}</div>
        <label class="field"><span>Layout</span><select id="slot-layout">${options.join('')}</select></label>
        <div class="buttons">
            <button id="slot-easier" title="The next easier layout">Easier</button>
            <button id="slot-aim" title="The layout nearest the aim here (${f(target)})">Best for the aim</button>
            <button id="slot-harder" title="The next harder layout">Harder</button>
        </div>
        ${last ? '' : `<div class="buttons"><button id="slot-corridor" title="The safe room after it: its turn, stairs, teleporter">Corridor after: ${CORRIDOR_LABELS[turnOf(r)]} ▸</button></div>`}
        <label class="field"><span>Summit</span><input type="checkbox" id="slot-summit" ${r.summit ? 'checked' : ''}></label>
        <div class="buttons">
            ${r.layout ? '<button id="slot-open">Open layout</button>' : ''}
            <button id="slot-new" title="An empty layout, room-${r.n}, for this room">New empty for it</button>
            ${r.layout ? `<button id="slot-copy" title="A copy of ${r.layout} as room-${r.n}, for this room alone">Copy for it</button>` : ''}
        </div>
        ${result ? scoreBlock(result, target) : `<div class="note">No layout yet: aim ${f(target)}.</div>`}
        ${summary}`;
    document.getElementById('view-house').addEventListener('click', viewHouse);
    document.getElementById('slot-layout').addEventListener('change', event => { r.layout = event.target.value || null; houseChanged(); });
    document.getElementById('slot-easier').addEventListener('click', () => swapLayout(r, 'easier'));
    document.getElementById('slot-harder').addEventListener('click', () => swapLayout(r, 'harder'));
    document.getElementById('slot-aim').addEventListener('click', () => swapLayout(r, 'aim'));
    document.getElementById('slot-corridor')?.addEventListener('click', () => pickCorridor(r.n, true));
    document.getElementById('slot-summit').addEventListener('change', event => { r.summit = event.target.checked; houseChanged(); });
    document.getElementById('slot-open')?.addEventListener('click', () => openRoom(r.layout));
    const make = async from => {
        const created = await createLayout(`room-${r.n}`, from);
        if (!created) return;
        r.layout = created.id;
        houseChanged();
    };
    document.getElementById('slot-new').addEventListener('click', () => make());
    document.getElementById('slot-copy')?.addEventListener('click', () => make(r.layout));
}

// ---- pages, lists, saving ----
function setPage(page) {
    state.page = page;
    document.body.classList.toggle('map', page === 'map');
    mapHost.style.display = page === 'map' ? 'block' : 'none';
    boardHost.style.display = page === 'map' && state.mapView === '2d' ? 'block' : 'none';
    document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('on', b.dataset.page === page));
    resize();
    if (page === 'map') {
        document.getElementById('title').textContent = 'THE HOUSE';
        // (The rooms' pieces away, the house in: the 3D camera over all of it, or on the picked room.)
        clearScene();
        for (const group of Object.values(layers)) group.visible = false;
        mapGroup.visible = true;
        setView('3d');
        drawMap();
        // (The link names a layout only while one's open: the map's page has none.)
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        const back = restoreCamera();
        if (state.corridorPick) pickCorridor(state.corridorPick, !back); else if (state.mapPick) pickMapRoom(state.mapPick, !back); else if (!back) viewHouse();
        rememberSession();
    } else {
        clearMap();
        if (mapHighlight) { scene.remove(mapHighlight); mapHighlight.dispose(); mapHighlight = undefined; }
        mapGroup.visible = false;
        document.querySelectorAll('#layers input').forEach((input, i) => { Object.values(layers)[i].visible = input.checked; });
        perspective.far = 500;
        perspective.updateProjectionMatrix();
        document.getElementById('title').textContent = state.room?.name ?? '—';
        resize();
        if (state.room) { draw(); setView(state.view); }
        showRoomPanel();
    }
}

async function openRoom(id) {
    let data = state.drafts[id];
    if (!data) {
        const response = await fetch(`/api/room?id=${encodeURIComponent(id)}`);
        if (!response.ok) return;
        data = await response.json();
    }
    state.id = id;
    state.room = data;
    state.undo = [];
    state.selected = undefined;
    location.hash = id;
    document.querySelectorAll('#room-list .room').forEach(item => item.classList.toggle('on', item.dataset.id === id));
    document.getElementById('save').classList.toggle('dirty', Boolean(state.drafts[id]));
    setPage('room');
    draw();
    setView(state.view);
    showRoomPanel();
}

async function save() {
    if (!state.room) return;
    const response = await fetch(`/api/room?id=${encodeURIComponent(state.id)}`, { method: 'PUT', body: JSON.stringify(state.room) });
    if (!response.ok) return;
    state.room.edited = true;
    delete state.drafts[state.id];
    const entry = state.rooms.find(r => r.id === state.id);
    if (entry) { entry.data = structuredClone(state.room); entry.edited = true; entry.name = state.room.name; entry.length = state.room.length; }
    else await loadRooms();
    document.getElementById('save').classList.remove('dirty');
    list();
}

async function saveMap() {
    const response = await fetch('/api/house', { method: 'PUT', body: JSON.stringify(state.house) });
    if (!response.ok) return;
    state.houseDirty = false;
    document.getElementById('save-map').classList.remove('dirty');
}

async function createLayout(id, from) {
    const response = await fetch('/api/room/new', { method: 'POST', body: JSON.stringify({ id, from }) });
    const result = await response.json();
    if (!response.ok) {
        info.insertAdjacentHTML('afterbegin', `<div class="bad">${escape(result.error ?? 'could not make it')}</div>`);
        return undefined;
    }
    await loadRooms();
    return result;
}

async function loadRooms() {
    state.rooms = await (await fetch('/api/rooms')).json();
    list();
}

function list() {
    const listHost = document.getElementById('room-list');
    listHost.innerHTML = '';
    const sections = [['hand', 'Hand-made'], ['feature', 'Feature variants'], ['generated', 'Generated'], ['editor', 'Made here']];
    for (const [source, title] of sections) {
        const mine = state.rooms.filter(r => (r.source ?? 'editor') === source);
        if (!mine.length) continue;
        listHost.insertAdjacentHTML('beforeend', `<div class="section">${title}</div>`);
        for (const r of mine) {
            const item = document.createElement('div');
            item.className = `room${r.id === state.id ? ' on' : ''}`;
            item.dataset.id = r.id;
            const score = scoreRoom(roomData(r.id)).score;
            const used = usedIn(r.id);
            const letters = features(roomData(r.id)).map(tag => `<b style="color:${FEATURES[tag].color}" title="${FEATURES[tag].name}">${FEATURES[tag].letter}</b>`).join('');
            item.innerHTML = `<span class="${state.drafts[r.id] ? 'unsaved' : ''}">${escape(r.name)}</span><small title="features · difficulty · rooms it's in">${letters} ${f(score)}${used.length ? ` · #${used.join(',')}` : ''}</small>`;
            item.addEventListener('click', () => openRoom(r.id));
            listHost.appendChild(item);
        }
    }
    if (!state.rooms.length) listHost.innerHTML = '<div class="note" style="padding:8px">No rooms: Rebake from code.</div>';
}

// ---- the bar ----
const layerBar = document.getElementById('layers');
for (const [name, title] of Object.entries(LAYERS)) {
    const item = document.createElement('label');
    item.innerHTML = `<input type="checkbox" checked> ${title}`;
    const input = item.querySelector('input');
    input.checked = session.layers[name] ?? true;
    layers[name].visible = input.checked;
    input.addEventListener('change', event => { layers[name].visible = event.target.checked; rememberSession(); });
    layerBar.appendChild(item);
}
document.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.page === 'room' && !state.room) { const first = state.rooms[0]?.id; if (first) void openRoom(first); return; }
    setPage(b.dataset.page);
}));
document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.getElementById('snap').addEventListener('click', event => {
    state.snap = !state.snap;
    event.currentTarget.classList.toggle('on', state.snap);
    attachGizmo();
    rememberSession();
});
document.getElementById('add').addEventListener('change', event => {
    const kind = event.target.value;
    event.target.value = '';
    if (kind && state.room) addPiece(kind);
});
document.getElementById('undo').addEventListener('click', undo);
document.getElementById('save').addEventListener('click', () => void save());
document.getElementById('save-map').addEventListener('click', () => void saveMap());
document.querySelectorAll('[data-map]').forEach(b => b.addEventListener('click', () => setMapView(b.dataset.map)));
document.getElementById('new-empty').addEventListener('click', async () => {
    const id = document.getElementById('new-name').value.trim();
    const created = await createLayout(id);
    if (created) { document.getElementById('new-name').value = ''; await openRoom(created.id); }
});
document.getElementById('new-copy').addEventListener('click', async () => {
    const id = document.getElementById('new-name').value.trim();
    if (!state.id) return;
    const created = await createLayout(id, state.id);
    if (created) { document.getElementById('new-name').value = ''; await openRoom(created.id); }
});
document.getElementById('rebake').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = 'Baking…';
    const response = await fetch('/api/bake', { method: 'POST' });
    const result = await response.json();
    button.disabled = false;
    button.textContent = 'Rebake from code';
    if (result.error) { info.innerHTML = `<h2>Bake failed</h2><pre>${escape(result.error)}</pre>`; return; }
    state.rooms = result.rooms;
    list();
    if (state.page === 'map') drawMap(); else if (state.id && !state.drafts[state.id]) { delete state.drafts[state.id]; await openRoom(state.id); }
});

window.addEventListener('keydown', event => {
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    if (mod && key === 's') { event.preventDefault(); if (state.page === 'map') void saveMap(); else void save(); return; }
    if (state.page !== 'room') return;
    if (mod && key === 'z') { event.preventDefault(); undo(); return; }
    if (mod) return;
    if (key === 'w') setMode('translate');
    else if (key === 'e') setMode('rotate');
    else if (key === 'r') setMode('scale');
    else if (key === 'f') focusSelected();
    else if (key === 'd') duplicateSelected();
    else if (key === 'delete' || key === 'backspace') deleteSelected();
    else if (key === 'escape') select(undefined);
});

// ---- start ----
await loadRooms();
state.house = await (await fetch('/api/house')).json();
list();
resize();
// (Back where you were: the link's layout (#id) first, else the session's page, layout and selection, or room and view.)
state.snap = session.snap;
document.getElementById('snap').classList.toggle('on', state.snap);
setMode(['translate', 'rotate', 'scale'].includes(session.mode) ? session.mode : 'translate');
state.view = session.view === 'top' ? 'top' : '3d';
state.mapView = session.mapView === '2d' ? '2d' : '3d';
document.querySelectorAll('[data-map]').forEach(b => b.classList.toggle('on', b.dataset.map === state.mapView));
const known = id => id && state.rooms.some(r => r.id === id);
const first = location.hash.slice(1);
const roomToOpen = known(first) ? first : session.page === 'room' && known(session.id) ? session.id : undefined;
if (roomToOpen) {
    await openRoom(roomToOpen);
    if (session.selected && roomToOpen === session.id && exists(session.selected)) select(session.selected);
} else {
    state.mapPick = session.mapPick;
    state.corridorPick = session.corridorPick;
    setPage('map');
    setMapView(state.mapView);
}
restoring = false;
