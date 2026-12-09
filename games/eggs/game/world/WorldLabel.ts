// WorldLabel.ts: words floating in the world over the thing they're about ("Egg Ready!" over a ready egg; a new animal's
// rarity, name and coins a second over it), the way these games say things: the game's rounded font, white or coloured,
// a thick dark outline, no plate. A camera-facing sprite; lines stacked and centred, an icon left of a line if given.

import * as THREE from 'three';
import type { SignIcon } from './World';

export interface LabelLine { text: string; color?: string; size?: number; icon?: SignIcon }

const FONT = (size: number) => `${size}px CharacterWardrobe, Arial Black, sans-serif`;

/** A label `height` m tall (all its lines), its width from its words. Its texture is its own (dispose with disposeLabel). */
export function worldLabel(lines: LabelLine[], height: number): THREE.Sprite {
    const measure = document.createElement('canvas').getContext('2d')!;
    const pad = 16, gap = 0.06;
    const widths = lines.map(line => {
        const size = line.size ?? 64;
        measure.font = FONT(size);
        return measure.measureText(line.text).width + (line.icon ? size * 1.1 : 0);
    });
    const total = lines.reduce((sum, line) => sum + (line.size ?? 64) * (1 + gap), 0);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(Math.max(...widths) + pad * 2 + 24);
    canvas.height = Math.ceil(total + pad * 2);
    const g = canvas.getContext('2d')!;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    let y = pad;
    lines.forEach((line, i) => {
        const size = line.size ?? 64;
        const middle = y + size * (1 + gap) / 2;
        const left = (canvas.width - widths[i]) / 2;
        let x = left;
        if (line.icon) {
            const { image, x: ix, y: iy, w, h } = line.icon;
            const ih = size * 0.95, iw = ih * w / h;
            g.drawImage(image, ix, iy, w, h, x, middle - ih / 2, iw, ih);
            x += size * 1.1;
        }
        g.font = FONT(size);
        g.textAlign = 'left';
        g.lineWidth = size / 4.5;
        g.strokeStyle = '#17120e';
        g.strokeText(line.text, x, middle + size * 0.04);
        g.fillStyle = line.color ?? '#ffffff';
        g.fillText(line.text, x, middle + size * 0.04);
        y += size * (1 + gap);
    });
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
    sprite.scale.set(height * canvas.width / canvas.height, height, 1);
    sprite.renderOrder = 3;
    return sprite;
}

export function disposeLabel(sprite: THREE.Sprite): void {
    sprite.removeFromParent();
    sprite.material.map?.dispose();
    sprite.material.dispose();
}
