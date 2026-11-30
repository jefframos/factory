// CleanProgress.ts
//
// What's kept between plays: how many cars have been cleaned (the next one's number), in the platform's storage.

import { SaveStorage } from 'core/platforms/SaveStorage';

const KEY = 'clean.save';
const VERSION = 1;

interface SaveData {
    version: number;
    /** Cars cleaned, all told. */
    cars: number;
}

const fresh = (): SaveData => ({ version: VERSION, cars: 0 });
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

    /** One more car cleaned. */
    carDone(): void {
        state.cars++;
        SaveStorage.setItem(KEY, JSON.stringify(state));
    },
};
