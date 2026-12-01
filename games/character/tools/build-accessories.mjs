import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PACK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../packs/block');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const name of ['Hairstyle_male_010', 'Hairstyle_male_012', 'Glasses_004', 'Glasses_006']) {
    const document = await io.read(path.join(PACK, 'source/accessories', `${name}.glb`));
    const root = document.getRoot();
    const nodes = root.listNodes().filter((node) => node.getMesh());
    const scene = root.listScenes()[0];
    for (const child of scene.listChildren()) scene.removeChild(child);
    const hair = name.startsWith('Hairstyle');
    for (const node of nodes) {
        node.setSkin(null);
        scene.addChild(node);
        for (const primitive of node.getMesh().listPrimitives()) {
            primitive.setAttribute('JOINTS_0', null).setAttribute('WEIGHTS_0', null);
            const positions = primitive.getAttribute('POSITION');
            const values = positions.getArray();
            for (let i = 0; i < values.length; i += 3) {
                if (hair) {
                    values[i] *= 1.93;
                    values[i + 1] = (values[i + 1] - 1.65) * 1.25 - 0.14;
                    values[i + 2] *= 1.65;
                } else {
                    values[i] *= 2.12;
                    values[i + 1] = (values[i + 1] - 1.655) * 1.15 + 0.038;
                    values[i + 2] = (values[i + 2] - 0.15) * 1.5 + 0.012;
                }
            }
            const material = document.createMaterial(hair ? 'hair' : primitive.getMaterial()?.getName() === 'Glass' ? 'lens' : 'frame')
                .setBaseColorFactor(hair ? [0.07, 0.035, 0.02, 1] : [0.025, 0.03, 0.04, 1])
                .setRoughnessFactor(0.65);
            if (material.getName() === 'lens') material.setBaseColorFactor([0.06, 0.12, 0.17, 0.45]).setAlphaMode('BLEND');
            primitive.setMaterial(material);
        }
    }
    for (const animation of root.listAnimations()) animation.dispose();
    await document.transform(prune());
    await io.write(path.join(PACK, 'assets/accessories', `${name}.glb`), document);
    console.log(`Adapted ${name}`);
}
