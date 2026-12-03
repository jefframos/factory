import * as PIXI from 'pixi.js';

/** Copied from Wall's tuned nine-slice/text conventions, with local textures instead of global registry names. */
export class WardrobeParts {
    public constructor(private readonly textures: Record<string, PIXI.Texture>) {}

    public texture(name: string): PIXI.Texture {
        const texture = this.textures[name];
        if (!texture) throw new Error(`Missing wardrobe UI texture: ${name}`);
        return texture;
    }
    public frame(name: string, borders: [number, number, number, number], width: number, height: number, scale = 1): PIXI.NineSlicePlane {
        const plane = new PIXI.NineSlicePlane(this.texture(name), ...borders);
        plane.scale.set(scale);
        plane.width = width / scale;
        plane.height = height / scale;
        plane.position.set(-width / 2, -height / 2);
        return plane;
    }
    public button(color: 'Yellow' | 'Green' | 'Pink' | 'Blue' | 'DarkGray', width: number, height: number): PIXI.NineSlicePlane {
        return this.frame(`Button01_s_${color}`, [26, 26, 26, 28], width, height, 0.5);
    }
    public sprite(name: string, size: number): PIXI.Sprite {
        const sprite = new PIXI.Sprite(this.texture(name));
        sprite.anchor.set(0.5);
        sprite.scale.set(size / Math.max(sprite.texture.width, sprite.texture.height, 1));
        return sprite;
    }
    public text(value: string, size: number, color = 0xffffff, maxWidth?: number): PIXI.Text {
        const text = new PIXI.Text(value, {
            fontFamily: 'CharacterWardrobe', fontSize: size, fill: color, stroke: 0x17120e,
            strokeThickness: Math.max(3, size / 5), lineJoin: 'round',
        });
        text.anchor.set(0.5);
        if (maxWidth) text.scale.set(Math.min(1, maxWidth / Math.max(1, text.width)));
        return text;
    }
    public clothing(section: 'top' | 'pants', color: string, pattern: string, size: number): PIXI.Container {
        const art = new PIXI.Container();
        const name = section === 'top' ? 'Shirt' : 'Trousers';
        const base = this.sprite(`Wardrobe_${name}_Base`, size);
        base.tint = PIXI.utils.string2hex(color);
        art.addChild(base);
        if (pattern !== 'solid') {
            const mask = this.sprite(`Wardrobe_${name}_Base`, size);
            const marks = new PIXI.Graphics().beginFill(0xffffff, 0.7);
            const half = size / 2;
            const step = size / 7;
            if (pattern === 'stripes') {
                for (let y = -half; y < half; y += step) marks.drawRect(-half, y, size, step * 0.45);
            } else if (pattern === 'checks') {
                for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
                    if ((row + col) % 2 === 0) marks.drawRect(-half + col * step, -half + row * step, step, step);
                }
            } else if (pattern === 'dots') {
                for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) {
                    marks.drawCircle(-half + (col + 0.5) * step, -half + (row + 0.5) * step, step * 0.23);
                }
            } else if (pattern === 'diagonal') {
                for (let x = -size * 1.5; x < size; x += step * 1.4) {
                    marks.drawPolygon([x, half, x + step * 0.6, half, x + size + step * 0.6, -half, x + size, -half]);
                }
            } else throw new Error(`Unknown clothing card pattern: ${pattern}`);
            marks.endFill();
            marks.mask = mask;
            art.addChild(mask, marks);
        }
        art.addChild(this.sprite(`Wardrobe_${name}_Lines`, size));
        return art;
    }
    public clear(container: PIXI.Container): void {
        container.removeChildren().forEach((child) => child.destroy({ children: true }));
    }
}
