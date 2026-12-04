import * as THREE from 'three';
import type { CharacterLook } from '../types';
import { faceSurface } from './headSurface';
import { requiredAsset } from '../runtime';
import { faceArtworkOffset, STUDIO_FACE_SIZE, STUDIO_FACE_Y } from '../face-layout';

function artwork(draw: (context: CanvasRenderingContext2D) => void): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Cannot create face artwork: Canvas 2D unavailable');
    context.strokeStyle = context.fillStyle = '#171a22';
    context.lineWidth = 12;
    context.lineCap = context.lineJoin = 'round';
    draw(context);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function eye(style: string, right: boolean): THREE.Texture {
    return artwork((context) => {
        if (style === 'happy' || style === 'wink' && right) {
            context.beginPath();
            context.moveTo(60, 150);
            context.quadraticCurveTo(128, 65, 196, 150);
            context.stroke();
        } else {
            context.beginPath();
            context.ellipse(128, 139, style === 'bright' ? 61 : 40, style === 'sleepy' ? 30 : 66, 0, 0, Math.PI * 2);
            context.fill();
            if (style === 'bright') {
                context.fillStyle = '#fff';
                context.beginPath();
                context.ellipse(110, 117, 18, 22, 0, 0, Math.PI * 2);
                context.fill();
                context.beginPath();
                context.arc(150, 164, 8, 0, Math.PI * 2);
                context.fill();
            }
        }
        context.beginPath();
        const tilt = style === 'focused' ? (right ? -23 : 23) : 0;
        context.moveTo(65, 43 - tilt);
        context.quadraticCurveTo(128, 22, 191, 43 + tilt);
        context.stroke();
    });
}

function mouth(style: string): THREE.Texture {
    return artwork((context) => {
        context.beginPath();
        if (style === 'smile') {
            context.moveTo(40, 100);
            context.quadraticCurveTo(128, 185, 216, 100);
            context.stroke();
        } else if (style === 'neutral') {
            context.moveTo(64, 128);
            context.lineTo(192, 128);
            context.stroke();
        } else if (style === 'surprised') {
            context.ellipse(128, 128, 40, 64, 0, 0, Math.PI * 2);
            context.fill();
        } else {
            context.moveTo(40, 77);
            context.quadraticCurveTo(128, 105, 216, 77);
            context.quadraticCurveTo(211, 199, 128, 200);
            context.quadraticCurveTo(45, 199, 40, 77);
            context.fill();
            context.save();
            context.clip();
            context.fillStyle = '#fffaf0';
            context.fillRect(40, 72, 176, style === 'grin' ? 78 : 44);
            if (style === 'open') {
                context.fillStyle = '#e78992';
                context.beginPath();
                context.ellipse(128, 201, 60, 32, 0, 0, Math.PI * 2);
                context.fill();
            }
            context.restore();
        }
    });
}

function decal(parent: THREE.Object3D, name: string, texture: THREE.Texture, x: number, y: number, width: number, height: number): void {
    const geometry = new THREE.PlaneGeometry(width, height, 20, 12);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
        const px = positions.getX(i) + x;
        const py = positions.getY(i) + y;
        positions.setXYZ(i, px, py, faceSurface(px, py) - 0.223 + 0.004);
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, transparent: true, depthWrite: false, roughness: 0.85 }));
    mesh.name = name;
    parent.add(mesh);
}

export async function addFace(parent: THREE.Object3D, look: Readonly<CharacterLook>, assets: Record<string, string>): Promise<void> {
    if (look.expression !== 'custom') {
        const file = look.expression === 'brave' ? 'face-brave-1' : look.expression;
        const texture = await new THREE.TextureLoader().loadAsync(requiredAsset(assets, `/faces/${file}.png`));
        texture.colorSpace = THREE.SRGBColorSpace;
        decal(parent, 'AdventurousFace', texture, 0, STUDIO_FACE_Y + faceArtworkOffset(file) * STUDIO_FACE_SIZE, STUDIO_FACE_SIZE, STUDIO_FACE_SIZE);
        return;
    }
    const size = Number(look.eyeSize);
    const spacing = Number(look.eyeSpacing);
    const eyeY = Number(look.eyeHeight);
    decal(parent, 'LeftEye', eye(look.eyes, false), -spacing / 2, eyeY, size, size * 1.3);
    decal(parent, 'RightEye', eye(look.eyes, true), spacing / 2, eyeY, size, size * 1.3);
    decal(parent, 'Mouth', mouth(look.mouth), 0, Number(look.mouthHeight), Number(look.mouthSize), 0.11);
}
