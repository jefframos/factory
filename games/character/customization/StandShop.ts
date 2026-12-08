// StandShop.ts: a shop out on the floor (no shop screen), for any game on the character package: stands, each a
// glowing pad with a cosmetic floating over it (a hat's model, else a card with its picture) and its price on a tag.
// Stand on the pad: the game's button buys it (coins or gems), plays an ad for it (an ad stand), or wears it if it's
// yours. A stand is a StandDef: where, how it's paid, which item it shows now (pick: a cycling stand shows the first of
// its pool you don't own), its price now. Lava's hub and eggs' shoe row are made of these. Prices are the game's own
// (priceOf: give it to the wardrobe, createCustomizationDemo's last argument).
//
// A game whose coins aren't the wardrobe economy's (eggs: the sanctuary's) gives `funds`: what it has, and a way to
// pay, called just before the purchase; it gets the refund back if the purchase doesn't go through.

import * as THREE from 'three';
import { cosmeticThumbnail, type Cosmetic } from './catalog';
import { thumbnailUrl } from './assets';
import type { Wardrobe } from './Wardrobe';
import type { Economy } from '../economy/Economy';
import { disposeObject, loader } from '../packs/runtime';

const hatUrls = import.meta.glob<string>('../packs/block/assets/hats/*.glb', { query: '?url', import: 'default' });

export type StandPay = 'coins' | 'gems' | 'ad';
export type StandRarity = 'common' | 'rare' | 'epic' | 'legendary' | 'ad';
export const STAND_COLORS: Record<StandRarity, string> = {
    common: '#7fd0ff', rare: '#3a86ff', epic: '#a35cff', legendary: '#ffb400', ad: '#ff5fa2',
};

/** A stand: where (world, on the floor), how it's paid, what it shows now, its price now. */
export interface StandDef { at: THREE.Vector3; pay: StandPay; rarity: StandRarity; pick(): Cosmetic | undefined; price(): number }

/** How near a pad counts as on it; the floating item's height, its tag's (under it), the bob and spin; sizes. */
export interface StandTunables { reach: number; itemHeight: number; tagHeight: number; bob: number; spin: number; hatSize: number; cardSize: number }
export const STAND_DEFAULTS: StandTunables = { reach: 0.95, itemHeight: 3.2, tagHeight: 2.2, bob: 0.08, spin: 1.2, hatSize: 0.85, cardSize: 1.2 };

/** The game's own money for the stands (see the top). */
export interface StandFunds {
    balance(pay: StandPay): number;
    /** Takes `price` (it's there: balance said so); returns how to give it back. */
    pay(pay: StandPay, price: number): Promise<() => void>;
}

/** What the stand you're on offers (the HUD's button). */
export interface StandPrompt {
    item: Cosmetic;
    action: 'buy' | 'ad' | 'equip' | 'wearing';
    pay: StandPay;
    price: number;
    affordable: boolean;
}

export interface Stand {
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

export class StandShop {
    public readonly view = new THREE.Group();
    /** The stand you're on (undefined: none, or it's empty). */
    public active?: StandPrompt;
    /** The stand you're on changed (a sound, say). */
    public onEnter?: () => void;
    /** Beams of light up from the pads (a debug switch). */
    public beams = true;
    protected readonly stands: Stand[] = [];
    private readonly hats = new Map<string, Promise<THREE.Object3D>>();
    private on?: Stand;
    private disposed = false;

    public constructor(protected readonly wardrobe: Wardrobe, protected readonly economy: Economy, private readonly drawIcon: DrawIcon,
        protected readonly report: (error: unknown) => void, protected readonly tune: StandTunables = STAND_DEFAULTS,
        private readonly funds?: StandFunds) {
        this.view.name = 'StandShop';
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
        if (prompt.action === 'buy' && this.funds) {
            // (The game's money pays: moved into the wardrobe's economy just for this purchase.)
            const refund = await this.funds.pay(prompt.pay, prompt.price);
            let done = false;
            try {
                await this.economy.earn({ currencies: { [prompt.pay]: prompt.price } });
                done = await this.wardrobe.acquire(prompt.item, 'currency');
            } finally {
                if (!done) refund();
            }
            return done ? 'done' : 'cancelled';
        }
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
            stand.holder.position.y = this.tune.itemHeight + Math.sin(stand.phase * 2) * this.tune.bob;
            stand.holder.rotation.y += delta * this.tune.spin;
            stand.beam.visible = this.beams && !!stand.item;
            const at = stand.def.at;
            if (enabled && stand.item && Math.hypot(feet.x - at.x, feet.z - at.z) < this.tune.reach && Math.abs(feet.y - at.y) < 0.7) on = stand;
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

    /** A cycling stand's pool: the items of a catalog key for sale that way (never a free one; an ad's with an ad, a
     *  paid one's with a price). `key`: the item ids' middle part (`<pack>:<key>:<id>`), e.g. 'shoeDesign'. */
    public forSale(key: string, pay: StandPay): Cosmetic[] {
        const pack = this.wardrobe.pack.id;
        return this.wardrobe.items.filter(item => item.id.startsWith(`${pack}:${key}:`) && !item.free && !item.hidden
            && (pay === 'ad' ? !!item.rewarded : item.price !== undefined));
    }

    public add(def: StandDef): Stand {
        const color = new THREE.Color(STAND_COLORS[def.rarity]);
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
        tag.position.y = this.tune.tagHeight;
        view.add(pad, beam, holder, tag);
        this.view.add(view);
        const stand: Stand = { def, view, pad, beam, holder, tag, tagCanvas, state: '', token: 0, phase: this.stands.length * 0.7 };
        this.stands.push(stand);
        return stand;
    }

    private balance(pay: StandPay): number { return this.funds ? this.funds.balance(pay) : this.economy.balance(pay); }

    private prompt(stand: Stand): StandPrompt {
        const item = stand.item!;
        const price = stand.def.price();
        const pay = stand.def.pay;
        const affordable = pay === 'ad' || this.balance(pay) >= price;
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
        else if (item) view = await this.card(item, body, STAND_COLORS[stand.def.rarity]);
        if (this.disposed || token !== stand.token) { if (view?.userData.card) disposeObject(view); return; }
        for (const child of [...stand.holder.children]) {
            child.removeFromParent();
            // (The hats' copies share their source's geometry: only the cards are this stand's own.)
            if (child.userData.card) disposeObject(child);
        }
        if (view) stand.holder.add(view);
    }

    /** A hat (the block pack's model), hatSize across, centred. */
    private async hatModel(name: string | undefined): Promise<THREE.Object3D | undefined> {
        const url = name && hatUrls[`../packs/block/assets/hats/${name}.glb`];
        if (!url || !name) return undefined;
        let source = this.hats.get(name);
        if (!source) {
            source = url().then(async href => {
                const model = (await loader.loadAsync(href)).scene;
                const box = new THREE.Box3().setFromObject(model);
                const size = box.getSize(new THREE.Vector3());
                const centre = box.getCenter(new THREE.Vector3());
                const scale = this.tune.hatSize / Math.max(size.x, size.y, size.z);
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
        sprite.scale.setScalar(this.tune.cardSize);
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
        const text = prompt.action === 'wearing' ? 'WEARING' : prompt.action === 'equip' ? 'OWNED' : prompt.pay === 'ad' ? 'FREE' : formatPrice(prompt.price);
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

/** 950, 12.5K, 3.2M: fits a tag. */
function formatPrice(n: number): string {
    if (n < 10000) return `${n}`;
    const [d, s] = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
    return `${Math.round(n / d * 10) / 10}${s}`;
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
