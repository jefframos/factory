import * as PIXI from 'pixi.js';
import { LuckyWheel, LUCKY_WHEEL_LOOK, type WheelPrize } from '../../../core/ui/wheel/LuckyWheel';
import { LuckyWheelButton } from '../../../core/ui/wheel/LuckyWheelButton';
import { WardrobeParts } from '../customization/parts';
import type { PopupMount } from '../customization/Popup';
import { Economy } from './Economy';
import { countdown, formatBalance } from './WalletHud';

export interface RewardWheelOptions {
    toggled(): void;
    canOpen(): boolean;
    blocked?(): boolean;
    displayBalance(id: string): number;
    reveal(origin: PIXI.Point): void;
    tap(): void;
}

/** Shared core wheel, with package-standard chrome and atomic economy transactions. */
export class RewardWheel {
    public readonly view = new PIXI.Container();
    public readonly button: LuckyWheelButton;
    public isOpen = false;
    private readonly panel = new PIXI.Container();
    private readonly backdrop = new PIXI.Graphics();
    private readonly wheel: LuckyWheel;
    private readonly status: PIXI.Text;
    private readonly spinLabel: PIXI.Text;
    private readonly inventory: PIXI.Text;
    private readonly spinButton = new PIXI.Container();
    private readonly balances = new Map<string, PIXI.Text>();
    private readonly abort = new AbortController();
    private readonly closeButton: PIXI.Container;
    private working = false;
    private closeRequested = false;
    private disposed = false;
    private result = '';

    public static async create(economy: Economy, mount: PopupMount, parts: WardrobeParts, options: RewardWheelOptions): Promise<RewardWheel> {
        await LuckyWheel.load();
        return new RewardWheel(economy, mount, parts, options);
    }
    private constructor(private readonly economy: Economy, private readonly mount: PopupMount,
        ui: WardrobeParts, private readonly options: RewardWheelOptions) {
        const config = economy.config.wheel;
        if (!config) throw new Error('No wheel configured');
        const prizes: WheelPrize[] = config.prizes.map(prize => {
            const amounts = Object.values(prize.reward.currencies ?? {});
            const label = prize.pocketLabel ?? (prize.chest ? '' : amounts.length === 1 && !Object.keys(prize.reward.items ?? {}).length
                ? amounts[0].toLocaleString('en-US') : prize.label);
            return { ...prize, label, icon: ui.texture(prize.icon), labelSize: 82, iconSize: prize.chest ? 192 : 124 };
        });
        this.button = new LuckyWheelButton(prizes, 108, 'CharacterWardrobe');
        this.button.name = 'reward-wheel-open';
        this.button.onTap = () => this.open();
        this.view.name = 'reward-wheel';
        this.view.visible = false;
        this.backdrop.eventMode = 'static';
        this.backdrop.on('pointerdown', event => event.stopPropagation());
        this.panel.eventMode = 'static';
        this.panel.on('pointerdown', event => event.stopPropagation());
        this.panel.addChild(ui.panelFrame(700, 1000, 0x59ad72));
        ui.panelPattern(this.panel, 700, 1000);
        const { ribbon, title } = ui.ribbonTitle('LUCKY WHEEL', 700, -24, 'Yellow');
        ribbon.name = 'reward-wheel-ribbon';
        this.panel.addChild(ribbon, title);
        this.closeButton = ui.closeButton('reward-wheel-close', () => this.close());
        this.closeButton.position.set(660, 38);
        this.panel.addChild(this.closeButton);
        const subtitle = ui.text('A FREE SPIN EVERY 5 MINUTES', 24, 0xffffff, 600);
        subtitle.text = `FREE SPIN EVERY ${countdown(config.waitMs)}`;
        subtitle.position.set(350, 91);
        this.panel.addChild(subtitle);
        const currencyWidth = 640 / economy.config.currencies.length;
        economy.config.currencies.forEach((currency, index) => {
            const x = 30 + currencyWidth * (index + 0.5);
            const icon = ui.sprite(currency.icon, 39);
            icon.position.set(x - currencyWidth * 0.3, 143);
            const value = ui.text('', 28, currency.color, currencyWidth * 0.7);
            value.position.set(x + 24, 143);
            value.name = `wheel-balance:${currency.id}`;
            this.balances.set(currency.id, value);
            this.panel.addChild(icon, value);
        });
        const gear = ui.sprite('Economy_Chest', 30);
        gear.position.set(283, 195);
        this.inventory = ui.text('', 23, 0xffffff, 170);
        this.inventory.position.set(371, 195);
        this.panel.addChild(gear, this.inventory);
        this.wheel = new LuckyWheel(prizes, { ...LUCKY_WHEEL_LOOK, font: 'CharacterWardrobe' }, 0.56);
        this.wheel.scale.set(0.56);
        this.wheel.position.set(350, 501);
        this.wheel.setButton(true, 'SPIN');
        this.wheel.onTick = () => options.tap();
        this.wheel.onSpinTap = () => { void this.spin(); };
        this.panel.addChild(this.wheel);
        this.spinButton.name = 'reward-wheel-spin';
        this.spinButton.addChild(ui.button('Green', 450, 82));
        this.spinLabel = ui.text('', 30, 0xffffff, 400);
        this.spinButton.addChild(this.spinLabel);
        this.spinButton.position.set(350, 832);
        this.spinButton.eventMode = 'static';
        this.spinButton.cursor = 'pointer';
        this.spinButton.on('pointertap', event => { event.stopPropagation(); void this.spin(); });
        this.status = ui.text('', 25, 0xffffff, 610);
        this.status.style.wordWrap = true;
        this.status.style.wordWrapWidth = 610;
        this.status.style.align = 'center';
        this.status.position.set(350, 931);
        this.panel.addChild(this.spinButton, this.status);
        this.view.addChild(this.backdrop, this.panel);
        window.addEventListener('keydown', event => {
            if (!this.isOpen || this.options.blocked?.()) return;
            if (event.code === 'Escape') this.close();
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
    }
    public open(): void {
        if (this.disposed || this.isOpen || !this.options.canOpen()) return;
        this.isOpen = this.view.visible = true;
        this.closeRequested = false;
        this.result = '';
        this.mount.stage.addChild(this.view);
        this.options.toggled();
        this.update(0);
    }
    public close(): void {
        if (!this.isOpen) return;
        if (this.working) { this.closeRequested = true; return; }
        this.isOpen = this.view.visible = false;
        this.view.removeFromParent();
        this.options.toggled();
    }
    public update(delta: number): void {
        this.button.tick(delta, this.economy.wheelRemaining() / 1000);
        if (!this.isOpen) return;
        const { width, height } = this.mount.screen();
        const scale = Math.min(width * 0.86 / 700, height * 0.78 / 1000, 0.78);
        this.panel.scale.set(scale);
        this.panel.position.set((width - 700 * scale) / 2, (height - 1000 * scale) / 2 + 5);
        const hit = Math.max(38, 22 / scale);
        this.closeButton.hitArea = new PIXI.Rectangle(-hit, -hit, hit * 2, hit * 2);
        this.backdrop.clear().beginFill(0x151020, 0.72).drawRect(0, 0, width, height).endFill();
        for (const [id, value] of this.balances) value.text = formatBalance(this.options.displayBalance(id));
        this.inventory.text = `ITEMS ${this.economy.config.items.filter(item => this.economy.owns(item.id)).length}`;
        const remaining = this.economy.wheelRemaining();
        const available = !remaining || this.economy.config.wheel!.allowRewarded;
        const enabled = available && !this.working && !this.economy.busy;
        this.spinButton.eventMode = enabled ? 'static' : 'none';
        this.spinButton.alpha = enabled ? 1 : 0.6;
        this.wheel.setButton(enabled, !remaining ? 'SPIN' : 'AD');
        this.spinLabel.text = this.working ? 'GOOD LUCK...' : !remaining ? 'FREE SPIN!' : available ? 'WATCH AD & SPIN' : `FREE IN ${countdown(remaining)}`;
        this.status.text = this.result || (remaining ? `NEXT FREE SPIN ${countdown(remaining)}\nOffline time counts. Your prize is saved.` : 'A free spin is ready!\nCoins, Cash, Gems and game items.');
    }
    public target(id?: string): PIXI.Point {
        if (!id) return this.inventory.toGlobal(new PIXI.Point());
        const balance = this.balances.get(id);
        if (!balance) throw new Error(`Unknown wheel currency: ${id}`);
        return balance.toGlobal(new PIXI.Point());
    }
    private async spin(): Promise<void> {
        if (this.working || this.economy.busy || this.disposed) return;
        this.working = true;
        this.result = '';
        try {
            const result = await this.economy.spinWheel(this.economy.wheelRemaining() > 0);
            if (result === 'cancelled') { this.result = 'Ad cancelled. No spin used.'; return; }
            if (this.disposed) return;
            await this.wheel.spin(result.index);
            if (this.disposed) return;
            this.result = result.prize.label;
            this.options.reveal(this.wheel.prizePoint(result.index));
        } catch (error) {
            this.result = error instanceof Error ? error.message : 'The spin could not finish. Please try again.';
            this.economy.host.report(error);
        } finally {
            this.working = false;
            if (this.closeRequested && !this.disposed) this.close();
        }
    }
    public dispose(): void {
        this.disposed = true;
        this.abort.abort();
        this.wheel.destroy({ children: true });
        this.button.destroy({ children: true });
        this.view.destroy({ children: true });
    }
}
