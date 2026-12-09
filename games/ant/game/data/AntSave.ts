// AntSave.ts
//
// What the player keeps between sessions, as one small entry kept through the platform (PlatformHandler's getItem /
// setItem: on YouTube Playables its cloud save — the browser's own storage isn't kept there) and in localStorage too
// (read at once, before the platform's up; init() then takes the platform's). If neither is there, it lasts the
// session: whether the first-time tutorial's done, the furthest level reached (cleared levels are the ones before
// it), the levels won at least once, coins, how many of each power-up they have, and the deco (backgrounds, frames)
// they own and use. `selected` is the level the
// main screen shows and PLAY starts — the furthest, or an older one to replay (not saved).

import PlatformHandler from 'core/platforms/PlatformHandler';
import type { BoosterId } from '../ui/BoosterBelt';

const KEY = 'ant.save';

export type DecoKind = 'background' | 'frame';

interface SaveData {
    tutorialDone: boolean;
    /** The mechanics already explained (their first time: AntScene's intro cards). */
    explained: string[];
    level: number;
    won: number[];
    coins: number;
    boosters: Record<BoosterId, number>;
    owned: Record<DecoKind, string[]>;
    using: Record<DecoKind, string>;
}

/** What a new player starts with: a couple of starter power-ups (design.txt), the default background and frame. */
const START: SaveData = {
    tutorialDone: false,
    explained: [],
    level: 0,
    won: [],
    coins: 0,
    boosters: { slot: 2, shuffle: 2, pickup: 1, vacuum: 1 },
    owned: { background: ['peach'], frame: ['wood'] },
    using: { background: 'peach', frame: 'wood' },
};

/** A save's text as the game's data (anything missing: a new player's). */
function parse(text: string | null): SaveData {
    try {
        const saved = JSON.parse(text ?? 'null') as Partial<SaveData> | null;
        return {
            tutorialDone: saved?.tutorialDone ?? false,
            explained: saved?.explained ?? [],
            level: Math.max(0, Math.floor(saved?.level ?? 0)),
            won: saved?.won ?? [],
            coins: Math.max(0, Math.floor(saved?.coins ?? 0)),
            boosters: { ...START.boosters, ...saved?.boosters },
            owned: { background: saved?.owned?.background ?? [...START.owned.background], frame: saved?.owned?.frame ?? [...START.owned.frame] },
            using: { ...START.using, ...saved?.using },
        };
    } catch {
        return structuredClone(START);
    }
}

/** The browser's copy, at once (the platform's comes with init()). */
function localCopy(): string | null {
    try {
        return window.localStorage.getItem(KEY);
    } catch {
        return null;
    }
}

const state = parse(localCopy());
let selected = state.level;

function save(): void {
    const text = JSON.stringify(state);
    try {
        window.localStorage.setItem(KEY, text);
    } catch {
        // No storage (private mode): the platform's copy, or this session only.
    }
    // The platform's copy (YouTube Playables: its save, the one that lasts there).
    void PlatformHandler.instance.platformIfReady?.setItem(KEY, text).catch(() => undefined);
}

export const AntSave = {
    /** Once the platform's up (before any screen): its save, if it has one, is the one played (YouTube keeps only it). */
    async init(): Promise<void> {
        try {
            const text = await PlatformHandler.instance.platformIfReady?.getItem(KEY);
            if (!text) {
                // None there yet (a first run on it, or a save from before): the browser's copy goes to it.
                if (localCopy()) save();
                return;
            }
            Object.assign(state, parse(text));
            selected = state.level;
        } catch {
            // No platform storage: the browser's copy stands.
        }
    },

    get tutorialDone(): boolean {
        return state.tutorialDone;
    },

    finishTutorial(): void {
        state.tutorialDone = true;
        save();
    },

    explained(key: string): boolean {
        return state.explained.includes(key);
    },

    markExplained(key: string): void {
        if (state.explained.includes(key)) return;
        state.explained.push(key);
        save();
    },

    /** Everything back to a new player's (the debug panel's RESET): call before reloading the page. */
    erase(): void {
        try {
            window.localStorage.removeItem(KEY);
        } catch {
            // No storage: nothing to erase.
        }
        void PlatformHandler.instance.platformIfReady?.removeItem(KEY).catch(() => undefined);
    },

    get selected(): number {
        return Math.min(selected, state.level);
    },

    set selected(value: number) {
        selected = Math.max(0, Math.min(value, state.level));
    },

    /** A level reached (won the one before): progress only goes up — replaying an old level doesn't lower it. */
    reach(value: number): void {
        if (value > state.level) AntSave.level = value;
        selected = value;
    },

    get level(): number {
        return state.level;
    },

    set level(value: number) {
        state.level = value;
        selected = value;
        save();
    },

    /** Won before (a replay pays less). */
    hasWon(index: number): boolean {
        return state.won.includes(index);
    },

    markWon(index: number): void {
        if (state.won.includes(index)) return;
        state.won.push(index);
        save();
    },

    get coins(): number {
        return state.coins;
    },

    addCoins(amount: number): void {
        state.coins = Math.max(0, state.coins + amount);
        save();
    },

    /** Spends `amount` if there are that many coins; false (nothing spent) if not. */
    spend(amount: number): boolean {
        if (state.coins < amount) return false;
        state.coins -= amount;
        save();
        return true;
    },

    boosters(id: BoosterId): number {
        return state.boosters[id] ?? 0;
    },

    addBooster(id: BoosterId, amount: number): void {
        state.boosters[id] = Math.max(0, (state.boosters[id] ?? 0) + amount);
        save();
    },

    owns(kind: DecoKind, id: string): boolean {
        return state.owned[kind].includes(id);
    },

    own(kind: DecoKind, id: string): void {
        if (state.owned[kind].includes(id)) return;
        state.owned[kind].push(id);
        save();
    },

    using(kind: DecoKind): string {
        return state.using[kind];
    },

    use(kind: DecoKind, id: string): void {
        state.using[kind] = id;
        save();
    },
};
