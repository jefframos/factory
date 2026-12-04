import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { WardrobeParts } from '../customization/parts';
import type { PopupMount } from '../customization/Popup';
import type { EconomyRewardEvent } from './Economy';

interface PendingChest {
    event: EconomyRewardEvent;
    reveal(origin?: PIXI.Point): void;
}

/** Tap-to-open presentation for already-owned loot. It never grants or charges a second time. */
export class ChestOpening {
    public readonly view = new PIXI.Container();
    public isOpen = false;
    public revealing = false;
    private readonly panel = new PIXI.Container();
    private readonly dim = new PIXI.Graphics();
    private readonly picture = new PIXI.Container();
    private readonly chest: PIXI.Sprite;
    private readonly shine: PIXI.Sprite;
    private readonly title: PIXI.Text;
    private readonly words: PIXI.Text;
    private readonly button = new PIXI.Container();
    private readonly queue: PendingChest[] = [];
    private timeline?: gsap.core.Timeline;
    private readonly abort = new AbortController();
    private disposed = false;
    private paused = false;

    public constructor(private readonly mount: PopupMount, private readonly ui: WardrobeParts,
        private readonly toggled: () => void, private readonly sound: () => void) {
        this.view.name = 'chest-opening';
        this.view.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', event => event.stopPropagation());
        this.panel.addChild(ui.panelFrame(600, 690, 0x5cae78));
        ui.panelPattern(this.panel, 600, 690);
        const { ribbon, title } = ui.ribbonTitle('TREASURE CHEST', 600, -24, 'Yellow', 470);
        this.title = title;
        this.panel.addChild(ribbon, title);
        this.shine = ui.sprite('Image_Effect_Rotate', 520);
        this.shine.tint = 0xffe6a3;
        this.shine.alpha = 0.8;
        this.shine.position.set(300, 285);
        this.chest = ui.sprite('ChestClosed', 300);
        this.picture.position.set(300, 285);
        this.picture.addChild(this.chest);
        this.picture.name = 'chest-tap-open';
        this.picture.hitArea = new PIXI.Rectangle(-185, -170, 370, 340);
        this.button.name = 'chest-open-button';
        this.button.addChild(ui.button('Green', 380, 88), ui.text('TAP TO OPEN', 35));
        this.button.position.set(300, 540);
        for (const target of [this.picture, this.button]) {
            target.eventMode = 'static';
            target.cursor = 'pointer';
            target.on('pointerdown', event => event.stopPropagation());
            target.on('pointertap', event => { event.stopPropagation(); this.open(); });
        }
        this.words = ui.text('Your reward is saved.\nTap the chest to discover what is inside!', 26, 0xffffff, 520);
        this.words.style.align = 'center';
        this.words.position.set(300, 625);
        this.panel.addChild(this.shine, this.picture, this.button, this.words);
        this.panel.eventMode = 'static';
        this.panel.on('pointerdown', event => event.stopPropagation());
        this.view.addChild(this.dim, this.panel);
        window.addEventListener('keydown', event => {
            if (!this.isOpen) return;
            if (event.code === 'Escape' || event.code === 'Space' || event.code === 'Enter') this.open();
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
    }
    public present(event: EconomyRewardEvent, reveal: PendingChest['reveal']): void {
        if (this.disposed) throw new Error('Chest opening is disposed');
        this.queue.push({ event, reveal });
        if (!this.isOpen) this.showNext();
    }
    private showNext(): void {
        if (!this.queue.length) {
            this.isOpen = this.view.visible = false;
            this.revealing = false;
            this.view.removeFromParent();
            this.toggled();
            return;
        }
        this.isOpen = this.view.visible = true;
        this.revealing = false;
        this.title.text = this.queue[0].event.title.toUpperCase();
        this.title.scale.set(1);
        this.title.scale.set(Math.min(1, 360 / Math.max(1, this.title.width)));
        this.chest.texture = this.ui.texture('ChestClosed');
        this.chest.scale.set(300 / Math.max(this.chest.texture.width, this.chest.texture.height));
        this.picture.scale.set(1);
        this.picture.rotation = 0;
        this.button.visible = this.words.visible = true;
        this.mount.stage.addChild(this.view);
        this.update(0);
        this.toggled();
    }
    public open(): void {
        if (!this.isOpen || this.revealing || this.disposed) return;
        this.revealing = true;
        this.button.visible = this.words.visible = false;
        this.sound();
        this.toggled();
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const timeline = this.timeline = gsap.timeline({
            paused: this.paused,
            onComplete: () => { this.timeline = undefined; this.queue.shift(); this.showNext(); },
        });
        if (!reduced) timeline.to(this.picture, { rotation: -0.07, duration: 0.065, yoyo: true, repeat: 5 });
        timeline.call(() => {
            this.picture.rotation = 0;
            this.chest.texture = this.ui.texture('ChestOpen');
            this.chest.scale.set(330 / Math.max(this.chest.texture.width, this.chest.texture.height));
        });
        timeline.fromTo(this.picture.scale, { x: 0.85, y: 0.85 }, { x: 1.08, y: 1.08, duration: reduced ? 0.1 : 0.3, ease: 'back.out(2)' });
        timeline.call(() => {
            const origin = new PIXI.Point();
            this.picture.toGlobal(new PIXI.Point(0, -45), origin);
            this.queue[0].reveal(origin);
        });
        timeline.to({}, { duration: reduced ? 0.75 : 2 });
    }
    public setPaused(on: boolean): void { this.paused = on; this.timeline?.paused(on); }
    public update(delta: number): void {
        if (!this.isOpen) return;
        const { width, height } = this.mount.screen();
        const scale = Math.min(width * 0.84 / 600, height * 0.75 / 690, 0.85);
        this.panel.scale.set(scale);
        this.panel.position.set((width - 600 * scale) / 2, (height - 690 * scale) / 2);
        this.dim.clear().beginFill(0x101324, this.revealing ? 0.38 : 0.75).drawRect(0, 0, width, height).endFill();
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            this.shine.rotation += delta * 0.45;
            if (!this.revealing) this.picture.rotation = Math.sin(performance.now() / 190) * 0.035;
        }
    }
    public dispose(): void {
        this.disposed = true;
        this.abort.abort();
        this.timeline?.kill();
        this.queue.length = 0;
        this.view.destroy({ children: true });
    }
}
