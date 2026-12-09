// DoorLook.ts: what a way out's door looks like (Wing.exitDoor's block: a box filling the doorway, floor to the walls'
// top). Its two big faces get a picture: a wooden double door DOOR_HEIGHT high at the bottom (frame, planks, iron bands,
// ring handles), the wall's colour over it with a beam across the top of the door. A locked one (every fifth room's
// corridor, till a key or an ad opens it) has chains crossed over it and a big gold padlock in its middle. The box's
// other faces are plain wood. Drawn once per size and kind (a canvas), shared after.

import * as THREE from 'three';

/** How high the door itself is (m); the rest of the doorway, up to the wall's top, is wall. */
export const DOOR_HEIGHT = 4.2;

/** Pixels per metre across. */
const PX = 64;

const WOOD = { frame: '#5b3a1f', dark: '#7a4b26', light: '#9a6233', line: '#4a2d16', beam: '#6b4423' };
const IRON = { band: '#3b3f47', rivet: '#8d939c' };
const GOLD = { body: '#f2b62a', dark: '#a8730f', shine: '#ffe58a' };

const textures = new Map<string, THREE.CanvasTexture>();
const sides = new Map<string, THREE.MeshStandardMaterial>();

function picture(width: number, height: number, locked: boolean, wall: string): THREE.CanvasTexture {
    const key = `${locked}|${width.toFixed(2)}|${height.toFixed(2)}|${wall}`;
    const found = textures.get(key);
    if (found) return found;
    const w = Math.max(64, Math.round(width * PX));
    const h = Math.max(64, Math.round(height * PX));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d')!;
    // (The wall over the door.)
    g.fillStyle = wall;
    g.fillRect(0, 0, w, h);
    const doorH = Math.min(h, Math.round(Math.min(DOOR_HEIGHT, height) * PX));
    const top = h - doorH;
    const frame = Math.max(6, Math.round(w * 0.06));
    // (The beam over it and the frame round it.)
    if (top > 0) {
        g.fillStyle = WOOD.beam;
        g.fillRect(0, Math.max(0, top - frame * 1.4), w, frame * 1.4);
    }
    g.fillStyle = WOOD.frame;
    g.fillRect(0, top, w, doorH);
    // (Two leaves, planks down each.)
    const inner = { x: frame, y: top + frame, w: w - frame * 2, h: doorH - frame };
    const leaf = inner.w / 2;
    for (let side = 0; side < 2; side++) {
        const x0 = inner.x + side * leaf;
        const planks = 4;
        const pw = leaf / planks;
        for (let p = 0; p < planks; p++) {
            g.fillStyle = (p + side) % 2 ? WOOD.light : WOOD.dark;
            g.fillRect(x0 + p * pw, inner.y, pw, inner.h);
            g.fillStyle = WOOD.line;
            g.fillRect(x0 + p * pw, inner.y, Math.max(1, pw * 0.06), inner.h);
        }
        // (The leaves' meeting line.)
        g.fillStyle = WOOD.frame;
        g.fillRect(inner.x + leaf - 2, inner.y, 4, inner.h);
    }
    // (Iron bands across, with rivets.)
    const band = Math.max(5, Math.round(doorH * 0.035));
    for (const at of [0.22, 0.78]) {
        const y = inner.y + inner.h * at - band / 2;
        g.fillStyle = IRON.band;
        g.fillRect(inner.x, y, inner.w, band);
        g.fillStyle = IRON.rivet;
        for (let r = 0; r < 8; r++) {
            g.beginPath();
            g.arc(inner.x + inner.w * (r + 0.5) / 8, y + band / 2, band * 0.28, 0, Math.PI * 2);
            g.fill();
        }
    }
    // (Ring handles by the middle.)
    const ring = Math.max(5, inner.w * 0.035);
    g.strokeStyle = IRON.rivet;
    g.lineWidth = Math.max(2, ring * 0.35);
    for (const dx of [-1, 1]) {
        g.beginPath();
        g.arc(inner.x + leaf + dx * ring * 2.2, inner.y + inner.h * 0.5, ring, 0, Math.PI * 2);
        g.stroke();
    }
    if (locked) {
        // (Chains crossed over both leaves.)
        const link = Math.max(6, inner.w * 0.04);
        g.lineWidth = Math.max(3, link * 0.35);
        g.strokeStyle = '#c9ccd2';
        const chain = (x0: number, y0: number, x1: number, y1: number) => {
            const length = Math.hypot(x1 - x0, y1 - y0), steps = Math.floor(length / (link * 1.3));
            const angle = Math.atan2(y1 - y0, x1 - x0);
            for (let i = 0; i <= steps; i++) {
                const t = i / Math.max(1, steps);
                g.save();
                g.translate(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
                g.rotate(angle + (i % 2 ? Math.PI / 2 : 0));
                g.beginPath();
                g.ellipse(0, 0, link * 0.7, link * 0.4, 0, 0, Math.PI * 2);
                g.stroke();
                g.restore();
            }
        };
        chain(inner.x + 4, inner.y + inner.h * 0.15, inner.x + inner.w - 4, inner.y + inner.h * 0.85);
        chain(inner.x + inner.w - 4, inner.y + inner.h * 0.15, inner.x + 4, inner.y + inner.h * 0.85);
        // (The padlock, big, in the middle.)
        const size = inner.w * 0.26, cx = inner.x + inner.w / 2, cy = inner.y + inner.h * 0.52;
        g.lineWidth = size * 0.14;
        g.strokeStyle = '#d7dbe2';
        g.beginPath();
        g.arc(cx, cy - size * 0.35, size * 0.32, Math.PI, 0);
        g.stroke();
        g.fillStyle = GOLD.dark;
        g.fillRect(cx - size * 0.5, cy - size * 0.35, size, size * 0.85);
        g.fillStyle = GOLD.body;
        g.fillRect(cx - size * 0.45, cy - size * 0.32, size * 0.9, size * 0.78);
        g.fillStyle = GOLD.shine;
        g.fillRect(cx - size * 0.4, cy - size * 0.28, size * 0.12, size * 0.6);
        g.fillStyle = '#2a1a05';
        g.beginPath();
        g.arc(cx, cy + size * 0.02, size * 0.1, 0, Math.PI * 2);
        g.fill();
        g.fillRect(cx - size * 0.04, cy + size * 0.02, size * 0.08, size * 0.24);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    textures.set(key, texture);
    return texture;
}

/**
 * Dresses a door block's mesh (a unit box scaled to the doorway; Parkour.block's): its two big faces the door's picture,
 * the rest plain wood. `wall`: the room's wall colour, over the door.
 */
export function dressDoor(mesh: THREE.Mesh, locked: boolean, wall: string): void {
    const { x, y, z } = mesh.scale;
    const thinX = x < z;
    const width = thinX ? z : x;
    const face = new THREE.MeshStandardMaterial({ map: picture(width, y, locked, wall), roughness: 0.85, metalness: 0 });
    let side = sides.get(wall);
    if (!side) { side = new THREE.MeshStandardMaterial({ color: WOOD.frame, roughness: 0.9 }); sides.set(wall, side); }
    // (A box's faces: +x, -x, +y, -y, +z, -z.)
    mesh.material = thinX ? [face, face, side, side, side, side] : [side, side, side, side, face, face];
}
