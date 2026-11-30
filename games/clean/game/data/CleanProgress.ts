// CleanProgress.ts
//
// What's kept between plays: how many cars have been cleaned (the next one's number) and the cash earned, in the
// platform's storage.

import { SaveStorage } from 'core/platforms/SaveStorage';

const KEY = 'clean.save';
const VERSION = 1;

interface SaveData {
    version: number;
    /** Cars cleaned, all told. */
    cars: number;
    /** Cash earned (each part of a car done pays, and each car). */
    cash: number;
}

const fresh = (): SaveData => ({ version: VERSION, cars: 0, cash: 0 });
let state = fresh();

export const CleanProgress = {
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

    get cars(): number {
        return state.cars;
    },

    get cash(): number {
        return state.cash;
    },

    /** Cash earned. */
    pay(amount: number): void {
        state.cash += Math.max(0, Math.round(amount));
        SaveStorage.setItem(KEY, JSON.stringify(state));
    },

    /** Debug (Progression): start over: no cars cleaned, no cash (the first car's lessons again). */
    reset(): void {
        state = fresh();
        SaveStorage.setItem(KEY, JSON.stringify(state));
    },

    /** Debug (Progression): as if this many cars had been cleaned. */
    setCars(count: number): void {
        state.cars = Math.max(0, Math.floor(count));
        SaveStorage.setItem(KEY, JSON.stringify(state));
    },

    /** One more car cleaned. */
    carDone(): void {
        state.cars++;
        SaveStorage.setItem(KEY, JSON.stringify(state));
    },
};
