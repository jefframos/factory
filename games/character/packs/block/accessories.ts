import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { loader, requiredAsset } from '../runtime';
import type { CharacterLook } from '../types';
import { addHair } from './hair';
import { colorHair } from './hair-colors';
import { STUDIO_EYE_LINE } from '../face-layout';

function socket(model: THREE.Object3D, name: string): THREE.Object3D {
    const found = model.getObjectByName(name);
    if (!found) throw new Error(`Studio Humanoid is missing ${name}`);
    return found;
}

function solid(color: string, metalness = 0): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness: metalness ? 0.3 : 0.75, metalness });
}

function rounded(size: [number, number, number], material: THREE.Material): THREE.Mesh {
    return new THREE.Mesh(new RoundedBoxGeometry(...size, 3, Math.min(...size) * 0.25), material);
}

export async function addAccessories(model: THREE.Object3D, look: Readonly<CharacterLook>, assets: Record<string, string>): Promise<void> {
    for (const style of [look.hair, look.hairBack]) {
        if (style !== 'none') {
            await addHair(socket(model, 'HairSocket'), style, look.hairColor, assets, Number(look.hairScale ?? '1.035'));
        }
        colorHair(socket(model, 'HairSocket'), look.hairColor, look.hairColorTip ?? look.hairColor);
    }
    if (look.glasses !== 'none') {
        const file = look.glasses === 'frames' ? 'Glasses_004' : 'Glasses_006';
        const glasses = (await loader.loadAsync(requiredAsset(assets, `/accessories/${file}.glb`))).scene;
        glasses.name = 'Glasses';
        // Lens/frame centers measured in the adapted accessory GLBs.
        glasses.position.y = STUDIO_EYE_LINE - (look.glasses === 'frames' ? 0.0415123 : 0.0350917);
        socket(model, 'FaceSocket').add(glasses);
        glasses.traverse((object) => {
            if (!(object instanceof THREE.Mesh)) return;
            for (const material of [object.material].flat()) {
                if (material instanceof THREE.MeshStandardMaterial && material.name === 'frame') material.color.set(look.accessoryColor);
            }
        });
    }
    if (look.watch !== 'none') {
        const watch = new THREE.Group();
        watch.name = 'Watch';
        const hand = socket(model, 'LeftHand');
        const forearm = socket(model, 'LeftForeArm');
        model.updateMatrixWorld(true);
        const wrist = hand.getWorldPosition(new THREE.Vector3());
        const elbow = forearm.getWorldPosition(new THREE.Vector3());
        const along = wrist.clone().sub(elbow).normalize();
        const finger = socket(model, 'LeftHandMiddle1').getWorldPosition(new THREE.Vector3()).sub(wrist).normalize();
        const thumb = socket(model, 'LeftHandThumb1').getWorldPosition(new THREE.Vector3()).sub(wrist).projectOnPlane(finger).normalize();
        const palmNormal = thumb.clone().cross(finger.clone().negate()).normalize();
        const across = thumb.clone().negate().projectOnPlane(along).normalize();
        const front = across.clone().cross(along).normalize();
        // The back of the hand is opposite the direction the simplified fingers curl.
        const back = palmNormal.clone().negate().projectOnPlane(along).normalize();
        const center = wrist.clone().lerp(elbow, 0.22);
        const frame = new THREE.Matrix4().makeBasis(across, along, front).setPosition(center);
        forearm.add(watch);
        new THREE.Matrix4().copy(forearm.matrixWorld).invert().multiply(frame)
            .decompose(watch.position, watch.quaternion, watch.scale);

        const bandPositions: number[] = [];
        const bandIndices: number[] = [];
        const sides = 64;
        // Closed rounded-square strap, with an inner opening sized outside the actual wrist mesh.
        const loops = [
            { y: -0.023, width: 0.107, depth: 0.107 }, { y: 0.023, width: 0.107, depth: 0.107 },
            { y: 0.023, width: 0.1, depth: 0.1 }, { y: -0.023, width: 0.1, depth: 0.1 },
        ];
        for (const loop of loops) {
            for (let i = 0; i < sides; i++) {
                const theta = i / sides * Math.PI * 2;
                bandPositions.push(
                    Math.sign(Math.cos(theta)) * Math.abs(Math.cos(theta)) ** (2 / 3.7) * loop.width,
                    loop.y,
                    Math.sign(Math.sin(theta)) * Math.abs(Math.sin(theta)) ** (2 / 3.7) * loop.depth,
                );
            }
        }
        for (let loop = 0; loop < loops.length; loop++) {
            for (let i = 0; i < sides; i++) {
                const a = loop * sides + i;
                const b = (loop + 1) % loops.length * sides + i;
                const c = (loop + 1) % loops.length * sides + (i + 1) % sides;
                const d = loop * sides + (i + 1) % sides;
                bandIndices.push(a, b, c, a, c, d);
            }
        }
        const strapGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(bandPositions, 3)).setIndex(bandIndices);
        strapGeometry.computeVertexNormals();
        const strap = new THREE.Mesh(strapGeometry, solid(look.accessoryColor));
        watch.add(strap);
        const dialRoot = new THREE.Group();
        dialRoot.name = 'WatchDial';
        const localBack = new THREE.Vector3(back.dot(across), 0, back.dot(front)).normalize();
        const radius = 0.107 / (Math.abs(localBack.x) ** 3.7 + Math.abs(localBack.z) ** 3.7) ** (1 / 3.7);
        dialRoot.position.copy(localBack).multiplyScalar(radius + 0.012);
        dialRoot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localBack);
        watch.add(dialRoot);
        const bezelMaterial = solid('#c3cbd2', 0.8);
        const dial = look.watch === 'round'
            ? new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.018, 32), bezelMaterial)
            : rounded([0.083, 0.075, 0.018], bezelMaterial);
        dial.rotation.x = Math.PI / 2;
        if (look.watch === 'digital') dial.rotation.x = 0;
        dialRoot.add(dial);
        const screen = look.watch === 'round'
            ? new THREE.Mesh(new THREE.CircleGeometry(0.035, 32), solid('#f1eadb'))
            : rounded([0.062, 0.054, 0.004], solid('#233d44'));
        screen.position.z = 0.011;
        dialRoot.add(screen);
        const markMaterial = solid(look.watch === 'digital' ? '#a0eac9' : '#23303c');
        const mark = rounded([0.006, 0.028, 0.003], markMaterial);
        mark.position.set(0, 0.007, 0.015);
        if (look.watch === 'digital') {
            mark.scale.set(5, 0.3, 1);
        }
        dialRoot.add(mark);
    }
}
