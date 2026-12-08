// RewardChest.ts
//
// A rewarded chest any game can put on its HUD: a chest that charges (REWARD_CHEST.charge seconds, the time on a dark
// pill under it), then wiggles on its rays with a green OPEN pill (a video's icon on it). A tap then plays the game's
// rewarded video (`watch()`); watched, the scene dims and the open chest, full of coins, pops up in the middle of the
// screen; the game gives its prize at once (`give()`: cash, gems, whatever it gives; it says what, over the chest), the
// coins fly to the game's money (`moneyAt()`, `onCoin()`), and it charges again. A tap while it charges: a shake. Its art is in ./assets; load it first (RewardChest.load()).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { bakedIcon, smoothDownscale } from '../BakedIcon';
import ChestClosed from './assets/ChestClosed.png';
import ChestOpen from './assets/ChestOpen.png';
import ItemIcon_Video from './assets/ItemIcon_Video.png';
import Image_Effect_Rotate from './assets/Image_Effect_Rotate.png';
import Button01_l_Green from './assets/Button01_l_Green.png';
import ItemIcon_Money_Coin from './assets/ItemIcon_Money_Coin.png';
import { smoothPill as pill, greenPill } from '../SmoothPill';

const URLS: Record<string, string> = { ChestClosed, ChestOpen, ItemIcon_Video, Image_Effect_Rotate, Button01_l_Green, ItemIcon_Money_Coin };
const art = (name: string): PIXI.Texture => PIXI.Texture.from(URLS[name]);

/** How long it charges (s), its open show (s), how big it pops open. */
export const REWARD_CHEST = { charge: 30, show: 1.4, pop: 1.6 };

/**
 * Its opening, over the dimmed scene: the open chest's width (a share of the screen's shorter side), how many coins fly
 * out, between each one's flight (s), a flight (s), how long it stays once they're in (s).
 */
export const REWARD_CHEST_SHOW = { size: 0.5, coins: 12, stagger: 0.06, flight: 0.5, hold: 0.35 };

export interface RewardChestOptions {
    /** Across (px). */
    size: number;
    font: string;
    /** The pill's words when it's ready. */
    openWords?: string;
    /** The rewarded video: true once watched. */
    watch(): Promise<boolean>;
    /** The prize, given now: what it was (the words that float up, e.g. "+$540"). */
    give(): string;
    /** The screen's rect, in the space of the chest's parent (its opening fills it). */
    screen(): { x: number; y: number; width: number; height: number };
    /** Where the game's money is on screen (global), for the coins to fly to; none: they fly off the top. */
    moneyAt?(): PIXI.IPointData | null;
    /** A coin's texture (the game's own); none: the chest's coin. */
    coin?: PIXI.Texture;
    /** Coin `index` of `count` landed (the game's counter climbs a share). */
    onCoin?(index: number, count: number): void;
    /** Sounds (optional): tapped while charging, opened, ready. */
    sound?: Partial<Record<'wait' | 'open' | 'ready', () => void>>;
}

export class RewardChest extends PIXI.Container {
    public static load(): Promise<unknown> {
        return PIXI.Assets.load(Object.values(URLS)).then((loaded) => {
            for (const url of Object.values(URLS)) smoothDownscale(PIXI.Texture.from(url));
            return loaded;
        });
    }

    private readonly rays = new PIXI.Sprite(art('Image_Effect_Rotate'));
    private readonly chest = new PIXI.Sprite(art('ChestClosed'));
    private readonly waitPill: PIXI.Sprite;
    private readonly waitWords: PIXI.Text;
    private readonly ready = new PIXI.Container();
    private readonly closedScale: number;
    private readyAt: number;
    private busy = false;
    /** Its opening's on over the screen; it was shown before it (no pop-in after). */
    private showing = false;
    private wasShown = false;
    private wasReady = false;
    private clock = 0;

    constructor(private readonly options: RewardChestOptions) {
        super();
        const { size, font } = options;
        this.readyAt = performance.now() + REWARD_CHEST.charge * 1000;
        this.rays.anchor.set(0.5);
        this.rays.scale.set((size * 1.7) / 270);
        this.rays.tint = 0xfff0a0;
        this.chest.anchor.set(0.5, 0.6);
        this.closedScale = size / this.chest.texture.width;
        this.chest.scale.set(this.closedScale);
        // (Charging: a dark pill, the time on it. Ready: the green button, a video's icon and OPEN.)
        const pillWidth = size * 1.05;
        const pillHeight = size * 0.34;
        this.waitPill = pill(pillWidth, pillHeight, 'rgba(20, 22, 34, 0.85)', '#ffffff');
        this.waitWords = new PIXI.Text('', { fontFamily: font, fontSize: Math.round(pillHeight * 0.62), fill: 0xffffff, fontWeight: '900' });
        this.waitWords.anchor.set(0.5);
        const green = greenPill(art('Button01_l_Green'), pillWidth, pillHeight);
        const video = bakedIcon(art('ItemIcon_Video'), pillHeight * 0.9);
        video.x = -pillWidth / 2 + pillHeight * 0.45;
        const words = new PIXI.Text(options.openWords ?? 'OPEN', { fontFamily: font, fontSize: Math.round(pillHeight * 0.6), fill: 0xffffff, stroke: 0x0c5a14, strokeThickness: 4, fontWeight: '900' });
        words.anchor.set(0.5);
        words.x = pillHeight * 0.3;
        words.y = -2;
        this.ready.addChild(green, video, words);
        for (const under of [this.waitPill, this.waitWords, this.ready]) under.y = size * 0.42;
        this.addChild(this.rays, this.chest, this.waitPill, this.waitWords, this.ready);
        this.hitArea = new PIXI.Rectangle(-size * 0.6, -size * 0.6, size * 1.2, size * 1.25);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            void this.tap();
        });
        this.refresh();
    }

    /** Seconds till it's ready (0: it is). */
    public get chargeLeft(): number {
        return Math.max(0, (this.readyAt - performance.now()) / 1000);
    }

    /** Shown (popping in) or hidden. */
    public show(on: boolean): void {
        // (Hidden while its opening plays over the screen.)
        if (this.showing) on = false;
        if (on && !this.visible && !this.wasShown) gsap.fromTo(this.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.5)' });
        this.visible = on;
        this.wasShown = on || this.showing;
    }

    /** Ready now (debug). */
    public chargeNow(): void {
        this.readyAt = performance.now();
    }

    public tick(delta: number): void {
        this.clock += delta;
        this.refresh();
        if (this.busy) return;
        const ready = this.chargeLeft <= 0;
        if (ready) {
            this.rays.rotation += delta * 0.8;
            // (A wiggle every so often, and a breath between.)
            const t = this.clock % 2.2;
            this.chest.rotation = t < 0.5 ? Math.sin(t * Math.PI * 8) * 0.12 * (1 - t / 0.5) : 0;
            this.ready.scale.set(1 + Math.sin(this.clock * 5) * 0.04);
        } else this.chest.rotation = 0;
    }

    private refresh(): void {
        const ready = this.chargeLeft <= 0 && !this.busy;
        if (ready && !this.wasReady) {
            this.options.sound?.ready?.();
            gsap.fromTo(this.chest.scale, { x: this.closedScale * 1.3, y: this.closedScale * 1.3 }, { x: this.closedScale, y: this.closedScale, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
        }
        this.wasReady = ready;
        this.rays.visible = ready;
        this.ready.visible = ready;
        this.waitPill.visible = this.waitWords.visible = !ready && !this.busy;
        if (this.waitWords.visible) {
            const left = Math.ceil(this.chargeLeft);
            this.waitWords.text = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
        }
        this.chest.alpha = ready || this.busy ? 1 : 0.75;
    }

    private async tap(): Promise<void> {
        if (this.busy) return;
        if (this.chargeLeft > 0) {
            this.options.sound?.wait?.();
            gsap.fromTo(this.chest, { x: -6 }, { x: 0, duration: 0.4, ease: 'elastic.out(1.2, 0.3)' });
            return;
        }
        this.busy = true;
        // (A video that fails outright counts as not watched: the chest must stay tappable.)
        const watched = await this.options.watch().catch((error: unknown) => { console.warn('RewardChest: video failed', error); return false; });
        if (this.destroyed) return;
        if (!watched) {
            this.busy = false;
            return;
        }
        this.open();
    }

    /**
     * Opened: the scene dims, the open chest pops up big in the middle of the screen on its rays, the prize's words over it;
     * its coins burst out and fly to the game's money (each landing: `onCoin`); then it all fades and the chest charges again.
     */
    private open(): void {
        const words = this.options.give();
        this.options.sound?.open?.();
        this.chest.rotation = 0;
        this.showing = true;
        this.visible = false;
        const layer = this.parent ?? this;
        const screen = this.options.screen();
        const across = Math.min(screen.width, screen.height);
        const cx = screen.x + screen.width / 2;
        const cy = screen.y + screen.height * 0.45;
        const show = new PIXI.Container();
        const dim = new PIXI.Graphics().beginFill(0x000000, 0.7).drawRect(screen.x, screen.y, screen.width, screen.height).endFill();
        dim.eventMode = 'static';
        dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        const rays = new PIXI.Sprite(art('Image_Effect_Rotate'));
        rays.anchor.set(0.5);
        rays.position.set(cx, cy);
        rays.tint = 0xfff0a0;
        const raysScale = (across * 1.1) / 270;
        const chest = new PIXI.Sprite(art('ChestOpen'));
        chest.anchor.set(0.5);
        chest.position.set(cx, cy);
        const chestScale = (across * REWARD_CHEST_SHOW.size) / chest.texture.width;
        const said = new PIXI.Text(words, { fontFamily: this.options.font, fontSize: Math.round(across * 0.11), fill: 0xffe14a, stroke: 0x3a1a00, strokeThickness: 12, fontWeight: '900' });
        said.anchor.set(0.5);
        said.position.set(cx, cy - across * 0.3);
        show.addChild(dim, rays, chest, said);
        layer.addChild(show);
        const coins = REWARD_CHEST_SHOW.coins;
        const coinSize = across * 0.08;
        const timeline = gsap.timeline({
            onComplete: () => {
                gsap.killTweensOf(rays);
                show.destroy({ children: true });
                this.showing = false;
                this.chest.scale.set(this.closedScale);
                this.readyAt = performance.now() + REWARD_CHEST.charge * 1000;
                this.busy = false;
                this.wasReady = false;
            },
        });
        gsap.to(rays, { rotation: Math.PI * 2, duration: 6, ease: 'none', repeat: -1 });
        timeline
            .fromTo(dim, { alpha: 0 }, { alpha: 1, duration: 0.2 })
            .fromTo(rays.scale, { x: 0, y: 0 }, { x: raysScale, y: raysScale, duration: 0.45, ease: 'back.out(1.8)' }, '<')
            .fromTo(chest.scale, { x: 0, y: 0 }, { x: chestScale, y: chestScale, duration: 0.5, ease: 'back.out(2.2)' }, '<0.05')
            .fromTo(chest, { rotation: -0.25 }, { rotation: 0, duration: 0.8, ease: 'elastic.out(1.3, 0.35)' }, '<')
            .fromTo(said.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(3)' }, '<0.2');
        // (The coins: out of the chest in a burst, then each to the money, one after another.)
        const burstAt = timeline.duration();
        const target = this.options.moneyAt?.();
        const to = target ? layer.toLocal(target) : new PIXI.Point(cx, screen.y - 40);
        for (let k = 0; k < coins; k++) {
            const coin = new PIXI.Sprite(this.options.coin ?? art('ItemIcon_Money_Coin'));
            coin.anchor.set(0.5);
            coin.scale.set(0);
            coin.position.set(cx, cy - across * 0.05);
            show.addChild(coin);
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
            const reach = across * (0.18 + Math.random() * 0.14);
            const size = coinSize / Math.max(1, coin.texture.width);
            const out = burstAt + k * 0.02;
            const fly = burstAt + 0.45 + k * REWARD_CHEST_SHOW.stagger;
            timeline
                .to(coin.scale, { x: size, y: size, duration: 0.25, ease: 'back.out(3)' }, out)
                .to(coin, { x: cx + Math.cos(angle) * reach, y: cy + Math.sin(angle) * reach, duration: 0.4, ease: 'power2.out' }, out)
                .to(coin, {
                    x: to.x, y: to.y, duration: REWARD_CHEST_SHOW.flight, ease: 'power2.in',
                    onComplete: () => {
                        coin.visible = false;
                        this.options.onCoin?.(k, coins);
                    },
                }, fly)
                .to(coin.scale, { x: size * 0.6, y: size * 0.6, duration: REWARD_CHEST_SHOW.flight, ease: 'power2.in' }, fly);
        }
        timeline.to(show, { alpha: 0, duration: 0.3 }, `>${REWARD_CHEST_SHOW.hold}`);
    }

    public override destroy(options?: boolean | PIXI.IDestroyOptions): void {
        gsap.killTweensOf([this.scale, this.chest, this.chest.scale]);
        super.destroy(options);
    }
}
