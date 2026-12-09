// Session.ts: one game type's save around the shared rules. Loads `eggs.<type>.v1` (a broken one is kept aside under
// `.bad`, never written over silently, and a fresh save starts), saves after anything that matters and every few
// seconds, pays the time away once on start. Storage is passed in (the platform's SaveStorage), so no SDK in here.

import { BALANCE, validateBalance, type Balance } from '../config/balance';
import { Sanctuary, newSave, type SaveData } from '../domain/Sanctuary';

export interface SaveStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
}

export const saveKey = (variant: string) => `eggs.${variant}.v1`;

function readSave(raw: string | null, variant: string): SaveData | undefined {
    if (!raw) return undefined;
    const data = JSON.parse(raw) as SaveData;
    if (data?.version !== 1) throw new Error(`Unknown save version ${String(data?.version)}`);
    if (data.variant !== variant) throw new Error(`Save is for ${data.variant}, not ${variant}`);
    for (const key of ['coinsMilli', 'power', 'gearTier', 'trainingTier', 'pens', 'catches'] as const) {
        if (!Number.isFinite(data[key]) || data[key] < 0) throw new Error(`Bad save value ${key}`);
    }
    if (!Array.isArray(data.creatures) || !Array.isArray(data.placed)) throw new Error('Bad save lists');
    // (Saves from before pets and rebirth.)
    const ids = new Set(data.creatures.map(c => c.id));
    data.following = Array.isArray(data.following) ? data.following.filter(id => ids.has(id)) : [];
    data.rebirths = Number.isSafeInteger(data.rebirths) && data.rebirths > 0 ? data.rebirths : 0;
    if (data.daily && (typeof data.daily.day !== 'string' || !Number.isFinite(data.daily.streak))) data.daily = undefined;
    // (Egg Run's one-time steps: an unknown value is dropped, never guessed.)
    if (data.run !== undefined && (typeof data.run !== 'object' || data.run === null)) data.run = undefined;
    if (data.run && data.run.chaseIntro !== undefined && data.run.chaseIntro !== 'done' && data.run.chaseIntro !== 'skipped') data.run = { ...data.run, chaseIntro: undefined };
    // (Eggs waiting to hatch: a malformed one is dropped.)
    if (data.incubating !== undefined) {
        data.incubating = Array.isArray(data.incubating) ? data.incubating.filter(e => e && typeof e.id === 'string' && Number.isFinite(e.readyAt)
            && Number.isSafeInteger(e.caught) && typeof e.biome === 'string' && !!e.rolled && typeof e.rolled.species === 'string') : undefined;
    }
    // (A creature's colour: anything but a whole number ≥ 0 is its species' own.)
    for (const c of data.creatures) if (c.variant !== undefined && !(Number.isSafeInteger(c.variant) && c.variant >= 0)) c.variant = 0;
    // (Faster eggs and coin boost: anything but a whole number ≥ 0 is none.)
    for (const key of ['hatchTier', 'coinTier'] as const) if (data[key] !== undefined && !(Number.isSafeInteger(data[key]) && data[key]! >= 0)) data[key] = 0;
    // (Wings: unknown ids are kept (a later build may sell them); a worn pair not owned is taken off.)
    if (data.wings !== undefined) {
        const owned = Array.isArray(data.wings?.owned) ? data.wings.owned.filter(id => typeof id === 'string') : [];
        data.wings = { owned, worn: typeof data.wings?.worn === 'string' && owned.includes(data.wings.worn) ? data.wings.worn : undefined };
    }
    return data;
}

export class Session {
    public readonly sanctuary: Sanctuary;
    /** Coins paid for the time away on this start (0: none). */
    public readonly offlineCoins: number;
    private dirty = false;
    private sinceSave = 0;
    private wiped = false;

    public constructor(public readonly variant: string, private readonly store: SaveStore, balance: Balance = BALANCE,
        now = Date.now()) {
        validateBalance(balance);
        const key = saveKey(variant);
        let data: SaveData | undefined;
        try {
            data = readSave(store.getItem(key), variant);
        } catch (error) {
            console.warn('Eggs: save unreadable, kept aside as', `${key}.bad`, error);
            const raw = store.getItem(key);
            if (raw) store.setItem(`${key}.bad`, raw);
        }
        this.sanctuary = new Sanctuary(balance, data ?? newSave(balance, variant, (Math.random() * 2 ** 32) >>> 0, now));
        this.offlineCoins = data ? this.sanctuary.claimOffline(now) : 0;
        this.sanctuary.on(event => { if (event.type !== 'coins') this.dirty = true; });
        this.save(now);
    }

    /** Income for the frame, and a save every few seconds (or sooner after a change). */
    public update(seconds: number): void {
        this.sanctuary.tick(seconds);
        this.sinceSave += seconds;
        if ((this.dirty && this.sinceSave > 1) || this.sinceSave > 6) this.save();
    }

    public save(now = Date.now()): void {
        if (this.wiped) return;
        this.sanctuary.markSaved(now);
        this.store.setItem(saveKey(this.variant), JSON.stringify(this.sanctuary.save));
        this.dirty = false;
        this.sinceSave = 0;
    }

    /** Dev: wipe this type's save (the page reloads after). */
    public reset(): void {
        this.wiped = true;
        this.store.removeItem(saveKey(this.variant));
    }
}
