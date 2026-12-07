// LavaEconomy.ts
//
// Lava's catalog on the character package's Economy: coins (picked up on the course, spent in the wardrobe), gems (the
// course's gem pickups), cash (each checkpoint's prize: it buys keys), keys (the hub's portals: one opens one; found on
// the course or bought), trophies (the checkpoints'), a lucky wheel, and offers (videos, timed chests). Saved under lava.economy.v1 (an old save gets the new currencies at 0).

import type { EconomyConfig } from '../../character/economy/Economy';

export const ECONOMY_KEY = 'lava.economy.v1';

export const LAVA_ECONOMY: EconomyConfig = {
    currencies: [
        { id: 'coins', label: 'Coins', icon: 'Economy_Coin', color: 0xffd24b, initial: 0 },
        { id: 'cash', label: 'Cash', icon: 'Economy_Cash', color: 0x5de9a4, initial: 0 },
        { id: 'gems', label: 'Gems', icon: 'Economy_Gem', color: 0xc98fff, initial: 0 },
        // (Its icon: the library's gold key, added to the atlases by the game (index.ts).)
        { id: 'keys', label: 'Keys', icon: 'Economy_Key', color: 0xffc83d, initial: 0 },
    ],
    items: [
        { id: 'trophies', label: 'Trophies', icon: 'Economy_Trophy', description: 'Reach a checkpoint over the lava.' },
    ],
    // (The package's wheel has exactly 8 pockets.)
    wheel: {
        id: 'lava-wheel', waitMs: 300000, allowRewarded: true,
        prizes: [
            { id: 'coins-50', label: '+50', icon: 'Economy_Coin', weight: 26, reward: { currencies: { coins: 50 } } },
            { id: 'coins-100', label: '+100', icon: 'Economy_Coin', weight: 20, reward: { currencies: { coins: 100 } } },
            { id: 'coins-75', label: '+75', icon: 'Economy_Coin', weight: 22, reward: { currencies: { coins: 75 } } },
            { id: 'cash-10', label: '+10', icon: 'Economy_Cash', weight: 14, reward: { currencies: { cash: 10 } } },
            { id: 'coins-200', label: '+200', icon: 'Economy_Coin', weight: 11, reward: { currencies: { coins: 200 } } },
            { id: 'gems-3', label: '+3', icon: 'Economy_Gem', weight: 9, reward: { currencies: { gems: 3 } }, confetti: true },
            { id: 'chest', label: 'CHEST', icon: 'Economy_Chest_Wood', weight: 7, reward: { currencies: { coins: 300 } }, confetti: true, chest: true },
            { id: 'jackpot', label: 'JACKPOT!', icon: 'Economy_Chest_Premium', weight: 2, reward: { currencies: { coins: 1000 } }, confetti: true, chest: true, shine: true },
        ],
    },
    lanes: [
        { id: 'coins', title: 'COINS', tabLabel: 'COINS', subtitle: 'More coins for a new look.', currency: 'coins', offers: [
            { id: 'coins-ad', title: 'Coin Pouch', description: 'One video, 150 coins.', icon: 'Economy_CoinPack',
                price: { ads: 1 }, reward: { currencies: { coins: 150 } }, repeatable: true, featured: 'QUICK REWARD' },
            { id: 'coins-vault', title: 'Coin Vault', description: 'Three videos, at your own pace.', icon: 'Economy_CoinVault',
                price: { ads: 3 }, reward: { currencies: { coins: 800 } }, repeatable: true, featured: '3 VIDEOS' },
        ] },
        { id: 'cash', title: 'CASH', tabLabel: 'CASH', subtitle: 'Cash for the fancy things.', currency: 'cash', offers: [
            { id: 'cash-ad', title: 'Cash Stack', description: 'One video, 15 cash.', icon: 'Economy_Cash',
                price: { ads: 1 }, reward: { currencies: { cash: 15 } }, repeatable: true, featured: 'QUICK REWARD' },
        ] },
        { id: 'gems', title: 'GEMS', tabLabel: 'GEMS', subtitle: 'Rare gems, found on the course or here.', currency: 'gems', offers: [
            { id: 'gems-ad', title: 'Gem Handful', description: 'One video, 2 gems.', icon: 'Economy_Gem',
                price: { ads: 1 }, reward: { currencies: { gems: 2 } }, repeatable: true, featured: 'QUICK REWARD' },
        ] },
        { id: 'keys', title: 'KEYS', tabLabel: 'KEYS', subtitle: 'A key opens a portal up the house.', currency: 'keys', offers: [
            { id: 'key-ad', title: 'Free Key', description: 'One video, one key.', icon: 'Economy_Key',
                price: { ads: 1 }, reward: { currencies: { keys: 1 } }, repeatable: true, featured: 'QUICK REWARD' },
            { id: 'key-cash', title: 'Key', description: '20 cash, one key.', icon: 'Economy_Key',
                price: { currency: 'cash', amount: 20 }, reward: { currencies: { keys: 1 } }, repeatable: true },
        ] },
        { id: 'chests', title: 'FREE CHESTS', tabLabel: 'CHESTS', subtitle: 'Free when ready, or a video to open now.', offers: [
            { id: 'chest-wood', title: 'Pocket Chest', description: 'Every 2 minutes.', icon: 'Economy_Chest_Wood',
                price: { free: true }, reward: { currencies: { coins: 40 } }, repeatable: true, chest: { waitMs: 120000, skipWithAd: true } },
            { id: 'chest-gold', title: 'Golden Chest', description: 'Every 10 minutes.', icon: 'Economy_Chest',
                price: { free: true }, reward: { currencies: { coins: 200 } }, repeatable: true, chest: { waitMs: 600000, skipWithAd: true }, confetti: true },
        ] },
    ],
};
