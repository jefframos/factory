import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../customization/parts';
import { progressionRatio, type ProgressionSlot, type ProgressionState } from './Progression';

interface Bar {
    view: PIXI.Container;
    clip: PIXI.Graphics;
    label: PIXI.Text;
    value: PIXI.Text;
    state: ProgressionState;
    ratio: number;
    target: number;
    width: number;
    height: number;
}

/**
 * A slider fill (Layer Lab's Slider_Basic01_Fill_*: 8 px wide, its left half the colour (a light stripe on top, darker
 * underneath), its right half a black end): only its colour half, sliced across (top 4, bottom 9) and stretched along,
 * so the bar's one even colour all the way (the whole sprite stretched fades it into the black).
 */
function fillPlane(ui: WardrobeParts, name: string, width: number, height: number): PIXI.NineSlicePlane {
    const texture = ui.texture(name);
    const frame = texture.frame;
    const colour = new PIXI.Texture(texture.baseTexture, new PIXI.Rectangle(frame.x, frame.y, Math.max(2, Math.floor(frame.width / 2)), frame.height));
    const top = Math.min(4, Math.floor(height / 3)), bottom = Math.min(9, Math.floor(height / 3));
    const plane = new PIXI.NineSlicePlane(colour, 1, top, 1, bottom);
    plane.width = width;
    plane.height = height;
    plane.position.set(-width / 2, -height / 2);
    return plane;
}

/** Two passive, bottom-anchored meters. No XP rules, currency coupling or save ownership. */
export class ProgressionBars extends PIXI.Container {
    private readonly bars: Record<ProgressionSlot, Bar>;
    public constructor(ui: WardrobeParts) {
        super();
        this.name = 'progression-bars';
        this.eventMode = 'none';
        const build = (slot: ProgressionSlot, width: number, height: number, color: string): Bar => {
            const view = new PIXI.Container();
            view.name = `progression:${slot}`;
            const background = ui.frame('Slider_Basic01_Bg_Single', [8, 18, 8, 18], width, height, 0.7);
            const fill = fillPlane(ui, `Slider_Basic01_Fill_${color}`, width - 8, height - 8);
            const clip = new PIXI.Graphics();
            fill.mask = clip;
            const label = ui.text('', slot === 'main' ? 23 : 19, 0xffffff);
            label.anchor.x = 0;
            label.x = -width / 2 + 16;
            const value = ui.text('', slot === 'main' ? 23 : 19, 0xffffff);
            value.anchor.x = 1;
            value.x = width / 2 - 16;
            view.addChild(background, fill, clip, label, value);
            this.addChild(view);
            return { view, clip, label, value, state: { value: 0, max: 100, label: slot === 'main' ? 'PROGRESS' : 'BONUS' },
                ratio: 0, target: 0, width, height };
        };
        this.bars = { main: build('main', 640, 46, 'Green'), secondary: build('secondary', 450, 30, 'Blue') };
        this.bars.main.view.y = -48;
        this.set('main', this.bars.main.state, false);
        this.set('secondary', this.bars.secondary.state, false);
    }

    public set(slot: ProgressionSlot, state: ProgressionState, animated = true): void {
        const ratio = progressionRatio(state);
        const bar = this.bars[slot];
        bar.state = { ...state };
        bar.target = ratio;
        bar.view.visible = state.visible !== false;
        bar.label.text = state.label;
        bar.value.text = `${state.value.toLocaleString('en-US', { maximumFractionDigits: 1 })} / ${state.max.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
        bar.label.scale.set(1);
        bar.value.scale.set(1);
        const space = Math.max(1, bar.width - 44 - Math.min(bar.value.width, bar.width * 0.52));
        bar.label.scale.set(Math.min(1, space / Math.max(1, bar.label.width)));
        bar.value.scale.set(Math.min(1, bar.width * 0.52 / Math.max(1, bar.value.width)));
        if (!animated || window.matchMedia('(prefers-reduced-motion: reduce)').matches) bar.ratio = ratio;
        this.draw(bar);
    }
    public get(slot: ProgressionSlot): Readonly<ProgressionState> { return { ...this.bars[slot].state }; }
    public get bottomInset(): number {
        return this.visible && Object.values(this.bars).some(bar => bar.view.visible) ? 110 * this.scale.y + 16 : 0;
    }
    /** `factor`: smaller (or bigger) than the usual size (1). */
    public layout(width: number, height: number, factor = 1): void {
        this.scale.set(Math.min(width / 720, height / 600, 0.85) * factor);
        this.position.set(width / 2, height - 18 * this.scale.y - 24);
    }
    public update(delta: number): void {
        for (const bar of Object.values(this.bars)) {
            if (Math.abs(bar.target - bar.ratio) < 0.0001) {
                if (bar.ratio !== bar.target) { bar.ratio = bar.target; this.draw(bar); }
                continue;
            }
            bar.ratio += (bar.target - bar.ratio) * (1 - Math.exp(-Math.max(0, delta) * 10));
            this.draw(bar);
        }
    }
    private draw(bar: Bar): void {
        bar.clip.clear();
        if (!bar.ratio) return;
        const width = (bar.width - 8) * bar.ratio;
        bar.clip.beginFill(0xffffff).drawRoundedRect(-(bar.width - 8) / 2, -(bar.height - 8) / 2,
            width, bar.height - 8, Math.min(5, width / 2)).endFill();
    }
}
