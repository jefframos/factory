// Aura.ts: a glow round a good player's feet (Egg Run's rivals, by rank: RIVALS.auras): a soft disc on the ground, a
// column of light fading upwards, and sparkles rising through it, all in one colour, additive (it lights what's behind).
// Cheap: three meshes and a handful of sprites, the textures shared by every aura.

import * as THREE from 'three';

let discTexture: THREE.Texture | undefined;
let columnTexture: THREE.Texture | undefined;
let sparkTexture: THREE.Texture | undefined;

/** A white glow on a canvas (`draw` paints it), as a texture; made once. */
function glow(size: [number, number], draw: (c: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Texture {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = size;
    draw(canvas.getContext('2d')!, size[0], size[1]);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}

function textures() {
    discTexture ??= glow([128, 128], (c, w) => {
        const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,0.9)');
        g.addColorStop(0.55, 'rgba(255,255,255,0.35)');
        g.addColorStop(0.8, 'rgba(255,255,255,0.6)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, w);
    });
    columnTexture ??= glow([8, 128], (c, w, h) => {
        const g = c.createLinearGradient(0, h, 0, 0);
        g.addColorStop(0, 'rgba(255,255,255,0.75)');
        g.addColorStop(0.4, 'rgba(255,255,255,0.25)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
    });
    sparkTexture ??= glow([32, 32], (c, w) => {
        const g = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        g.addColorStop(0, 'rgba(255,255,255,1)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.7)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, w);
    });
    return { disc: discTexture, column: columnTexture, spark: sparkTexture };
}

const SPARKS = 7;

export class Aura {
    public readonly group = new THREE.Group();
    private readonly materials: (THREE.MeshBasicMaterial | THREE.SpriteMaterial)[] = [];
    private readonly geometries: THREE.BufferGeometry[] = [];
    private readonly disc: THREE.Mesh;
    private readonly column: THREE.Mesh;
    private readonly sparks: { sprite: THREE.Sprite; t: number; angle: number; radius: number }[] = [];
    private time = Math.random() * 10;
    /** 0: the strongest (1st), bigger and brighter; 1, 2: less. */
    private tier = 0;

    public constructor(color: string) {
        this.group.name = 'Aura';
        const t = textures();
        const basic = (map: THREE.Texture, side: THREE.Side = THREE.FrontSide) => {
            const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side });
            this.materials.push(m);
            return m;
        };
        const discGeometry = new THREE.CircleGeometry(0.95, 32).rotateX(-Math.PI / 2);
        const columnGeometry = new THREE.CylinderGeometry(0.55, 0.75, 2.3, 24, 1, true).translate(0, 1.15, 0);
        this.geometries.push(discGeometry, columnGeometry);
        this.disc = new THREE.Mesh(discGeometry, basic(t.disc));
        this.disc.position.y = 0.03;
        this.column = new THREE.Mesh(columnGeometry, basic(t.column, THREE.DoubleSide));
        this.disc.renderOrder = this.column.renderOrder = 2;
        this.group.add(this.disc, this.column);
        for (let i = 0; i < SPARKS; i++) {
            const material = new THREE.SpriteMaterial({ map: t.spark, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
            this.materials.push(material);
            const sprite = new THREE.Sprite(material);
            sprite.renderOrder = 2;
            this.group.add(sprite);
            this.sparks.push({ sprite, t: i / SPARKS, angle: Math.random() * Math.PI * 2, radius: 0.35 + Math.random() * 0.35 });
        }
    }

    /** Its colour and strength (0: the 1st's). */
    public set(color: string, tier: number): void {
        this.tier = tier;
        for (const m of this.materials) m.color.set(color);
        const scale = tier === 0 ? 1.15 : tier === 1 ? 1 : 0.88;
        this.group.scale.setScalar(scale);
        this.sparks.forEach((s, i) => { s.sprite.visible = i < SPARKS - tier * 2; });
    }

    public update(delta: number): void {
        this.time += delta;
        const strength = this.tier === 0 ? 1 : this.tier === 1 ? 0.8 : 0.62;
        const pulse = 0.85 + Math.sin(this.time * 3.2) * 0.15;
        (this.disc.material as THREE.MeshBasicMaterial).opacity = strength * pulse;
        (this.column.material as THREE.MeshBasicMaterial).opacity = strength * (0.55 + Math.sin(this.time * 2.1) * 0.1);
        this.disc.rotation.y += delta * 0.8;
        this.column.rotation.y -= delta * 0.5;
        for (const s of this.sparks) {
            s.t = (s.t + delta * 0.45) % 1;
            if (s.t < delta * 0.45) { s.angle = Math.random() * Math.PI * 2; s.radius = 0.35 + Math.random() * 0.35; }
            const a = s.angle + s.t * 2.5;
            s.sprite.position.set(Math.cos(a) * s.radius, 0.15 + s.t * 2.2, Math.sin(a) * s.radius);
            // (The world's bend lowers sprites from a height it keeps: this one moves, so it's given each frame.)
            s.sprite.userData.bendBaseY = s.sprite.position.y;
            const size = 0.16 * (1 - s.t * 0.6);
            s.sprite.scale.set(size, size, 1);
            s.sprite.material.opacity = strength * Math.sin(s.t * Math.PI);
        }
    }

    /** Its own materials and geometry (the textures are shared, kept). */
    public dispose(): void {
        this.group.removeFromParent();
        for (const m of this.materials) m.dispose();
        for (const g of this.geometries) g.dispose();
    }
}
