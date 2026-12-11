// WarningStripe.ts: a block's warning stripe (its `warning`: which edge of its top): yellow and black hazard bands
// across that edge, flat on the top, `warningDepth` m in from the edge (a jump's take-off: jump here). One mesh, drawn
// by the game (LevelBuilder) and the level editor (web/public/editor.js imports this file as it is).
//
// Sides as the road grid's (core/roads/RoadGrid): n is -Z, e +X, s +Z, w -X.

import * as THREE from 'three';
import type { LevelBlock, WarningSide } from './LevelTypes';

export const WARNING_SIDES: readonly WarningSide[] = ['n', 'e', 's', 'w'];
export const WARNING_DEPTH = 1.2;
/** Over the top (m): no z-fighting with it. */
const LIFT = 0.012;

let material: THREE.MeshStandardMaterial | undefined;

/** The bands (shared by every stripe: never disposed, one small texture). */
function stripeMaterial(): THREE.MeshStandardMaterial {
    if (material) return material;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ffd23f';
    context.fillRect(0, 0, 64, 64);
    context.fillStyle = '#1d1f2b';
    // (Two diagonal bands a tile: seamless left to right.)
    for (const offset of [-64, 0, 64]) {
        context.beginPath();
        context.moveTo(offset, 64);
        context.lineTo(offset + 32, 64);
        context.lineTo(offset + 64, 0);
        context.lineTo(offset + 32, 0);
        context.closePath();
        context.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return material;
}

/** The stripe on a block with a `warning` (else undefined): its own geometry (dispose it), the shared material. */
export function warningStripe(block: LevelBlock): THREE.Mesh | undefined {
    const side = block.warning;
    if (!side || !WARNING_SIDES.includes(side)) return undefined;
    // (A rounded block's top is flat only inside its rounding.)
    const inset = block.round ? Math.min(block.round, block.w / 2, block.d / 2, block.h / 2) : 0;
    const across = side === 'n' || side === 's';
    const length = (across ? block.w : block.d) - 2 * inset;
    const depth = Math.min(block.warningDepth ?? WARNING_DEPTH, (across ? block.d : block.w) - 2 * inset);
    if (length <= 0 || depth <= 0) return undefined;
    const geometry = new THREE.PlaneGeometry(length, depth).rotateX(-Math.PI / 2);
    // (The bands as wide as the stripe is deep, however long it is.)
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * length / depth);
    if (!across) geometry.rotateY(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, stripeMaterial());
    mesh.name = 'Warning';
    mesh.receiveShadow = true;
    const toEdge = (across ? block.d : block.w) / 2 - inset - depth / 2;
    const [dx, dz] = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] }[side];
    mesh.position.set(block.x + dx * toEdge, (block.base ?? 0) + block.h + LIFT, block.z + dz * toEdge);
    return mesh;
}
