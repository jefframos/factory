// WardrobePanel.ts
//
// The hub closet's panel, laid out like the tractor's (TractorPanel): COLORS / FACES / HATS tabs, each with its picture,
// over a paged 3x3 grid of cards (LookCard): the item (a colour swatch, the face on a head in the current colour, or the
// hat's model), its name, and where it stands (worn, owned, its price, FREE, a video's, or locked: the collection-reward
// Crown). Tapping buys it if needed (DigProgress.wearLook), or plays its video, and puts it on straight away. Catalogue
// and prices: ui/dig.json `wardrobe` (hats' colour variants: `model` + `recolor`); styles: ui/uikit.json (screen "wardrobe").
// While the first hat is forced (setForcedItem) the panel stays on its hat, the hand on it, everything else dimmed.

import * as PIXI from 'pixi.js';
import * as THREE from 'three';
import gsap from 'gsap';
import PlatformHandler from 'core/platforms/PlatformHandler';
import { UiKit } from './UiKit';
import { UiAnim } from './UiAnim';
import { tabbedBlock, tagBadge } from './TabBar';
import { ModelIcons } from './ModelIcons';
import { LOOK_CARD, lookCard } from './LookCard';
import { DIG, WardrobeItem } from '../data/DigConfig';
import { DigProgress, LookKind } from '../data/DigProgress';
import { hatItem, hatModel } from '../data/HatLooks';
import { t, names, type StringId } from '../i18n/Localization';
import { DigAudio } from '../audio/DigAudio';
import { watchRewardedVideo } from '../ads/RewardedVideo';
import { GameAnalytics } from '../analytics/GameAnalytics';

// The tractor's frame and grid, so both closets read alike.
const WIDTH = 700;
/** Tall: a 3x3 page of cards (LOOK_CARD), the pager under them. */
const HEIGHT = 960;
/** Frame size, for the HUD to fit the panel on screen. */
export const WARDROBE_SIZE = { width: WIDTH, height: HEIGHT };
/** The content block under the tabs: its top edge and size, and the tabs'. */
const BLOCK = { top: -HEIGHT / 2 + 160, width: WIDTH - 44, height: HEIGHT - 180, tabWidth: 206, tabHeight: 84 };
const FIRST_ROW_Y = BLOCK.top + 16 + LOOK_CARD.height / 2;
const PER_PAGE = 9;
/** A card's picture, and a tab's. */
const ART = 136;
const TAB_ART = 64;
const TABS: [LookKind, StringId][] = [['colors', 'tabColors'], ['faces', 'tabFaces'], ['hats', 'tabHats']];
const FACE_BASE = './dig/images/non-preload/';
/** lookArt's swatch and head are drawn for this size, then scaled. */
const ART_BASE = 78;

const hex = (color: string): number => new THREE.Color(color).getHex();
/** Achievement levels the Champion (the Crown's achievement) wants. */
const crownGoal = (): number => DIG.achievements.find((a) => a.hat)?.tiers.at(-1)?.goal ?? 0;

/** An item itself: a swatch, a face on a head in the current colour, or the hat's model (recoloured, a variant); `size`: a hat's (the rest to match). */
export function lookArt(kind: LookKind, item: WardrobeItem, size: number): PIXI.Container {
    const scale = size / ART_BASE;
    if (kind === 'colors') {
        return new PIXI.Graphics().lineStyle(4 * scale, 0xffffff).beginFill(hex(item.id)).drawCircle(0, 0, 30 * scale).endFill();
    }
    if (kind === 'faces') {
        const head = new PIXI.Container();
        head.addChild(new PIXI.Graphics().lineStyle(3 * scale, 0x1d140e).beginFill(hex(DigProgress.look.color)).drawRoundedRect(-32 * scale, -32 * scale, 64 * scale, 64 * scale, 10 * scale).endFill());
        const face = PIXI.Sprite.from(`${FACE_BASE}${item.id}`);
        face.anchor.set(0.5);
        face.width = face.height = 58 * scale;
        head.addChild(face);
        return head;
    }
    const model = hatModel(item);
    if (!model) return new PIXI.Container();
    return item.recolor ? ModelIcons.hatSprite(`./${model.fullPath}`, item.recolor, size) : ModelIcons.sprite(`./${model.fullPath}`, size);
}

/** What a tab shows: what's worn of it (a hat: the worn one, or the first for sale). */
function tabArt(kind: LookKind): PIXI.Container {
    const look = DigProgress.look;
    const id = kind === 'colors' ? look.color : kind === 'faces' ? look.face : look.hat;
    const item = (kind === 'hats' ? hatItem(id) : DIG.wardrobe[kind].find((entry) => entry.id === id)) ?? DigProgress.starterHat ?? DIG.wardrobe[kind][0];
    return lookArt(kind === 'hats' ? 'hats' : kind, item, TAB_ART);
}

export class WardrobePanel extends PIXI.Container {
    private readonly body = new PIXI.Container();
    private tab: LookKind = 'hats';
    private page = 0;
    private watching = false;
    /** The tutorial's forced first hat (DigHud.setForced): only it can be tapped. */
    private forcedItem?: string;

    /** `onWear` after a look changes (the scene re-dresses the miner); `say` for short messages. */
    public constructor(private readonly onWear: () => void, private readonly say: (text: string, color: number) => void) {
        super();
        const frame = UiKit.image('wardrobe', 'panel', WIDTH, HEIGHT);
        const ribbon = UiKit.sprite('wardrobe', 'ribbon', 0.55);
        ribbon.y = -HEIGHT / 2;
        const title = UiKit.text('wardrobe', 'title');
        title.anchor.set(0.5);
        title.y = -HEIGHT / 2 - 5;
        // Taps on the panel must not fall through to the movement joystick underneath.
        frame.eventMode = 'static';
        frame.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        this.addChild(frame, ribbon, title, this.body);
        this.visible = false;
    }

    /** Locks the panel onto one hat (undefined frees it): its tab and page, the hand on it, the rest dimmed. */
    public setForcedItem(id: string | undefined): void {
        if (id === this.forcedItem) return;
        this.forcedItem = id;
        if (id) {
            this.tab = 'hats';
            this.page = Math.floor(Math.max(0, this.items.findIndex((item) => item.id === id)) / PER_PAGE);
        }
        this.refresh();
    }

    private get items(): WardrobeItem[] {
        return DIG.wardrobe[this.tab];
    }

    public refresh(): void {
        // Stop the old cards' pulses first: a tween left running on a destroyed sprite throws every frame and stalls
        // every other animation in the game (the reward coins froze mid-air).
        UiAnim.kill(this.body);
        this.body.removeChildren().forEach((child) => child.destroy({ children: true }));
        this.body.addChild(this.tabs());
        const pages = Math.ceil(this.items.length / PER_PAGE);
        this.page = Math.min(this.page, pages - 1);
        this.items.slice(this.page * PER_PAGE, (this.page + 1) * PER_PAGE).forEach((item, i) => {
            const card = this.card(item);
            card.position.set(((i % 3) - 1) * (LOOK_CARD.width + LOOK_CARD.gap), FIRST_ROW_Y + Math.floor(i / 3) * (LOOK_CARD.height + LOOK_CARD.gap));
            this.body.addChild(card);
        });
        if (pages <= 1 || this.forcedItem) return;
        const y = BLOCK.top + BLOCK.height - 44;
        const label = UiKit.text('wardrobe', 'page', { page: this.page + 1, pages }, { fontSize: 28, strokeThickness: 6 });
        label.anchor.set(0.5);
        label.y = y;
        this.body.addChild(label, this.arrow('arrowLeft', -150, y, -1, pages), this.arrow('arrowRight', 150, y, 1, pages));
    }

    /** The tabs over the content block (TabBar), each with its picture; while a hat is forced they don't switch. */
    private tabs(): PIXI.Container {
        for (const [kind] of TABS) if (DigProgress.freeLookBadge(kind)) GameAnalytics.giftBadgeShown(kind);
        const block = tabbedBlock({
            width: BLOCK.width,
            height: BLOCK.height,
            tabWidth: BLOCK.tabWidth,
            tabHeight: BLOCK.tabHeight,
            tabs: TABS.map(([kind, label]) => ({
                id: kind,
                label: t(label),
                icon: () => tabArt(kind),
                badge: DigProgress.freeLookBadge(kind) ? t('free') : undefined,
            })),
            active: this.tab,
            onSelect: (id) => {
                if (this.forcedItem) return;
                this.tab = id as LookKind;
                GameAnalytics.tabOpened('wardrobe', id);
                DigAudio.play('tab');
                this.page = 0;
                this.refresh();
            },
        });
        block.y = BLOCK.top;
        return block;
    }

    private arrow(id: string, x: number, y: number, step: number, pages: number): PIXI.Container {
        const arrow = UiKit.sprite('wardrobe', id);
        // (Its touch area much bigger than it: a thumb's.)
        const height = Math.max(arrow.height, 1);
        arrow.hitArea = new PIXI.Rectangle(-height, -height * 0.7, height * 2, height * 1.4);
        arrow.scale.set(58 / height);
        arrow.position.set(x, y);
        this.tappable(arrow, () => {
            this.page = (this.page + step + pages) % pages;
            DigAudio.play('click');
            this.refresh();
        });
        return arrow;
    }

    private worn(item: WardrobeItem): boolean {
        const look = DigProgress.look;
        return this.tab === 'colors' ? look.color === item.id : this.tab === 'faces' ? look.face === item.id : look.hat === item.id;
    }

    private card(item: WardrobeItem): PIXI.Container {
        const worn = this.worn(item);
        const owned = DigProgress.ownsLook(this.tab, item);
        const video = !!item.video && !item.free && PlatformHandler.ENABLE_VIDEO_ADS;
        const card = lookCard({
            art: lookArt(this.tab, item, ART),
            name: item.name ? names.look(item.name).toUpperCase() : undefined,
            worn,
            owned,
            affordable: !item.unlock && (!!item.free || !!item.video || DigProgress.money >= item.price),
            price: item.price,
            free: item.free || (!!item.video && !video),
            video,
            locked: !owned && item.unlock ? t('crownLock', { count: crownGoal() }) : undefined,
        });
        // A gift on a return visit (freeLookBadge): the FREE tag, and it pulses.
        if (!owned && item.free && DigProgress.freeLookBadge(this.tab) && !this.forcedItem) {
            card.addChild(tagBadge(t('free'), LOOK_CARD.width / 2 - 34, -LOOK_CARD.height / 2 + 12));
            UiAnim.pulse(card, 0.05, 0.6);
        }
        if (this.forcedItem && item.id !== this.forcedItem) {
            card.alpha = 0.35;
            return card;
        }
        this.tappable(card, () => void this.choose(item, card));
        if (this.forcedItem) {
            UiAnim.pulse(card, 0.06, 0.5);
            card.addChild(this.pointingHand());
        }
        return card;
    }

    /** The handHud pointing hand tapping at the card's middle (same art as the HUD's). */
    private pointingHand(): PIXI.Container {
        const holder = new PIXI.Container();
        holder.eventMode = 'none';
        const hand = PIXI.Sprite.from('handHud');
        hand.width = hand.height = 80;
        hand.position.set(20 - 80 * 0.22, 10 - 80 * 0.16);
        holder.addChild(hand);
        gsap.to(holder, { y: 10, duration: 0.45, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        return holder;
    }

    private async choose(item: WardrobeItem, card: PIXI.Container): Promise<void> {
        if (this.watching || this.worn(item)) return;
        const kind = this.tab;
        const wasOwned = DigProgress.ownsLook(kind, item);
        const badged = DigProgress.freeLookBadge(kind);
        if (!wasOwned && item.video && !item.free) {
            // (A video's: watched, it's theirs and on.)
            this.watching = true;
            const watched = await watchRewardedVideo(`look ${item.id}`);
            this.watching = false;
            if (this.destroyed) return;
            if (!watched) {
                GameAnalytics.lookVideo(kind, item.id, 'no-video');
                this.say('NO VIDEO RIGHT NOW', 0xff9a8a);
                if (!card.destroyed) UiAnim.shake(card, 8, 0.35);
                return;
            }
            GameAnalytics.lookVideo(kind, item.id, 'unlocked');
            DigProgress.giveCosmetic({ who: 'miner', kind, item }, true);
        } else if (!DigProgress.wearLook(kind, item)) {
            this.say(item.unlock ? t('earnCrown', { count: crownGoal() }) : t('notEnoughCash'), 0xff8a7a);
            DigAudio.play('error');
            UiAnim.shake(card, 8, 0.35);
            return;
        } else if (wasOwned) {
            GameAnalytics.lookEquipped(kind, item.id);
        } else {
            GameAnalytics.lookBought(kind, item.id);
            if (item.free) GameAnalytics.giftClaimed(kind, badged);
        }
        if (wasOwned) {
            DigAudio.play('item');
        } else {
            this.say(t('lookBought', { name: (item.name ? names.look(item.name) : t('newLook')).toUpperCase() }), 0x9cff9c);
            DigAudio.play('buyCash');
            DigAudio.play('buyStar');
        }
        this.onWear();
        this.refresh();
    }

    private tappable(target: PIXI.Container, action: () => void): void {
        target.eventMode = 'static';
        target.cursor = 'pointer';
        // Taps on the panel must not also start the movement joystick underneath.
        target.on('pointerdown', (event: PIXI.FederatedPointerEvent) => event.stopPropagation());
        target.on('pointertap', (event: PIXI.FederatedPointerEvent) => {
            event.stopPropagation();
            action();
        });
    }
}
