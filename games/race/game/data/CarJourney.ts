// CarJourney.ts
//
// The simple way on (the garage hidden): between races (from the first one on), two cards, the player picks one:
//  - a new car (a nice one, in a colour of its own), for a few coins (cheap at first: CAR_PRICE), or
//  - their own car with a change on it (racing stripes, a side stripe, a new paint), free;
//  - an upgrade: a rating of their car (speed, acceleration, handling, gas tank, nitro) a level up, free (orange).
// (No new car left to get: two changes.) Whatever's won is kept for that car: each car has its own colours and stripes
// to choose from in MY CARS (RaceProgress.unlocksOf) and the cars got are kept, any of them driven again.

import type { CarStyle } from '../car/DirtyCar';
import { STAT_KEYS, UPGRADE_TIERS, type StatKey } from './CarStats';
import { madeLook, gradeOf, paletteNow, playCars } from './RaceCars';
import { RaceProgress } from './RaceProgress';

/**
 * The flow (debug switches): on (off: the next race as before); the garage shown (its buttons on the end screen and the
 * pause menu: off, the MY CARS button instead); the first cards after this many races; a new car picked among this many
 * of the nearest grades up.
 */
export const JOURNEY = { on: true, garage: false, choiceAfter: 1, band: 4 };

/** A new car's price: the first, and more for each car the player has after that (coins; a race pays about 100 to 200). */
export const CAR_PRICE = { first: 50, step: 75 };

/** What a change does. */
export type LookStep = 'racing' | 'side' | 'paint';
/** What a card and the start say for each. */
export const LOOK_WORDS: Record<LookStep, string> = { racing: 'RACING STRIPES', side: 'SIDE STRIPE', paint: 'NEW PAINT' };
export const NEW_CAR_WORDS = 'NEW CAR';

/** The colours a change paints with: the palette's, as many as have come in (RaceCars' PALETTE). */
const colours = (kind: 'body' | 'stripe') => paletteNow(kind, RaceProgress.races);

/** A card: a car (a new one, or the player's own) in the look it would have, what it is, what it costs. */
export interface CarOffer {
    id: string;
    style: CarStyle;
    /** The player's own car, changed (`step`); else a new car. */
    own: boolean;
    step: LookStep | null;
    /** A rating up a level on the player's car (an upgrade card: no change to its look), or null. */
    stat: StatKey | null;
    words: string;
    price: number;
}

/** What an upgrade card says for each rating. */
export const STAT_WORDS: Record<StatKey, string> = { speed: 'SPEED', accel: 'ACCELERATION', handling: 'HANDLING', fuel: 'GAS TANK', boost: 'NITRO' };

/** An upgrade card: a rating of the player's car not yet at its top, a level up (free); none left: null. */
export function statOffer(not: StatKey[] = []): CarOffer | null {
    const levels = RaceProgress.levels(RaceProgress.vehicle);
    const open = STAT_KEYS.filter((key) => levels[key] < UPGRADE_TIERS.most && !not.includes(key));
    if (!open.length) return null;
    const stat = pickFrom(open);
    return { id: RaceProgress.car, style: ownStyle(), own: true, step: null, stat, words: STAT_WORDS[stat], price: 0 };
}

/** The cards before the next race, or null (the flow off). */
export type JourneyNext = { offers: CarOffer[] } | null;

const pickFrom = <T>(list: T[], not: (T | null | undefined)[] = []): T => {
    const left = list.filter((item) => !not.includes(item));
    const from = left.length ? left : list;
    return from[Math.floor(Math.random() * from.length)];
};

const shuffled = <T>(list: T[]): T[] => {
    const out = [...list];
    for (let k = out.length - 1; k > 0; k--) {
        const j = Math.floor(Math.random() * (k + 1));
        [out[k], out[j]] = [out[j], out[k]];
    }
    return out;
};

/** The next new car's price. */
export function newCarPrice(): number {
    return CAR_PRICE.first + CAR_PRICE.step * Math.max(0, RaceProgress.ownedCars().length - 1);
}

/** The player's car's look now (a whole one: nothing missing). */
function ownStyle(): CarStyle {
    return { paint: '', decals: [], racing: null, side: null, ...(RaceProgress.style ?? {}) };
}

/** The player's car with this change on it (in a colour it hasn't got for it yet, if there's one; not one in `not`). */
function changed(step: LookStep, not: number[] = []): CarOffer {
    const style = ownStyle();
    const body = style.body ?? null;
    const got = RaceProgress.unlocksOf(RaceProgress.car);
    if (step === 'paint') style.body = pickFrom(colours('body'), [body, style.racing, style.side, ...got.body, ...not]);
    if (step === 'racing') style.racing = pickFrom(colours('stripe'), [body, style.racing, ...got.racing, ...not]);
    if (step === 'side') style.side = pickFrom(colours('stripe'), [body, style.side, style.racing, ...got.side, ...not]);
    return { id: RaceProgress.car, style, own: true, step, stat: null, words: LOOK_WORDS[step], price: 0 };
}

/** The colour a change brought (to keep two cards apart). */
const colourOf = (offer: CarOffer): number => (offer.step === 'paint' ? offer.style.body : offer.step === 'racing' ? offer.style.racing : offer.style.side) ?? -1;

/** `count` changes of the player's car: different kinds while there are (the stripes it hasn't got first), else colours. */
export function changeOffers(count: number): CarOffer[] {
    const style = ownStyle();
    const missing = (['racing', 'side'] as LookStep[]).filter((step) => style[step] === null);
    const kinds = [...shuffled(missing), ...shuffled((['racing', 'side', 'paint'] as LookStep[]).filter((step) => !missing.includes(step)))];
    const offers: CarOffer[] = [];
    for (let k = 0; k < count; k++) offers.push(changed(kinds[k % kinds.length], offers.map(colourOf)));
    return offers;
}

/** A new car (a nice one the player hasn't got, the nearest grades over theirs first) in a colour of its own; none left: null. */
export function newCarOffer(): CarOffer | null {
    const now = gradeOf(RaceProgress.vehicle);
    const pool = playCars().filter((car) => !RaceProgress.hasCar(car));
    if (!pool.length) return null;
    const up = pool.filter((car) => gradeOf(car) > now);
    const from = shuffled(up.length ? up : pool).sort((a, b) => gradeOf(a) - gradeOf(b));
    const id = pickFrom(from.slice(0, JOURNEY.band));
    return { id, style: madeLook(Math.random, Math.random() < 0.5, RaceProgress.races), own: false, step: null, stat: null, words: NEW_CAR_WORDS, price: newCarPrice() };
}

/** The cards before the next race: a new car and a change on theirs (or two changes, every car got). */
export function journeyNext(): JourneyNext {
    if (!JOURNEY.on || RaceProgress.races < JOURNEY.choiceAfter) return null;
    // (Three cards: a new car, a new look for theirs, an upgrade (a rating a level up); no new car left: a second
    // upgrade, or a second look.)
    const car = newCarOffer();
    const stat = statOffer();
    const offers: CarOffer[] = [];
    if (car) offers.push(car);
    offers.push(...changeOffers(1));
    if (stat) offers.push(stat);
    if (!car) {
        const more = statOffer(stat?.stat ? [stat.stat] : []);
        if (more) offers.push(more);
        else offers.splice(1, 0, ...changeOffers(2).slice(1));
    }
    return { offers };
}

/** A card taken: a new car (paid for: false if the coins aren't there), a new look on theirs, or a rating up. */
export function takeOffer(offer: CarOffer): boolean {
    if (!offer.own) {
        if (!RaceProgress.buyCar(offer.id, offer.price)) return false;
        RaceProgress.drive(offer.id);
        RaceProgress.setCar(offer.id, offer.style);
        RaceProgress.unlock(offer.id, offer.style);
        return true;
    }
    const vehicle = RaceProgress.vehicle;
    // (An upgrade card: that rating a level up; a look's: the look, kept as the car's.)
    if (offer.stat) return RaceProgress.upgrade(offer.stat, vehicle, true) !== undefined;
    RaceProgress.setCar(vehicle, offer.style);
    RaceProgress.unlock(RaceProgress.car, offer.style);
    return true;
}
