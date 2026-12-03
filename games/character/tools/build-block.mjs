import { NodeIO } from '@gltf-transform/core';
import { prune, weld } from '@gltf-transform/functions';
import * as THREE from 'three';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACK = path.resolve(HERE, '../packs/block');
const girl = process.argv.includes('--girl');
const io = new NodeIO();
const document = await io.read(path.join(PACK, 'source/rig.glb'));
const root = document.getRoot();
const meshNode = root.listNodes().find((node) => node.getSkin() && node.getMesh());
if (!meshNode) throw new Error('Block rig source has no skinned mesh');
const skin = meshNode.getSkin();
const joints = skin.listJoints();
const buffer = root.listBuffers()[0];

const joint = (name) => {
    const node = joints.find((candidate) => candidate.getName() === name);
    if (!node) throw new Error(`Block rig is missing ${name}`);
    return node;
};
const at = (name) => new THREE.Vector3().fromArray(joint(name).getWorldTranslation());
const index = (name) => joints.indexOf(joint(name));
function widen(name, amount) {
    const node = joint(name);
    const parent = node.listParents().find((candidate) => candidate.propertyType === 'Node');
    const world = new THREE.Matrix4().fromArray(parent.getWorldMatrix());
    const localOffset = new THREE.Vector3(amount, 0, 0).applyMatrix4(world.clone().invert())
        .sub(new THREE.Vector3().applyMatrix4(world.clone().invert()));
    node.setTranslation(new THREE.Vector3().fromArray(node.getTranslation()).add(localOffset).toArray());
}
for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    widen(`${side}Shoulder`, sign * (girl ? 0.035 : 0.115));
    widen(`${side}UpLeg`, sign * (girl ? 0.055 : 0.035));
}
// Proportion changes require new inverse binds; rotations still use the same compatible clips.
skin.setInverseBindMatrices(document.createAccessor().setType('MAT4').setBuffer(buffer)
    .setArray(new Float32Array(joints.flatMap((node) => new THREE.Matrix4().fromArray(node.getWorldMatrix()).invert().toArray()))));
const material = (name, color) => document.createMaterial(name)
    .setBaseColorFactor([...new THREE.Color(color).toArray(), 1])
    .setRoughnessFactor(0.82).setMetallicFactor(0);

for (const mesh of root.listMeshes()) mesh.dispose();
for (const old of root.listMaterials()) old.dispose();
for (const texture of root.listTextures()) texture.dispose();
const materials = {
    skin: material('skin', '#eab084'),
    shirt: material('shirt', '#36a3bd'),
    pants: material('pants', '#33466b'),
    shoes: material('shoes', '#eef1ed'),
    sole: material('sole', '#707b89'),
    collar: material('collar', '#287e93'),
    laces: material('laces', '#faf8ef'),
};
const mesh = document.createMesh('StudioHumanoid');
meshNode.setName('StudioHumanoid').setMesh(mesh);

function add(geometry, region, boneName, weightAt) {
    const positions = geometry.getAttribute('position');
    const ids = new Uint16Array(positions.count * 4);
    const weights = new Float32Array(positions.count * 4);
    for (let i = 0; i < positions.count; i++) {
        const influences = weightAt ? weightAt(new THREE.Vector3().fromBufferAttribute(positions, i), i) : [[boneName, 1]];
        influences.forEach(([name, weight], slot) => {
            ids[i * 4 + slot] = index(name);
            weights[i * 4 + slot] = weight;
        });
    }
    const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const primitive = document.createPrimitive().setMaterial(materials[region])
        .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions.array)))
        .setAttribute('NORMAL', accessor('VEC3', new Float32Array(geometry.getAttribute('normal').array)))
        .setAttribute('JOINTS_0', accessor('VEC4', ids))
        .setAttribute('WEIGHTS_0', accessor('VEC4', weights));
    if (geometry.index) primitive.setIndices(accessor('SCALAR', new Uint32Array(geometry.index.array)));
    mesh.addPrimitive(primitive);
    geometry.dispose();
}

const fixed = (name) => () => [[name, 1]];

// Explicit cross-section loops give clothing clean edges and a designed silhouette.
// Adjacent loops share vertices and weights through each elbow/knee.
function loft(rows, region, weights, power = 4, transform, sectionAxis) {
    if (girl && region === 'shirt' && weights === torsoWeights) {
        rows = rows.map((section) => ({
            ...section,
            width: section.width * THREE.MathUtils.lerp(0.76, 0.9, THREE.MathUtils.smoothstep(section.center.y, 0.95, 1.4)),
            depth: section.depth * 0.94,
        }));
    }
    if (girl && region === 'pants' && rows.every((section) => section.center.x === 0)) {
        rows = rows.map((section) => ({ ...section, width: section.width * 1.04 }));
    }
    const positions = [];
    const indices = [];
    const vertexWeights = [];
    const sides = 32;
    if (girl && region === 'shirt' && weights !== torsoWeights) {
        rows = rows.map((section) => ({ ...section, width: section.width * 0.86, depth: section.depth * 0.9 }));
    }
    if (girl && region === 'pants' && rows.some((section) => section.center.x !== 0)) {
        rows = rows.map((section, i) => ({
            ...section, width: section.width * THREE.MathUtils.lerp(0.98, 0.82, i / (rows.length - 1)),
            depth: section.depth * 0.94,
        }));
    }
    for (let row = 0; row < rows.length; row++) {
        const section = rows[row];
        const tangent = sectionAxis ?? rows[Math.min(row + 1, rows.length - 1)].center.clone()
            .sub(rows[Math.max(row - 1, 0)].center).normalize();
        const across = section.across ?? tangent.clone().cross(new THREE.Vector3(0, 0, 1)).normalize();
        const front = section.front ?? across.clone().cross(tangent).normalize();
        const exponent = 2 / (section.power ?? power);
        for (let side = 0; side < sides; side++) {
            const angle = side / sides * Math.PI * 2;
            const x = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** exponent;
            const z = Math.sign(Math.sin(angle)) * Math.abs(Math.sin(angle)) ** exponent;
            const vertex = section.center.clone().addScaledVector(across, x * section.width).addScaledVector(front, z * section.depth);
            positions.push(...vertex.toArray());
            vertexWeights.push(section.weights ?? weights);
            if (row < rows.length - 1) {
                const a = row * sides + side;
                const b = (row + 1) * sides + side;
                const c = (row + 1) * sides + (side + 1) % sides;
                const d = row * sides + (side + 1) % sides;
                indices.push(a, b, c, a, c, d);
            }
        }
    }
    for (const [row, reverse] of [[0, true], [rows.length - 1, false]]) {
        const center = positions.length / 3;
        positions.push(...rows[row].center.toArray());
        vertexWeights.push(rows[row].weights ?? weights);
        for (let side = 0; side < sides; side++) {
            const a = row * sides + side;
            const b = row * sides + (side + 1) % sides;
            indices.push(...(reverse ? [center, a, b] : [center, b, a]));
        }
    }
    const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setIndex(indices);
    geometry.computeVertexNormals();
    if (transform) geometry.applyMatrix4(transform);
    add(geometry, region, undefined, (point, i) => vertexWeights[i](point));
}

const row = (y, width, depth, z = -0.012, x = 0) => ({ center: new THREE.Vector3(x, y, z), width, depth });
const torsoWeights = (point) => {
    const chest = THREE.MathUtils.smoothstep(point.y, 1.04, 1.3);
    return [['Spine', 1 - chest], ['Spine1', chest]];
};
loft([
    row(0.847, 0.205, 0.133), row(0.858, 0.238, 0.153), row(0.89, 0.24, 0.155),
    row(0.98, 0.245, 0.155), row(1.09, 0.263, 0.17), row(1.22, 0.288, 0.18),
    row(1.32, 0.298, 0.173), row(1.365, 0.28, 0.158), row(1.39, 0.23, 0.135),
    row(1.408, 0.12, 0.095),
], 'shirt', torsoWeights, 4.5);
loft([row(0.758, 0.222, 0.14), row(0.79, 0.237, 0.155), row(0.85, 0.237, 0.155), row(0.865, 0.22, 0.14)], 'pants', fixed('Hips'));
loft([row(1.399, 0.123, 0.1), row(1.409, 0.13, 0.105), row(1.421, 0.115, 0.09)], 'collar', fixed('Neck'));
loft([row(1.406, 0.082, 0.078), row(1.45, 0.085, 0.079), row(1.49, 0.087, 0.079)], 'skin', fixed('Neck'), 3);

function limbRows(names, sections) {
    return sections.map(([t, width, depth]) => {
        const segment = THREE.MathUtils.clamp(Math.floor(t), 0, names.length - 2);
        const center = at(names[segment]).lerp(at(names[segment + 1]), t - segment);
        return { center, width, depth };
    });
}

function limbWeights(names, point) {
    let bestDistance = Infinity;
    let best;
    for (let segment = 0; segment < names.length - 1; segment++) {
        const start = at(names[segment]);
        const vector = at(names[segment + 1]).sub(start);
        const t = THREE.MathUtils.clamp(point.clone().sub(start).dot(vector) / vector.lengthSq(), 0, 1);
        const distance = point.distanceToSquared(start.addScaledVector(vector, t));
        if (distance < bestDistance) {
            bestDistance = distance;
            best = { segment, t };
        }
    }
    const { segment, t } = best;
    const next = 0.5 * THREE.MathUtils.smoothstep(t, 0.65, 1);
    const previous = segment > 0 ? 0.5 * (1 - THREE.MathUtils.smoothstep(t, 0, 0.35)) : 0;
    const result = [[names[segment], 1 - next - previous], [names[segment + 1], next]];
    if (previous) result.push([names[segment - 1], previous]);
    return result;
}

for (const side of ['Left', 'Right']) {
    const arms = [`${side}Arm`, `${side}ForeArm`, `${side}Hand`];
    const armWeights = (point) => limbWeights(arms, point);
    loft(limbRows(arms, [
        [-0.08, 0.088, 0.105], [0, 0.122, 0.137], [0.15, 0.137, 0.146],
        [0.4, 0.135, 0.143], [0.62, 0.127, 0.135], [0.68, 0.125, 0.133],
    ]), 'shirt', armWeights);
    loft(limbRows(arms, [[0.63, 0.13, 0.138], [0.67, 0.132, 0.14], [0.71, 0.128, 0.135]]), 'collar', armWeights);
    const forearmRows = limbRows(arms, [
        [0.64, 0.106, 0.11], [0.83, 0.108, 0.112], [0.95, 0.105, 0.11],
        [1, 0.103, 0.109], [1.05, 0.103, 0.108], [1.17, 0.103, 0.106],
        [1.4, 0.101, 0.103], [1.7, 0.094, 0.093], [1.9, 0.087, 0.083], [2, 0.084, 0.079],
    ]).map((section) => ({ ...section, power: 3.7, weights: armWeights }));

    const legs = [`${side}UpLeg`, `${side}Leg`, `${side}Foot`];
    loft(limbRows(legs, [
        [-0.03, 0.105, 0.131], [0.07, 0.12, 0.142], [0.3, 0.12, 0.145],
        [0.65, 0.115, 0.14], [0.87, 0.112, 0.136], [0.96, 0.111, 0.134],
        [1, 0.111, 0.134], [1.04, 0.111, 0.134], [1.13, 0.112, 0.135],
        [1.35, 0.115, 0.137], [1.65, 0.118, 0.14], [1.9, 0.12, 0.142], [1.98, 0.116, 0.138],
    ]), 'pants', (point) => limbWeights(legs, point), 4.5);

    const hand = at(`${side}Hand`);
    const thumbSide = side === 'Left' ? 1 : -1;
    const fingers = at(`${side}HandMiddle1`).sub(hand).normalize();
    const thumbDirection = at(`${side}HandThumb1`).sub(hand).projectOnPlane(fingers).normalize();
    const handX = thumbDirection.multiplyScalar(thumbSide);
    const handY = fingers.clone().negate();
    const handZ = handX.clone().cross(handY).normalize();
    // Use the rig's anatomical hand frame, not the forearm direction, which loses wrist roll.
    const handRotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(handX, handY, handZ));
    const handTransform = new THREE.Matrix4().compose(hand, handRotation, new THREE.Vector3(1, 1, 1));
    const handWeights = fixed(`${side}Hand`);
    const handRow = (y, width, depth, z = 0, x = 0) => row(y, width, depth, z, x);
    const palmRows = [
        handRow(-0.018, 0.087, 0.077), handRow(-0.042, 0.092, 0.07),
        handRow(-0.064, 0.097, 0.063), handRow(-0.085, 0.101, 0.057),
        handRow(-0.119, 0.103, 0.053), handRow(-0.15, 0.102, 0.049, 0.003),
        handRow(-0.185, 0.098, 0.045, 0.01), handRow(-0.215, 0.09, 0.039, 0.019),
        handRow(-0.235, 0.072, 0.028, 0.025), handRow(-0.243, 0.039, 0.014, 0.027),
    ].map((section) => {
        const blend = THREE.MathUtils.smoothstep(-section.center.y, 0, 0.085);
        const forearmWeight = 0.5 * (1 - blend);
        return {
            ...section,
            center: section.center.clone().applyMatrix4(handTransform),
            power: THREE.MathUtils.lerp(3.7, 3.2, blend),
            weights: () => [[`${side}ForeArm`, forearmWeight], [`${side}Hand`, 1 - forearmWeight]],
        };
    });
    const armAndPalm = [...forearmRows, ...palmRows];
    const palmAcross = handX.clone().negate();
    // Keep the same ring correspondence throughout; interpolating unrelated frames twists the wrist.
    for (let i = 0; i < armAndPalm.length; i++) {
        const section = armAndPalm[i];
        const tangent = armAndPalm[Math.min(i + 1, armAndPalm.length - 1)].center.clone()
            .sub(armAndPalm[Math.max(i - 1, 0)].center).normalize();
        section.across = palmAcross.clone().projectOnPlane(tangent).normalize();
        section.front = section.across.clone().cross(tangent).normalize();
    }
    loft(armAndPalm, 'skin', armWeights, 3.7);

    loft([
        handRow(-0.039, 0.035, 0.04, 0.009, thumbSide * 0.067),
        handRow(-0.065, 0.033, 0.037, 0.018, thumbSide * 0.096),
        handRow(-0.093, 0.029, 0.031, 0.031, thumbSide * 0.12),
        handRow(-0.118, 0.026, 0.027, 0.046, thumbSide * 0.127),
        handRow(-0.137, 0.018, 0.02, 0.055, thumbSide * 0.125),
        handRow(-0.144, 0.006, 0.008, 0.058, thumbSide * 0.122),
    ], 'skin', handWeights, 2.8, handTransform);

    const foot = at(`${side}Foot`);
    const shoeRows = (sections) => sections.map(([y, width, depth, forward]) => row(y, width, depth, foot.z + forward, foot.x));
    const shoeAxis = new THREE.Vector3(0, 1, 0);
    // Keep shoe sections horizontal: shifting instep centers must not tilt the heel loops.
    loft(shoeRows([
        [0.006, 0.132, 0.219, 0.063], [0.014, 0.144, 0.23, 0.063],
        [0.052, 0.15, 0.237, 0.063], [0.068, 0.14, 0.224, 0.063],
    ]), 'sole', fixed(`${side}Foot`), 4.5, undefined, shoeAxis);
    loft(shoeRows([
        [0.061, 0.137, 0.222, 0.063], [0.085, 0.139, 0.221, 0.063],
        [0.114, 0.135, 0.21, 0.052], [0.15, 0.126, 0.188, 0.03],
        [0.18, 0.114, 0.156, -0.002], [0.205, 0.105, 0.137, -0.021],
        [0.215, 0.098, 0.125, -0.025],
    ]), 'shoes', fixed(`${side}Foot`), 4, undefined, shoeAxis);
    for (let lace = 0; lace < 4; lace++) {
        const z = foot.z + 0.11 + lace * 0.032;
        const y = 0.202 - lace * 0.012;
        const curve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(foot.x - 0.065, y - 0.018, z),
            new THREE.Vector3(foot.x, y, z + 0.009),
            new THREE.Vector3(foot.x + 0.065, y - 0.018, z),
        ]);
        add(new THREE.TubeGeometry(curve, 8, 0.006, 5, false), 'laces', `${side}Foot`);
    }
}

const headCenter = at('Head').add(new THREE.Vector3(0, 0.135, 0));
const headRows = [
    [-0.24, 0.167, 0.145], [-0.233, 0.205, 0.177], [-0.217, 0.23, 0.199],
    [-0.19, 0.244, 0.212], [-0.15, 0.25, 0.218], [-0.08, 0.252, 0.22],
    [0.02, 0.252, 0.22], [0.12, 0.25, 0.218], [0.17, 0.244, 0.212],
    [0.207, 0.229, 0.198], [0.232, 0.202, 0.174], [0.24, 0.166, 0.143],
].map(([y, width, depth]) => row(headCenter.y + y, width, depth, headCenter.z));
loft(headRows, 'skin', fixed('Head'), 5);

function socket(name, parentName, position) {
    const parent = joint(parentName);
    const parentInverse = new THREE.Matrix4().fromArray(parent.getWorldMatrix()).invert();
    const local = parentInverse.multiply(new THREE.Matrix4().makeTranslation(...position.toArray()));
    const socketNode = document.createNode(name).setMatrix(local.toArray());
    parent.addChild(socketNode);
}

socket('FaceSocket', 'Head', headCenter.clone().add(new THREE.Vector3(0, 0, 0.223)));
socket('HatSocket', 'Head', headCenter.clone().add(new THREE.Vector3(0, 0.24, 0)));
socket('HairSocket', 'Head', headCenter.clone().add(new THREE.Vector3(0, 0.24, 0)));
socket('BackSocket', 'Spine1', new THREE.Vector3(0, 1.2, -0.18));
socket('ChestSocket', 'Spine1', new THREE.Vector3(0, 1.2, 0.175));
for (const side of ['Left', 'Right']) socket(`${side}HandSocket`, `${side}Hand`, at(`${side}Hand`));

await document.transform(weld(), prune({ keepLeaves: true }));
await io.write(path.join(PACK, girl ? 'assets/studio-girl.glb' : 'assets/block-humanoid.glb'), document);
console.log(`Built Studio Humanoid: ${mesh.listPrimitives().length} shaped skinned surfaces, ${joints.length} joints, 7 accessory sockets.`);
