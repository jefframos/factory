// RoomSigns.ts
//
// Room numbers on the way: a sign over each run's doorway (ROOM 7), the best room reached marked gold (YOUR BEST) so
// you know when you're past it, and a board in the hub over the way in (BEST: ROOM 12). Sprites (always face on), drawn
// on canvases.

import * as THREE from 'three';

export const ROOM_SIGNS = { width: 2.4, height: 1.2, hubWidth: 5.2, hubHeight: 1.3 };

interface Sign { sprite: THREE.Sprite; canvas: HTMLCanvasElement; number: number; best: boolean }

export class RoomSigns {
    public readonly view = new THREE.Group();
    private readonly signs = new Map<number, Sign>();
    private readonly hub: Sign;
    private best = 0;

    /** `hubAt`: the hub's board (world). */
    public constructor(hubAt: THREE.Vector3) {
        this.view.name = 'RoomSigns';
        this.hub = this.make(512, 128);
        this.hub.sprite.scale.set(ROOM_SIGNS.hubWidth, ROOM_SIGNS.hubHeight, 1);
        this.hub.sprite.position.copy(hubAt);
        this.drawHub();
    }

    /** Wing `wing`'s sign (room `number`), at `at` (world). Once. */
    public add(wing: number, number: number, at: THREE.Vector3): void {
        if (this.signs.has(wing) || number <= 0) return;
        const sign = this.make(256, 128);
        sign.number = number;
        sign.sprite.scale.set(ROOM_SIGNS.width, ROOM_SIGNS.height, 1);
        sign.sprite.position.copy(at);
        this.signs.set(wing, sign);
        this.draw(sign);
    }

    /** The best room reached (its number): its sign gold, the hub's board says it. */
    public setBest(number: number): void {
        if (number === this.best) return;
        this.best = number;
        for (const sign of this.signs.values()) if (sign.best !== (sign.number === number)) this.draw(sign);
        this.drawHub();
    }

    public dispose(): void {
        for (const sign of [this.hub, ...this.signs.values()]) {
            sign.sprite.material.map?.dispose();
            sign.sprite.material.dispose();
        }
        this.view.removeFromParent();
    }

    private make(width: number, height: number): Sign {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        this.view.add(sprite);
        return { sprite, canvas, number: 0, best: false };
    }

    private draw(sign: Sign): void {
        sign.best = sign.number === this.best;
        const { canvas } = sign;
        const context = canvas.getContext('2d')!;
        context.clearRect(0, 0, canvas.width, canvas.height);
        board(context, canvas.width, canvas.height, sign.best ? '#ffb400' : '#3b2a1e');
        context.fillStyle = '#ffffff';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        if (sign.best) {
            context.font = '800 54px CharacterWardrobe, Arial Black, sans-serif';
            context.fillText(`ROOM ${sign.number}`, 128, 50);
            context.font = '800 28px CharacterWardrobe, Arial Black, sans-serif';
            context.fillStyle = '#3b2a1e';
            context.fillText('YOUR BEST', 128, 98);
        } else {
            context.font = '800 62px CharacterWardrobe, Arial Black, sans-serif';
            context.fillText(`ROOM ${sign.number}`, 128, 66);
        }
        (sign.sprite.material.map as THREE.Texture).needsUpdate = true;
    }

    private drawHub(): void {
        const { canvas, sprite } = this.hub;
        sprite.visible = this.best > 0;
        const context = canvas.getContext('2d')!;
        context.clearRect(0, 0, canvas.width, canvas.height);
        board(context, canvas.width, canvas.height, '#3b2a1e');
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.font = '800 70px CharacterWardrobe, Arial Black, sans-serif';
        context.fillStyle = '#ffd84a';
        context.fillText(`BEST: ROOM ${this.best}`, 256, 68);
        (sprite.material.map as THREE.Texture).needsUpdate = true;
    }
}

function board(context: CanvasRenderingContext2D, width: number, height: number, fill: string): void {
    const radius = 26, x = 6, y = 6, w = width - 12, h = height - 12;
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + w, y, x + w, y + h, radius);
    context.arcTo(x + w, y + h, x, y + h, radius);
    context.arcTo(x, y + h, x, y, radius);
    context.arcTo(x, y, x + w, y, radius);
    context.closePath();
    context.fillStyle = fill;
    context.fill();
    context.lineWidth = 8;
    context.strokeStyle = '#ffffff';
    context.stroke();
}
