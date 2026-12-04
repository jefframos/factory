import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../customization/parts';
import { loadEconomyAtlas } from '../customization/assets';
import type { PopupMount } from '../customization/Popup';

/** Clearly marked opt-in simulator. Importing games provide a real SDK callback instead. */
export class RewardedAdDemo {
    private overlay?: PIXI.Container;
    private complete?: (result: 'completed' | 'cancelled') => void;
    private disposed = false;
    private readonly abort = new AbortController();
    private resolveCancelled = (): void => { this.complete?.('cancelled'); };
    public constructor(private readonly mount: PopupMount, private readonly toggled: (open: boolean) => void) {
        window.addEventListener('keydown', event => {
            if (!this.overlay) return;
            if (event.code === 'Escape') this.resolveCancelled();
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
        window.addEventListener('resize', this.resolveCancelled, { signal: this.abort.signal });
    }
    public get isOpen(): boolean { return !!this.overlay; }
    public async watch(): Promise<'completed' | 'cancelled'> {
        if (this.disposed) throw new Error('Rewarded-ad demo is disposed');
        if (this.overlay) throw new Error('A rewarded-ad simulation is already open');
        const parts = new WardrobeParts(await loadEconomyAtlas());
        if (this.disposed) return 'cancelled';
        const { width, height } = this.mount.screen();
        const view = new PIXI.Container();
        this.overlay = view;
        const back = new PIXI.Graphics().beginFill(0x080e21, 0.92).drawRect(0, 0, width, height).endFill();
        back.eventMode = 'static';
        back.on('pointerdown', event => event.stopPropagation());
        const panel = new PIXI.Container();
        panel.scale.set(Math.min((width - 30) / 620, (height - 30) / 380, 1));
        panel.position.set(width / 2, height / 2);
        const plate = parts.frame('CardFrame03_n_Bg', [30, 29, 30, 33], 620, 380, 0.8);
        plate.tint = 0xd78132;
        panel.addChild(plate);
        const title = parts.text('DEMO REWARDED AD', 35, 0xffe7a0, 570);
        title.y = -135;
        const text = parts.text('No real ad is playing.\nComplete simulates a verified reward.\nCancel grants nothing.', 26, 0xffffff, 550);
        text.style.align = 'center';
        text.y = -20;
        panel.addChild(title, text);
        view.addChild(back, panel);
        this.mount.stage.addChild(view);
        this.toggled(true);
        return new Promise(resolve => {
            this.complete = result => {
                this.complete = undefined;
                this.overlay = undefined;
                view.destroy({ children: true });
                this.toggled(false);
                resolve(result);
            };
            for (const [label, x, color, result] of [
                ['CANCEL', -145, 'Red', 'cancelled'], ['COMPLETE', 145, 'Green', 'completed'],
            ] as const) {
                const button = new PIXI.Container();
                button.name = `demo-ad:${result}`;
                button.position.set(x, 115);
                button.addChild(parts.button(color, 250, 70), parts.text(label, 30));
                button.eventMode = 'static';
                button.cursor = 'pointer';
                button.on('pointertap', e => { e.stopPropagation(); this.complete?.(result); });
                panel.addChild(button);
            }
        });
    }
    public dispose(): void { this.disposed = true; this.resolveCancelled(); this.abort.abort(); }
}
