// The level editor: a scene level (levels/*.json, the character package's level/LevelTypes.ts) in 3D, built from the
// game's own level/LevelGeometry.ts (blocks, stairs, the track's rooms and corridors) and core/roads/RoadGrid.ts (road
// tiles), so what's shown is what the game builds.
//
// 👆 Select: click a thing to select it; drag the gizmo to move it (snapped to SNAP); its numbers in the inspector.
// Del deletes, Ctrl+D copies, Esc lets go. ＋ Block / Stairs / Sign / Ladder / Moving platform / Pool / Trap / Marker add one where the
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
import { MARKER_KINDS, POOL_KINDS } from '/level/LevelTypes.ts';
import { RAMP_DEFAULTS, rampTriangles } from '/level/RampShape.ts';
import { BUMP_DEFAULTS, bumpTriangles } from '/level/BumpShape.ts';
import { TERRAIN_DEFAULTS, terrainTriangles } from '/level/TerrainShape.ts';
import { RAIL_DEFAULTS, railPath, railPosts } from '/level/RailShape.ts';
import { BOOST_DEFAULTS, LOOP_DEFAULTS, boostFrame, loopEntrySpeed, loopPad, loopTriangles } from '/level/LoopShape.ts';
import { TRAP_KINDS, TRAP_SIZE, trapBoxes, trapFrame } from '/level/TrapShapes.ts';
import { courseLayout, courseOf, simpleSlope } from '/level/CourseShape.ts';
import { WARNING_DEPTH, warningStripe } from '/level/WarningStripe.ts';
import { placeProp, propCollider } from '/level/PropFit.ts';
import { setModelCatalog, openModelPicker } from './modelPicker.js';
import { openLibraryPicker } from './library.js';
import { ECONOMY_MODELS } from '/economy/EconomyModelList.ts';
import { roadCellAt, roadCellKey, solveRoads } from '/core/roads/RoadGrid.ts';

const SNAP = 0.25;
const UNDO_LIMIT = 100;
const MARKER_COLORS = { spawn: '#ffffff', weapons: '#e0b45a', eggs: '#f2a7c3', 'giant-egg': '#f2c14e', crate: '#c98f52',
    target: '#e58a4d', npc: '#f18536', 'hat-shop': '#b990f4', pickup: '#ffd24b', wings: '#d9b8ff', treadmill: '#e04b3f', 'fly-pad': '#61c3ff', vehicle: '#4cc95a',
    checkpoint: '#36d1ff', finish: '#ff3df2' };
const POOL_COLORS = { water: '#3fb7d9', lava: '#ff4a12', poison: '#6fdc2a', shark: '#1d5f9e' };
const TRAP_COLORS = { post: '#6b7282', axe: '#c9ced6', stomper: '#8a5a44', arrows: '#e0b45a', spinner: '#ff6b5e', trampoline: '#ff5e9a' };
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
/** The Tool Studio: the character package's own dev server (port 8010: it can save items). */
let toolsUrl = 'http://127.0.0.1:8010/tools.html';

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
            // (A warning stripe's material is shared by them all (level/WarningStripe.ts): kept.)
            if (object.material?.map && !object.userData.keepMaterial) { object.material.map.dispose(); object.material.dispose(); }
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
    ground.position.set(level.ground.x ?? 0, 0, level.ground.z ?? 0);
    ground.userData.ground = true;
    world.add(ground);
    if (level.ground.grid) {
        const grid = new THREE.GridHelper(size, size, '#5e8271', '#789b80');
        grid.position.set(level.ground.x ?? 0, 0.005, level.ground.z ?? 0);
        world.add(grid);
    }
    const { boxes, track } = levelBoxes(level);
    solvedTrack = track;
    for (const box of boxes) {
        const select = box.source.list === 'track' ? { list: 'track', index: box.source.index } : box.source;
        world.add(boxMesh(box.min, box.max, box.color, select, box.kind === 'ceiling' ? 0.35 : 1));
    }
    (level.props ?? []).forEach((prop, index) => void showProp(prop, index));
    level.blocks.forEach((block, index) => {
        const stripe = warningStripe(block);
        if (!stripe) return;
        stripe.userData.keepMaterial = true;
        stripe.userData.select = { list: 'blocks', index };
        world.add(stripe);
    });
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
    (level.pools ?? []).forEach((pool, index) => {
        const { x, z, w, d } = pool;
        world.add(boxMesh([x - w / 2, 0.01, z - d / 2], [x + w / 2, 0.06, z + d / 2], POOL_COLORS[pool.kind] ?? '#3fb7d9', { list: 'pools', index }, 0.8));
        const tag = label(pool.kind.toUpperCase(), '#fff6de', 1.6);
        tag.position.set(x, 0.9, z);
        tag.userData.billboard = true;
        tag.userData.select = { list: 'pools', index };
        world.add(tag);
    });
    (level.traps ?? []).forEach((trap, index) => buildTrap(trap, { list: 'traps', index }));
    // (The ramps: the game's own shape (level/RampShape.ts), an arrow up the way they rise.)
    (level.ramps ?? []).forEach((ramp, index) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(rampTriangles(ramp), 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material(ramp.color ?? RAMP_DEFAULTS.color));
        mesh.userData.select = { list: 'ramps', index };
        world.add(mesh);
        overlay.add(facingArrow(ramp.x, ramp.z, (ramp.turns ?? 0) * Math.PI / 2, '#ffffff'));
    });
    // (The speed bumps: the game's own shape (level/BumpShape.ts), an arrow the way over them.)
    (level.bumps ?? []).forEach((bump, index) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(bumpTriangles(bump), 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material(bump.color ?? BUMP_DEFAULTS.color));
        mesh.userData.select = { list: 'bumps', index };
        world.add(mesh);
        const arrow = facingArrow(bump.x, bump.z, (bump.turns ?? 0) * Math.PI / 2, '#ffffff');
        arrow.position.y += bump.base ?? 0;
        overlay.add(arrow);
    });
    // (The terrains: the game's own shape (level/TerrainShape.ts), its colours as the game has them.)
    (level.terrains ?? []).forEach((terrain, index) => {
        const { positions, colors } = terrainTriangles(terrain);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
        mesh.userData.select = { list: 'terrains', index };
        world.add(mesh);
    });
    // (The rails: the game's own path (level/RailShape.ts) as a pipe, its posts, a handle on each point (green: its start).)
    (level.rails ?? []).forEach((rail, index) => {
        const path = railPath(rail);
        if (path.length < 2) return;
        const curve = new THREE.CatmullRomCurve3(path.map(({ pos }) => new THREE.Vector3(...pos)));
        // (Drawn fatter than it is, so it can be clicked.)
        const radius = Math.max(0.12, rail.radius ?? RAIL_DEFAULTS.radius);
        world.add(shape(new THREE.TubeGeometry(curve, Math.max(8, path.length), radius, 8, false), rail.color ?? RAIL_DEFAULTS.color, { list: 'rails', index }));
        if (rail.posts ?? RAIL_DEFAULTS.posts) {
            for (const post of railPosts(rail, path)) {
                overlay.add(boxMesh([post.x - 0.05, 0, post.z - 0.05], [post.x + 0.05, post.top, post.z + 0.05], RAIL_DEFAULTS.postColor, null));
            }
        }
        rail.points.forEach((point, k) => {
            const handle = shape(new THREE.SphereGeometry(0.22, 12, 8), k === 0 ? '#35b36a' : '#4c8dff', { list: 'railPoints', index, point: k });
            handle.position.set(point.x, point.y, point.z);
            world.add(handle);
        });
    });
    // (The loops: the game's own shape (level/LoopShape.ts), an arrow at the way in.)
    (level.loops ?? []).forEach((loop, index) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(loopTriangles(loop), 3));
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, material(loop.color ?? LOOP_DEFAULTS.color));
        mesh.userData.select = { list: 'loops', index };
        world.add(mesh);
        overlay.add(facingArrow(loop.x, loop.z, (loop.turns ?? 0) * Math.PI / 2, '#ffffff'));
        // (Its way in's built-in boost pad, as the game builds it.)
        const pad = loopPad(loop);
        if (pad) {
            const { corners } = boostFrame(pad);
            const xs = corners.map(([x]) => x);
            const zs = corners.map(([, z]) => z);
            const y = pad.base ?? 0;
            world.add(boxMesh([Math.min(...xs), y + 0.01, Math.min(...zs)], [Math.max(...xs), y + 0.06, Math.max(...zs)], '#ffcf3a', { list: 'loops', index }, 0.9));
        }
    });
    // (The grass patches: a green plate, a few tufts.)
    (level.grass ?? []).forEach((patch, index) => {
        const { x, z, w, d } = patch;
        world.add(boxMesh([x - w / 2, 0.01, z - d / 2], [x + w / 2, Math.max(0.08, patch.height ?? 0.5), z + d / 2], patch.color ?? '#4f9e3a', { list: 'grass', index }, 0.75));
        const tag = label('GRASS', '#fff6de', 1.6);
        tag.position.set(x, 1, z);
        tag.userData.billboard = true;
        tag.userData.select = { list: 'grass', index };
        world.add(tag);
    });
    // (The boost pads: a yellow plate, an arrow its way.)
    (level.boosts ?? []).forEach((boost, index) => {
        const { corners } = boostFrame(boost);
        const xs = corners.map(([x]) => x);
        const zs = corners.map(([, z]) => z);
        const y = boost.base ?? 0;
        world.add(boxMesh([Math.min(...xs), y + 0.01, Math.min(...zs)], [Math.max(...xs), y + 0.06, Math.max(...zs)], '#ffcf3a', { list: 'boosts', index }, 0.9));
        overlay.add(facingArrow(boost.x, boost.z, (boost.turns ?? 0) * Math.PI / 2, '#1b2540'));
    });
    if (level.course) buildCourse();
    level.markers.forEach((marker, index) => {
        const color = marker.color ?? MARKER_COLORS[marker.kind] ?? '#ffffff';
        markerStandIn(marker, color, { list: 'markers', index });
        // (What stands there in the game: the treadmill's footprint (its belt along z, the console at +z); a pad's disc.)
        if (marker.kind === 'treadmill') overlay.add(boxMesh([marker.x - 0.65, marker.y, marker.z - 1.45], [marker.x + 0.65, marker.y + 0.27, marker.z + 1.45], color, null, 0.5));
        else if (marker.kind === 'wings' || marker.kind === 'fly-pad') overlay.add(boxMesh([marker.x - 0.95, marker.y, marker.z - 0.95], [marker.x + 0.95, marker.y + 0.08, marker.z + 0.95], color, null, 0.5));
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
        if (marker.kind === 'vehicle') void showVehicle(marker, index);
    });
    if (level.track) buildTrackOverlay();
    buildRoads();
    showSelection();
    renderProblems();
    renderPieceList();
}

/** A mesh of any geometry, selectable as `select`. */
function shape(geometry, color, select, opacity = 1) {
    const mesh = new THREE.Mesh(geometry, material(color, opacity));
    if (select) mesh.userData.select = select;
    return mesh;
}

/** A trap as the game builds it (level/TrapShapes: its posts and beams), its moving part where it rests, and how far
 * it reaches (faint, in the overlay). */
function buildTrap(trap, select) {
    for (const { center, size } of trapBoxes(trap)) {
        world.add(boxMesh(center.map((v, k) => v - size[k] / 2), center.map((v, k) => v + size[k] / 2), TRAP_COLORS.post, select));
    }
    const { forward, across } = trapFrame(trap);
    const { x, z } = trap;
    const tag = label(trap.kind.toUpperCase(), '#fff6de', 1.6);
    tag.userData.billboard = true;
    tag.userData.select = select;
    if (trap.kind === 'axe') {
        const { pivot, head, amplitude } = TRAP_SIZE.axe;
        // (The blade at the bottom of its swing, the arc it sweeps across the way.)
        const blade = shape(new THREE.BoxGeometry(across[0] ? 1.6 : 0.15, 1.2, across[0] ? 0.15 : 1.6), TRAP_COLORS.axe, select);
        blade.position.set(x, head, z);
        const rod = shape(new THREE.CylinderGeometry(0.05, 0.05, pivot - head), TRAP_COLORS.post, select);
        rod.position.set(x, (pivot + head) / 2, z);
        world.add(blade, rod);
        const reach = Math.sin(amplitude) * (pivot - head) + 0.8;
        overlay.add(boxMesh([x - Math.abs(across[0]) * reach - Math.abs(forward[0]) * 0.3, 0.02, z - Math.abs(across[1]) * reach - Math.abs(forward[1]) * 0.3],
            [x + Math.abs(across[0]) * reach + Math.abs(forward[0]) * 0.3, 0.05, z + Math.abs(across[1]) * reach + Math.abs(forward[1]) * 0.3], TRAP_COLORS.axe, null, 0.3));
        tag.position.set(x, pivot + 1.2, z);
    } else if (trap.kind === 'stomper') {
        const { slab, rise, top } = TRAP_SIZE.stomper;
        world.add(boxMesh([x - slab / 2, rise, z - slab / 2], [x + slab / 2, rise + 0.5, z + slab / 2], TRAP_COLORS.stomper, select));
        overlay.add(boxMesh([x - slab / 2, 0.02, z - slab / 2], [x + slab / 2, 0.05, z + slab / 2], TRAP_COLORS.stomper, null, 0.35));
        tag.position.set(x, top + 1.2, z);
    } else if (trap.kind === 'arrows') {
        const { reach, height } = TRAP_SIZE.arrows;
        // (The arrows' line, across the way.)
        const line = boxMesh([x - Math.abs(across[0]) * reach - Math.abs(forward[0]) * 0.04, height - 0.04, z - Math.abs(across[1]) * reach - Math.abs(forward[1]) * 0.04],
            [x + Math.abs(across[0]) * reach + Math.abs(forward[0]) * 0.04, height + 0.04, z + Math.abs(across[1]) * reach + Math.abs(forward[1]) * 0.04], '#ff4a3a', select);
        world.add(line);
        tag.position.set(x, 3, z);
    } else if (trap.kind === 'spinner') {
        const { arm, hub } = TRAP_SIZE.spinner;
        const hubMesh = shape(new THREE.CylinderGeometry(hub, hub, 0.9, 24), '#f2f2f2', select);
        hubMesh.position.set(x, 0.45, z);
        const bars = shape(new THREE.BoxGeometry(arm * 2, 0.3, 0.3), TRAP_COLORS.spinner, select);
        bars.position.set(x, 0.75, z);
        world.add(hubMesh, bars);
        const sweep = shape(new THREE.RingGeometry(arm - 0.15, arm, 48).rotateX(-Math.PI / 2), TRAP_COLORS.spinner, null, 0.4);
        sweep.position.set(x, 0.03, z);
        overlay.add(sweep);
        tag.position.set(x, 2.4, z);
    } else if (trap.kind === 'trampoline') {
        const { radius, height } = TRAP_SIZE.trampoline;
        const pad = shape(new THREE.CylinderGeometry(radius, radius * 1.1, height, 32), TRAP_COLORS.trampoline, select);
        const base = trap.base ?? 0;
        pad.position.set(x, base + height / 2, z);
        world.add(pad);
        tag.position.set(x, base + 1.8, z);
    }
    // (Which way you run past it: an arrow on the ground.)
    if (trap.kind !== 'spinner' && trap.kind !== 'trampoline') overlay.add(facingArrow(x, z, Math.atan2(forward[0], forward[1]), '#ffd34d'));
    world.add(tag);
}

/** A flat arrow on the ground at (x, z) pointing `heading` (0: +z). */
function facingArrow(x, z, heading, color) {
    const arrow = shape(new THREE.ConeGeometry(0.4, 1, 3).rotateX(Math.PI / 2), color, null);
    arrow.position.set(x + Math.sin(heading) * 1.4, 0.1, z + Math.cos(heading) * 1.4);
    arrow.rotation.y = heading;
    return arrow;
}

/** The boulder course (the level's `course`, level/CourseShape works out its pieces as the game does): the ramp
 * along its path (click it: the course's settings), a handle on each point (drag it, up and down too), the summit, the
 * arch the boulders come from, the trophy, the portal, and where you start. */
function buildCourse() {
    const course = level.course;
    if (course.path.length < 2) return;
    const c = courseLayout(course);
    const path = new THREE.CatmullRomCurve3(course.path.map(({ x, y, z }) => new THREE.Vector3(x, y, z)), false, 'centripetal');
    // (The ramp as a ribbon: the path's points, `width` across.)
    const count = 60, positions = [], indices = [];
    for (let i = 0; i <= count; i++) {
        const point = path.getPointAt(i / count), tangent = path.getTangentAt(i / count);
        const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize().multiplyScalar(course.width / 2);
        positions.push(point.x - side.x, point.y, point.z - side.z, point.x + side.x, point.y, point.z + side.z);
        if (i) indices.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, i * 2, i * 2 + 1, (i - 1) * 2 + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const ramp = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#b78459', roughness: 0.9, side: THREE.DoubleSide }));
    ramp.userData.select = { list: 'course', index: 0 };
    world.add(ramp);
    course.path.forEach((point, index) => {
        const handle = shape(new THREE.SphereGeometry(0.45, 16, 12), index === 0 ? '#35b36a' : index === course.path.length - 1 ? '#ffd34d' : '#4c8dff',
            { list: 'coursePoints', index });
        handle.position.set(point.x, point.y + 0.45, point.z);
        world.add(handle);
    });
    const { center, size } = c.summit;
    world.add(boxMesh(center.map((v, k) => v - size[k] / 2), center.map((v, k) => v + size[k] / 2), '#6f9e89', { list: 'course', index: 0 }));
    for (const post of c.arch.posts) overlay.add(boxMesh([post[0] - 0.25, post[1] - 1.5, post[2] - 0.25], [post[0] + 0.25, post[1] + 1.5, post[2] + 0.25], '#6b7282', null));
    const beam = shape(new THREE.BoxGeometry(c.arch.span, 0.55, 0.7), '#e38a4c', null);
    beam.position.set(...c.arch.beam);
    beam.rotation.y = Math.atan2(c.along[0], c.along[1]);
    overlay.add(beam);
    const trophy = shape(new THREE.CylinderGeometry(1.5, 1.65, 0.18, 32), '#eac15e', null);
    trophy.position.set(c.trophy[0], c.trophy[1] + 0.09, c.trophy[2]);
    const portal = shape(new THREE.TorusGeometry(1.05, 0.16, 12, 40), '#68dbef', null);
    portal.position.set(c.portal[0], c.portal[1] + 1.25, c.portal[2]);
    portal.rotation.y = Math.atan2(c.along[0], c.along[1]);
    overlay.add(trophy, portal, facingArrow(c.start[0], c.start[2], c.heading, '#35b36a'));
    for (const [text, at] of [['BOULDERS START', [course.path[0].x, course.path[0].y + 1.8, course.path[0].z]], ['TOP', [c.arch.beam[0], c.arch.top + 1.2, c.arch.beam[2]]],
        ['TROPHY', [c.trophy[0], c.trophy[1] + 2.2, c.trophy[2]]], ['PORTAL', [c.portal[0], c.portal[1] + 3, c.portal[2]]]]) {
        const tag = label(text, '#fff6de', 2.4);
        tag.position.set(...at);
        tag.userData.billboard = true;
        overlay.add(tag);
    }
}

/** What the game puts on a marker, roughly (Gym.ts): crates, practice blocks, eggs, people, the shop's zone; the
 * spawn's facing. */
function markerStandIn(marker, color, select) {
    const { x, y, z } = marker;
    if (marker.kind === 'crate') world.add(boxMesh([x - 0.45, y - 0.45, z - 0.45], [x + 0.45, y + 0.45, z + 0.45], '#c98f52', select));
    else if (marker.kind === 'target') world.add(boxMesh([x - 0.6, y, z - 0.6], [x + 0.6, y + 1.4, z + 0.6], color, select));
    else if (marker.kind === 'eggs') {
        for (const [c, dx, dz] of [['#f4ecdc', -0.5, 0.4], ['#9fd3e8', 0.5, 0.2], ['#f2a7c3', 0, -0.6]]) {
            const egg = shape(new THREE.SphereGeometry(0.13, 12, 8).scale(1, 1.25, 1), c, select);
            egg.position.set(x + dx, y + 0.16, z + dz);
            world.add(egg);
        }
    } else if (marker.kind === 'giant-egg') {
        const egg = shape(new THREE.SphereGeometry(0.42, 16, 12).scale(1, 1.25, 1), '#f2c14e', select);
        egg.position.set(x, y + 0.52, z);
        world.add(egg);
    } else if (marker.kind === 'npc' || marker.kind === 'hat-shop') {
        const body = shape(new THREE.CapsuleGeometry(0.3, 1, 4, 12), marker.kind === 'npc' ? '#f18536' : '#9b5ce5', select);
        body.position.set(x, y + 0.8, z);
        world.add(body);
        // (The hat shop's zone: walk in to shop.)
        if (marker.kind === 'hat-shop') overlay.add(boxMesh([x - 1.5, y, z + 0.6], [x + 1.5, y + 0.06, z + 3.2], '#b990f4', null, 0.35));
    } else if (marker.kind === 'spawn' || marker.kind === 'checkpoint' || marker.kind === 'finish') {
        const heading = (marker.turns ?? 0) * Math.PI / 2;
        const arrow = facingArrow(x, z, heading, '#ffffff');
        arrow.position.y += y;
        overlay.add(arrow);
        // (A gate across the way, as games/bike builds it: two posts GATE_WIDTH apart, a bar over.)
        if (marker.kind !== 'spawn') {
            const [ax, az] = [Math.cos(heading), -Math.sin(heading)];
            const half = 3.5;
            for (const side of [-1, 1]) {
                const post = shape(new THREE.CylinderGeometry(0.18, 0.18, 4, 10), color, select);
                post.position.set(x + ax * half * side, y + 2, z + az * half * side);
                world.add(post);
            }
            const bar = shape(new THREE.BoxGeometry(half * 2, 0.6, 0.2), color, select);
            bar.position.set(x, y + 4, z);
            bar.rotation.y = heading;
            world.add(bar);
        }
    }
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

// ---------------------------------------------------------------- vehicles (vehicles/vehicles.json: set up in the Tool Studio)

/** The vehicles (loaded at the start), and their models. */
let vehicleCatalog = [];
const vehicleSources = new Map();
const vehicleOf = (marker) => vehicleCatalog.find((vehicle) => vehicle.id === marker.model) ?? vehicleCatalog[0];

/** A vehicle marker's vehicle, fitted as the game fits it (vehicles/Vehicle.ts fit()), facing its way. */
async function showVehicle(marker, index) {
    const build = pickupBuild;
    const def = vehicleOf(marker);
    if (!def) return;
    let source = vehicleSources.get(def.model);
    if (!source) {
        source = loader.loadAsync(`/vehicles/${def.model}.glb`).then((gltf) => gltf.scene);
        vehicleSources.set(def.model, source);
    }
    const model = (await source).clone(true);
    if (build !== pickupBuild) return;
    model.rotation.y = def.rotationY ?? 0;
    model.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    if (size.y > 1e-4) model.scale.setScalar(def.height / size.y);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const centre = box.getCenter(new THREE.Vector3());
    model.position.set(-centre.x, -box.min.y, -centre.z);
    const holder = new THREE.Group();
    holder.add(model);
    holder.position.set(marker.x, marker.y, marker.z);
    holder.rotation.y = (marker.turns ?? 0) * Math.PI / 2;
    holder.traverse((object) => { object.userData.shared = true; object.userData.select = { list: 'markers', index }; });
    world.add(holder);
}

// ---------------------------------------------------------------- roads

const loader = createGLTFLoader();
const roadSources = new Map();
let roadBuild = 0;
/**
 * The road tiles the Roads tool lays: the package's (level/LevelGeometry.ts ROAD_KIT, /roads/<name>.glb), or a game's
 * own city kit (its server's /city-kit.json: the bike's game/city.json, models under its models folder, /models/...).
 */
let roadKit = { ...ROAD_KIT, modelSize: ROAD_KIT.tile };
let roadUrl = (name) => `/roads/${name}.glb`;
/** A new prop's scale (the city kit's: its models at road-tile scale). */
let propScale = 1;

function roadModel(name) {
    let source = roadSources.get(name);
    if (!source) {
        source = loader.loadAsync(roadUrl(name)).then((gltf) => gltf.scene);
        roadSources.set(name, source);
    }
    return source;
}

// ---------------------------------------------------------------- props (the level's `props`: buildings and things, level/PropFit.ts)

const propSources = new Map();
/** A model under the game's models folder (the shared server serves it at /models/). */
function propModel(path) {
    let source = propSources.get(path);
    if (!source) {
        source = loader.loadAsync(`/models/${path.split('/').map(encodeURIComponent).join('/')}`).then((gltf) => gltf.scene);
        propSources.set(path, source);
    }
    return source;
}

/** A prop as the game places it, and (selected, or always faint) its collider. A missing model: a red box. */
async function showProp(prop, index) {
    const build = pickupBuild;
    const select = { list: 'props', index };
    let view;
    try {
        view = placeProp(await propModel(prop.model), prop);
    } catch {
        if (build !== pickupBuild) return;
        world.add(boxMesh([prop.x - 1, prop.y ?? 0, prop.z - 1], [prop.x + 1, (prop.y ?? 0) + 2, prop.z + 1], '#ff4b4b', select, 0.6));
        return;
    }
    if (build !== pickupBuild) return;
    view.traverse((object) => { object.userData.shared = true; object.userData.select = select; });
    world.add(view);
    const solid = propCollider(view, prop);
    if (solid) {
        const outline = new THREE.Box3Helper(solid, prop.collider ? '#ff9b3d' : '#ffd24b');
        outline.userData.propCollider = index;
        outline.visible = selection?.list === 'props' && selection.index === index;
        overlay.add(outline);
    }
    if (selection?.list === 'props' && selection.index === index) showSelection();
}

/** A new prop: picked from the game's models, where the view's looking. */
function addProp(path) {
    const at = viewPoint();
    edit(() => (level.props ??= []).push({ model: path, x: at.x, z: at.z, ...(propScale !== 1 ? { scale: propScale } : {}) }));
    select({ list: 'props', index: level.props.length - 1 });
}

async function refreshModels() {
    try { setModelCatalog(await api('/api/models')); } catch { setModelCatalog([]); }
}

function pickProp() {
    openModelPicker({ title: 'Add a building or thing', confirmLabel: 'Add', onPick: addProp });
}

function importProp() {
    openLibraryPicker({ onImported: async (path) => { await refreshModels(); addProp(path); } });
}

async function buildRoads() {
    const build = ++roadBuild;
    clear(roadsGroup);
    const roads = level.roads;
    if (!roads) return;
    const kit = { ...roadKit, tile: roads.tile };
    const scale = roads.tile / roadKit.modelSize;
    for (const road of solveRoads(roads, kit)) {
        const model = (await roadModel(road.model)).clone(true);
        if (build !== roadBuild) return;
        model.traverse((child) => { child.userData.shared = true; });
        model.position.set(road.x, roadKit.elevation, road.z);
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
    const roads = level.roads ?? (level.roads = { tile: roadKit.tile, cells: [] });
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
    if (selection.list === 'course') return level.course ?? null;
    if (selection.list === 'coursePoints') return level.course?.path[selection.index] ?? null;
    if (selection.list === 'railPoints') return level.rails?.[selection.index]?.points[selection.point] ?? null;
    return level[selection.list]?.[selection.index] ?? null;
}

/** Where the gizmo sits for the selected thing (its x, y, z keys). */
function anchorOf(item, list) {
    if (list === 'rails') { const [first] = item.points; return [first.x, first.y, first.z]; }
    if (list === 'blocks' || list === 'stairs') return [item.x, item.base ?? 0, item.z];
    if (list === 'props') return [item.x, item.y ?? 0, item.z];
    if (list === 'ladders' || list === 'pools') return [item.x, 0, item.z];
    if (list === 'ramps' || list === 'loops' || list === 'bumps' || list === 'traps' || list === 'boosts') return [item.x, item.base ?? 0, item.z];
    if (list === 'grass' || list === 'terrains') return [item.x, 0, item.z];
    return [item.x, item.y ?? 0, item.z];
}

function select(next) {
    selection = next && (next.list === 'track' || next.list === 'trackStart' || (next.list === 'course' && level.course)
        || (next.list === 'coursePoints' && level.course?.path[next.index])
        || (next.list === 'railPoints' ? level.rails?.[next.index]?.points[next.point] !== undefined : level[next.list]?.[next.index] !== undefined)) ? next : null;
    showSelection();
    renderInspector();
    renderPieceList();
    saveMeta();
}

function showSelection() {
    clear(selectionGroup);
    gizmo.detach();
    for (const child of overlay.children) if (child.userData.propCollider !== undefined) child.visible = selection?.list === 'props' && selection.index === child.userData.propCollider;
    const item = selected();
    if (!item) return;
    // (The whole course: no one spot to move; its handles move its points.)
    if (selection.list === 'course') return;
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
        if (object.isMesh && tag && tag.list === selection.list && tag.index === selection.index && tag.point === selection.point) highlight.expandByObject(object);
    });
    if (!highlight.isEmpty()) selectionGroup.add(new THREE.Box3Helper(highlight.expandByScalar(0.05), SELECT_COLOR));
}
const selectionGroup = new THREE.Group();
scene.add(selectionGroup);

const snap = (value) => Math.round(value / SNAP) * SNAP;

/** The gizmo let go: the selected thing moves there. */
function moveSelected() {
    const item = selected();
    if (!item || selection.list === 'track' || selection.list === 'course') return;
    const [x, y, z] = [snap(proxy.position.x), snap(proxy.position.y), snap(proxy.position.z)];
    // (A whole rail: all its points along with its first.)
    if (selection.list === 'rails') {
        const [first] = item.points;
        const [dx, dy, dz] = [x - first.x, Math.max(y, 0) - first.y, z - first.z];
        edit(() => item.points.forEach((point) => { point.x += dx; point.y += dy; point.z += dz; }));
        return;
    }
    edit(() => {
        item.x = x;
        item.z = z;
        if (selection.list === 'props') { if (y > 0) item.y = y; else delete item.y; }
        else if (['blocks', 'stairs', 'ramps', 'loops', 'bumps', 'boosts'].includes(selection.list) || (selection.list === 'traps' && item.kind === 'trampoline')) { if (y > 0) item.base = y; else delete item.base; }
        else if (!['ladders', 'pools', 'traps', 'boosts', 'grass', 'terrains'].includes(selection.list)) item.y = y;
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
    trap: ({ x, z }) => ['traps', { kind: document.getElementById('trapKind').value, x, z }],
    pool: ({ x, z }) => ['pools', { x, z, w: 6, d: 4, kind: document.getElementById('poolKind').value }],
    ramp: ({ x, z }) => ['ramps', { x, z, w: RAMP_DEFAULTS.w, length: RAMP_DEFAULTS.length, height: RAMP_DEFAULTS.height, turns: 0 }],
    bump: ({ x, z }) => ['bumps', { x, z, w: BUMP_DEFAULTS.w, length: BUMP_DEFAULTS.length, height: BUMP_DEFAULTS.height, turns: 0 }],
    loop: ({ x, z }) => ['loops', { x, z, radius: LOOP_DEFAULTS.radius, w: LOOP_DEFAULTS.w, shift: LOOP_DEFAULTS.shift, turns: 0 }],
    grass: ({ x, z }) => ['grass', { x, z, w: 8, d: 6 }],
    rail: ({ x, z }) => ['rails', { points: [{ x: x - 6, y: 1, z }, { x, y: 1, z }, { x: x + 6, y: 1, z }] }],
    terrain: ({ x, z }) => ['terrains', { x, z, w: 40, d: 40, height: TERRAIN_DEFAULTS.height, seed: Math.floor(Math.random() * 1000) }],
    boost: ({ x, z }) => ['boosts', { x, z, w: BOOST_DEFAULTS.w, length: BOOST_DEFAULTS.length, turns: 0, speed: BOOST_DEFAULTS.speed }],
    mover: ({ x, z }) => ['movers', { x, y: 0.5, z, w: 2.4, h: 0.4, d: 2.4, color: '#61b9cf', swingX: 2, speedX: 0.6, liftY: 0, speedY: 0.4 }],
    marker: ({ x, z }) => {
        const kind = document.getElementById('markerKind').value;
        return ['markers', kind === 'pickup' ? { kind, model: 'coin', x, y: 0, z } : { kind, x, y: 0, z }];
    },
};

function add(kind) {
    if (kind === 'building') { pickProp(); return; }
    if (kind === 'library') { importProp(); return; }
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
    edit(() => (level[list] ??= []).push(item));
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
    if (list === 'coursePoints' && level.course.path.length <= 2) { toast('A course needs at least 2 points', 'error'); return; }
    if (list === 'railPoints' && level.rails[index].points.length <= 2) { toast('A rail needs at least 2 points', 'error'); return; }
    edit(() => {
        if (list === 'track') level.track.pieces.splice(index, 1);
        else if (list === 'course') delete level.course;
        else if (list === 'coursePoints') level.course.path.splice(index, 1);
        else if (list === 'railPoints') level.rails[index].points.splice(selection.point, 1);
        else level[list].splice(index, 1);
    });
    select(null);
}

/** A new point on the course at `at` (in the path's order): halfway between its neighbours, or on past the top. */
function insertCoursePoint(at) {
    const path = level.course.path;
    const [a, b] = at >= path.length ? [path[path.length - 2], path[path.length - 1]] : [path[at - 1] ?? path[0], path[at]];
    const point = at >= path.length ? { x: snap(2 * b.x - a.x), y: snap(2 * b.y - a.y), z: snap(2 * b.z - a.z) }
        : { x: snap((a.x + b.x) / 2), y: snap((a.y + b.y) / 2), z: snap((a.z + b.z) / 2) };
    edit(() => path.splice(Math.max(1, at), 0, point));
    select({ list: 'coursePoints', index: Math.max(1, Math.min(at, path.length - 1)) });
}

/** A new point on rail `index` at `at` (in its order): halfway between its neighbours, or on past its end. */
function insertRailPoint(index, at) {
    const points = level.rails[index].points;
    const [a, b] = at >= points.length ? [points[points.length - 2], points[points.length - 1]] : [points[at - 1] ?? points[0], points[at]];
    const point = at >= points.length ? { x: snap(2 * b.x - a.x), y: snap(2 * b.y - a.y), z: snap(2 * b.z - a.z) }
        : { x: snap((a.x + b.x) / 2), y: snap((a.y + b.y) / 2), z: snap((a.z + b.z) / 2) };
    edit(() => points.splice(Math.max(1, at), 0, point));
    select({ list: 'railPoints', index, point: Math.max(1, Math.min(at, points.length - 1)) });
}

function duplicateSelected() {
    const item = selected();
    if (!item || selection.list === 'trackStart' || selection.list === 'course') return;
    if (selection.list === 'coursePoints') { insertCoursePoint(selection.index + 1); return; }
    if (selection.list === 'railPoints') { insertRailPoint(selection.index, selection.point + 1); return; }
    if (selection.list === 'rails') {
        // (A copy beside it: 2 m to its right as it starts, for a pair to jump between.)
        const [a, b] = item.points;
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const [sx, sz] = [snap(((b.z - a.z) / length) * 2), snap((-(b.x - a.x) / length) * 2)];
        edit(() => level.rails.push({ ...structuredClone(item), points: item.points.map((p) => ({ x: p.x + sx, y: p.y, z: p.z + sz })) }));
        select({ list: 'rails', index: level.rails.length - 1 });
        return;
    }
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
/** A block's warning stripe: none, or the edge of its top it runs across (level/WarningStripe.ts). */
function warningField(block) {
    const input = el('select', {}, [['', 'None'], ['s', '+Z edge'], ['e', '+X edge'], ['n', '-Z edge'], ['w', '-X edge']].map(([value, text]) => new Option(text, value)));
    input.value = block.warning ?? '';
    input.addEventListener('change', () => edit(() => {
        if (input.value) block.warning = input.value;
        else { delete block.warning; delete block.warningDepth; }
    }));
    return el('label', { class: 'field' }, el('span', {}, 'Warning stripe (a jump edge)'), input);
}
const buttons = (...list) => el('div', { class: 'row-buttons' }, list.map(([text, action, title]) => el('button', { onclick: action, title }, text)));
const heading = (text) => el('div', { class: 'section-title' }, text);

/** The level's boulder course on or off: on, a simple straight slope where the view's looking. */
function courseToggle() {
    const input = el('input', { type: 'checkbox' });
    input.checked = !!level.course;
    input.addEventListener('change', () => {
        if (input.checked) { const at = viewPoint(); edit(() => { level.course = simpleSlope(at.x, at.z); }); select({ list: 'course', index: 0 }); }
        else edit(() => { delete level.course; });
    });
    return el('label', { class: 'field' }, el('span', {}, 'Boulder course'), input);
}

function renderInspector() {
    const item = selected();
    const title = document.getElementById('inspectorTitle');
    fields.replaceChildren();
    if (!item) {
        title.textContent = `Level: ${level.name}`;
        fields.append(textField(level, 'name', 'Name'), heading('Ground'),
            numberField(level.ground, 'size', 'Size (m)', 1, { min: 4 }), colorField(level.ground, 'color', 'Colour'),
            numberField(level.ground, 'x', 'Middle x', 1, { optional: true, empty: 0 }), numberField(level.ground, 'z', 'Middle z', 1, { optional: true, empty: 0 }),
            checkField(level.ground, 'grid', 'Grid'), heading('Game features'),
            courseToggle(),
            heading('Roads'),
            numberField(level.roads ?? (level.roads = { tile: roadKit.tile, cells: [] }), 'tile', 'Road tile (m)', 0.5, { min: 2 }),
            buttons(['Clear roads', () => edit(() => { level.roads.cells = []; })]),
            el('p', { class: 'muted small' }, 'Click a thing to select it. Del deletes, Ctrl+D copies.'));
        return;
    }
    const list = selection.list;
    if (list === 'props') {
        title.textContent = 'Building / prop';
        const degrees = el('input', { type: 'number', step: 15, value: Math.round(((item.rotationY ?? 0) * 180 / Math.PI) * 100) / 100 });
        degrees.addEventListener('change', () => {
            if (!Number.isFinite(degrees.valueAsNumber)) return;
            edit(() => { const r = degrees.valueAsNumber * Math.PI / 180; if (r) item.rotationY = r; else delete item.rotationY; });
        });
        const turn = (by) => edit(() => { const r = ((item.rotationY ?? 0) + by) % (Math.PI * 2); if (Math.abs(r) > 1e-6) item.rotationY = r; else delete item.rotationY; });
        const sized = item.height ? 'height' : 'scale';
        const size = el('select', {}, [['scale', 'By scale'], ['height', 'To a height (m)']].map(([value, text]) => new Option(text, value)));
        size.value = sized;
        size.addEventListener('change', () => edit(() => {
            if (size.value === 'height') { item.height = 10; delete item.scale; } else { delete item.height; if (propScale !== 1) item.scale = propScale; }
        }));
        const collider = el('select', {}, [['bounds', 'Its bounds (solid)'], ['box', 'A box I size'], ['none', 'None (ride through)']].map(([value, text]) => new Option(text, value)));
        collider.value = item.collider === null ? 'none' : item.collider ? 'box' : 'bounds';
        collider.addEventListener('change', () => edit(() => {
            if (collider.value === 'none') item.collider = null;
            else if (collider.value === 'bounds') delete item.collider;
            else item.collider = { halfX: 4, halfZ: 4 };
        }));
        fields.append(
            el('label', { class: 'field' }, el('span', {}, 'Model'), el('code', { class: 'small' }, item.model)),
            buttons(['Change model…', () => openModelPicker({ current: item.model, title: 'Change the model', onPick: (path) => edit(() => { item.model = path; }) })],
                ['From the library…', () => openLibraryPicker({ onImported: async (path) => { await refreshModels(); edit(() => { item.model = path; }); } })]),
            numberField(item, 'x', 'x'), numberField(item, 'z', 'z'), numberField(item, 'y', 'Bottom (up)', 0.25, { optional: true, empty: 0 }),
            el('label', { class: 'field' }, el('span', {}, 'Turn (°)'), degrees),
            buttons(['⟲ 90°', () => turn(Math.PI / 2)], ['⟳ 90°', () => turn(-Math.PI / 2)]),
            el('label', { class: 'field' }, el('span', {}, 'Size'), size),
            sized === 'height' ? numberField(item, 'height', 'Height (m)', 0.5, { min: 0.1 }) : numberField(item, 'scale', 'Scale (× as modelled)', 0.1, { optional: true, empty: 1, min: 0.01 }),
            el('label', { class: 'field' }, el('span', {}, 'Collider'), collider),
            ...(item.collider ? [numberField(item.collider, 'halfX', 'Collider half width (x)', 0.25, { min: 0.1 }), numberField(item.collider, 'halfZ', 'Collider half depth (z)', 0.25, { min: 0.1 })] : []),
            el('p', { class: 'muted small' }, 'Move it with the gizmo; Ctrl+D copies it. Its collider shows as the outline (yellow: its bounds; orange: a box).'));
    } else if (list === 'blocks') {
        title.textContent = 'Block';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'), numberField(item, 'base', 'Base (up)', 0.25, { optional: true, empty: 0, min: 0 }),
            numberField(item, 'w', 'Width (x)', 0.1, { min: 0.1 }), numberField(item, 'd', 'Depth (z)', 0.1, { min: 0.1 }),
            numberField(item, 'h', 'Height', 0.1, { min: 0.05 }), colorField(item, 'color', 'Colour'), numberField(item, 'round', 'Rounded edges (a toy block)', 0.05, { optional: true, empty: 0, min: 0 }),
            checkField(item, 'ledge', 'No grabbing its edges', true), warningField(item),
            ...(item.warning ? [numberField(item, 'warningDepth', 'Warning depth (m)', 0.1, { optional: true, empty: WARNING_DEPTH, min: 0.2 })] : []));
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
    } else if (list === 'ramps') {
        title.textContent = 'Ramp';
        item.turns ??= 0;
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width', 0.25, { min: 0.5 }), numberField(item, 'length', 'Slope length', 0.25, { min: 0.5 }),
            numberField(item, 'height', 'Height', 0.1, { min: 0.1 }), numberField(item, 'top', 'Flat top (0: a kicker)', 0.25, { min: 0, optional: true, empty: 0 }),
            selectField(item, 'turns', 'Rises toward', TURNS), colorField(item, 'color', 'Colour', RAMP_DEFAULTS.color),
            el('p', { class: 'muted small' }, 'Walked and driven on. Off a kicker\'s lip a vehicle flies on up at the rate it was climbing: a jump. Two facing each other (a gap between) make a jump and a landing.'));
    } else if (list === 'bumps') {
        title.textContent = 'Speed bump';
        item.turns ??= 0;
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'base', 'Floor (m up)', 0.25, { min: 0, optional: true, empty: 0 }),
            numberField(item, 'w', 'Width', 0.25, { min: 0.5 }), numberField(item, 'length', 'Length (along the way over)', 0.1, { min: 0.3 }),
            numberField(item, 'height', 'Height', 0.05, { min: 0.05 }),
            selectField(item, 'turns', 'Crossed toward', TURNS), colorField(item, 'color', 'Colour', BUMP_DEFAULTS.color),
            el('p', { class: 'muted small' }, 'A rounded hump, walked and driven on: a bike pops over it, and at speed off it.'));
    } else if (list === 'loops') {
        title.textContent = 'Loop';
        item.turns ??= 0;
        fields.append(numberField(item, 'x', 'x (the way in)'), numberField(item, 'z', 'z (the way in)'),
            numberField(item, 'radius', 'Radius (its middle this high)', 0.25, { min: 2 }), numberField(item, 'w', 'Track width', 0.25, { min: 1 }),
            numberField(item, 'shift', 'Way out beside the way in (+ right)', 0.25, { optional: true, empty: LOOP_DEFAULTS.shift }),
            numberField(item, 'boost', 'Entrance boost pad speed (0: none; empty: enough)', 1, { min: 0, optional: true, empty: loopPad({ ...item, boost: undefined })?.speed ?? 0 }),
            selectField(item, 'turns', 'Goes in toward', TURNS), colorField(item, 'color', 'Colour', LOOP_DEFAULTS.color),
            el('p', { class: 'muted small' }, `Vehicles ride it all the way round when fast enough: about ${Math.ceil(loopEntrySpeed(item.radius))} m/s in for this radius. Its own boost pad at the way in gives that; more pads before it are extra. Keep the way out (shift) wider than the track.`));
    } else if (list === 'grass') {
        title.textContent = 'Grass patch';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width (x)', 0.5, { min: 0.5 }), numberField(item, 'd', 'Depth (z)', 0.5, { min: 0.5 }),
            numberField(item, 'cell', 'Cell (m; a clump each)', 0.05, { min: 0.25, optional: true, empty: 0.5 }),
            numberField(item, 'height', 'Grass height (m)', 0.05, { min: 0.1, optional: true, empty: 0.5 }),
            colorField(item, 'color', 'Grass colour', '#4f9e3a'), colorField(item, 'cutColor', 'Mowed colour', '#9fd07a'),
            el('p', { class: 'muted small' }, 'Mow\'s grass: a vehicle with a blade (the mower: Tool Studio, Vehicles, "Cuts grass") cuts it as it drives over, leaving stripes by the way it went. All cut, it grows back a few seconds later.'));
    } else if (list === 'terrains') {
        title.textContent = 'Terrain';
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width (x)', 1, { min: 4 }), numberField(item, 'd', 'Depth (z)', 1, { min: 4 }),
            numberField(item, 'height', 'Mountain height (m)', 0.5, { min: 0, optional: true, empty: TERRAIN_DEFAULTS.height }),
            numberField(item, 'seed', 'Seed (which hills)', 1, { optional: true, empty: TERRAIN_DEFAULTS.seed }),
            numberField(item, 'scale', 'Hill size (m across)', 1, { min: 2, optional: true, empty: TERRAIN_DEFAULTS.scale }),
            numberField(item, 'detail', 'Roughness', 0.05, { min: 0, optional: true, empty: TERRAIN_DEFAULTS.detail }),
            numberField(item, 'maxSlope', 'Steepest slope (deg)', 1, { min: 5, max: 45, optional: true, empty: TERRAIN_DEFAULTS.maxSlope }),
            numberField(item, 'edge', 'Flattens over its edge (m)', 0.5, { min: 0, optional: true, empty: TERRAIN_DEFAULTS.edge }),
            numberField(item, 'cell', 'Point spacing (m)', 0.25, { min: 0.5, optional: true, empty: TERRAIN_DEFAULTS.cell }),
            colorField(item, 'color', 'Grass', TERRAIN_DEFAULTS.color), colorField(item, 'rock', 'Rock (steep)', TERRAIN_DEFAULTS.rock),
            colorField(item, 'peak', 'Peaks', TERRAIN_DEFAULTS.peak),
            el('p', { class: 'muted small' }, 'Walked and driven on. Low ground stays flat, higher ground rises into mountains; it meets the flat level at its edges. Never steeper than its steepest slope, so bikes can always climb it. A new seed: new hills.'));
    } else if (list === 'rails') {
        title.textContent = 'Rail';
        fields.append(numberField(item, 'radius', 'Pipe radius (m)', 0.01, { min: 0.02, optional: true, empty: RAIL_DEFAULTS.radius }),
            colorField(item, 'color', 'Colour', RAIL_DEFAULTS.color), checkField(item, 'posts', 'No posts', true),
            numberField(item, 'postSpacing', 'Post every (m)', 0.5, { min: 1, optional: true, empty: RAIL_DEFAULTS.postSpacing }),
            heading(`Path: ${item.points.length} points`),
            el('p', { class: 'muted small' }, 'Jump onto it (on foot, or on a bike that grinds) and you slide it to its end, the way you were going. Jump off any time; steer and jump toward another rail nearby to hop across. Drag the handles to shape it (green: its start); select one to add a point after it (Ctrl+D) or delete it. Ctrl+D on the rail: a copy beside it.'),
            buttons(['＋ Point past the end', () => insertRailPoint(selection.index, item.points.length)], ['Remove the rail', removeSelected]));
        return;
    } else if (list === 'railPoints') {
        const count = level.rails[selection.index].points.length;
        title.textContent = selection.point === 0 ? 'Rail: its start' : selection.point === count - 1 ? 'Rail: its end' : `Rail point ${selection.point + 1}`;
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'y', 'y (up)', 0.25, { min: 0 }), numberField(item, 'z', 'z'),
            buttons(['＋ Point after', () => insertRailPoint(selection.index, selection.point + 1), 'Ctrl+D'], ['Delete', removeSelected, 'Del'],
                ['Rail settings', () => select({ list: 'rails', index: selection.index })]));
        return;
    } else if (list === 'boosts') {
        title.textContent = 'Boost pad';
        item.turns ??= 0;
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width', 0.25, { min: 0.5 }), numberField(item, 'length', 'Length', 0.25, { min: 0.5 }),
            selectField(item, 'turns', 'Pushes toward', TURNS),
            numberField(item, 'base', 'Height (a deck top)', 0.05, { optional: true, empty: 0 }), numberField(item, 'speed', 'Speed (m/s)', 1, { min: 1, optional: true, empty: BOOST_DEFAULTS.speed }),
            el('p', { class: 'muted small' }, 'A vehicle driven over it its way is pushed up to this speed, past its own top speed, fading back after. A bike tops out at 13 m/s.'));
    } else if (list === 'pools') {
        title.textContent = 'Pool';
        fields.append(selectField(item, 'kind', 'Kind', POOL_KINDS.map((kind) => [kind, kind])), numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            numberField(item, 'w', 'Width (x)', 0.25, { min: 0.5 }), numberField(item, 'd', 'Depth (z)', 0.25, { min: 0.5 }),
            el('p', { class: 'muted small' }, 'Water slows whoever wades in it; lava, poison and shark water (sharks swim round in it) kill, then put them back where they last stood safely. Blocks standing in them are stepping stones (sharks steer round them).'));
    } else if (list === 'course') {
        title.textContent = 'Boulder course';
        item.summit ??= { w: 12, d: 9 };
        item.boulders ??= { interval: 2.4, max: 9 };
        fields.append(numberField(item, 'width', 'Ramp width', 0.5, { min: 2 }),
            heading('Summit (past the top)'), numberField(item.summit, 'w', 'Across', 0.5, { min: 4 }), numberField(item.summit, 'd', 'Along', 0.5, { min: 4 }),
            heading('Boulders'), numberField(item.boulders, 'interval', 'One every (s)', 0.1, { min: 0.5 }), numberField(item.boulders, 'max', 'At most rolling', 1, { min: 1 }),
            heading(`Path: ${item.path.length} points`),
            el('p', { class: 'muted small' }, 'Drag the handles (green: the foot, where boulders end and you start; gold: the top, where they come from). Select one to add a point after it (Ctrl+D) or delete it.'),
            buttons(['＋ Point past the top', () => insertCoursePoint(item.path.length)], ['Remove the course', removeSelected]));
        return;
    } else if (list === 'coursePoints') {
        const count = level.course.path.length;
        title.textContent = selection.index === 0 ? 'Course: the foot' : selection.index === count - 1 ? 'Course: the top' : `Course point ${selection.index + 1}`;
        fields.append(numberField(item, 'x', 'x'), numberField(item, 'y', 'y (up)', 0.25, { min: 0 }), numberField(item, 'z', 'z'),
            buttons(['＋ Point after', () => insertCoursePoint(selection.index + 1), 'Ctrl+D'], ['Delete', removeSelected, 'Del'],
                ['Course settings', () => select({ list: 'course', index: 0 })]));
        return;
    } else if (list === 'traps') {
        title.textContent = 'Trap';
        item.turns ??= 0;
        fields.append(selectField(item, 'kind', 'Kind', TRAP_KINDS.map((kind) => [kind, kind])), numberField(item, 'x', 'x'), numberField(item, 'z', 'z'),
            selectField(item, 'turns', 'Run past it toward', TURNS),
            el('p', { class: 'muted small' }, 'The axe swings and the arrows fly across the way you run past. A hit ragdolls you, then puts you back a few steps before it (needs the boulder course on).'));
        if (item.kind === 'trampoline') {
            fields.append(numberField(item, 'base', 'Stands on (m up)', 0.05, { min: 0, optional: true, empty: 0 }),
                numberField(item, 'bounce', 'Launch (m/s up)', 0.5, { min: 2, optional: true, empty: 10 }),
                el('p', { class: 'muted small' }, 'Its top is 0.55 over what it stands on: a bike steps up 0.36 at most, so sink it into a platform (stands on: the platform\'s top - 0.25) to ride onto it.'));
        }
    } else if (list === 'markers') {
        title.textContent = 'Marker';
        fields.append(selectField(item, 'kind', 'Kind', MARKER_KINDS.map((kind) => [kind, kind])),
            numberField(item, 'x', 'x'), numberField(item, 'y', 'y'), numberField(item, 'z', 'z'));
        if (item.kind === 'pickup') {
            item.model ??= 'coin';
            fields.append(selectField(item, 'model', 'Model', Object.entries(ECONOMY_MODELS).map(([name, { label }]) => [name, label])),
                numberField(item, 'size', 'Size (m)', 0.05, { min: 0.05, optional: true, empty: ECONOMY_MODELS[item.model]?.size }));
        } else if (item.kind === 'spawn' || item.kind === 'checkpoint' || item.kind === 'finish') {
            item.turns ??= 0;
            fields.append(selectField(item, 'turns', 'Facing', TURNS));
            if (item.kind !== 'spawn') fields.append(el('p', { class: 'muted small' }, item.kind === 'checkpoint'
                ? 'A gate across the way (y: the ground it stands on). Ridden through: where you\'re put back after a fall.'
                : 'The top: ridden through, the climb is done.'));
        } else if (item.kind === 'vehicle') {
            item.model ??= vehicleCatalog[0]?.id;
            item.turns ??= 0;
            fields.append(selectField(item, 'model', 'Vehicle', vehicleCatalog.map((vehicle) => [vehicle.id, vehicle.label])),
                selectField(item, 'turns', 'Facing', TURNS),
                el('p', { class: 'muted small' }, 'F gets in and drives it. How the rider sits, the camera and the driving: the Tools tab (Vehicles).'));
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
    if (level.traps?.length && !level.course) problems.push('Traps need the boulder course on (its knockout): they are not built');
    if (level.course?.path.some((point, i, path) => i && Math.hypot(point.x - path[i - 1].x, point.z - path[i - 1].z) < 0.5)) problems.push('Two course points are on top of each other');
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
    const tile = (level.roads ?? { tile: roadKit.tile }).tile;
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
document.getElementById('poolKind').append(...POOL_KINDS.map((kind) => new Option(kind, kind)));
document.getElementById('trapKind').append(...TRAP_KINDS.map((kind) => new Option(kind, kind)));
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
    level.roads ??= { tile: roadKit.tile, cells: [] };
    level.props ??= [];
    level.pools ??= [];
    level.ramps ??= [];
    level.bumps ??= [];
    level.loops ??= [];
    level.boosts ??= [];
    level.grass ??= [];
    level.terrains ??= [];
    level.rails ??= [];
    level.traps ??= [];
    // (An old level's fixed course: now its own, editable.)
    level.course = courseOf(level);
    if (level.features) delete level.features.boulders;
    levelName = name;
    localStorage.setItem('levelEditor.level', name);
    document.getElementById('levelSelect').value = name;
    undoStack.length = redoStack.length = 0;
    dirty = false;
    document.getElementById('dirty').textContent = '';
    selection = null;
    build();
    renderInspector();
    restoreLevelMeta();
}

// ---------------------------------------------------------------- meta: what the editor remembers (editor-meta.json)

/** The level open, the tab, and per level the selection and the camera. Saved a moment after each change. */
let meta = { levels: {} };
let metaTimer;
function saveMeta() {
    if (!level) return;
    meta.level = levelName;
    meta.tab = document.getElementById('toolsTab').hidden ? 'level' : 'tools';
    meta.levels ??= {};
    meta.levels[levelName] = {
        selection: selection && { list: selection.list, index: selection.index, point: selection.point },
        camera: { position: camera.position.toArray(), target: orbit.target.toArray() },
    };
    clearTimeout(metaTimer);
    metaTimer = setTimeout(() => {
        api('/api/editor-meta?section=level', { method: 'PUT', body: JSON.stringify(meta) }).catch(() => { /* not remembered: no harm */ });
    }, 400);
}
/** The opened level's remembered camera and selection (if its thing is still there). */
function restoreLevelMeta() {
    const saved = meta.levels?.[levelName];
    const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
    if (vector(saved?.camera?.position) && vector(saved?.camera?.target)) {
        camera.position.fromArray(saved.camera.position);
        orbit.target.fromArray(saved.camera.target);
        orbit.update();
    }
    if (saved?.selection?.list) select(saved.selection);
}
orbit.addEventListener('end', saveMeta);

// ---------------------------------------------------------------- start

function frame() {
    orbit.update();
    // (Labels face the camera.)
    for (const group of [world, overlay]) for (const child of group.children) if (child.userData.billboard) child.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
}

try {
    const config = await api('/api/config');
    gameUrl = config.gameUrl ?? gameUrl;
    toolsUrl = config.toolsUrl ?? toolsUrl;
} catch { /* the defaults */ }

// ---------------------------------------------------------------- tabs: the level, the Tool Studio

/** Shows the level (its view, tools, inspector) or the Tool Studio (loaded the first time it's opened). */
function showTab(tools) {
    document.getElementById('editor').hidden = tools;
    document.getElementById('toolsTab').hidden = !tools;
    document.getElementById('tabLevel').classList.toggle('active', !tools);
    document.getElementById('tabTools').classList.toggle('active', tools);
    if (tools && !toolsStarted) loadToolStudio();
    if (!tools) resize();
    saveMeta();
}
let toolsStarted = false;
/** Has the editor's server start the character dev server (if it isn't running), then shows the studio. */
async function loadToolStudio() {
    toolsStarted = true;
    const status = document.getElementById('toolsStatus');
    status.textContent = 'Starting the character dev server…';
    try {
        toolsUrl = (await api('/api/tool-studio', { method: 'POST' })).url ?? toolsUrl;
        document.getElementById('toolsFrame').src = toolsUrl;
        document.getElementById('toolsOpen').href = toolsUrl;
        status.textContent = 'Saves go to weapons/items.json.';
    } catch (error) {
        toolsStarted = false;
        status.textContent = `Couldn't start it (${error.message ?? error}): run npm --prefix games/character run dev, then Reload.`;
    }
}
document.getElementById('tabLevel').addEventListener('click', () => showTab(false));
document.getElementById('tabTools').addEventListener('click', () => showTab(true));
document.getElementById('toolsReload').addEventListener('click', () => { toolsStarted = false; loadToolStudio(); });
document.getElementById('toolsOpen').href = toolsUrl;
try {
    meta = { levels: {}, ...await api('/api/editor-meta?section=level') };
    if (typeof meta.level === 'string') levelName = meta.level;
} catch { /* nothing remembered */ }
try {
    vehicleCatalog = (await api('/vehicles/vehicles.json')).vehicles ?? [];
} catch { /* no vehicles */ }
try {
    // (A game's own city kit: its road tiles and a new prop's scale.)
    const city = await api('/city-kit.json');
    if (city?.roads?.pieces) {
        roadKit = { modelSize: city.roads.tile, elevation: 0, ...city.roads };
        roadUrl = (path) => `/models/${path.split('/').map(encodeURIComponent).join('/')}`;
    }
    if (city?.propScale > 0) propScale = city.propScale;
} catch { /* the package's roads */ }
await refreshModels();
await refreshLevels();
await open(levelName);
if (meta.tab === 'tools') showTab(true);
resize();
setTool('select');
frame();
