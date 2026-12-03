import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three';
import { CONTROLLER_SETTINGS, FreeController } from '../game/FreeController';
import { RearCamera } from '../game/RearCamera';

const floor = { min: new THREE.Vector3(-1000, -1, -1000), max: new THREE.Vector3(1000, 0, 1000), ledge: false };

test('one analog moves relative to the camera, with proportional speed and normalized diagonals', () => {
    const player = new FreeController();
    player.step(1, new THREE.Vector2(0, -0.5), Math.PI, [floor]);
    assert.ok(Math.abs(player.position.z + CONTROLLER_SETTINGS.speed / 2) < 1e-8);
    player.reset();
    player.step(1, new THREE.Vector2(1, 0), Math.PI, [floor]);
    assert.ok(Math.abs(player.position.x - CONTROLLER_SETTINGS.speed) < 1e-8);
    player.reset();
    player.step(1, new THREE.Vector2(1, -1), 0, [floor]);
    assert.ok(Math.abs(player.position.length() - CONTROLLER_SETTINGS.speed) < 1e-8);
    player.reset();
    player.step(1, new THREE.Vector2(0, -1), Math.PI / 2, [floor]);
    assert.ok(Math.abs(player.position.x - CONTROLLER_SETTINGS.speed) < 1e-8);
});

test('jump rises, refuses an airborne jump, and lands exactly on the ground', () => {
    const player = new FreeController();
    player.jump();
    player.step(1 / 120, new THREE.Vector2(), 0, [floor]);
    assert.equal(player.grounded, false);
    assert.ok(player.position.y > 0);
    const speed = player.verticalVelocity;
    player.jump();
    player.step(1 / 120, new THREE.Vector2(), 0, [floor]);
    assert.ok(player.verticalVelocity < speed);
    let peak = player.position.y;
    for (let i = 0; i < 120; i++) {
        player.step(1 / 120, new THREE.Vector2(), 0, [floor]);
        peak = Math.max(peak, player.position.y);
    }
    assert.ok(peak > 1.2 && peak < 1.25, `jump peak was ${peak}`);
    assert.equal(player.position.y, 0);
    assert.equal(player.verticalVelocity, 0);
    assert.equal(player.grounded, true);
    player.jump();
    player.step(1 / 120, new THREE.Vector2(), 0, [floor]);
    assert.equal(player.grounded, false);
});

test('jump integration is frame-rate independent', () => {
    const simulate = (hz: number) => {
        const player = new FreeController();
        player.jump();
        for (let i = 0; i < hz / 2; i++) player.step(1 / hz, new THREE.Vector2(), 0, [floor]);
        return player.position.y;
    };
    assert.ok(Math.abs(simulate(60) - simulate(120)) < 1e-8);
});

test('deadzone, playfield boundary, and reset are enforced', () => {
    const player = new FreeController({ radius: 24 });
    player.step(1, new THREE.Vector2(0.01, 0), 0, [floor]);
    assert.equal(player.position.length(), 0);
    player.step(100, new THREE.Vector2(1, 0), 0, [floor]);
    assert.equal(player.position.x, -player.settings.radius);
    player.jump();
    player.reset();
    player.step(0.1, new THREE.Vector2(), 0, [floor]);
    assert.deepEqual(player.position.toArray(), [0, 0, 0]);
    assert.equal(player.grounded, true);
});

test('rear camera is behind the character and looks at its upper body', () => {
    const rig = new RearCamera();
    const camera = new THREE.PerspectiveCamera();
    const position = new THREE.Vector3(2, 1, 3);
    rig.update(camera, position, Math.PI / 2, 0, true);
    assert.ok(camera.position.x < position.x);
    assert.ok(Math.abs(camera.position.z - position.z) < 1e-8);
    assert.equal(camera.position.y, position.y + rig.height);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const target = position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(camera.position).normalize();
    assert.ok(forward.distanceTo(target) < 1e-8);
});

interface Glb {
    nodes: { name?: string }[];
    animations?: { name: string; channels: { target: { node: number } }[] }[];
}

function readGlb(file: string): Glb {
    const bytes = readFileSync(resolve(__dirname, '..', file));
    assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
    return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

test('Restaurant has real retargeted clips for all controller actions and every outfit binds them', () => {
    const animations = readGlb('packs/restaurant/assets/people-anims.glb');
    for (let i = 1; i <= 8; i++) {
        const model = readGlb(`packs/restaurant/assets/person-0${i}.glb`);
        const names = new Set(model.nodes.map((node) => node.name));
        for (const action of ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'roll', 'mine', 'slash', 'shoot', 'aim']) {
            const clip = animations.animations?.find((animation) => animation.name === action);
            assert.ok(clip, `Missing ${action}`);
            assert.ok(clip.channels.length > 10, `${action} must animate the skeleton, not be a placeholder`);
            for (const channel of clip.channels) {
                assert.ok(names.has(animations.nodes[channel.target.node].name), `${action} has an unbound target`);
            }
        }
    }
});
