// CleanHud.ts
//
// Over the garage: up top, which car this is (a badge) and how clean it is (a bar, its share in it); big words in the
// middle when one's done; and a line at the foot that says what to do (scrub the car; drag beside it to turn it), till
// it's been done; the cash (top right: a coin and its count), coins flying into it when it's paid. Kept inside the
// phone's safe area.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { HudBar } from './HudBar';
import { fit, frame, sprite, text, write } from './parts';

const BAR = { width: 420, height: 46, top: 70, color: 0x35c7ff, done: 0x5cf03c };
const BADGE = { size: 82, in: 4 };
/** The cash: its pill's size, from the top right corner. */
const CASH = { width: 170, height: 52, right: 14, top: 44, coin: 58 };
/** The hint's line (up from the foot, over the toolbar), its size; a toast's line, how long it stays (s). */
const HINT = { up: 250, size: 30, toastUp: 330, toastFor: 1.6 };

export class CleanHud extends PIXI.Container {
    private readonly top = new PIXI.Container();
    private readonly bar = new HudBar(BAR.width, BAR.height, BAR.color);
    private readonly share = text('0%', 30, 0xffffff, 0x0a2a4a, 7);
    private readonly label = text('CLEAN', 22, 0xbfeaff, 0x0a2a4a, 5);
    private readonly carNumber = text('1', 34, 0xffffff, 0x1f49a8, 7);
    private readonly banner = new PIXI.Container();
    private readonly bannerText = text('', 66, 0xfff27a, 0x0a3a6a, 12);
    private readonly hint = text('', HINT.size, 0xffffff, 0x0a2a4a, 7);
    private readonly toastText = text('', 32, 0xffe27a, 0x5a1a0a, 8);
    private shown = -1;
    private readonly cash = new PIXI.Container();
    private readonly cashCount = text('0', 30, 0xffffff, 0x1c1d33, 6);
    private readonly cashCoin = sprite('ResourceBar_Single_Icon_Coin', CASH.coin);
    private cashShown = 0;
    private readonly flying: PIXI.Container[] = [];

    public constructor() {
        super();
        this.bar.x = -BAR.width / 2;
        this.bar.setFrom(BADGE.size / 2 - BADGE.in);
        const badge = sprite('Slider_Level02_Icon_Badge_Blue', BADGE.size);
        badge.x = -BAR.width / 2 + BADGE.in;
        this.carNumber.position.set(badge.x, -2);
        this.share.y = -2;
        this.label.position.set(0, -BAR.height / 2 - 14);
        this.top.addChild(this.bar, this.label, this.share, badge, this.carNumber);
        this.banner.addChild(this.bannerText);
        this.banner.visible = false;
        this.hint.alpha = 0;
        this.toastText.alpha = 0;
        const pill = frame('ResourceBar_Single_Bg', [11, 11, 11, 11], CASH.width, CASH.height);
        pill.tint = 0x1c1d33;
        this.cashCoin.x = -CASH.width / 2 + 4;
        this.cashCount.x = 12;
        this.cash.addChild(pill, this.cashCoin, this.cashCount);
        this.addChild(this.top, this.cash, this.hint, this.toastText, this.banner);
        this.eventMode = 'none';
    }

    /** Which car this is (counting all cleaned). */
    public setCar(number: number): void {
        write(this.carNumber, String(number), BADGE.size - 26);
    }

    /** How clean it is (0 to 1). */
    public setClean(share: number): void {
        const percent = Math.floor(share * 100);
        this.bar.setShare(share);
        this.bar.setColor(share >= 1 ? BAR.done : BAR.color);
        if (percent === this.shown) return;
        this.shown = percent;
        write(this.share, `${percent}%`);
    }

    /** The cash as it is (no coins flying). */
    public setCash(amount: number): void {
        this.cashShown = amount;
        write(this.cashCount, String(amount), CASH.width - 70);
    }

    /**
     * Paid: a coin and its amount pop up at `from` (this container's space), the coin flies to the cash, which counts up
     * and bounces as it lands.
     */
    public pay(amount: number, from: PIXI.IPointData, total: number): void {
        const pop = new PIXI.Container();
        const coin = sprite('Icon_Coin', 54);
        const label = text(`+${amount}`, 34, 0xfff27a, 0x5a3a00, 7);
        label.anchor.set(0, 0.5);
        label.x = 30;
        pop.addChild(coin, label);
        pop.position.set(from.x, from.y);
        this.addChild(pop);
        this.flying.push(pop);
        const target = this.cash.toGlobal(this.cashCoin.position);
        const to = this.toLocal(target);
        const timeline = gsap.timeline({
            onComplete: () => {
                this.flying.splice(this.flying.indexOf(pop), 1);
                pop.destroy({ children: true });
                this.setCash(total);
                gsap.fromTo(this.cash.scale, { x: 1.18, y: 1.18 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
            },
        });
        timeline.fromTo(pop.scale, { x: 0.3, y: 0.3 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(2.5)' });
        timeline.to(pop, { y: from.y - 50, duration: 0.35, ease: 'power1.out' }, 0);
        timeline.to(label, { alpha: 0, duration: 0.2 }, 0.65);
        timeline.to(pop, { x: to.x, y: to.y, duration: 0.55, ease: 'power2.in' }, 0.7);
        timeline.to(pop.scale, { x: 0.6, y: 0.6, duration: 0.55, ease: 'power2.in' }, 0.7);
    }

    /** Big words in the middle for a moment. */
    public announce(words: string, seconds = 1.2): void {
        gsap.killTweensOf([this.banner, this.banner.scale]);
        this.bannerText.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.bannerText, screen.width - 60);
        this.banner.visible = true;
        this.banner.alpha = 1;
        this.banner.scale.set(0.3);
        gsap.to(this.banner.scale, { x: 1, y: 1, duration: 0.4, ease: 'back.out(2.4)' });
        gsap.to(this.banner, { alpha: 0, duration: 0.3, delay: seconds, onComplete: () => void (this.banner.visible = false) });
    }

    /** What to do, at the foot ('' : gone). */
    public setHint(words: string): void {
        gsap.killTweensOf(this.hint);
        if (!words) {
            gsap.to(this.hint, { alpha: 0, duration: 0.3 });
            return;
        }
        this.hint.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.hint, screen.width - 40);
        gsap.to(this.hint, { alpha: 1, duration: 0.3 });
    }

    /** A word for a moment, over the hint (what's in the way of the tool in hand). */
    public toast(words: string): void {
        gsap.killTweensOf([this.toastText, this.toastText.scale]);
        this.toastText.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.toastText, screen.width - 40);
        const size = this.toastText.scale.x;
        this.toastText.alpha = 1;
        gsap.fromTo(this.toastText.scale, { x: size * 0.6, y: size * 0.6 }, { x: size, y: size, duration: 0.3, ease: 'back.out(2.5)' });
        gsap.to(this.toastText, { alpha: 0, duration: 0.3, delay: HINT.toastFor });
    }

    public reposition(): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (!screen) return;
        const { topLeft, width, height, center } = screen;
        this.top.position.set(center.x, topLeft.y + BAR.top);
        // (Narrow: the bar smaller, clear of the cash at the right.)
        this.top.scale.set(Math.max(0.55, Math.min(1, (width - 2 * (CASH.width + CASH.right + 6)) / (BAR.width + 40))));
        this.cash.position.set(topLeft.x + width - CASH.right - CASH.width / 2, topLeft.y + CASH.top);
        this.hint.position.set(center.x, topLeft.y + height - HINT.up);
        this.toastText.position.set(center.x, topLeft.y + height - HINT.toastUp);
        this.banner.position.set(center.x, topLeft.y + height * 0.3);
    }

    public override destroy(): void {
        gsap.killTweensOf([this.banner, this.banner.scale, this.hint, this.toastText, this.toastText.scale, this.cash.scale]);
        for (const pop of this.flying) gsap.killTweensOf([pop, pop.scale, ...pop.children]);
        super.destroy({ children: true });
    }
}
