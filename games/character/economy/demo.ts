import { Economy, parseEconomySave, type EconomyConfig, type EconomyHost, type EconomySave } from './Economy';

export const DEMO_ECONOMY: EconomyConfig = {
    currencies: [
        { id: 'coins', label: 'Coins', icon: 'Economy_Coin', color: 0xffd24b, initial: 2000 },
        { id: 'cash', label: 'Cash', icon: 'Economy_Cash', color: 0x5de9a4, initial: 150 },
        { id: 'gems', label: 'Gems', icon: 'Economy_Gem', color: 0xc98fff, initial: 10 },
    ],
    items: [
        { id: 'trophies', label: 'Trophies', icon: 'Economy_Trophy', description: 'Reach the summit of the boulder run.' },
        { id: 'sword', label: 'Sword', icon: 'PictoIcon_Sword_1', description: 'Equip a melee weapon in the gym.' },
        { id: 'pickaxe', label: 'Pickaxe', icon: 'PictoIcon_Pickax', description: 'Equip a mining tool in the gym.' },
        { id: 'pistol', label: 'Pistol', icon: 'PictoIcon_Target', description: 'Equip a ranged tool in the gym.' },
    ],
    wheel: {
        id: 'lucky-wheel', waitMs: 300000, allowRewarded: true,
        prizes: [
            { id: 'coin-pocket', label: '+150 COINS', icon: 'Economy_Coin', weight: 24, reward: { currencies: { coins: 150 } } },
            { id: 'cash-pocket', label: '+50 CASH', icon: 'Economy_Cash', weight: 18, reward: { currencies: { cash: 50 } } },
            { id: 'gem-pocket', label: '+3 GEMS', icon: 'Economy_Gem', weight: 12, reward: { currencies: { gems: 3 } } },
            { id: 'coin-boost', label: '+500 COINS', icon: 'Economy_Coin', weight: 16, reward: { currencies: { coins: 500 } } },
            { id: 'cash-boost', label: '+150 CASH', icon: 'Economy_Cash', weight: 10, reward: { currencies: { cash: 150 } } },
            { id: 'gem-boost', label: '+10 GEMS', icon: 'Economy_Gem', weight: 7, reward: { currencies: { gems: 10 } }, confetti: true },
            { id: 'game-chest', label: 'MYSTERY CHEST', icon: 'Economy_Chest_Wood', weight: 8, reward: { items: { pickaxe: 1 }, currencies: { coins: 200 } }, confetti: true, chest: true },
            { id: 'jackpot', label: 'JACKPOT!', icon: 'Economy_Chest_Premium', weight: 2, reward: { currencies: { coins: 2000, cash: 250, gems: 15 } }, confetti: true, chest: true, shine: true },
        ],
    },
    lanes: [
        { id: 'coins', title: 'COIN BOOSTS', tabLabel: 'COINS', subtitle: 'A little boost or a vault full of possibilities.', currency: 'coins', offers: [
            { id: 'coins-ad', title: 'Pocket Coins', description: 'A quick boost for your next look.', icon: 'Economy_CoinPack',
                price: { ads: 1 }, reward: { currencies: { coins: 300 } }, repeatable: true, featured: 'QUICK REWARD' },
            { id: 'coins-stack', title: 'Coin Vault', description: 'Complete 3 ads, at your own pace.', icon: 'Economy_CoinVault',
                price: { ads: 3 }, reward: { currencies: { coins: 1500 } }, featured: '3-AD CHALLENGE' },
            { id: 'coins-exchange', title: 'Cash to Coins', description: 'Trade 50 Cash for a wardrobe boost.', icon: 'Economy_CoinPack',
                price: { currency: 'cash', amount: 50 }, reward: { currencies: { coins: 500 } }, repeatable: true },
        ] },
        { id: 'cash', title: 'CASH PACKS', tabLabel: 'CASH', subtitle: 'Save up for tools, trades and future upgrades.', currency: 'cash', offers: [
            { id: 'cash-ad', title: 'Cash Drop', description: 'One completed ad. One fresh stack.', icon: 'Economy_Cash',
                price: { ads: 1 }, reward: { currencies: { cash: 50 } }, repeatable: true },
            { id: 'cash-stack', title: 'Cash Reserve', description: 'Your 3-ad progress is saved.', icon: 'Economy_Cash',
                price: { ads: 3 }, reward: { currencies: { cash: 250 } }, featured: 'BIG BOOST' },
            { id: 'cash-exchange', title: 'Gem Exchange', description: 'Trade 5 Gems for 100 Cash.', icon: 'Economy_Cash',
                price: { currency: 'gems', amount: 5 }, reward: { currencies: { cash: 100 } }, repeatable: true },
        ] },
        { id: 'gems', title: 'GEM TREASURES', tabLabel: 'GEMS', subtitle: 'Sparkling rewards worth collecting.', currency: 'gems', offers: [
            { id: 'gems-ad', title: 'Gem Pouch', description: 'A little sparkle for one completed ad.', icon: 'Economy_GemPack',
                price: { ads: 1 }, reward: { currencies: { gems: 3 } }, repeatable: true },
            { id: 'gems-stack', title: 'Gem Treasure', description: 'Finish 5 ads across as many visits as you like.', icon: 'Economy_GemVault',
                price: { ads: 5 }, reward: { currencies: { gems: 25 } }, featured: '5-AD CHALLENGE' },
        ] },
        { id: 'items', title: 'GEAR & GAME ITEMS', tabLabel: 'GEAR', subtitle: 'Real rewards: unlock here, then equip in the gym.', offers: [
            { id: 'item-pickaxe', title: 'Mining Kit', description: 'A pickaxe and 100 Coins.', icon: 'PictoIcon_Pickax',
                price: { currency: 'cash', amount: 75 }, reward: { items: { pickaxe: 1 }, currencies: { coins: 100 } }, confetti: true },
            { id: 'item-sword', title: 'Sword Kit', description: 'Complete 3 ads to unlock a sword.', icon: 'PictoIcon_Sword_1',
                price: { ads: 3 }, reward: { items: { sword: 1 } }, featured: 'PERMANENT GEAR' },
            { id: 'item-pistol', title: 'Ranged Kit', description: 'Unlock a pistol for the practice targets.', icon: 'PictoIcon_Target',
                price: { currency: 'gems', amount: 8 }, reward: { items: { pistol: 1 } } },
        ] },
        { id: 'chests', title: 'TIMED REWARD CHESTS', tabLabel: 'CHESTS', subtitle: 'Wait and claim free, or choose an ad to skip the wait.', offers: [
            { id: 'chest-wood', title: 'Pocket Chest', description: 'Recharges in 1 minute. Offline time counts.', icon: 'Economy_Chest_Wood',
                price: { free: true }, reward: { currencies: { coins: 150, cash: 10 } }, repeatable: true,
                chest: { waitMs: 60000, skipWithAd: true } },
            { id: 'chest-gold', title: 'Golden Chest', description: 'A fresh reward every 5 minutes.', icon: 'Economy_Chest',
                price: { free: true }, reward: { currencies: { coins: 600, gems: 2 } }, repeatable: true,
                chest: { waitMs: 300000, skipWithAd: true }, featured: 'FREE WHEN READY', confetti: true },
            { id: 'chest-premium', title: 'Royal Chest', description: 'A bigger treasure every 15 minutes.', icon: 'Economy_Chest_Premium',
                price: { free: true }, reward: { currencies: { coins: 1500, cash: 100, gems: 5 } }, repeatable: true,
                chest: { waitMs: 900000, skipWithAd: true }, confetti: true },
        ] },
    ],
};

/** An economy saved whole under `key` (a game's own namespace) in `account`: a new one when nothing's there. */
export async function createStoredEconomy(config: EconomyConfig, key: string, host: Pick<EconomyHost, 'rewarded' | 'report'>,
    account: DemoStorage = localStorage): Promise<Economy> {
    const storage: EconomyHost = { ...host, async save(state) { await account.setItem(key, JSON.stringify(state)); } };
    const raw = await account.getItem(key);
    const economy = new Economy(config, storage, raw ? parseEconomySave(JSON.parse(raw)) : undefined);
    await economy.persist();
    return economy;
}

/** Explicit local demo adapter, not an authoritative production economy. */
export interface DemoStorage {
    getItem(key: string): string | null | Promise<string | null>;
    setItem(key: string, value: string): void | Promise<void>;
}

export async function createDemoEconomy(host: Pick<EconomyHost, 'rewarded' | 'report'>,
    account: DemoStorage = localStorage): Promise<Economy> {
    const key = 'character.economy.v1';
    const storage: EconomyHost = { ...host, async save(state) { await account.setItem(key, JSON.stringify(state)); } };
    const raw = await account.getItem(key);
    let saved: EconomySave | undefined = raw ? parseEconomySave(JSON.parse(raw)) : undefined;
    if (!saved) {
        const legacy = await account.getItem('character.wardrobe.demo-account.v1');
        if (legacy) {
            const data: unknown = JSON.parse(legacy);
            if (!data || typeof data !== 'object' || !('coins' in data) || typeof data.coins !== 'number'
                || !Number.isSafeInteger(data.coins) || data.coins < 0 || !('grants' in data) || !Array.isArray(data.grants)
                || !data.grants.every((id): id is string => typeof id === 'string')) throw new Error('Invalid legacy demo account');
            saved = new Economy(DEMO_ECONOMY, storage).snapshot();
            saved.balances.coins = data.coins;
            saved.entitlements = data.grants;
        }
    }
    const economy = new Economy(DEMO_ECONOMY, storage, saved);
    await economy.persist();
    return economy;
}
