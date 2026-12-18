// CashOffer.ts
//
// Cash for a rewarded video, on a HUD card while playing, the cosmetic offer's twin on the other side of the screen: x2 a
// level-up's cash or a task's payout just paid, or a bag of cash now and then. The bills on a slow shine, what it gives on the
// strip under them, "x2" on its corner when it doubles, the video's badge on the other. It pops in, and a tap asks the scene
// (which plays the video and pays). Nothing stops for it: left alone, it goes by itself (no claim screen).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { UiKit } from './UiKit';
import { UiAnim } from './UiAnim';
import { tagBadge } from './TabBar';
import { DigAudio } from '../audio/DigAudio';
import { shortMoney } from '../utils/Numbers';
import { COSMETIC_OFFER_SIZE } from './CosmeticOffer';

/** As big as the cosmetic offer. */
export const CASH_OFFER_SIZE = COSMETIC_OFFER_SIZE;
const LOOK = {
    frameScale: 0.75, inset: 9, strip: 42, picture: 96, pictureY: -22, shine: 190, words: 25, wordsY: 59,
    badge: 50, video: 36, badgeX: 60, badgeY: -70, bob: 5,
};
const BADGE = 0xffc83a;
/** Its colours: gold for a double, green for a bag. */
const COLORS = { double: { outer: 0xd89a1f, inner: 0xffe49a }, bag: { outer: 0x2f9e2a, inner: 0xb6f58a } };

/** What it offers: x2 a level-up's cash or a task's payout, or a bag of cash. */
export type CashKind = 'level' | 'task' | 'bag';

function frame(name: string, borders: [number, number, number, number], width: number, height: number): PIXI.NineSlicePlane {
    const plane = new PIXI.NineSlicePlane(PIXI.Texture.from(name), ...borders);
    plane.scale.set(LOOK.frameScale);
    plane.width = width / LOOK.frameScale;
    plane.height = height / LOOK.frameScale;
    return plane;
}

function sprite(name: string, size: number): PIXI.Sprite {
    const made = PIXI.Sprite.from(name);
    made.anchor.set(0.5);
    made.scale.set(size / Math.max(made.texture.width, made.texture.height, 1));
    return made;
}

export class CashOffer extends PIXI.Container {
    /** Shrinks it to fit its spot (fit()), apart from its pop-in on its own scale and its pulse on the body's. */
    private readonly fitted = new PIXI.Container();
    private readonly body = new PIXI.Container();
    private readonly outer: PIXI.NineSlicePlane;
    private readonly inner: PIXI.NineSlicePlane;
    private readonly picture = new PIXI.Container();
    private readonly bills = sprite('ItemIcon_Money_Bill', LOOK.picture);
    private readonly coins = sprite('ItemIcon_Money_Coin', LOOK.picture * 0.55);
    private readonly words: PIXI.Text;
    private readonly double = tagBadge('x2', -LOOK.badgeX + 14, LOOK.badgeY + 2);
    private shown?: { kind: CashKind; amount: number };

    public constructor(private readonly onTap: () => void) {
        super();
        const { width, height } = CASH_OFFER_SIZE;
        this.outer = frame('CardFrame03_n_Bg', [30, 29, 30, 33], width, height);
        this.outer.position.set(-width / 2, -height / 2);
        const innerWidth = width - LOOK.inset * 2;
        const innerHeight = height - LOOK.inset - LOOK.strip;
        this.inner = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], innerWidth, innerHeight);
        this.inner.position.set(-innerWidth / 2, -height / 2 + LOOK.inset);
        const shine = sprite('Image_Effect_Rotate', LOOK.shine);
        shine.y = LOOK.pictureY;
        shine.alpha = 0.55;
        const inside = new PIXI.Graphics().beginFill(0xffffff).drawRoundedRect(this.inner.x + 2, this.inner.y + 2, innerWidth - 4, innerHeight - 4, 12).endFill();
        shine.mask = inside;
        gsap.to(shine, { rotation: Math.PI * 2, duration: 9, ease: 'none', repeat: -1 });
        this.coins.position.set(30, 22);
        this.picture.addChild(this.bills, this.coins);
        this.picture.y = LOOK.pictureY;
        this.words = new PIXI.Text('', new PIXI.TextStyle({
            fontFamily: UiKit.fontFamily('primary'), fontSize: LOOK.words, fill: 0xffffff, stroke: 0x1d140e, strokeThickness: 5, lineJoin: 'round',
        }));
        this.words.anchor.set(0.5);
        this.words.y = LOOK.wordsY;
        this.body.addChild(this.outer, this.inner, inside, shine, this.picture, this.words);
        if (PlatformHandler.ENABLE_VIDEO_ADS) {
            const badge = sprite('BorderFrame_Circle60', LOOK.badge);
            badge.tint = BADGE;
            badge.position.set(LOOK.badgeX, LOOK.badgeY);
            const video = sprite('ItemIcon_Video', LOOK.video);
            video.position.copyFrom(badge.position);
            this.body.addChild(badge, video);
        }
        this.body.addChild(this.double);
        this.fitted.addChild(this.body);
        this.addChild(this.fitted);
        this.hitArea = new PIXI.Rectangle(-width / 2, -height / 2, width, height);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        // Taps on HUD buttons must not also start the movement joystick underneath.
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            DigAudio.play('click');
            this.onTap();
        });
        this.visible = false;
    }

    /** Its reach at its biggest (the pulse), from its centre: the video badge sticks out over the top. */
    public static get reach(): { width: number; above: number; below: number } {
        const pulse = 1.05;
        const { width, height } = CASH_OFFER_SIZE;
        return { width: width * pulse, above: Math.max(height / 2, -LOOK.badgeY + LOOK.badge / 2) * pulse, below: height / 2 * pulse };
    }

    /** Shrinks it (and where it's tapped) to `scale` of its size. */
    public fit(scale: number): void {
        if (this.fitted.scale.x === scale) return;
        this.fitted.scale.set(scale);
        const { width, height } = CASH_OFFER_SIZE;
        this.hitArea = new PIXI.Rectangle(-width / 2 * scale, -height / 2 * scale, width * scale, height * scale);
    }

    /** What's offered: its kind and the cash it pays. */
    public get offered(): { kind: CashKind; amount: number } | undefined {
        return this.shown;
    }

    /** Pops in offering `amount` (a double: x2 on its corner, "+$" what it adds). */
    public offer(kind: CashKind, amount: number): void {
        this.shown = { kind, amount };
        const colors = kind === 'bag' ? COLORS.bag : COLORS.double;
        this.outer.tint = colors.outer;
        this.inner.tint = colors.inner;
        this.double.visible = kind !== 'bag';
        this.words.text = `+${shortMoney(amount)}`;
        this.words.scale.set(1);
        this.words.scale.set(Math.min(1, (CASH_OFFER_SIZE.width - 16) / Math.max(this.words.width, 1)));
        this.stop();
        this.visible = true;
        gsap.fromTo(this.scale, { x: 0, y: 0 }, { x: 1, y: 1, duration: 0.45, ease: 'back.out(2.4)' });
        gsap.to(this.picture, { y: LOOK.pictureY - LOOK.bob, duration: 0.7, yoyo: true, repeat: -1, ease: 'sine.inOut' });
        gsap.to(this.body.scale, { x: 1.05, y: 1.05, duration: 0.65, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    }

    public hide(): void {
        if (!this.shown) return;
        this.shown = undefined;
        this.stop();
        gsap.to(this.scale, { x: 0, y: 0, duration: 0.25, ease: 'back.in(1.8)', onComplete: () => {
            if (!this.shown) this.visible = false;
        } });
    }

    private stop(): void {
        gsap.killTweensOf([this.scale, this.body.scale, this.picture]);
        this.scale.set(1);
        this.body.scale.set(1);
        this.picture.y = LOOK.pictureY;
    }

    public override destroy(): void {
        UiAnim.kill(this);
        super.destroy({ children: true });
    }
}
