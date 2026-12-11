import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three';
import { CONTROLLER_SETTINGS, FreeController } from '../game/FreeController';
import { RearCamera } from '../game/RearCamera';
import { KEY_BINDINGS, MOVEMENT_INPUT, keyLabel, touchInstructions } from '../game/Controls';
import { bodyChange, bodyDefaults } from '../packs/block/defaults';
import { colorHair } from '../packs/block/hair-colors';
import { AURA_STYLES, catalogFor, cosmeticThumbnail, cosmeticsForBody, hiddenFace, isAuraId, type Cosmetic } from '../customization/catalog';
import { FocusShopArea } from '../customization/FocusShopArea';
import { FACE_EYE_CENTERS, FACE_EYE_PIXEL, FACE_TEXTURE_SIZE, faceArtworkOffset, STUDIO_EYE_LINE, STUDIO_FACE_SIZE, STUDIO_FACE_Y } from '../packs/face-layout';
import { Aura, torsoPosition } from '../customization/Aura';
import type { CharacterLook, CharacterPack } from '../packs/types';
import { progressionRatio } from '../game/Progression';
import { WINGS, wingDesign, wingJumps } from '../game/WingConfig';
import { SafeSpot } from '../game/SafeSpot';
import { CAMERA_DEFAULTS, parseVehicle, parseVehicleCatalog, VEHICLE_DEFAULTS } from '../vehicles/VehicleTypes';

test('portable progression supports empty/full/overflow meters and rejects invalid input', () => {
    assert.equal(progressionRatio({ label: 'XP', value: 0, max: 100 }), 0);
    assert.equal(progressionRatio({ label: 'XP', value: 25, max: 100 }), 0.25);
    assert.equal(progressionRatio({ label: 'XP', value: 100, max: 100 }), 1);
    assert.equal(progressionRatio({ label: 'XP', value: 150, max: 100 }), 1);
    assert.equal(progressionRatio({ label: 'ENERGY', value: 0.5, max: 2 }), 0.25);
    for (const [value, max] of [[-1, 100], [NaN, 100], [Infinity, 100], [1, 0], [1, -1], [1, Infinity]]) {
        assert.throws(() => progressionRatio({ label: 'XP', value, max }), /Progression requires/);
    }
});

test('starter body changes swap default hair and coordinated clothes without replacing custom pieces', () => {
    const boy = bodyDefaults('boy');
    const girl = bodyDefaults('girl');
    assert.deepEqual({ ...boy, ...bodyChange(boy, 'girl') }, girl);
    assert.deepEqual({ ...girl, ...bodyChange(girl, 'boy') }, boy);
    const custom: CharacterLook = { ...boy, hair: 'custom-hair', hairBack: 'custom-back', hairColor: '#ffffff',
        hairColorTip: '#ff5189', shirt: '#00ff00', pantsPattern: 'checks', shoeAccent: '#ffff00' };
    const switched: CharacterLook = { ...custom, ...bodyChange(custom, 'girl') };
    for (const key of ['hair', 'hairBack', 'hairColor', 'hairColorTip', 'shirt', 'topPattern', 'pants', 'pantsPattern', 'shoeAccent']) {
        assert.equal(switched[key], custom[key], `Custom ${key} was replaced`);
    }
    assert.equal(bodyChange({ ...boy, hairBack: girl.hairBack }, 'boy').hairBack, boy.hairBack);
});

test('focus-shop sensor uses player collider overlap and requires leaving before reopening', () => {
    const calls: string[] = [];
    const area = new FocusShopArea(new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1)),
        'hats', (section) => calls.push(section));
    const position = new THREE.Vector3(2, 0, 0);
    area.update(position, 0.3, 1.7);
    assert.equal(calls.length, 0);
    position.x = 1.2;
    area.update(position, 0.3, 1.7, false);
    assert.equal(calls.length, 0, 'Disabled shops must not open');
    area.update(position, 0.3, 1.7);
    assert.deepEqual(calls, ['hats']);
    for (let i = 0; i < 10; i++) area.update(position, 0.3, 1.7);
    assert.equal(calls.length, 1, 'Closing inside the shop must not reopen it');
    position.set(1.25, 0, 1.25);
    area.update(position, 0.3, 1.7);
    position.set(0, 0, 0);
    area.update(position, 0.3, 1.7);
    assert.equal(calls.length, 2, 'Corner outside the cylinder should rearm');
    position.y = 3;
    area.update(position, 0.3, 1.7);
    position.y = 0;
    area.update(position, 0.3, 1.7);
    assert.equal(calls.length, 3, 'Vertical overlap is required');
    assert.throws(() => area.update(position, -1, 1.7), /Invalid focus-shop/);
    assert.throws(() => new FocusShopArea(new THREE.Box3(), 'hats', () => {}), /finite, non-empty/);
});

test('focus-shop exit callback is optional, fires once, and still fires when opening is disabled', () => {
    let entered = 0, exited = 0;
    const area = new FocusShopArea(new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1)),
        'hats', () => { entered++; }, () => { exited++; });
    const position = new THREE.Vector3(0, 0, 0);
    area.update(position, 0.3, 1.7, false);
    position.x = 2;
    area.update(position, 0.3, 1.7);
    assert.equal(exited, 0, 'Unopened areas must not close unrelated shops');
    position.x = 0;
    area.update(position, 0.3, 1.7);
    assert.equal(entered, 1);
    position.x = 2;
    area.update(position, 0.3, 1.7, false);
    area.update(position, 0.3, 1.7, false);
    assert.equal(exited, 1);
    position.x = 0;
    area.update(position, 0.3, 1.7);
    assert.equal(entered, 2);
});

test('removed overlays, masked/glasses faces and procedural eyes stay hidden, including in dev', () => {
    const removed = ['custom', 'cat', 'clown', 'dog', 'panda', 'devil', 'face-bandit-1',
        'cool', 'face-glasses-1', 'face-sunglasses-2', 'face-mustache-1'];
    const pack: CharacterPack = {
        id: 'test', label: 'Faces',
        fields: [{ id: 'expression', label: 'Face', default: 'brave',
            options: ['brave', ...removed, 'face-rosy-smile', 'face-playful-wink']
                .map((value) => ({ value, label: value })) }],
        async create() { throw new Error('Catalog tests do not create models'); },
    };
    const faces = catalogFor(pack).filter((item) => item.section === 'face');
    for (const id of removed) {
        assert(hiddenFace(id));
        assert(faces.find((item) => item.id === `test:expression:${id}`)?.hidden);
    }
    assert(!hiddenFace('brave'));
    assert(faces.find((item) => item.look.expression === 'face-rosy-smile')?.free);
    assert(faces.find((item) => item.look.expression === 'face-playful-wink')?.free);
});

test('every Studio and Dig face has an authored anchor mapped to the same eye line', () => {
    for (const pack of ['block', 'dig']) {
        const files = readdirSync(resolve(__dirname, '..', 'packs', pack, 'assets', 'faces')).filter((file) => file.endsWith('.png'));
        for (const file of files) {
            const id = file.slice(0, -4);
            const offset = faceArtworkOffset(id);
            const eye = 0.5 - FACE_EYE_CENTERS[id] / FACE_TEXTURE_SIZE + offset;
            assert(Math.abs(eye - (0.5 - FACE_EYE_PIXEL / FACE_TEXTURE_SIZE)) < 1e-10, id);
            assert(Math.abs(STUDIO_FACE_Y + eye * STUDIO_FACE_SIZE - STUDIO_EYE_LINE) < 1e-10, id);
            assert(Math.abs(offset) < 0.2, `${id} must remain on the head`);
        }
    }
    assert.throws(() => faceArtworkOffset('missing-artwork'), /Missing eye-line anchor/);
});

test('starter haircuts lead the catalog and hair dyes have their own section with complete two-tone looks', () => {
    const starter = bodyDefaults('boy');
    const pack: CharacterPack = {
        id: 'block', label: 'Test Studio',
        fields: Object.entries(starter).map(([id, value]) => ({
            id, label: id, default: value,
            options: id === 'body' ? [{ value: 'boy', label: 'Boy' }, { value: 'girl', label: 'Girl' }] : undefined,
        })),
        async create() { throw new Error('Catalog tests do not create models'); },
    };
    const items = catalogFor(pack);
    const hair = items.filter((item) => item.section === 'hair');
    assert.deepEqual(hair.slice(0, 2).map((item) => item.id), ['block:hairPreset:quick-crop', 'block:hairPreset:pony']);
    assert(hair.every((item) => item.look.hair && !item.look.hairColor));
    const dyes = items.filter((item) => item.section === 'hairColor');
    assert(dyes.length >= 12);
    assert(dyes.every((item) => item.free && item.look.hairColor && item.look.hairColorTip));
    assert.equal(dyes.find((item) => item.id === 'block:hairDye:dark-pink')?.look.hairColorTip, '#ff65b5');
    assert.equal(dyes.find((item) => item.id === 'block:hairDye:dark-blue')?.look.hairColorTip, '#4f8dff');
    assert.equal(bodyDefaults('girl').hairColorTip, '#ff65b5');
    assert.equal(bodyDefaults('boy').hairColorTip, '#4f8dff');
    assert.equal(hair.find((item) => item.id === 'block:hairPreset:fauxhawk')?.price, 175);
    for (const body of ['boy', 'girl']) {
        for (const [key, value] of Object.entries(bodyDefaults(body))) {
            assert(starter[key] === value || items.some((item) => item.free && item.look[key] === value),
                `Starter ${key}:${value} is not owned`);
        }
    }
});

test('body style sorting keeps all faces/hair available and selects body-specific thumbnails', () => {
    const starter = bodyDefaults('boy');
    const pack: CharacterPack = {
        id: 'block', label: 'Style catalog',
        fields: Object.entries(starter).map(([id, value]) => ({
            id, label: id, default: value,
            options: id === 'expression' ? ['brave', 'face-1', 'face-rosy-smile', 'face-playful-wink', 'face-sparkle-girl']
                .map((value) => ({ value, label: value }))
                : id === 'body' ? [{ value: 'boy', label: 'Boy' }, { value: 'girl', label: 'Girl' }] : undefined,
        })),
        async create() { throw new Error('Catalog tests do not create models'); },
    };
    const items = catalogFor(pack);
    for (const section of ['face', 'hair']) {
        const source = items.filter((item) => item.section === section && !item.hidden);
        const original = source.map((item) => item.id);
        for (const body of ['boy', 'girl'] as const) {
            const ordered = cosmeticsForBody(source, body);
            assert.deepEqual(ordered.map((item) => item.id).sort(), [...original].sort(), 'Sorting must not remove content');
            assert.equal(ordered[0].preferredBody, body);
            const ranks = ordered.map((item) => item.preferredBody === body ? 0 : item.preferredBody === undefined ? 1 : 2);
            assert.deepEqual(ranks, [...ranks].sort());
            if (section === 'hair') assert.equal(ordered[0].id, `block:hairPreset:${body === 'boy' ? 'quick-crop' : 'pony'}`);
            for (const item of ordered.filter((item) => item.thumbnail)) {
                assert.equal(cosmeticThumbnail(item, body), `block/${section}/${body}/${item.id.split(':').pop()}`);
                assert.notEqual(cosmeticThumbnail(item, 'boy'), cosmeticThumbnail(item, 'girl'));
                assert.equal(cosmeticThumbnail(item), item.thumbnail);
            }
        }
        assert.deepEqual(source.map((item) => item.id), original, 'Do not mutate catalog pricing/order');
        assert.deepEqual(cosmeticsForBody(source), source);
    }
    const shared: Cosmetic = { id: 'shared', label: 'Shared', section: 'hats', look: {}, free: true, thumbnail: 'shared/hat' };
    assert.equal(cosmeticThumbnail(shared, 'girl'), shared.thumbnail);
    assert.deepEqual(cosmeticsForBody([shared], 'girl'), [shared]);
});

test('hair gradient uses one vertical range across front and back and supports solid dye', () => {
    const root = new THREE.Group();
    for (const y of [0.5, 1.5]) {
        const material = new THREE.MeshStandardMaterial();
        material.name = 'hair';
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
        mesh.position.y = y;
        root.add(mesh);
    }
    colorHair(root, '#201d22', '#ff65b5');
    const colors = root.children.map((mesh) => {
        assert(mesh instanceof THREE.Mesh);
        return mesh.geometry.getAttribute('color');
    });
    const bottom = new THREE.Color('#ff65b5');
    const top = new THREE.Color('#201d22');
    const lower = root.children[0];
    const upper = root.children[1];
    assert(lower instanceof THREE.Mesh && upper instanceof THREE.Mesh);
    for (let i = 0; i < colors[0].count; i++) {
        const lowY = lower.geometry.getAttribute('position').getY(i);
        const highY = upper.geometry.getAttribute('position').getY(i);
        if (lowY === -0.5) assert(Math.abs(colors[0].getX(i) - bottom.r) < 1e-6);
        if (highY === 0.5) assert(Math.abs(colors[1].getX(i) - top.r) < 1e-6);
        if (lowY === 0.5) {
            const seam = [...Array(colors[1].count).keys()].find((j) => upper.geometry.getAttribute('position').getY(j) === -0.5)!;
            assert(Math.abs(colors[0].getX(i) - colors[1].getX(seam)) < 1e-6);
        }
    }
    colorHair(root, '#201d22', '#201d22');
    for (const mesh of [lower, upper]) {
        const colors = mesh.geometry.getAttribute('color');
        for (let i = 0; i < colors.count; i++) {
            assert(Math.abs(colors.getX(i) - top.r) < 1e-6);
        }
        mesh.geometry.dispose();
        mesh.material.dispose();
    }
});

test('head and hand accessories are separate from hats without changing cosmetic ownership IDs', () => {
    const pack: CharacterPack = {
        id: 'test', label: 'Accessories',
        fields: [
            { id: 'glasses', label: 'Glasses', default: 'none', options: [
                { value: 'none', label: 'No glasses' }, { value: 'frames', label: 'Frames' }, { value: 'shades', label: 'Shades' },
            ] },
            { id: 'watch', label: 'Watch', default: 'none', options: [
                { value: 'none', label: 'No watch' }, { value: 'round', label: 'Round watch' }, { value: 'digital', label: 'Digital watch' },
            ] },
            { id: 'hat', label: 'Hat', default: 'none', options: [
                { value: 'none', label: 'No hat' }, { value: 'cap', label: 'Cap' },
            ] },
        ],
        async create() { throw new Error('Catalog tests do not create models'); },
    };
    const items = catalogFor(pack);
    assert.deepEqual(items.filter((item) => item.section === 'headAccessories').map((item) => item.id),
        ['test:glasses:none', 'test:glasses:frames', 'test:glasses:shades']);
    assert.deepEqual(items.filter((item) => item.section === 'handAccessories').map((item) => item.id),
        ['test:watch:none', 'test:watch:round', 'test:watch:digital']);
    assert.deepEqual(items.filter((item) => item.section === 'hats').map((item) => item.id), ['test:hat:none', 'test:hat:cap']);
    assert(items.find((item) => item.id === 'test:watch:round')?.free);
    assert.equal(items.find((item) => item.id === 'test:watch:digital')?.price, 150);
});

test('auras include multicolor palettes and follow animated torso height rather than the feet', () => {
    assert(isAuraId('rainbow-trail') && isAuraId('confetti'));
    assert(!isAuraId('invalid') && !isAuraId('toString'));
    assert(Object.values(AURA_STYLES).filter((style) => style.colors.length > 1).length >= 5);
    const root = new THREE.Group();
    const chest = new THREE.Bone();
    chest.name = 'Spine2';
    chest.position.y = 1.2;
    root.add(chest);
    const character = { root, metrics: { height: 2, shoulder: 1.6, shoulderWidth: 0.5, arm: 0.8, hipWidth: 0.3, ankle: 0.1 } };
    assert.equal(torsoPosition(character, new THREE.Vector3()).y, 1.2);
    root.position.y = 0.8;
    chest.position.y = 1.1;
    assert(Math.abs(torsoPosition(character, new THREE.Vector3()).y - 1.9) < 1e-6);
    const aura = new Aura(new THREE.Scene());
    aura.set('rainbow-trail');
    for (let i = 0; i < 20; i++) {
        root.position.x += 0.04;
        aura.follow(0.025, character, true);
    }
    const ribbon = aura.root.children.find((object) => object instanceof THREE.Mesh);
    assert(ribbon instanceof THREE.Mesh);
    const positions = ribbon.geometry.getAttribute('position');
    assert(ribbon.geometry.drawRange.count > 0);
    assert(positions.getY(0) > 1.6 && positions.getY(0) < 2.2);
    const colors = ribbon.geometry.getAttribute('color');
    assert.notEqual(colors.getY(0), colors.getY(20));
    root.position.x += 10;
    aura.follow(0.025, character, true);
    assert.equal(ribbon.geometry.drawRange.count, 0, 'Teleport must not create a long ribbon');
    aura.dispose();
});

test('keyboard hints use the gameplay bindings and have no duplicate shortcuts', () => {
    assert.equal(new Set(Object.values(KEY_BINDINGS)).size, Object.keys(KEY_BINDINGS).length);
    assert.equal(keyLabel('jump'), 'SPACE');
    assert.equal(keyLabel('attack'), 'E');
    assert.equal(keyLabel('mouseCapture'), 'L');
    assert.equal(keyLabel('run'), 'SHIFT');
});

test('walking and running produce distinct speeds without changing jump height', () => {
    const walk = new FreeController();
    const run = new FreeController();
    walk.step(1, new THREE.Vector2(MOVEMENT_INPUT.walk, 0), Math.PI, [floor]);
    run.step(1, new THREE.Vector2(MOVEMENT_INPUT.run, 0), Math.PI, [floor]);
    assert.equal(walk.position.x, 2.25);
    assert.equal(run.position.x, 4.5);
    assert.ok(walk.movement < 0.65);
    assert.ok(run.movement >= 0.65);
    walk.jump();
    run.jump();
    walk.step(1 / 120, new THREE.Vector2(), Math.PI, [floor]);
    run.step(1 / 120, new THREE.Vector2(), Math.PI, [floor]);
    assert.equal(walk.verticalVelocity, run.verticalVelocity);
});
test('touch prompts describe visible controls instead of keyboard-only shortcuts', () => {
    assert.equal(touchInstructions('E use · F drop · Q throw', 'MINE'), 'MINE use · GRAB drop · THROW throw');
    assert.equal(touchInstructions('SPACE climb up · A/D shimmy · F / LET GO to drop'),
        'JUMP climb up · Stick left/right shimmy · LET GO to drop');
    assert.equal(touchInstructions('W/S climb · F / LET GO to drop'), 'Stick up/down climb · LET GO to drop');
    assert.equal(touchInstructions('F pick up Giant egg'), 'GRAB pick up Giant egg');
    assert.equal(touchInstructions('Picked up Sword. E to use, F to drop, Q to throw.', 'ATTACK'),
        'Picked up Sword. ATTACK to use, GRAB to drop, THROW to throw.');
});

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

test('maxJumps 2: one jump in the air, no third, and landing gives them back', () => {
    const player = new FreeController({ maxJumps: 2 });
    const still = new THREE.Vector2();
    const air = (steps: number) => { for (let i = 0; i < steps; i++) player.step(1 / 120, still, 0, [floor]); };
    player.jump();
    air(1);
    player.releaseJump();
    air(30);
    const falling = player.verticalVelocity;
    player.jump();
    air(1);
    assert.ok(player.verticalVelocity > falling + 3, 'the double jump launched');
    assert.equal(player.airJumps, 1);
    player.releaseJump();
    air(10);
    const before = player.verticalVelocity;
    player.jump();
    air(1);
    assert.ok(player.verticalVelocity < before, 'no third jump');
    assert.equal(player.airJumps, 1);
    player.releaseJump();
    air(400);
    assert.equal(player.grounded, true);
    player.jump();
    air(1);
    player.releaseJump();
    air(30);
    player.jump();
    air(1);
    assert.equal(player.airJumps, 2, 'jumps back after landing');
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

test('speed modifiers stack (water x carry) and removing one restores the pace', () => {
    const run = (setup: (player: FreeController) => void) => {
        const player = new FreeController();
        setup(player);
        for (let i = 0; i < 240; i++) player.step(1 / 120, new THREE.Vector2(0, -1), 0, [floor]);
        return Math.hypot(player.position.x, player.position.z);
    };
    const base = run(() => undefined);
    const water = run((player) => player.speedModifiers.set('water', 0.78));
    const both = run((player) => { player.speedModifiers.set('water', 0.78); player.speedModifiers.set('carry', 0.6); });
    assert.ok(Math.abs(water / base - 0.78) < 0.03, `water ${water / base}`);
    assert.ok(Math.abs(both / base - 0.78 * 0.6) < 0.03, `both ${both / base}`);
    const player = new FreeController();
    player.speedModifiers.set('water', 0.5);
    player.speedModifiers.delete('water');
    assert.equal(player.speedFactor, 1);
});

/** The highest the feet get: every jump at the top of the last (the best anyone can do). */
function bestHeight(player: FreeController): number {
    const still = new THREE.Vector2();
    let best = 0;
    player.jump();
    for (let i = 0; i < 1200; i++) {
        player.step(1 / 120, still, 0, [floor]);
        best = Math.max(best, player.position.y);
        if (player.mode === 'air' && player.verticalVelocity <= 0 && player.airJumps < player.settings.maxJumps - 1) player.jump();
        if (player.grounded && i > 10) break;
    }
    return best;
}

test('the gym\'s wing perches (1.8, 3.2, 4.8, 6.6 m) need a double jump, then fairy, fire and gold wings', () => {
    const reach = (id?: string, base = 2) => {
        const player = new FreeController();
        wingJumps(player, wingDesign(id), base);
        return bestHeight(player);
    };
    const single = reach(undefined, 1), none = reach(), angel = reach('angel'), fairy = reach('fairy'), fire = reach('fire'), gold = reach('gold');
    const needs = (height: number, below: number, above: number, what: string) =>
        assert.ok(below < height && above > height + 0.4, `${what}: ${below} < ${height} < ${above}`);
    needs(1.8, single, none, '2 jumps');
    needs(3.2, Math.max(none, angel), fairy, '3 jumps');
    needs(4.8, fairy, fire, '4 jumps');
    needs(6.6, fire, gold, '5 jumps');
    assert.equal(WINGS.designs.length, 4);
    // (Angel wings: the gym's two jumps, but a stronger second one.)
    assert.ok(angel > none + 0.1);
});

test('SafeSpot keeps the last safe ground and puts the player back there', () => {
    const player = new FreeController();
    let hazard = false;
    const safe = new SafeSpot(player, () => !hazard);
    assert.equal(safe.restore(), false, 'nowhere yet');
    player.teleport(new THREE.Vector3(2, 0, 3), 1);
    for (let i = 0; i < 30; i++) { player.step(1 / 120, new THREE.Vector2(), 0, [floor]); safe.update(); }
    hazard = true;
    player.teleport(new THREE.Vector3(9, 0, 9), 0);
    for (let i = 0; i < 30; i++) { player.step(1 / 120, new THREE.Vector2(), 0, [floor]); safe.update(); }
    assert.equal(safe.restore(), true);
    assert.ok(Math.abs(player.position.x - 2) < 1e-6 && Math.abs(player.position.z - 3) < 1e-6);
    assert.equal(player.heading, 1);
});

test('vehicles: the saved catalog parses, gaps take the defaults, bad ids and duplicates are refused', () => {
    const saved = parseVehicleCatalog(JSON.parse(readFileSync(resolve(__dirname, '../vehicles/vehicles.json'), 'utf8')));
    assert.ok(saved.vehicles.some((vehicle) => vehicle.id === 'lawn-mower' && vehicle.model === 'lawn-tractor'));
    for (const vehicle of saved.vehicles) {
        assert.ok(readdirSync(resolve(__dirname, '../assets/models/vehicles')).includes(`${vehicle.model}.glb`), `${vehicle.model}.glb is there`);
        // (The hands above the seat and ahead of the hips.)
        assert.ok(vehicle.hands.y > vehicle.seat.y && vehicle.hands.z > vehicle.seat.z);
    }
    const bike = saved.vehicles.find((vehicle) => vehicle.id === 'stunt-bike');
    assert.ok(bike && bike.drive.lean > 0 && bike.drive.hop > 0 && bike.crash.speed > 0 && bike.feet, 'the stunt bike leans, hops, crashes, has pegs');
    assert.equal(saved.vehicles.find((vehicle) => vehicle.id === 'lawn-mower')?.crash.speed, 0, 'the mower never crashes');
    const sparse = parseVehicle({ id: 'cart', model: 'lawn-tractor', drive: { speed: 9 } });
    assert.equal(sparse.label, 'cart');
    assert.equal(sparse.drive.speed, 9);
    assert.equal(sparse.drive.turn, VEHICLE_DEFAULTS.drive.turn);
    assert.deepEqual(sparse.seat, VEHICLE_DEFAULTS.seat);
    assert.equal(sparse.feet, undefined);
    assert.equal(sparse.kind, 'car', 'no pegs or blade: a car');
    assert.equal(parseVehicle({ id: 'b', model: 'm', feet: {} }).kind, 'bike');
    // (The chase camera is each kind's: the saved ones, else the defaults.)
    assert.deepEqual(parseVehicleCatalog({ version: 1, vehicles: [] }).cameras.bike, CAMERA_DEFAULTS.bike);
    assert.ok(saved.cameras.car.distance > saved.cameras.bike.distance, 'a car is followed from further back than a bike');
    assert.deepEqual(sparse.suspension, VEHICLE_DEFAULTS.suspension);
    assert.throws(() => parseVehicle({ id: 'Bad Id', model: 'lawn-tractor' }));
    assert.throws(() => parseVehicleCatalog({ version: 1, vehicles: [{ id: 'a', model: 'm' }, { id: 'a', model: 'm' }] }));
});
