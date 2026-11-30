// CleanHud.ts
//
// Over the garage (car-cleanup-ui's art): up top, which car this is (on a shield) and how clean it is (a bar, its share
// in it); big words in the middle when one's done; a line on a ribbon at the foot that says what to do, till it's been
// done; the cash (top right: a stack of notes and its count on a navy panel), notes flying into it when it's paid. Kept inside the
// phone's safe area.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { SliceBar, cash, icon, slice } from './hudArt';
import { StageStrip } from './StageStrip';
import { fit, sprite, text, write } from './parts';

const BAR = { width: 400, height: 50, top: 66 };
const BADGE = { size: 96, in: 2 };
/** The cash: its pill's size, from the top right corner. */
const CASH = { width: 140, height: 48, right: 14, top: 44, coin: 52 };
/** The hint's line (up from the foot, over the toolbar), its size; a toast's line, how long it stays (s). */
const HINT = { up: 250, size: 30, toastUp: 330, toastFor: 1.6 };

export class CleanHud extends PIXI.Container {
    private readonly top = new PIXI.Container();
    private readonly bar = new SliceBar(BAR.width, BAR.height);
    /** This car's stages, under the bar. */
    public readonly stages = new StageStrip();
    private readonly share = text('0%', 30, 0xffffff, 0x12263e, 7);
    private readonly carNumber = text('1', 38, 0xffffff, 0x123a7a, 7);
    private readonly banner = new PIXI.Container();
    private readonly bannerText = text('', 66, 0xfff27a, 0x0a3a6a, 12);
    private readonly hint = text('', HINT.size, 0xffffff, 0x12263e, 6);
    /** The hint on its ribbon. */
    private readonly hintBox = new PIXI.Container();
    private hintBack: PIXI.NineSlicePlane | null = null;
    private readonly toastText = text('', 32, 0xffe27a, 0x5a1a0a, 8);
    private shown = -1;
    private readonly cash = new PIXI.Container();
    private readonly cashCount = text('0', 24, 0xffffff, 0x1c1d33, 5);
    private readonly cashCoin = cash(CASH.coin);
    private cashShown = 0;
    private readonly flying: PIXI.Container[] = [];
    /** What shows over everything (the scene puts it on top): the hint, the toast, the big words, cash flying. */
    public readonly front = new PIXI.Container();

    public constructor() {
        super();
        const badge = sprite('Slider_Level02_Icon_Badge_Blue', BADGE.size);
        badge.x = -BAR.width / 2 + BADGE.in;
        this.carNumber.position.set(badge.x, -2);
        this.bar.x = BADGE.size * 0.22;
        this.share.position.set(this.bar.x, -1);
        this.stages.y = BAR.height / 2 + 46;
        // (Under the bar's middle, not the shield's and the bar's.)
        this.stages.x = BADGE.size * 0.22;
        this.top.addChild(this.stages, this.bar, this.share, badge, this.carNumber);
        this.banner.addChild(this.bannerText);
        this.banner.visible = false;
        this.hintBox.alpha = 0;
        this.hintBox.addChild(this.hint);
        this.toastText.alpha = 0;
        const pill = slice('panel', CASH.width, CASH.height);
        this.cashCoin.x = -CASH.width / 2 + 6;
        this.cashCount.x = 12;
        this.cash.addChild(pill, this.cashCoin, this.cashCount);
        this.addChild(this.top, this.cash);
        this.front.addChild(this.hintBox, this.toastText, this.banner);
        this.front.eventMode = 'none';
        this.eventMode = 'none';
    }

    /** Which car this is (counting all cleaned). */
    public setCar(number: number): void {
        write(this.carNumber, String(number), BADGE.size - 26);
    }

    /** How clean it is (0 to 1). */
    public setClean(share: number): void {
        const percent = Math.floor(share * 100);
        this.bar.setShare(share, share >= 1);
        if (percent === this.shown) return;
        this.shown = percent;
        write(this.share, `${percent}%`);
    }

    /** Whether the progress (shield, bar, stages) and the cash show; one newly shown pops in. */
    public showParts(progress: boolean, cash: boolean): void {
        for (const [part, on] of [[this.top, progress], [this.cash, cash]] as const) {
            if (part.visible === on) continue;
            part.visible = on;
            if (!on) continue;
            const size = part.scale.x;
            gsap.fromTo(part.scale, { x: size * 0.5, y: size * 0.5 }, { x: size, y: size, duration: 0.4, ease: 'back.out(2.5)' });
            gsap.fromTo(part, { alpha: 0 }, { alpha: 1, duration: 0.25 });
        }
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
        const coin = cash(62);
        const label = text(`+${amount}`, 34, 0xfff27a, 0x5a3a00, 7);
        label.anchor.set(0, 0.5);
        label.x = 30;
        pop.addChild(coin, label);
        pop.position.set(from.x, from.y);
        this.front.addChild(pop);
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
        gsap.killTweensOf([this.hintBox, this.hintBox.scale]);
        if (!words) {
            gsap.to(this.hintBox, { alpha: 0, duration: 0.3 });
            return;
        }
        this.hint.text = words;
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        if (screen) fit(this.hint, screen.width - 100);
        // The ribbon as wide as the words.
        this.hintBack?.destroy();
        this.hintBack = slice('hint', this.hint.width + 70, 64, 0.8);
        this.hintBox.addChildAt(this.hintBack, 0);
        gsap.to(this.hintBox, { alpha: 1, duration: 0.3 });
        gsap.fromTo(this.hintBox.scale, { x: 0.9, y: 0.9 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(2)' });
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
        // (Clear of the cash with room to spare: never touching it.)
        this.top.scale.set(Math.max(0.5, Math.min(1, (width - 2 * (CASH.width + CASH.right + 34)) / (BAR.width + 60))));
        this.cash.position.set(topLeft.x + width - CASH.right - CASH.width / 2, topLeft.y + CASH.top);
        this.hintBox.position.set(center.x, topLeft.y + height - HINT.up);
        this.toastText.position.set(center.x, topLeft.y + height - HINT.toastUp);
        this.banner.position.set(center.x, topLeft.y + height * 0.3);
    }

    public override destroy(): void {
        gsap.killTweensOf([this.banner, this.banner.scale, this.hintBox, this.hintBox.scale, this.toastText, this.toastText.scale, this.cash.scale]);
        for (const pop of this.flying) gsap.killTweensOf([pop, pop.scale, ...pop.children]);
        this.front.destroy({ children: true });
        super.destroy({ children: true });
    }
}
