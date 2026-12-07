import type { CharacterPack } from '../packs/types';
import { defaults, isAuraId } from '../customization/catalog';
import { Wardrobe, type WardrobeSave } from '../customization/Wardrobe';
import { CustomizationPopup, type CustomizationTheme, type PopupMount } from '../customization/Popup';
import type { Economy } from '../economy/Economy';
import type { DemoStorage } from '../economy/demo';

function readSave(raw: string): WardrobeSave {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || !('version' in data) || data.version !== 1
        || !('pack' in data) || typeof data.pack !== 'string'
        || !('owned' in data) || !Array.isArray(data.owned) || !data.owned.every((id): id is string => typeof id === 'string')
        || !('look' in data) || !data.look || typeof data.look !== 'object'
        || !('aura' in data) || !isAuraId(data.aura)) throw new Error('Invalid saved demo wardrobe');
    const look: Record<string, string> = {};
    for (const [key, value] of Object.entries(data.look)) {
        if (typeof value !== 'string') throw new Error('Invalid saved appearance value');
        look[key] = value;
    }
    return { version: 1, pack: data.pack, owned: data.owned, look, aura: data.aura };
}

/** Demo catalog integration with host-supplied platform storage. */
export async function createCustomizationDemo(
    pack: CharacterPack, economy: Economy, changed: (save: WardrobeSave) => Promise<void>, toggled: (open: boolean) => void,
    report: (error: unknown) => void, theme: Partial<CustomizationTheme>, mount?: PopupMount,
    dev = false, account: DemoStorage = localStorage, namespace = 'character',
    /** The game's own price for an item (default: its catalog price, in coins). */
    priceOf?: (item: Wardrobe['items'][number]) => { currency: string; amount: number } | undefined,
): Promise<CustomizationPopup> {
    const key = `${namespace}.wardrobe.v1.${pack.id}`;
    const saved = await account.getItem(key);
    const host = {
        async acquire(item: Wardrobe['items'][number], method: 'currency' | 'rewarded'): Promise<'granted' | 'cancelled'> {
            if (economy.hasEntitlement(item.id)) return 'granted';
            if (method === 'currency') {
                const price = priceOf?.(item) ?? (item.price === undefined ? undefined : { currency: 'coins', amount: item.price });
                if (!price) throw new Error('This item has no currency price');
                // (No confirm: a tap on BUY buys. Browser dialogs aren't allowed on the web portals.)
                return economy.acquireEntitlement(item.id, price);
            }
            return economy.acquireEntitlement(item.id, 'rewarded');
        },
        async save(state: WardrobeSave): Promise<void> { await account.setItem(key, JSON.stringify(state)); },
        changed, report,
    };
    const wardrobe = new Wardrobe(pack, host, saved ? readSave(saved) : undefined);
    const state = wardrobe.snapshot();
    state.owned = [...new Set([...state.owned, ...economy.snapshot().entitlements.filter((id) => wardrobe.items.some((item) => item.id === id))])];
    return new CustomizationPopup(new Wardrobe(pack, host, { ...state, look: saved ? state.look : defaults(pack) }), toggled, theme, mount);
}
