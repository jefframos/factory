// registry.ts: the game types (PLAN.md). Each is the same sanctuary, coins and progression with its own way to catch,
// its own world strip and its own save (eggs.<id>.v1). `ready` ones can be played; the dev panel's Game section lists
// them all, one per row, and switches by ?type=<id>. A release build plays DEFAULT_TYPE.

export interface VariantDefinition {
    id: string;
    title: string;
    /** The big button's word while on its spot. */
    action: string;
    controls: string;
    ready: boolean;
}

export const VARIANTS: readonly VariantDefinition[] = [
    { id: 'launch', title: 'Launch', action: 'THROW', controls: '2 taps', ready: true },
    { id: 'eggrun', title: 'Egg Run', action: 'GRAB', controls: 'move + grab, escape the guardian', ready: true },
    { id: 'flight', title: 'Flight', action: 'FLY', controls: '2 taps + steer', ready: false },
    { id: 'fishing', title: 'Fishing', action: 'CAST', controls: 'cast + reel', ready: false },
    { id: 'rescue', title: 'Rescue', action: 'SCRUB', controls: 'drag', ready: false },
    { id: 'safari', title: 'Safari', action: 'PHOTO', controls: 'aim + tap', ready: false },
    { id: 'ufo', title: 'UFO', action: 'BEAM', controls: 'steer + hold', ready: false },
    { id: 'mining', title: 'Mining', action: 'DIG', controls: 'hold to dig', ready: false },
];

// (Egg Run is the game, by the owner's call (2026-12-08); Launch stays reachable with ?type=launch.)
export const DEFAULT_TYPE = 'eggrun';

/** ?type=<id> when it names a ready type, else the default. */
export function chosenType(search = location.search): VariantDefinition {
    const id = new URLSearchParams(search).get('type');
    return VARIANTS.find(v => v.id === id && v.ready) ?? VARIANTS.find(v => v.id === DEFAULT_TYPE)!;
}
