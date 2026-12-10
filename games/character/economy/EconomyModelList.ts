// EconomyModelList.ts: the economy's 3D pack, as data (no three: the level editor reads it too): each model's kind,
// its size in metres, its name for people. The models: assets/models/economy (tools/build-economy-models.mjs); loading
// them: EconomyModels.ts.

/** `pickup`: a thick icon, centred on its origin (float it, spin it); `prop`: a model standing on y 0. A `glow`: it's
 * special (PickupSparkle: a halo and sparkles in that colour). */
export type EconomyModelKind = 'pickup' | 'prop';

export const ECONOMY_MODELS = {
    // (Pickups: the HUD's icons.)
    'coin': { kind: 'pickup', size: 0.6, label: 'Coin' },
    'cash': { kind: 'pickup', size: 0.6, label: 'Cash' },
    'gem': { kind: 'pickup', size: 0.6, label: 'Gem', glow: '#c27dff' },
    'gem-red': { kind: 'pickup', size: 0.6, label: 'Red gem', glow: '#ff5a6e' },
    'gem-blue': { kind: 'pickup', size: 0.6, label: 'Blue gem', glow: '#5ab8ff' },
    'gem-circle': { kind: 'pickup', size: 0.6, label: 'Round gem', glow: '#6ff0e0' },
    'trophy': { kind: 'pickup', size: 0.9, label: 'Gold trophy' },
    'trophy-silver': { kind: 'pickup', size: 0.9, label: 'Silver trophy' },
    'trophy-bronze': { kind: 'pickup', size: 0.9, label: 'Bronze trophy' },
    'key': { kind: 'pickup', size: 0.7, label: 'Gold key' },
    'key-silver': { kind: 'pickup', size: 0.7, label: 'Silver key' },
    'key-bronze': { kind: 'pickup', size: 0.7, label: 'Bronze key' },
    'energy': { kind: 'pickup', size: 0.6, label: 'Energy' },
    'chest': { kind: 'pickup', size: 1, label: 'Gold chest' },
    'chest-wood': { kind: 'pickup', size: 1, label: 'Wooden chest' },
    'chest-premium': { kind: 'pickup', size: 1, label: 'Premium chest' },
    'chest-gem': { kind: 'pickup', size: 1, label: 'Gem chest', glow: '#c27dff' },
    'star': { kind: 'pickup', size: 0.6, label: 'Star', glow: '#ffd84a' },
    'lock': { kind: 'pickup', size: 0.6, label: 'Gold lock' },
    'lock-silver': { kind: 'pickup', size: 0.6, label: 'Silver lock' },
    'lock-open': { kind: 'pickup', size: 0.6, label: 'Open lock' },
    'clover': { kind: 'pickup', size: 0.6, label: 'Clover' },
    'clover-gold': { kind: 'pickup', size: 0.6, label: 'Gold clover', glow: '#ffd84a' },
    'medal-gold': { kind: 'pickup', size: 0.7, label: 'Gold medal' },
    'medal-silver': { kind: 'pickup', size: 0.7, label: 'Silver medal' },
    'medal-bronze': { kind: 'pickup', size: 0.7, label: 'Bronze medal' },
    // (Props: the casino's cash, the inferno's gold.)
    'cash-bill': { kind: 'prop', size: 0.4, label: 'A bill' },
    'cash-bills': { kind: 'prop', size: 0.4, label: 'A few bills' },
    'cash-bundle': { kind: 'prop', size: 0.45, label: 'A bundle of cash' },
    'cash-stack': { kind: 'prop', size: 0.5, label: 'A stack of cash' },
    'cash-roll': { kind: 'prop', size: 0.3, label: 'A roll of cash' },
    'gold-pile': { kind: 'prop', size: 2.4, label: 'A big pile of gold' },
    'gold-pile-small': { kind: 'prop', size: 1.2, label: 'A pile of gold' },
} as const satisfies Record<string, { kind: EconomyModelKind; size: number; label: string; glow?: string }>;

export type EconomyModelName = keyof typeof ECONOMY_MODELS;
export const ECONOMY_MODEL_NAMES = Object.keys(ECONOMY_MODELS) as EconomyModelName[];

/** A special pickup's glow colour (gems, a gem chest, a star, a gold clover: PickupSparkle's halo and sparkles). */
export function economyGlow(name: EconomyModelName): string | undefined {
    return (ECONOMY_MODELS[name] as { glow?: string }).glow;
}
