// HubShop.ts
//
// Lava's stands (the character package's StandShop: the pads, the floating items, the tags, buying). The shop, out on
// the floor (no shop screen): stands, each a glowing pad with a cosmetic floating over it and its price
// under that. Stand on the pad: the HUD's button buys it (coins or gems), or plays an ad for it (the ad stands), or wears
// it if it's yours. Two kinds of stand:
//  - cycling: a pool of items (the tops, say); it shows the first you don't have, and once that's bought the next turns up
//    (each a little dearer); none left: the stand stands empty.
//  - one-off: one item, always there; yours, its button wears it.
// In the hub: the cosmetics in the front's left part (cheap nearest the middle, ads among them), the hats down the shop
// hall (the real hat models, two rows, dearer and dearer: coins, then gems for the best along the back). On the course:
// two stands on every safe room's landing (addCourseStands): one for coins, one for an ad, from the items the hub's
// stands don't have (the hub keeps few: the rest are found along the way), picked at random again each time you walk
// into that room (rerollCourse): always something new to get. Prices are
// the game's own (priceOf, given to the wardrobe): the catalog's are left alone. Owning anything shows the wardrobe (the
// host's job).

import * as THREE from 'three';
import type { Cosmetic } from '../../character/customization/catalog';
import type { Wardrobe } from '../../character/customization/Wardrobe';
import type { Economy } from '../../character/economy/Economy';
import { STAND_COLORS, STAND_DEFAULTS, StandShop, roundRect, type DrawIcon, type Stand, type StandDef, type StandPay,
    type StandPrompt, type StandRarity } from '../../character/customization/StandShop';
import { HUB } from './House';

export { roundRect, type DrawIcon, type StandPay, type StandPrompt };
export type Rarity = StandRarity;
export const RARITY_COLORS = STAND_COLORS;

/** The hats down the shop hall, cheapest first: [the hat (the block pack's), price, paid in]. The first hat's free. */
const HATS: readonly [string, number, StandPay][] = [
    ['Green_Hat', 150, 'coins'], ['Cashier_Hat', 250, 'coins'], ['Chef_Hat', 350, 'coins'], ['Hard_Hat', 500, 'coins'],
    ['Boxing_Hat', 650, 'coins'], ['Cowboy_Hat', 800, 'coins'], ['Police_Hat', 1000, 'coins'], ['Fireman_Hat', 1200, 'coins'],
    ['Millitary_Hat', 1500, 'coins'], ['Mining_Helmet', 1800, 'coins'], ['Santa_Hat', 2200, 'coins'], ['Mexican_Hat', 2600, 'coins'],
    ['Pirate_Hat', 3000, 'coins'], ['Jester_Hat', 10, 'gems'], ['Armor_Hat', 15, 'gems'], ['Warrior_Hat', 25, 'gems'],
    ['Viking_Hat', 40, 'gems'], ['Crown', 60, 'gems'],
];

/**
 * Tunables: how near a pad counts as on it; the floating item's height (its middle), the tag's (under it, over your
 * head), the bob; the hats' rows (z) and spacing; sizes; the course stands' coin price (from, more each safe room).
 */
export const HUB_SHOP = {
    ...STAND_DEFAULTS, reach: 0.95, itemHeight: 3.2, tagHeight: 2.2, bob: 0.08, spin: 1.2, hatSize: 0.85, cardSize: 1.2,
    hatRows: [-39.8, -44.2], hatFrom: -52, hatGap: 3.6, coursePrice: [90, 30],
};

export class HubShop extends StandShop {
    /** The items the course's stands take turns with (none of the hub's). */
    private readonly coursePool: Cosmetic[];
    private readonly courseWings = new Set<number>();
    /** Each safe room's offer now (by wing): its coins item and its ad item (rerollCourse picks them again). */
    private readonly offers = new Map<number, { coins?: Cosmetic; ad?: Cosmetic }>();

    public constructor(wardrobe: Wardrobe, economy: Economy, drawIcon: DrawIcon, report: (error: unknown) => void) {
        super(wardrobe, economy, drawIcon, report, HUB_SHOP);
        this.view.name = 'HubShop';
        const used = new Set<Cosmetic>();
        for (const def of this.hubStands(used)) this.add(def);
        // (The course's: everything else with a picture that can be had both ways (coins or an ad).)
        this.coursePool = wardrobe.items.filter(item => !used.has(item) && !item.free && !item.hidden && (item.rewarded || item.price !== undefined)
            && item.section !== 'hats' && (!!item.thumbnail || !!item.thumbnailsByBody || !!item.aura));
    }

    /** A safe room's stands (once): at `spots` (world: coins, then an ad), for wing `wing`, the `nth` safe room (1 on). */
    public addCourseStands(wing: number, nth: number, spots: readonly THREE.Vector3[]): void {
        if (this.courseWings.has(wing) || !this.coursePool.length) return;
        this.courseWings.add(wing);
        const [coinsAt, adAt] = spots;
        const price = HUB_SHOP.coursePrice[0] + HUB_SHOP.coursePrice[1] * Math.min(nth, 10);
        this.offers.set(wing, {});
        this.rerollCourse(wing);
        // (What it shows: its offer; bought, it stays (wear it there) till the next visit picks again.)
        const pick = (pay: 'coins' | 'ad') => () => this.offers.get(wing)?.[pay];
        if (coinsAt) this.add({ at: coinsAt, pay: 'coins', rarity: 'rare', pick: pick('coins'), price: () => price });
        if (adAt) this.add({ at: adAt, pay: 'ad', rarity: 'ad', pick: pick('ad'), price: () => 0 });
    }

    /** Into safe room `wing`: its stands pick again, at random, from what you don't have and isn't on another stand. */
    public rerollCourse(wing: number): void {
        const offer = this.offers.get(wing);
        if (!offer) return;
        const shown = new Set(this.stands.map(stand => stand.item).filter(item => item !== offer.coins && item !== offer.ad));
        const left = this.coursePool.filter(item => !this.wardrobe.owns(item) && !shown.has(item));
        const take = (list: Cosmetic[]) => list.length ? list[Math.floor(Math.random() * list.length)] : undefined;
        offer.coins = take(left.filter(item => item.price !== undefined));
        offer.ad = take(left.filter(item => item !== offer.coins && !!item.rewarded));
    }

    /** The hub's: the cosmetics in the front's left part, the hats down the shop hall. `used`: their items, filled in. */
    private hubStands(used: Set<Cosmetic>): StandDef[] {
        const items = this.wardrobe.items, pack = this.wardrobe.pack.id;
        const find = (id: string) => items.find(item => item.id === id);
        /** For sale that way: never a free one; an ad's with an ad, a paid one's with a price. */
        const sellable = (item: Cosmetic, pay: StandPay) => !item.free && !item.hidden && (pay === 'ad' ? !!item.rewarded : item.price !== undefined);
        const forSale = (key: string) => items.filter(item => item.id.startsWith(`${pack}:${key}:`));
        const even = <T>(list: T[]) => list.filter((_item, i) => i % 2 === 0);
        const defs: StandDef[] = [];
        const at = (x: number, z: number) => new THREE.Vector3(x, HUB.top, z);
        /** A cycling stand (price: from `base`, `step` more for each of its pool owned). */
        const cycling = (x: number, z: number, pay: StandPay, rarity: Rarity, list: Cosmetic[], base = 0, step = 0) => {
            const pool = list.filter(item => sellable(item, pay));
            if (!pool.length) return;
            for (const item of pool) used.add(item);
            defs.push({ at: at(x, z), pay, rarity, pick: () => pool.find(item => !this.wardrobe.owns(item)),
                price: () => base + step * pool.filter(item => this.wardrobe.owns(item)).length });
        };
        /** A one-off stand. */
        const single = (x: number, z: number, pay: StandPay, rarity: Rarity, id: string, price: number) => {
            const item = find(id);
            if (!item || !sellable(item, pay)) return;
            used.add(item);
            defs.push({ at: at(x, z), pay, rarity, pick: () => item, price: () => price });
        };
        // (Two rows, 6 m apart (the floating cards never crowd each other); the cheap ones nearest the middle.)
        const tops = forSale('topDesign'), shoes = forSale('shoeDesign'), pants = forSale('pantsDesign'), faces = forSale('expression');
        cycling(-13, -4.5, 'coins', 'common', even(tops), 40, 40);
        cycling(-19, -4.5, 'coins', 'common', even(pants), 60, 50);
        cycling(-25, -4.5, 'ad', 'ad', items.filter(item => !!item.aura));
        cycling(-31, -4.5, 'coins', 'common', even(shoes), 80, 60);
        cycling(-37, -4.5, 'coins', 'common', even(faces), 100, 60);
        // (One row only: the rest (the other tops, the glasses, the watch, the hair...) are found on the way, in the safe
        // rooms' stands.)
        // (The hats: the cheaper row nearer, the dearest along the back wall.)
        const hats = HATS.filter(([hat]) => find(`${pack}:hat:${hat}`));
        const perRow = Math.ceil(hats.length / 2);
        hats.forEach(([hat, price, pay], i) => single(HUB_SHOP.hatFrom + (i % perRow) * HUB_SHOP.hatGap,
            HUB_SHOP.hatRows[Math.floor(i / perRow)], pay, pay === 'gems' ? (i >= hats.length - 2 ? 'legendary' : 'epic') : i < 6 ? 'common' : 'rare',
            `${pack}:hat:${hat}`, price));
        return defs;
    }

}
