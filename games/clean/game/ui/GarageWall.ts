// GarageWall.ts
//
// The collection: every vehicle the game has, as a wall of cards (GARAGE, how many found). A vehicle found shows its picture
// in its best finish (a rare one first) and a dot for each finish of it found (rare ones gold-ringed, sparkling); tapping it
// shows its next finish. One not found yet is a dark card with a lock. Scrolls (drag, wheel). The pictures are drawn by a
// small renderer of its own while it's open (each once: kept), the car's paint in that finish's colour and shine.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Game } from 'core/Game';
import { CleanAudio } from '../audio/CleanAudio';
import { CarCollection } from '../data/CarCollection';
import { finishById, type Finish } from '../data/Finishes';
import { closeCorner } from './Settings';
import { frame, sprite, text } from './parts';
import { baked } from './hudArt';

const PANEL = { width: 640, height: 940, header: 100, foot: 18, side: 22 };
const CARD = { width: 136, height: 124, gap: 12, columns: 4, picture: 96 };
const COLORS = { panel: 0x2f5486, inside: 0x12263e, card: 0x1c3352, locked: 0x0e1b2c, gold: 0xffd23c };
/** The pictures: their size (pixels), the camera's field (degrees), the way it looks at the car. */
const THUMB = { width: 240, height: 168, fov: 26, from: new THREE.Vector3(1.1, 0.7, 1.3) };

/** Pictures drawn, kept for the session: vehicle:finish. */
const pictures = new Map<string, PIXI.Texture>();

export class GarageWall extends PIXI.Container {
    public isOpen = false;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private readonly list = new PIXI.Container();
    private readonly listMask = new PIXI.Graphics();
    private scroll = 0;
    private scrollMost = 0;
    private dragFrom: { y: number; scroll: number } | null = null;
    private painter: Painter | null = null;

    /** `names`: every vehicle, in order; `load` gets one's model. */
    public constructor(private readonly names: readonly string[], private readonly load: (name: string) => Promise<THREE.Object3D>) {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.dim.on('pointertap', () => this.setOpen(false));
        this.addChild(this.dim, this.panel);
    }

    public setOpen(open: boolean): void {
        if (open === this.isOpen) return;
        this.isOpen = open;
        this.visible = open;
        CleanAudio.play('tap', 1, open ? 0.9 : 1);
        if (!open) {
            this.painter?.dispose();
            this.painter = null;
            return;
        }
        CarCollection.markSeen();
        this.painter = new Painter();
        this.build();
        this.reposition();
        gsap.killTweensOf(this.panel.scale);
        const { x } = this.panel.scale;
        gsap.fromTo(this.panel.scale, { x: x * 0.6, y: x * 0.6 }, { x, y: x, duration: 0.35, ease: 'back.out(1.8)' });
    }

    private build(): void {
        this.panel.removeChild(this.list, this.listMask);
        this.panel.removeChildren().forEach((child) => child.destroy({ children: true }));
        this.list.removeChildren().forEach((child) => child.destroy({ children: true }));
        const top = -PANEL.height / 2;
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], PANEL.width, PANEL.height);
        back.tint = COLORS.panel;
        back.eventMode = 'static';
        back.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        const insideHeight = PANEL.height - PANEL.header - 14 - PANEL.foot;
        const inside = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], PANEL.width - 26, insideHeight);
        inside.tint = COLORS.inside;
        inside.y += PANEL.header / 2 - 2 - PANEL.foot / 2;
        // The header: GARAGE, and how many found.
        const title = text('GARAGE', 44, 0xffffff, 0x0a2a6a, 8);
        title.anchor.set(0.5);
        const count = text(`${CarCollection.count}/${this.names.length}`, 30, COLORS.gold, 0x0a2a6a, 6);
        count.anchor.set(0.5);
        title.position.set(-40, top + PANEL.header / 2 + 4);
        count.position.set(title.x + title.width / 2 + 20 + count.width / 2, title.y + 2);
        const close = closeCorner(PANEL.width / 2, top);
        close.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        close.on('pointertap', () => this.setOpen(false));
        // The cards, in a scrolling window.
        const windowTop = top + PANEL.header + 8;
        const windowHeight = insideHeight - 26;
        this.listMask.clear().beginFill(0xffffff).drawRect(-PANEL.width / 2 + PANEL.side, windowTop, PANEL.width - PANEL.side * 2, windowHeight).endFill();
        this.list.mask = this.listMask;
        const across = CARD.columns * CARD.width + (CARD.columns - 1) * CARD.gap;
        this.names.forEach((name, k) => {
            const card = this.card(name);
            card.position.set(-across / 2 + CARD.width / 2 + (k % CARD.columns) * (CARD.width + CARD.gap), windowTop + 10 + CARD.height / 2 + Math.floor(k / CARD.columns) * (CARD.height + CARD.gap));
            this.list.addChild(card);
        });
        const rows = Math.ceil(this.names.length / CARD.columns);
        this.scrollMost = Math.max(0, rows * (CARD.height + CARD.gap) + 20 - windowHeight);
        this.scroll = 0;
        this.list.y = 0;
        // Dragged or wheeled: scrolled.
        const pad = new PIXI.Graphics().beginFill(0xffffff, 0.001).drawRect(-PANEL.width / 2 + PANEL.side, windowTop, PANEL.width - PANEL.side * 2, windowHeight).endFill();
        pad.eventMode = 'static';
        pad.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            this.dragFrom = { y: event.global.y, scroll: this.scroll };
        });
        pad.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
            if (!this.dragFrom) return;
            this.scrollTo(this.dragFrom.scroll - (event.global.y - this.dragFrom.y) / this.panel.scale.y);
        });
        const stop = () => (this.dragFrom = null);
        pad.on('pointerup', stop);
        pad.on('pointerupoutside', stop);
        pad.on('wheel', (event: PIXI.FederatedWheelEvent) => this.scrollTo(this.scroll + event.deltaY * 0.8));
        this.panel.addChild(back, inside, title, count, pad, this.list, this.listMask, close);
    }

    private scrollTo(scroll: number): void {
        this.scroll = Math.max(0, Math.min(this.scrollMost, scroll));
        this.list.y = -this.scroll;
    }

    /** A vehicle's card: its picture and finish dots if found, a lock if not. */
    private card(name: string): PIXI.Container {
        const card = new PIXI.Container();
        const found = CarCollection.finishesOf(name);
        const back = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], CARD.width, CARD.height);
        back.tint = found.length ? COLORS.card : COLORS.locked;
        card.addChild(back);
        if (!found.length) {
            const lock = sprite('hud_icon_lock', 44);
            lock.alpha = 0.45;
            lock.y = -8;
            card.addChild(lock);
            return card;
        }
        // The picture: its best finish first (the last rare found, else the last found).
        const finishes = found.map((id) => finishById(id)).filter((f): f is Finish => !!f);
        const rares = finishes.filter((f) => f.rare);
        let showing = finishes.indexOf(rares.length ? rares[rares.length - 1] : finishes[finishes.length - 1]);
        const picture = new PIXI.Sprite(PIXI.Texture.EMPTY);
        picture.anchor.set(0.5);
        picture.y = -12;
        card.addChild(picture);
        const show = () => {
            const finish = finishes[showing];
            const key = `${name}:${finish.id}`;
            const ready = pictures.get(key);
            const fit = (texture: PIXI.Texture) => {
                if (picture.destroyed) return;
                picture.texture = texture;
                picture.scale.set(Math.min((CARD.width - 12) / texture.width, CARD.picture / texture.height));
            };
            if (ready) fit(ready);
            else
                void this.load(name).then((model) => {
                    const texture = this.painter?.draw(model, finish);
                    if (!texture) return;
                    pictures.set(key, texture);
                    fit(texture);
                });
        };
        show();
        // A dot for each finish found (rare: gold-ringed, a spark on it).
        const dots = new PIXI.Container();
        const size = 9;
        finishes.forEach((finish, k) => {
            const g = baked(new PIXI.Graphics().lineStyle(finish.rare ? 3 : 2, finish.rare ? COLORS.gold : 0x0a1a2c).beginFill(finish.color ?? 0x8f9bb0).drawCircle(0, 0, size).endFill());
            g.x = k * (size * 2 + 5);
            if (finish.rare) {
                const spark = sprite('hud_icon_sparkle', 14);
                spark.position.set(size * 0.7, -size * 0.7);
                g.addChild(spark);
            }
            dots.addChild(g);
        });
        dots.position.set(-((finishes.length - 1) * (size * 2 + 5)) / 2, CARD.height / 2 - 18);
        if (dots.width > CARD.width - 14) dots.scale.set((CARD.width - 14) / dots.width);
        dots.x = (-((finishes.length - 1) * (size * 2 + 5)) / 2) * dots.scale.x;
        card.addChild(dots);
        // Tapped: its next finish (if it has more than one).
        card.eventMode = 'static';
        card.cursor = finishes.length > 1 ? 'pointer' : 'default';
        card.on('pointertap', () => {
            if (finishes.length < 2 || this.dragFrom) return;
            showing = (showing + 1) % finishes.length;
            CleanAudio.play('pop', 0.7);
            gsap.fromTo(card.scale, { x: 0.92, y: 0.92 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
            show();
        });
        return card;
    }

    public reposition(): void {
        const full = Game.overlayScreenData;
        const screen = Game.safeScreenData ?? full;
        if (!screen || !full || !this.isOpen) return;
        const { width, height, center } = screen;
        this.dim.clear().beginFill(0x070b1c, 0.78).drawRect(full.topLeft.x - 400, full.topLeft.y - 400, full.width + 800, full.height + 800).endFill();
        this.panel.position.set(center.x, center.y);
        this.panel.scale.set(Math.min(1, (height - 40) / (PANEL.height + 20), (width - 24) / PANEL.width));
    }

    public override destroy(): void {
        this.painter?.dispose();
        super.destroy({ children: true });
    }
}

/** Draws a vehicle's picture in a finish: its paint (the paint only) in that colour, in its own shades, with its shine. */
class Painter {
    private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(THUMB.fov, THUMB.width / THUMB.height, 0.01, 100);
    private readonly environment: THREE.Texture;

    public constructor() {
        this.renderer.setPixelRatio(1);
        this.renderer.setSize(THUMB.width, THUMB.height);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        this.scene.environment = this.environment;
        this.scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x141c29, 1.2));
        const key = new THREE.DirectionalLight(0xfff2dc, 2);
        key.position.set(3, 6, 4);
        this.scene.add(key);
    }

    public draw(source: THREE.Object3D, finish: Finish): PIXI.Texture {
        const model = source.clone(true);
        const made: THREE.Material[] = [];
        model.traverse((child) => {
            const mesh = child as THREE.Mesh;
            if (!mesh.isMesh) return;
            const material = paintedMaterial(finish);
            made.push(material);
            mesh.material = material;
        });
        const box = new THREE.Box3().setFromObject(model);
        model.position.sub(box.getCenter(new THREE.Vector3()));
        this.scene.add(model);
        const reach = box.getSize(new THREE.Vector3()).length() / 2;
        const distance = (reach / Math.sin(THREE.MathUtils.degToRad(THUMB.fov / 2))) * 0.92;
        this.camera.position.copy(THUMB.from).normalize().multiplyScalar(distance);
        this.camera.lookAt(0, 0, 0);
        this.renderer.render(this.scene, this.camera);
        const canvas = document.createElement('canvas');
        canvas.width = THUMB.width;
        canvas.height = THUMB.height;
        canvas.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0);
        this.scene.remove(model);
        for (const material of made) material.dispose();
        return PIXI.Texture.from(canvas);
    }

    public dispose(): void {
        this.environment.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
    }
}

/** The model's own colours (its vertices'), its paint (`_mat` 0) in the finish's colour and shine. */
function paintedMaterial(finish: Finish): THREE.MeshStandardMaterial {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
    const tint = new THREE.Color(finish.color ?? 0xffffff);
    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTint = { value: tint };
        shader.uniforms.uTintOn = { value: finish.color === null ? 0 : 1 };
        shader.uniforms.uMetal = { value: finish.rare ? finish.metal ?? 0 : 0.15 };
        shader.uniforms.uRough = { value: finish.rare ? 0.55 * (finish.rough ?? 1) : 0.4 };
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nattribute float _mat;\nvarying float vPaintMat;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaintMat = _mat;');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uTint;\nuniform float uTintOn;\nuniform float uMetal;\nuniform float uRough;\nvarying float vPaintMat;')
            .replace('#include <color_fragment>', `#include <color_fragment>
if (uTintOn > 0.5 && vPaintMat < 0.5) {
    float shade = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
    diffuseColor.rgb = uTint * clamp(0.35 + shade * 1.3, 0.3, 1.4);
}`)
            .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nif (vPaintMat < 0.5) metalnessFactor = uMetal;')
            .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif (vPaintMat < 0.5) roughnessFactor = uRough;');
    };
    return material;
}
