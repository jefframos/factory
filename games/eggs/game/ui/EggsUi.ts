// EggsUi.ts: eggs' own HUD over the character package's PlayHud (same PIXI app, same parts and atlases as lava: the
// character package's controls atlas plus eggs' Layer Lab atlas). Top: coins (+income/s) and power. Left, under the
// settings: the next free gift and its countdown. Right: shop, animals (pens and pets), book, wardrobe, and rebirth once
// the last biome is open. Bottom right: the one big action button (THROW on the pad, TRAIN at the bar). The throw's
// meter, the reveal card, floating numbers, the tutorial hand, and the four panels. Icons and bars first, few words.

import * as PIXI from 'pixi.js';
import { WardrobeParts } from '../../../character/customization/parts';
import { formatBalance } from '../../../character/economy/WalletHud';
import { HUD_DESIGN_SIZE, type PlayHud } from '../../../character/game/PlayHud';
import { RARITIES, type Rarity, type Species } from '../../simulator/config/balance';
import type { Creature, Sanctuary } from '../../simulator/domain/Sanctuary';
import { boostFor } from '../../simulator/domain/resolve';
import { LAUNCH, TREATS, WIDE, treatFor, variantName } from '../EggsConfig';
import type { Standing } from '../world/FakePlayers';

export interface UiHost {
    /** The big button pressed (down) and let go. */
    action(down: boolean): void;
    /** A species' picture, in a colour variant (0 or none: its own). */
    portrait(species: Species, variant?: number): Promise<HTMLCanvasElement>;
    /** The treat of a tier, drawn from its model; tier EGG_PICTURE: an egg (Egg Run's GRAB). */
    treatPortrait(tier: number): Promise<HTMLCanvasElement>;
    /** What the shop sells: treats and training (Launch, the default), or luck and the treadmill (Egg Run). */
    gear?: 'treats' | 'run';
    click(): void;
    report(error: unknown): void;
    /** The wardrobe button (the character package's popup). */
    wardrobe(): void;
    /** Egg Run: what the shop's Shoes, Hats and Auras tabs sell (the character package's wardrobe items); none: no tabs. */
    cards?(tab: CardTab): ShopCard[];
    /** Buys (coins) and wears an item, wears an owned one, or (an aura) takes off the one worn. */
    card?(tab: CardTab, id: string): Promise<'done' | 'poor' | 'busy' | 'cancelled'>;
    /** A panel opened or closed (the game pauses input under it). */
    panelChanged(open: boolean): void;
}

/** The shop's tabs of wardrobe items (cards three a row). */
export type CardTab = 'shoes' | 'hats' | 'auras';
/** An item in the shop: its picture (an image's url, else a swatch of `colors`), the shop's price, what it gives (`perk`:
 *  a line under its name, e.g. '+3% speed'). */
export interface ShopCard { id: string; label: string; picture?: string; colors?: readonly string[]; price: number; perk?: string; rarity: Rarity; owned: boolean; worn: boolean }

export type ActionKind = 'throw' | 'train' | 'grab' | 'jump' | 'stand' | undefined;
/** The stand you're on: the button's icon, word and colour; `detail`: a line over it (what it is, what it gives). With
 *  `detail` the button moves to the middle of the screen's bottom, bigger, and pulses (a stand to buy from). */
export interface StandLabel { icon?: string; text: string; color: 'Green' | 'Gray' | 'Purple' | 'Blue' | 'Red'; detail?: string }
/** treatPortrait's tier for an egg's picture. */
export const EGG_PICTURE = -1;
/** treatPortrait's tier for Egg Run's treadmill. */
export const TREADMILL_PICTURE = -2;

/** The guide's goal, under the top pills: an icon ('treat': the current treat's picture), a few words, a count. */
export interface Objective { icon: string; text: string; value?: number; max?: number }
type ButtonColor = 'Green' | 'Yellow' | 'Blue' | 'Gray' | 'Red' | 'Purple';

const RARITY_FRAME: Record<Rarity, string> = {
    common: 'ItemFrame02_Single_Gray', uncommon: 'ItemFrame02_Single_Green', rare: 'ItemFrame02_Single_Blue',
    epic: 'ItemFrame02_Single_Purple', legendary: 'ItemFrame02_Single_Yellow', mythical: 'ItemFrame02_Single_Red',
};
/** What the egg label shows (EggsUi.setEggLabel). */
export interface EggLabel {
    rarity: Rarity; appearance: string; size: string; income: number; carry: number; jump: number;
    /** A super egg: SUPER EGG over it, on a purple plate. */
    super?: boolean;
}

export const RARITY_COLOR: Record<Rarity, number> = {
    common: 0xb8c2cc, uncommon: 0x6bdc6b, rare: 0x5aa8ff, epic: 0xc07bff, legendary: 0xffb02e, mythical: 0xff5d7a,
};
const LOOK_COLOR: Record<string, number> = { golden: 0xffd23f, crystal: 0x8fe9ff, rainbow: 0xff7ad9 };
/** The side buttons: their word's place under each, and the column's step (a button and its word). */
const SIDE_LABEL_Y = 62;
const SIDE_STEP = 136;
/** The shop's upgrade rows: height and step. */
const ROW_H = 88;
const ROW_STEP = 96;
const SIZE_WORD: Record<string, string> = { tiny: 'Tiny', giant: 'Giant', colossal: 'Huge' };
/** A word with its first letter capital (rarities, looks: 'golden' → 'Golden'). */
const capital = (word: string) => word ? word[0].toUpperCase() + word.slice(1) : word;
/** A creature's name with its colour ("Pink Bunny"; the species' own colour: just "Bunny"). */
export const creatureName = (species: Species, variant: number | undefined) => {
    const colour = variantName(species, variant);
    return colour ? `${colour} ${species.name}` : species.name;
};

function sized(texture: PIXI.Texture, size: number): PIXI.Sprite {
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.scale.set(size / Math.max(texture.width, texture.height, 1));
    return sprite;
}

function tappable(view: PIXI.Container, tap: () => void, hit?: PIXI.Rectangle): void {
    view.eventMode = 'static';
    view.cursor = 'pointer';
    if (hit) view.hitArea = hit;
    view.on('pointerdown', event => event.stopPropagation());
    view.on('pointertap', event => { event.stopPropagation(); tap(); });
}

/** A coloured Layer Lab button (the large one: Button01_l at half scale) with an icon and/or a word. */
class Button extends PIXI.Container {
    private face!: PIXI.NineSlicePlane;
    private readonly inner = new PIXI.Container();
    private color: ButtonColor;
    public enabled = true;

    public constructor(private readonly parts: WardrobeParts, private readonly w: number, private readonly h: number,
        color: ButtonColor, small = false) {
        super();
        this.color = color;
        this.small = small;
        this.addChild(this.inner);
        this.paint();
        this.on('pointerdown', () => { if (this.enabled) this.scale.set(0.94); });
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) this.on(name, () => this.scale.set(1));
    }
    private readonly small: boolean;

    private paint(): void {
        this.face?.destroy();
        this.face = this.small
            ? this.parts.frame(`Button01_s_${this.color}`, [26, 26, 26, 28], this.w, this.h, 0.5)
            : this.parts.frame(`Button01_l_${this.color}`, [36, 42, 37, 70], this.w, this.h, 0.5);
        this.addChildAt(this.face, 0);
    }

    public setColor(color: ButtonColor): void {
        if (color === this.color) return;
        this.color = color;
        this.paint();
    }

    /**
     * Icon (frame name, or a texture) and/or word; the icon left of the word when both, or above it (`stacked`, the big
     * action button). Centred on the face: the large button's lower 35 px are its lip.
     */
    public setContent(icon: string | PIXI.Texture | undefined, label: string, iconSize = this.h * 0.56, labelSize = this.h * 0.3,
        stacked = false): void {
        this.parts.clear(this.inner);
        const sprite = typeof icon === 'string' ? this.parts.sprite(icon, iconSize) : icon ? sized(icon, iconSize) : undefined;
        const text = label ? this.parts.text(label, labelSize, 0xffffff, this.w - (stacked ? 44 : sprite ? iconSize + 20 : 24)) : undefined;
        if (stacked) {
            // (The face runs from 21 px under the top to 35 px over the bottom: the pair sits in its middle.)
            const top = -this.h / 2 + 21, bottom = this.h / 2 - 35, gap = 2;
            const used = (sprite ? iconSize : 0) + (text ? text.height : 0) + (sprite && text ? gap : 0);
            let y = (top + bottom) / 2 - used / 2;
            if (sprite) { sprite.y = y + iconSize / 2; y += iconSize + gap; }
            if (text) text.y = y + text.height / 2;
        } else if (sprite && text) {
            const total = iconSize * 0.9 + text.width + 8;
            sprite.position.set(-total / 2 + iconSize * 0.45, -4);
            text.position.set(-total / 2 + iconSize * 0.9 + 8 + text.width / 2, -4);
        } else if (sprite) sprite.y = -4;
        else if (text) text.y = -4;
        if (sprite) this.inner.addChild(sprite);
        if (text) this.inner.addChild(text);
    }
}

/** A dark pill: an icon popping out of its left end, a number. */
/** A text's scale set to fit `maxWidth` (1 at most), after its text changed. */
function fitText(text: PIXI.Text, maxWidth: number): void {
    text.scale.set(1);
    text.scale.set(Math.min(1, maxWidth / Math.max(1, text.width)));
}

/**
 * Egg Run's live scoreboard (a preset with rivals): everyone by speed, the player's row green; a rival wearing an aura
 * has a dot in its colour. Top left, under the gift.
 */
class Scoreboard extends PIXI.Container {
    private static readonly W = 250;
    private static readonly ROW = 38;
    private readonly rows: { plate: PIXI.Graphics; rank: PIXI.Text; name: PIXI.Text; power: PIXI.Text; dot: PIXI.Graphics; key: string }[] = [];

    public constructor(private readonly parts: WardrobeParts, count: number) {
        super();
        this.eventMode = 'none';
        const W = Scoreboard.W;
        const back = new PIXI.Graphics().beginFill(0x1c1d33, 0.72).drawRoundedRect(0, 0, W, 44 + count * Scoreboard.ROW, 16).endFill();
        const icon = parts.sprite('ItemIcon_Energy_Blue', 30);
        icon.position.set(24, 22);
        const title = parts.text('Top Speed', 22, 0xffd23f);
        title.anchor.set(0, 0.5);
        title.position.set(44, 22);
        this.addChild(back, icon, title);
        for (let i = 0; i < count; i++) {
            const y = 44 + i * Scoreboard.ROW + Scoreboard.ROW / 2;
            const plate = new PIXI.Graphics();
            plate.y = y;
            const dot = new PIXI.Graphics();
            dot.position.set(16, y);
            const rank = parts.text(`${i + 1}`, 22, 0xffffff);
            rank.position.set(38, y);
            const name = parts.text('', 20, 0xffffff);
            name.anchor.set(0, 0.5);
            name.position.set(56, y);
            const power = parts.text('', 21, 0x7fd3ff);
            power.anchor.set(1, 0.5);
            power.position.set(W - 14, y);
            this.addChild(plate, dot, rank, name, power);
            this.rows.push({ plate, rank, name, power, dot, key: '' });
        }
    }

    public set(standings: readonly Standing[]): void {
        this.rows.forEach((row, i) => {
            const s = standings[i];
            const key = s ? `${s.name}|${s.power}|${s.you}|${s.aura ?? ''}` : '';
            if (key === row.key) return;
            row.key = key;
            for (const part of [row.plate, row.rank, row.name, row.power, row.dot]) part.visible = !!s;
            if (!s) return;
            row.plate.clear();
            if (s.you) row.plate.beginFill(0x3fa34d, 0.85).drawRoundedRect(6, -Scoreboard.ROW / 2 + 2, Scoreboard.W - 12, Scoreboard.ROW - 4, 10).endFill();
            row.dot.clear();
            if (s.aura) row.dot.beginFill(new PIXI.Color(s.aura).toNumber()).drawCircle(0, 0, 7).endFill();
            row.name.text = s.name;
            fitText(row.name, 118);
            row.power.text = formatBalance(s.power);
            fitText(row.power, 70);
        });
    }
}

class Pill extends PIXI.Container {
    public readonly text: PIXI.Text;
    public readonly icon: PIXI.Sprite;
    public constructor(parts: WardrobeParts, icon: string, width: number) {
        super();
        const plate = parts.frame('ResourceBar_Single_Bg', [11, 11, 11, 11], width, 54);
        plate.tint = 0x1c1d33;
        this.icon = parts.sprite(icon, 66);
        this.icon.x = -width / 2 + 8;
        this.text = parts.text('0', 32, 0xffffff, width - 90);
        this.text.x = 14;
        this.addChild(plate, this.icon, this.text);
        this.eventMode = 'none';
    }
}

/** The top row's pills: widths and the gap between them. */
const PILLS = { coins: 200, power: 150, gap: 10 };

/** A small pill of the same plate with one green line (the coins a second), between the coin and power pills. */
class RatePill extends PIXI.Container {
    public static readonly WIDTH = 110;
    private readonly text: PIXI.Text;
    public constructor(parts: WardrobeParts) {
        super();
        const plate = parts.frame('ResourceBar_Single_Bg', [11, 11, 11, 11], RatePill.WIDTH, 54);
        plate.tint = 0x1c1d33;
        this.text = parts.text('', 26, 0x9cf08a, RatePill.WIDTH - 16);
        this.addChild(plate, this.text);
        this.eventMode = 'none';
    }
    public set(text: string): void {
        if (this.text.text !== text) this.text.text = text;
    }
}

/** A modal panel: dimmed screen, blue frame, ribbon title, close button, a scrolling content area. */
class Panel extends PIXI.Container {
    public readonly body = new PIXI.Container();
    public readonly content = new PIXI.Container();
    private readonly dim = new PIXI.Graphics();
    private readonly mask_ = new PIXI.Graphics();
    private scroll = 0;
    private dragFrom?: { y: number; scroll: number };
    public dragged = false;
    public contentHeight = 0;

    public constructor(parts: WardrobeParts, title: string, ribbon: 'Purple' | 'Sky' | 'Yellow',
        public readonly w: number, public readonly h: number, close: () => void) {
        super();
        this.visible = false;
        this.dim.eventMode = 'static';
        this.dim.on('pointertap', close);
        const frame = parts.panelFrame(w, h, 0x3f6fd8);
        parts.panelPattern(this.body, w, h, 0.08);
        const inner = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], w - 44, h - 110);
        inner.position.set(22, 84);
        inner.tint = 0x1f2d55;
        inner.alpha = 0.9;
        const { ribbon: band, title: label } = parts.ribbonTitle(title, w, -34, ribbon);
        const x = parts.closeButton(`close-${title}`, close);
        x.position.set(w - 18, 18);
        this.body.addChildAt(frame, 0);
        this.body.addChild(inner, this.content, this.mask_, band, label, x);
        this.content.position.set(22, 96);
        this.mask_.beginFill(0xffffff).drawRect(22, 88, w - 44, h - 118).endFill();
        this.content.mask = this.mask_;
        this.body.eventMode = 'static';
        this.body.hitArea = new PIXI.Rectangle(0, -40, w, h + 40);
        this.body.on('pointerdown', event => {
            event.stopPropagation();
            this.dragFrom = { y: event.global.y / this.body.worldTransform.a, scroll: this.scroll };
            this.dragged = false;
        });
        this.body.on('globalpointermove', event => {
            if (!this.dragFrom) return;
            const dy = event.global.y / this.body.worldTransform.a - this.dragFrom.y;
            if (Math.abs(dy) > 12) this.dragged = true;
            if (this.dragged) this.setScroll(this.dragFrom.scroll - dy);
        });
        for (const name of ['pointerup', 'pointerupoutside'] as const) this.body.on(name, () => { this.dragFrom = undefined; });
        this.body.on('wheel', event => this.setScroll(this.scroll + event.deltaY));
        this.addChild(this.dim, this.body);
    }

    public get scrollY(): number { return this.scroll; }

    public setScroll(value: number): void {
        const room = Math.max(0, this.contentHeight - (this.h - 130));
        this.scroll = Math.max(0, Math.min(room, value));
        this.content.y = 96 - this.scroll;
    }

    public layout(width: number, height: number): void {
        this.dim.clear().beginFill(0x000000, 0.45).drawRect(0, 0, width, height).endFill();
        const scale = Math.min(width / (this.w + 40), (height - 40) / (this.h + 60), 1.15);
        this.body.scale.set(scale);
        this.body.position.set((width - this.w * scale) / 2, (height - this.h * scale) / 2 + 20 * scale);
    }
}

export class EggsUi {
    public readonly root = new PIXI.Container();
    private readonly top = new PIXI.Container();
    private readonly bottom = new PIXI.Container();
    /** The right-hand buttons: their own scale, so on a short screen they shrink to fit above the action button. */
    private readonly side = new PIXI.Container();
    private readonly coins: Pill;
    private readonly power: Pill;
    private readonly rate: RatePill;
    private readonly shopButton: Button;
    private readonly animalsButton: Button;
    private readonly bookButton: Button;
    private readonly wardrobeButton: Button;
    private readonly rebirthButton: Button;
    private readonly rebirthBadge: PIXI.Container;
    /** Egg Run's live scoreboard (rivals), under the gift; hidden till there are standings. */
    private readonly board: Scoreboard;
    /** The next free gift: its box and countdown (left, under the settings). */
    private readonly gift = new PIXI.Container();
    private readonly giftBox: PIXI.Sprite;
    private readonly giftTime: PIXI.Text;
    private giftPop = Infinity;
    private readonly giftScale: number;
    private readonly shopBadge: PIXI.Container;
    private readonly bookBadge: PIXI.Container;
    private readonly actionButton: Button;
    private readonly meter = new PIXI.Container();
    private readonly meterFill = new PIXI.Graphics();
    private readonly needle = new PIXI.Graphics();
    private readonly meterLabel: PIXI.Text;
    private readonly reveal = new PIXI.Container();
    private readonly hand: PIXI.Sprite;
    private readonly goal = new PIXI.Container();
    private goalKey = '';
    private goalAge = Infinity;
    private goalWidth = 0;
    /** The room between the middle and the side buttons (top units). */
    private goalRoom = Infinity;
    private readonly toastView = new PIXI.Container();
    /** The egg label over the nearest egg (Egg Run): built when its text changes, placed every frame. */
    private readonly eggLabel = new PIXI.Container();
    private eggLabelKey = '';
    private readonly toastText: PIXI.Text;
    private readonly toastPlate: PIXI.NineSlicePlane;
    private readonly floaters: { view: PIXI.Container; age: number }[] = [];
    private readonly shop: Panel;
    private readonly animals: Panel;
    private readonly book: Panel;
    private readonly rebirthPanel: Panel;
    private shownCoins = 0;
    private revealAge = Infinity;
    /** The card's time on screen (s): LAUNCH.revealTime, or shorter for a repeat (Egg Run). */
    private revealTime: number = LAUNCH.revealTime;
    private toastAge = Infinity;
    private handTarget?: 'action' | 'shop' | 'animals';
    private time = 0;
    private layoutKey = '';
    private action: ActionKind;
    /** The big button's corner, and its place on a stand to buy from (the bottom's middle). */
    private readonly actionHome = new PIXI.Point();
    private readonly standSpot = new PIXI.Point();
    private standing = false;
    private readonly standGlow = new PIXI.Graphics();
    private readonly standDetail = new PIXI.Container();
    private actionShown?: string;
    private readonly treatTextures = new Map<number, PIXI.Texture>();
    private readonly treatLoading = new Set<number>();

    /** A treat's picture (EMPTY until drawn; `ready` runs when it is). */
    private treatTexture(tier: number, ready: () => void): PIXI.Texture {
        const found = this.treatTextures.get(tier);
        if (found) return found;
        if (!this.treatLoading.has(tier)) {
            this.treatLoading.add(tier);
            this.host.treatPortrait(tier).then(canvas => {
                this.treatTextures.set(tier, PIXI.Texture.from(canvas));
                ready();
                this.refreshOpen();
            }).catch(error => this.host.report(error));
        }
        return PIXI.Texture.EMPTY;
    }
    private sellMode = false;
    private confirmSell?: string;
    private seenSpecies: number;
    private readonly portraits = new Map<string, PIXI.Texture>();

    public constructor(private readonly hud: PlayHud, private readonly parts: WardrobeParts,
        private readonly sanctuary: Sanctuary, private readonly host: UiHost) {
        this.root.name = 'eggs-ui';
        this.coins = new Pill(parts, 'Economy_Coin', PILLS.coins);
        this.power = new Pill(parts, 'ItemIcon_Energy_Blue', PILLS.power);
        this.rate = new RatePill(parts);
        this.shopButton = this.sideButton('Yellow', 'ItemIcon_Shop', 'Shop', () => this.open(this.shop));
        this.animalsButton = this.sideButton('Green', 'PictoIcon_Paw', 'Animals', () => this.open(this.animals));
        this.bookButton = this.sideButton('Purple', 'ItemIcon_Book_1_Purple', 'Index', () => { this.seenSpecies = this.sanctuary.save.discovered.length; this.open(this.book); });
        this.wardrobeButton = this.sideButton('Blue', 'PictoIcon_Clothes', 'Skins', () => this.host.wardrobe());
        this.rebirthButton = this.sideButton('Purple', 'PictoIcon_Refresh_1', 'Rebirth', () => this.open(this.rebirthPanel));
        this.rebirthButton.visible = false;
        this.shopBadge = this.badge(this.shopButton);
        this.bookBadge = this.badge(this.bookButton);
        this.rebirthBadge = this.badge(this.rebirthButton);
        this.goal.eventMode = 'none';
        this.goal.visible = false;
        const giftPlate = parts.frame('ResourceBar_Single_Bg', [11, 11, 11, 11], 104, 40);
        giftPlate.tint = 0x1c1d33;
        giftPlate.position.set(-52, 30);
        this.giftBox = parts.sprite('ItemIcon_Gift_Green', 88);
        this.giftScale = this.giftBox.scale.x;
        this.giftTime = parts.text('', 26, 0xffffff);
        this.giftTime.y = 50;
        this.gift.addChild(giftPlate, this.giftBox, this.giftTime);
        this.gift.visible = false;
        tappable(this.gift, () => { this.host.click(); this.toast(this.giftTime.text ? `Free gift in ${this.giftTime.text}` : 'Free gift!'); },
            new PIXI.Rectangle(-56, -50, 112, 124));
        this.board = new Scoreboard(parts, 5);
        this.board.visible = false;
        this.top.addChild(this.coins, this.rate, this.power, this.goal, this.gift, this.board);
        this.side.addChild(this.shopButton, this.animalsButton, this.bookButton, this.wardrobeButton, this.rebirthButton);
        this.seenSpecies = sanctuary.save.discovered.length;

        this.actionButton = new Button(parts, 230, 170, 'Green');
        this.actionButton.eventMode = 'static';
        this.actionButton.cursor = 'pointer';
        this.actionButton.on('pointerdown', event => { event.stopPropagation(); if (this.actionButton.enabled) this.host.action(true); });
        for (const name of ['pointerup', 'pointerupoutside', 'pointercancel'] as const) this.actionButton.on(name, () => this.host.action(false));
        this.actionButton.visible = false;
        // (On a stand to buy from: a glow behind the button and a line over it, both in the bottom's middle.)
        this.standGlow.beginFill(0xfff27a, 0.55).drawRoundedRect(-160, -112, 320, 224, 80).endFill()
            .beginFill(0xffffff, 0.35).drawRoundedRect(-140, -98, 280, 196, 70).endFill();
        this.standGlow.visible = false;
        this.standDetail.visible = false;

        const back = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], 480, 62);
        back.tint = 0x17203a;
        this.meterLabel = parts.text('TAP!', 44, 0xffd23f);
        this.meterLabel.y = -66;
        const star = parts.sprite('GradeIcon_Star_s_Yellow', 40);
        star.position.set(240 - 480 * (1 - LAUNCH.perfect) / 2 - 10, 0);
        this.meter.addChild(back, this.meterFill, star, this.needle, this.meterLabel);
        this.meter.visible = false;
        this.meter.eventMode = 'none';

        this.hand = parts.sprite('tutorial_hand_1', 110);
        this.hand.anchor.set(0.2, 0.05);
        this.hand.visible = false;
        this.hand.eventMode = 'none';

        this.toastPlate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], 200, 60);
        this.toastPlate.tint = 0x182940;
        this.toastPlate.alpha = 0.92;
        this.eggLabel.eventMode = 'none';
        this.eggLabel.visible = false;
        this.root.addChild(this.eggLabel);
        this.toastText = parts.text('', 32);
        this.toastView.addChild(this.toastPlate, this.toastText);
        this.toastView.visible = false;
        this.toastView.eventMode = 'none';

        this.reveal.visible = false;
        tappable(this.reveal, () => { this.revealAge = Infinity; this.reveal.visible = false; });

        this.bottom.addChild(this.meter, this.standGlow, this.standDetail, this.actionButton, this.reveal, this.toastView);
        const close = () => this.close();
        this.shop = new Panel(parts, 'Shop', 'Yellow', 640, 700, close);
        this.animals = new Panel(parts, 'Animals', 'Sky', 660, 900, close);
        this.book = new Panel(parts, 'Index', 'Purple', 660, 900, close);
        this.rebirthPanel = new Panel(parts, 'Rebirth', 'Purple', 620, 760, close);
        this.root.addChild(this.top, this.side, this.bottom, this.hand, this.shop, this.animals, this.book, this.rebirthPanel);
        this.root.sortableChildren = false;

        sanctuary.on(event => {
            if (event.type === 'bought' || event.type === 'caught' || event.type === 'sold' || event.type === 'placed' || event.type === 'stored'
                || event.type === 'following' || event.type === 'rebirth') this.refreshOpen();
        });
        this.shownCoins = sanctuary.coins;
    }

    // ---- what the game drives ----

    private get panels(): Panel[] { return [this.shop, this.animals, this.book, this.rebirthPanel]; }
    public get panelOpen(): boolean { return this.panels.some(panel => panel.visible); }

    /** Egg Run's scoreboard: everyone by speed (empty or undefined: hidden). */
    public setStandings(rows: readonly Standing[] | undefined): void {
        this.board.visible = !!rows?.length;
        if (rows?.length) this.board.set(rows);
    }

    /** The next free gift: seconds to it (undefined: none left this session, the box hides). */
    public setGift(remaining: number | undefined): void {
        this.gift.visible = remaining !== undefined;
        if (remaining === undefined) return;
        const seconds = Math.ceil(remaining);
        this.giftTime.text = seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
    }

    /** A gift paid: the box jumps, its coins rise from it. */
    public giftPaid(coins: number): void {
        this.giftPop = 0;
        this.floatText(`+${formatBalance(coins)}`, 0xffd23f, this.giftBox.toGlobal(new PIXI.Point(0, -30)), 'Economy_Coin');
    }

    /** The big button's job here (undefined: hidden). */
    public setAction(kind: ActionKind, busy = false, stand?: StandLabel): void {
        this.action = kind;
        this.actionButton.visible = !!kind && !this.panelOpen;
        if (!kind) return;
        this.placeAction(kind === 'stand' && !!stand?.detail);
        if (kind === 'stand' && stand) {
            this.actionButton.setColor(stand.color);
            const shown = `stand|${stand.icon}|${stand.text}|${stand.color}|${stand.detail}`;
            if (this.actionShown === shown) return;
            this.actionShown = shown;
            this.actionButton.setContent(stand.icon, stand.text, 68, 38, true);
            this.setStandDetail(stand.detail);
            return;
        }
        this.actionButton.setColor(busy ? 'Gray' : kind === 'throw' || kind === 'jump' ? 'Green' : kind === 'grab' ? 'Yellow' : 'Blue');
        const pictured = kind === 'throw' || kind === 'grab';
        const tier = kind === 'grab' ? EGG_PICTURE : this.sanctuary.save.gearTier;
        const shown = `${kind}|${pictured ? tier : ''}|${this.treatTextures.has(tier)}`;
        if (this.actionShown === shown) return;
        this.actionShown = shown;
        const icon = pictured ? this.treatTexture(tier, () => { this.actionShown = undefined; })
            : kind === 'jump' ? 'PictoIcon_Arrow_Up' : 'ItemIcon_Energy_Blue';
        this.actionButton.setContent(icon, kind === 'throw' ? 'THROW' : kind === 'grab' ? 'GRAB' : kind === 'jump' ? 'JUMP' : 'TRAIN', 68, 38, true);
    }

    /** The meter while aiming (undefined: hidden); 0..1. */
    public setMeter(value: number | undefined): void {
        this.meter.visible = value !== undefined;
        if (value === undefined) return;
        const w = 456, h = 40;
        // (An empty track, the perfect zone marked in gold, and the fill reaching exactly to the needle: red to green.)
        this.meterFill.clear().beginFill(0x2a3350).drawRect(-w / 2, -h / 2, w, h).endFill()
            .beginFill(0xffd23f, 0.35).drawRect(-w / 2 + LAUNCH.perfect * w, -h / 2, (1 - LAUNCH.perfect) * w, h).endFill();
        const steps = 48;
        for (let i = 0; i < steps && i / steps < value; i++) {
            const t = i / steps, end = Math.min((i + 1) / steps, value);
            const color = t >= LAUNCH.perfect ? 0xffd23f : new PIXI.Color([0.95 - t * 0.6, 0.35 + t * 0.55, 0.3]).toNumber();
            this.meterFill.beginFill(color).drawRect(-w / 2 + t * w, -h / 2, (end - t) * w + (end < value ? 0.6 : 0), h).endFill();
        }
        const x = -w / 2 + value * w;
        this.needle.clear().lineStyle(4, 0x17120e).beginFill(0xffffff).drawPolygon([x - 14, -48, x + 14, -48, x, -24]).endFill()
            .beginFill(0xffffff).drawRect(x - 3, -24, 6, 48).endFill();
        this.meterLabel.text = value >= LAUNCH.perfect ? 'Perfect!' : 'TAP!';
    }

    /** The guide's goal banner (undefined: none). Rebuilt only when it changes; it pops when it does. */
    public setObjective(objective: Objective | undefined): void {
        // ('treat': the current treat's picture; 'egg': an egg's.)
        const pictured = objective?.icon === 'treat' || objective?.icon === 'egg';
        const tier = objective?.icon === 'egg' ? EGG_PICTURE : this.sanctuary.save.gearTier;
        const key = objective ? `${objective.icon}|${objective.text}|${objective.value ?? ''}/${objective.max ?? ''}|${pictured ? `${tier}:${this.treatTextures.has(tier)}` : ''}` : '';
        if (key === this.goalKey) return;
        const textChanged = key.split('|')[1] !== this.goalKey.split('|')[1];
        this.goalKey = key;
        const parts = this.parts;
        parts.clear(this.goal);
        if (!objective) return;
        const icon = pictured
            ? new PIXI.Sprite(this.treatTexture(tier, () => { this.goalKey = ''; }))
            : parts.sprite(objective.icon, 60);
        if (pictured) { icon.anchor.set(0.5); icon.width = icon.height = 60; }
        const label = parts.text(objective.text, 30, 0xffffff, 380);
        const count = objective.max !== undefined ? parts.text(`${formatBalance(objective.value ?? 0)}/${formatBalance(objective.max)}`, 26, 0x7fd3ff) : undefined;
        const w = 60 + 14 + label.width + (count ? 16 + count.width : 0) + 40, h = 64;
        this.goalWidth = w;
        const plate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], w, h);
        plate.tint = 0x182940;
        plate.alpha = 0.92;
        let x = -w / 2 + 20 + 30;
        icon.position.set(x, 0);
        x += 30 + 14 + label.width / 2;
        label.position.set(x, 0);
        this.goal.addChild(plate, icon, label);
        if (count) {
            count.position.set(x + label.width / 2 + 16 + count.width / 2, 2);
            this.goal.addChild(count);
        }
        if (textChanged) this.goalAge = 0;
        this.fitGoal(1);
    }

    /** Fits the banner between the side buttons (`pop`: its pop-in scale). */
    private fitGoal(pop: number): void {
        this.goal.scale.set(Math.min(1, this.goalRoom * 2 / Math.max(1, this.goalWidth)) * pop);
    }

    /** Points the tutorial hand at a button (undefined: hidden). */
    public pointAt(target: 'action' | 'shop' | 'animals' | undefined): void { this.handTarget = target; }

    /**
     * Egg Run: what the nearest egg is, over it, before it's picked up (undefined: hidden). Rarity in its colour and
     * its word, the look and size when not plain, the income, and how fast it lets you run.
     */
    public setEggLabel(egg: EggLabel | undefined, at?: PIXI.IPointData): void {
        this.eggLabel.visible = !!egg && !!at && !this.panelOpen;
        if (!egg || !at) return;
        const key = `${egg.rarity}|${egg.appearance}|${egg.size}|${egg.income}|${egg.carry}|${egg.jump}|${!!egg.super}`;
        if (key !== this.eggLabelKey) {
            this.eggLabelKey = key;
            const parts = this.parts;
            parts.clear(this.eggLabel);
            const words = [egg.rarity, egg.appearance !== 'normal' ? egg.appearance : '', egg.size !== 'normal' ? egg.size : ''].filter(Boolean).map(capital).join(' · ');
            const title = parts.text(words, 28, RARITY_COLOR[egg.rarity]);
            const slow = egg.carry < 0.9 ? `  ·  Slow ×${egg.carry.toFixed(2)}${egg.jump <= 0 ? ' · No jump' : egg.jump < 1 ? ' · Low jump' : ''}` : '';
            const line = parts.text(`+${formatIncome(egg.income)}/s${slow}`, 24, egg.carry < 0.9 ? 0xffb35c : 0xffffff);
            const coin = parts.sprite('Economy_Coin', 30);
            const banner = egg.super ? parts.text('Super Egg!', 34, 0xffe14d) : undefined;
            const top = banner ? 22 : 0;
            const w = Math.max(title.width, line.width + 36, banner?.width ?? 0) + 36, h = 84 + top * 2;
            const plate = parts.frame('BasicFrame_Round12', [12, 12, 12, 12], w, h);
            plate.tint = egg.super ? 0x4a1d5c : 0x182940;
            plate.alpha = 0.88;
            plate.position.set(-w / 2, -h / 2);
            title.position.set(0, -17 + top);
            line.position.set(18, 19 + top);
            coin.position.set(18 - line.width / 2 - 20, 19 + top);
            this.eggLabel.addChild(plate, title, line, coin);
            if (banner) { banner.position.set(0, -h / 2 + 26); this.eggLabel.addChild(banner); }
        }
        this.eggLabel.position.set(at.x, at.y);
        this.eggLabel.scale.set(this.hud.toolbarScale * 0.85);
    }

    public toast(text: string): void {
        this.toastText.text = text;
        this.toastPlate.width = this.toastText.width + 56;
        this.toastPlate.height = 64;
        this.toastPlate.position.set(-this.toastPlate.width / 2, -32);
        this.toastAge = 0;
        this.toastView.visible = true;
    }

    /** A number rising from a screen point (an icon beside it). */
    public floatText(text: string, color: number, at: PIXI.IPointData, icon?: string): void {
        const view = new PIXI.Container();
        const label = this.parts.text(text, 40, color);
        view.addChild(label);
        if (icon) {
            const sprite = this.parts.sprite(icon, 46);
            sprite.x = -label.width / 2 - 26;
            view.addChild(sprite);
        }
        view.position.set(at.x, at.y);
        view.scale.set(this.hud.toolbarScale);
        view.eventMode = 'none';
        this.root.addChild(view);
        this.floaters.push({ view, age: 0 });
    }

    /** Where the coin pill's icon is (global), for coins flying to it. */
    public get coinTarget(): PIXI.Point { return this.coins.icon.toGlobal(new PIXI.Point()); }
    public get powerTarget(): PIXI.Point { return this.power.icon.toGlobal(new PIXI.Point()); }

    /** The new creature's card under the top bar, for `seconds` (default LAUNCH.revealTime). */
    public showReveal(creature: Creature, isNew: boolean, placed: boolean, seconds: number = LAUNCH.revealTime): void {
        const species = this.sanctuary.species(creature.species);
        if (!species) return;
        const parts = this.parts;
        parts.clear(this.reveal);
        const w = 500, h = 210;
        const frame = parts.frame('CardFrame03_n_Bg', [30, 29, 30, 33], w, h, 0.8);
        frame.tint = RARITY_COLOR[species.rarity];
        const inner = parts.frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], 150, h - 30);
        inner.position.set(-w / 2 + 14, -h / 2 + 14);
        inner.tint = 0xf4f7ff;
        const portrait = this.portraitSprite(species, 136, creature.variant);
        portrait.position.set(-w / 2 + 89, 0);
        // (Three rows under the ribbon's lower edge: name (with its colour), stars and look, income.)
        const name = parts.text(creatureName(species, creature.variant), 36, 0xffffff, w - 200);
        name.anchor.set(0, 0.5);
        name.position.set(-w / 2 + 178, -26);
        const stars = new PIXI.Container();
        const rank = RARITIES.indexOf(species.rarity);
        for (let i = 0; i <= rank; i++) {
            const star = parts.sprite('GradeIcon_Star_s_Yellow', 30);
            star.x = i * 30;
            stars.addChild(star);
        }
        stars.position.set(-w / 2 + 194, 18);
        const tags: string[] = [];
        if (creature.appearance !== 'normal') tags.push(capital(creature.appearance));
        if (SIZE_WORD[creature.size]) tags.push(SIZE_WORD[creature.size]);
        const tagLeft = -w / 2 + 178 + stars.width + 30;
        const tag = parts.text(tags.join(' '), 26, LOOK_COLOR[creature.appearance] ?? 0xffffff, w / 2 - 20 - tagLeft);
        tag.anchor.set(0, 0.5);
        tag.position.set(tagLeft, 18);
        const coin = parts.sprite('Economy_Coin', 38);
        coin.position.set(-w / 2 + 196, 64);
        const income = parts.text(`+${formatIncome(this.sanctuary.incomeOf(creature))}/s`, 34, 0x9cf08a);
        income.anchor.set(0, 0.5);
        income.position.set(-w / 2 + 222, 64);
        this.reveal.addChild(frame, inner, portrait, name, stars, tag, coin, income);
        if (!placed) {
            const where = parts.text('Bag', 24, 0xffffff);
            where.position.set(w / 2 - 60, 64);
            this.reveal.addChild(where);
        }
        if (isNew) {
            // (Title_Ribbon01 (304 x 143): its 150 px ends fixed, only the middle stretches, never squashed in height.
            // Centred on the card's top edge, over the gap above the rows; the word fits the middle face.)
            const scale = 0.8, rw = 400, rh = 143 * scale, cy = -h / 2 - 6;
            const ribbon = parts.frame('Title_Ribbon01_Orange', [150, 0, 150, 0], rw, rh, scale);
            ribbon.position.set(-rw / 2, cy - rh / 2);
            const label = parts.text('New!', 46, 0xffffff, rw - 300 * scale + 20);
            label.position.set(0, cy - rh * 0.06);
            this.reveal.addChild(ribbon, label);
        }
        this.reveal.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
        this.reveal.visible = true;
        this.revealAge = 0;
        this.revealTime = seconds;
    }

    public containsPoint(x: number, y: number): boolean {
        if (this.panelOpen) return true;
        return [this.shopButton, this.animalsButton, this.bookButton, this.wardrobeButton, this.rebirthButton, this.gift, this.actionButton, this.reveal]
            .some(item => item.visible && item.getBounds().contains(x, y));
    }

    public openShop(): void { if (!this.panelOpen) this.open(this.shop); }

    /** The Animals panel straight in sell mode (the pen's SELL button). */
    public openSell(): void {
        if (this.panelOpen) return;
        this.open(this.animals);
        this.sellMode = true;
        this.fill(this.animals);
    }

    public close(): void {
        const was = this.panelOpen;
        for (const panel of this.panels) panel.visible = false;
        this.sellMode = false;
        this.confirmSell = undefined;
        if (was) { this.host.click(); this.host.panelChanged(false); }
        this.setAction(this.action);
    }

    public update(delta: number): void {
        this.time += delta;
        // (A stand to buy from: the button pulses and rocks, its glow breathes, the line bobs over it.)
        if (this.standing) {
            const beat = Math.sin(this.time * 5.5);
            this.actionButton.scale.set(1.18 + beat * 0.07);
            this.actionButton.rotation = Math.sin(this.time * 3) * 0.05;
            this.standGlow.visible = this.standDetail.visible = this.actionButton.visible;
            this.standGlow.scale.set(1.22 + beat * 0.1);
            this.standGlow.alpha = 0.6 + beat * 0.3;
            this.standDetail.position.set(this.standSpot.x, this.standSpot.y - 150 + Math.sin(this.time * 3) * 5);
        }
        const s = this.sanctuary;
        // (Coins count up to the real balance.)
        const target = s.coins;
        this.shownCoins = target < this.shownCoins ? target : this.shownCoins + Math.max(1, (target - this.shownCoins) * Math.min(1, delta * 8));
        this.shownCoins = Math.min(this.shownCoins, target);
        this.coins.text.text = formatBalance(Math.floor(this.shownCoins));
        this.rate.set(`+${formatIncome(s.incomePerSecond)}/s`);
        this.power.text.text = formatBalance(s.power);
        const canBuy = [s.gearCost, s.trainingCost, s.penCost, s.hatchCost, s.coinBoostCost].some(cost => cost !== undefined && s.coins >= cost);
        this.shopBadge.visible = canBuy;
        this.bookBadge.visible = s.save.discovered.length > this.seenSpecies;
        this.shopBadge.scale.set(1 + Math.sin(this.time * 6) * 0.08);
        if (this.shop.visible) this.refreshShopButtons();
        this.rebirthButton.visible = s.rebirthOpen;
        this.rebirthBadge.visible = s.canRebirth;
        this.rebirthBadge.scale.set(1 + Math.sin(this.time * 6) * 0.08);
        if (this.rebirthPanel.visible) this.refreshRebirth();
        if (this.giftPop < Infinity) {
            this.giftPop += delta;
            const t = this.giftPop;
            this.giftBox.scale.set(this.giftScale * (t < 0.15 ? 1 + t / 0.15 * 0.4 : t < 0.4 ? 1.4 - (t - 0.15) / 0.25 * 0.4 : 1));
            if (t > 0.4) this.giftPop = Infinity;
        } else if (this.gift.visible && !this.giftTime.text) {
            this.giftBox.rotation = Math.sin(this.time * 9) * 0.12;
        } else this.giftBox.rotation = 0;

        if (this.revealAge < Infinity) {
            this.revealAge += delta;
            const t = this.revealAge;
            this.reveal.scale.set(t < 0.18 ? 0.6 + t / 0.18 * 0.5 : t < 0.3 ? 1.1 - (t - 0.18) / 0.12 * 0.1 : 1);
            this.reveal.alpha = t > this.revealTime ? Math.max(0, 1 - (t - this.revealTime) / 0.3) : 1;
            if (t > this.revealTime + 0.3) { this.reveal.visible = false; this.revealAge = Infinity; }
        }
        if (this.toastAge < Infinity) {
            this.toastAge += delta;
            this.toastView.alpha = Math.min(1, Math.max(0, 1.8 - this.toastAge) / 0.3);
            if (this.toastAge > 1.8) { this.toastView.visible = false; this.toastAge = Infinity; }
        }
        for (let i = this.floaters.length - 1; i >= 0; i--) {
            const f = this.floaters[i];
            f.age += delta;
            f.view.y -= delta * 70;
            f.view.alpha = Math.min(1, (1.3 - f.age) / 0.4);
            if (f.age > 1.3) { f.view.destroy({ children: true }); this.floaters.splice(i, 1); }
        }
        if (this.meter.visible) this.meterLabel.scale.set(1 + Math.sin(this.time * 10) * 0.06);
        // (The goal: hidden under the reveal card and the panels; a new one pops in.)
        this.goal.visible = this.goal.children.length > 0 && !this.reveal.visible && !this.panelOpen;
        if (this.goalAge < Infinity) {
            this.goalAge += delta;
            const t = this.goalAge;
            this.fitGoal(t < 0.15 ? 0.7 + t / 0.15 * 0.4 : t < 0.3 ? 1.1 - (t - 0.15) / 0.15 * 0.1 : 1);
            if (t > 0.3) this.goalAge = Infinity;
        }
        this.layout();
        const handOn = this.handTarget === 'action' ? (this.actionButton.visible ? this.actionButton : undefined)
            : this.handTarget === 'shop' ? this.shopButton : this.handTarget === 'animals' ? this.animalsButton : undefined;
        this.hand.visible = !!handOn && !this.panelOpen;
        if (handOn) {
            const p = handOn.toGlobal(new PIXI.Point(10, 20));
            const bob = Math.sin(this.time * 5) * 12;
            this.hand.position.set(p.x + bob, p.y + bob);
            this.hand.scale.set(this.hud.toolbarScale * 110 / 128);
        }
    }

    // ---- layout ----

    private layout(): void {
        const { width, height } = this.hud.app.screen;
        const inset = this.hud.progression.bottomInset;
        const key = `${width}|${height}|${inset}|${this.hud.toolbarScale}|${this.rebirthButton.visible}`;
        if (key === this.layoutKey) return;
        this.layoutKey = key;
        const ts = this.hud.toolbarScale;
        this.top.scale.set(ts);
        const tw = width / ts;
        // (One row: coins, the coins a second, power.)
        // (480 wide: clear of the settings and wardrobe buttons in the corners on the narrowest phone, 720 across.)
        const { coins, power, gap } = PILLS, pillsWidth = coins + gap + RatePill.WIDTH + gap + power, left = tw / 2 - pillsWidth / 2;
        this.coins.position.set(left + coins / 2, 52);
        this.rate.position.set(left + coins + gap + RatePill.WIDTH / 2, 52);
        this.power.position.set(left + pillsWidth - power / 2, 52);
        this.goal.position.set(tw / 2, 132);
        this.gift.position.set(66, 196);
        this.board.position.set(12, 276);
        this.goalRoom = tw / 2 - 124;
        this.fitGoal(1);
        const wide = width > height;
        const scale = Math.min(width / HUD_DESIGN_SIZE.width, height / HUD_DESIGN_SIZE.height) * (wide ? WIDE.bottom : 1);
        this.bottom.scale.set(scale);
        this.bottom.position.set(0, 0);
        const right = width / scale, bottom = (height - inset) / scale, centre = right / 2;
        const actionY = bottom - (wide ? 150 : 130);
        this.actionHome.set(right - (wide ? 170 : 140), actionY);
        this.standSpot.set(centre, bottom - (wide ? 150 : 190));
        this.placeAction(this.standing);
        // (The side column (100 px buttons with their word, SIDE_STEP apart, from y 70) ends above the action button's top, with a gap.)
        const column = [this.shopButton, this.animalsButton, this.bookButton, this.wardrobeButton, this.rebirthButton].filter(b => b.visible);
        const actionTop = (actionY - 85) * scale;
        const sideScale = Math.max(0.45, Math.min(ts, (actionTop - 16) / (70 + (column.length - 1) * SIDE_STEP + 80)));
        this.side.scale.set(sideScale);
        const bx = width / sideScale - 64;
        column.forEach((button, i) => button.position.set(bx, 70 + i * SIDE_STEP));
        this.meter.position.set(centre, bottom - (wide ? 140 : 320));
        // (Below the top pills (and their income line), with room for the NEW ribbon above the card.)
        this.reveal.position.set(centre, 112 * ts / scale + 170);
        this.toastView.position.set(centre, bottom - (wide ? 260 : 440));
        for (const panel of this.panels) panel.layout(width, height);
    }

    // ---- parts ----

    /** A side button: its icon, and one word under it (as these games all do: no guessing what a picture means). */
    private sideButton(color: ButtonColor, icon: string, label: string, open: () => void): Button {
        const button = new Button(this.parts, 100, 100, color, color !== 'Gray');
        button.setContent(icon, '', 70);
        const word = this.parts.text(label, 24, 0xffffff, 118);
        word.y = SIDE_LABEL_Y;
        word.eventMode = 'none';
        button.addChild(word);
        tappable(button, () => { this.host.click(); open(); }, new PIXI.Rectangle(-56, -56, 112, 136));
        return button;
    }

    private badge(parent: PIXI.Container): PIXI.Container {
        const badge = new PIXI.Container();
        badge.addChild(new PIXI.Graphics().lineStyle(3, 0xffffff).beginFill(0xe52e3e).drawCircle(0, 0, 18).endFill(), this.parts.text('!', 28));
        badge.position.set(38, -38);
        badge.visible = false;
        badge.eventMode = 'none';
        parent.addChild(badge);
        return badge;
    }

    /** A species' picture (in a colour variant: 0, its own), drawn once and kept. */
    private portraitSprite(species: Species, size: number, variant = 0): PIXI.Sprite {
        const key = `${species.id}:${variant}`;
        const sprite = new PIXI.Sprite(this.portraits.get(key) ?? PIXI.Texture.EMPTY);
        sprite.anchor.set(0.5);
        sprite.width = sprite.height = size;
        if (!this.portraits.has(key)) {
            this.host.portrait(species, variant).then(canvas => {
                const texture = this.portraits.get(key) ?? PIXI.Texture.from(canvas);
                this.portraits.set(key, texture);
                if (!sprite.destroyed) { sprite.texture = texture; sprite.width = sprite.height = size; }
            }).catch(error => this.host.report(error));
        }
        return sprite;
    }

    /** The big button in its corner, or (a stand to buy from) in the bottom's middle with its glow and line. */
    private placeAction(standing: boolean): void {
        this.standing = standing;
        this.actionButton.position.copyFrom(standing ? this.standSpot : this.actionHome);
        if (!standing) { this.actionButton.scale.set(1); this.actionButton.rotation = 0; }
        this.standGlow.position.copyFrom(this.standSpot);
        this.standGlow.visible = this.standDetail.visible = standing && this.actionButton.visible;
    }

    /** The line over the stand's button: a dark pill with the words. */
    private setStandDetail(detail: string | undefined): void {
        this.standDetail.removeChildren().forEach(child => child.destroy({ children: true }));
        if (!detail) return;
        const text = this.parts.text(detail, 34, 0xffffff, 560);
        const w = text.width + 56, h = 62;
        const pill = new PIXI.Graphics().lineStyle(5, 0xffffff, 0.9).beginFill(0x1f1a2e, 0.88).drawRoundedRect(-w / 2, -h / 2, w, h, h / 2).endFill();
        this.standDetail.addChild(pill, text);
    }

    private open(panel: Panel): void {
        if (this.panelOpen) this.close();
        panel.visible = true;
        panel.setScroll(0);
        this.fill(panel);
        this.actionButton.visible = false;
        this.host.panelChanged(true);
    }

    private refreshOpen(): void {
        for (const panel of this.panels) if (panel.visible) this.fill(panel);
    }

    private fill(panel: Panel): void {
        this.parts.clear(panel.content);
        if (panel === this.shop) this.fillShop();
        else if (panel === this.animals) this.fillAnimals();
        else if (panel === this.rebirthPanel) this.fillRebirth();
        else this.fillBook();
        panel.setScroll(panel.scrollY);
    }

    // ---- shop ----

    private shopButtons: { button: Button; cost: () => number | undefined }[] = [];
    /** The shop's tab (Egg Run: upgrades, shoes, hats, auras; elsewhere only upgrades). */
    private shopTab: 'upgrades' | CardTab = 'upgrades';

    private fillShop(): void {
        this.shopButtons = [];
        let top = 0;
        if (this.host.cards) {
            this.fillShopTabs();
            top = 84;
            if (this.shopTab !== 'upgrades') { this.fillCards(top, this.shopTab); return; }
        }
        const s = this.sanctuary, b = s.balance;
        const w = this.shop.w - 44;
        const luck = (tier: number) => `${Math.round(boostFor(b, tier, 0) * 100)}%`;
        const tier = s.save.gearTier;
        const nextTreat = tier < TREATS.length ? treatFor(tier + 1) : undefined;
        const run = this.host.gear === 'run';
        const gearMax = b.gearCosts.length, trainMax = b.trainingCosts.length;
        type Row = { icon: string | PIXI.Texture; title: string; now: string; next?: string; level: number; max: number; cost: () => number | undefined; buy: () => unknown };
        const rows: Row[] = [
            run ? {
                icon: 'ItemIcon_Star_Gold', title: 'Luck', now: `Rarer eggs ${luck(tier)}`, next: s.gearCost !== undefined ? luck(tier + 1) : undefined,
                level: tier, max: gearMax, cost: () => s.gearCost, buy: () => s.buyGear(),
            } : {
                icon: this.treatTexture(nextTreat ? tier + 1 : tier, () => undefined),
                title: nextTreat ? `${treatFor(tier).name} → ${nextTreat.name}` : treatFor(tier).name, now: `Luck ${luck(tier)}`,
                next: s.gearCost !== undefined ? luck(tier + 1) : undefined, level: tier, max: gearMax, cost: () => s.gearCost, buy: () => s.buyGear(),
            },
            {
                icon: run ? this.treatTexture(TREADMILL_PICTURE, () => undefined) : 'ItemIcon_Energy_Blue',
                title: run ? 'Treadmill' : 'Training', now: `+${s.powerPerRep} per ${run ? 'step' : 'rep'}`,
                next: s.trainingCost !== undefined ? `+${b.powerPerRep[s.save.trainingTier]}` : undefined,
                level: s.save.trainingTier, max: trainMax, cost: () => s.trainingCost, buy: () => s.buyTraining(),
            },
            {
                // (The pen's room: the animals in it now, out of the spots there are.)
                icon: 'Icon_Castle', title: 'Pen', now: `${s.save.placed.length}/${s.save.pens} animals, room ${s.save.pens}`,
                next: s.penCost !== undefined ? `${s.save.pens + 1}` : undefined,
                level: s.save.pens - b.pens.start, max: b.pens.costs.length, cost: () => s.penCost, buy: () => s.buyPen(),
            },
        ];
        if (b.hatchSpeed) {
            const faster = (t: number) => `${Math.round((1 - (1 - b.hatchSpeed!.cut) ** t) * 100)}%`;
            const t = s.save.hatchTier ?? 0;
            rows.push({
                icon: 'Icon_Timer', title: 'Faster eggs', now: `Hatch ${faster(t)} faster`, next: s.hatchCost !== undefined ? faster(t + 1) : undefined,
                level: t, max: b.hatchSpeed.costs.length, cost: () => s.hatchCost, buy: () => s.buyHatchSpeed(),
            });
        }
        if (b.coinBoost) {
            const boost = (t: number) => `+${Math.round(t * b.coinBoost!.per * 100)}%`;
            const t = s.save.coinTier ?? 0;
            rows.push({
                icon: 'ItemIcon_Money_Coin', title: 'Coin boost', now: `Coins ${boost(t)}`, next: s.coinBoostCost !== undefined ? boost(t + 1) : undefined,
                level: t, max: b.coinBoost.costs.length, cost: () => s.coinBoostCost, buy: () => s.buyCoinBoost(),
            });
        }
        // (As dig's upgrades: a row each, its picture, name, now → next, its level's bar, the price.)
        rows.forEach((row, i) => {
            const card = new PIXI.Container();
            card.position.set(0, top + 4 + i * ROW_STEP);
            const frame = this.parts.frame('CardFrame03_n_Bg', [30, 29, 30, 33], w - 20, ROW_H, 0.8);
            frame.position.set(10, 0);
            frame.tint = 0x3f8cff;
            const inner = this.parts.frame('CardFrame03_n_InnerBg', [18, 18, 18, 18], 70, 70);
            inner.position.set(20, 9);
            inner.tint = 0x93c2ff;
            const icon = typeof row.icon === 'string' ? this.parts.sprite(row.icon, 56) : sized(row.icon, 64);
            icon.position.set(55, 44);
            const title = this.parts.text(row.title, 26, 0xffffff, 290);
            title.anchor.set(0, 0.5);
            title.position.set(104, 22);
            const now = this.parts.text(row.next ? `${row.now} → ${row.next}` : row.now, 19, 0xd8e8ff, 300);
            now.anchor.set(0, 0.5);
            now.position.set(104, 49);
            const bar = this.levelBar(row.level, row.max, 300);
            bar.position.set(104, 72);
            const button = new Button(this.parts, 132, 64, 'Green');
            button.position.set(w - 84, 46);
            const cost = row.cost();
            if (cost === undefined) {
                button.setColor('Gray');
                button.setContent(undefined, 'MAX', 0, 26);
                button.enabled = false;
            } else {
                button.setContent('Economy_Coin', formatBalance(cost), 34, 24);
                tappable(button, () => {
                    if (!button.enabled) { this.toast('Not enough coins'); return; }
                    // (Where, before buying: the shop's cards are rebuilt by it.)
                    const at = button.toGlobal(new PIXI.Point(0, -40));
                    const result = row.buy() as { ok: boolean };
                    if (result.ok) {
                        this.host.click();
                        this.floatText('Up!', 0x9cf08a, at);
                    }
                }, new PIXI.Rectangle(-68, -36, 136, 72));
                this.shopButtons.push({ button, cost: row.cost });
            }
            card.addChild(frame, inner, icon, title, now, bar, button);
            this.shop.content.addChild(card);
        });
        this.shop.contentHeight = top + rows.length * ROW_STEP + 16;
        this.refreshShopButtons();
    }

    /** A level's bar, as dig's upgrades: a segment a level when they're few (green bought, yellow next, grey to come), one bar when many. */
    private levelBar(level: number, max: number, width: number): PIXI.Graphics {
        const g = new PIXI.Graphics();
        const h = 9, done = 0x5fd35a, next = 0xffd86b, todo = 0x1f2d55;
        if (max <= 12) {
            const gap = 3, part = (width - gap * (max - 1)) / max;
            for (let i = 0; i < max; i++) g.beginFill(i < level ? done : i === level ? next : todo).drawRoundedRect(i * (part + gap), -h / 2, part, h, 3).endFill();
        } else {
            g.beginFill(todo).drawRoundedRect(0, -h / 2, width, h, 3).endFill();
            if (level > 0) g.beginFill(done).drawRoundedRect(0, -h / 2, Math.max(6, width * Math.min(1, level / max)), h, 3).endFill();
        }
        return g;
    }

    /** The shop's tabs across its top: the one open yellow. */
    private fillShopTabs(): void {
        const w = this.shop.w - 44;
        const tabs = [
            { id: 'upgrades', icon: 'PictoIcon_Power_1', label: 'Upgrades' },
            { id: 'shoes', icon: 'ItemIcon_Gear_Boots', label: 'Shoes' },
            { id: 'hats', icon: 'ItemIcon_Gear_Hat_Witch', label: 'Hats' },
            { id: 'auras', icon: 'ItemIcon_Star_Gold', label: 'Auras' },
        ] as const;
        const gap = 8, tabW = Math.min(240, (w - gap * (tabs.length - 1)) / tabs.length);
        const left = (w - (tabW * tabs.length + gap * (tabs.length - 1))) / 2 + tabW / 2;
        tabs.forEach((tab, i) => {
            const on = this.shopTab === tab.id;
            const button = new Button(this.parts, tabW, 68, on ? 'Yellow' : 'Blue', true);
            button.setContent(tab.icon, tab.label, 34, tabW < 190 ? 20 : 24);
            button.position.set(left + i * (tabW + gap), 40);
            if (!on) tappable(button, () => {
                this.host.click();
                this.shopTab = tab.id;
                this.shop.setScroll(0);
                this.refreshOpen();
            });
            this.shop.content.addChild(button);
        });
    }

    /** An aura's swatch, as the wardrobe draws it: one colour a disc, several a gradient disc; a white rim. */
    private auraSwatch(colors: readonly string[], radius: number): PIXI.Graphics {
        const g = new PIXI.Graphics();
        if (colors.length > 1) {
            const steps = 40;
            for (let step = 0; step < steps; step++) {
                const t = step / (steps - 1) * (colors.length - 1);
                const k = Math.min(colors.length - 2, Math.floor(t));
                const start = PIXI.utils.hex2rgb(PIXI.utils.string2hex(colors[k]));
                const end = PIXI.utils.hex2rgb(PIXI.utils.string2hex(colors[k + 1]));
                const color = PIXI.utils.rgb2hex(start.map((value, i) => value + (end[i] - value) * (t - k)));
                const y = -radius + step * radius * 2 / steps;
                const half = Math.sqrt(Math.max(0, radius ** 2 - (y + radius / steps) ** 2));
                g.beginFill(color).drawRect(-half, y, half * 2, radius * 2 / steps + 0.5).endFill();
            }
            g.lineStyle(3, 0xffffff, 0.9).drawCircle(0, 0, radius);
        } else g.lineStyle(3, 0xffffff, 0.9).beginFill(PIXI.utils.string2hex(colors[0] ?? '#ffffff')).drawCircle(0, 0, radius).endFill();
        return g;
    }

    /** An item's picture (its thumbnail), fit inside `size` once loaded. */
    private cardPicture(url: string, size: number): PIXI.Sprite {
        const texture = PIXI.Texture.from(url);
        const sprite = new PIXI.Sprite(texture);
        sprite.anchor.set(0.5);
        const fit = () => { if (!sprite.destroyed) sprite.scale.set(size / Math.max(1, texture.width, texture.height)); };
        if (texture.baseTexture.valid) fit();
        else texture.baseTexture.once('loaded', fit);
        return sprite;
    }

    /**
     * Wardrobe items (the character package's: shoes, hats, auras), as the wardrobe shows them: cards three a row, framed
     * green (worn), blue (owned) or grey (not yet, with a lock), the picture or colour swatch, name, perk, and the
     * price / WEAR / ON button.
     */
    private fillCards(top: number, tab: CardTab): void {
        const w = this.shop.w - 44;
        const cards = this.host.cards?.(tab) ?? [];
        const columns = 3, gap = 10, side = 12;
        const cw = (w - side * 2 - gap * (columns - 1)) / columns, ch = 214;
        cards.forEach((aura, i) => {
            const card = new PIXI.Container();
            // (Centred: the parts' frames are drawn round their middle.)
            card.position.set(side + cw / 2 + (i % columns) * (cw + gap), top + 8 + ch / 2 + Math.floor(i / columns) * (ch + gap));
            const face = this.parts.frame(`ItemFrame02_Single_${aura.worn ? 'Green' : aura.owned ? 'Blue' : 'Gray'}`, [25, 27, 25, 27], cw, ch);
            if (!aura.owned) face.tint = 0xaaaabb;
            const swatch = aura.picture ? this.cardPicture(aura.picture, 88) : this.auraSwatch(aura.colors ?? [], 34);
            swatch.y = -48;
            swatch.alpha = aura.owned ? 1 : 0.75;
            const title = this.parts.text(aura.label, 22, 0xffffff, cw - 20);
            title.y = 6;
            const speed = this.parts.text(aura.perk ?? '', 20, 0x9cf08a, cw - 20);
            speed.y = 34;
            speed.visible = !!aura.perk;
            const button = new Button(this.parts, cw - 20, 52, aura.worn ? 'Blue' : 'Green', true);
            button.y = ch / 2 - 36;
            if (aura.worn) button.setContent(undefined, 'ON', 0, 24);
            else if (aura.owned) button.setContent(undefined, 'WEAR', 0, 24);
            else {
                button.setContent('Economy_Coin', formatBalance(aura.price), 30, 22);
                this.shopButtons.push({ button, cost: () => aura.price });
            }
            const corner = this.parts.sprite(aura.worn ? 'Icon_Check03_l' : 'Icon_Lock01_l', 30);
            corner.position.set(cw / 2 - 22, -ch / 2 + 22);
            corner.visible = aura.worn || !aura.owned;
            tappable(button, () => {
                if (this.shop.dragged) return;
                if (!aura.owned && !button.enabled) { this.toast('Not enough coins'); return; }
                const at = button.toGlobal(new PIXI.Point(0, -34));
                this.host.click();
                void this.host.card?.(tab, aura.id).then(result => {
                    if (result === 'poor') this.toast('Not enough coins');
                    if (result === 'done' && !aura.owned && aura.perk) this.floatText(`${aura.perk}!`, 0x9cf08a, at);
                    this.refreshOpen();
                });
            }, new PIXI.Rectangle(-(cw - 20) / 2, -28, cw - 20, 56));
            card.addChild(face, swatch, title, speed, button, corner);
            this.shop.content.addChild(card);
        });
        this.shop.contentHeight = top + 8 + Math.ceil(cards.length / columns) * (ch + gap) + 8;
        this.refreshShopButtons();
    }

    private refreshShopButtons(): void {
        for (const { button, cost } of this.shopButtons) {
            const price = cost();
            const affordable = price !== undefined && this.sanctuary.coins >= price;
            button.enabled = affordable;
            button.setColor(affordable ? 'Green' : 'Gray');
        }
    }

    // ---- animals ----

    private fillAnimals(): void {
        const s = this.sanctuary;
        const w = this.animals.w - 44;
        const header = new PIXI.Container();
        const count = this.parts.text(`${s.save.placed.length}/${s.save.pens}`, 34, 0xffffff);
        count.anchor.set(0, 0.5);
        const pen = this.parts.sprite('Icon_Castle', 46);
        pen.position.set(34, 40);
        count.position.set(64, 40);
        // (The pets: how many follow of how many can, and their bonus to all coins.)
        const paw = new PIXI.Graphics().beginFill(0x3aa55d).drawCircle(0, 0, 22).endFill();
        paw.position.set(170, 40);
        const pawIcon = this.parts.sprite('PictoIcon_Paw', 32);
        pawIcon.position.copyFrom(paw.position);
        const pets = this.parts.text(`${s.save.following.length}/${s.followSlots}`, 34, 0xffffff);
        pets.anchor.set(0, 0.5);
        pets.position.set(200, 40);
        const bonus = this.parts.text(s.followBonus > 0 ? `+${Math.round(s.followBonus * 100)}%` : '', 24, 0x9cf08a);
        bonus.anchor.set(0, 0.5);
        bonus.position.set(206 + pets.width, 42);
        header.addChild(paw, pawIcon, pets, bonus);
        const best = new Button(this.parts, 150, 70, 'Yellow');
        best.setContent('ItemIcon_Star_Gold', 'BEST', 40, 28);
        best.position.set(w - 260, 40);
        // (The best earners into the pens, then the best of the rest follow.)
        tappable(best, () => { s.equipBest(); s.followBest(); this.host.click(); this.fill(this.animals); }, new PIXI.Rectangle(-80, -40, 160, 80));
        const sell = new Button(this.parts, 150, 70, this.sellMode ? 'Red' : 'Gray');
        sell.setContent('Economy_Coin', this.sellMode ? 'DONE' : 'SELL', 40, 28);
        sell.position.set(w - 90, 40);
        tappable(sell, () => { this.sellMode = !this.sellMode; this.confirmSell = undefined; this.host.click(); this.fill(this.animals); }, new PIXI.Rectangle(-80, -40, 160, 80));
        header.addChild(pen, count, best, sell);
        this.animals.content.addChild(header);
        const rank = (c: Creature) => s.isPlaced(c.id) ? 2 : s.isFollowing(c.id) ? 1 : 0;
        const creatures = [...s.save.creatures].sort((a, b) => rank(b) - rank(a) || s.incomeOf(b) - s.incomeOf(a) || a.caught - b.caught);
        if (!creatures.length) {
            const empty = this.parts.text('Bring eggs home to find animals!', 30, 0xd8e8ff);
            empty.position.set(w / 2, 200);
            this.animals.content.addChild(empty);
        }
        const columns = 4, cw = (w - 20) / columns, ch = 190;
        creatures.forEach((c, i) => {
            const card = this.creatureCard(c, cw - 12, ch - 12);
            card.position.set(10 + (i % columns) * cw + cw / 2, 100 + Math.floor(i / columns) * ch + ch / 2);
            this.animals.content.addChild(card);
        });
        this.animals.contentHeight = 100 + Math.ceil(creatures.length / columns) * ch + 20;
    }

    private creatureCard(c: Creature, w: number, h: number): PIXI.Container {
        const s = this.sanctuary;
        const species = s.species(c.species)!;
        const card = new PIXI.Container();
        const frame = this.parts.frame(RARITY_FRAME[species.rarity], [25, 28, 25, 27], w, h, 0.9);
        const portrait = this.portraitSprite(species, w * 0.8, c.variant);
        portrait.y = -16;
        card.addChild(frame, portrait);
        if (c.appearance !== 'normal') {
            const dot = new PIXI.Graphics().lineStyle(3, 0x17120e).beginFill(LOOK_COLOR[c.appearance]).drawCircle(0, 0, 12).endFill();
            dot.position.set(-w / 2 + 22, -h / 2 + 22);
            card.addChild(dot);
        }
        if (SIZE_WORD[c.size]) {
            const size = this.parts.text(SIZE_WORD[c.size], 20, 0xffd23f);
            size.position.set(0, -h / 2 + 18);
            card.addChild(size);
        }
        const placed = s.isPlaced(c.id);
        if (this.sellMode) {
            const price = this.parts.text(this.confirmSell === c.id ? 'SURE?' : `${formatBalance(s.sellValueOf(c))}`, 26, this.confirmSell === c.id ? 0xff8a8a : 0xffd23f);
            price.position.set(8, h / 2 - 26);
            const coin = this.parts.sprite('Economy_Coin', 30);
            coin.position.set(-price.width / 2 - 14, h / 2 - 26);
            card.addChild(coin, price);
        } else {
            const following = s.isFollowing(c.id);
            // (Following: its bonus to all coins; else what it earns in a pen.)
            const income = this.parts.text(following ? `+${Math.round(s.followBonusOf(c) * 100)}%` : `+${formatIncome(s.incomeOf(c))}/s`, 24,
                placed || following ? 0x9cf08a : 0xb8c2cc);
            income.position.set(16, h / 2 - 26);
            card.addChild(income, this.followToggle(c, following, w, h));
        }
        if (placed && !this.sellMode) {
            const tick = this.parts.sprite('Icon_Check03_l', 40);
            tick.position.set(w / 2 - 22, -h / 2 + 22);
            card.addChild(tick);
        } else if (!this.sellMode && !s.isFollowing(c.id)) card.alpha = 0.8;
        tappable(card, () => {
            if (this.animals.dragged) return;
            this.host.click();
            if (this.sellMode) {
                const at = card.toGlobal(new PIXI.Point());
                const result = s.sell(c.id, this.confirmSell === c.id);
                if (!result.ok && result.reason === 'last-of-species') this.confirmSell = c.id;
                else if (result.ok) { this.confirmSell = undefined; this.floatText(`+${formatBalance(result.value)}`, 0xffd23f, at, 'Economy_Coin'); }
                this.fill(this.animals);
                return;
            }
            const result = placed ? s.withdraw(c.id) : s.place(c.id);
            if (!result.ok && result.reason === 'pens-full') this.toast('Pens full: tap one to move it out');
            this.fill(this.animals);
        }, new PIXI.Rectangle(-w / 2, -h / 2, w, h));
        return card;
    }

    /** The paw in a card's corner: green while the pet follows; tapping it makes it follow (out of its pen) or stop. */
    private followToggle(c: Creature, following: boolean, w: number, h: number): PIXI.Container {
        const s = this.sanctuary;
        const toggle = new PIXI.Container();
        toggle.addChild(new PIXI.Graphics().lineStyle(3, 0x17120e).beginFill(following ? 0x3aa55d : 0x5b6275).drawCircle(0, 0, 21).endFill(),
            this.parts.sprite('PictoIcon_Paw', 28));
        toggle.position.set(-w / 2 + 26, h / 2 - 28);
        tappable(toggle, () => {
            if (this.animals.dragged) return;
            this.host.click();
            const result = s.follow(c.id, !following);
            if (!result.ok && result.reason === 'slots') this.toast(`${s.followSlots} PETS MAX: TAP ONE TO STOP`);
            this.fill(this.animals);
        }, new PIXI.Rectangle(-30, -30, 60, 60));
        return toggle;
    }

    // ---- rebirth ----

    private rebirthGo?: Button;
    private rebirthBar?: { fill: PIXI.Graphics; text: PIXI.Text; width: number };

    /**
     * What a rebirth gives (coins and power multipliers, one more pet), what it takes back and what stays, the coins it
     * needs (or the biome still to open), and the button.
     */
    private fillRebirth(): void {
        const s = this.sanctuary, b = s.balance;
        const w = this.rebirthPanel.w - 44;
        const c = this.rebirthPanel.content;
        const count = this.parts.text(s.save.rebirths ? `Rebirths: ${s.save.rebirths}` : 'Start again, stronger!', 30, 0xffd23f);
        count.position.set(w / 2, 30);
        c.addChild(count);
        // (The gains: now → after.)
        const after = s.save.rebirths + 1;
        const gains: [string, string, string][] = [
            ['Economy_Coin', `x${fmt(s.rebirthIncome)}`, `x${fmt(1 + after * b.rebirth.income)}`],
            ['ItemIcon_Energy_Blue', `x${fmt(s.rebirthPower)}`, `x${fmt(1 + after * b.rebirth.power)}`],
        ];
        const slotsAfter = Math.min(b.follow.maxSlots, b.follow.slots + after);
        if (slotsAfter > s.followSlots) gains.push(['PictoIcon_Paw', `${s.followSlots}`, `${slotsAfter}`]);
        const bw = (w - 20) / gains.length;
        gains.forEach(([icon, now, next], i) => {
            const box = new PIXI.Container();
            box.position.set(10 + i * bw + bw / 2, 150);
            const frame = this.parts.frame('CardFrame03_n_Bg', [30, 29, 30, 33], bw - 14, 170, 0.8);
            frame.position.set(-(bw - 14) / 2, -85);
            frame.tint = 0x8a5cff;
            let picture: PIXI.Container;
            if (icon === 'PictoIcon_Paw') {
                picture = new PIXI.Container();
                picture.addChild(new PIXI.Graphics().beginFill(0x3aa55d).drawCircle(0, 0, 32).endFill(), this.parts.sprite(icon, 44));
            } else picture = this.parts.sprite(icon, 70);
            picture.y = -36;
            const from = this.parts.text(now, 26, 0xd8e8ff);
            from.position.set(-30, 40);
            const arrow = this.parts.text('→', 26, 0xffffff);
            arrow.position.set(4, 40);
            const to = this.parts.text(next, 34, 0x9cf08a);
            to.position.set(44, 40);
            box.addChild(frame, picture, from, arrow, to);
            c.addChild(box);
        });
        // (What starts again, and what's kept.)
        const row = (y: number, ok: boolean, icons: string[]) => {
            const mark = this.parts.sprite(ok ? 'Icon_Check03_l' : 'PictoIcon_Refresh_1', 46);
            mark.position.set(50, y);
            c.addChild(mark);
            icons.forEach((icon, i) => {
                const picture = icon === 'treat' && this.host.gear !== 'run' ? sized(this.treatTexture(1, () => this.refreshOpen()), 60)
                    : this.parts.sprite(icon === 'treat' ? 'ItemIcon_Star_Gold' : icon, 60);
                picture.position.set(130 + i * 90, y);
                if (!ok) picture.alpha = 0.55;
                c.addChild(picture);
            });
        };
        const resets = this.parts.text('Resets', 24, 0xff9a9a);
        resets.anchor.set(1, 0.5);
        resets.position.set(w - 20, 280);
        row(280, false, ['Economy_Coin', 'treat', 'ItemIcon_Energy_Blue', 'Icon_Lock03']);
        const keeps = this.parts.text('Keeps', 24, 0x9cf08a);
        keeps.anchor.set(1, 0.5);
        keeps.position.set(w - 20, 360);
        row(360, true, ['PictoIcon_Paw', 'Icon_Castle', 'ItemIcon_Book_1_Purple']);
        c.addChild(resets, keeps);
        // (The way there: the last biome, then the coins.)
        const last = b.biomes[b.biomes.length - 1];
        const barWidth = w - 140;
        const back = this.parts.frame('BasicFrame_Round12', [12, 12, 12, 12], barWidth, 50);
        back.tint = 0x17203a;
        back.position.set(90, 435);
        const fill = new PIXI.Graphics();
        fill.position.set(94, 439);
        const icon = this.parts.sprite(s.rebirthOpen ? 'Economy_Coin' : 'Icon_Lock03', 60);
        icon.position.set(56, 460);
        const text = this.parts.text('', 26, 0xffffff, barWidth - 20);
        text.position.set(90 + barWidth / 2, 460);
        c.addChild(back, fill, icon, text);
        this.rebirthBar = { fill, text, width: barWidth - 8 };
        if (!s.rebirthOpen) text.text = `Open ${last?.name ?? ''}`;
        const go = new Button(this.parts, 300, 110, 'Purple');
        go.setContent('PictoIcon_Refresh_1', 'REBIRTH', 56, 38);
        go.position.set(w / 2, 570);
        tappable(go, () => {
            const result = s.rebirth();
            if (result.ok) { this.host.click(); this.close(); return; }
            this.toast(result.reason === 'locked' ? `Open ${last?.name ?? ''} first` : 'Not enough coins');
        }, new PIXI.Rectangle(-155, -60, 310, 120));
        c.addChild(go);
        this.rebirthGo = go;
        this.rebirthPanel.contentHeight = 640;
        this.refreshRebirth();
    }

    private refreshRebirth(): void {
        const s = this.sanctuary;
        this.rebirthGo?.setColor(s.canRebirth ? 'Purple' : 'Gray');
        const bar = this.rebirthBar;
        if (!bar || !s.rebirthOpen) return;
        const cost = s.rebirthCost, t = Math.min(1, s.coins / cost);
        bar.fill.clear();
        if (t > 0) bar.fill.beginFill(t >= 1 ? 0x6bdc6b : 0xffd23f).drawRoundedRect(0, 0, Math.max(16, bar.width * t), 42, 10).endFill();
        bar.text.text = `${formatBalance(Math.min(s.coins, cost))} / ${formatBalance(cost)}`;
    }

    // ---- book ----

    private fillBook(): void {
        const s = this.sanctuary, b = s.balance;
        const w = this.book.w - 44;
        let y = 10;
        const found = this.parts.text(`${s.save.discovered.length}/${b.species.length}`, 36, 0xffd23f);
        found.position.set(w / 2, y + 24);
        this.book.content.addChild(found);
        y += 60;
        for (const biome of b.biomes) {
            const open = s.save.unlocked.includes(biome.id);
            const list = b.species.filter(sp => sp.biome === biome.id);
            const band = this.parts.frame('PanelFrame03_Bg', [0, 8, 0, 4], w - 20, 56);
            band.position.set(10, y);
            band.tint = 0x34365a;
            const title = this.parts.text(biome.name, 30, 0xffffff);
            title.anchor.set(0, 0.5);
            title.position.set(30, y + 28);
            const have = list.filter(sp => s.save.discovered.includes(sp.id)).length;
            const tally = this.parts.text(`${have}/${list.length}`, 28, 0xd8e8ff);
            tally.position.set(w - 60, y + 28);
            this.book.content.addChild(band, title, tally);
            if (!open) {
                const lock = this.parts.sprite('Icon_Lock03', 40);
                lock.position.set(w - 130, y + 28);
                this.book.content.addChild(lock);
            }
            y += 70;
            const columns = 4, cw = (w - 20) / columns, ch = 160;
            list.forEach((sp, i) => {
                const known = s.save.discovered.includes(sp.id);
                const card = new PIXI.Container();
                // (Its rarity's colour even before it's found, as these games show it: you see what's rare and still to find.)
                const frame = this.parts.frame(RARITY_FRAME[sp.rarity], [25, 28, 25, 27], cw - 12, ch - 12, 0.9);
                const portrait = this.portraitSprite(sp, (cw - 12) * 0.78);
                portrait.y = -12;
                if (!known) { portrait.tint = 0x0b0f1a; portrait.alpha = 0.85; }
                const label = this.parts.text(known ? sp.name : '???', 20, 0xffffff, cw - 24);
                label.y = ch / 2 - 30;
                card.addChild(frame, portrait, label);
                card.position.set(10 + (i % columns) * cw + cw / 2, y + Math.floor(i / columns) * ch + ch / 2);
                this.book.content.addChild(card);
            });
            y += Math.ceil(list.length / columns) * ch + 16;
        }
        // (The next species milestone and its fixed reward.)
        const next = b.milestones.find(m => m.rule.kind === 'species' && !s.save.milestones.includes(m.id));
        if (next && next.rule.kind === 'species') {
            const line = this.parts.text(`Find ${next.rule.count}: +${formatBalance(next.coins)}`, 30, 0xffd23f);
            line.position.set(w / 2 + 20, y + 26);
            const coin = this.parts.sprite('Economy_Coin', 40);
            coin.position.set(w / 2 - line.width / 2 - 10, y + 26);
            this.book.content.addChild(coin, line);
            y += 60;
        }
        this.book.contentHeight = y + 10;
    }
}

/** A multiplier, short: 1.5, 2, 1.25. */
const fmt = (x: number) => String(Math.round(x * 100) / 100);

export function formatIncome(perSecond: number): string {
    return perSecond >= 10 ? formatBalance(Math.round(perSecond)) : perSecond.toFixed(perSecond % 1 ? 1 : 0);
}
