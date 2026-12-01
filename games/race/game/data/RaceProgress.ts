// RaceProgress.ts
//
// What's kept between plays: races run, races won, coins, the player's car and its look (the garage's); in the platform's storage (SaveStorage: YouTube's and
// CrazyGames' saves too).

import { SaveStorage } from 'core/platforms/SaveStorage';
import type { CarStyle } from '../car/DirtyCar';

/** The car the player starts with. */
export const START_CAR = 'car-17';

const KEY = 'race.progress';
const VERSION = 1;

interface SaveData {
    version: number;
    races: number;
    wins: number;
    coins: number;
    vehicle: string;
    style: CarStyle | null;
}

const fresh = (): SaveData => ({ version: VERSION, races: 0, wins: 0, coins: 0, vehicle: START_CAR, style: null });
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

    /** The player's car (a model's name: car-17) and its look (null: as it comes). */
    get vehicle(): string {
        return state.vehicle;
    },

    get style(): CarStyle | null {
        return state.style;
    },

    setCar(vehicle: string, style: CarStyle | null): void {
        state.vehicle = vehicle;
        state.style = style;
        save();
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
