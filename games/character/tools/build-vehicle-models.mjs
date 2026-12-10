// build-vehicle-models.mjs: the vehicles made here (assets/models/vehicles/<name>.glb), built from simple shapes in
// separate named parts, the way vehicles/Vehicle.ts drives a model:
//
//   WheelFront, WheelBack   spin on their own x axis (the axle)
//   SteerPivot              the steering head: turns on its own y axis (raked: its -y runs down the fork to the axle)
//   ForkSlider              the front suspension: slides along SteerPivot's y (up = compressed); WheelFront inside it
//   Swingarm                the rear suspension: pivots on its own x; WheelBack at its end
//   Part_*                  pieces that fly apart in a crash (with the wheels, the fork and the swingarm)
//
// A real model named the same way drops in for one of these. Units are metres: front +z, left +x, the wheels on y 0.
//
//   node games/character/tools/build-vehicle-models.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { Document, NodeIO } from '@gltf-transform/core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/models/vehicles');

const COLORS = {
    red: ['#e8401c', 0.45, 0.1], white: ['#f2f0ea', 0.5, 0], black: ['#1d1d22', 0.85, 0], rubber: ['#24221f', 0.95, 0],
    metal: ['#b8bcc4', 0.3, 0.8], dark: ['#3a3d45', 0.55, 0.4], gold: ['#f2b230', 0.35, 0.6],
};

/** A small scene graph of THREE objects, written to glTF as is (meshes, nodes, transforms, colours). */
function writeGlb(root, file) {
    const doc = new Document();
    const buffer = doc.createBuffer();
    const scene = doc.createScene('Scene');
    const materials = new Map();
    const material = (name) => {
        if (!materials.has(name)) {
            const [hex, roughness, metalness] = COLORS[name];
            const c = new THREE.Color(hex);
            materials.set(name, doc.createMaterial(name).setBaseColorFactor([c.r, c.g, c.b, 1]).setRoughnessFactor(roughness).setMetallicFactor(metalness));
        }
        return materials.get(name);
    };
    const convert = (object) => {
        const node = doc.createNode(object.name || undefined)
            .setTranslation(object.position.toArray()).setRotation(object.quaternion.toArray()).setScale(object.scale.toArray());
        if (object.isMesh) {
            const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry;
            geometry.computeVertexNormals();
            const primitive = doc.createPrimitive().setMaterial(material(object.userData.color));
            for (const [name, attribute] of [['POSITION', 'position'], ['NORMAL', 'normal']]) {
                primitive.setAttribute(name, doc.createAccessor().setType('VEC3').setBuffer(buffer)
                    .setArray(new Float32Array(geometry.getAttribute(attribute).array)));
            }
            node.setMesh(doc.createMesh(object.name).addPrimitive(primitive));
        }
        for (const child of object.children) node.addChild(convert(child));
        return node;
    };
    scene.addChild(convert(root));
    return new NodeIO().writeBinary(doc).then((bytes) => fs.writeFile(file, bytes));
}

// ---------------------------------------------------------------- shapes

const mesh = (name, geometry, color) => {
    const m = new THREE.Mesh(geometry, null);
    m.name = name;
    m.userData.color = color;
    return m;
};
const box = (name, [w, h, d], color, at = [0, 0, 0], rotation = [0, 0, 0]) => {
    const m = mesh(name, new THREE.BoxGeometry(w, h, d), color);
    m.position.set(...at);
    m.rotation.set(...rotation);
    return m;
};
/** A tube from a to b. */
const tube = (name, a, b, radius, color, segments = 10) => {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const m = mesh(name, new THREE.CylinderGeometry(radius, radius, from.distanceTo(to), segments), color);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    return m;
};
/** Several meshes as one (same colour). */
const merged = (name, color, meshes) => {
    const geometries = meshes.map((m) => {
        m.updateMatrix();
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.deleteAttribute('uv');
        return g.applyMatrix4(m.matrix);
    });
    const positions = geometries.flatMap((g) => [...g.getAttribute('position').array]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    return mesh(name, geometry, color);
};

/** A dirt-bike wheel round its x axis: knobby tyre, gold rim, hub, eight spokes (so the spin shows). */
function wheel(name, radius) {
    const group = new THREE.Group();
    group.name = name;
    const tubeRadius = radius * 0.22;
    const tyre = mesh(`${name}_Tyre`, new THREE.TorusGeometry(radius - tubeRadius, tubeRadius, 10, 28).rotateY(Math.PI / 2), 'rubber');
    // (Knobs round the tread.)
    const knobs = [];
    for (let i = 0; i < 18; i++) {
        const angle = (i / 18) * Math.PI * 2;
        knobs.push(box('knob', [tubeRadius * 1.5, 0.03, 0.05], 'rubber', [0, Math.sin(angle) * radius, Math.cos(angle) * radius], [-angle, 0, 0]));
    }
    const rim = mesh(`${name}_Rim`, new THREE.TorusGeometry(radius - tubeRadius * 1.9, 0.016, 6, 28).rotateY(Math.PI / 2), 'gold');
    const spokes = [];
    for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const r = radius - tubeRadius * 1.9;
        spokes.push(tube('spoke', [0, 0, 0], [0, Math.sin(angle) * r, Math.cos(angle) * r], 0.007, 'metal', 5));
    }
    const hub = mesh(`${name}_Hub`, new THREE.CylinderGeometry(0.05, 0.05, 0.13, 12).rotateZ(Math.PI / 2), 'metal');
    group.add(tyre, merged(`${name}_Knobs`, 'rubber', knobs), rim, merged(`${name}_Spokes`, 'metal', spokes), hub);
    return group;
}

// ---------------------------------------------------------------- the stunt bike

function stuntBike() {
    const bike = new THREE.Group();
    bike.name = 'StuntBike';
    const R = 0.34;
    const head = new THREE.Vector3(0, 0.98, 0.46);
    const frontAxle = new THREE.Vector3(0, R, 0.74);
    const swingPivot = new THREE.Vector3(0, 0.44, -0.16);
    const rearAxle = new THREE.Vector3(0, R, -0.72);

    // The body (it stays, or flies off as one in a crash).
    const body = new THREE.Group();
    body.name = 'Body';
    body.add(
        merged('Part_Frame', 'dark', [
            tube('t', head.toArray(), [0, 0.56, 0.22], 0.03, 'dark'),
            tube('t', head.toArray(), [0, 0.9, -0.1], 0.028, 'dark'),
            tube('t', [0, 0.9, -0.1], [0, 0.5, -0.14], 0.028, 'dark'),
            tube('t', [0, 0.9, -0.1], [0, 0.88, -0.6], 0.022, 'dark'),
            tube('t', [0, 0.5, -0.14], [0, 0.86, -0.55], 0.02, 'dark'),
            tube('t', [0, 1.02, 0.46].map((v, i) => i === 2 ? 0.48 : v), [0, 0.92, 0.43], 0.045, 'dark'),
        ]),
        merged('Part_Engine', 'dark', [
            box('e', [0.26, 0.3, 0.34], 'dark', [0, 0.5, 0.04]),
            box('e', [0.2, 0.16, 0.2], 'dark', [0, 0.7, 0.1], [0.3, 0, 0]),
            mesh('e', new THREE.CylinderGeometry(0.09, 0.09, 0.3, 14).rotateZ(Math.PI / 2).translate(0, 0.42, -0.06), 'dark'),
        ]),
        box('Part_Tank', [0.34, 0.2, 0.42], 'red', [0, 0.88, 0.18], [0.12, 0, 0]),
        box('Part_Seat', [0.26, 0.07, 0.66], 'black', [0, 0.93, -0.24], [-0.04, 0, 0]),
        merged('Part_SidePanels', 'white', [
            box('p', [0.03, 0.2, 0.36], 'white', [0.15, 0.8, -0.28]),
            box('p', [0.03, 0.2, 0.36], 'white', [-0.15, 0.8, -0.28]),
        ]),
        box('Part_RearFender', [0.2, 0.025, 0.56], 'red', [0, 0.96, -0.72], [-0.22, 0, 0]),
        merged('Part_Exhaust', 'metal', [
            tube('x', [-0.1, 0.6, 0.12], [-0.16, 0.62, -0.1], 0.03, 'metal'),
            tube('x', [-0.16, 0.62, -0.1], [-0.18, 0.84, -0.45], 0.03, 'metal'),
            tube('x', [-0.18, 0.84, -0.42], [-0.19, 0.9, -0.7], 0.055, 'metal', 14),
        ]),
        merged('Part_Pegs', 'metal', [
            tube('g', [0.12, 0.42, -0.08], [0.24, 0.42, -0.08], 0.018, 'metal'),
            tube('g', [-0.12, 0.42, -0.08], [-0.24, 0.42, -0.08], 0.018, 'metal'),
        ]),
    );
    bike.add(body);

    // The steering head: raked so its -y runs down the fork to the front axle.
    const fork = frontAxle.clone().sub(head);
    const forkLength = fork.length();
    const steer = new THREE.Group();
    steer.name = 'SteerPivot';
    steer.position.copy(head);
    steer.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), fork.clone().normalize());
    const upperLength = 0.36;
    steer.add(
        merged('Part_ForkUpper', 'metal', [
            tube('f', [0.1, 0.06, 0], [0.1, -upperLength, 0], 0.024, 'metal'),
            tube('f', [-0.1, 0.06, 0], [-0.1, -upperLength, 0], 0.024, 'metal'),
        ]),
        box('Part_Clamp', [0.28, 0.05, 0.09], 'dark', [0, 0.03, 0]),
        merged('Part_Handlebar', 'black', [
            tube('h', [-0.36, 0.17, -0.04], [0.36, 0.17, -0.04], 0.015, 'black'),
            tube('h', [0.04, 0.05, 0], [0.04, 0.17, -0.04], 0.018, 'black'),
            tube('h', [-0.04, 0.05, 0], [-0.04, 0.17, -0.04], 0.018, 'black'),
            tube('h', [0.3, 0.17, -0.04], [0.4, 0.17, -0.04], 0.022, 'black'),
            tube('h', [-0.3, 0.17, -0.04], [-0.4, 0.17, -0.04], 0.022, 'black'),
        ]),
        box('Part_NumberPlate', [0.24, 0.22, 0.025], 'white', [0, -0.08, 0.1], [0.1, 0, 0]),
    );
    const slider = new THREE.Group();
    slider.name = 'ForkSlider';
    slider.position.set(0, -upperLength, 0);
    const lowerLength = forkLength - upperLength;
    // The front wheel's fender, flat over the wheel (the fork's rake taken off).
    const fender = box('Part_FrontFender', [0.17, 0.025, 0.46], 'red', [0, -lowerLength + R + 0.06, 0.03]);
    fender.quaternion.copy(steer.quaternion).invert();
    const front = wheel('WheelFront', R);
    front.position.set(0, -lowerLength, 0);
    front.quaternion.copy(steer.quaternion).invert();
    slider.add(
        merged('Part_ForkLower', 'gold', [
            tube('l', [0.1, 0.06, 0], [0.1, -lowerLength, 0], 0.036, 'gold'),
            tube('l', [-0.1, 0.06, 0], [-0.1, -lowerLength, 0], 0.036, 'gold'),
        ]),
        fender, front,
    );
    steer.add(slider);
    bike.add(steer);

    // The swingarm, pivoting at the engine, the back wheel at its end.
    const swing = new THREE.Group();
    swing.name = 'Swingarm';
    swing.position.copy(swingPivot);
    const toAxle = rearAxle.clone().sub(swingPivot);
    swing.add(merged('Part_Arm', 'metal', [
        tube('a', [0.12, 0, 0], [0.12, toAxle.y, toAxle.z], 0.03, 'metal'),
        tube('a', [-0.12, 0, 0], [-0.12, toAxle.y, toAxle.z], 0.03, 'metal'),
        tube('a', [0.12, 0, 0], [-0.12, 0, 0], 0.03, 'metal'),
    ]));
    const back = wheel('WheelBack', R);
    back.position.copy(toAxle);
    swing.add(back);
    bike.add(swing);

    // (What the rider setup starts from: the grips, in the bike's frame.)
    bike.updateMatrixWorld(true);
    const grip = new THREE.Vector3(0.35, 0.17, -0.04).applyMatrix4(steer.matrixWorld);
    const size = new THREE.Box3().setFromObject(bike).getSize(new THREE.Vector3());
    console.log(`stunt-bike: ${size.toArray().map((v) => v.toFixed(3)).join(' x ')} m; left grip ${grip.toArray().map((v) => v.toFixed(3)).join(', ')}`);
    return bike;
}

await fs.mkdir(OUT, { recursive: true });
await writeGlb(stuntBike(), path.join(OUT, 'stunt-bike.glb'));
console.log('wrote', path.relative(process.cwd(), path.join(OUT, 'stunt-bike.glb')));
