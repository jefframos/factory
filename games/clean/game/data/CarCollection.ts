// CarCollection.ts
//
// The garage wall: every vehicle the player's cleaned and which finishes of it they've found (its own colour, the common
// ones, the rare ones). Only finished cars go in. Small: a list of finish ids a vehicle, in one key.

import { SaveStorage } from 'core/platforms/SaveStorage';

const KEY = 'clean.collection';
const VERSION = 1;

interface SaveData {
    version: number;
    /** Each vehicle found: its finishes, in the order found. */
    found: Record<string, string[]>;
    /** Found since the wall was last looked at (its button's dot). */
    unseen: boolean;
}

let state: SaveData = { version: VERSION, found: {}, unseen: false };

const save = () => SaveStorage.setItem(KEY, JSON.stringify(state));

export const CarCollection = {
    saveKeys: [KEY],

    /** Read once the platform's storage is loaded. */
    begin(): void {
        try {
            const saved = JSON.parse(SaveStorage.getItem(KEY) ?? 'null') as SaveData | null;
            state = saved?.version === VERSION && saved.found ? saved : { version: VERSION, found: {}, unseen: false };
        } catch {
            state = { version: VERSION, found: {}, unseen: false };
        }
    },

    /** A car finished: in. Whether the vehicle's new, and whether this finish of it is. */
    add(vehicle: string, finish: string): { newVehicle: boolean; newFinish: boolean } {
        const had = state.found[vehicle];
        const newVehicle = !had;
        const newFinish = !had?.includes(finish);
        if (newFinish) {
            state.found[vehicle] = [...(had ?? []), finish];
            state.unseen = true;
            save();
        }
        return { newVehicle, newFinish };
    },

    /** A vehicle's finishes found (none: not found yet). */
    finishesOf(vehicle: string): readonly string[] {
        return state.found[vehicle] ?? [];
    },

    /** Vehicles found. */
    get count(): number {
        return Object.keys(state.found).length;
    },

    /** Something new on the wall the player hasn't seen. */
    get unseen(): boolean {
        return state.unseen;
    },

    markSeen(): void {
        if (!state.unseen) return;
        state.unseen = false;
        save();
    },

    /** Debug: emptied. */
    clear(): void {
        state = { version: VERSION, found: {}, unseen: false };
        save();
    },
};
