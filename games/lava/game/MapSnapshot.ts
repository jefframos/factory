import type * as THREE from 'three';
import * as PIXI from 'pixi.js';
import type { WardrobeParts } from '../../character/customization/parts';

export class MapButton extends PIXI.Container {
    public constructor(parts: WardrobeParts, label: string, color: Parameters<WardrobeParts['button']>[0], width: number,
        action: () => void) {
        super();
        const face = parts.button(color, width, 64);
        face.position.set(-width / 2, -32);
        const text = parts.text(label, 26);
        text.anchor.set(0.5);
        text.y = -3;
        this.addChild(face, text);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.hitArea = new PIXI.Rectangle(-width / 2, -32, width, 64);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); this.scale.set(0.94); });
        for (const name of ['pointerup', 'pointerupoutside', 'pointerout'] as const) this.on(name, () => this.scale.set(1));
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => { event.stopPropagation(); action(); });
    }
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

export interface MapSpot {
    at?: THREE.Vector3;
    /** Goes there itself (builds what it needs first); else `teleport(at)`. */
    go?: () => void;
    label: string;
    /** Editor layout score: below 3.5 easy, below 6.5 medium, otherwise hard. Omitted for safe hubs. */
    difficulty?: number;
}

/** A numbered teleport list. No world rendering, thumbnails or map textures. */
export class MapViewer extends PIXI.Container {
    private readonly back = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private spots: readonly MapSpot[] = [];
    private page = 0;
    private width_ = 0;
    private height_ = 0;
    public onClose?: () => void;
    public teleport?: (at: THREE.Vector3) => void;

    public constructor(private readonly parts: WardrobeParts, private readonly screen: PIXI.Rectangle) {
        super();
        this.visible = false;
        this.eventMode = 'static';
        this.addChild(this.back, this.panel);
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
    }

    public get isOpen(): boolean { return this.visible; }

    public open(spots: readonly MapSpot[]): void {
        this.spots = spots;
        this.page = 0;
        this.visible = true;
        this.layout();
    }

    public hide(): void {
        if (!this.visible) return;
        this.visible = false;
        this.onClose?.();
    }

    public update(): void {
        if (this.visible && (this.screen.width !== this.width_ || this.screen.height !== this.height_)) this.layout();
    }

    public override destroy(): void { super.destroy({ children: true }); }

    private layout(): void {
        const { width, height } = this.screen;
        this.width_ = width;
        this.height_ = height;
        this.back.clear().beginFill(0x1b0b08, 0.95).drawRect(0, 0, width, height).endFill();
        this.hitArea = new PIXI.Rectangle(0, 0, width, height);
        for (const child of this.panel.removeChildren()) child.destroy({ children: true });

        const scale = Math.min(1, width / 400, height / 440);
        const panelWidth = Math.min(820, (width - 24) / scale);
        const panelHeight = Math.min(700, (height - 24) / scale);
        this.panel.scale.set(scale);
        this.panel.position.set(width / 2, height / 2);
        const columns = panelWidth >= 700 ? 4 : panelWidth >= 500 ? 3 : 2;
        const rows = Math.max(1, Math.floor((panelHeight - 240) / 80));
        const pageSize = columns * rows;
        const pages = Math.max(1, Math.ceil(this.spots.length / pageSize));
        this.page = Math.min(this.page, pages - 1);
        const top = -panelHeight / 2;
        const title = this.parts.text('TELEPORT', 34);
        title.position.set(0, top + 32);
        this.panel.addChild(title);
        for (const [index, [label, tint]] of ([
            ['EASY', 0x7ce494], ['MEDIUM', 0xffdf63], ['HARD', 0xff8585], ['HUB', 0x87ceff],
        ] as const).entries()) {
            const legend = this.parts.text(label, 19, tint);
            legend.position.set((index - 1.5) * (panelWidth - 24) / 4, top + 76);
            this.panel.addChild(legend);
        }
        const cellWidth = (panelWidth - 24) / columns;
        for (const [index, spot] of this.spots.slice(this.page * pageSize, (this.page + 1) * pageSize).entries()) {
            const color = spot.difficulty === undefined ? 'Blue' : spot.difficulty < 3.5 ? 'Green'
                : spot.difficulty < 6.5 ? 'Yellow' : 'Red';
            const button = new MapButton(this.parts, spot.label, color, cellWidth - 12, () => {
                if (spot.go) spot.go();
                else if (spot.at) this.teleport?.(spot.at);
                this.hide();
            });
            button.position.set((index % columns - (columns - 1) / 2) * cellWidth,
                top + 136 + Math.floor(index / columns) * 80);
            this.panel.addChild(button);
        }
        const footer = panelHeight / 2 - 100;
        const pageLabel = this.parts.text(`${this.page + 1} / ${pages}`, 24);
        pageLabel.y = footer;
        this.panel.addChild(pageLabel);
        if (this.page > 0) {
            const previous = new MapButton(this.parts, 'PREV', 'Blue', 110, () => { this.page--; this.layout(); });
            previous.position.set(-panelWidth / 2 + 78, footer);
            this.panel.addChild(previous);
        }
        if (this.page < pages - 1) {
            const next = new MapButton(this.parts, 'NEXT', 'Blue', 110, () => { this.page++; this.layout(); });
            next.position.set(panelWidth / 2 - 78, footer);
            this.panel.addChild(next);
        }
        const close = new MapButton(this.parts, 'CLOSE', 'Red', 150, () => this.hide());
        close.y = panelHeight / 2 - 32;
        this.panel.addChild(close);
    }
}
