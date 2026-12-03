import type { CharacterPack } from '../packs/types';
import { defaults } from '../customization/catalog';
import { Wardrobe, type WardrobeSave } from '../customization/Wardrobe';
import { CustomizationPopup, type CustomizationTheme } from '../customization/Popup';

function readSave(raw: string): WardrobeSave {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
        || !('pack' in data) || typeof data.pack !== 'string'
        || !('owned' in data) || !Array.isArray(data.owned) || !data.owned.every((id): id is string => typeof id === 'string')
        || !('look' in data) || !data.look || typeof data.look !== 'object'
        || !('aura' in data) || (data.aura !== 'none' && data.aura !== 'sunset-trail' && data.aura !== 'ocean-trail'
            && data.aura !== 'sparkles' && data.aura !== 'embers')) throw new Error('Invalid saved demo wardrobe');
    const look: Record<string, string> = {};
    for (const [key, value] of Object.entries(data.look)) {
        if (typeof value !== 'string') throw new Error('Invalid saved appearance value');
        look[key] = value;
    }
    return { version: 1, pack: data.pack, owned: data.owned, look, aura: data.aura };
}

/** Explicit local-only demo integration; production games supply their own WardrobeHost. */
export function createCustomizationDemo(
    pack: CharacterPack, changed: (save: WardrobeSave) => Promise<void>, toggled: (open: boolean) => void,
    report: (error: unknown) => void, theme: Partial<CustomizationTheme>,
): CustomizationPopup {
    const key = `character.wardrobe.v1.${pack.id}`;
    const accountKey = 'character.wardrobe.demo-account.v1';
    const saved = localStorage.getItem(key);
    let coins = 2000;
    let grants: string[] = [];
    const account = localStorage.getItem(accountKey);
    if (account) {
        const data: unknown = JSON.parse(account);
        if (!data || typeof data !== 'object' || !('coins' in data) || typeof data.coins !== 'number'
            || !Number.isSafeInteger(data.coins) || data.coins < 0 || !('grants' in data) || !Array.isArray(data.grants)
            || !data.grants.every((id): id is string => typeof id === 'string')) throw new Error('Invalid demo account');
        coins = data.coins;
        grants = data.grants;
    }
    const host = {
        async acquire(item: Wardrobe['items'][number], method: 'currency' | 'rewarded'): Promise<'granted' | 'cancelled'> {
            if (grants.includes(item.id)) return 'granted';
            const price = item.price ?? 0;
            if (method === 'currency' && coins < price) throw new Error(`Not enough demo coins (${coins} available). Try the simulated reward ad.`);
            const approved = window.confirm(method === 'rewarded'
                ? `DEMO ONLY: simulate a completed rewarded ad to unlock ${item.label}? Cancel simulates an incomplete ad.`
                : `Buy ${item.label} for ${price} demo coins? Balance: ${coins}.`);
            if (!approved) return 'cancelled';
            const remaining = method === 'currency' ? coins - price : coins;
            const nextGrants = [...grants, item.id];
            localStorage.setItem(accountKey, JSON.stringify({ coins: remaining, grants: nextGrants }));
            coins = remaining;
            grants = nextGrants;
            return 'granted';
        },
        async save(state: WardrobeSave): Promise<void> { localStorage.setItem(key, JSON.stringify(state)); },
        changed, report,
    };
    const wardrobe = new Wardrobe(pack, host, saved ? readSave(saved) : undefined);
    const state = wardrobe.snapshot();
    state.owned = [...new Set([...state.owned, ...grants.filter((id) => wardrobe.items.some((item) => item.id === id))])];
    return new CustomizationPopup(new Wardrobe(pack, host, { ...state, look: saved ? state.look : defaults(pack) }), toggled, theme);
}
