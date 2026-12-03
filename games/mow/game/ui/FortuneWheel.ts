// FortuneWheel.ts
//
// Mow's wheel of fortune (core/ui/wheel: the wheel, its window and its art): a reward always there, its button on the
// right of the screen (a little wheel turning, a bouncing "!" while a free spin's waiting, the time to the next one
// under it otherwise). A free spin every FORTUNE.freeEvery seconds; any more for a rewarded video, as many as the
// player likes. The prizes grow with the game: cash worth so many full bags (one, two, three, five; the jackpot ten),
// and power-up levels once POWER-UPS is open. Every prize is given at once (no claim screen): the cash flies in, a
// level's said.

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import type { WheelPrize } from 'core/ui/wheel/LuckyWheel';
import { LuckyWheelButton } from 'core/ui/wheel/LuckyWheelButton';
import { RewardChest } from 'core/ui/chest/RewardChest';
import { LuckyWheelPopup } from 'core/ui/wheel/LuckyWheelPopup';
import { MowProgress } from '../data/MowProgress';
import { MOW, UpgradeDef, shortMoney } from '../data/MowConfig';
import { POWER_UPS, POWER_UPS_LEVEL } from './MowHud';
import { UiKit } from './UiKit';
import { names } from '../i18n/Localization';
import { MowAudio } from '../audio/MowAudio';
import { watchRewardedVideo } from '../ads/RewardedVideo';
import { GameAnalytics } from '../analytics/GameAnalytics';

/**
 * On (debug); from which player level its button shows; a free spin's wait (s); the button's size and where it sits
 * (a share of the screen's height, on the right).
 */
export const FORTUNE = { on: true, fromLevel: 2, freeEvery: 300, button: 96, at: 0.5 };

/**
 * The rewarded chest under the wheel's button (core/ui/chest): on (debug); it charges REWARD_CHEST.charge seconds, then a
 * video opens it for so many full bags' cash.
 */
export const CHEST = { on: true, bags: 2, size: 88, gap: 150 };

/** The pockets in order round the wheel: what each gives, how likely, its icon (the UI atlas). */
const POCKETS: { kind: 'cash' | 'level'; bags: number; levels: number; weight: number; icon: string }[] = [
    { kind: 'cash', bags: 2, levels: 0, weight: 18, icon: 'ItemIcon_Money_Coin' },
    { kind: 'level', bags: 3, levels: 1, weight: 12, icon: 'ItemIcon_Star_Gold' },
    { kind: 'cash', bags: 1, levels: 0, weight: 24, icon: 'ItemIcon_Money_Coin' },
    { kind: 'cash', bags: 5, levels: 0, weight: 8, icon: 'ItemIcon_Money_Bill' },
    { kind: 'cash', bags: 3, levels: 0, weight: 14, icon: 'ItemIcon_Money_Coin' },
    { kind: 'level', bags: 5, levels: 2, weight: 4, icon: 'ItemIcon_Clover_Green' },
    { kind: 'cash', bags: 1.5, levels: 0, weight: 18, icon: 'ItemIcon_Money_Coin' },
    { kind: 'cash', bags: 10, levels: 0, weight: 2, icon: 'ItemIcon_Chest_Wood' },
];

/** What a prize gives the scene to show: cash (its amount), or power-up levels (the boost, how many). */
export type FortunePrize = { cash: number; words?: string } | { boost: UpgradeDef; levels: number };

export class FortuneWheel extends PIXI.Container {
    public readonly popup: LuckyWheelPopup;
    private readonly button: LuckyWheelButton;
    /** The rewarded chest, under the wheel's button. */
    public readonly chest: RewardChest;
    /** The chest's cash on its way in (held off the counter). */
    private chestCash = 0;
    private shownOnce = false;

    /** `give`: the scene shows a prize (the cash flying in, a level said); `blocked`: another window's open (the button hides). */
    /**
     * `give`: the scene shows a wheel's prize; `blocked`: another window's open (the buttons hide); `money`: the HUD's
     * money (where it is, held back till the chest's coins land there, let go a share a coin).
     */
    constructor(private readonly give: (prize: FortunePrize) => void, private readonly blocked: () => boolean,
        private readonly money: { at(): PIXI.IPointData | null; hold(amount: number): void; release(amount: number): void }) {
        super();
        const font = UiKit.fontFamily('primary');
        this.popup = new LuckyWheelPopup(this.prizes(), {
            title: 'LUCKY WHEEL',
            words: { free: 'FREE SPIN', video: 'SPIN', next: 'FREE SPIN IN {time}' },
            font,
            free: () => MowProgress.wheelFreeIn <= 0,
            nextFree: () => MowProgress.wheelFreeIn,
            useFree: () => {
                MowProgress.useWheelFree(FORTUNE.freeEvery);
                GameAnalytics.wheel('free');
            },
            watch: async () => {
                const watched = await watchRewardedVideo('lucky wheel');
                GameAnalytics.wheel(watched ? 'video' : 'no-video');
                return watched;
            },
            onPrize: (_prize, index) => this.onPrize(index),
            sound: {
                tick: () => MowAudio.play('click'),
                spin: () => MowAudio.play('whoosh'),
                win: () => MowAudio.play('buyFanfare'),
                tap: () => MowAudio.play('click'),
                open: () => MowAudio.play('open'),
            },
            onOpen: () => this.popup.setPrizes(this.prizes()),
        });
        // (The button: the wheel itself, small, turning; its "!" and its wait under it.)
        this.button = new LuckyWheelButton(this.prizes(), FORTUNE.button, font);
        this.button.visible = false;
        this.button.onTap = () => {
            GameAnalytics.wheel('open');
            this.popup.show();
        };
        this.chest = new RewardChest({
            size: CHEST.size,
            font,
            watch: async () => {
                const watched = await watchRewardedVideo('reward chest');
                GameAnalytics.rewardChest(watched ? 'video' : 'no-video');
                return watched;
            },
            give: () => {
                const cash = this.cash(CHEST.bags);
                this.chestCash = cash;
                this.money.hold(cash);
                MowProgress.addMoney(cash);
                return `+${shortMoney(cash)}`;
            },
            screen: () => {
                const screen = Game.overlayScreenData;
                return screen ? { x: screen.topLeft.x, y: screen.topLeft.y, width: screen.width, height: screen.height } : { x: 0, y: 0, width: 800, height: 600 };
            },
            moneyAt: () => this.money.at(),
            coin: PIXI.Texture.from(UiKit.imageName('hud', 'moneyIcon')),
            onCoin: (index, count) => {
                // (Each coin its share; the last the rest.)
                const share = index === count - 1 ? this.chestCash - Math.floor(this.chestCash / count) * (count - 1) : Math.floor(this.chestCash / count);
                this.money.release(share);
                MowAudio.play('coins');
            },
            sound: { wait: () => MowAudio.play('error'), open: () => MowAudio.play('buyFanfare'), ready: () => MowAudio.play('sparkle') },
        });
        this.chest.visible = false;
        this.addChild(this.button, this.chest, this.popup);
    }

    /** The wheel's window is up. */
    public get open(): boolean {
        return this.popup.open;
    }

    /** What a full bag sells for now (the bag's own worth a clipping, else the plain price; boosts on). */
    private bagWorth(): number {
        const per = MowProgress.clippings > 0 ? MowProgress.bagWorth / MowProgress.clippings : MOW.clippingPrice;
        return Math.max(20, MowProgress.capacity * per * (1 + MowProgress.moneyBonus) * (1 + MowProgress.prestige));
    }

    /** The power-ups a prize can level up now (POWER-UPS open, not at their top). */
    private boosts(): UpgradeDef[] {
        if (MowProgress.level < POWER_UPS_LEVEL) return [];
        return POWER_UPS.map((id) => MOW.upgrades.find((u) => u.id === id))
            .filter((u): u is UpgradeDef => !!u && MowProgress.upgradePrice(u) !== undefined);
    }

    /** A pocket's cash: so many bags, rounded to a nice number. */
    private cash(bags: number): number {
        const amount = this.bagWorth() * bags;
        const step = 10 ** Math.max(0, Math.floor(Math.log10(amount)) - 1);
        return Math.max(10, Math.round(amount / step) * step);
    }

    /** The wheel's pockets as they are now (a level's pocket is cash while no power-up can take it). */
    private prizes(): WheelPrize[] {
        const levels = this.boosts().length > 0;
        return POCKETS.map((pocket, k) => {
            const level = pocket.kind === 'level' && levels;
            return {
                id: `${k}`,
                label: level ? `+${pocket.levels} LV` : shortMoney(this.cash(pocket.bags)),
                icon: pocket.icon,
                weight: pocket.weight,
            };
        });
    }

    private onPrize(index: number): void {
        const pocket = POCKETS[index];
        const boosts = this.boosts();
        if (pocket.kind === 'level' && boosts.length) {
            const boost = boosts[Math.floor(Math.random() * boosts.length)];
            let given = 0;
            for (let k = 0; k < pocket.levels; k++) if (MowProgress.freeUpgrade(boost)) given++;
            GameAnalytics.wheelPrize(`level-${boost.id}-${given}`);
            this.give({ boost, levels: given });
        } else {
            const cash = this.cash(pocket.bags);
            MowProgress.addMoney(cash);
            GameAnalytics.wheelPrize(`cash-${pocket.bags}`);
            this.give({ cash });
        }
        // (The next spin's amounts: as the game is now.)
        gsap.delayedCall(4, () => {
            if (this.destroyed || this.popup.wheel.spinning) return;
            const prizes = this.prizes();
            this.popup.setPrizes(prizes);
            this.button.setPrizes(prizes);
        });
    }

    /** Each frame: the button (shown from its level, hidden under another window), its wheel turning, the window's. */
    public tick(delta: number): void {
        const screen = Game.overlayScreenData;
        if (screen) {
            this.button.position.set(screen.topLeft.x + screen.width - 20 - FORTUNE.button / 2, screen.topLeft.y + screen.height * FORTUNE.at);
            this.popup.reposition({ x: screen.topLeft.x, y: screen.topLeft.y, width: screen.width, height: screen.height });
        }
        const shown = FORTUNE.on && MowProgress.level >= FORTUNE.fromLevel && !this.blocked() && !this.popup.open;
        this.button.show(shown);
        this.chest.position.set(this.button.x, this.button.y + CHEST.gap);
        this.chest.show(shown && CHEST.on);
        this.chest.tick(delta);
        if (shown && !this.shownOnce) {
            this.shownOnce = true;
            GameAnalytics.wheel('visible');
        }
        this.button.tick(delta, MowProgress.wheelFreeIn);
        this.popup.tick(delta);
    }

}
