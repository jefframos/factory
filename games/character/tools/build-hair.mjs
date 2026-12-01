import { Document, NodeIO } from '@gltf-transform/core';
import { weld } from '@gltf-transform/functions';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(GAME, 'hairs');
const OUTPUT = path.join(GAME, 'packs/block/assets/hair');
const files = (await fs.readdir(SOURCE, { recursive: true })).sort();
const headProfile = JSON.parse(await fs.readFile(path.join(GAME, 'packs/block/head-profile.json'), 'utf8'));
const textures = new Map();
for (const file of files.filter((name) => name.endsWith('.png.meta'))) {
    const meta = await fs.readFile(path.join(SOURCE, file), 'utf8');
    const guid = meta.match(/^guid: ([a-f0-9]+)/m)?.[1];
    if (!guid) throw new Error(`Missing texture GUID: ${file}`);
    textures.set(guid, path.join(SOURCE, file.slice(0, -5)));
}

const manager = new THREE.LoadingManager();
// FBX material paths refer to the Unity author's machine; resolve the actual maps by Unity GUID below.
manager.addHandler(/.*/, { load: () => new THREE.Texture(), setPath() { return this; } });
const loader = new FBXLoader(manager);
const io = new NodeIO();
const catalog = { front: [], back: [] };
await fs.mkdir(OUTPUT, { recursive: true });

function fitted(point) {
    // Shared source-scalp frame (centimeters), not individual style bounds: tails must not shrink caps.
    const x = point.x * 0.0265;
    const z = (point.z - 0.9) * 0.0235;
    const angle = Math.atan2(z / 0.235, x / 0.265);
    const square = (Math.abs(Math.cos(angle)) ** 5 + Math.abs(Math.sin(angle)) ** 5) ** (-1 / 5);
    const result = new THREE.Vector3(x * square, (point.y - 167.5) * 0.024, z * square);
    const faceWeight = (1 - THREE.MathUtils.smoothstep(Math.abs(result.x), 0.15, 0.245))
        * THREE.MathUtils.smoothstep(result.z, 0.13, 0.21);
    if (result.y < 0.24) {
        // Compress only the central fringe into the forehead; side locks and long backs keep their length.
        const forehead = 0.17 + 0.07 * Math.exp((result.y - 0.24) / 0.14);
        result.y = THREE.MathUtils.lerp(result.y, forehead, faceWeight);
    }
    if (result.y >= -0.24 && result.y <= 0.24) {
        const upper = headProfile.findIndex(([y]) => y >= result.y);
        const a = headProfile[Math.max(0, upper - 1)];
        const b = headProfile[upper];
        const t = a === b ? 0 : (result.y - a[0]) / (b[0] - a[0]);
        const width = THREE.MathUtils.lerp(a[1], b[1], t) + 0.008;
        const depth = THREE.MathUtils.lerp(a[2], b[2], t) + 0.008;
        const radius = (Math.abs(result.x / width) ** 5 + Math.abs(result.z / depth) ** 5) ** 0.2;
        if (radius > 0 && radius < 1) {
            result.x /= radius;
            result.z /= radius;
        }
    }
    result.y -= 0.24;
    return result;
}

async function materialFor(document, file, meshName) {
    const folder = path.dirname(file);
    const materials = (await fs.readdir(folder)).filter((name) => name.endsWith('.mat'));
    const matching = materials.filter((name) => name.toLowerCase().includes(meshName.toLowerCase()));
    const selected = matching.length === 1 ? matching[0] : materials.length === 1 ? materials[0] : null;
    if (!selected) throw new Error(`Cannot resolve Unity material for ${meshName}`);
    const text = await fs.readFile(path.join(folder, selected), 'utf8');
    function texturePath(slot, required) {
        const guid = text.match(new RegExp(`- ${slot}:\\s+m_Texture: \\{fileID: \\d+, guid: ([a-f0-9]+)`))?.[1];
        if (!guid && !required) return null;
        const result = textures.get(guid);
        if (!result && !required) {
            console.warn(`${selected}: ${slot} GUID ${guid} is absent from the source package; exporting without that optional map.`);
            return null;
        }
        if (!result) throw new Error(`Missing ${slot} texture for ${selected}: ${guid}`);
        return result;
    }
    const diffuse = texturePath('_Diffuse', true);
    const { data, info } = await sharp(diffuse).resize({ width: 1024, withoutEnlargement: true })
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const gray = Buffer.alloc(info.width * info.height);
    for (let i = 0; i < gray.length; i++) {
        // The RGB atlas encodes Unity tint regions plus strand shading, not literal red/green hair.
        gray[i] = Math.max(data[i * info.channels], data[i * info.channels + 1], data[i * info.channels + 2]);
    }
    const image = await sharp(gray, { raw: { width: info.width, height: info.height, channels: 1 } }).png().toBuffer();
    const material = document.createMaterial('hair').setBaseColorFactor([1, 1, 1, 1])
        .setMetallicFactor(0).setRoughnessFactor(0.78).setDoubleSided(true)
        .setBaseColorTexture(document.createTexture('strand-shading').setMimeType('image/png').setImage(image));
    const normal = texturePath('_Normal', false);
    if (normal) {
        const image = await sharp(normal).resize({ width: 1024, withoutEnlargement: true }).png().toBuffer();
        material.setNormalTexture(document.createTexture('strand-normal').setMimeType('image/png').setImage(image))
            .setNormalScale(0.65);
    }
    return material;
}

for (const relative of files.filter((name) => /\.fbx$/i.test(name))) {
    const file = path.join(SOURCE, relative);
    const name = path.basename(file, path.extname(file));
    const part = /^HairFront_/i.test(name) ? 'front' : /^HairBack_/i.test(name) ? 'back' : null;
    if (!part) throw new Error(`Unknown hair section: ${name}`);
    const bytes = await fs.readFile(file);
    const source = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    source.updateMatrixWorld(true);
    const document = new Document();
    const buffer = document.createBuffer();
    const scene = document.createScene(name);
    const mesh = document.createMesh(name);
    const material = await materialFor(document, file, name);
    const meshes = [];
    source.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
    if (!meshes.length) throw new Error(`No meshes in ${relative}`);
    for (const object of meshes) {
        const geometry = object.geometry.clone();
        const positions = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        if (!normals || !geometry.getAttribute('uv')) throw new Error(`Missing normals/UVs: ${relative}`);
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld);
        for (let i = 0; i < positions.count; i++) {
            const point = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
            const normal = new THREE.Vector3().fromBufferAttribute(normals, i).applyMatrix3(normalMatrix).normalize();
            const axis = Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
            const tangent = axis.cross(normal).normalize();
            const bitangent = normal.clone().cross(tangent);
            const position = fitted(point);
            // Transform the original smooth normals through the nonlinear rounded-box head fit.
            const a = fitted(point.clone().addScaledVector(tangent, 0.001)).sub(position);
            const b = fitted(point.clone().addScaledVector(bitangent, 0.001)).sub(position);
            normal.crossVectors(a, b).normalize();
            positions.setXYZ(i, position.x, position.y, position.z);
            normals.setXYZ(i, normal.x, normal.y, normal.z);
        }
        const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
        const uv = geometry.getAttribute('uv').clone();
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
        const primitive = document.createPrimitive().setMaterial(material)
            .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions.array)))
            .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals.array)))
            .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv.array)));
        if (geometry.index) primitive.setIndices(accessor('SCALAR', new Uint32Array(geometry.index.array)));
        mesh.addPrimitive(primitive);
        geometry.dispose();
    }
    scene.addChild(document.createNode(name).setMesh(mesh));
    await document.transform(weld());
    await io.write(path.join(OUTPUT, `${name}.glb`), document);
    const label = name.replace(/^Hair(?:Front|Back)_/i, '').replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace('Streight', 'Straight').replace('Sweapt', 'Swept').replace('Fohawk', 'Fauxhawk');
    catalog[part].push({ value: name, label });
    console.log(`Converted ${name}`);
}
await fs.writeFile(path.join(OUTPUT, 'catalog.json'), `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Built ${catalog.front.length} front and ${catalog.back.length} back sections.`);
