// WallWheel.ts
//
// WALLBREAK's wheel of fortune (core/ui/wheel: the wheel, its window, its button and their art): a reward always there,
// its button on the left under the relics'. A free spin every WHEEL.freeEvery seconds; any more for a rewarded video.
// The prizes grow with the wall: cash (so many of the floating bills' worth), bricks (so many walls' worth), a FRENZY (started once the window's
// closed, so none of it's spent behind it), the chest's jackpot. Given at once, no claim screen.

import type { WheelPrize } from 'core/ui/wheel/LuckyWheel';
import { LuckyWheelButton } from 'core/ui/wheel/LuckyWheelButton';
import { LuckyWheelPopup } from 'core/ui/wheel/LuckyWheelPopup';
import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import miniDisc from '../../art/wheel-mini-disc.png';
import miniOverlay from '../../art/wheel-mini-overlay.png';
import miniRim from '../../art/wheel-mini-rim.png';
import { Gameplay } from '../ads/Gameplay';
import { WallAnalytics } from '../analytics/WallAnalytics';
import { WallAudio } from '../audio/WallAudio';
import { bricksOf, short } from '../data/WallConfig';
import { WallProgress } from '../data/WallProgress';

export const WHEEL_MINI_ART = { rim: miniRim, disc: miniDisc, overlay: miniOverlay };

/** On (debug); from which wall its button shows; a free spin's wait (s); the button's size. */
export const WHEEL = { on: true, fromWall: 4, freeEvery: 300, button: 86 };

/** The pockets round the wheel: what each gives (cash: so many bills' worth; bricks: so many walls' worth; a frenzy), how likely, its icon. */
const POCKETS: { kind: 'cash' | 'bricks' | 'frenzy'; amount: number; weight: number; icon: string }[] = [
    { kind: 'cash', amount: 2, weight: 18, icon: 'ItemIcon_Money_Bill' },
    { kind: 'bricks', amount: 3, weight: 12, icon: 'Wall_brick' },
    { kind: 'cash', amount: 1, weight: 22, icon: 'ItemIcon_Money_Bill' },
    { kind: 'frenzy', amount: 1, weight: 12, icon: 'ItemIcon_Star_Gold' },
    { kind: 'cash', amount: 3, weight: 14, icon: 'ItemIcon_Money_Bill' },
    { kind: 'bricks', amount: 10, weight: 5, icon: 'Wall_brick' },
    { kind: 'cash', amount: 5, weight: 8, icon: 'ItemIcon_Clover_Green' },
    { kind: 'cash', amount: 10, weight: 2, icon: 'ItemIcon_Chest_Gold' },
];

/** What the scene does: a bill's worth of cash now; cash given (flying from `at`); bricks won (flying from `at`, counted as they land); a frenzy started. */
export interface WheelActions {
    bill(): number;
    cash(amount: number, at: PIXI.Point): void;
    bricks(count: number, at: PIXI.Point): void;
    frenzy(): void;
}

export class WallWheel extends PIXI.Container {
    public readonly popup: LuckyWheelPopup;
    public readonly button: LuckyWheelButton;
    private frenzyWaiting = false;
    private seen = false;

    constructor(private readonly actions: WheelActions, font: string) {
        super();
        this.popup = new LuckyWheelPopup(this.prizes(), {
            title: 'LUCKY WHEEL',
            words: { free: 'FREE SPIN', video: 'SPIN', next: 'FREE SPIN IN {time}' },
            font,
            free: () => WallProgress.wheelFreeIn <= 0,
            nextFree: () => WallProgress.wheelFreeIn,
            useFree: () => {
                WallProgress.useWheelFree(WHEEL.freeEvery);
                WallAnalytics.wheel('free');
            },
            videos: () => Gameplay.videos !== 'off',
            watch: async () => {
                const watched = await Gameplay.watchVideo();
                WallAnalytics.wheel(watched ? 'video' : 'no-video');
                return watched;
            },
            onPrize: (_prize, index, at) => this.give(index, at),
            sound: {
                tick: () => WallAudio.play('beat', 0.35, 1.6),
                spin: () => WallAudio.play('swing', 0.8, 0.8),
                win: () => WallAudio.play('win', 0.7),
                tap: () => WallAudio.play('claim', 0.4, 1.2),
                open: () => WallAudio.play('claim', 0.5, 1.1),
            },
            onOpen: () => {
                Gameplay.setBlocked('wheel', true);
                this.popup.setPrizes(this.prizes());
            },
            onClose: () => {
                Gameplay.setBlocked('wheel', false);
                if (this.frenzyWaiting) {
                    this.frenzyWaiting = false;
                    this.actions.frenzy();
                }
            },
        });
        this.button = new LuckyWheelButton(this.prizes(), WHEEL.button, font, 'FREE', WHEEL_MINI_ART);
        this.button.visible = false;
        this.button.onTap = () => {
            WallAnalytics.wheel('open');
            this.popup.show();
        };
        this.addChild(this.button, this.popup);
    }

    public get open(): boolean {
        return this.popup.open;
    }

    private cash(amount: number): number {
        const value = this.actions.bill() * amount;
        const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, value))) - 1);
        return Math.max(10, Math.round(value / step) * step);
    }

    /** So many walls' bricks, at the best wall there's been. */
    private bricks(walls: number): number {
        return Math.max(1, Math.round(bricksOf(Math.max(1, WallProgress.best)) * walls));
    }

    private prizes(): WheelPrize[] {
        return POCKETS.map((pocket, k) => ({
            id: `${k}`,
            label: pocket.kind === 'cash' ? `$${short(this.cash(pocket.amount))}` : pocket.kind === 'bricks' ? `+${short(this.bricks(pocket.amount))}` : 'FRENZY',
            icon: pocket.icon,
            weight: pocket.weight,
        }));
    }

    private give(index: number, at: PIXI.Point): void {
        const pocket = POCKETS[index];
        const local = this.toLocal(at);
        if (pocket.kind === 'cash') {
            const amount = this.cash(pocket.amount);
            WallProgress.addCash(amount);
            this.actions.cash(amount, local);
        } else if (pocket.kind === 'bricks') {
            this.actions.bricks(this.bricks(pocket.amount), local);
        } else this.frenzyWaiting = true;
        WallAnalytics.wheelPrize(`${pocket.kind}-${pocket.amount}`);
        gsap.delayedCall(4, () => {
            if (this.destroyed || this.popup.wheel.spinning) return;
            const prizes = this.prizes();
            this.popup.setPrizes(prizes);
            this.button.setPrizes(prizes);
        });
    }

    /** Each frame: its button (from its wall, not under another window), the window's own. */
    public update(delta: number, busy: boolean): void {
        const shown = WHEEL.on && WallProgress.best >= WHEEL.fromWall && !busy && !this.popup.open;
        this.button.show(shown);
        if (shown && !this.seen) {
            this.seen = true;
            WallAnalytics.wheel('visible');
        }
        this.button.tick(delta, WallProgress.wheelFreeIn);
        this.popup.tick(delta);
    }

    public reposition(screen: { x: number; y: number; width: number; height: number }): void {
        this.popup.reposition(screen);
    }
}
