// RaceProgress.ts
//
// What's kept between plays: races run, races won, coins, the player's car and its look (the garage's), each car's
// upgrade levels; in the platform's storage (SaveStorage: YouTube's and
// CrazyGames' saves too).

import { STARTER_CAR, firstLook, variationOf } from './RaceCars';

/** A car's model (its id's first part: `car-07~v1abc` is car-07's variation v1abc). */
export const modelOf = (id: string): string => id.split('~')[0];
/** A variation's look (its id's), if it is one. */
const variationStyle = (id: string): CarStyle | null => {
    const [model, variation] = id.split('~');
    return variation ? variationOf(model, variation)?.style ?? null : null;
};
import { SaveStorage } from 'core/platforms/SaveStorage';
import type { CarStyle } from '../car/DirtyCar';
import { STAT_KEYS, UPGRADE_TIERS, statsWith, upgradeCost, type CarStats, type StatKey } from './CarStats';

/** The car the player starts with. */
/** A new player's car: the editor's starter car (data/cars.json). */
export const START_CAR = STARTER_CAR;

const KEY = 'race.progress';
const VERSION = 1;

interface SaveData {
    version: number;
    races: number;
    wins: number;
    coins: number;
    vehicle: string;
    style: CarStyle | null;
    /** Each car's upgrade levels (by its name; a rating not there: level 0). */
    upgrades: Record<string, Partial<CarStats>>;
    /** What's been bought in the garage's shop (colours, stickers: their ids, Shop.ts). */
    owned: string[];
    /**
     * The cars the player has (the starter always; a car's id: its model, or its model ~ a variation's id: the shop sells
     * a model's variations as cars of their own), each one's look (as it was last left), the one driven.
     */
    cars: string[];
    looks: Record<string, CarStyle>;
    car?: string;
    /** Each car's steps done (CarJourney: its paint, stripes; by its id; none: 0). */
    stages?: Record<string, number>;
    /** What each car's won (by its id): its body colours, racing stripes' and side stripe's colours to choose from. */
    unlocks?: Record<string, CarUnlocks>;
    /** The level being raced (from 0: Levels.ts): up one for a win in 1st, the same again otherwise. */
    level?: number;
}

/** A car's colours won: for its body, its racing stripes, its side stripe. */
export interface CarUnlocks {
    body: number[];
    racing: number[];
    side: number[];
}

/** A new player: the starter car in one of the first colours (white, yellow, blue, red), that colour its own. */
const fresh = (): SaveData => {
    const style = firstLook();
    return {
        version: VERSION, races: 0, wins: 0, coins: 0, vehicle: START_CAR, style, upgrades: {}, owned: [], cars: [START_CAR], looks: { [START_CAR]: style },
        unlocks: { [START_CAR]: { body: [style.body!], racing: [], side: [] } },
    };
};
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

    /** The level to race (from 0); an older save: as far as its races. */
    get level(): number {
        return state.level ?? state.races;
    },

    /** Won in 1st: on to the next level. */
    levelUp(): void {
        state.level = this.level + 1;
        save();
    },

    /** Debug: this level next. */
    setLevel(level: number): void {
        state.level = Math.max(0, Math.floor(level));
        save();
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

    /** The car driven (its id: its model, or its model ~ a variation's id). */
    get car(): string {
        return state.car && modelOf(state.car) === state.vehicle ? state.car : state.vehicle;
    },

    /** The car driven, its look now (the garage's): kept as that car's. */
    setCar(vehicle: string, style: CarStyle | null): void {
        const id = this.car && modelOf(this.car) === vehicle ? this.car : vehicle;
        state.vehicle = vehicle;
        state.car = id;
        state.style = style;
        if (style) state.looks = { ...state.looks, [id]: style };
        if (!state.cars.includes(id)) state.cars = [...state.cars, id];
        save();
    },

    /** A car's steps done (CarJourney). */
    stageOf(id?: string): number {
        return state.stages?.[id ?? this.car] ?? 0;
    },

    /** The car driven: its steps done now. */
    setStage(stage: number): void {
        state.stages = { ...state.stages, [this.car]: stage };
        save();
    },

    /** What this car's won (its colours, its stripes'), its look now's among them. */
    unlocksOf(id: string): CarUnlocks {
        const had = state.unlocks?.[id] ?? { body: [], racing: [], side: [] };
        const look = this.lookOf(id);
        const add = (list: number[], colour: number | null | undefined) => (colour === null || colour === undefined || list.includes(colour) ? list : [...list, colour]);
        return { body: add(had.body, look?.body), racing: add(had.racing, look?.racing), side: add(had.side, look?.side) };
    },

    /** This look's colours kept as this car's (won). */
    unlock(id: string, style: CarStyle): void {
        const now = this.unlocksOf(id);
        const add = (list: number[], colour: number | null | undefined) => (colour === null || colour === undefined || list.includes(colour) ? list : [...list, colour]);
        state.unlocks = { ...state.unlocks, [id]: { body: add(now.body, style.body), racing: add(now.racing, style.racing), side: add(now.side, style.side) } };
        save();
    },

    /** The player's cars (their ids: the starter first). */
    ownedCars(): string[] {
        return [START_CAR, ...state.cars.filter((id) => id !== START_CAR)];
    },

    /** Whether the player has this car (its id; the starter, or one bought). */
    hasCar(id: string): boolean {
        return id === START_CAR || state.cars.includes(id);
    },

    /** A car of the player's: its look as it was last left; a variation never changed, its own (null: as it comes). */
    lookOf(id: string): CarStyle | null {
        if (id === this.car) return state.style;
        return state.looks[id] ?? variationStyle(id);
    },

    /** A car bought for `price` coins (its id: the player's to drive); false: not enough coins. */
    buyCar(id: string, price: number): boolean {
        if (this.hasCar(id)) return true;
        if (state.coins < price) return false;
        state.coins -= price;
        state.cars = [...state.cars, id];
        save();
        return true;
    },

    /** The player's car now this one of theirs (its id: its own look back on it). */
    drive(id: string): void {
        if (!this.hasCar(id)) return;
        if (state.style) state.looks = { ...state.looks, [this.car]: state.style };
        state.vehicle = modelOf(id);
        state.car = id;
        state.style = state.looks[id] ?? variationStyle(id);
        save();
    },

    /** A car's upgrade levels (0 to UPGRADE.levels each). */
    levels(vehicle: string = state.vehicle): CarStats {
        const had = state.upgrades[vehicle] ?? {};
        return Object.fromEntries(STAT_KEYS.map((key) => [key, had[key] ?? 0])) as CarStats;
    },

    /** The player's car's ratings, its upgrades on them. */
    stats(vehicle: string = state.vehicle): CarStats {
        return statsWith(vehicle, this.levels(vehicle));
    },

    /**
     * A rating of the player's car a level up, if there's one and the coins for it: what it cost (undefined: not done).
     * Free (an upgrade card): up to UPGRADE_TIERS.most; bought (the garage): up to its last cost.
     */
    upgrade(key: StatKey, vehicle: string = state.vehicle, free = false): number | undefined {
        const level = this.levels(vehicle)[key];
        if (free ? level >= UPGRADE_TIERS.most : upgradeCost(level) === undefined) return undefined;
        const cost = free ? 0 : upgradeCost(level)!;
        if (state.coins < cost) return undefined;
        state.coins -= cost;
        state.upgrades[vehicle] = { ...state.upgrades[vehicle], [key]: Math.min(UPGRADE_TIERS.most, level + 1) };
        save();
        return free ? 0 : cost;
    },

    /** Debug: a car's upgrades gone. */
    clearUpgrades(vehicle: string = state.vehicle): void {
        delete state.upgrades[vehicle];
        save();
    },

    /** Debug: coins given. */
    /** Whether this shop item's been bought. */
    owns(id: string): boolean {
        return state.owned.includes(id);
    },

    /** A shop item bought for `price` coins (kept); false: not enough coins. */
    buy(id: string, price: number): boolean {
        if (state.owned.includes(id)) return true;
        if (state.coins < price) return false;
        state.coins -= price;
        state.owned = [...state.owned, id];
        save();
        return true;
    },

    addCoins(coins: number): void {
        state.coins = Math.max(0, state.coins + Math.round(coins));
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
