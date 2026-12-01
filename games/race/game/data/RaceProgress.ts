// RaceProgress.ts
//
// What's kept between plays: races run, races won, coins; in the platform's storage (SaveStorage: YouTube's and
// CrazyGames' saves too).

import { SaveStorage } from 'core/platforms/SaveStorage';

const KEY = 'race.progress';
const VERSION = 1;

interface SaveData {
    version: number;
    races: number;
    wins: number;
    coins: number;
}

const fresh = (): SaveData => ({ version: VERSION, races: 0, wins: 0, coins: 0 });
let state = fresh();
const save = () => SaveStorage.setItem(KEY, JSON.stringify(state));

export const RaceProgress = {
    saveKeys: [KEY],

    /** Read once the platform's storage is loaded. */
    begin(): void {
        try {
            const saved = JSON.parse(SaveStorage.getItem(KEY) ?? 'null') as Partial<SaveData> | null;
            state = saved?.version === VERSION ? { ...fresh(), ...saved } : fresh();
        } catch {
            state = fresh();
        }
    },

    /** Races run (the next one's number, from 0). */
    get races(): number {
        return state.races;
    },

    get wins(): number {
        return state.wins;
    },

    get coins(): number {
        return state.coins;
    },

    /** A race finished in this place (1: won), paying this. */
    finish(place: number, coins: number): void {
        state.races++;
        if (place === 1) state.wins++;
        state.coins += Math.max(0, Math.round(coins));
        save();
    },

    /** Debug: as if this many races had been run. */
    setRaces(count: number): void {
        state.races = Math.max(0, Math.floor(count));
        save();
    },

    /** Debug: start over. */
    reset(): void {
        state = fresh();
        save();
    },
};
