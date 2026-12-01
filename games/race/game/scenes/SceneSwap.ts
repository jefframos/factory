// SceneSwap.ts
//
// The race and its garage, both kept alive: each built once, the first time it's shown, then only hidden and shown again
// (the core SceneManager destroys a scene it leaves and builds it again, and these keep their 3D and HUD for good). Only
// the one shown is updated (and so drawn). The HUD a scene puts on the game's UI layer as it's built is gathered into a
// layer of its own, hidden with it.

import * as PIXI from 'pixi.js';
import type { Game } from 'core/Game';
import type { GameScene } from 'core/scene/GameScene';

interface Entry {
    scene: GameScene;
    ui: PIXI.Container;
    built: boolean;
}

export class SceneSwap {
    private readonly entries = new Map<string, Entry>();
    private current: Entry | null = null;

    public constructor(private readonly game: Game, private readonly container: PIXI.Container) {}

    public add(key: string, scene: GameScene): void {
        this.entries.set(key, { scene, ui: new PIXI.Container(), built: false });
    }

    public get shown(): GameScene | null {
        return this.current?.scene ?? null;
    }

    /** This scene shown (built the first time), the one before hidden. */
    public show(key: string): void {
        const next = this.entries.get(key);
        if (!next || next === this.current) return;
        const before = this.current;
        if (before) {
            before.scene.hide();
            before.ui.visible = false;
            this.container.removeChild(before.scene);
        }
        this.current = next;
        const layer = this.game.uiLayer;
        if (!next.built) {
            next.built = true;
            const had = new Set(layer.children);
            next.scene.build();
            // (What it put on the UI layer, into its own.)
            const added = layer.children.filter((child) => !had.has(child));
            for (const child of added) next.ui.addChild(child);
            layer.addChild(next.ui);
        }
        next.ui.visible = true;
        this.container.addChild(next.scene);
        next.scene.resize();
        next.scene.show();
    }

    public update(delta: number): void {
        this.current?.scene.update(delta);
    }

    public fixedUpdate(delta: number): void {
        this.current?.scene.fixedUpdate(delta);
    }

    public resize(): void {
        this.current?.scene.resize();
    }
}
