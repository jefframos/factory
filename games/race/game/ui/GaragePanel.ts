// GaragePanel.ts
//
// The race's garage, over the car wash's scene (a racing game's garage, its way): the sections' tabs along the top (words,
// leaning, the open one lit magenta, a line under them all); a dock holding the open section (along the foot on an
// upright screen, down the right on a wide one):
//  - CARS: every car in the game to see, buy and drive (CarShop);
//  - UPGRADES: the car's ratings (speed, acceleration, handling, fuel, boost: a bar of segments each), a buy button on
//    each row (a level up for its cost);
//  - PAINT, STICKERS: the customizing (CustomizePanel's).
// What doesn't fit in it scrolls (a drag up and down; a tap after a drag isn't one). Round it: the coins (top right), the
// car's ratings named (the cars open: the one on show's), the race button (green, a flag) on its own. The car has the
// rest of the screen (GARAGE_LAYOUT: the scene fits it there).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { Game } from 'core/Game';
import { STAT_KEYS, STAT_RANGE, UPGRADE, statsWith, upgradeCost, type CarStats, type StatKey } from '../data/CarStats';
import { RaceProgress } from '../data/RaceProgress';
import { CleanAudio } from '../audio/CleanAudio';
import { baked, icon, slice, toolPicture } from './hudArt';
import { plainText, sprite, text, write } from './parts';
import { CustomizeContent, DOCK_DRAG, tap, type CustomizeHandlers } from './CustomizePanel';
import { CarShop, type CarShopHandlers } from './CarShop';
import { SEGMENT_LOOK, SegmentBar } from './SegmentBar';
import { COIN, glass, hudIcon, moneyPanel, tabBack, wideButton } from './synthKit';
import { carThumb } from './CarThumbs';
import { bakedOnce } from './bakeCache';
import { RaceAnalytics } from '../analytics/RaceAnalytics';

/** The dock's sections, in its order. */
export type GarageTab = 'cars' | 'upgrades' | 'paint' | 'stickers';
const TAB_ORDER: GarageTab[] = ['cars', 'upgrades', 'paint', 'stickers'];
const TAB_NAME: Record<GarageTab, string> = { cars: 'CARS', upgrades: 'UPGRADES', paint: 'PAINT', stickers: 'STICKERS' };

/**
 * The dock (design units): its tabs' size (spread across it, each its icon and its word), the word's size, its edge;
 * upright, the most of the screen's height it takes; wide, its width (a share of the screen's, between these), how far
 * down it starts; the race button's size; the drag that's a scroll, not a tap (pixels).
 */
export const DOCK = { tab: 86, word: 15, tabs: 50, tabsTop: 86, tabWord: 26, pad: 14, upright: 0.46, uprightStickers: 0.58, wide: 0.36, wideMin: 380, wideMax: 480, wideTop: 76, race: 210, raceHeight: 78, upgradeHeight: 64, drag: 10 };

/** Each rating's name (over its bar, in the car's ratings card). */
const STAT_WORD: Record<StatKey, string> = { speed: 'SPEED', accel: 'ACCEL', handling: 'HANDLING', fuel: 'FUEL', boost: 'BOOST' };

/** Each rating's icon (the game's own, flat white: games/race/icons) and colour. */
export const STAT_INFO: Record<StatKey, { frame: string; color: number }> = {
    speed: { frame: 'stat_speed', color: 0xffc93a },
    accel: { frame: 'stat_accel', color: 0xff6a3d },
    handling: { frame: 'stat_handling', color: 0x4fd1ff },
    fuel: { frame: 'stat_fuel', color: 0xff4a4a },
    boost: { frame: 'stat_boost', color: 0x40b9ff },
};

/** The ratings: the upgrades' rows (a row's height, the icon, the bar's height, the buy button), the small card's (top right). */
const STATS = {
    full: { row: 66, icon: 42, bar: 20, button: 122, buttonHeight: 50, word: 17 },
    small: { row: 30, icon: 22, bar: 10, width: 300, pad: 12, word: 15, wordWidth: 92 },
    pad: 12, coinsWidth: 150,
};
/** Where the car's room is (the UI layer's units): the scene fits the car in it. */
export const GARAGE_LAYOUT = { top: 200, bottom: 800, left: 0, right: 720 };

/** A car seen from the side (white): the Cars tab's icon. */
function carGlyph(): PIXI.Container {
    const g = new PIXI.Graphics();
    g.lineStyle(5, 0x12263e).beginFill(0xffffff);
    g.drawPolygon([-34, 8, -34, -4, -22, -8, -12, -20, 14, -20, 24, -8, 34, -4, 34, 8]).endFill();
    g.lineStyle(0).beginFill(0x40b9ff).drawPolygon([-9, -16, 0, -16, 0, -8, -16, -8]).drawPolygon([4, -16, 12, -16, 19, -8, 4, -8]).endFill();
    g.lineStyle(4, 0x12263e).beginFill(0x2a3346).drawCircle(-18, 10, 8).drawCircle(18, 10, 8).endFill();
    const holder = new PIXI.Container();
    holder.addChild(g);
    return baked(holder);
}

/** A rating's row: its icon, its bar; the upgrades' a buy button too (its back, the coin, the cost, a tick at the top). */
interface StatRow {
    root: PIXI.Container;
    badge: PIXI.Sprite;
    bar: SegmentBar;
    /** Its buy button: its three backs (made once: the one for now shown), the coin, the cost, a tick at the top. */
    button?: { root: PIXI.Container; backs: Record<'can' | 'cannot' | 'top', PIXI.Container>; cost: PIXI.Text; coin: PIXI.Sprite; max: PIXI.Sprite };
}

export class GaragePanel extends PIXI.Container {
    public tab: GarageTab = 'paint';
    public onTab: ((tab: GarageTab) => void) | null = null;
    public onRace: (() => void) | null = null;
    /** A rating a level up (for the car's jiggle). */
    public onUpgrade: ((key: StatKey) => void) | null = null;
    /** The car in the garage. */
    public vehicle = 'car-17';
    /** The sections' own: the customizing's, the car shop's. */
    public readonly customize: CustomizeContent;
    public readonly shop: CarShop;

    private readonly coins = new PIXI.Container();
    private readonly money = moneyPanel(196, 64);
    /** The small ratings (top right). */
    private readonly small = new PIXI.Container();
    private smallBack: PIXI.Container = new PIXI.Container();
    private readonly smallRows = new Map<StatKey, StatRow>();
    /** The upgrades' ratings (in the dock). */
    private readonly upgrades = new PIXI.Container();
    private readonly fullRows = new Map<StatKey, StatRow>();
    /** The dock: its back (made again only when its size changes), its tabs and the open one's name, what's in it (masked, scrolled). */
    private readonly dock = new PIXI.Container();
    private dockBack: PIXI.Container = new PIXI.Container();
    private dockSize = '';
    private smallSize = '';
    private readonly tabs = new Map<GarageTab, { root: PIXI.Container; lit: PIXI.NineSlicePlane; word: PIXI.Text }>();
    /** The tabs' strip along the top, the line under it. */
    private readonly topTabs = new PIXI.Container();
    private readonly tabLine = new PIXI.Sprite(PIXI.Texture.WHITE);
    private readonly viewport = new PIXI.Container();
    private readonly viewMask = new PIXI.Graphics();
    private readonly content = new PIXI.Container();
    private scroll = 0;
    private scrollMax = 0;
    private drag: { id: number; y: number; from: number } | null = null;
    private readonly race = new PIXI.Container();
    /** The gold upgrade button over it (not with the upgrades open). */
    private readonly upgrade = new PIXI.Container();
    private time = 0;
    /** What the bars show (eased to the ratings). */
    private readonly shown = new Map<StatKey, number>();

    public constructor(customize: CustomizeHandlers, shop: CarShopHandlers) {
        super();
        this.customize = new CustomizeContent(customize);
        // (A page of stickers turned: laid out again.)
        this.customize.onRelayout = () => this.relayout();
        this.shop = new CarShop(shop);
        // The coins.
        this.coins.addChild(this.money.root);
        // The ratings: the small card's rows, the upgrades' rows (with their buy buttons).
        this.small.addChild(this.smallBack);
        for (const key of STAT_KEYS) {
            const row = this.statRow(this.small, STATS.small.icon, false, key);
            // (One line each: the icon, the name, the bar.)
            const word = text(STAT_WORD[key], STATS.small.word, 0xbfe8ff, 0x0b0420, 4);
            word.anchor.set(0, 0.5);
            word.skew.x = -0.2;
            word.position.set(STATS.small.icon / 2 + 8, 0);
            row.root.addChild(word);
            this.smallRows.set(key, row);
            // (The upgrades': the name over the bar.)
            const full = this.statRow(this.upgrades, STATS.full.icon, true, key);
            const name = text(STAT_WORD[key], STATS.full.word, 0xbfe8ff, 0x0b0420, 4);
            name.anchor.set(0, 1);
            name.skew.x = -0.2;
            name.position.set(STATS.full.icon / 2 + 10, -2);
            full.root.addChild(name);
            this.fullRows.set(key, full);
        }
        // The dock: its tabs, its name, what's in it.
        // The tabs: words along the top, the open one on a lit magenta pill; a line under them all.
        for (const tab of TAB_ORDER) {
            const root = new PIXI.Container();
            const lit = new PIXI.NineSlicePlane(PIXI.Texture.from('rhud_pill'), 30, 0, 30, 0);
            const word = text(TAB_NAME[tab], DOCK.tabWord, 0xffffff, 0x0b0420, 5);
            word.skew.x = -0.2;
            root.addChild(lit, word);
            tap(root, () => {
                if (tab === this.tab) return;
                CleanAudio.play('tap');
                this.showTab(tab);
                this.onTab?.(tab);
            });
            this.tabs.set(tab, { root, lit, word });
            this.topTabs.addChild(root);
        }
        this.tabLine.tint = 0x00e5ff;
        this.tabLine.alpha = 0.45;
        this.topTabs.addChildAt(this.tabLine, 0);
        this.viewport.addChild(this.content);
        this.viewport.mask = this.viewMask;
        this.dock.addChild(this.viewport, this.viewMask);
        // (A drag on what's in it scrolls it.)
        this.viewport.eventMode = 'static';
        this.viewport.on('pointerdown', (event: PIXI.FederatedPointerEvent) => {
            DOCK_DRAG.moved = false;
            this.drag = { id: event.pointerId, y: event.global.y, from: this.scroll };
        });
        this.viewport.on('globalpointermove', (event: PIXI.FederatedPointerEvent) => {
            const drag = this.drag;
            if (!drag || drag.id !== event.pointerId) return;
            const moved = event.global.y - drag.y;
            if (Math.abs(moved) > DOCK.drag) DOCK_DRAG.moved = true;
            if (DOCK_DRAG.moved) this.setScroll(drag.from - moved / Math.max(0.01, this.dock.worldTransform.d));
        });
        const end = () => {
            this.drag = null;
            // (A tap after the drag still sees it moved; the next press clears it.)
        };
        this.viewport.on('pointerup', end);
        this.viewport.on('pointerupoutside', end);
        // The race button.
        const flag = icon('flag', DOCK.raceHeight * 0.78);
        flag.x = -DOCK.race * 0.22;
        const go = text('RACE', 34, 0xffffff, 0x065a40, 7);
        go.skew.x = -0.2;
        go.x = DOCK.race * 0.13;
        this.race.addChild(wideButton('go', DOCK.race, DOCK.raceHeight), flag, go);
        tap(this.race, () => {
            CleanAudio.play('tap');
            this.onRace?.();
        });
        // The upgrade button (gold, a star; over the race button): the upgrades, as their tab opens them.
        // (The green arrow up: the ufo game's UpArrow_Green, in the atlas; clear of the word.)
        const star = sprite('UpArrow_Green', DOCK.upgradeHeight * 0.68);
        star.x = -DOCK.race * 0.36;
        const up = text('UPGRADE', 28, 0xffffff, 0x6a3a00, 6);
        up.skew.x = -0.2;
        up.x = DOCK.race * 0.1;
        this.upgrade.addChild(goldButton(DOCK.race, DOCK.upgradeHeight), star, up);
        tap(this.upgrade, () => {
            if (this.tab === 'upgrades') return;
            RaceAnalytics.button('upgrade');
            CleanAudio.play('tap');
            this.showTab('upgrades');
            this.onTab?.('upgrades');
        });
        this.addChild(this.small, this.dock, this.topTabs, this.coins, this.race, this.upgrade, this.shop.action, this.customize.paintBar, this.customize.stickerBar);
        this.refresh(true);
    }

    /**
     * A picture of the player's car (drawn from its model: CarThumbs), `size` across; `up`: a green arrow up over its
     * corner (the upgrades').
     */
    private carPicture(size: number, up: boolean): PIXI.Container {
        const holder = new PIXI.Container();
        const car = new PIXI.Sprite(PIXI.Texture.EMPTY);
        car.anchor.set(0.5);
        holder.addChild(car);
        carThumb(RaceProgress.vehicle, (texture) => {
            if (car.destroyed) return;
            car.texture = texture;
            car.scale.set(size / Math.max(1, texture.width));
        });
        if (up) {
            const arrow = bakedOnce('upgrade-arrow', () => new PIXI.Graphics().lineStyle(5, 0x0b0420).beginFill(0x2fe04a).drawPolygon([0, -22, 18, -2, 8, -2, 8, 20, -8, 20, -8, -2, -18, -2]).endFill());
            arrow.position.set(size * 0.28, -size * 0.12);
            holder.addChild(arrow);
        }
        return holder;
    }

    /** A rating's row in `parent`: its icon, its bar, a buy button (the upgrades'). */
    private statRow(parent: PIXI.Container, size: number, buyable: boolean, key: StatKey): StatRow {
        const root = new PIXI.Container();
        const badge = sprite(STAT_INFO[key].frame, size);
        const bar = new SegmentBar();
        root.addChild(bar, badge);
        const row: StatRow = { root, badge, bar };
        if (buyable) {
            const button = new PIXI.Container();
            const { button: w, buttonHeight: h } = STATS.full;
            const backs = { can: wideButton('go', w, h), cannot: wideButton('off', w, h), top: wideButton('off', w, h) };
            const coin = hudIcon(COIN, 32);
            coin.x = -w / 2 + 26;
            const cost = plainText('0', 22, 0xffffff, 0x0b3a1a, 4);
            cost.x = 12;
            const max = sprite('Icon_Check03_s', 38);
            button.addChild(backs.can, backs.cannot, backs.top, coin, cost, max);
            tap(button, () => this.buy(key));
            root.addChild(button);
            row.button = { root: button, backs, cost, coin, max };
        }
        parent.addChild(root);
        return row;
    }

    /** A rating a level up: paid for (a shake if it can't be), the bar filling, the row popping. */
    private buy(key: StatKey): void {
        const row = this.fullRows.get(key);
        const paid = RaceProgress.upgrade(key, this.vehicle);
        if (paid === undefined) {
            CleanAudio.play('tap', 0.7, 0.7);
            const button = row?.button?.root;
            if (button) gsap.to(button, { duration: 0.3, keyframes: { x: [button.x - 8, button.x + 7, button.x - 4, button.x] } });
            return;
        }
        CleanAudio.play('cash');
        CleanAudio.play('sparkle', 0.8, 1.2);
        RaceAnalytics.upgrade(key, RaceProgress.levels(this.vehicle)[key]);
        if (row) gsap.fromTo(row.root.scale, { x: 1.05, y: 1.05 }, { x: 1, y: 1, duration: 0.35, ease: 'back.out(3)' });
        gsap.fromTo(this.coins.scale, { x: 1.15, y: 1.15 }, { x: 1, y: 1, duration: 0.3, ease: 'back.out(3)' });
        this.refresh();
        this.onUpgrade?.(key);
    }

    /** The section open: its tab lit, its name, what's in it (from its top). */
    public showTab(tab: GarageTab, now = false): void {
        RaceAnalytics.tab(tab);
        if (tab !== this.tab) this.scroll = 0;
        this.tab = tab;
        this.reposition();
        if (!now) gsap.fromTo(this.content, { alpha: 0 }, { alpha: 1, duration: 0.2, ease: 'power1.out' });
    }

    /** What's in the dock laid out again (a sticker picked, the gun taken up: its rows change). */
    public relayout(): void {
        this.reposition();
    }

    /** The coins, the ratings' levels and costs, the shops' locks, as they are now. */
    public refresh(now = false): void {
        write(this.money.count, String(RaceProgress.coins), 196 - 90);
        const levels = RaceProgress.levels(this.vehicle);
        const coins = RaceProgress.coins;
        for (const key of STAT_KEYS) {
            if (now) this.shown.set(key, statsWith(this.vehicle, levels)[key]);
            const parts = this.fullRows.get(key)?.button;
            if (!parts) continue;
            const cost = upgradeCost(levels[key]);
            const can = cost !== undefined && coins >= cost;
            parts.backs.top.visible = cost === undefined;
            parts.backs.can.visible = can;
            parts.backs.cannot.visible = cost !== undefined && !can;
            parts.max.visible = cost === undefined;
            parts.coin.visible = parts.cost.visible = cost !== undefined;
            if (cost !== undefined) write(parts.cost, String(cost));
            // (The coin and its cost together in the button's middle.)
            const across = parts.coin.width + 8 + parts.cost.width;
            parts.coin.x = -across / 2 + parts.coin.width / 2;
            parts.cost.x = parts.coin.x + parts.coin.width / 2 + 8 + parts.cost.width / 2;
            parts.root.alpha = can || cost === undefined ? 1 : 0.75;
        }
        this.customize.refresh();
        this.shop.refresh();
        this.drawBars(levels);
    }

    /**
     * The ratings' bars (the small card's and the upgrades'): how far each is lit (the rating now), the next upgrade's
     * (the upgrades'), the most it can reach. Only what's changed is touched (SegmentBar).
     */
    private drawBars(levels = RaceProgress.levels(this.vehicle)): void {
        const base = statsWith(this.vehicle, {});
        const most = statsWith(this.vehicle, Object.fromEntries(STAT_KEYS.map((key) => [key, UPGRADE.levels])) as Partial<CarStats>);
        const count = SEGMENT_LOOK.count;
        const segments = (r: number) => Math.round((Math.max(0, Math.min(STAT_RANGE.max, r)) / STAT_RANGE.max) * count);
        for (const key of STAT_KEYS) {
            const rating = this.shown.get(key) ?? base[key];
            const lit = Math.max(1, segments(rating));
            const reach = segments(most[key]);
            const next = upgradeCost(levels[key]) !== undefined ? segments(Math.min(STAT_RANGE.max, rating + UPGRADE.step)) : lit;
            this.smallRows.get(key)?.bar.setValues(lit, lit, reach);
            this.fullRows.get(key)?.bar.setValues(lit, next, reach);
        }
    }

    /** Each frame: the bars easing to the ratings, the race button breathing. */
    public tick(delta: number): void {
        this.time += delta;
        const target = statsWith(this.vehicle, RaceProgress.levels(this.vehicle));
        for (const key of STAT_KEYS) {
            const at = this.shown.get(key) ?? target[key];
            this.shown.set(key, at + (target[key] - at) * Math.min(1, delta * 6));
        }
        this.drawBars();
        // (The next upgrade's segments breathing: only their alpha.)
        if (this.tab === 'upgrades') {
            const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * 6));
            for (const row of this.fullRows.values()) row.bar.setPulse(pulse);
        }
        this.race.scale.set(1 + Math.sin(this.time * 5) * 0.04);
        this.upgrade.scale.set(1 + Math.sin(this.time * 5 + 1.6) * 0.035);
    }

    private setScroll(value: number): void {
        this.scroll = Math.max(0, Math.min(this.scrollMax, value));
        this.content.y = -this.scroll;
    }

    /** The open section's content, laid out `width` across; its height. */
    private fillContent(width: number, room: number): number {
        this.content.removeChildren();
        switch (this.tab) {
            case 'cars':
                this.content.addChild(this.shop.view);
                return this.shop.layout(width);
            case 'paint':
                this.content.addChild(this.customize.paint);
                return this.customize.layoutPaint(width);
            case 'stickers':
                this.content.addChild(this.customize.stickers);
                return this.customize.layoutStickers(width, room);
            default: {
                this.content.addChild(this.upgrades);
                const way = STATS.full;
                const barWidth = Math.max(80, width - way.icon - 12 - way.button - 14);
                STAT_KEYS.forEach((key, i) => {
                    const row = this.fullRows.get(key)!;
                    row.bar.setSize(barWidth, way.bar);
                    row.root.position.set(-width / 2 + way.icon / 2, way.row * (i + 0.5));
                    row.bar.position.set(way.icon / 2 + 10, way.bar / 2 + 2);
                    row.button!.root.position.set(way.icon / 2 + 10 + barWidth + 14 + way.button / 2, 0);
                });
                return way.row * STAT_KEYS.length;
            }
        }
    }

    /**
     * Laid out for the screen: upright, the dock along the foot (as tall as it needs, at most a share of the screen),
     * the race button over its right end, the small ratings under the coins; wide, the dock down the right under the
     * coins, the small ratings beside it, the race button at the foot of the car's room. GARAGE_LAYOUT: the room left.
     */
    public reposition(): void {
        const screen = Game.overlayScreenData;
        const safe = Game.safeScreenData ?? screen;
        if (!screen || !safe) return;
        const upright = screen.width < screen.height;
        this.coins.position.set(safe.topLeft.x + safe.width - 12 - 196 / 2, safe.topLeft.y + 44);
        // The tabs along the top: spread across, under the money's row; the open one on its pill.
        const tabsWidth = safe.width - 24;
        const tabsY = safe.topLeft.y + DOCK.tabsTop + DOCK.tabs / 2;
        this.topTabs.position.set(safe.topLeft.x + 12, tabsY);
        const tabStep = tabsWidth / TAB_ORDER.length;
        TAB_ORDER.forEach((tab, k) => {
            const entry = this.tabs.get(tab)!;
            const open = tab === this.tab;
            entry.root.position.set(tabStep * (k + 0.5), 0);
            entry.lit.visible = open;
            entry.lit.height = DOCK.tabs * 2;
            entry.lit.width = Math.min(tabStep - 10, entry.word.width + 44) * 2;
            entry.lit.scale.set(0.5);
            entry.lit.position.set(-entry.lit.width / 4, -DOCK.tabs / 2);
            entry.word.alpha = open ? 1 : 0.62;
            entry.root.hitArea = new PIXI.Rectangle(-tabStep / 2, -DOCK.tabs / 2, tabStep, DOCK.tabs);
        });
        this.tabLine.width = tabsWidth;
        this.tabLine.height = 2;
        this.tabLine.position.set(0, DOCK.tabs / 2 + 4);
        const tabsBottom = tabsY + DOCK.tabs / 2 + 8;
        // The dock's size and place (its section only: the tabs are along the top).
        const width = upright ? safe.width - 12 : Math.max(DOCK.wideMin, Math.min(DOCK.wideMax, screen.width * DOCK.wide));
        const inner = width - DOCK.pad * 2;
        const header = 0;
        const screenBottom = screen.topLeft.y + screen.height;
        const share = this.tab === 'stickers' ? DOCK.uprightStickers : DOCK.upright;
        const most = upright ? screen.height * share - header - DOCK.pad * 2 : screenBottom - 8 - (tabsBottom + 10) - header - DOCK.pad * 2;
        const needed = this.fillContent(inner, most);
        const view = Math.max(60, Math.min(needed, most));
        const height = header + view + DOCK.pad * 2;
        const left = upright ? safe.topLeft.x + 6 : safe.topLeft.x + safe.width - 8 - width;
        const top = upright ? screenBottom - height : tabsBottom + 10;
        const dockHeight = upright ? height : screenBottom - 8 - top;
        this.dock.position.set(left, top);
        // (Its back made again only when its size has changed.)
        const dockSize = `${Math.round(width)}x${Math.round(dockHeight)}`;
        if (dockSize !== this.dockSize) {
            this.dockSize = dockSize;
            this.dock.removeChild(this.dockBack);
            this.dockBack.destroy({ children: true });
            this.dockBack = glass(width, dockHeight);
            this.dockBack.position.x += width / 2;
            this.dockBack.position.y += dockHeight / 2;
            this.dock.addChildAt(this.dockBack, 0);
        }
        const viewHeight = dockHeight - header - DOCK.pad * 2;
        this.viewport.position.set(width / 2, header + DOCK.pad);
        this.viewMask.clear().beginFill(0xffffff).drawRect(DOCK.pad, header + DOCK.pad - 4, inner, viewHeight + 8).endFill();
        this.viewport.hitArea = new PIXI.Rectangle(-inner / 2, -4, inner, viewHeight + 8);
        this.scrollMax = Math.max(0, needed - viewHeight);
        this.setScroll(this.scroll);
        // The car's ratings, named: with the cars open (the one on show's), at the left under the tabs.
        const showSmall = this.tab === 'cars';
        this.small.visible = showSmall;
        const smallWidth = Math.min(STATS.small.width, (upright ? safe.width : left - safe.topLeft.x) * (upright ? 0.62 : 0.5));
        const smallHeight = STATS.small.pad * 2 + STATS.small.row * STAT_KEYS.length;
        const smallSize = `${Math.round(smallWidth)}x${Math.round(smallHeight)}`;
        if (smallSize !== this.smallSize) {
            this.smallSize = smallSize;
            this.small.removeChild(this.smallBack);
            this.smallBack.destroy({ children: true });
            this.smallBack = glass(smallWidth, smallHeight);
            this.small.addChildAt(this.smallBack, 0);
        }
        const smallX = safe.topLeft.x + 12 + smallWidth / 2;
        const smallY = tabsBottom + 10 + smallHeight / 2;
        this.small.position.set(smallX, smallY);
        STAT_KEYS.forEach((key, i) => {
            const row = this.smallRows.get(key)!;
            row.bar.setSize(Math.max(40, smallWidth - STATS.small.pad * 2 - STATS.small.icon - 8 - STATS.small.wordWidth), STATS.small.bar);
            row.root.position.set(-smallWidth / 2 + STATS.small.pad + STATS.small.icon / 2, -smallHeight / 2 + STATS.small.pad + STATS.small.row * (i + 0.5));
            // (Its name, then its bar.)
            row.bar.position.set(STATS.small.icon / 2 + 8 + STATS.small.wordWidth, 0);
        });
        // The open section's tool bar (Paint, Stickers): outside the dock; upright at the left over it, wide left of it at its top.
        const section = this.tab === 'paint' || this.tab === 'stickers' ? this.tab : null;
        this.customize.paintBar.visible = section === 'paint';
        this.customize.stickerBar.visible = section === 'stickers';
        let barEdge: number | null = null;
        if (section) {
            const bar = section === 'paint' ? this.customize.paintBar : this.customize.stickerBar;
            const size = this.customize.layoutBar(section);
            if (upright) {
                bar.position.set(safe.topLeft.x + 10 + size.width / 2, top - 12 - size.height);
                barEdge = bar.x + size.width / 2;
            } else {
                bar.position.set(left - 10 - size.width / 2, top);
                barEdge = bar.x - size.width / 2;
            }
        }
        // The race button; the car's room.
        if (upright) {
            this.race.position.set(safe.topLeft.x + safe.width - 14 - DOCK.race / 2, top - DOCK.raceHeight / 2 - 12);
            this.upgrade.position.set(this.race.x, this.race.y - DOCK.raceHeight / 2 - 12 - DOCK.upgradeHeight / 2);
            // (The buy button, a car not the player's on show: over the dock's left end, the race button's row.)
            this.shop.action.position.set(safe.topLeft.x + 14 + DOCK.race / 2, this.race.y);
            // (The cars open: under the ratings card, not behind it.)
            GARAGE_LAYOUT.top = showSmall ? smallY + smallHeight / 2 + 4 : tabsBottom + 4;
            GARAGE_LAYOUT.bottom = top - 8;
            // (Right of the tool bar, one open.)
            GARAGE_LAYOUT.left = barEdge !== null ? barEdge + 8 : screen.topLeft.x;
            GARAGE_LAYOUT.right = screen.topLeft.x + screen.width;
        } else {
            this.race.position.set(left - 16 - DOCK.race / 2, screenBottom - 14 - DOCK.raceHeight / 2);
            this.upgrade.position.set(this.race.x, this.race.y - DOCK.raceHeight / 2 - 12 - DOCK.upgradeHeight / 2);
            // (The buy button: left of the race button.)
            this.shop.action.position.set(this.race.x - DOCK.race / 2 - 16 - DOCK.race / 2, this.race.y);
            GARAGE_LAYOUT.top = tabsBottom + 4;
            GARAGE_LAYOUT.bottom = screenBottom;
            // (The cars open: right of the ratings card, not behind it.)
            GARAGE_LAYOUT.left = showSmall ? smallX + smallWidth / 2 + 8 : screen.topLeft.x;
            GARAGE_LAYOUT.right = barEdge !== null ? barEdge - 8 : left - 8;
        }
        this.shop.setOpen(this.tab === 'cars');
        this.upgrade.visible = this.tab !== 'upgrades';
        this.refresh();
    }

    public override destroy(): void {
        gsap.killTweensOf(this.content);
        gsap.killTweensOf(this.coins.scale);
        for (const entry of this.tabs.values()) gsap.killTweensOf(entry.root.scale);
        this.content.removeChildren();
        this.customize.destroy();
        this.shop.destroy();
        this.upgrades.destroy({ children: true });
        super.destroy({ children: true });
    }
}

/** A gold button's back (the upgrade's): a rounded bar, gold down to amber, a light rim, a shine across its top; `width` by `height`, its middle on 0, 0. */
function goldButton(width: number, height: number): PIXI.Sprite {
    const scale = 2;
    const key = `gold-button-${width}x${height}`;
    let texture = PIXI.utils.TextureCache[key] as PIXI.Texture | undefined;
    if (!texture) {
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const g = canvas.getContext('2d')!;
        g.scale(scale, scale);
        const radius = height * 0.42;
        const shape = (inset: number) => {
            g.beginPath();
            g.roundRect(inset, inset, width - inset * 2, height - inset * 2, radius - inset);
        };
        // (A soft glow under it, the body's gradient, the rim, the shine.)
        g.shadowColor = 'rgba(255, 190, 40, 0.55)';
        g.shadowBlur = 8;
        shape(3);
        const body = g.createLinearGradient(0, 0, 0, height);
        body.addColorStop(0, '#ffe58a');
        body.addColorStop(0.5, '#ffbe2e');
        body.addColorStop(1, '#e07a00');
        g.fillStyle = body;
        g.fill();
        g.shadowBlur = 0;
        g.lineWidth = 2.5;
        g.strokeStyle = '#fff3c4';
        g.stroke();
        shape(7);
        g.save();
        g.clip();
        g.fillStyle = 'rgba(255, 255, 255, 0.35)';
        g.fillRect(0, 0, width, height * 0.42);
        g.restore();
        texture = PIXI.Texture.from(canvas);
        PIXI.utils.TextureCache[key] = texture;
    }
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(1 / scale);
    return sprite;
}
