// HubShop.ts
//
// The shop, out on the floor (no shop screen): stands, each a glowing pad with a cosmetic floating over it and its price
// under that. Stand on the pad: the HUD's button buys it (coins or gems), or plays an ad for it (the ad stands), or wears
// it if it's yours. Two kinds of stand:
//  - cycling: a pool of items (the tops, say); it shows the first you don't have, and once that's bought the next turns up
//    (each a little dearer); none left: the stand stands empty.
//  - one-off: one item, always there; yours, its button wears it.
// In the hub: the cosmetics in the front's left part (cheap nearest the middle, ads among them), the hats down the shop
// hall (the real hat models, two rows, dearer and dearer: coins, then gems for the best along the back). On the course:
// two stands on every safe room's landing (addCourseStands): one for coins, one for an ad, from the items the hub's
// stands don't have, a different pair in each room (the ad ones turn over each day): always something to get. Prices are
// the game's own (priceOf, given to the wardrobe): the catalog's are left alone. Owning anything shows the wardrobe (the
// host's job).

import * as THREE from 'three';
import { cosmeticThumbnail, type Cosmetic } from '../../character/customization/catalog';
import { thumbnailUrl } from '../../character/customization/assets';
import type { Wardrobe } from '../../character/customization/Wardrobe';
import type { Economy } from '../../character/economy/Economy';
import { disposeObject, loader } from '../../character/packs/runtime';
import { HUB } from './House';

const hatUrls = import.meta.glob<string>('../../character/packs/block/assets/hats/*.glb', { query: '?url', import: 'default' });

export type StandPay = 'coins' | 'gems' | 'ad';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'ad';
export const RARITY_COLORS: Record<Rarity, string> = {
    common: '#7fd0ff', rare: '#3a86ff', epic: '#a35cff', legendary: '#ffb400', ad: '#ff5fa2',
};

/** A stand: where (world, on the floor), how it's paid, what it shows now, its price now. */
interface StandDef { at: THREE.Vector3; pay: StandPay; rarity: Rarity; pick(): Cosmetic | undefined; price(): number }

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
    reach: 0.95, itemHeight: 3.2, tagHeight: 2.2, bob: 0.08, spin: 1.2, hatSize: 0.85, cardSize: 1.2,
    hatRows: [-39.8, -44.2], hatFrom: -52, hatGap: 3.6, coursePrice: [90, 30],
};

/** What the stand you're on offers (the HUD's button). */
export interface StandPrompt {
    item: Cosmetic;
    action: 'buy' | 'ad' | 'equip' | 'wearing';
    pay: StandPay;
    price: number;
    affordable: boolean;
}

interface Stand {
    def: StandDef;
    view: THREE.Group;
    pad: THREE.Mesh;
    beam: THREE.Mesh;
    holder: THREE.Group;
    tag: THREE.Sprite;
    tagCanvas: HTMLCanvasElement;
    item?: Cosmetic;
    /** The item its display was built for (and the look's body, for the cards that differ by body). */
    shown?: string;
    /** Its tag's state, last drawn. */
    state: string;
    token: number;
    phase: number;
}

/** Draws an atlas icon (the HUD's) into a canvas (the price tags'). */
export type DrawIcon = (context: CanvasRenderingContext2D, name: string, x: number, y: number, size: number) => void;

export class HubShop {
    public readonly view = new THREE.Group();
    /** The stand you're on (undefined: none, or it's empty). */
    public active?: StandPrompt;
    /** The stand you're on changed (a sound, say). */
    public onEnter?: () => void;
    /** Beams of light up from the pads (a debug switch). */
    public beams = true;
    private readonly stands: Stand[] = [];
    private readonly hats = new Map<string, Promise<THREE.Object3D>>();
    /** The items the course's stands take turns with (none of the hub's). */
    private readonly coursePool: Cosmetic[];
    private readonly courseWings = new Set<number>();
    private on?: Stand;
    private disposed = false;

    public constructor(private readonly wardrobe: Wardrobe, private readonly economy: Economy, private readonly drawIcon: DrawIcon,
        private readonly report: (error: unknown) => void) {
        this.view.name = 'HubShop';
        const used = new Set<Cosmetic>();
        for (const def of this.hubStands(used)) this.add(def);
        // (The course's: everything else with a picture that can be had both ways (coins or an ad).)
        this.coursePool = wardrobe.items.filter(item => !used.has(item) && !item.free && !item.hidden && item.rewarded
            && item.price !== undefined && item.section !== 'hats' && (!!item.thumbnail || !!item.thumbnailsByBody || !!item.aura));
    }

    /** A safe room's stands (once): at `spots` (world: coins, then an ad), for wing `wing`, the `nth` safe room (1 on). */
    public addCourseStands(wing: number, nth: number, spots: readonly THREE.Vector3[]): void {
        if (this.courseWings.has(wing) || !this.coursePool.length) return;
        this.courseWings.add(wing);
        const day = Math.floor(Date.now() / 86400000);
        /** The `from`-th (round) of the pool not owned and not on another stand. */
        const picker = (from: number, self: () => Stand | undefined) => () => {
            const free = this.coursePool.filter(item => !this.wardrobe.owns(item) && !this.stands.some(other => other !== self() && other.item === item));
            return free.length ? free[from % free.length] : undefined;
        };
        const [coinsAt, adAt] = spots;
        const price = HUB_SHOP.coursePrice[0] + HUB_SHOP.coursePrice[1] * Math.min(nth, 10);
        if (coinsAt) {
            let stand: Stand | undefined = undefined;
            stand = this.add({ at: coinsAt, pay: 'coins', rarity: 'rare', pick: picker(nth * 2, () => stand), price: () => price });
        }
        if (adAt) {
            let stand: Stand | undefined = undefined;
            stand = this.add({ at: adAt, pay: 'ad', rarity: 'ad', pick: picker(nth * 2 + 1 + day, () => stand), price: () => 0 });
        }
    }

    /** The price here of an item a stand shows (for the wardrobe's purchase); undefined: none shows it. */
    public priceOf(item: Cosmetic): { currency: string; amount: number } | undefined {
        const stand = this.stands.find(stand => stand.item === item && stand.def.pay !== 'ad');
        return stand ? { currency: stand.def.pay, amount: stand.def.price() } : undefined;
    }
    /** A stand shows it now. */
    public showing(item: Cosmetic): boolean { return this.stands.some(stand => stand.item === item); }
    /** Anything bought here (or anywhere: not free) is owned: the wardrobe's worth showing. */
    public get ownsAny(): boolean { return this.wardrobe.items.some(item => !item.free && this.wardrobe.owns(item)); }

    /** The stand you're on: buys, plays the ad, or wears it. 'poor': not enough to buy it (show the shop). */
    public async act(): Promise<'done' | 'cancelled' | 'poor' | 'busy'> {
        const prompt = this.active;
        if (!prompt || prompt.action === 'wearing') return 'cancelled';
        if (this.wardrobe.busy) return 'busy';
        if (prompt.action === 'equip') { await this.wardrobe.equip(prompt.item); return 'done'; }
        if (prompt.action === 'buy' && !prompt.affordable) return 'poor';
        const done = await this.wardrobe.acquire(prompt.item, prompt.action === 'ad' ? 'rewarded' : 'currency');
        return done ? 'done' : 'cancelled';
    }

    /** Each frame: what's on the stands, which you're on, the floating. `feet`: the player's. */
    public update(delta: number, feet: THREE.Vector3, enabled: boolean): void {
        const body = this.wardrobe.snapshot().look.body;
        let on: Stand | undefined;
        for (const stand of this.stands) {
            this.refresh(stand, body);
            stand.phase += delta;
            stand.holder.position.y = HUB_SHOP.itemHeight + Math.sin(stand.phase * 2) * HUB_SHOP.bob;
            stand.holder.rotation.y += delta * HUB_SHOP.spin;
            stand.beam.visible = this.beams && !!stand.item;
            const at = stand.def.at;
            if (enabled && stand.item && Math.hypot(feet.x - at.x, feet.z - at.z) < HUB_SHOP.reach && Math.abs(feet.y - at.y) < 0.7) on = stand;
        }
        if (on !== this.on) {
            this.on = on;
            if (on) this.onEnter?.();
        }
        this.active = on ? this.prompt(on) : undefined;
    }

    public dispose(): void {
        this.disposed = true;
        for (const stand of this.stands) (stand.tag.material.map as THREE.Texture | null)?.dispose();
        disposeObject(this.view);
        this.view.removeFromParent();
    }

    // ---- the stands ----

    /** The hub's: the cosmetics in the front's left part, the hats down the shop hall. `used`: their items, filled in. */
    private hubStands(used: Set<Cosmetic>): StandDef[] {
        const items = this.wardrobe.items, pack = this.wardrobe.pack.id;
        const find = (id: string) => items.find(item => item.id === id);
        /** For sale that way: never a free one; an ad's with an ad, a paid one's with a price. */
        const sellable = (item: Cosmetic, pay: StandPay) => !item.free && !item.hidden && (pay === 'ad' ? !!item.rewarded : item.price !== undefined);
        const forSale = (key: string) => items.filter(item => item.id.startsWith(`${pack}:${key}:`));
        const even = <T>(list: T[]) => list.filter((_item, i) => i % 2 === 0);
        const odd = <T>(list: T[]) => list.filter((_item, i) => i % 2 === 1);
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
        cycling(-16, -11, 'ad', 'ad', odd(tops));
        single(-22, -11, 'coins', 'rare', `${pack}:glasses:shades`, 300);
        single(-28, -11, 'coins', 'epic', `${pack}:watch:digital`, 500);
        cycling(-34, -11, 'ad', 'ad', forSale('hairPreset'));
        // (The hats: the cheaper row nearer, the dearest along the back wall.)
        const hats = HATS.filter(([hat]) => find(`${pack}:hat:${hat}`));
        const perRow = Math.ceil(hats.length / 2);
        hats.forEach(([hat, price, pay], i) => single(HUB_SHOP.hatFrom + (i % perRow) * HUB_SHOP.hatGap,
            HUB_SHOP.hatRows[Math.floor(i / perRow)], pay, pay === 'gems' ? (i >= hats.length - 2 ? 'legendary' : 'epic') : i < 6 ? 'common' : 'rare',
            `${pack}:hat:${hat}`, price));
        return defs;
    }

    private add(def: StandDef): Stand {
        const color = new THREE.Color(RARITY_COLORS[def.rarity]);
        const view = new THREE.Group();
        view.position.copy(def.at);
        // (The pad: its top 0.08 over the floor (never in the floor's face).)
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.08, 36),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.6 }));
        pad.position.y = 0.04;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 3.9, 24, 1, true), new THREE.MeshBasicMaterial({
            color, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        beam.position.y = 2.03;
        const holder = new THREE.Group();
        const tagCanvas = document.createElement('canvas');
        tagCanvas.width = 256;
        tagCanvas.height = 80;
        const texture = new THREE.CanvasTexture(tagCanvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        tag.scale.set(1.4, 0.44, 1);
        tag.position.y = HUB_SHOP.tagHeight;
        view.add(pad, beam, holder, tag);
        this.view.add(view);
        const stand: Stand = { def, view, pad, beam, holder, tag, tagCanvas, state: '', token: 0, phase: this.stands.length * 0.7 };
        this.stands.push(stand);
        return stand;
    }

    private prompt(stand: Stand): StandPrompt {
        const item = stand.item!;
        const price = stand.def.price();
        const pay = stand.def.pay;
        const affordable = pay === 'ad' || this.economy.balance(pay) >= price;
        const action = this.wardrobe.owns(item) ? (this.wardrobe.wearing(item) ? 'wearing' : 'equip') : pay === 'ad' ? 'ad' : 'buy';
        return { item, action, pay, price, affordable };
    }

    /** Its display and tag, redrawn only when what they show has changed. */
    private refresh(stand: Stand, body: string | undefined): void {
        const item = stand.def.pick();
        stand.item = item;
        const shown = item ? `${item.id}|${item.thumbnailsByBody ? body : ''}` : '';
        if (shown !== stand.shown) {
            stand.shown = shown;
            void this.display(stand, item, body).catch(this.report);
        }
        const prompt = item ? this.prompt(stand) : undefined;
        const state = prompt ? `${prompt.action}|${prompt.price}|${prompt.affordable}` : 'empty';
        if (state === stand.state) return;
        stand.state = state;
        stand.tag.visible = !!prompt;
        (stand.pad.material as THREE.MeshStandardMaterial).emissiveIntensity = prompt ? 0.45 : 0.05;
        if (prompt) this.drawTag(stand, prompt);
    }

    private async display(stand: Stand, item: Cosmetic | undefined, body: string | undefined): Promise<void> {
        const token = ++stand.token;
        let view: THREE.Object3D | undefined;
        if (item?.section === 'hats') view = await this.hatModel(item.look.hat);
        else if (item) view = await this.card(item, body, RARITY_COLORS[stand.def.rarity]);
        if (this.disposed || token !== stand.token) { if (view?.userData.card) disposeObject(view); return; }
        for (const child of [...stand.holder.children]) {
            child.removeFromParent();
            // (The hats' copies share their source's geometry: only the cards are this stand's own.)
            if (child.userData.card) disposeObject(child);
        }
        if (view) stand.holder.add(view);
    }

    /** A hat (the block pack's model), HUB_SHOP.hatSize across, centred. */
    private async hatModel(name: string | undefined): Promise<THREE.Object3D | undefined> {
        const url = name && hatUrls[`../../character/packs/block/assets/hats/${name}.glb`];
        if (!url || !name) return undefined;
        let source = this.hats.get(name);
        if (!source) {
            source = url().then(async href => {
                const model = (await loader.loadAsync(href)).scene;
                const box = new THREE.Box3().setFromObject(model);
                const size = box.getSize(new THREE.Vector3());
                const centre = box.getCenter(new THREE.Vector3());
                const scale = HUB_SHOP.hatSize / Math.max(size.x, size.y, size.z);
                const holder = new THREE.Group();
                model.scale.multiplyScalar(scale);
                model.position.sub(centre.multiplyScalar(scale));
                holder.add(model);
                return holder;
            });
            this.hats.set(name, source);
        }
        return (await source).clone(true);
    }

    /** A card floating face on (a sprite): the item's picture (its thumbnail, an aura's colours, a swatch) in a frame. */
    private async card(item: Cosmetic, body: string | undefined, rim: string): Promise<THREE.Object3D> {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const context = canvas.getContext('2d')!;
        roundRect(context, 6, 6, 244, 244, 40);
        context.fillStyle = rim;
        context.fill();
        roundRect(context, 20, 20, 216, 216, 30);
        context.fillStyle = '#fff8ec';
        context.fill();
        const key = cosmeticThumbnail(item, body);
        const url = key ? thumbnailUrl(key) : undefined;
        if (url) {
            const image = await loadImage(url);
            const fit = 196 / Math.max(image.width, image.height);
            context.drawImage(image, 128 - image.width * fit / 2, 128 - image.height * fit / 2, image.width * fit, image.height * fit);
        } else {
            const colors = item.colors ?? [item.color ?? rim];
            colors.forEach((color, i) => {
                context.beginPath();
                context.arc(128, 128, 84 - i * (60 / colors.length), 0, Math.PI * 2);
                context.fillStyle = color;
                context.fill();
            });
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        sprite.scale.setScalar(HUB_SHOP.cardSize);
        sprite.userData.card = true;
        return sprite;
    }

    /** The tag: the price (its currency's icon), an ad's FREE, OWNED, WEARING. */
    private drawTag(stand: Stand, prompt: StandPrompt): void {
        const canvas = stand.tagCanvas;
        const context = canvas.getContext('2d')!;
        context.clearRect(0, 0, canvas.width, canvas.height);
        const fill = prompt.action === 'wearing' ? '#2ec27e' : prompt.action === 'equip' ? '#3a86ff' : prompt.pay === 'ad' ? '#ff5fa2' : '#1f1a2e';
        roundRect(context, 4, 4, 248, 72, 34);
        context.fillStyle = fill;
        context.fill();
        context.lineWidth = 5;
        context.strokeStyle = 'rgba(255,255,255,0.85)';
        context.stroke();
        const icon = prompt.action === 'wearing' || prompt.action === 'equip' ? undefined
            : prompt.pay === 'ad' ? 'ItemIcon_Video' : prompt.pay === 'gems' ? 'Economy_Gem' : 'Economy_Coin';
        const text = prompt.action === 'wearing' ? 'WEARING' : prompt.action === 'equip' ? 'OWNED' : prompt.pay === 'ad' ? 'FREE' : `${prompt.price}`;
        context.font = '800 44px CharacterWardrobe, Arial Black, sans-serif';
        context.textBaseline = 'middle';
        const width = context.measureText(text).width + (icon ? 58 : 0);
        let x = 128 - width / 2;
        if (icon) { this.drawIcon(context, icon, x, 14, 52); x += 58; }
        context.fillStyle = prompt.affordable ? '#ffffff' : '#ff8a8a';
        context.fillText(text, x, 42);
        (stand.tag.material.map as THREE.Texture).needsUpdate = true;
    }
}

export function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.arcTo(x + width, y, x + width, y + height, radius);
    context.arcTo(x + width, y + height, x, y + height, radius);
    context.arcTo(x, y + height, x, y, radius);
    context.arcTo(x, y, x + width, y, radius);
    context.closePath();
}

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(url: string): Promise<HTMLImageElement> {
    let image = images.get(url);
    if (!image) {
        image = new Promise((resolve, reject) => {
            const element = new Image();
            element.onload = () => resolve(element);
            element.onerror = () => reject(new Error(`Could not load ${url}`));
            element.src = url;
        });
        images.set(url, image);
    }
    return image;
}
