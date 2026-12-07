import * as PIXI from 'pixi.js';
import { loadEconomyAtlas } from '../customization/assets';
import { WardrobeParts } from '../customization/parts';
import type { PopupMount } from '../customization/Popup';
import { Economy, type EconomyOffer } from './Economy';
import { countdown, formatBalance } from './WalletHud';

export interface EconomyShopOptions {
    title?: string;
    color?: number;
    toggled(open: boolean): void;
    displayBalance?(id: string): number;
    blocked?(): boolean;
    /** Idempotent equipment/upgrade application. Ownership is already persisted in Economy.inventory. */
    useItem(id: string): Promise<void>;
}

/** Canvas-only lane shop. Its catalog/transactions are supplied by the portable Economy domain. */
export class EconomyShop {
    public readonly view = new PIXI.Container();
    public isOpen = false;
    private readonly panel = new PIXI.Container();
    private readonly content = new PIXI.Container();
    private readonly mask = new PIXI.Graphics();
    private readonly scrollbar = new PIXI.Graphics();
    private parts?: WardrobeParts;
    private width = 1000;
    private height = 800;
    private scroll = 0;
    private scrollMax = 0;
    private gridTop = 246;
    private gridHeight = 0;
    private section = '';
    private status = 'Choose a boost. Rewards and ad progress are saved.';
    private failed = false;
    private working = false;
    private closeRequested = false;
    private disposed = false;
    private token = 0;
    private size = '';
    private refreshed = '';
    private drag?: { pointer: number; y: number; start: number; moved: boolean };
    private readonly abort = new AbortController();

    public constructor(public readonly economy: Economy, private readonly mount: PopupMount, private readonly options: EconomyShopOptions) {
        this.view.visible = false;
        window.addEventListener('keydown', event => {
            if (!this.isOpen || this.options.blocked?.()) return;
            if (event.code === 'Escape') this.close();
            event.preventDefault();
            event.stopImmediatePropagation();
        }, { capture: true, signal: this.abort.signal });
    }
    public async open(currency?: string, laneId?: string): Promise<void> {
        if (this.disposed) throw new Error('Economy shop is disposed');
        const lane = laneId ? this.economy.config.lanes.find(l => l.id === laneId)
            : this.economy.config.lanes.find(l => l.currency === currency) ?? this.economy.config.lanes[0];
        if (!lane) throw new Error('Unknown or empty economy shop section');
        if (this.section !== lane.id) this.scroll = 0;
        this.section = lane.id;
        if (this.isOpen) { if (this.parts) this.build(); return; }
        const token = ++this.token;
        this.isOpen = true;
        this.closeRequested = false;
        this.view.visible = true;
        this.mount.stage.addChild(this.view);
        this.options.toggled(true);
        try {
            this.parts = new WardrobeParts(await loadEconomyAtlas());
            if (token !== this.token || !this.isOpen) return;
            this.build();
        } catch (error) {
            this.close();
            this.economy.host.report(error);
            throw error;
        }
    }
    public update(): void {
        if (!this.isOpen || !this.parts) return;
        if (this.closeRequested && !this.working && !this.economy.busy) { this.close(); return; }
        const screen = this.mount.screen();
        const key = `${screen.width}|${screen.height}`;
        const refresh = `${this.economy.revision}|${Math.floor(this.economy.now() / 1000)}`;
        if (key !== this.size || refresh !== this.refreshed && !this.drag) {
            this.size = key;
            this.refreshed = refresh;
            this.build();
        }
        for (const currency of this.economy.config.currencies) {
            const value = this.panel.getChildByName<PIXI.Text>(`shop-balance:${currency.id}`);
            if (value) value.text = formatBalance(this.options.displayBalance?.(currency.id) ?? this.economy.balance(currency.id));
        }
    }
    public target(id?: string): PIXI.Point {
        if (!id) {
            const itemsLane = this.economy.config.lanes.find(lane => lane.offers.some(offer => Object.keys(offer.reward.items ?? {}).length));
            const tab = itemsLane && this.panel.getChildByName(`lane:${itemsLane.id}`);
            return (tab || this.panel).toGlobal(new PIXI.Point());
        }
        const value = this.panel.getChildByName(`shop-balance:${id}`);
        if (!value) throw new Error(`Unknown shop currency: ${id}`);
        return value.toGlobal(new PIXI.Point());
    }
    private build(): void {
        const ui = this.parts!;
        this.content.removeFromParent();
        this.mask.removeFromParent();
        this.scrollbar.removeFromParent();
        ui.clear(this.content);
        ui.clear(this.panel);
        this.panel.removeFromParent();
        ui.clear(this.view);
        this.drag = undefined;
        const screen = this.mount.screen();
        const portrait = screen.height > screen.width;
        this.width = portrait ? 700 : 1040;
        const availableHeight = screen.height * 0.72;
        const scale = Math.min(screen.width * 0.9 / this.width, availableHeight / (portrait ? 1000 : 720), 1);
        this.height = Math.min(portrait ? 1200 : 900, availableHeight / scale);
        this.panel.scale.set(scale);
        this.panel.position.set((screen.width - this.width * scale) / 2, (screen.height - this.height * scale) / 2 + 5);
        const backdrop = new PIXI.Graphics().beginFill(0x151020, 0.78).drawRect(0, 0, screen.width, screen.height).endFill();
        backdrop.eventMode = 'static';
        backdrop.on('pointerdown', e => e.stopPropagation());
        this.view.addChild(backdrop, this.panel);
        const plate = ui.panelFrame(this.width, this.height, this.options.color ?? 0xd78038);
        this.panel.addChild(plate);
        const inner = ui.frame('CardFrame03_n_InnerBg', [16, 16, 16, 16], this.width - 24, this.height - 84, 0.7);
        inner.position.set(12, 72);
        inner.tint = 0x4e2a35;
        inner.alpha = 0.45;
        this.panel.addChild(inner);
        ui.panelPattern(this.panel, this.width, this.height);
        const { ribbon, title } = ui.ribbonTitle(this.options.title ?? 'REWARD SHOP', this.width, -24, 'Orange', 430);
        this.panel.addChild(ribbon, title);
        const close = ui.closeButton('economy-close', () => this.close());
        const closeHit = Math.max(38, 22 / scale);
        close.hitArea = new PIXI.Rectangle(-closeHit, -closeHit, closeHit * 2, closeHit * 2);
        close.position.set(this.width - 40, 38);
        this.panel.addChild(close);
        const columns = this.economy.config.currencies.length;
        const balanceWidth = (this.width - 40) / columns;
        this.economy.config.currencies.forEach((currency, index) => {
            const x = 20 + balanceWidth * (index % columns + 0.5), y = 93 + Math.floor(index / columns) * 55;
            const bar = ui.frame('BasicFrame_Round12', [12, 12, 12, 12], balanceWidth - 12, 49);
            bar.position.set(x - (balanceWidth - 12) / 2, y - 24);
            bar.tint = 0x34263b;
            const icon = ui.sprite(currency.icon, 44);
            icon.position.set(x - balanceWidth / 2 + 35, y);
            const value = ui.text(formatBalance(this.economy.balance(currency.id)), 29, currency.color, balanceWidth - 75);
            value.name = `shop-balance:${currency.id}`;
            value.position.set(x + 14, y - 1);
            this.panel.addChild(bar, icon, value);
        });
        const tabsY = 160 + (Math.ceil(this.economy.config.currencies.length / columns) - 1) * 55;
        const tabWidth = (this.width - 36) / this.economy.config.lanes.length;
        this.economy.config.lanes.forEach((lane, index) => {
            const label = lane.tabLabel ?? lane.title;
            this.button(this.panel, `lane:${lane.id}`, 18 + tabWidth * (index + 0.5), tabsY + 10, tabWidth - 7, 72,
                lane.id === this.section ? 'Yellow' : 'Purple', label, () => { this.section = lane.id; this.scroll = 0; this.build(); }, 24);
        });
        this.gridTop = tabsY + 60;
        this.gridHeight = this.height - this.gridTop - 63;
        this.mask.clear().beginFill(0xffffff).drawRect(14, this.gridTop, this.width - 28, this.gridHeight).endFill();
        this.content.mask = this.mask;
        this.panel.addChild(this.mask, this.content, this.scrollbar);
        const cardColumns = 3, gap = 12, cardHeight = 302;
        const cardWidth = Math.min(280, (this.width - 44 - gap * (cardColumns - 1)) / cardColumns);
        let y = 0;
        for (const lane of this.economy.config.lanes.filter(lane => lane.id === this.section)) {
            const heading = ui.text(lane.title, 30, 0xffe6a3, this.width - 50);
            heading.anchor.x = 0;
            heading.position.set(22, y + 20);
            const subtitle = ui.text(lane.subtitle, 20, 0xffe9cf, this.width - 50);
            subtitle.anchor.x = 0;
            subtitle.position.set(22, y + 46);
            this.content.addChild(heading, subtitle);
            y += 66;
            lane.offers.forEach((offer, index) => {
                const card = this.offerCard(offer, cardWidth, cardHeight);
                const rowStart = Math.floor(index / cardColumns) * cardColumns;
                const count = Math.min(cardColumns, lane.offers.length - rowStart);
                const left = (this.width - count * cardWidth - (count - 1) * gap) / 2;
                card.position.set(left + index % cardColumns * (cardWidth + gap),
                    y + Math.floor(index / cardColumns) * (cardHeight + gap));
                this.content.addChild(card);
            });
            const rows = Math.ceil(lane.offers.length / cardColumns);
            y += rows * (cardHeight + gap) - (rows ? gap : 0) + 10;
        }
        this.scrollMax = Math.max(0, y - this.gridHeight);
        this.setScroll(this.scroll);
        const status = ui.text(this.status, 22, this.failed ? 0xffb5ac : 0xffffff, this.width - 45);
        status.name = 'economy-status';
        status.style.align = 'center';
        status.position.set(this.width / 2, this.height - 29);
        this.panel.addChild(status);
        this.panel.eventMode = 'static';
        this.panel.removeAllListeners();
        this.panel.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            const point = this.panel.toLocal(event.global);
            if (this.scrollMax > 0 && point.y >= this.gridTop && point.y <= this.gridTop + this.gridHeight) {
                this.drag = { pointer: event.pointerId, y: point.y, start: this.scroll, moved: false };
            }
        });
        this.panel.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
            if (!this.drag || event.pointerId !== this.drag.pointer) return;
            const dy = this.panel.toLocal(event.global).y - this.drag.y;
            if (Math.abs(dy) > 10) this.drag.moved = true;
            if (this.drag.moved) this.setScroll(this.drag.start - dy);
        });
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) {
            this.panel.on(name, () => { const drag = this.drag; window.setTimeout(() => { if (this.drag === drag) this.drag = undefined; }, 0); });
        }
        this.panel.on('wheel', (event: PIXI.FederatedWheelEvent) => {
            event.preventDefault();
            this.setScroll(this.scroll + event.deltaY / scale);
        });
    }
    private offerCard(offer: EconomyOffer, width: number, height: number): PIXI.Container {
        const ui = this.parts!, card = new PIXI.Container();
        card.name = `offer-card:${offer.id}`;
        const claimed = this.economy.claimed(offer.id) && !offer.repeatable;
        const frame = ui.frame(claimed ? 'ItemFrame02_Single_Green' : offer.featured ? 'ItemFrame02_Single_Purple' : 'ItemFrame02_Single_Blue',
            [25, 27, 25, 27], width, height, 0.7);
        frame.position.set(0, 0);
        card.addChild(frame);
        const tag = ui.text(offer.featured ?? (offer.chest ? 'TIMED REWARD' : 'REWARD PACK'), 17, 0xffe292, width - 18);
        tag.position.set(width / 2, 19);
        const icon = ui.sprite(offer.icon, 62);
        icon.position.set(width / 2, 60);
        const title = ui.text(offer.title, 24, 0xffffff, width - 18);
        title.position.set(width / 2, 105);
        const description = ui.text(offer.description, 18, 0xffefda, width - 24);
        description.style.align = 'center';
        description.position.set(width / 2, 133);
        const rewards = [
            ...Object.entries(offer.reward.currencies ?? {}).map(([id, amount]) => ({
                amount: `+${formatBalance(amount)}`, icon: this.economy.config.currencies.find(c => c.id === id)!.icon,
            })),
            ...Object.entries(offer.reward.items ?? {}).map(([id, amount]) => ({
                amount: `x${amount}`, icon: this.economy.config.items.find(i => i.id === id)!.icon,
            })),
        ];
        rewards.forEach((reward, index) => {
            const size = (width - 16) / rewards.length;
            const x = 8 + size * (index + 0.5);
            const art = ui.sprite(reward.icon, 28);
            art.position.set(x - size * 0.27, 160);
            const text = ui.text(reward.amount, 20, 0xffefbc, size * 0.65);
            text.position.set(x + size * 0.15, 160);
            card.addChild(art, text);
        });
        let label: string, detail = '', run: () => Promise<void>;
        if (claimed) {
            const ownedItem = Object.keys(offer.reward.items ?? {}).find(id => this.economy.owns(id));
            label = ownedItem ? 'EQUIP' : 'CLAIMED';
            detail = ownedItem ? 'YOURS TO KEEP' : 'REWARD COLLECTED';
            run = async () => {
                if (!ownedItem) throw new Error('This reward has already been collected');
                await this.options.useItem(ownedItem);
                this.status = `${this.economy.config.items.find(i => i.id === ownedItem)!.label} equipped!`;
            };
        } else {
            const remaining = this.economy.remaining(offer.id);
            if (offer.chest) {
                label = remaining ? offer.chest.skipWithAd ? 'AD: SKIP WAIT' : 'CHARGING' : 'CLAIM FREE';
                detail = remaining ? `READY IN ${countdown(remaining)}` : 'READY TO OPEN!';
            } else if ('ads' in offer.price) {
                label = `WATCH AD ${this.economy.progress(offer.id) + 1}/${offer.price.ads}`;
                detail = `${this.economy.progress(offer.id)} / ${offer.price.ads} ADS COMPLETED`;
            } else if ('currency' in offer.price) {
                const { currency, amount } = offer.price;
                label = `${formatBalance(amount)} ${this.economy.config.currencies.find(c => c.id === currency)!.label.toUpperCase()}`;
                detail = 'IN-GAME CURRENCY';
            } else { label = 'CLAIM FREE'; detail = 'ON THE HOUSE'; }
            run = async () => {
                const result = await this.economy.claim(offer.id, !!offer.chest && this.economy.remaining(offer.id) > 0);
                this.failed = false;
                this.status = result === 'cancelled' ? 'Ad cancelled. No reward or progress granted.'
                    : result === 'progress' ? `Progress saved: ${this.economy.progress(offer.id)} / ${'ads' in offer.price ? offer.price.ads : 1} ads completed.`
                    : `${offer.title} collected! ${Object.entries(offer.reward.currencies ?? {}).map(([id, amount]) => `+${amount} ${this.economy.config.currencies.find(c => c.id === id)!.label}`).join('  ')}${offer.reward.items ? ' Gear unlocked - tap EQUIP to use it.' : ''}`;
            };
        }
        const info = ui.text(detail, 18, 0xffdf8e, width - 14);
        info.name = `offer-progress:${offer.id}`;
        info.position.set(width / 2, 186);
        if ('ads' in offer.price && !claimed) {
            const ratio = this.economy.progress(offer.id) / offer.price.ads;
            const progress = new PIXI.Graphics().beginFill(0x282134).drawRoundedRect(12, 199, width - 24, 5, 2).endFill();
            if (ratio) progress.beginFill(0x82ec96).drawRoundedRect(12, 199, (width - 24) * ratio, 5, 2).endFill();
            card.addChild(progress);
        }
        card.addChild(tag, icon, title, description, info);
        this.button(card, `offer:${offer.id}`, width / 2, height - 48, width - 32, 76, claimed ? 'Green' : offer.chest ? 'Yellow' : 'Green', label,
            () => { if (!this.drag?.moved) void this.operation(run); }, 22);
        const action = card.getChildByName<PIXI.Container>(`offer:${offer.id}`)!;
        if (!claimed && ('ads' in offer.price || offer.chest?.skipWithAd && this.economy.remaining(offer.id) > 0)) {
            const video = ui.sprite('ItemIcon_Video', 25);
            video.x = -(width - 32) / 2 + 22;
            const text = action.children[1];
            text.x = 13;
            text.scale.set(Math.min(1, (width - 88) / text.getLocalBounds().width));
            action.addChild(video);
        }
        if (claimed && !Object.keys(offer.reward.items ?? {}).some(id => this.economy.owns(id))
            || offer.chest && this.economy.remaining(offer.id) > 0 && !offer.chest.skipWithAd) {
            action.eventMode = 'none';
            action.alpha = 0.65;
        }
        return card;
    }
    private button(parent: PIXI.Container, name: string, x: number, y: number, width: number, height: number,
        color: 'Red' | 'Green' | 'Yellow' | 'Purple', label: string, run: () => void, size = 30): void {
        const button = new PIXI.Container();
        button.name = name;
        button.position.set(x, y);
        button.addChild(this.parts!.button(color, width, height), this.parts!.text(label, size, 0xffffff, width - 12));
        button.eventMode = 'static';
        const hitWidth = Math.max(width, 44 / this.panel.scale.x);
        const hitHeight = Math.max(height, 44 / this.panel.scale.y);
        button.hitArea = new PIXI.Rectangle(-hitWidth / 2, -hitHeight / 2, hitWidth, hitHeight);
        button.cursor = 'pointer';
        button.alpha = this.working ? 0.65 : 1;
        button.on('pointertap', event => { event.stopPropagation(); if (!this.working) run(); });
        parent.addChild(button);
    }
    private setScroll(value: number): void {
        this.scroll = Math.max(0, Math.min(this.scrollMax, value));
        this.content.position.set(0, this.gridTop - this.scroll);
        this.scrollbar.clear();
        if (this.scrollMax > 0) {
            const height = this.gridHeight * this.gridHeight / (this.gridHeight + this.scrollMax);
            this.scrollbar.beginFill(0x261c30, 0.6).drawRoundedRect(this.width - 11, this.gridTop, 5, this.gridHeight, 2).endFill();
            this.scrollbar.beginFill(0xffe6a3).drawRoundedRect(this.width - 11,
                this.gridTop + (this.gridHeight - height) * this.scroll / this.scrollMax, 5, height, 2).endFill();
        }
    }
    private async operation(run: () => Promise<void>): Promise<void> {
        if (this.working) return;
        this.working = true;
        this.failed = false;
        this.status = 'Please wait...';
        this.build();
        try { await run(); }
        catch (error) {
            this.failed = true;
            this.status = error instanceof Error ? error.message : String(error);
            this.economy.host.report(error);
        } finally {
            this.working = false;
            if (this.isOpen && !this.disposed) {
                if (this.closeRequested) this.close();
                else this.build();
            }
        }
    }
    public close(): void {
        if (!this.isOpen) return;
        if (this.working || this.economy.busy) { this.closeRequested = true; return; }
        this.isOpen = false;
        ++this.token;
        this.view.visible = false;
        this.view.removeFromParent();
        this.options.toggled(false);
    }
    public dispose(): void {
        this.disposed = true;
        ++this.token;
        this.abort.abort();
        const open = this.isOpen;
        this.isOpen = false;
        this.view.destroy({ children: true });
        if (open) this.options.toggled(false);
    }
}
