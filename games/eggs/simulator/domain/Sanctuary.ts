// Sanctuary.ts: the shared rules of every game type, with no 3D, no HUD and no SDK in it. It owns one save's state
// and changes it only through its commands (catch, place, sell, buy, train...), each checked and answered with a
// Result; listeners hear what happened. Coins are kept in thousandths (whole numbers), shown rounded.

import type { Appearance, Balance, Biome, Size, Species } from '../config/balance';
import { boostFor, mix, resolveCatch, type Resolved } from './resolve';

export interface Creature {
    id: string;
    species: string;
    appearance: Appearance;
    size: Size;
    /** Its colour (Balance.colorVariants: 0 or absent, the species' own). */
    variant?: number;
    protected: boolean;
    /** Catch number (1 = the first). */
    caught: number;
}

export interface SaveData {
    version: 1;
    variant: string;
    seed: number;
    coinsMilli: number;
    power: number;
    gearTier: number;
    trainingTier: number;
    pens: number;
    creatures: Creature[];
    /** Creature ids in pens (earning). The rest of `creatures` is in storage. */
    placed: string[];
    discovered: string[];
    unlocked: string[];
    milestones: string[];
    catches: number;
    reps: number;
    tutorial: string;
    savedAt: number;
    /** Creature ids following the player (pets: a coin bonus each). Older saves: filled in as []. */
    following: string[];
    rebirths: number;
    /** The daily reward: the last day it was counted (YYYY-MM-DD, the player's own) and the streak then. */
    daily?: { day: string; streak: number };
    /** Egg Run's own one-time steps (older saves: none). */
    run?: RunProgress;
    /** Egg Run: eggs home and waiting to hatch (older saves: none). */
    incubating?: Incubating[];
    /** Egg Run's faster eggs and coin boost tiers (0 or absent: none bought). Back to 0 on rebirth, as luck and the treadmill. */
    hatchTier?: number;
    coinTier?: number;
    /** Egg Run's wings (the wing stands): the ids owned and the pair worn (older saves: none). Kept through rebirth. */
    wings?: { owned: string[]; worn?: string };
}

/**
 * An egg brought home, waiting to hatch (Egg Run, with the preset's `incubate`): its catch is counted (its number and
 * id taken) but it's an animal only once hatched, after `readyAt` (ms, real time: it keeps going while away) and the
 * player comes back to it.
 */
export interface Incubating { id: string; caught: number; rolled: Resolved; biome: string; readyAt: number; super?: boolean }

/**
 * Egg Run's one-time steps, by meaning (never a step number): `chaseIntro` the gentle first chase, 'done' once escaped
 * and delivered (its bonus paid then, once), 'skipped' for a save that was past it before it existed (no bonus).
 */
export interface RunProgress { chaseIntro?: 'done' | 'skipped' }

export type Result<T = void> = { ok: true; value: T } | { ok: false; reason: Refusal };
export type Refusal = 'coins' | 'full' | 'max' | 'unknown' | 'protected' | 'last-of-species' | 'locked' | 'settled' | 'pens-full' | 'not-placed' | 'busy' | 'slots';

export type SanctuaryEvent =
    | { type: 'coins'; coins: number }
    | { type: 'caught'; creature: Creature; isNew: boolean; placed: boolean }
    | { type: 'placed' | 'stored'; creature: Creature }
    | { type: 'sold'; creature: Creature; coins: number }
    | { type: 'bought'; what: 'gear' | 'training' | 'pen' | 'hatch' | 'coins'; tier: number }
    | { type: 'rep'; power: number }
    | { type: 'unlocked'; biome: Biome }
    | { type: 'milestone'; id: string; coins: number }
    | { type: 'following'; ids: readonly string[] }
    | { type: 'rebirth'; rebirths: number }
    | { type: 'gift'; source: 'playtime' | 'daily'; coins: number; day?: number }
    | { type: 'progress' };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const no = (reason: Refusal): { ok: false; reason: Refusal } => ({ ok: false, reason });

export function newSave(balance: Balance, variant: string, seed: number, now: number): SaveData {
    return {
        version: 1, variant, seed: seed >>> 0, coinsMilli: Math.round(balance.startCoins * 1000), power: balance.startPower,
        gearTier: 1, trainingTier: 1, pens: balance.pens.start, creatures: [], placed: [], discovered: [],
        unlocked: balance.biomes.filter(b => b.power <= balance.startPower).map(b => b.id), milestones: [],
        catches: 0, reps: 0, tutorial: 'start', savedAt: now, following: [], rebirths: 0,
    };
}

export class Sanctuary {
    private readonly listeners = new Set<(event: SanctuaryEvent) => void>();
    /** Catches started and not yet settled (only one at a time: a second tap waits). */
    private pending?: number;
    private nextAttempt = 1;
    /** Income below a thousandth of a coin, carried to the next tick. */
    private carry = 0;

    public constructor(public readonly balance: Balance, private readonly state: SaveData) {}

    public get save(): Readonly<SaveData> { return this.state; }
    public get coins(): number { return Math.floor(this.state.coinsMilli / 1000); }
    public get power(): number { return this.state.power; }

    public on(listener: (event: SanctuaryEvent) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private emit(event: SanctuaryEvent): void {
        for (const listener of this.listeners) listener(event);
    }

    // ---- reading ----

    public species(id: string): Species | undefined { return this.balance.species.find(s => s.id === id); }
    public creature(id: string): Creature | undefined { return this.state.creatures.find(c => c.id === id); }
    public isPlaced(id: string): boolean { return this.state.placed.includes(id); }
    public get stored(): Creature[] { return this.state.creatures.filter(c => !this.isPlaced(c.id)); }

    /** Coins per second this creature makes when in a pen. */
    public incomeOf(c: Creature): number {
        const s = this.species(c.species);
        return s ? s.income * this.balance.appearanceIncome[c.appearance] * this.balance.sizeIncome[c.size] * this.variantIncome(c) : 0;
    }

    public sellValueOf(c: Creature): number {
        const s = this.species(c.species);
        return s ? Math.round(s.sell * this.balance.appearanceIncome[c.appearance] * this.balance.sizeIncome[c.size] * this.variantIncome(c)) : 0;
    }

    /** Its colour's multiplier (Balance.colorVariants; 1: the species' own colour, or none). */
    public variantIncome(c: { variant?: number }): number { return this.balance.colorVariants?.income[c.variant ?? 0] ?? 1; }

    /** All coin income, the pens' animals together, times the pets' bonus and the rebirths'. */
    public get incomePerSecond(): number {
        let sum = 0;
        for (const id of this.state.placed) { const c = this.creature(id); if (c) sum += this.incomeOf(c); }
        return sum * this.incomeMultiplier;
    }

    // ---- pets and rebirth ----

    /** How many pets can follow now. */
    public get followSlots(): number {
        const f = this.balance.follow;
        return Math.min(f.maxSlots, f.slots + this.state.rebirths);
    }
    public isFollowing(id: string): boolean { return this.state.following.includes(id); }
    /** A pet's bonus to all coin income (0.12: +12%). */
    public followBonusOf(c: Creature): number {
        const s = this.species(c.species);
        return s ? this.balance.follow.bonus[s.rarity] * this.balance.follow.look[c.appearance] : 0;
    }
    /** The pets' bonus together (0.25: +25%). */
    public get followBonus(): number {
        let sum = 0;
        for (const id of this.state.following) { const c = this.creature(id); if (c) sum += this.followBonusOf(c); }
        return sum;
    }
    public get rebirthIncome(): number { return 1 + this.state.rebirths * this.balance.rebirth.income; }
    public get rebirthPower(): number { return 1 + this.state.rebirths * this.balance.rebirth.power; }
    /** Everything multiplying coin income: rebirths × (1 + the pets' bonus). */
    public get incomeMultiplier(): number { return this.rebirthIncome * (1 + this.followBonus) * this.coinBoost; }
    /** The coin boost's multiplier (1: none). */
    public get coinBoost(): number { return 1 + (this.state.coinTier ?? 0) * (this.balance.coinBoost?.per ?? 0); }
    /** The hatch wait's multiplier from faster eggs (1: none). */
    public get hatchScale(): number { return (1 - (this.balance.hatchSpeed?.cut ?? 0)) ** (this.state.hatchTier ?? 0); }
    /** Coins the next rebirth needs. */
    public get rebirthCost(): number {
        return Math.round(this.balance.rebirth.cost * Math.pow(this.balance.rebirth.growth, this.state.rebirths));
    }
    /** Rebirth is open (the last biome reached) and affordable. */
    public get canRebirth(): boolean { return this.rebirthOpen && this.coins >= this.rebirthCost; }
    /** The biome rebirth opens with (rebirth.opensWith, else the last). */
    public get rebirthBiome(): Biome | undefined {
        const b = this.balance;
        return b.biomes.find(x => x.id === b.rebirth.opensWith) ?? b.biomes[b.biomes.length - 1];
    }
    /** That biome is open: rebirth shows. */
    public get rebirthOpen(): boolean {
        const biome = this.rebirthBiome;
        return !!biome && this.state.unlocked.includes(biome.id);
    }

    /**
     * A pet follows (`on`) or stops. Refused when every slot's taken. A pet is either following or in a pen, never both:
     * following takes it out of its pen.
     */
    public follow(id: string, on: boolean): Result {
        const c = this.creature(id);
        if (!c) return no('unknown');
        if (on === this.isFollowing(id)) return ok(undefined);
        if (on && this.state.following.length >= this.followSlots) return no('slots');
        if (on && this.isPlaced(id)) this.withdraw(id);
        this.state.following = on ? [...this.state.following, id] : this.state.following.filter(x => x !== id);
        this.emit({ type: 'following', ids: this.state.following });
        return ok(undefined);
    }

    /** The best pets out of the pens follow (biggest bonus; ties: the earlier catch). */
    public followBest(): void {
        this.state.following = this.state.creatures.filter(c => !this.isPlaced(c.id))
            .sort((a, b) => this.followBonusOf(b) - this.followBonusOf(a) || a.caught - b.caught)
            .slice(0, this.followSlots).map(c => c.id);
        this.emit({ type: 'following', ids: this.state.following });
    }

    /**
     * Starts again, stronger: coins, power, treats, training, faster eggs, coin boost and biomes back to the start; the animals, pens, pets, book
     * and milestones kept. Refused until the rebirth biome (rebirthBiome) is open ('locked') and the coins are there ('coins').
     */
    public rebirth(): Result<number> {
        if (!this.rebirthOpen) return no('locked');
        if (this.coins < this.rebirthCost) return no('coins');
        const b = this.balance;
        this.state.rebirths++;
        this.state.coinsMilli = Math.round(b.startCoins * 1000);
        this.carry = 0;
        this.state.power = b.startPower;
        this.state.gearTier = 1;
        this.state.trainingTier = 1;
        this.state.hatchTier = 0;
        this.state.coinTier = 0;
        this.state.unlocked = b.biomes.filter(x => x.power <= b.startPower).map(x => x.id);
        this.emit({ type: 'rebirth', rebirths: this.state.rebirths });
        this.emit({ type: 'coins', coins: this.coins });
        return ok(this.state.rebirths);
    }

    // ---- gifts ----

    /** What a gift worth `incomeSeconds` of income (at least `min`) pays now. */
    public giftValue(gift: { min: number; income: number }): number {
        return Math.max(gift.min, Math.round(this.incomePerSecond * gift.income));
    }

    /** Playtime gift `index` (BALANCE.gifts): paid at once. */
    public claimGift(index: number): number {
        const gift = this.balance.gifts[index];
        if (!gift) return 0;
        const coins = this.giftValue(gift);
        this.addCoins(coins * 1000);
        this.emit({ type: 'gift', source: 'playtime', coins });
        return coins;
    }

    /**
     * The daily reward, once a day (`today`, `yesterday`: the player's own dates, YYYY-MM-DD). The first day played
     * only starts the count; each next day pays, the streak growing on consecutive days (a missed day: back to 1).
     */
    public claimDaily(today: string, yesterday: string): { day: number; coins: number } | undefined {
        const last = this.state.daily;
        if (last?.day === today) return undefined;
        if (!last) { this.state.daily = { day: today, streak: 0 }; return undefined; }
        const streak = last.day === yesterday ? last.streak + 1 : 1;
        this.state.daily = { day: today, streak };
        const reward = this.balance.daily[Math.min(streak, this.balance.daily.length) - 1];
        const coins = this.giftValue(reward);
        this.addCoins(coins * 1000);
        this.emit({ type: 'gift', source: 'daily', coins, day: streak });
        return { day: streak, coins };
    }

    public get biomes(): Biome[] { return this.balance.biomes.filter(b => this.state.unlocked.includes(b.id)); }
    public get nextBiome(): Biome | undefined { return this.balance.biomes.find(b => !this.state.unlocked.includes(b.id)); }

    /** Cost of the next tier, or undefined at the top. */
    public get gearCost(): number | undefined { return this.balance.gearCosts[this.state.gearTier]; }
    public get trainingCost(): number | undefined { return this.balance.trainingCosts[this.state.trainingTier]; }
    public get penCost(): number | undefined { return this.balance.pens.costs[this.state.pens - this.balance.pens.start]; }
    public get hatchCost(): number | undefined { return this.balance.hatchSpeed?.costs[this.state.hatchTier ?? 0]; }
    public get coinBoostCost(): number | undefined { return this.balance.coinBoost?.costs[this.state.coinTier ?? 0]; }
    public get powerPerRep(): number { return this.balance.powerPerRep[this.state.trainingTier - 1]; }

    // ---- time ----

    /** Pays the income for this much time (seconds, any frame rate: the total is the same). */
    public tick(seconds: number): void {
        if (!(seconds > 0) || !Number.isFinite(seconds)) return;
        const earned = this.incomePerSecond * 1000 * seconds + this.carry;
        const whole = Math.floor(earned);
        this.carry = earned - whole;
        if (whole > 0) this.addCoins(whole);
    }

    /** Coins for time away (savedAt → now): the offline share, capped; paid once (savedAt moves to now). */
    public claimOffline(now: number): number {
        const away = Math.min(this.balance.offline.capSeconds, Math.max(0, (now - this.state.savedAt) / 1000));
        this.state.savedAt = Math.max(this.state.savedAt, now);
        const milli = Math.floor(this.incomePerSecond * this.balance.offline.share * away * 1000);
        if (milli > 0) this.addCoins(milli);
        return Math.floor(milli / 1000);
    }

    public markSaved(now: number): void { this.state.savedAt = now; }

    private addCoins(milli: number): void {
        this.state.coinsMilli = Math.max(0, this.state.coinsMilli + Math.round(milli));
        this.emit({ type: 'coins', coins: this.coins });
    }

    private spend(coins: number): boolean {
        const milli = Math.round(coins * 1000);
        if (this.state.coinsMilli < milli) return false;
        this.addCoins(-milli);
        return true;
    }

    // ---- catching ----

    /** A catch begins (the throw, the cast...): refused when storage is full or one is already flying. */
    public beginCatch(): Result<number> {
        if (this.pending !== undefined) return no('busy');
        if (this.state.creatures.length >= this.balance.capacity) return no('full');
        this.pending = this.nextAttempt++;
        return ok(this.pending);
    }

    public cancelCatch(attempt: number): void {
        if (this.pending === attempt) this.pending = undefined;
    }

    /**
     * An egg decided ahead (Egg Run's nests show theirs before it's taken): the same dice as a catch, on its own `salt`.
     * `first`: the guaranteed first animal (the tutorial's nest, before any catch). `bonus`: luck on top (a better nest).
     */
    public previewCatch(biome: string, quality: number, salt: number, first = false, bonus = 0): Resolved {
        if (first) return { ...this.balance.guarantees.first };
        const open = this.state.unlocked.includes(biome) ? biome : this.state.unlocked[this.state.unlocked.length - 1];
        return resolveCatch(this.balance, open, boostFor(this.balance, this.state.gearTier, quality) + Math.max(0, bonus), mix(this.state.seed, 0x5eed, salt));
    }

    /**
     * The catch landed in `biome` with this quality (0..1). Gives exactly one creature per attempt; into a free pen
     * when `autoPlace` and there is one, else storage. A biome not open yet counts as the furthest open one. `preset`:
     * the creature was decided ahead (previewCatch) and shown: it's that one (no other guarantee applies).
     */
    public settleCatch(attempt: number, biome: string, quality: number, autoPlace = true, preset?: Resolved): Result<Creature> {
        if (this.pending !== attempt) return no('settled');
        this.pending = undefined;
        const open = this.state.unlocked.includes(biome) ? biome : this.state.unlocked[this.state.unlocked.length - 1];
        const n = ++this.state.catches;
        const g = this.balance.guarantees;
        let rolled = preset ? { ...preset } : n === 1 ? { ...g.first } : resolveCatch(this.balance, open, boostFor(this.balance, this.state.gearTier, quality), mix(this.state.seed, n));
        if (!preset && n === g.giantOnCatch && (rolled.size === 'tiny' || rolled.size === 'normal')) rolled = { ...rolled, size: 'giant' };
        return ok(this.addCreature(`c${n}`, n, rolled, autoPlace));
    }

    /** The eggs waiting to hatch (Egg Run). */
    public get incubating(): readonly Incubating[] { return this.state.incubating ?? []; }

    /**
     * Egg Run: the catch `attempt` reserved comes home as an egg that hatches at `readyAt` (ms, real time). Counted now
     * (its catch number and id), an animal only when hatched (hatch).
     */
    public incubate(attempt: number, biome: string, rolled: Resolved, readyAt: number, isSuper = false): Result<Incubating> {
        if (this.pending !== attempt) return no('settled');
        this.pending = undefined;
        const n = ++this.state.catches;
        const egg: Incubating = { id: `c${n}`, caught: n, rolled: { ...rolled }, biome, readyAt, ...(isSuper ? { super: true } : {}) };
        this.state.incubating = [...(this.state.incubating ?? []), egg];
        this.emit({ type: 'progress' });
        return ok(egg);
    }

    /** An egg waiting to hatch, hatched (once ready at `now`, ms): the animal, into a free pen if there is one, else storage. */
    public hatch(id: string, now: number): Result<Creature> {
        const egg = this.incubating.find(e => e.id === id);
        if (!egg) return no('unknown');
        if (egg.readyAt > now) return no('busy');
        this.state.incubating = this.incubating.filter(e => e !== egg);
        return ok(this.addCreature(egg.id, egg.caught, egg.rolled, true));
    }

    /** A new creature (catch number `n`): discovered, into a free pen when `autoPlace`, the catch's power. */
    private addCreature(id: string, n: number, rolled: Resolved, autoPlace: boolean): Creature {
        const creature: Creature = { id, ...rolled, protected: false, caught: n };
        this.state.creatures.push(creature);
        const isNew = !this.state.discovered.includes(creature.species);
        if (isNew) this.state.discovered.push(creature.species);
        const placed = autoPlace && this.state.placed.length < this.state.pens;
        if (placed) this.state.placed.push(creature.id);
        if (this.balance.powerPerCatch > 0) this.addPower(this.boosted(this.balance.powerPerCatch));
        this.emit({ type: 'caught', creature, isNew, placed });
        this.checkMilestones();
        return creature;
    }

    // ---- the sanctuary ----

    public place(id: string): Result {
        const c = this.creature(id);
        if (!c) return no('unknown');
        if (this.isPlaced(id)) return ok(undefined);
        if (this.state.placed.length >= this.state.pens) return no('pens-full');
        this.state.placed.push(id);
        if (this.isFollowing(id)) {
            this.state.following = this.state.following.filter(x => x !== id);
            this.emit({ type: 'following', ids: this.state.following });
        }
        this.emit({ type: 'placed', creature: c });
        this.checkMilestones();
        return ok(undefined);
    }

    public withdraw(id: string): Result {
        const c = this.creature(id);
        if (!c) return no('unknown');
        if (!this.isPlaced(id)) return no('not-placed');
        this.state.placed = this.state.placed.filter(x => x !== id);
        this.emit({ type: 'stored', creature: c });
        return ok(undefined);
    }

    public protect(id: string, on: boolean): Result {
        const c = this.creature(id);
        if (!c) return no('unknown');
        c.protected = on;
        return ok(undefined);
    }

    /**
     * Sells one. A protected creature is never sold; the last of its species needs `confirmed` (an in-game
     * confirm). The collection book keeps the species.
     */
    public sell(id: string, confirmed = false): Result<number> {
        const c = this.creature(id);
        if (!c) return no('unknown');
        if (c.protected) return no('protected');
        if (!confirmed && this.state.creatures.filter(x => x.species === c.species).length === 1) return no('last-of-species');
        const coins = this.sellValueOf(c);
        this.state.creatures = this.state.creatures.filter(x => x.id !== id);
        this.state.placed = this.state.placed.filter(x => x !== id);
        if (this.isFollowing(id)) {
            this.state.following = this.state.following.filter(x => x !== id);
            this.emit({ type: 'following', ids: this.state.following });
        }
        this.addCoins(coins * 1000);
        this.emit({ type: 'sold', creature: c, coins });
        return ok(coins);
    }

    /** Fills the pens with the best earners (ties: the earlier catch). */
    public equipBest(): void {
        const best = [...this.state.creatures]
            .sort((a, b) => this.incomeOf(b) - this.incomeOf(a) || a.caught - b.caught)
            .slice(0, this.state.pens).map(c => c.id);
        this.state.placed = best;
        if (this.state.following.some(id => best.includes(id))) {
            this.state.following = this.state.following.filter(id => !best.includes(id));
            this.emit({ type: 'following', ids: this.state.following });
        }
        this.checkMilestones();
    }

    // ---- shop and training ----

    public buyGear(): Result<number> {
        const cost = this.gearCost;
        if (cost === undefined) return no('max');
        if (!this.spend(cost)) return no('coins');
        this.state.gearTier++;
        this.emit({ type: 'bought', what: 'gear', tier: this.state.gearTier });
        return ok(this.state.gearTier);
    }

    public buyTraining(): Result<number> {
        const cost = this.trainingCost;
        if (cost === undefined) return no('max');
        if (!this.spend(cost)) return no('coins');
        this.state.trainingTier++;
        this.emit({ type: 'bought', what: 'training', tier: this.state.trainingTier });
        return ok(this.state.trainingTier);
    }

    public buyPen(): Result<number> {
        const cost = this.penCost;
        if (cost === undefined) return no('max');
        if (!this.spend(cost)) return no('coins');
        this.state.pens++;
        this.emit({ type: 'bought', what: 'pen', tier: this.state.pens });
        // (The new room is filled at once: the best animal in storage moves in, else it waits for the next hatch.)
        const stored = this.state.creatures
            .filter(c => !this.isPlaced(c.id) && !this.isFollowing(c.id))
            .sort((a, b) => this.incomeOf(b) - this.incomeOf(a) || a.caught - b.caught)[0];
        if (stored) this.place(stored.id);
        return ok(this.state.pens);
    }

    public buyHatchSpeed(): Result<number> {
        const cost = this.hatchCost;
        if (cost === undefined) return no('max');
        if (!this.spend(cost)) return no('coins');
        this.state.hatchTier = (this.state.hatchTier ?? 0) + 1;
        this.emit({ type: 'bought', what: 'hatch', tier: this.state.hatchTier });
        return ok(this.state.hatchTier);
    }

    public buyCoinBoost(): Result<number> {
        const cost = this.coinBoostCost;
        if (cost === undefined) return no('max');
        if (!this.spend(cost)) return no('coins');
        this.state.coinTier = (this.state.coinTier ?? 0) + 1;
        this.emit({ type: 'bought', what: 'coins', tier: this.state.coinTier });
        return ok(this.state.coinTier);
    }

    /** One finished training rep (the animation's, never a frame tick); `bonus`: power on top of the tier's. */
    public trainRep(bonus = 0): number {
        this.state.reps++;
        const gained = this.boosted(this.powerPerRep + Math.max(0, Math.floor(bonus)));
        this.addPower(gained);
        this.emit({ type: 'rep', power: this.state.power });
        return gained;
    }

    /** Coins spent outside the rules' own shop (the shop's shoes, hats and auras): false, and nothing taken, when there aren't enough. */
    public spendCoins(coins: number): boolean { return coins >= 0 && this.spend(coins); }

    /** Wings (the wing stands): owned, and the pair worn (undefined: none). */
    public ownsWing(id: string): boolean { return !!this.state.wings?.owned.includes(id); }
    public get wingWorn(): string | undefined { return this.state.wings?.worn; }
    /** Buys a pair of wings for `price` coins and wears it. */
    public buyWing(id: string, price: number): Result<string> {
        if (this.ownsWing(id)) return no('settled');
        if (!this.spendCoins(price)) return no('coins');
        const wings = this.state.wings ??= { owned: [] };
        wings.owned.push(id);
        wings.worn = id;
        return ok(id);
    }
    /** Wears an owned pair (undefined: takes them off). */
    public wearWing(id: string | undefined): void {
        if (id !== undefined && !this.ownsWing(id)) return;
        if (this.state.wings) this.state.wings.worn = id;
    }

    /** Dev and milestone grants: power and coins straight in. */
    public grant(coins: number, power = 0): void {
        if (coins > 0) this.addCoins(coins * 1000);
        if (power > 0) this.addPower(power);
    }

    public setTutorial(step: string): void { this.state.tutorial = step; }

    /** Power earned in play (Egg Run's delivery rewards): times the rebirths' multiplier; what was added. */
    public earnPower(power: number): number {
        if (!(power > 0)) return 0;
        const gained = this.boosted(Math.floor(power));
        this.addPower(gained);
        this.emit({ type: 'rep', power: this.state.power });
        return gained;
    }

    /** Marks an Egg Run one-time step (saved with the rest). */
    public setRunProgress(patch: RunProgress): void {
        this.state.run = { ...this.state.run, ...patch };
        this.emit({ type: 'progress' });
    }

    /** Power gained, times the rebirths' power multiplier (never less than without it). */
    public boosted(power: number): number { return Math.max(power, Math.round(power * this.rebirthPower)); }

    private addPower(amount: number): void {
        this.state.power += amount;
        for (const biome of this.balance.biomes) {
            if (biome.power <= this.state.power && !this.state.unlocked.includes(biome.id)) {
                this.state.unlocked.push(biome.id);
                this.emit({ type: 'unlocked', biome });
            }
        }
        this.checkMilestones();
    }

    private checkMilestones(): void {
        for (const m of this.balance.milestones) {
            if (this.state.milestones.includes(m.id)) continue;
            const r = m.rule;
            const done = r.kind === 'catches' ? this.state.catches >= r.count
                : r.kind === 'placed' ? this.state.placed.length >= r.count
                    : r.kind === 'species' ? this.state.discovered.length >= r.count
                        : this.state.unlocked.includes(r.biome);
            if (!done) continue;
            this.state.milestones.push(m.id);
            if (m.coins > 0) this.addCoins(m.coins * 1000);
            this.emit({ type: 'milestone', id: m.id, coins: m.coins });
        }
    }
}
