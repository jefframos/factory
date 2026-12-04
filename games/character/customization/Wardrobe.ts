import type { CharacterLook, CharacterPack } from '../packs/types';
import { validateLook } from '../packs/runtime';
import { catalogFor, defaults, type AuraId, type Cosmetic } from './catalog';
import { bodyChange } from '../packs/block/defaults';

export interface WardrobeSave {
    version: 1;
    pack: string;
    owned: string[];
    look: CharacterLook;
    aura: AuraId;
}
export type Acquisition = 'currency' | 'rewarded';
export interface WardrobeHost {
    /** Host must grant ownership authoritatively and persist the purchase/ad receipt before returning granted. */
    acquire(item: Cosmetic, method: Acquisition): Promise<'granted' | 'cancelled'>;
    save(state: WardrobeSave): Promise<void>;
    changed(state: WardrobeSave): Promise<void>;
    report(error: unknown): void;
}

/** Inventory and equipped appearance, independent of the popup, currency, SDKs and storage backend. */
export class Wardrobe {
    public readonly items: readonly Cosmetic[];
    private state: WardrobeSave;
    public busy = false;

    public constructor(public readonly pack: CharacterPack, public readonly host: WardrobeHost, saved?: WardrobeSave) {
        this.items = catalogFor(pack);
        const free = this.items.filter((item) => item.free).map((item) => item.id);
        this.state = { version: 1, pack: pack.id, look: defaults(pack), owned: free, aura: 'none' };
        if (saved) {
            if (saved.version !== 1 || saved.pack !== pack.id || !Array.isArray(saved.owned)
                || !saved.owned.every((id) => typeof id === 'string' && this.items.some((item) => item.id === id))
                || !this.items.some((item) => item.aura === saved.aura)) throw new Error('Unsupported or invalid wardrobe save');
            const look = { ...defaults(pack), ...saved.look };
            if (pack.id === 'block' && saved.look.hairColorTip === undefined) look.hairColorTip = look.hairColor;
            // Migrate the original library's default eyeline; custom face fitting stays unchanged.
            if (pack.id === 'block' && look.eyeHeight === '0.055') look.eyeHeight = '0.035';
            validateLook(pack.fields, look);
            const owned = [...new Set([...free, ...saved.owned])];
            for (const [key, value] of Object.entries(look)) {
                if (defaults(pack)[key] !== value && !this.items.some((item) => owned.includes(item.id)
                    && [item.look, ...item.variations?.map((variation) => variation.look) ?? []].some((look) => look[key] === value
                        || (key === 'hairColorTip' && saved.look.hairColorTip === undefined && look.hairColor === value)))) {
                    throw new Error(`Saved cosmetic is not owned: ${key}`);
                }
            }
            if (!this.items.some((item) => owned.includes(item.id) && item.aura === saved.aura)) throw new Error('Saved aura is not owned');
            this.state = { ...saved, look, owned };
        }
    }

    public snapshot(): WardrobeSave { return structuredClone(this.state); }
    public owns(item: Cosmetic): boolean { return this.state.owned.includes(item.id); }
    public wearing(item: Cosmetic): boolean {
        return item.aura !== undefined ? this.state.aura === item.aura
            : [item.look, ...item.variations?.map((variation) => variation.look) ?? []]
                .some((look) => Object.entries(look).every(([key, value]) => this.state.look[key] === value));
    }
    public preview(item: Cosmetic, variation?: number): WardrobeSave {
        const look = variation === undefined ? item.look : item.variations?.[variation]?.look;
        if (!look) throw new Error('Unknown clothing variation');
        const body = this.pack.id === 'block' && look.body ? bodyChange(this.state.look, look.body) : {};
        return { ...this.snapshot(), look: { ...this.state.look, ...body, ...look }, aura: item.aura ?? this.state.aura };
    }

    public async equip(item: Cosmetic, variation?: number): Promise<void> {
        if (this.busy) throw new Error('Wait for the current wardrobe operation');
        if (!this.items.includes(item) || !this.owns(item)) throw new Error('Unlock this cosmetic before equipping it');
        const next = this.preview(item, variation);
        this.busy = true;
        try {
            await this.host.save(next);
            this.state = next;
            await this.host.changed(this.snapshot());
        } finally { this.busy = false; }
    }

    /** Debug/account reset: keep purchases, replace only the equipped appearance. */
    public async resetAppearance(): Promise<void> {
        if (this.busy) throw new Error('Wait for the current wardrobe operation');
        const next = { ...this.snapshot(), look: defaults(this.pack), aura: 'none' as const };
        this.busy = true;
        try {
            await this.host.save(next);
            this.state = next;
            await this.host.changed(this.snapshot());
        } finally { this.busy = false; }
    }

    public async acquire(item: Cosmetic, method: Acquisition, variation?: number): Promise<boolean> {
        if (this.busy) throw new Error('Wait for the current wardrobe operation');
        if (!this.items.includes(item)) throw new Error('Unknown cosmetic');
        if (this.owns(item)) { await this.equip(item, variation); return true; }
        if ((method === 'currency' && item.price === undefined) || (method === 'rewarded' && !item.rewarded)) {
            throw new Error('This acquisition method is unavailable');
        }
        const next = this.preview(item, variation);
        this.busy = true;
        try {
            if (await this.host.acquire(item, method) !== 'granted') return false;
            next.owned.push(item.id);
            await this.host.save(next);
            this.state = next;
            await this.host.changed(this.snapshot());
            return true;
        } finally { this.busy = false; }
    }
}
