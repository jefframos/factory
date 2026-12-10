import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshCollision, closestSegments } from '../game/MeshCollision';
import { pathSurface } from '../game/PathSurface';
import { FreeController } from '../game/FreeController';
import { BoulderSpawner, segmentDistanceSquared } from '../game/BoulderSpawner';
import { Ragdoll } from '../game/Ragdoll';
import { BoulderCourse } from '../game/BoulderCourse';
import { GYM_COURSE, courseLayout, simpleSlope } from '../level/CourseShape';
import { PhysicsWorld } from '../game/Physics';
import type { CharacterInstance } from '../packs/types';
import { rampTriangles } from '../level/RampShape';
import { GymGrass } from '../game/GymGrass';
import { loopEntrySpeed, loopPad, loopPath, loopTriangles, onBoost, rideLoop } from '../level/LoopShape';

const dt = 1 / 120;
const idle = new THREE.Vector2();
function ramp(rise = 5, run = 15) {
    const path = new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, rise, run));
    const mesh = new THREE.Mesh(pathSurface(path, { width: 8, segments: 30 }), new THREE.MeshBasicMaterial());
    const surfaces = new MeshCollision();
    surfaces.add(mesh);
    return { mesh, surfaces, path };
}
function dispose(mesh: THREE.Mesh): void {
    mesh.geometry.dispose();
    for (const material of [mesh.material].flat()) material.dispose();
}
function humanoidRig(): THREE.Group {
    const root = new THREE.Group();
    const hips = new THREE.Bone(); hips.name = 'Hips'; hips.position.y = 1; root.add(hips);
    const spine = new THREE.Bone(); spine.name = 'Spine'; spine.position.y = 0.3; hips.add(spine);
    for (const [name, x, y] of [['Head', 0, 0.5], ['LeftArm', -0.3, 0.1], ['RightArm', 0.3, 0.1]] as const) {
        const bone = new THREE.Bone(); bone.name = name; bone.position.set(x, y, 0); spine.add(bone);
    }
    for (const side of ['Left', 'Right']) {
        const leg = new THREE.Bone(); leg.name = `${side}UpLeg`; leg.position.set(side === 'Left' ? -0.15 : 0.15, -0.1, 0); hips.add(leg);
        const foot = new THREE.Bone(); foot.name = `${side}Foot`; foot.position.y = -0.7; leg.add(foot);
    }
    return root;
}

test('path ribbons face upward and mesh support uses transformed triangles, not bounding box tops', () => {
    const { mesh, surfaces } = ramp();
    assert.ok(Math.abs(surfaces.ground(0, 6, 20) - 2) < 1e-6);
    assert.equal(surfaces.ground(5, 6, 20), -Infinity);
    assert.equal(surfaces.ground(0, 6, 1), -Infinity);
    mesh.position.set(12, 4, -2);
    mesh.rotation.y = Math.PI / 2;
    surfaces.rebuild();
    assert.ok(Math.abs(surfaces.ground(18, -2, 20) - 6) < 1e-5);
    surfaces.remove(mesh);
    assert.equal(surfaces.ground(18, -2, 20), -Infinity);
    dispose(mesh);
    assert.throws(() => pathSurface(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 5, 0)), { width: 3 }), /horizontal tangent/);
    assert.throws(() => pathSurface(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 5)), { width: -1 }), /dimensions/);
});

test('controller walks uphill and downhill smoothly and remains grounded without treating ramp as a box', () => {
    const { mesh, surfaces } = ramp();
    const controller = new FreeController();
    controller.surfaces = surfaces;
    controller.position.z = 1;
    controller.position.y = 1 / 3;
    let previousY = controller.position.y;
    for (let i = 0; i < 240; i++) {
        controller.step(dt, new THREE.Vector2(0, -1), 0);
        assert.ok(controller.grounded);
        assert.ok(controller.position.y >= previousY - 0.0001);
        assert.ok(controller.position.y - previousY < 0.03);
        previousY = controller.position.y;
    }
    assert.ok(controller.position.z > 9.9, `Ramp travel: ${controller.position.toArray()}`);
    assert.ok(Math.abs(controller.position.y - controller.position.z / 3) < 0.06);
    for (let i = 0; i < 180; i++) controller.step(dt, new THREE.Vector2(0, 1), 0);
    assert.ok(controller.grounded);
    assert.ok(Math.abs(controller.position.y - controller.position.z / 3) < 0.01);
    dispose(mesh);
});

test('controller jumps from a mesh, lands back on its slope and falls when leaving its edge', () => {
    const { mesh, surfaces } = ramp();
    const controller = new FreeController();
    controller.surfaces = surfaces;
    controller.position.set(0, 2, 6);
    controller.jump();
    controller.step(dt, idle, 0);
    assert.equal(controller.grounded, false);
    let peak = controller.position.y;
    for (let i = 0; i < 120; i++) {
        controller.step(dt, idle, 0);
        peak = Math.max(peak, controller.position.y);
    }
    assert.ok(peak > 3.2);
    assert.ok(controller.grounded);
    assert.ok(Math.abs(controller.position.y - 2) < 1e-6);
    for (let i = 0; i < 210; i++) controller.step(dt, new THREE.Vector2(-1, 0), 0);
    assert.equal(controller.grounded, false);
    assert.ok(controller.position.y < 0);
    dispose(mesh);
});

test('steep mesh faces and ceilings block the capsule instead of granting walkable support', () => {
    const { mesh, surfaces } = ramp(12, 4);
    assert.equal(surfaces.ground(0, 2, 30), -Infinity);
    const controller = new FreeController({}, { ledges: false });
    controller.surfaces = surfaces;
    controller.position.z = -1;
    const floor = { min: new THREE.Vector3(-10, -1, -10), max: new THREE.Vector3(10, 0, 10), ledge: false };
    for (let i = 0; i < 120; i++) controller.step(dt, new THREE.Vector2(0, -1), 0, [floor]);
    assert.ok(controller.position.z < 0.2, `Steep ramp was climbed: ${controller.position.toArray()}`);
    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 8), new THREE.MeshBasicMaterial());
    ceiling.position.set(0, 2, -3);
    surfaces.add(ceiling);
    controller.teleport(new THREE.Vector3(0, 0, -3));
    controller.step(dt, idle, 0, [floor]);
    controller.jump();
    for (let i = 0; i < 20; i++) controller.step(dt, idle, 0, [floor]);
    assert.ok(controller.position.y + controller.height <= 1.91);
    dispose(mesh); dispose(ceiling);
});

test('mesh support coexists with box platforms and teleport clears interpolation and traversal state', () => {
    const { mesh, surfaces } = ramp();
    const controller = new FreeController();
    controller.surfaces = surfaces;
    const platform = { min: new THREE.Vector3(-3, 3.5, 8), max: new THREE.Vector3(3, 4, 12) };
    controller.teleport(new THREE.Vector3(0, 4.5, 10), 0);
    for (let i = 0; i < 60; i++) controller.step(dt, idle, 0, [platform]);
    assert.equal(controller.position.y, 4);
    assert.equal(controller.supportCollider, platform);
    const destination = new THREE.Vector3(0, 0, 0);
    controller.teleport(destination, 1.5);
    const sampled = new THREE.Vector3();
    assert.equal(controller.sampleRenderPose(0.5, sampled), 1.5);
    assert.deepEqual(sampled, destination);
    assert.equal(controller.supportCollider, undefined);
    assert.equal(controller.verticalVelocity, 0);
    assert.equal(controller.mode, 'air');
    dispose(mesh);
});

test('swept boulder hits cover capsule ends, crossing motion, and degenerate segments', () => {
    const point = new THREE.Vector3();
    assert.equal(segmentDistanceSquared(new THREE.Vector3(-3, 1, 0), new THREE.Vector3(3, 1, 0),
        new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, 1.4, 0)), 0);
    assert.equal(segmentDistanceSquared(point, point, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 2, 0)), 1);
    assert.equal(segmentDistanceSquared(point, point, new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, 2, 0)), 4);
    const [a, b] = closestSegments(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(2, 0, -1), new THREE.Vector3(2, 0, 1));
    assert.equal(a.distanceToSquared(b), 4);
});

test('spawner times waves, alternates lanes, accelerates downhill, bounds active rocks and cleans up', () => {
    const path = new THREE.LineCurve3(new THREE.Vector3(0, 8, 20), new THREE.Vector3(0, 0, 0));
    const spawner = new BoulderSpawner({ path, lanes: [-2, 0, 2], interval: 1, radius: 0.8, initialSpeed: 2, maxSpeed: 8, maxAlive: 3 });
    for (let i = 0; i < 119; i++) spawner.step(dt);
    assert.equal(spawner.boulders.length, 0);
    spawner.step(dt);
    // Floating point accumulation can land a few ulps before the deadline.
    spawner.step(dt);
    assert.equal(spawner.boulders.length, 1);
    assert.ok(spawner.boulders[0].speed > 2);
    assert.ok(Math.abs(Math.abs(spawner.boulders[0].mesh.position.x) - 2) < 1e-8);
    for (let i = 0; i < 250; i++) spawner.step(dt);
    assert.ok(spawner.boulders.length <= 3);
    assert.ok(spawner.boulders.some(boulder => boulder.lane === 0));
    assert.ok(spawner.boulders.every(boulder => boulder.speed <= 8 && boulder.mesh.position.y > 0));
    spawner.clear();
    assert.equal(spawner.boulders.length, 0);
    assert.equal(spawner.view.children.length, 0);
    assert.equal(spawner.nextSpawn, 1);
    assert.throws(() => spawner.step(Infinity), /fixed step/);
    spawner.dispose();
});

test('boulders detect swept player hits and despawn at the end of their path', () => {
    const spawner = new BoulderSpawner({
        path: new THREE.LineCurve3(new THREE.Vector3(0, 0, 10), new THREE.Vector3(0, 0, 0)),
        lanes: [0], interval: 100, radius: 1, initialSpeed: 8, maxSpeed: 8, maxAlive: 1,
    });
    spawner.spawn();
    const player = { position: new THREE.Vector3(0, 0, 8), previous: new THREE.Vector3(0, 0, 8), height: 1.7, radius: 0.3 };
    let hit = false;
    for (let i = 0; i < 180; i++) if (spawner.step(dt, player)) hit = true;
    assert.equal(hit, true);
    assert.equal(spawner.boulders.length, 0);
    spawner.dispose();
});

test('ragdoll articulates a humanoid rig, respects ground and restores all authored transforms', () => {
    const root = humanoidRig();
    const poses: { object: THREE.Object3D; position: THREE.Vector3; rotation: THREE.Quaternion }[] = [];
    root.traverse(object => poses.push({ object, position: object.position.clone(), rotation: object.quaternion.clone() }));
    const ragdoll = new Ragdoll(root, new THREE.Vector3(3, 4, -4), () => 0);
    for (let i = 0; i < 240; i++) ragdoll.step(dt);
    ragdoll.render();
    assert.ok(root.position.distanceTo(new THREE.Vector3()) > 0.3);
    root.traverse(object => {
        if (object instanceof THREE.Bone) assert.ok(object.getWorldPosition(new THREE.Vector3()).y >= 0.119);
    });

    ragdoll.restore();
    for (const pose of poses) {
        assert.ok(pose.object.position.distanceTo(pose.position) < 1e-10);
        assert.ok(pose.object.quaternion.angleTo(pose.rotation) < 1e-7);
    }
});

test('course awards once at the summit, returns through its portal, retries failed saves and cleans up', async () => {
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, value: {
        createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }),
    } });
    const controller = new FreeController(), physics = new PhysicsWorld(), scene = new THREE.Scene();
    let trophies = 0, fail = false, respawns = 0;
    const errors: unknown[] = [];
    let character: CharacterInstance | undefined;
    let course: BoulderCourse | undefined;
    try {
        course = new BoulderCourse({
            scene, physics, controller, character: () => character,
            async trophy() { if (fail) throw new Error('Save failed'); trophies++; },
            trophies: () => trophies, status() {}, report: error => errors.push(error),
            interrupted() {}, respawned() { respawns++; }, course: GYM_COURSE,
        });
        const enter = (position: THREE.Vector3) => {
            controller.teleport(position);
            controller.step(dt, idle, 0, physics.colliders());
            course!.step(dt);
        };
        enter(course!.trophyAt);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(trophies, 1);
        assert.equal(course.won, true);
        for (let i = 0; i < 10; i++) course.step(dt);
        assert.equal(trophies, 1);
        enter(course!.portalAt);
        assert.ok(controller.position.distanceTo(course.start) < 1e-8);
        assert.equal(respawns, 1);
        assert.equal(course.won, false);
        fail = true;
        enter(course!.trophyAt);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(course.won, false);
        assert.equal(trophies, 1);
        assert.equal(errors.length, 1);
        fail = false;
        enter(new THREE.Vector3(0, 13, 69));
        enter(course!.trophyAt);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(trophies, 2);
        assert.equal(course.won, true);
        enter(new THREE.Vector3(20, -9, 50));
        assert.ok(controller.position.distanceTo(course.start) < 1e-8);
        course.spawner.clear();
        for (let i = 0; i < 181; i++) course.step(dt);
        course.spawner.spawn();
        const stone = course.spawner.boulders[0].mesh;
        const rig = humanoidRig();
        rig.position.copy(stone.position).y -= 0.8;
        controller.teleport(rig.position);
        character = {
            root: rig, metrics: { height: 1.7, shoulder: 1.3, shoulderWidth: 0.5, arm: 0.6, hipWidth: 0.3, ankle: 0.1 },
            state: 'idle', busy: false, movementLocked: false, striking: false,
            playAction() {}, playSwing() {}, setSwingStance() {}, cancelAction() {}, setArmed() {}, setSeated() {},
            setHold() {}, holdPoint: () => false, update() {}, dispose() {},
        };
        course.step(dt);
        assert.equal(course.knockedOut, true);
        for (let i = 0; i < 120; i++) course.step(dt);
        assert.equal(course.knockedOut, true);
        for (let i = 0; i < 150; i++) course.step(dt);
        assert.equal(course.knockedOut, false);
        assert.ok(controller.position.distanceTo(course.start) < 1e-8);
        const root = course.view;
        course.dispose();
        course = undefined;
        assert.equal(root.parent, null);
        assert.equal(controller.surfaces, undefined);
        assert.equal(physics.statics.length, 0);
    } finally {
        course?.dispose();
        if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument);
        else Reflect.deleteProperty(globalThis, 'document');
    }
});

test('a course\'s pieces come from its path: start before the foot facing up it, summit past the top', () => {
    const gym = courseLayout(GYM_COURSE);
    // (The gym's original, as it was built before the course was the level's.)
    assert.deepEqual(gym.start, [0, 0.02, 18]);
    assert.deepEqual(gym.trophy, [-3.2, 13, 68]);
    assert.deepEqual(gym.portal, [3.2, 13, 68]);
    assert.deepEqual(gym.summit.center, [0, 12.5, 67.5]);
    assert.equal(gym.heading, 0);
    // (Turned to run along +x: the summit's long side turns with it.)
    const slope = simpleSlope(5, 5);
    const turned = courseLayout({ ...slope, path: slope.path.map(({ x, y, z }) => ({ x: z, y, z: -x })) });
    assert.ok(Math.abs(turned.heading - Math.PI / 2) < 1e-9);
    assert.deepEqual(turned.summit.size, [9, 1, 12]);
    assert.throws(() => courseLayout({ path: [{ x: 0, y: 0, z: 0 }], width: 8 }), /at least 2/);
});

test('ramps: their slope is ground that rises the way they face, their back and sides are walls', () => {
    for (const turns of [0, 1, 2, 3]) {
        const ramp = { x: 2, z: -3, w: 3, length: 4, height: 1.2, top: 2, turns };
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(rampTriangles(ramp), 3));
        const surfaces = new MeshCollision();
        surfaces.add(new THREE.Mesh(geometry));
        const angle = turns * Math.PI / 2;
        const along = (u: number) => [ramp.x + Math.sin(angle) * u, ramp.z + Math.cos(angle) * u] as const;
        // (Its footprint is 6 long: the slope from -3 to 1, the flat top from 1 to 3.)
        const [mx, mz] = along(-1);
        assert.ok(Math.abs(surfaces.ground(mx, mz, 5) - 0.6) < 0.02, `halfway up (turns ${turns}): ${surfaces.ground(mx, mz, 5)}`);
        const [tx, tz] = along(2);
        assert.ok(Math.abs(surfaces.ground(tx, tz, 5) - 1.2) < 0.02, `on the top (turns ${turns})`);
        const [ox, oz] = along(4);
        assert.equal(surfaces.ground(ox, oz, 5), -Infinity, `past its back (turns ${turns})`);
        // (Every face points out of the shape: the walkable ones up.)
        const positions = geometry.getAttribute('position');
        const centre = new THREE.Vector3(...along(0).flatMap((v, i) => (i === 0 ? [v, 0.4] : [v])) as [number, number, number]);
        for (let i = 0; i < positions.count; i += 3) {
            const triangle = new THREE.Triangle(...[0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(positions, i + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]);
            const middle = triangle.getMidpoint(new THREE.Vector3());
            assert.ok(triangle.getNormal(new THREE.Vector3()).dot(middle.sub(centre)) > 0, `face ${i / 3} faces out (turns ${turns})`);
        }
    }
});

test('ramps: a controller runs up a level ramp onto its flat top, and its back is a wall from behind', () => {
    const level = { x: 0, z: 4, w: 3, length: 4, height: 1.2, top: 2, turns: 0 };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(rampTriangles(level), 3));
    const surfaces = new MeshCollision();
    surfaces.add(new THREE.Mesh(geometry));
    const floor = [{ min: new THREE.Vector3(-50, -1, -50), max: new THREE.Vector3(50, 0, 50), ledge: false }];
    const up = new FreeController();
    up.surfaces = surfaces;
    up.teleport(new THREE.Vector3(0, 0, -1), 0);
    for (let i = 0; i < 480 && up.position.z < 5.5; i++) up.step(dt, new THREE.Vector2(0, -1), 0, floor);
    assert.ok(up.position.z > 5 && Math.abs(up.position.y - 1.2) < 0.05, `on top: ${up.position.toArray()}`);
    const behind = new FreeController();
    behind.surfaces = surfaces;
    behind.teleport(new THREE.Vector3(0, 0, 9), Math.PI);
    for (let i = 0; i < 240; i++) behind.step(dt, new THREE.Vector2(0, -1), Math.PI, floor);
    assert.ok(behind.position.z > 7 && behind.position.y < 0.1, `stopped by its back: ${behind.position.toArray()}`);
});

test('ramps: a controller put a little under a slope (a bike parked on one, got back on) climbs out onto it', () => {
    const level = { x: 0, z: 4, w: 3, length: 4, height: 1.6, top: 2, turns: 0 };
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(rampTriangles(level), 3));
    const surfaces = new MeshCollision();
    surfaces.add(new THREE.Mesh(geometry));
    const floor = [{ min: new THREE.Vector3(-50, -1, -50), max: new THREE.Vector3(50, 0, 50), ledge: false }];
    const rider = new FreeController();
    rider.surfaces = surfaces;
    rider.settings.bodyRadius = 0.4;
    // (Half way up the slope, 0.8 m high there: put 0.25 m under it, as a parked bike on it is.)
    rider.teleport(new THREE.Vector3(0, 0.55, 3), 0);
    rider.step(dt, new THREE.Vector2(0, 0), 0, floor);
    assert.equal(rider.mode, 'ground');
    assert.ok(Math.abs(rider.position.y - 0.8) < 0.05, `on the slope: ${rider.position.toArray()}`);
    for (let i = 0; i < 480 && rider.position.z < 6.2; i++) rider.step(dt, new THREE.Vector2(0, -1), 0, floor);
    assert.ok(rider.position.z > 6 && Math.abs(rider.position.y - 1.6) < 0.05, `up onto its top: ${rider.position.toArray()}`);
});

test('loops: the way in and out on the ground, out beside the way in, the track facing its middle', () => {
    for (const turns of [0, 1, 2, 3]) {
        const loop = { x: 3, z: -2, radius: 4, w: 3, shift: 4, turns };
        const path = loopPath(loop);
        const [first, last] = [path[0], path[path.length - 1]];
        const angle = turns * Math.PI / 2;
        const right = [-Math.cos(angle), Math.sin(angle)];
        assert.deepEqual(first.pos.map((v) => +v.toFixed(3)), [3, 0, -2]);
        assert.ok(Math.abs(last.pos[0] - (3 + right[0] * 4)) < 1e-3 && Math.abs(last.pos[2] - (-2 + right[1] * 4)) < 1e-3 && Math.abs(last.pos[1]) < 1e-3,
            `out beside: ${last.pos}`);
        // (Its top: the radius twice up, upside down.)
        const top = path.reduce((a, b) => (b.pos[1] > a.pos[1] ? b : a));
        assert.ok(Math.abs(top.pos[1] - 8) < 0.05 && top.up[1] < -0.99, `top ${top.pos} ${top.up}`);
        // (The first triangle is the track's inside at its way in: facing up.)
        const t = loopTriangles(loop, path);
        const a = new THREE.Vector3(t[0], t[1], t[2]), b = new THREE.Vector3(t[3], t[4], t[5]), c = new THREE.Vector3(t[6], t[7], t[8]);
        assert.ok(new THREE.Triangle(a, b, c).getNormal(new THREE.Vector3()).y > 0.99, 'inside faces its middle');
    }
});

test('loops: fast enough a vehicle goes all the way round; too slow it falls off or rolls back', () => {
    const loop = { x: 0, z: 0, radius: 4, w: 3, shift: 4, turns: 0 };
    const path = loopPath(loop);
    const total = path[path.length - 1].s;
    const ride = (speed: number) => {
        const state = { s: 0.01, speed };
        for (let i = 0; i < 2000; i++) {
            if (rideLoop(state, path, loop.radius, 20, 1 / 120).fell) return 'fell';
            if (state.s >= total) return 'round';
            if (state.s <= 0) return 'back';
        }
        return 'stuck';
    };
    assert.equal(ride(22), 'round');
    assert.equal(ride(17), 'fell');
    assert.equal(ride(9), 'back');
});

test('boost pads: on the pad by its size and way', () => {
    const pad = { x: 2, z: 5, w: 3, length: 2, turns: 1 };
    assert.ok(onBoost(pad, 2.9, 6.4));
    assert.ok(!onBoost(pad, 2, 6.8), 'its width is across its way (along z when it points +x)');
    assert.ok(!onBoost(pad, 3.2, 5));
});

test('loops: their way in has its own boost pad, fast enough to get round, ending where the loop starts', () => {
    const loop = { x: 34, z: 0, radius: 8, w: 4, shift: 5, turns: 2 };
    const pad = loopPad(loop)!;
    assert.ok(pad.speed! >= loopEntrySpeed(8) + 1, `pad ${pad.speed}`);
    assert.ok(onBoost(pad, 34, 0.2) && onBoost(pad, 34, 2.9) && !onBoost(pad, 34, -0.2), 'just before the way in (it goes -z)');
    assert.equal(loopPad({ ...loop, boost: 0 }), undefined);
});

test('grass: a blade cuts what is in its capsule, not past it; all cut, it grows back', () => {
    const grass = new GymGrass([{ x: 0, z: 0, w: 4, d: 4, cell: 0.5 }]);
    assert.equal(grass.progress.total, 64);
    // (A mower at (0, -3) heading +z, its blade 0.6 ahead, radius 0.5: the strip down the middle as it drives through.)
    let cut = 0;
    for (let z = -3; z <= 3; z += 0.1) cut += grass.cut(0, z, 0, z + 0.6, 0.5);
    assert.equal(grass.progress.left, 64 - cut);
    assert.ok(cut >= 8 && cut <= 24, `a strip about a metre wide: ${cut}`);
    assert.equal(grass.cut(0, -3, 0, 3, 0.5), 0, 'already cut');
    assert.equal(grass.cut(5, 5, 6, 6, 0.5), 0, 'nothing out there');
    grass.cut(0, 0, 0, 0.01, 4);
    assert.equal(grass.progress.left, 0);
    for (let i = 0; i < 400; i++) grass.update(1 / 60);
    assert.equal(grass.progress.left, 64, 'grown back');
    grass.dispose();
});
