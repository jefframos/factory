// MapSnapshot.ts: the debug map. `snapshotMap` draws the whole house once from straight above (no ceilings, no haze) into
// a picture, with a marker where the player is; `MapViewer` (PIXI, over the HUD) shows it, the whole house to start:
// dragged with a finger (or the mouse), pinched or wheeled to zoom, ALL back to the whole of it, CLOSE. `MapButton`: the
// HUD's MAP button. The game holds still while it's open.

import * as THREE from 'three';
import * as PIXI from 'pixi.js';
import type { WardrobeParts } from '../../character/customization/parts';
import { MAP_BOUNDS } from './House';
import { CEILING } from './Wing';

/** The picture's sharpness (pixels per metre) and its longest side at most. */
export const MAP_SNAPSHOT = { pixelsPerMetre: 24, maxPixels: 2048, zoom: [0.5, 6] as const };

/** The house from above (+x right, +z down the picture), the player marked at `player` (world); `marker`: where (pixels). */
export function snapshotMap(renderer: THREE.WebGLRenderer, scene: THREE.Scene, player: THREE.Vector3)
    : { picture: HTMLCanvasElement; marker: { x: number; y: number } } {
    const size = MAP_BOUNDS.getSize(new THREE.Vector2());
    const middle = MAP_BOUNDS.getCenter(new THREE.Vector2());
    const scale = Math.min(MAP_SNAPSHOT.pixelsPerMetre, MAP_SNAPSHOT.maxPixels / Math.max(size.x, size.y));
    const width = Math.round(size.x * scale), height = Math.round(size.y * scale);
    const top = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.y / 2, -size.y / 2, 0.1, 200);
    top.up.set(0, 0, -1);
    top.position.set(middle.x, 80, middle.y);
    top.lookAt(middle.x, 0, middle.y);
    top.updateMatrixWorld();

    // (Ceilings off and no fog just for this one picture; the canvas resized to it and straight back.)
    const ceilings: THREE.Object3D[] = [];
    scene.traverse((object) => { if (object.name === CEILING && object.visible) ceilings.push(object); });
    for (const ceiling of ceilings) ceiling.visible = false;
    const fog = scene.fog;
    scene.fog = null;
    const ratio = renderer.getPixelRatio();
    const was = renderer.getSize(new THREE.Vector2());
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.render(scene, top);
    const picture = document.createElement('canvas');
    picture.width = width;
    picture.height = height;
    const context = picture.getContext('2d')!;
    // (Read in the same task as the render: the drawing buffer is still there.)
    context.drawImage(renderer.domElement, 0, 0, width, height, 0, 0, width, height);
    renderer.setPixelRatio(ratio);
    renderer.setSize(was.x, was.y, false);
    scene.fog = fog;
    for (const ceiling of ceilings) ceiling.visible = true;

    // (You are here.)
    const x = (player.x - MAP_BOUNDS.min.x) * scale, y = (player.z - MAP_BOUNDS.min.y) * scale;
    context.lineWidth = 4;
    context.strokeStyle = '#fff';
    context.fillStyle = '#ff2d55';
    context.beginPath();
    context.arc(x, y, 11, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    return { picture, marker: { x, y } };
}

/** A pill button (the wardrobe's look): `label` on `color`, `action` on tap. */
export class MapButton extends PIXI.Container {
    private readonly text: PIXI.Text;

    public constructor(parts: WardrobeParts, label: string, color: Parameters<WardrobeParts['button']>[0], width: number,
        action: () => void) {
        super();
        const face = parts.button(color, width, 64);
        face.position.set(-width / 2, -32);
        this.text = parts.text(label, 26);
        this.text.anchor.set(0.5);
        this.text.y = -3;
        this.addChild(face, this.text);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.hitArea = new PIXI.Rectangle(-width / 2, -32, width, 64);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); this.scale.set(0.94); });
        for (const name of ['pointerup', 'pointerupoutside', 'pointerout'] as const) this.on(name, () => this.scale.set(1));
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); action(); });
    }

    public set label(value: string) { this.text.text = value; }
}

/** A picture button (the map icon), `size` across; pressed: a dip; tapped: `action`. */
export class IconButton extends PIXI.Container {
    private readonly icon: PIXI.Sprite;

    public constructor(texture: PIXI.Texture, action: () => void) {
        super();
        this.icon = new PIXI.Sprite(texture);
        this.icon.anchor.set(0.5);
        this.addChild(this.icon);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); this.icon.scale.set(this.icon.scale.x * 0.92); });
        for (const name of ['pointerup', 'pointerupoutside', 'pointerout'] as const) this.on(name, () => this.size = this.size_);
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); action(); });
    }

    private size_ = 0;
    public set size(value: number) {
        if (value === this.size_ && Math.abs(this.icon.width - value) < 0.5) return;
        this.size_ = value;
        this.icon.scale.set(value / Math.max(this.icon.texture.width, this.icon.texture.height, 1));
        this.hitArea = new PIXI.Circle(0, 0, value / 2 + 4);
    }
    public get size(): number { return this.size_; }
}

/** A spot to jump to (world: a top's middle), shown as a dot on the map. */
export interface MapSpot { at: THREE.Vector3 }

/** Where a point of the world is in the picture (pixels). */
export function mapPixel(x: number, z: number, out = new PIXI.Point()): PIXI.Point {
    const size = MAP_BOUNDS.getSize(new THREE.Vector2());
    const scale = Math.min(MAP_SNAPSHOT.pixelsPerMetre, MAP_SNAPSHOT.maxPixels / Math.max(size.x, size.y));
    return out.set((x - MAP_BOUNDS.min.x) * scale, (z - MAP_BOUNDS.min.y) * scale);
}

/** The picture over the whole screen: drag to move round it, pinch (or the wheel) to zoom; ALL, CLOSE. Each spot a dot
 * on it: tap one (not a drag) to go there (`teleport`). */
export class MapViewer extends PIXI.Container {
    private readonly back = new PIXI.Graphics();
    /** The picture and its dots, moved and zoomed together. */
    private readonly content = new PIXI.Container();
    private readonly image = new PIXI.Sprite();
    private readonly dots = new PIXI.Container();
    private readonly all: MapButton;
    private readonly close: MapButton;
    private readonly pointers = new Map<number, PIXI.Point>();
    /** How far this press has dragged (a tap on a dot only counts under a few pixels). */
    private dragged = 0;
    private fit = 1;
    private width_ = 0;
    private height_ = 0;
    public onClose?: () => void;
    public teleport?: (at: THREE.Vector3) => void;

    public constructor(parts: WardrobeParts, private readonly screen: PIXI.Rectangle) {
        super();
        this.visible = false;
        this.eventMode = 'static';
        this.all = new MapButton(parts, 'ALL', 'Blue', 120, () => this.showAll());
        this.close = new MapButton(parts, 'CLOSE', 'Red', 150, () => this.hide());
        this.content.addChild(this.image, this.dots);
        this.addChild(this.back, this.content, this.all, this.close);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            if (!this.pointers.size) this.dragged = 0;
            this.pointers.set(event.pointerId, event.global.clone());
        });
        this.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => this.move(event));
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) {
            this.on(name, (event: PIXI.FederatedPointerEvent) => this.pointers.delete(event.pointerId));
        }
        this.on('wheel', (event: PIXI.FederatedWheelEvent) => this.zoomAt(event.global.x, event.global.y, Math.exp(-event.deltaY * 0.0015)));
    }

    public get isOpen(): boolean { return this.visible; }

    /** Shows `picture`, the whole of it, a dot on each of `spots`. */
    public open(picture: HTMLCanvasElement, spots: readonly MapSpot[] = []): void {
        this.image.texture.destroy(true);
        this.image.texture = PIXI.Texture.from(picture);
        for (const dot of this.dots.removeChildren()) dot.destroy();
        for (const spot of spots) {
            const dot = new PIXI.Graphics().lineStyle(3, 0x17120e).beginFill(0x4de1ff).drawCircle(0, 0, 9).endFill();
            dot.position.copyFrom(mapPixel(spot.at.x, spot.at.z));
            dot.eventMode = 'static';
            dot.cursor = 'pointer';
            dot.hitArea = new PIXI.Circle(0, 0, 16);
            dot.on('pointertap', () => {
                if (this.dragged > 12) return;
                this.teleport?.(spot.at);
                this.hide();
            });
            this.dots.addChild(dot);
        }
        this.pointers.clear();
        this.visible = true;
        this.layout();
        this.showAll();
    }

    public hide(): void {
        if (!this.visible) return;
        this.visible = false;
        this.pointers.clear();
        this.onClose?.();
    }

    /** Each frame while open: placed again if the screen's changed. */
    public update(): void {
        if (this.visible && (this.screen.width !== this.width_ || this.screen.height !== this.height_)) {
            this.layout();
            this.showAll();
        }
    }

    public override destroy(): void {
        this.image.texture.destroy(true);
        super.destroy({ children: true });
    }

    private layout(): void {
        const { width, height } = this.screen;
        this.width_ = width;
        this.height_ = height;
        this.back.clear().beginFill(0x1b0b08, 0.95).drawRect(0, 0, width, height).endFill();
        this.hitArea = new PIXI.Rectangle(0, 0, width, height);
        this.close.position.set(width - 95, 50);
        this.all.position.set(width - 95, 124);
    }

    /** The whole house on screen (a little margin), in the middle. */
    private showAll(): void {
        const texture = this.image.texture;
        const { width, height } = this.screen;
        this.fit = Math.min((width - 40) / texture.width, (height - 40) / texture.height);
        this.setZoom(this.fit);
        this.content.position.set((width - texture.width * this.fit) / 2, (height - texture.height * this.fit) / 2);
    }

    /** The content's zoom; the dots stay the same size on screen (a bit bigger zoomed in). */
    private setZoom(zoom: number): void {
        this.content.scale.set(zoom);
        const dot = Math.min(1.6, Math.max(0.8, Math.sqrt(zoom / this.fit))) / zoom;
        for (const child of this.dots.children) child.scale.set(dot);
    }

    private move(event: PIXI.FederatedPointerEvent): void {
        const was = this.pointers.get(event.pointerId);
        if (!was || !this.visible) return;
        const now = event.global;
        this.dragged += Math.hypot(now.x - was.x, now.y - was.y);
        if (this.pointers.size === 1) {
            this.content.x += now.x - was.x;
            this.content.y += now.y - was.y;
        } else {
            // (Two fingers: zoom by how far apart they've gone, round their middle; the middle's move pans.)
            this.dragged = Infinity;
            const other = [...this.pointers.entries()].find(([id]) => id !== event.pointerId)![1];
            const before = Math.hypot(was.x - other.x, was.y - other.y);
            const after = Math.hypot(now.x - other.x, now.y - other.y);
            this.content.x += (now.x - was.x) / 2;
            this.content.y += (now.y - was.y) / 2;
            if (before > 1) this.zoomAt((now.x + other.x) / 2, (now.y + other.y) / 2, after / before);
        }
        was.copyFrom(now);
        this.clamp();
    }

    private zoomAt(x: number, y: number, factor: number): void {
        const was = this.content.scale.x;
        const zoom = THREE.MathUtils.clamp(was * factor, this.fit * MAP_SNAPSHOT.zoom[0], this.fit * MAP_SNAPSHOT.zoom[1]);
        this.content.x = x - (x - this.content.x) * zoom / was;
        this.content.y = y - (y - this.content.y) * zoom / was;
        this.setZoom(zoom);
        this.clamp();
    }

    /** Keeps some of the picture on screen. */
    private clamp(): void {
        const margin = 80;
        const { width, height } = this.screen;
        const zoom = this.content.scale.x, texture = this.image.texture;
        this.content.x = THREE.MathUtils.clamp(this.content.x, margin - texture.width * zoom, width - margin);
        this.content.y = THREE.MathUtils.clamp(this.content.y, margin - texture.height * zoom, height - margin);
    }
}
