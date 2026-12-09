// LuckyWheelPopup.ts
//
// The wheel of fortune's window, for any game: a dim over the screen, the title, the wheel (LuckyWheel) with its rays
// turning behind, the button under it, the close button. The button says FREE SPIN while a free one's there (the
// game says when: `free()`), else a video's icon and SPIN (a rewarded video first: `watch()`; unwatched, no spin);
// the SPIN in the wheel's middle does the same. The prize, once it's stopped, goes to the game (`onPrize`) to be given
// at once (no claim screen). Closed by its X or a tap on the dim, never while it turns.
//
// The game gives its words, its font, its sounds and the screen's rect (reposition()); the art is the wheel's own
// (./assets). Load it first: LuckyWheel.load().

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { LuckyWheel, LUCKY_WHEEL_LOOK, wheelArt, type LuckyWheelLook, type WheelPrize } from './LuckyWheel';

export interface LuckyWheelPopupOptions {
    title: string;
    /** The button's words: a free spin's, a video spin's; the line under it while the next free one's coming ({time}). */
    words: { free: string; video: string; next: string };
    font: string;
    look?: Partial<LuckyWheelLook>;
    /** A free spin's there now. */
    free(): boolean;
    /** The free spin used (the game starts its wait for the next). */
    useFree(): void;
    /** Seconds until the next free spin (0: there's one). */
    nextFree(): number;
    /** A rewarded video for a spin: true once it's been watched. */
    watch(): Promise<boolean>;
    /** Whether a video can be offered now (false: an ad blocker, ads off): the button only shows for a free spin. Default: yes. */
    videos?(): boolean;
    /** The wheel's stopped on `prize` (its pocket `index`): the game gives it now. */
    onPrize(prize: WheelPrize, index: number, from: PIXI.Point): void;
    /** Sounds (all optional): a divider passing, the spin's start, the win, a tap, the window opening. */
    sound?: Partial<Record<'tick' | 'spin' | 'win' | 'tap' | 'open', () => void>>;
    /** Opened and closed (the game stops / starts play, shows an ad after, measures it). */
    onOpen?(): void;
    onClose?(): void;
}

/** Its layout (the wheel's art units): the wheel's share of the screen (at most), the title's and the button's places. */
export const LUCKY_WHEEL_POPUP = { share: 0.86, tallShare: 0.6, titleY: -600, titleSize: 96, buttonY: 640, buttonWidth: 520, buttonScale: 1.1, closeX: 470, closeY: -500 };

/** The won prize shown big over the wheel: its icon's size, how long it takes to come up, how long it's held (s). */
export const LUCKY_WHEEL_REVEAL = { icon: 260, show: 0.45, hold: 1.1 };

export class LuckyWheelPopup extends PIXI.Container {
    public readonly wheel: LuckyWheel;
    private readonly dim = new PIXI.Graphics();
    private readonly body = new PIXI.Container();
    private readonly rays = new PIXI.Sprite(wheelArt('Image_Effect_Rotate'));
    private readonly title: PIXI.Text;
    private readonly button = new PIXI.Container();
    private readonly buttonWords: PIXI.Text;
    private readonly video = new PIXI.Sprite(wheelArt('ItemIcon_Video'));
    private readonly waitWords: PIXI.Text;
    private readonly close = new PIXI.Container();
    private busy = false;
    private shownFree: boolean | null = null;

    constructor(prizes: WheelPrize[], private readonly options: LuckyWheelPopupOptions) {
        super();
        this.visible = false;
        const font = options.font;
        this.wheel = new LuckyWheel(prizes, { ...LUCKY_WHEEL_LOOK, font, ...options.look });
        this.wheel.onTick = () => options.sound?.tick?.();
        this.wheel.onSpinTap = () => void this.spin();
        this.dim.eventMode = 'static';
        this.dim.on('pointertap', () => {
            if (!this.busy) this.hide();
        });
        this.rays.anchor.set(0.5);
        this.rays.scale.set(4.2);
        this.rays.alpha = 0.35;
        this.title = new PIXI.Text(options.title, { fontFamily: font, fontSize: LUCKY_WHEEL_POPUP.titleSize, fill: 0xffe14a, stroke: 0x3a1a00, strokeThickness: 16, fontWeight: '900' });
        this.title.anchor.set(0.5);
        this.title.y = LUCKY_WHEEL_POPUP.titleY;
        // (The button: the kit's green, its nine slices (left, top, right, bottom); the video's icon on its left.)
        const back = new PIXI.NineSlicePlane(wheelArt('Button01_l_Green'), 36, 42, 37, 70);
        back.width = LUCKY_WHEEL_POPUP.buttonWidth;
        back.height = 142;
        back.position.set(-back.width / 2, -71);
        this.buttonWords = new PIXI.Text('', { fontFamily: font, fontSize: 60, fill: 0xffffff, stroke: 0x0c5a14, strokeThickness: 12, fontWeight: '900' });
        this.buttonWords.anchor.set(0.5);
        this.buttonWords.y = -6;
        this.video.anchor.set(0.5);
        this.video.scale.set(96 / 128);
        this.video.position.set(-LUCKY_WHEEL_POPUP.buttonWidth / 2 + 70, -6);
        this.button.addChild(back, this.video, this.buttonWords);
        this.button.scale.set(LUCKY_WHEEL_POPUP.buttonScale);
        this.button.y = LUCKY_WHEEL_POPUP.buttonY;
        this.button.eventMode = 'static';
        this.button.cursor = 'pointer';
        this.button.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            void this.spin();
        });
        this.waitWords = new PIXI.Text('', { fontFamily: font, fontSize: 40, fill: 0xffffff, stroke: 0x000000, strokeThickness: 8, fontWeight: '900' });
        this.waitWords.anchor.set(0.5);
        this.waitWords.y = LUCKY_WHEEL_POPUP.buttonY + 120;
        // (The close: the kit's red round button, its X.)
        const closeBack = new PIXI.Sprite(wheelArt('Button_Round06_Red'));
        closeBack.anchor.set(0.5);
        closeBack.scale.set(1.3);
        const cross = new PIXI.Sprite(wheelArt('Icon_Close02'));
        cross.anchor.set(0.5);
        cross.scale.set(0.9);
        this.close.addChild(closeBack, cross);
        this.close.position.set(LUCKY_WHEEL_POPUP.closeX, LUCKY_WHEEL_POPUP.closeY);
        this.close.eventMode = 'static';
        this.close.cursor = 'pointer';
        this.close.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            if (!this.busy) this.hide();
        });
        this.body.addChild(this.rays, this.title, this.wheel, this.button, this.waitWords, this.close);
        this.addChild(this.dim, this.body);
        // (Its touches are its own: none reach the game under it, a joystick on the stage say.)
        this.eventMode = 'static';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
    }

    public get open(): boolean {
        return this.visible;
    }

    /** New prizes (between spins: a game's amounts grow with it). */
    public setPrizes(prizes: WheelPrize[]): void {
        this.wheel.setPrizes(prizes);
    }

    public show(): void {
        if (this.visible) return;
        this.visible = true;
        this.alpha = 0;
        this.shownFree = null;
        this.refresh();
        gsap.to(this, { alpha: 1, duration: 0.2 });
        const scale = this.body.scale.x;
        gsap.fromTo(this.body.scale, { x: scale * 0.6, y: scale * 0.6 }, { x: scale, y: scale, duration: 0.4, ease: 'back.out(2)' });
        this.options.sound?.open?.();
        this.options.onOpen?.();
    }

    public hide(): void {
        if (!this.visible || this.busy) return;
        this.options.sound?.tap?.();
        gsap.to(this, {
            alpha: 0, duration: 0.18,
            onComplete: () => {
                this.visible = false;
                this.options.onClose?.();
            },
        });
    }

    /** Fills the screen (its rect in this container's parent's space): the wheel as big as fits. */
    public reposition(screen: { x: number; y: number; width: number; height: number }): void {
        this.dim.clear().beginFill(0x000000, 0.7).drawRect(screen.x, screen.y, screen.width, screen.height).endFill();
        const tall = screen.height > screen.width * 1.2;
        const across = 1100;
        const high = 1450;
        const scale = Math.min((screen.width * LUCKY_WHEEL_POPUP.share) / across, (screen.height * (tall ? 0.92 : LUCKY_WHEEL_POPUP.share)) / high);
        this.body.scale.set(scale);
        this.body.position.set(screen.x + screen.width / 2, screen.y + screen.height / 2 + 20 * scale);
    }

    /** Each frame while open: the rays turning, the button's words (free or the video, the wait). */
    public tick(delta: number): void {
        if (!this.visible) return;
        this.rays.rotation += delta * 0.25;
        this.refresh();
    }

    private refresh(): void {
        const free = this.options.free();
        if (free !== this.shownFree) {
            this.shownFree = free;
            this.buttonWords.text = free ? this.options.words.free : this.options.words.video;
            this.video.visible = !free;
            this.buttonWords.x = free ? 0 : 40;
            gsap.killTweensOf(this.button.scale);
            this.button.scale.set(LUCKY_WHEEL_POPUP.buttonScale);
            if (free) gsap.to(this.button.scale, { x: LUCKY_WHEEL_POPUP.buttonScale * 1.06, y: LUCKY_WHEEL_POPUP.buttonScale * 1.06, duration: 0.5, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        }
        const wait = free ? 0 : Math.ceil(this.options.nextFree());
        this.waitWords.visible = !free && wait > 0;
        if (this.waitWords.visible) {
            const time = `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}`;
            this.waitWords.text = this.options.words.next.replace('{time}', time);
        }
        // (No videos to be had: no button that would do nothing; the wait for the free spin still shows.)
        this.button.visible = free || (this.options.videos?.() ?? true);
        this.button.alpha = this.busy ? 0.6 : 1;
        this.close.alpha = this.busy ? 0.4 : 1;
    }

    /** A spin: the free one, or a video first; then the wheel turns and the prize is given. */
    private async spin(): Promise<void> {
        if (this.busy || this.wheel.spinning) return;
        this.busy = true;
        this.options.sound?.tap?.();
        if (this.options.free()) this.options.useFree();
        else if (!(await this.options.watch())) {
            this.busy = false;
            return;
        }
        if (this.destroyed) return;
        this.options.sound?.spin?.();
        const index = this.wheel.pick();
        const prize = await this.wheel.spin(index);
        if (this.destroyed) return;
        this.options.sound?.win?.();
        this.options.onPrize(prize, index, this.wheel.prizePoint(index));
        await this.reveal(prize, index);
        if (this.destroyed) return;
        this.busy = false;
        this.shownFree = null;
    }

    /**
     * The prize shown big: it lifts off its pocket to the middle of the wheel on a burst of rays, its words under it,
     * holds, then drops back into its pocket.
     */
    private reveal(prize: WheelPrize, index: number): Promise<void> {
        const { show, hold } = LUCKY_WHEEL_REVEAL;
        const card = new PIXI.Container();
        const rays = new PIXI.Sprite(wheelArt('Image_Effect_Rotate'));
        rays.anchor.set(0.5);
        rays.tint = 0xfff3b0;
        rays.scale.set(2.4);
        const art = new PIXI.Container();
        if (prize.icon) {
            const icon = typeof prize.icon === 'string' ? PIXI.Sprite.from(prize.icon) : new PIXI.Sprite(prize.icon);
            icon.anchor.set(0.5);
            icon.scale.set(LUCKY_WHEEL_REVEAL.icon / Math.max(1, icon.texture.width, icon.texture.height));
            icon.y = -40;
            art.addChild(icon);
        }
        const words = new PIXI.Text(prize.label, { fontFamily: this.options.font, fontSize: 110, fill: 0xffe14a, stroke: 0x3a1a00, strokeThickness: 16, fontWeight: '900' });
        words.anchor.set(0.5);
        words.y = LUCKY_WHEEL_REVEAL.icon / 2 + 30;
        art.addChild(words);
        card.addChild(rays, art);
        const from = this.body.toLocal(this.wheel.prizePoint(index));
        card.position.copyFrom(from);
        card.scale.set(0.3);
        this.body.addChild(card);
        gsap.to(rays, { rotation: Math.PI * 2, duration: 5, ease: 'none', repeat: -1 });
        return new Promise((resolve) => {
            gsap.timeline({
                onComplete: () => {
                    gsap.killTweensOf(rays);
                    card.destroy({ children: true });
                    resolve();
                },
            })
                .to(card, { x: 0, y: -40, duration: show, ease: 'back.out(1.6)' })
                .to(card.scale, { x: 1, y: 1, duration: show, ease: 'back.out(2.2)' }, '<')
                .fromTo(art, { rotation: -0.2 }, { rotation: 0, duration: 0.7, ease: 'elastic.out(1.3, 0.35)' }, '<0.1')
                .to(card.scale, { x: 1.08, y: 1.08, duration: hold / 2, ease: 'sine.inOut', yoyo: true, repeat: 1 })
                .to(card, { x: from.x, y: from.y, alpha: 0, duration: 0.3, ease: 'power2.in' })
                .to(card.scale, { x: 0.3, y: 0.3, duration: 0.3, ease: 'power2.in' }, '<');
        });
    }

    public override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        gsap.killTweensOf([this, this.body.scale, this.button.scale]);
        super.destroy(options);
    }
}
