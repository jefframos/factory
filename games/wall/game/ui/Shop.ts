// Shop.ts
//
// The shop, where the platform has purchases (IPlatformConnection.canBuy: the phone app, CrazyGames once it's let in,
// the mock with ?shop=1); elsewhere (Poki, YouTube ...) there's no button. Laid out as the pack's shop
// (Preview/13_Shop_1): the starter pack across the top, then what's had for good (no ads, double cash, auto hold), then
// medals (for relics). Paid for on the platform (its store's window), given here (WallProgress.grant). One-time ones
// already had are restored from the store when the game starts (restoreShop).

import { Game } from 'core/Game';
import PlatformHandler from 'core/platforms/PlatformHandler';
import gsap from 'gsap';
import * as PIXI from 'pixi.js';
import chestGem from '../../../../library3d/2d/ResourcesData/Sprites/Components/Icon_ItemIcons/Original/ItemIcon_Chest_Gem.png';
import chestWood from '../../../../library3d/2d/ResourcesData/Sprites/Components/Icon_ItemIcons/Original/ItemIcon_Chest_Wood.png';
import bestBadge from '../../../../library3d/2d/ResourcesData/Sprites/Components/Label/Label_Badge01_Yellow.png';
import { Gameplay } from '../ads/Gameplay';
import { WallAnalytics } from '../analytics/WallAnalytics';
import { WallAudio } from '../audio/WallAudio';
import { LOOK_TABS, gainLook, ownsLook } from '../data/Looks';
import { PRODUCTS, ProductDef, short } from '../data/WallConfig';
import { WallProgress, type ShopChest } from '../data/WallProgress';
import { PanelChrome, fit, frame, plainText, sprite, text, write } from './parts';

export const SHOP_ART = [chestWood, chestGem, bestBadge];

const BUTTON = 80;
const PANEL = { width: 660, height: 1040 };
const OFFER = { width: 600, height: 176 };
const CARD = { width: 188, height: 220, gap: 18, icon: 90 };
const CHEST_HEIGHT = 196;
const HEADER = { width: 600, height: 36 };
/** Its content starts this far down (the medals' line over it) and has this much under it; it's never shorter than `least`. */
const VIEW = { top: 125, foot: 30, least: 420 };
const CHESTS: { id: ShopChest; name: string; icon: string; wait: number; medals: number; video: boolean; color: number; inner: number }[] = [
    { id: 'hourly', name: 'HOURLY', icon: chestWood, wait: 3600, medals: 1, video: false, color: 0x329e58, inner: 0xa2e6a5 },
    { id: 'threeHour', name: '3 HOURS', icon: 'ItemIcon_Chest_Gold', wait: 10800, medals: 3, video: true, color: 0xd89518, inner: 0xffd66b },
    { id: 'daily', name: 'DAILY', icon: chestGem, wait: 86400, medals: 10, video: true, color: 0x8c4ac9, inner: 0xd3a4f5 },
];
/** The pack's shop colours (tools/ui-kit: shop card outer, inner). */
const COLORS = { panel: 0x2b3f8f, inner: 0x203070, card: 0x3f8cff, cardInner: 0x93c2ff, offer: 0xffb52e, offerInner: 0xffd66b, owned: 0x2fbf5b, ownedInner: 0x8ee6a8, header: 0x0f1736 };

/** Purchases can be made here, now. */
export const shopOpen = (): boolean => !!PlatformHandler.instance.platformIfReady;

const ENTITLEMENTS: Record<string, string> = { starter_pack: 'starter', no_ads: 'no_ads', double_cash: 'double_cash', auto_hold: 'auto_hold' };

function applyEntitlements(ids: string[]): void {
    const starter = WallProgress.applyStoreOwnership(ids.map((id) => ENTITLEMENTS[id]).filter(Boolean));
    Gameplay.setInterstitialsReady(true);
    if (starter) {
        const choices = LOOK_TABS.flatMap((tab) => tab.items.filter((item) => item.rarity === 'rare' && !ownsLook(tab.id, item)).map((item) => ({ slot: tab.id, item })));
        const pick = choices[Math.floor(Math.random() * choices.length)];
        if (pick) gainLook(pick.slot, pick.item);
        WallProgress.saveNow();
    }
}

/** One-time products the store says are had (a reinstall, another device): marked had. Once, at the start. */
export async function restoreShop(): Promise<void> {
    const platform = PlatformHandler.instance.platformIfReady;
    if (!platform?.canBuy?.() || !platform.restorePurchases) return;
    try {
        if (platform.getEntitlements) {
            Gameplay.setInterstitialsReady(false);
            platform.onEntitlementsChanged?.(applyEntitlements);
            applyEntitlements(await platform.getEntitlements());
            return;
        }
        WallProgress.restore(await platform.restorePurchases());
    } catch (error) {
        console.warn('[Shop] restore failed', error);
    }
}

// ---------------------------------------------------------------- the button

export class ShopButton extends PIXI.Container {
    private readonly alert = sprite('Icon_Exclamation', 30);
    private clock = 0;

    public constructor(open: () => void) {
        super();
        // (The storefront as a sticker, its white outline (merge1's), on its own as the settings' gear: no plate under it.)
        const icon = sprite('ItemIcon_Shop_Sticker', BUTTON * 0.9);
        this.alert.position.set(BUTTON / 2 - 12, -BUTTON / 2 + 12);
        this.addChild(icon, this.alert);
        this.hitArea = new PIXI.Circle(0, 0, BUTTON / 2);
        this.eventMode = 'static';
        this.cursor = 'pointer';
        this.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            open();
        });
    }

    public update(delta: number): void {
        this.clock += delta;
        // (The starter pack not had yet: marked.)
        this.alert.visible = !WallProgress.owns('starter');
        this.alert.scale.set(0.9 + 0.1 * Math.sin(this.clock * 6));
    }
}

// ---------------------------------------------------------------- the shop

export class ShopPanel extends PIXI.Container {
    public isOpen = false;
    private readonly dim = new PIXI.Graphics();
    private readonly panel = new PIXI.Container();
    private readonly viewport = new PIXI.Container();
    private readonly viewportMask = new PIXI.Graphics();
    private readonly balanceLayer = new PIXI.Container();
    private readonly scrollbar = new PIXI.Graphics();
    private body = new PIXI.Container();
    private readonly chrome = new PanelChrome('SHOP', COLORS.panel, COLORS.inner, () => this.setOpen(false));
    /** Where its content shows (panel units): as tall as it is, as far as the screen allows; it scrolls for the rest. */
    private view = { top: 0, height: 0 };
    private scroll = 0;
    private scrollMax = 0;
    private drag?: { y: number; scroll: number; moved: boolean };
    /** The store's own prices, by id (the game's where it says none). */
    private prices: Record<string, string> = {};
    private buying = false;
    private chestBusy = false;
    private chestSecond = -1;
    private chestRefreshers: (() => void)[] = [];
    private message = '';
    private readonly stopListening: () => void;

    public constructor(private readonly onToggle: (open: boolean) => void, private readonly got: (def: ProductDef, medals: number) => void) {
        super();
        this.stopListening = WallProgress.onChange(() => {
            if (this.isOpen) this.build();
        });
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.dim.on('pointertap', () => this.setOpen(false));
        this.panel.eventMode = 'static';
        this.panel.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            const point = this.panel.toLocal(event.global);
            if (point.y >= this.view.top && point.y <= this.view.top + this.view.height) this.drag = { y: point.y, scroll: this.scroll, moved: false };
        });
        this.panel.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
            if (!this.drag) return;
            const moved = this.panel.toLocal(event.global).y - this.drag.y;
            if (Math.abs(moved) > 10) this.drag.moved = true;
            if (this.drag.moved) this.setScroll(this.drag.scroll - moved);
        });
        const endDrag = () => window.setTimeout(() => { this.drag = undefined; }, 0);
        this.panel.on('pointerup', endDrag);
        this.panel.on('pointerupoutside', endDrag);
        this.panel.on('wheel', (event: PIXI.FederatedWheelEvent) => this.setScroll(this.scroll + event.deltaY * 0.6));
        this.viewport.mask = this.viewportMask;
        this.viewport.addChild(this.body);
        this.chrome.header.addChild(this.balanceLayer);
        this.chrome.resize(PANEL.width, PANEL.height);
        this.panel.addChild(this.chrome.under, this.viewportMask, this.viewport, this.scrollbar, this.chrome.over);
        this.addChild(this.dim, this.panel);
    }

    public setOpen(open: boolean): void {
        if (open === this.isOpen) return;
        this.isOpen = open;
        this.visible = open;
        Gameplay.setBlocked('shop', open);
        this.onToggle(open);
        WallAudio.play('claim', 0.5, open ? 0.8 : 0.9);
        if (!open) return;
        this.scroll = 0;
        WallAnalytics.panel('shop');
        this.build();
        this.reposition();
        void this.askPrices();
        gsap.killTweensOf(this.panel.scale);
        const { x } = this.panel.scale;
        gsap.fromTo(this.panel.scale, { x: x * 0.6, y: x * 0.6 }, { x, y: x, duration: 0.35, ease: 'back.out(1.8)' });
    }

    /** The store's prices (in the player's currency), once it says. */
    private async askPrices(): Promise<void> {
        const platform = PlatformHandler.instance.platformIfReady;
        if (!platform?.productPrices) return;
        try {
            this.prices = await platform.productPrices(PRODUCTS.map(({ id }) => id));
            if (!this.buying) this.message = platform.getEntitlements && !Object.keys(this.prices).length ? 'Store unavailable. Please try again.' : '';
            if (this.isOpen) this.build();
        } catch (error) {
            console.warn('[Shop] prices failed', error);
            if (!this.buying) this.message = 'Store unavailable. Please try again.';
            if (this.isOpen) this.build();
        }
    }

    private build(): void {
        this.body.destroy({ children: true });
        this.body = new PIXI.Container();
        this.viewport.addChild(this.body);
        this.balanceLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
        this.chestRefreshers = [];
        const balanceIcon = sprite('ItemIcon_Badge_Gold', 32);
        balanceIcon.position.set(-PANEL.width / 2 + 52, 88);
        const balance = text(`MEDALS ${short(WallProgress.medals)}`, 28, 0xffe14a, 0x7a3a00, 6);
        balance.anchor.set(0, 0.5);
        balance.position.set(-PANEL.width / 2 + 75, 88);
        fit(balance, PANEL.width - 210);
        this.balanceLayer.addChild(balanceIcon, balance);
        let y = 0;
        const header = (words: string) => {
            const bar = frame('BasicFrame_Round12', [12, 12, 12, 12], HEADER.width, HEADER.height);
            bar.tint = COLORS.header;
            bar.alpha = 0.85;
            const label = text(words, 24, 0x7fd8ff, 0x0a1030, 5);
            const row = new PIXI.Container();
            row.addChild(bar, label);
            row.y = y + HEADER.height / 2;
            this.body.addChild(row);
            y += HEADER.height + 10;
        };
        const platform = PlatformHandler.instance.platformIfReady;
        const available = (def: ProductDef): boolean => !!platform?.canBuy?.() && (!platform.getEntitlements || !!this.prices[def.id]);
        const offer = PRODUCTS.find((def) => def.section === 'offer' && !WallProgress.owns(def.id) && available(def));
        if (offer) {
            header('BEST OFFER');
            const card = this.offerCard(offer);
            card.y = y + OFFER.height / 2;
            this.body.addChild(card);
            y += OFFER.height + 14;
        }
        header('FREE CHESTS');
        CHESTS.forEach((def, index) => {
            const card = this.chestCard(def);
            card.position.set((index - 1) * (CARD.width + CARD.gap), y + CHEST_HEIGHT / 2);
            this.body.addChild(card);
        });
        y += CHEST_HEIGHT + 18;
        for (const [section, words] of [['forever', 'FOREVER'], ['medals', 'MEDALS FOR RELICS']] as const) {
            const defs = PRODUCTS.filter((def) => def.section === section && (available(def) || (!!platform?.canBuy?.() && WallProgress.owns(def.id))));
            if (!defs.length) continue;
            header(words);
            defs.forEach((def, i) => {
                const card = this.card(def);
                card.position.set((i - (defs.length - 1) / 2) * (CARD.width + CARD.gap), y + CARD.height / 2);
                this.body.addChild(card);
            });
            y += CARD.height + 14;
        }
        if (platform?.canBuy?.() && platform.restorePurchases) {
            const restore = new PIXI.Container();
            restore.addChild(frame('ItemFrame02_Single_Yellow', [25, 27, 25, 27], 250, 50), text('RESTORE PURCHASES', 19, 0xffffff, 0x7a3a00, 4));
            restore.position.set(0, y + 32);
            restore.alpha = this.buying ? 0.5 : 1;
            restore.eventMode = this.buying ? 'none' : 'static';
            restore.cursor = 'pointer';
            restore.on('pointertap', () => { if (!this.drag?.moved) void this.restore(); });
            this.body.addChild(restore);
            y += 72;
        }
        if (this.message) {
            const message = text(this.message, 18, 0xffffff, 0x0a1030, 3);
            message.position.set(0, 109);
            fit(message, PANEL.width - 40);
            this.balanceLayer.addChild(message);
        }
        this.shape(y + 16);
        this.setScroll(this.scroll);
    }

    /** As tall as its content (`content` high), no taller than the screen has room for at full size; it scrolls for the rest. */
    private shape(content: number): void {
        const screen = Game.safeScreenData ?? Game.overlayScreenData;
        const room = screen ? Math.max(VIEW.least, screen.height - 110) : PANEL.height;
        const height = Math.max(VIEW.least, Math.min(PANEL.height, room, VIEW.top + content + VIEW.foot));
        this.chrome.resize(PANEL.width, height);
        this.view = { top: -height / 2 + VIEW.top, height: height - VIEW.top - VIEW.foot };
        this.scrollMax = Math.max(0, content - this.view.height);
        this.viewportMask.clear().beginFill(0xffffff).drawRect(-PANEL.width / 2 + 16, this.view.top, PANEL.width - 32, this.view.height).endFill();
    }

    private setScroll(value: number): void {
        this.scroll = Math.max(0, Math.min(this.scrollMax, value));
        this.body.y = this.view.top - this.scroll;
        this.scrollbar.clear();
        if (this.scrollMax <= 0) return;
        const view = this.view.height;
        const height = Math.max(40, view * view / (view + this.scrollMax));
        const top = this.view.top + (view - height) * this.scroll / this.scrollMax;
        this.scrollbar.beginFill(0xffffff, 0.55).drawRoundedRect(PANEL.width / 2 - 20, top, 5, height, 2).endFill();
    }

    private price(def: ProductDef): string {
        return this.prices[def.id] ?? def.price;
    }

    private chestCard(def: typeof CHESTS[number]): PIXI.Container {
        const card = new PIXI.Container();
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], CARD.width, CHEST_HEIGHT);
        back.tint = def.color;
        const inner = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], CARD.width - 18, CHEST_HEIGHT - 12);
        inner.tint = def.inner;
        const icon = sprite(def.icon, 70);
        icon.y = -50;
        const name = text(`${def.name}  +${def.medals}`, 26, 0x1b2456, 0xffffff, 4);
        name.y = 4;
        fit(name, CARD.width - 18);
        const button = new PIXI.Container();
        button.addChild(frame('ItemFrame02_Single_Yellow', [25, 27, 25, 27], CARD.width - 24, 52));
        const label = text('', 26, 0xffffff, 0x7a3a00, 5);
        const video = sprite('ItemIcon_Video', 32);
        video.position.set(-56, 0);
        button.addChild(video, label);
        button.y = 60;
        button.cursor = 'pointer';
        button.on('pointertap', () => { if (!this.drag?.moved) void this.claimChest(def); });
        card.addChild(back, inner, icon, name, button);
        const refresh = () => {
            const seconds = Math.ceil(WallProgress.shopChestIn(def.id));
            const available = !def.video || Gameplay.videos === 'on';
            const remaining = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
            write(label, seconds > 0 ? remaining : !available ? 'NO VIDEO' : def.video ? 'WATCH' : 'FREE', CARD.width - 45);
            video.visible = def.video && seconds === 0 && available;
            label.x = video.visible ? 14 : 0;
            button.eventMode = seconds === 0 && available && !this.chestBusy && !this.buying ? 'static' : 'none';
            button.alpha = button.eventMode === 'static' ? 1 : 0.6;
        };
        this.chestRefreshers.push(refresh);
        refresh();
        return card;
    }

    private async claimChest(def: typeof CHESTS[number]): Promise<void> {
        if (this.chestBusy || this.buying || WallProgress.shopChestIn(def.id) > 0) return;
        if (def.video && Gameplay.videos !== 'on') return;
        this.chestBusy = true;
        this.chestRefreshers.forEach((refresh) => refresh());
        try {
            if (def.video && !(await Gameplay.watchVideo())) return;
            if (!WallProgress.claimShopChest(def.id, def.wait, def.medals)) return;
            this.message = `+${short(def.medals)} MEDALS`;
            WallAudio.play('claim');
            this.got({ id: def.id, kind: 'consumable', section: 'medals', name: `${def.name} CHEST`, what: '', price: '', icon: def.icon, give: { medals: def.medals } }, def.medals);
            if (this.isOpen) {
                this.build();
                this.showMedals(def.medals);
            }
        } finally {
            this.chestBusy = false;
            this.chestRefreshers.forEach((refresh) => refresh());
        }
    }

    public update(): void {
        if (!this.isOpen) return;
        const second = Math.floor(Date.now() / 1000);
        if (second === this.chestSecond) return;
        this.chestSecond = second;
        this.chestRefreshers.forEach((refresh) => refresh());
    }

    /** The starter pack: across the panel, gold, BEST. */
    private offerCard(def: ProductDef): PIXI.Container {
        const card = new PIXI.Container();
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], OFFER.width, OFFER.height);
        back.tint = COLORS.offer;
        const inner = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], OFFER.width - 24, OFFER.height - 24);
        inner.tint = COLORS.offerInner;
        const glow = sprite('ItemFrame_BgGlow', 200);
        glow.position.set(-OFFER.width / 2 + 110, 0);
        glow.alpha = 0.8;
        const icon = sprite(def.icon, 140);
        icon.position.set(-OFFER.width / 2 + 110, 0);
        const name = text(def.name, 38, 0xffffff, 0x7a3a00, 8);
        name.anchor.set(0, 0.5);
        name.position.set(-OFFER.width / 2 + 200, -38);
        const what = plainText(def.what, 15, 0x7a3a00, 0xffe3a0, 2);
        what.anchor.set(0, 0.5);
        what.position.set(-OFFER.width / 2 + 200, 2);
        fit(what, OFFER.width - 230);
        const best = text('BEST', 22, 0xffffff, 0x7a3a00, 5);
        const tag = sprite(bestBadge, 84);
        const badge = new PIXI.Container();
        badge.addChild(tag, best);
        badge.position.set(-OFFER.width / 2 + 35, -OFFER.height / 2 + 6);
        badge.rotation = -0.2;
        const price = this.priceButton(def, 170);
        price.position.set(OFFER.width / 2 - 110, 40);
        card.addChild(back, inner, glow, icon, name, what, price, badge);
        return card;
    }

    /** One of the others: a shop card, its icon, name, what it does, and its price (or OWNED). */
    private card(def: ProductDef): PIXI.Container {
        const card = new PIXI.Container();
        const owned = def.kind === 'once' && WallProgress.owns(def.id);
        const back = frame('CardFrame03_n_Bg', [30, 29, 30, 33], CARD.width, CARD.height);
        back.tint = owned ? COLORS.owned : COLORS.card;
        const inner = frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], CARD.width - 20, CARD.height - 74);
        inner.tint = owned ? COLORS.ownedInner : COLORS.cardInner;
        inner.y -= 24;
        const icon = sprite(def.icon, CARD.icon);
        icon.y = -54;
        const name = text(def.name, 22, 0x1b2456, 0xffffff, 4);
        name.y = 5;
        fit(name, CARD.width - 30);
        card.addChild(back, inner, icon, name);
        if (def.what) {
            const what = plainText(def.what, 14, 0x1b2456, 0xd6e6ff, 2);
            what.y = 30;
            fit(what, CARD.width - 30);
            card.addChild(what);
        }
        if (owned) {
            const check = sprite('Icon_Check02', 44);
            check.y = CARD.height / 2 - 34;
            card.addChild(check);
        } else {
            const price = this.priceButton(def, CARD.width - 30);
            price.y = CARD.height / 2 - 43;
            card.addChild(price);
        }
        return card;
    }

    /** Its price, a button: the store's window, then what it gives. */
    private priceButton(def: ProductDef, width: number): PIXI.Container {
        const button = new PIXI.Container();
        button.addChild(frame('ItemFrame02_Single_Yellow', [25, 27, 25, 27], width, 50));
        const label = text(this.price(def), 28, 0xffffff, 0x7a3a00, 7);
        fit(label, width - 24);
        button.addChild(label);
        button.alpha = this.buying ? 0.5 : 1;
        button.eventMode = this.buying ? 'none' : 'static';
        button.cursor = 'pointer';
        button.on('pointertap', () => { if (!this.drag?.moved) void this.buy(def, button); });
        return button;
    }

    private async buy(def: ProductDef, button: PIXI.Container): Promise<void> {
        const platform = PlatformHandler.instance.platformIfReady;
        if (this.buying || !platform?.purchase) return;
        this.buying = true;
        Gameplay.setBlocked('purchase', true);
        this.message = 'Purchase processing...';
        const medalsBefore = WallProgress.medals;
        let medalsReceived = 0;
        try {
            gsap.fromTo(button.scale, { x: 0.9, y: 0.9 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
            if (this.isOpen) this.build();
            let bought = false;
            try {
                bought = await platform.purchase(def.id);
            } catch (error) {
                console.warn('[Shop] purchase failed', error);
                this.message = 'Purchase failed. Please try again.';
            }
            WallAnalytics.shop(def.id, bought ? 'bought' : 'cancelled');
            if (!bought) {
                if (this.message === 'Purchase processing...') this.message = '';
                return;
            }
            if (!platform.getEntitlements || def.kind === 'consumable') WallProgress.grant(def);
            if (def.give.look && !platform.getEntitlements) {
                const choices = LOOK_TABS.flatMap((tab) => tab.items.filter((item) => item.rarity === def.give.look && !ownsLook(tab.id, item)).map((item) => ({ slot: tab.id, item })));
                const pick = choices[Math.floor(Math.random() * choices.length)];
                if (pick) gainLook(pick.slot, pick.item);
            }
            medalsReceived = Math.max(0, WallProgress.medals - medalsBefore);
            this.message = medalsReceived ? `+${short(medalsReceived)} MEDALS` : 'Purchase complete.';
            WallProgress.saveNow();
            WallAudio.play('tool');
            this.got(def, medalsReceived);
        } finally {
            this.buying = false;
            Gameplay.setBlocked('purchase', false);
            if (this.isOpen) this.build();
        }
        if (medalsReceived && this.isOpen) this.showMedals(medalsReceived);
    }

    private showMedals(amount: number): void {
        const reward = new PIXI.Container();
        reward.eventMode = 'none';
        const glow = sprite('ItemFrame_BgGlow', 320);
        glow.tint = 0xffd23c;
        const icon = sprite('ItemIcon_Badge_Gold', 170);
        icon.y = -35;
        const label = text(`+${short(amount)} MEDALS`, 40, 0xffe14a, 0x7a3a00, 8);
        label.y = 90;
        fit(label, PANEL.width - 80);
        const balance = text(`TOTAL ${short(WallProgress.medals)}`, 25, 0xffffff, 0x7a3a00, 5);
        balance.y = 138;
        reward.addChild(glow, icon, label, balance);
        this.panel.addChild(reward);
        gsap.fromTo(reward.scale, { x: 0.4, y: 0.4 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2)' });
        gsap.to(reward, { alpha: 0, y: -70, delay: 1.3, duration: 0.4, onComplete: () => reward.destroy({ children: true }) });
    }

    private async restore(): Promise<void> {
        const platform = PlatformHandler.instance.platformIfReady;
        if (this.buying || !platform?.restorePurchases) return;
        this.buying = true;
        Gameplay.setBlocked('purchase', true);
        this.message = 'Restoring purchases...';
        try {
            if (this.isOpen) this.build();
            const owned = await platform.restorePurchases();
            if (platform.getEntitlements) applyEntitlements(owned);
            else WallProgress.restore(owned);
            WallProgress.saveNow();
            const ids = new Set(owned.map((id) => ENTITLEMENTS[id] ?? id));
            const count = PRODUCTS.filter((def) => def.kind === 'once' && ids.has(def.id)).length;
            this.message = count ? `${count} ${count === 1 ? 'PURCHASE' : 'PURCHASES'} FOUND` : 'NO PURCHASES FOUND';
        } catch (error) {
            console.warn('[Shop] restore failed', error);
            this.message = 'Restore failed. Please try again.';
        } finally {
            this.buying = false;
            Gameplay.setBlocked('purchase', false);
            if (this.isOpen) this.build();
        }
    }

    public override destroy(options?: PIXI.IDestroyOptions | boolean): void {
        this.stopListening();
        super.destroy(options);
    }

    public reposition(): void {
        const full = Game.overlayScreenData;
        const screen = Game.safeScreenData ?? full;
        if (!screen || !full || !this.isOpen) return;
        const { width, height, center } = screen;
        this.dim.clear().beginFill(0x070b1c, 0.8).drawRect(full.topLeft.x - 400, full.topLeft.y - 400, full.width + 800, full.height + 800).endFill();
        this.panel.position.set(center.x, center.y + 16);
        this.panel.scale.set(Math.min(1, (height - 70) / (this.chrome.height + 40), (width - 30) / PANEL.width));
    }
}

