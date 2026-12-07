import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../customization/parts';
import type { Economy } from './Economy';

export function countdown(ms: number): string {
    const seconds = Math.ceil(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function formatBalance(amount: number): string {
    return amount >= 1000000000 ? `${(amount / 1000000000).toFixed(1)}B`
        : amount >= 1000000 ? `${(amount / 1000000).toFixed(1)}M`
        : amount >= 10000 ? `${(amount / 1000).toFixed(1)}K` : amount.toLocaleString('en-US');
}

export interface WalletOptions {
    /** The chests' button under the balances (default: shown when the economy has a chest lane). */
    chests?: boolean;
    /** Currencies left out of the wallet (shown elsewhere: the HUD's side counters, say). */
    hidden?: readonly string[];
}

/** Design-space canvas wallet; the host controls placement/scaling alongside its own HUD. */
export class WalletHud extends PIXI.Container {
    private readonly values: { id: string; text: PIXI.Text }[] = [];
    private readonly chestText: PIXI.Text;
    private readonly held = new Map<string, number>();
    /** How many rows of balances (three to a row): the HUD puts its buttons under them all. */
    public readonly rows: number;
    public constructor(private readonly economy: Economy, parts: WardrobeParts,
        open: (currency?: string, lane?: string) => void, options: WalletOptions = {}) {
        super();
        const shown = economy.config.currencies.filter(currency => !options.hidden?.includes(currency.id));
        const columns = Math.max(1, Math.min(3, shown.length));
        this.rows = Math.ceil(shown.length / columns);
        // (A third of the row each, at most 260 wide: one or two currencies don't stretch across the screen.)
        const width = Math.min(660 / columns, 260);
        shown.forEach((currency, index) => {
            const bar = new PIXI.Container();
            bar.name = `wallet:${currency.id}`;
            bar.position.set((index % columns - (columns - 1) / 2) * width, Math.floor(index / columns) * 86);
            // (Thin: the + button's gap to the plate's edge the same above, below and to its right.)
            const plate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], width - 12, 46 + 2 * 7);
            plate.tint = 0x182940;
            plate.alpha = 0.94;
            const icon = parts.sprite(currency.icon, 50);
            icon.x = -width / 2 + 32;
            const text = parts.text('', 29, currency.color, width - 108);
            text.x = -2;
            const plus = new PIXI.Container();
            plus.name = `wallet-plus:${currency.id}`;
            plus.position.set(width / 2 - 6 - 7 - 23, 0);
            plus.addChild(parts.button('Green', 46, 46), parts.text('+', 38));
            plus.eventMode = 'static';
            plus.cursor = 'pointer';
            plus.hitArea = new PIXI.Rectangle(-37, -41, 74, 82);
            plus.on('pointerdown', e => e.stopPropagation());
            plus.on('pointertap', e => { e.stopPropagation(); open(currency.id); });
            bar.eventMode = 'static';
            bar.cursor = 'pointer';
            bar.hitArea = new PIXI.Rectangle(-width / 2, -41, width, 82);
            bar.on('pointerdown', e => e.stopPropagation());
            bar.on('pointertap', e => { e.stopPropagation(); open(currency.id); });
            bar.addChild(plate, icon, text, plus);
            this.addChild(bar);
            this.values.push({ id: currency.id, text });
        });
        const chest = new PIXI.Container();
        chest.name = 'wallet-chests';
        chest.position.set(0, this.rows * 86 + 2);
        chest.addChild(parts.button('Yellow', 210, 52));
        const art = parts.sprite('Economy_Chest', 56);
        art.x = -77;
        this.chestText = parts.text('', 24, 0xffffff, 142);
        this.chestText.x = 23;
        chest.addChild(art, this.chestText);
        chest.eventMode = 'static';
        chest.cursor = 'pointer';
        chest.on('pointerdown', e => e.stopPropagation());
        const chestLane = economy.config.lanes.find(lane => lane.offers.some(offer => offer.chest));
        if (chestLane) chest.on('pointertap', e => { e.stopPropagation(); open(undefined, chestLane.id); });
        chest.visible = !!chestLane && options.chests !== false;
        this.addChild(chest);
        this.update();
    }
    public update(): void {
        for (const entry of this.values) entry.text.text = formatBalance(this.displayBalance(entry.id));
        const chests = this.economy.offers.filter(o => o.chest && (o.repeatable || !this.economy.claimed(o.id)));
        const next = chests.length ? Math.min(...chests.map(o => this.economy.remaining(o.id))) : undefined;
        this.chestText.text = next === undefined ? 'CHESTS' : next === 0 ? 'CHEST READY!' : `CHEST ${countdown(next)}`;
    }
    public displayBalance(id: string): number { return Math.max(0, this.economy.balance(id) - (this.held.get(id) ?? 0)); }
    public hold(id: string, amount: number): void { this.held.set(id, (this.held.get(id) ?? 0) + amount); }
    public release(id: string, amount: number): void {
        this.held.set(id, Math.max(0, (this.held.get(id) ?? 0) - amount));
        this.update();
    }
    public target(id: string): PIXI.Point {
        const entry = this.values.find(entry => entry.id === id);
        if (!entry) throw new Error(`Unknown wallet currency: ${id}`);
        return entry.text.toGlobal(new PIXI.Point());
    }
}
