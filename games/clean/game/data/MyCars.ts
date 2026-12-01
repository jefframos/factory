// MyCars.ts
//
// The player's own cars: a vehicle and the look they gave it (its paint as strokes, its details, its stripes), kept in the
// platform's storage (SaveStorage: YouTube's and CrazyGames' saves too). Each in a key of its own, so one car saved
// writes only that one; a few slots, the paint kept small (PaintLayer's bytes), so all of them stay well inside what the
// platforms keep.

import { SaveStorage } from 'core/platforms/SaveStorage';
import type { CarStyle } from '../car/DirtyCar';

/** How many cars can be kept. */
export const MY_CARS = { slots: 8 };

const VERSION = 1;
const keyOf = (slot: number) => `clean.mycar.${slot}`;

export interface MyCar {
    version: number;
    /** The vehicle (a model's name: car-07, truck-02). */
    vehicle: string;
    style: CarStyle;
    /** When it was kept (ms). */
    at: number;
}

const slots: (MyCar | null)[] = Array.from({ length: MY_CARS.slots }, () => null);
const sizes: number[] = Array.from({ length: MY_CARS.slots }, () => 0);

export const MyCars = {
    saveKeys: Array.from({ length: MY_CARS.slots }, (_, slot) => keyOf(slot)),

    /** Read once the platform's storage is loaded. */
    begin(): void {
        for (let slot = 0; slot < MY_CARS.slots; slot++) {
            const text = SaveStorage.getItem(keyOf(slot));
            sizes[slot] = text?.length ?? 0;
            try {
                const car = text ? (JSON.parse(text) as MyCar) : null;
                slots[slot] = car?.version === VERSION && car.vehicle && car.style ? car : null;
            } catch {
                slots[slot] = null;
            }
        }
    },

    /** Every slot (null: free). */
    get list(): readonly (MyCar | null)[] {
        return slots;
    },

    /** How big each slot's save is (characters). */
    sizeOf(slot: number): number {
        return sizes[slot] ?? 0;
    },

    /** Kept in the first free slot: which (-1: all full). */
    keep(vehicle: string, style: CarStyle): number {
        const slot = slots.indexOf(null);
        if (slot < 0) return -1;
        const car: MyCar = { version: VERSION, vehicle, style, at: Date.now() };
        const text = JSON.stringify(car);
        slots[slot] = car;
        sizes[slot] = text.length;
        SaveStorage.setItem(keyOf(slot), text);
        return slot;
    },

    remove(slot: number): void {
        if (!slots[slot]) return;
        slots[slot] = null;
        sizes[slot] = 0;
        SaveStorage.removeItem(keyOf(slot));
    },
};
