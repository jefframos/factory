import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshCollision, closestSegments } from '../game/MeshCollision';
import { pathSurface } from '../game/PathSurface';
import { FreeController } from '../game/FreeController';
import { BoulderSpawner, segmentDistanceSquared } from '../game/BoulderSpawner';
import { Ragdoll } from '../game/Ragdoll';
import { BoulderCourse, BOULDER_COURSE } from '../game/BoulderCourse';
import { PhysicsWorld } from '../game/Physics';
import type { CharacterInstance } from '../packs/types';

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
            interrupted() {}, respawned() { respawns++; },
        });
        const enter = (position: THREE.Vector3) => {
            controller.teleport(position);
            controller.step(dt, idle, 0, physics.colliders());
            course!.step(dt);
        };
        enter(BOULDER_COURSE.trophy);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(trophies, 1);
        assert.equal(course.won, true);
        for (let i = 0; i < 10; i++) course.step(dt);
        assert.equal(trophies, 1);
        enter(BOULDER_COURSE.portal);
        assert.ok(controller.position.distanceTo(BOULDER_COURSE.start) < 1e-8);
        assert.equal(respawns, 1);
        assert.equal(course.won, false);
        fail = true;
        enter(BOULDER_COURSE.trophy);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(course.won, false);
        assert.equal(trophies, 1);
        assert.equal(errors.length, 1);
        fail = false;
        enter(new THREE.Vector3(0, 13, 69));
        enter(BOULDER_COURSE.trophy);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(trophies, 2);
        assert.equal(course.won, true);
        enter(new THREE.Vector3(20, -9, 50));
        assert.ok(controller.position.distanceTo(BOULDER_COURSE.start) < 1e-8);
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
            playAction() {}, playSwing() {}, setSwingStance() {}, cancelAction() {}, setArmed() {},
            setHold() {}, holdPoint: () => false, update() {}, dispose() {},
        };
        course.step(dt);
        assert.equal(course.knockedOut, true);
        for (let i = 0; i < 120; i++) course.step(dt);
        assert.equal(course.knockedOut, true);
        for (let i = 0; i < 150; i++) course.step(dt);
        assert.equal(course.knockedOut, false);
        assert.ok(controller.position.distanceTo(BOULDER_COURSE.start) < 1e-8);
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
