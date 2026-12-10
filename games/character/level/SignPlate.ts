import * as THREE from 'three';

/**
 * A floating sign: its text on a rounded navy plate with a light rim and a darker lip, the plate as wide as the text
 * (never cut). In the HUD's font (CharacterWardrobe) once it has loaded; until then a heavy fallback, redrawn after.
 */

const FONT_FAMILY = 'CharacterWardrobe, "Arial Black", system-ui, sans-serif';
/** Canvas pixels: the text's size, the plate's height, the padding round the plate (its shadow). */
const TEXT_PX = 72;
const PLATE_PX = 120;
const MARGIN = 10;
const SIDE_PAD = 44;
const MAX_WIDTH = 2048;

function draw(canvas: HTMLCanvasElement, text: string): void {
    const label = text.toUpperCase();
    const measure = canvas.getContext('2d');
    if (!measure) throw new Error('2D canvas is unavailable for signs');
    measure.font = `800 ${TEXT_PX}px ${FONT_FAMILY}`;
    const textWidth = measure.measureText(label).width;
    // (Very long text: a smaller font, the plate as wide as allowed.)
    const fit = Math.min(1, (MAX_WIDTH - 2 * (MARGIN + SIDE_PAD)) / Math.max(1, textWidth));
    const size = Math.floor(TEXT_PX * fit);
    const plateWidth = Math.max(PLATE_PX * 1.6, textWidth * fit + 2 * SIDE_PAD);
    canvas.width = Math.ceil(plateWidth + 2 * MARGIN);
    canvas.height = PLATE_PX + 2 * MARGIN;
    const context = canvas.getContext('2d')!;
    const x = MARGIN;
    const y = MARGIN;
    const radius = PLATE_PX * 0.36;
    // The lip under it (a little depth), then the plate: a navy gradient, a light rim inside its edge.
    context.fillStyle = '#0e1a30';
    context.beginPath();
    context.roundRect(x, y + 6, plateWidth, PLATE_PX - 6, radius);
    context.fill();
    const fill = context.createLinearGradient(0, y, 0, y + PLATE_PX - 8);
    fill.addColorStop(0, '#3b5a8f');
    fill.addColorStop(1, '#22365c');
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(x, y, plateWidth, PLATE_PX - 8, radius);
    context.fill();
    context.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    context.lineWidth = 4;
    context.beginPath();
    context.roundRect(x + 5, y + 5, plateWidth - 10, PLATE_PX - 18, radius - 5);
    context.stroke();
    // The text: cream, outlined dark, a soft drop under it.
    context.font = `800 ${size}px ${FONT_FAMILY}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineJoin = 'round';
    const cx = x + plateWidth / 2;
    const cy = y + (PLATE_PX - 8) / 2 + size * 0.04;
    context.fillStyle = 'rgba(8, 16, 32, 0.45)';
    context.fillText(label, cx, cy + 5);
    context.strokeStyle = '#132242';
    context.lineWidth = size * 0.16;
    context.strokeText(label, cx, cy);
    context.fillStyle = '#fff4d6';
    context.fillText(label, cx, cy);
}

const fontReady = (): boolean => typeof document === 'undefined' || !document.fonts || document.fonts.check(`800 ${TEXT_PX}px CharacterWardrobe`);

/** The sign, `height` m tall (its width from its text), facing +Z turned by `rotation`, centred at x, y, z. */
export function makeSignPlate(text: string, x: number, y: number, z: number, rotation = 0, height = 0.6): THREE.Mesh {
    const canvas = document.createElement('canvas');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    const fitMesh = () => mesh.scale.set(height * canvas.width / canvas.height, height, 1);
    draw(canvas, text);
    fitMesh();
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    // (The HUD font arrives after the level is built: drawn again in it, once it's there; given up after ~15 s.)
    if (!fontReady()) {
        let tries = 0;
        const retry = () => {
            if (material.map !== texture) return;
            if (fontReady()) {
                draw(canvas, text);
                // (A new size: a new GPU texture.)
                texture.dispose();
                texture.needsUpdate = true;
                fitMesh();
            } else if (++tries < 30) setTimeout(retry, 500);
        };
        setTimeout(retry, 500);
    }
    return mesh;
}
