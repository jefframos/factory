// CustomizePanel.ts
//
// What the garage dock's Paint and Stickers sections hold, without a word (the dock lays them out, scrolls them):
//  - Paint: the colours (a grid; the one in hand ringed white); its tool bar (outside the dock, Photoshop's way: a strip,
//    a tool a row): the two ways to paint (the bucket: the whole car at a tap; the gun: where it's sprayed), the gun's
//    two brushes under them;
//  - Stickers: big cards, each a sticker in its colour (sold so), the kind picked in its tool bar (the stickers placed
//    by a tap on the car, or the stripes, on or off; undo under them), as many a page as fit, a page bar under them
//    (back, the page, on); a sticker picked on the car swaps them for changing it (turn, smaller, bigger: its delete
//    and done float by it).
// What's not the player's yet is locked: dark, a padlock, what it takes (a coin and its price: a tap buys it; or a flag and
// the race it comes at). Taps act as the finger lifts, not after a drag (the dock's scrolling: DOCK_DRAG).

import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import type { Tool } from '../data/CarJobs';
import { SHOP_COLORS, SHOP_STICKERS, buy, isOpen, type Unlock } from '../data/Shop';
import { CleanAudio } from '../audio/CleanAudio';
import { baked, icon, toolPicture } from './hudArt';
import { plainText, text, write } from './parts';
import { drawShape, drawSize, drawUndo, type Stripe } from './DetailPanel';
import { bakedOnce } from './bakeCache';
import { RaceAnalytics } from '../analytics/RaceAnalytics';
import { stripePictures } from './CarThumbs';
import { glass, hudIcon, priceTag, tabBack } from './synthKit';

/** The dock's scrolling: a drag under way (a tap then isn't one). */
export const DOCK_DRAG = { moved: false };

/** Sizes (design units): a colour's cell and its swatch, a small button's, a sticker's card and the gap between, the page bar's height, the paint tools' buttons, the gap between rows. */
export const CUSTOMIZE = { cell: 62, disc: 48, sticker: 70, card: 104, cardGap: 12, price: 24, pager: 74, tool: 72, rowGap: 12, barPad: 10, barGap: 8 };

/** The stickers' kinds (each its tool in the bar): placed on the car by a tap, or stripes (on or off). */
export type StickerKind = 'decal' | 'stripe';

export interface CustomizeHandlers {
    tool: (tool: Tool) => void;
    color: (color: number) => void;
    shape: (kind: number) => void;
    stripe: (kind: Stripe) => void;
    undo: () => void;
    turn: (dir: -1 | 1) => void;
    size: (dir: -1 | 1) => void;
    brush: (kind: 0 | 1) => void;
    /** Something bought (the coins changed). */
    bought: () => void;
}

interface Cell {
    root: PIXI.Container;
    lit: PIXI.DisplayObject;
    /** Its face (dimmed while it's locked), its lock (a badge on its corner, its price under it). */
    face: PIXI.Container;
    lock: PIXI.Container;
    item: { id: string; unlock: Unlock } | null;
    size: number;
}

/** Tappable: as the finger lifts (not after a drag), a squash, then it's done (not passed through to the car behind). */
export function tap(root: PIXI.Container, action: () => void): void {
    root.eventMode = 'static';
    root.cursor = 'pointer';
    // (A press starts fresh; it goes on to the dock, which scrolls on a drag. Nothing under the dock gets it: it's on top.)
    root.on('pointerdown', () => (DOCK_DRAG.moved = false));
    root.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
        event.stopPropagation();
        if (DOCK_DRAG.moved) return;
        gsap.fromTo(root.scale, { x: 0.86, y: 0.86 }, { x: 1, y: 1, duration: 0.25, ease: 'back.out(3)' });
        action();
    });
}

export class CustomizeContent {
    /** The Paint section's and the Stickers section's. */
    public readonly paint = new PIXI.Container();
    public readonly stickers = new PIXI.Container();
    private readonly paintTools = new Map<Tool, { root: PIXI.Container; lit: PIXI.Container }>();
    /** The tool bars (the dock places them, outside it): the Paint's, the Stickers'. */
    public readonly paintBar = new PIXI.Container();
    public readonly stickerBar = new PIXI.Container();
    private readonly bars = new Map<PIXI.Container, { back: PIXI.NineSlicePlane | null; size: string; line: PIXI.Sprite }>();
    /** The stickers' kind shown, its tools. */
    private kind: StickerKind = 'decal';
    private readonly kinds = new Map<StickerKind, { root: PIXI.Container; lit: PIXI.Container }>();
    /** The colours: one set, moved to whichever section's open. */
    private readonly colorGrid = new PIXI.Container();
    private readonly colors: (Cell & { color: number })[] = [];
    private readonly stickerCells: (Cell & { shape?: number; stripe?: Stripe; color: number })[] = [];
    /** The stickers' pages: the page shown, how many there are; its bar (back, the page, on; undo). */
    private page = 0;
    private pages = 1;
    private readonly pager = new PIXI.Container();
    private readonly pageText = text('1/1', 26, 0xffffff, 0x0b0420, 5);
    private readonly pageBack: PIXI.Container;
    private readonly pageOn: PIXI.Container;
    private readonly undo: PIXI.Container;
    /** Laid out again (a page turned): the dock's. */
    public onRelayout: (() => void) | null = null;
    private readonly brushes: Cell[] = [];
    private readonly brushRow = new PIXI.Container();
    private readonly stickerRow = new PIXI.Container();
    private readonly editRow = new PIXI.Container();
    private tool: Tool = 'bucket';
    private color = SHOP_COLORS[0].color;
    private shape = 0;
    private brush: 0 | 1 = 1;
    private stripes = { racing: false, side: false };
    private editing = false;

    public constructor(private readonly handlers: CustomizeHandlers) {
        // The two ways to paint.
        for (const tool of ['bucket', 'spray'] as Tool[]) {
            const root = new PIXI.Container();
            const back = tabBack(false, CUSTOMIZE.tool);
            const lit = tabBack(true, CUSTOMIZE.tool);
            root.addChild(back, lit, toolPicture(tool, CUSTOMIZE.tool * 0.78, () => new PIXI.Graphics()));
            tap(root, () => {
                CleanAudio.play('tap');
                this.handlers.tool(tool);
            });
            this.paintTools.set(tool, { root, lit });
            this.paintBar.addChild(root);
        }
        // The stickers' kinds: placed ones (a sticker), stripes.
        for (const kind of ['decal', 'stripe'] as StickerKind[]) {
            const root = new PIXI.Container();
            const lit = tabBack(true, CUSTOMIZE.tool);
            const picture = kind === 'decal' ? [toolPicture('detail', CUSTOMIZE.tool * 0.74, () => new PIXI.Graphics())] : stickerPicture(undefined, 'racing', 0xffffff, CUSTOMIZE.tool * 0.6);
            root.addChild(tabBack(false, CUSTOMIZE.tool), lit, ...picture);
            tap(root, () => {
                if (kind === this.kind) return;
                CleanAudio.play('tap');
                this.kind = kind;
                this.page = 0;
                this.paintLit();
                this.onRelayout?.();
            });
            this.kinds.set(kind, { root, lit });
            this.stickerBar.addChild(root);
        }
        for (const bar of [this.paintBar, this.stickerBar]) {
            const line = new PIXI.Sprite(PIXI.Texture.WHITE);
            line.tint = 0x00e5ff;
            line.alpha = 0.45;
            bar.addChild(line);
            // (A press on it isn't one on the car behind.)
            bar.eventMode = 'static';
            bar.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
            this.bars.set(bar, { back: null, size: '', line });
        }
        // The colours: squares (its colour, a gloss and an edge over it), a frame round the one in hand.
        for (const shop of SHOP_COLORS) {
            const swatch = new PIXI.Container();
            const fill = hudIcon('rhud_swatch', CUSTOMIZE.disc * (64 / 56));
            fill.tint = shop.color;
            swatch.addChild(fill, hudIcon('rhud_swatch_gloss', CUSTOMIZE.disc * (64 / 56)));
            const ring = hudIcon('rhud_swatch_on', CUSTOMIZE.disc * (80 / 56) * 1.04);
            const cell = this.cell(swatch, ring, shop, CUSTOMIZE.disc, () => {
                RaceAnalytics.step('first-paint');
                this.setColor(shop.color);
                this.handlers.color(shop.color);
            });
            this.colors.push({ ...cell, color: shop.color });
            this.colorGrid.addChild(cell.root);
        }
        // The stickers: a card each, in its colour (each shape baked once, tinted).
        const pad = CUSTOMIZE.sticker - 8;
        const card = CUSTOMIZE.card;
        for (const shop of SHOP_STICKERS) {
            const face = new PIXI.Container();
            face.addChild(tabBack(false, card));
            face.addChild(...stickerPicture(shop.shape, shop.stripe, shop.color, card * 0.62));
            const cell = this.cell(face, tabBack(true, card), shop, card, () => {
                RaceAnalytics.step('first-sticker');
                this.setColor(shop.color);
                this.handlers.color(shop.color);
                if (shop.stripe) this.handlers.stripe(shop.stripe);
                else {
                    this.shape = shop.shape ?? 0;
                    this.handlers.shape(this.shape);
                }
                this.paintLit();
            });
            this.stickerCells.push({ ...cell, shape: shop.shape, stripe: shop.stripe, color: shop.color });
            this.stickerRow.addChild(cell.root);
        }
        // The page bar: back, the page, on; undo at its end.
        this.pageBack = this.button((g) => drawArrow(g, -1), () => this.turnPage(-1));
        this.pageOn = this.button((g) => drawArrow(g, 1), () => this.turnPage(1));
        this.undo = this.button(drawUndo, () => this.handlers.undo());
        this.pageText.skew.x = -0.2;
        this.pager.addChild(this.pageBack, this.pageText, this.pageOn);
        this.stickerBar.addChild(this.undo);
        // The gun's brushes: fine and wide.
        for (const kind of [0, 1] as const) {
            const face = new PIXI.Container();
            face.addChild(tabBack(false, pad), baked(new PIXI.Graphics().beginFill(0xffffff).drawCircle(0, 0, kind === 0 ? 6 : 15).endFill()));
            const cell = this.cell(face, tabBack(true, pad), null, pad, () => {
                this.brush = kind;
                this.handlers.brush(kind);
                this.paintLit();
            });
            this.brushes.push(cell);
            this.brushRow.addChild(cell.root);
        }
        // Changing a picked sticker: turn left, right; smaller, bigger.
        this.editRow.addChild(
            this.button((g) => void g.addChild(icon('rotate_left', 40)), () => this.handlers.turn(-1)),
            this.button((g) => void g.addChild(icon('rotate_right', 40)), () => this.handlers.turn(1)),
            this.button((g) => drawSize(g, -1), () => this.handlers.size(-1)),
            this.button((g) => drawSize(g, 1), () => this.handlers.size(1)),
        );
        this.paintBar.addChild(this.brushRow);
        this.stickers.addChild(this.stickerRow, this.editRow, this.pager);
        this.refresh();
        this.paintLit();
    }

    /** A plain button (a pad, a drawing on it). */
    private button(draw: (g: PIXI.Graphics) => void, action: () => void): PIXI.Container {
        const root = new PIXI.Container();
        const drawing = new PIXI.Graphics();
        draw(drawing);
        const size = CUSTOMIZE.sticker - 8;
        root.addChild(tabBack(false, size), baked(drawing));
        tap(root, () => {
            CleanAudio.play('tap');
            action();
        });
        return root;
    }

    /**
     * A cell: its face, lit (the one in hand), locked if the shop's item isn't the player's (dark, a padlock, what it
     * takes); a tap picks it, or buys it (coins), or shakes (not enough, or a race still to reach).
     */
    private cell(face: PIXI.Container, lit: PIXI.DisplayObject, item: { id: string; unlock: Unlock } | null, size: number, pick: () => void): Cell {
        const root = new PIXI.Container();
        const lock = item && !('free' in item.unlock) ? this.lockFor(item.unlock, size) : new PIXI.Container();
        root.addChild(lit, face, lock);
        tap(root, () => {
            if (!item || isOpen(item)) {
                CleanAudio.play('tap');
                pick();
                return;
            }
            if (buy(item)) {
                RaceAnalytics.shop(item.id);
                CleanAudio.play('cash');
                CleanAudio.play('sparkle', 0.8, 1.2);
                this.refresh();
                this.handlers.bought();
                pick();
                return;
            }
            // (Not yet: a shake.)
            CleanAudio.play('tap', 0.7, 0.6);
            gsap.killTweensOf(root);
            const x = root.x;
            gsap.to(root, { duration: 0.3, keyframes: { x: [x - 7, x + 6, x - 3, x] } });
        });
        return { root, lit, face, lock, item, size };
    }

    /** A cell's lock (made once): dark over it (its square), a padlock, what it takes (a coin and its price, or a flag and its race). */
    private lockFor(unlock: Unlock, size: number): PIXI.Container {
        // (Nothing over it: a small badge on its top right corner, a padlock in it; what it takes under it.)
        const lock = new PIXI.Container();
        const badge = hudIcon('rhud_nitro', 30);
        badge.position.set(size / 2 - 6, -size / 2 + 6);
        const padlock = icon('lock', 17);
        padlock.position.copyFrom(badge.position);
        lock.addChild(badge, padlock);
        let tag = new PIXI.Container();
        if ('coins' in unlock) {
            tag = priceTag(unlock.coins, 15);
        } else if ('race' in unlock) {
            const flag = icon('flag', 22);
            flag.x = -12;
            const number = plainText(String(unlock.race), 15, 0xffffff, 0x0a1a2e, 3);
            number.anchor.set(0, 0.5);
            tag.addChild(flag, number);
        }
        tag.y = size / 2 + CUSTOMIZE.price / 2 + 2;
        lock.addChild(tag);
        return lock;
    }

    /** The locks as they are now (bought, races reached): shown on what isn't the player's yet. */
    public refresh(): void {
        for (const cell of [...this.colors, ...this.stickerCells]) {
            const locked = !!cell.item && !isOpen(cell.item);
            cell.lock.visible = locked;
            cell.face.alpha = locked ? 0.55 : 1;
        }
    }

    /** The tool in hand (the bucket or the gun lit; the gun's brushes shown). */
    public setTool(tool: Tool): void {
        this.tool = tool;
        this.paintLit();
    }

    public setColor(color: number): void {
        this.color = color;
        this.paintLit();
    }

    public setShape(kind: number): void {
        this.shape = kind;
        this.paintLit();
    }

    public setStripes(racing: boolean, side: boolean): void {
        this.stripes = { racing, side };
        this.paintLit();
    }

    /** A sticker picked on the car (its changes) or not (the stickers). */
    public setEditing(editing: boolean): void {
        this.editing = editing;
    }

    private paintLit(): void {
        for (const [tool, slot] of this.paintTools) slot.lit.visible = tool === this.tool;
        for (const [kind, slot] of this.kinds) slot.lit.visible = kind === this.kind;
        for (const cell of this.colors) cell.lit.visible = cell.color === this.color;
        for (const cell of this.stickerCells) cell.lit.visible = cell.color === this.color && (cell.stripe ? this.stripes[cell.stripe] : cell.shape === this.shape);
        this.brushes.forEach((cell, k) => (cell.lit.visible = k === this.brush));
    }

    /** `items` in a grid `width` across round x `middle` (cells `cell` square, rows `down` apart: room for prices under), from `y`; how far down it reaches. */
    private grid(items: PIXI.Container[], width: number, cell: number, y: number, down = cell, middle = 0): number {
        const columns = Math.max(1, Math.floor(width / cell));
        const across = Math.min(items.length, columns) * cell;
        items.forEach((root, k) => root.position.set(middle - across / 2 + cell / 2 + (k % columns) * cell, y + cell / 2 + Math.floor(k / columns) * down));
        return y + Math.ceil(items.length / columns) * down;
    }

    /** The Paint section laid out `width` across (its middle on x 0, its top on y 0): the colours. Its height. */
    public layoutPaint(width: number): number {
        this.paint.addChild(this.colorGrid);
        return this.grid(this.colors.map((cell) => cell.root), width, CUSTOMIZE.cell, 0, CUSTOMIZE.cell + CUSTOMIZE.price);
    }

    /**
     * The open section's tool bar laid out (a strip on glass, a tool a row; a line between the tools and what goes with
     * them: the gun's brushes, the spray in hand; undo): its top's middle on 0, 0. Its size.
     */
    public layoutBar(section: 'paint' | 'stickers'): { width: number; height: number } {
        const bar = section === 'paint' ? this.paintBar : this.stickerBar;
        const entry = this.bars.get(bar)!;
        const small = CUSTOMIZE.sticker - 8;
        const tools = section === 'paint' ? [...this.paintTools.values()].map((slot) => slot.root) : [...this.kinds.values()].map((slot) => slot.root);
        const brushes = section === 'paint' && this.tool === 'spray';
        this.brushRow.visible = brushes;
        const after = section === 'paint' ? (brushes ? this.brushes.map((cell) => cell.root) : []) : [this.undo];
        const width = CUSTOMIZE.tool + CUSTOMIZE.barPad * 2;
        let y = CUSTOMIZE.barPad;
        for (const root of tools) {
            root.position.set(0, y + CUSTOMIZE.tool / 2);
            y += CUSTOMIZE.tool + CUSTOMIZE.barGap;
        }
        entry.line.visible = after.length > 0;
        if (after.length) {
            entry.line.width = CUSTOMIZE.tool - 12;
            entry.line.height = 2;
            entry.line.position.set(-entry.line.width / 2, y - 1);
            y += CUSTOMIZE.barGap;
            for (const root of after) {
                root.position.set(0, y + small / 2);
                y += small + CUSTOMIZE.barGap;
            }
        }
        const height = y - CUSTOMIZE.barGap + CUSTOMIZE.barPad;
        // (Its back made again only when its size has changed.)
        const size = `${width}x${Math.round(height)}`;
        if (size !== entry.size) {
            entry.size = size;
            if (entry.back) {
                bar.removeChild(entry.back);
                entry.back.destroy({ children: true });
            }
            entry.back = glass(width, height);
            entry.back.position.y += height / 2;
            bar.addChildAt(entry.back, 0);
        }
        return { width, height };
    }

    /** A page on (1) or back (-1): laid out again. */
    private turnPage(dir: -1 | 1): void {
        const page = Math.max(0, Math.min(this.pages - 1, this.page + dir));
        if (page === this.page) return;
        this.page = page;
        this.onRelayout?.();
    }

    /**
     * The Stickers section laid out `width` across and `height` down (all of the dock's room: it pages, it doesn't
     * scroll): as many cards a page as fit, the page bar under them; or, a sticker picked on the car, its changes. Its height.
     */
    public layoutStickers(width: number, height: number): number {
        this.stickerRow.visible = !this.editing;
        this.pager.visible = !this.editing;
        this.editRow.visible = this.editing;
        if (this.editing) return this.grid(this.editRow.children as PIXI.Container[], width, CUSTOMIZE.sticker, 0);
        const step = CUSTOMIZE.card + CUSTOMIZE.cardGap;
        // (Rows apart by a card, its price under it, a gap.)
        const down = CUSTOMIZE.card + CUSTOMIZE.price + CUSTOMIZE.cardGap;
        const columns = Math.max(1, Math.floor((width + CUSTOMIZE.cardGap) / step));
        const rows = Math.max(1, Math.floor((height - CUSTOMIZE.pager - 6 + CUSTOMIZE.cardGap) / down));
        const perPage = columns * rows;
        // (Only the kind picked in the tool bar.)
        for (const cell of this.stickerCells) cell.root.visible = false;
        const cells = this.stickerCells.filter((cell) => (cell.stripe ? 'stripe' : 'decal') === this.kind);
        this.pages = Math.max(1, Math.ceil(cells.length / perPage));
        this.page = Math.min(this.page, this.pages - 1);
        const across = Math.min(cells.length, columns) * step - CUSTOMIZE.cardGap;
        cells.forEach((cell, k) => {
            const at = k - this.page * perPage;
            cell.root.visible = at >= 0 && at < perPage;
            if (!cell.root.visible) return;
            cell.root.position.set(-across / 2 + CUSTOMIZE.card / 2 + (at % columns) * step, CUSTOMIZE.card / 2 + Math.floor(at / columns) * down);
        });
        // The page bar: in the middle back, the page, on; undo at the right.
        const barY = rows * down - CUSTOMIZE.cardGap + 6 + CUSTOMIZE.pager / 2;
        this.pager.y = barY;
        write(this.pageText, `${this.page + 1}/${this.pages}`);
        this.pageBack.x = -96;
        this.pageOn.x = 96;
        this.pageText.x = 0;
        this.pageBack.alpha = this.page > 0 ? 1 : 0.35;
        this.pageOn.alpha = this.page < this.pages - 1 ? 1 : 0.35;
        return barY + CUSTOMIZE.pager / 2;
    }

    public destroy(): void {
        for (const cell of [...this.colors, ...this.stickerCells, ...this.brushes]) gsap.killTweensOf(cell.root);
        this.paint.destroy({ children: true });
        if (!this.colorGrid.destroyed) this.colorGrid.destroy({ children: true });
        this.stickers.destroy({ children: true });
        this.paintBar.destroy({ children: true });
        this.stickerBar.destroy({ children: true });
    }
}

/**
 * A sticker's picture in its colour, `size` across: a shape (white, baked once, tinted; a dark one on a light halo, to be
 * seen on the glass), or a stripe (a car's outline, its stripes in the colour).
 */
function stickerPicture(shape: number | undefined, stripe: Stripe | undefined, color: number, size: number): PIXI.Sprite[] {
    const dark = ((color >> 16) & 255) + ((color >> 8) & 255) + (color & 255) < 160;
    if (stripe) {
        // (The starter car, grey and faded, wearing the stripe in the colour: drawn once, shown when ready.)
        const car = new PIXI.Sprite(PIXI.Texture.EMPTY);
        const band = new PIXI.Sprite(PIXI.Texture.EMPTY);
        for (const part of [car, band]) part.anchor.set(0.5);
        band.tint = color;
        void stripePictures().then((shots) => {
            if (car.destroyed || band.destroyed) return;
            car.texture = shots.car;
            band.texture = shots[stripe];
            const scale = (size * 1.6) / shots.car.width;
            car.scale.set(scale);
            band.scale.set(scale);
        });
        return [car, band];
    }
    const drawn = () => {
        const g = new PIXI.Graphics();
        drawShape(g, shape ?? 0);
        return g;
    };
    const made = bakedOnce(`sticker-${shape}`, drawn);
    made.tint = color;
    made.scale.set(made.scale.x * (size / 40));
    if (!dark) return [made];
    const halo = bakedOnce(`sticker-${shape}`, drawn);
    halo.tint = 0xdfe6f5;
    halo.alpha = 0.7;
    halo.scale.set(halo.scale.x * (size / 40) * 1.18);
    return [halo, made];
}

/** A page's arrow (white): back or on. */
function drawArrow(g: PIXI.Graphics, dir: -1 | 1): void {
    g.beginFill(0xffffff).drawPolygon([dir * 14, 0, -dir * 8, -16, -dir * 8, 16]).endFill();
}
