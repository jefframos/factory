import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const mapping = [
    ['Hips', 'DEF-hips'], ['Spine', 'DEF-spine.001'], ['Chest', 'DEF-spine.002'], ['UpperChest', 'DEF-spine.003'],
    ['Neck', 'DEF-neck'], ['Head', 'DEF-head'],
    ...['Left', 'Right'].flatMap((side) => {
        const suffix = side === 'Left' ? 'L' : 'R';
        return [
            ['Shoulder', 'shoulder'], ['Arm', 'upper_arm'], ['ForeArm', 'forearm'], ['Hand', 'hand'],
            ['UpLeg', 'thigh'], ['Leg', 'shin'], ['Foot', 'foot'], ['Toes', 'toe'],
        ].map(([target, source]) => [`${side}${target}`, `DEF-${source}.${suffix}`]);
    }),
];
function bone(root, name) {
    const result = root.getObjectByName(name);
    if (!result) throw new Error(`Weapon retarget: missing ${name}`);
    return result;
}
function skeleton(document) {
    const objects = new Map(document.getRoot().listNodes().filter((node) => !node.getMesh()).map((node) => {
        const object = new THREE.Object3D();
        object.name = node.getName();
        object.position.fromArray(node.getTranslation());
        object.quaternion.fromArray(node.getRotation());
        object.scale.fromArray(node.getScale());
        return [node, object];
    }));
    const root = new THREE.Group();
    for (const [node, object] of objects) {
        const parent = node.listParents().find((parent) => objects.has(parent));
        (parent ? objects.get(parent) : root).add(object);
    }
    root.updateMatrixWorld(true);
    return root;
}
async function targetRig() {
    const bytes = await fs.readFile(path.join(GAME, 'packs/dig/assets/characterMedium.fbx'));
    return new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
function straighten(root, nameOf) {
    for (const side of ['Left', 'Right']) {
        for (const [from, to, direction] of [
            ['Arm', 'ForeArm', new THREE.Vector3(side === 'Left' ? 1 : -1, 0, 0)],
            ['ForeArm', 'Hand', new THREE.Vector3(side === 'Left' ? 1 : -1, 0, 0)],
            ['UpLeg', 'Leg', new THREE.Vector3(0, -1, 0)], ['Leg', 'Foot', new THREE.Vector3(0, -1, 0)],
        ]) {
            root.updateMatrixWorld(true);
            const joint = bone(root, nameOf(`${side}${from}`));
            const child = bone(root, nameOf(`${side}${to}`));
            const current = child.getWorldPosition(new THREE.Vector3()).sub(joint.getWorldPosition(new THREE.Vector3())).normalize();
            const world = new THREE.Quaternion().setFromUnitVectors(current, direction).multiply(joint.getWorldQuaternion(new THREE.Quaternion()));
            joint.quaternion.copy(joint.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
        }
    }
    root.updateMatrixWorld(true);
}
const sourceName = (name) => {
    const result = mapping.find(([target]) => target === name);
    if (!result) throw new Error(`No source mapping for ${name}`);
    return result[1];
};
for (const [file, name] of [['Sword_Attack', 'SwordAttack'], ['Pistol_Shoot', 'PistolShoot'], ['Pistol_Idle_Loop', 'PistolAim']]) {
    const sourceDocument = await io.read(path.join(GAME, `weapons/source/${file}.glb`));
    const source = skeleton(sourceDocument);
    const sourceRest = skeleton(sourceDocument);
    const target = await targetRig();
    target.updateMatrixWorld(true);
    straighten(sourceRest, sourceName);
    straighten(target, (name) => name);
    const targetWorld = new Map(mapping.map(([name]) => [name, bone(target, name).getWorldQuaternion(new THREE.Quaternion())]));
    const sourceWorld = new Map(mapping.map(([, name]) => [name, bone(sourceRest, name).getWorldQuaternion(new THREE.Quaternion())]));
    const animation = sourceDocument.getRoot().listAnimations().find((clip) => clip.getName() === file);
    if (!animation) throw new Error(`No animation ${file}`);
    const tracks = [];
    for (const channel of animation.listChannels()) {
        const sampler = channel.getSampler();
        const targetName = channel.getTargetNode().getName();
        if (channel.getTargetPath() === 'rotation') {
            tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, sampler.getInput().getArray(), sampler.getOutput().getArray()));
        }
    }
    const duration = Math.max(...animation.listSamplers().map((sampler) => sampler.getInput().getMax([])[0]));
    const mixer = new THREE.AnimationMixer(source);
    const action = mixer.clipAction(new THREE.AnimationClip(name, duration, tracks));
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const frames = Math.ceil(duration * 30) + 1;
    const times = Float32Array.from({ length: frames }, (_, i) => i / (frames - 1) * duration);
    const rotations = new Map(mapping.map(([name]) => [name, new Float32Array(frames * 4)]));
    const previous = new Map();
    for (let frame = 0; frame < frames; frame++) {
        mixer.setTime(times[frame]);
        source.updateMatrixWorld(true);
        const worlds = new Map();
        for (const [name, sourceBone] of mapping) {
            worlds.set(name, bone(source, sourceBone).getWorldQuaternion(new THREE.Quaternion())
                .multiply(sourceWorld.get(sourceBone).clone().invert()).multiply(targetWorld.get(name)));
        }
        for (const [name] of mapping) {
            const parent = bone(target, name).parent;
            const parentRotation = worlds.get(parent.name) ?? parent.getWorldQuaternion(new THREE.Quaternion());
            const local = parentRotation.clone().invert().multiply(worlds.get(name));
            if (previous.has(name) && previous.get(name).dot(local) < 0) local.set(-local.x, -local.y, -local.z, -local.w);
            previous.set(name, local);
            rotations.get(name).set(local.toArray(), frame * 4);
        }
    }
    const output = new Document();
    const buffer = output.createBuffer();
    const scene = output.createScene('Weapon animation');
    const clip = output.createAnimation(name);
    const input = output.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
    for (const [boneName, values] of rotations) {
        const node = output.createNode(boneName);
        scene.addChild(node);
        const sampler = output.createAnimationSampler().setInput(input)
            .setOutput(output.createAccessor().setType('VEC4').setArray(values).setBuffer(buffer));
        clip.addSampler(sampler);
        clip.addChannel(output.createAnimationChannel().setSampler(sampler).setTargetNode(node).setTargetPath('rotation'));
    }
    await io.write(path.join(GAME, `packs/dig/assets/animations/${name}.glb`), output);
    mixer.stopAllAction();
    console.log(`Retargeted ${file} to ${name}`);
}
