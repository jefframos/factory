// build-shark.mjs: a stylized low-poly shark, built from primitives and written as a GLB (no textures: flat-shaded
// materials, named so a game can recolour them: skin, belly, mouth, teeth, eye).
//
//   node tools/models/build-shark.mjs
//
// Writes library3d/files/factory/models/shark.glb (the library's pack of models made here: any game can find it) and a
// copy into games/character/assets/models/shark.glb.
//
// The model: nose toward +z, about 3.1 m long, its belly at y -0.45, its back's top (the dorsal fin) at y 1.05; the
// origin in its middle. Nodes a game can move:
//   - `jaw`    the lower jaw's pivot (the back of the mouth): rotation.x + opens it (0.85 wide open);
//   - `tail`   the tail's pivot (where it joins the body): rotation.y sways it;
//   - `dorsal` the fin on its back (the one showing above the water as it swims: clone it for a fin alone);
//   - `body`   everything (a game can sway or pitch it).
// Clips: `swim` (1.2 s loop: tail and body sway), `bite` (0.6 s: jaws open wide, snap shut, chomp), `open` (the jaws
// held wide open).
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUTPUTS = [
    resolve(ROOT, 'library3d/files/factory/models/shark.glb'),
    resolve(ROOT, 'games/character/assets/models/shark.glb'),
];

// (GLTFExporter reads its Blobs with a FileReader: Node has Blobs, not FileReaders.)
globalThis.FileReader ??= class {
    readAsArrayBuffer(blob) { blob.arrayBuffer().then((buffer) => { this.result = buffer; this.onload?.({ target: this }); this.onloadend?.({ target: this }); }); }
    readAsDataURL(blob) {
        blob.arrayBuffer().then((buffer) => {
            this.result = `data:${blob.type || 'application/octet-stream'};base64,${Buffer.from(buffer).toString('base64')}`;
            this.onload?.({ target: this }); this.onloadend?.({ target: this });
        });
    }
};

const TAU = Math.PI * 2;

/** A fin's shape (side on, curved back like a shark's), along z (its front +z), its base on y 0. */
function finGeometry(height, length, thickness) {
    const shape = new THREE.Shape();
    shape.moveTo(-length * 0.5, 0);
    shape.quadraticCurveTo(-length * 0.05, height * 0.35, -length * 0.35, height);
    shape.quadraticCurveTo(length * 0.2, height * 0.55, length * 0.5, 0);
    shape.lineTo(-length * 0.5, 0);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: true, bevelThickness: thickness * 0.4, bevelSize: thickness * 0.4, bevelSegments: 1, curveSegments: 6 });
    geometry.translate(0, 0, -thickness / 2);
    geometry.rotateY(-Math.PI / 2);
    return geometry;
}

const material = (name, color, roughness, extra = {}) => Object.assign(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, flatShading: true, ...extra }), { name });
const skin = material('skin', '#6b8497', 0.55);
const belly = material('belly', '#eef3f5', 0.6);
const mouth = material('mouth', '#9c1f2e', 0.8, { side: THREE.DoubleSide });
const teeth = material('teeth', '#ffffff', 0.3);
const eye = material('eye', '#111418', 0.2);

const mesh = (name, geometry, mat) => Object.assign(new THREE.Mesh(geometry, mat), { name });

const shark = new THREE.Group();
shark.name = 'shark';
const body = new THREE.Group();
body.name = 'body';
shark.add(body);

// The body: a stretched ball, its back and its belly two halves.
const back = mesh('back', new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI * 0.55), skin);
back.scale.set(0.5, 0.52, 1.55);
const under = mesh('belly', new THREE.SphereGeometry(1, 16, 6, 0, TAU, Math.PI * 0.55, Math.PI * 0.45), belly);
under.scale.set(0.5, 0.42, 1.55);
body.add(back, under);
// The mouth's inside, seen with the jaw down.
const inside = mesh('mouth', new THREE.SphereGeometry(1, 12, 6), mouth);
inside.scale.set(0.36, 0.2, 0.42);
inside.position.set(0, -0.12, 1.05);
body.add(inside);
// Upper teeth: round the snout's underside, pointing down.
const tooth = new THREE.ConeGeometry(0.045, 0.14, 4);
for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * Math.PI * 0.85;
    const t = mesh(`tooth-upper-${i}`, tooth, teeth);
    t.position.set(Math.sin(a) * 0.37, -0.19, 1.04 + Math.cos(a) * 0.4);
    t.rotation.x = Math.PI;
    body.add(t);
}
// The lower jaw: pivoting at the back of the mouth, its teeth up.
const jaw = new THREE.Group();
jaw.name = 'jaw';
jaw.position.set(0, -0.2, 0.7);
// (A closed shape: seen from any side as it swings open; its top the tongue.)
const chin = mesh('chin', new THREE.SphereGeometry(1, 12, 8), belly);
chin.scale.set(0.34, 0.12, 0.58);
chin.position.set(0, -0.02, 0.32);
const tongue = mesh('tongue', new THREE.SphereGeometry(1, 10, 6), mouth);
tongue.scale.set(0.27, 0.07, 0.48);
tongue.position.set(0, 0.04, 0.3);
jaw.add(chin, tongue);
for (let i = 0; i < 8; i++) {
    const a = (i / 7 - 0.5) * Math.PI * 0.8;
    const t = mesh(`tooth-lower-${i}`, tooth, teeth);
    t.position.set(Math.sin(a) * 0.29, 0.1, 0.32 + Math.cos(a) * 0.5);
    jaw.add(t);
}
body.add(jaw);
for (const [side, name] of [[-1, 'right'], [1, 'left']]) {
    const e = mesh(`eye-${name}`, new THREE.SphereGeometry(0.06, 8, 6), eye);
    e.position.set(side * 0.33, 0.12, 0.98);
    body.add(e);
    for (let g = 0; g < 3; g++) {
        const gill = mesh(`gill-${name}-${g}`, new THREE.BoxGeometry(0.02, 0.22, 0.03), eye);
        gill.position.set(side * 0.47, 0.02, 0.45 - g * 0.12);
        gill.rotation.z = side * 0.25;
        body.add(gill);
    }
    const pectoral = mesh(`pectoral-${name}`, finGeometry(0.55, 0.45, 0.05), skin);
    pectoral.position.set(side * 0.35, -0.2, 0.35);
    pectoral.rotation.set(0, 0, side * -2.1);
    body.add(pectoral);
}
const dorsal = mesh('dorsal', finGeometry(0.62, 0.7, 0.06), skin);
dorsal.position.set(0, 0.42, 0.1);
body.add(dorsal);
// The tail: its pivot where it joins the body; an upper and a lower lobe.
const tail = new THREE.Group();
tail.name = 'tail';
tail.position.set(0, 0, -1.3);
const tailUp = mesh('tail-upper', finGeometry(0.75, 0.45, 0.06), skin);
tailUp.position.set(0, 0.05, -0.15);
tailUp.rotation.x = -0.55;
const tailDown = mesh('tail-lower', finGeometry(0.45, 0.35, 0.06), skin);
tailDown.position.set(0, -0.05, -0.15);
tailDown.rotation.x = Math.PI + 0.6;
tail.add(tailUp, tailDown);
body.add(tail);

// Clips: quaternion tracks on the named nodes.
const q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)).toArray();
const track = (node, times, rotations) => new THREE.QuaternionKeyframeTrack(`${node}.quaternion`, times, rotations.flat());
const swimTimes = [0, 0.3, 0.6, 0.9, 1.2];
const swim = new THREE.AnimationClip('swim', 1.2, [
    track('tail', swimTimes, [q(0, 0, 0), q(0, 0.45, 0), q(0, 0, 0), q(0, -0.45, 0), q(0, 0, 0)]),
    track('body', swimTimes, [q(0, 0, 0), q(0, -0.07, 0), q(0, 0, 0), q(0, 0.07, 0), q(0, 0, 0)]),
]);
const bite = new THREE.AnimationClip('bite', 0.6, [
    track('jaw', [0, 0.25, 0.32, 0.42, 0.5, 0.6], [q(0, 0, 0), q(0.85, 0, 0), q(0, 0, 0), q(0.3, 0, 0), q(0, 0, 0), q(0, 0, 0)]),
    track('tail', [0, 0.15, 0.3, 0.45, 0.6], [q(0, 0, 0), q(0, 0.5, 0), q(0, -0.5, 0), q(0, 0.3, 0), q(0, 0, 0)]),
]);
const open = new THREE.AnimationClip('open', 0.1, [track('jaw', [0, 0.1], [q(0.85, 0, 0), q(0.85, 0, 0)])]);

shark.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(shark);
const glb = await new GLTFExporter().parseAsync(shark, { binary: true, animations: [swim, bite, open] });
for (const output of OUTPUTS) {
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, Buffer.from(glb));
    console.log(`${output} (${(glb.byteLength / 1024).toFixed(1)} KB)`);
}
const size = box.getSize(new THREE.Vector3());
console.log(`size ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)} m; y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)}`);
