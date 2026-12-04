// DigWheel.ts
//
// Dig's wheel of fortune (core/ui/wheel: the wheel, its window, its button and their art): a reward always there, its
// button on the right of the screen. A free spin every DIG_WHEEL.freeEvery seconds; any more for a rewarded video. The
// prizes grow with the mine: cash (so many cash chests' worth where the miner is), and a POWER SURGE (started once the
// window's closed, so none of it's spent behind it). Given at once, no claim screen.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import type { WheelPrize } from 'core/ui/wheel/LuckyWheel';
import { LuckyWheelPopup } from 'core/ui/wheel/LuckyWheelPopup';
import { LuckyWheelButton } from 'core/ui/wheel/LuckyWheelButton';
import { RewardChest } from 'core/ui/chest/RewardChest';
import { DigProgress } from '../data/DigProgress';
import { shortMoney } from '../utils/Numbers';
import { UiKit } from './UiKit';
import { DigAudio } from '../audio/DigAudio';
import { watchRewardedVideo } from '../ads/RewardedVideo';
import { GameAnalytics } from '../analytics/GameAnalytics';

/** On (debug); from which player level its button shows; a free spin's wait (s); the button's size, where (share of the height). */
export const DIG_WHEEL = { on: true, fromLevel: 1, freeEvery: 300, button: 96, at: 0.5 };

/** The rewarded chest under the wheel's button (core/ui/chest): on (debug); a video opens it for so many cash chests' worth. */
export const DIG_CHEST = { on: true, chests: 2, size: 88, gap: 140 };

/** The pockets round the wheel: cash (so many chests' worth) or a power surge, how likely, the icon (the UI atlas). */
const POCKETS: { kind: 'cash' | 'surge'; chests: number; weight: number; icon: string }[] = [
    { kind: 'cash', chests: 2, weight: 18, icon: 'ItemIcon_Money_Coin' },
    { kind: 'surge', chests: 0, weight: 12, icon: 'ItemIcon_Star_Gold' },
    { kind: 'cash', chests: 1, weight: 24, icon: 'ItemIcon_Money_Coin' },
    { kind: 'cash', chests: 5, weight: 8, icon: 'ItemIcon_Money_Bill' },
    { kind: 'cash', chests: 3, weight: 14, icon: 'ItemIcon_Money_Coin' },
    { kind: 'surge', chests: 0, weight: 6, icon: 'ItemIcon_Star_Gold' },
    { kind: 'cash', chests: 1.5, weight: 16, icon: 'ItemIcon_Money_Coin' },
    { kind: 'cash', chests: 10, weight: 2, icon: 'ItemIcon_Bag_Brown' },
];

/** What the scene does: a cash chest's worth now; cash given (shown); a power surge started. */
export interface DigWheelActions {
    chest(): number;
    cash(amount: number, words?: string): void;
    /** The HUD's money: where it is (global), held back till the chest's coins land, let go a share a coin. */
    moneyAt(): PIXI.IPointData | null;
    hold(amount: number): void;
    release(amount: number): void;
    /** Where the wheel's button goes (its centre), clear of the HUD; null: the right edge, mid-height. */
    spot(width: number, above: number, chestGap: number, chestBelow: number): PIXI.IPointData | null;
    surge(): void;
}

export class DigWheel extends PIXI.Container {
    public readonly popup: LuckyWheelPopup;
    private readonly button: LuckyWheelButton;
    /** The rewarded chest, under the wheel's button. */
    public readonly chest: RewardChest;
    /** The chest's cash on its way in (held off the counter). */
    private chestCash = 0;
    private surgeWaiting = false;
    private seen = false;

    /** `blocked`: another window's open (the button hides). */
    constructor(private readonly actions: DigWheelActions, private readonly blocked: () => boolean) {
        super();
        const font = UiKit.fontFamily('primary');
        this.popup = new LuckyWheelPopup(this.prizes(), {
            title: 'LUCKY WHEEL',
            words: { free: 'FREE SPIN', video: 'SPIN', next: 'FREE SPIN IN {time}' },
            font,
            free: () => DigProgress.wheelFreeIn <= 0,
            nextFree: () => DigProgress.wheelFreeIn,
            useFree: () => {
                DigProgress.useWheelFree(DIG_WHEEL.freeEvery);
                GameAnalytics.wheel('free');
            },
            watch: async () => {
                const watched = await watchRewardedVideo('lucky wheel');
                GameAnalytics.wheel(watched ? 'video' : 'no-video');
                return watched;
            },
            onPrize: (_prize, index) => this.give(index),
            sound: {
                tick: () => DigAudio.play('click'),
                spin: () => DigAudio.play('whoosh'),
                win: () => DigAudio.play('cheer'),
                tap: () => DigAudio.play('click'),
                open: () => DigAudio.play('open'),
            },
            onOpen: () => this.popup.setPrizes(this.prizes()),
            onClose: () => {
                if (!this.surgeWaiting) return;
                this.surgeWaiting = false;
                this.actions.surge();
            },
        });
        this.button = new LuckyWheelButton(this.prizes(), DIG_WHEEL.button, font);
        this.button.visible = false;
        this.button.onTap = () => {
            GameAnalytics.wheel('open');
            this.popup.show();
        };
        this.chest = new RewardChest({
            size: DIG_CHEST.size,
            font,
            watch: async () => {
                const watched = await watchRewardedVideo('reward chest');
                GameAnalytics.rewardChest(watched ? 'video' : 'no-video');
                return watched;
            },
            give: () => {
                const amount = this.cash(DIG_CHEST.chests);
                this.chestCash = amount;
                this.actions.hold(amount);
                DigProgress.addEarned(amount);
                return `+${shortMoney(amount)}`;
            },
            screen: () => {
                const screen = Game.overlayScreenData;
                return screen ? { x: screen.topLeft.x, y: screen.topLeft.y, width: screen.width, height: screen.height } : { x: 0, y: 0, width: 800, height: 600 };
            },
            moneyAt: () => this.actions.moneyAt(),
            coin: PIXI.Texture.from(UiKit.imageName('hud', 'moneyIcon')),
            onCoin: (index, count) => {
                const share = index === count - 1 ? this.chestCash - Math.floor(this.chestCash / count) * (count - 1) : Math.floor(this.chestCash / count);
                this.actions.release(share);
                DigAudio.play('coins');
            },
            sound: { wait: () => DigAudio.play('click'), open: () => DigAudio.play('cheer'), ready: () => DigAudio.play('open') },
        });
        this.chest.visible = false;
        this.addChild(this.button, this.chest, this.popup);
    }

    public get open(): boolean {
        return this.popup.open;
    }

    private cash(chests: number): number {
        const value = this.actions.chest() * chests;
        const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 1);
        return Math.max(10, Math.round(value / step) * step);
    }

    private prizes(): WheelPrize[] {
        return POCKETS.map((pocket, k) => ({
            id: `${k}`,
            label: pocket.kind === 'cash' ? shortMoney(this.cash(pocket.chests)) : 'SURGE',
            icon: pocket.icon,
            weight: pocket.weight,
        }));
    }

    private give(index: number): void {
        const pocket = POCKETS[index];
        if (pocket.kind === 'cash') {
            const amount = this.cash(pocket.chests);
            DigProgress.addEarned(amount);
            this.actions.cash(amount);
        } else this.surgeWaiting = true;
        GameAnalytics.wheelPrize(`${pocket.kind}-${pocket.chests}`);
        gsap.delayedCall(4, () => {
            if (this.destroyed || this.popup.wheel.spinning) return;
            const prizes = this.prizes();
            this.popup.setPrizes(prizes);
            this.button.setPrizes(prizes);
        });
    }

    /** Each frame: placed on the right, shown from its level (not under another window), the window's own. */
    public tick(delta: number): void {
        const screen = Game.overlayScreenData;
        if (screen) {
            // (Its reach: the "!" over it, the pill under it; the chest's under that.)
            const size = DIG_WHEEL.button;
            const spot = this.actions.spot(size * 1.12, size * 0.6, DIG_CHEST.gap, DIG_CHEST.size * 0.62);
            if (spot) this.button.position.set(spot.x, spot.y);
            else this.button.position.set(screen.topLeft.x + screen.width - 20 - size / 2, screen.topLeft.y + screen.height * DIG_WHEEL.at);
            this.popup.reposition({ x: screen.topLeft.x, y: screen.topLeft.y, width: screen.width, height: screen.height });
        }
        const shown = DIG_WHEEL.on && DigProgress.tutorialOver && DigProgress.level >= DIG_WHEEL.fromLevel && !this.blocked() && !this.popup.open;
        this.button.show(shown);
        this.chest.position.set(this.button.x, this.button.y + DIG_CHEST.gap);
        this.chest.show(shown && DIG_CHEST.on);
        this.chest.tick(delta);
        if (shown && !this.seen) {
            this.seen = true;
            GameAnalytics.wheel('visible');
        }
        this.button.tick(delta, DigProgress.wheelFreeIn);
        this.popup.tick(delta);
    }
}
