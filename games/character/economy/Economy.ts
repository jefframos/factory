export interface CurrencyDefinition {
    id: string;
    label: string;
    icon: string;
    color: number;
    initial: number;
}
export interface EconomyItem {
    id: string;
    label: string;
    icon: string;
    description: string;
}
export interface EconomyReward {
    currencies?: Record<string, number>;
    items?: Record<string, number>;
}
export type OfferPrice = { currency: string; amount: number } | { ads: number } | { free: true };
export interface EconomyOffer {
    id: string;
    title: string;
    description: string;
    icon: string;
    reward: EconomyReward;
    price: OfferPrice;
    repeatable?: boolean;
    /** First timer starts on account creation. Subsequent timers start on claim. Offline time counts. */
    chest?: { waitMs: number; skipWithAd: boolean };
    featured?: string;
    confetti?: boolean;
}
export interface EconomyWheelPrize {
    id: string;
    label: string;
    icon: string;
    weight: number;
    reward: EconomyReward;
    confetti?: boolean;
    chest?: boolean;
    pocketLabel?: string;
    shine?: boolean;
}
export interface EconomyWheelConfig {
    id: string;
    waitMs: number;
    allowRewarded: boolean;
    prizes: readonly EconomyWheelPrize[];
}
export interface EconomyRewardEvent {
    source: 'offer' | 'gameplay' | 'wheel';
    offerId?: string;
    title: string;
    icon?: string;
    reward: EconomyReward;
    confetti: boolean;
    chest?: boolean;
}
export interface EconomyLane {
    id: string;
    title: string;
    subtitle: string;
    tabLabel?: string;
    /** Currency + buttons jump to the matching lane. */
    currency?: string;
    offers: readonly EconomyOffer[];
}
export interface EconomyConfig {
    currencies: readonly CurrencyDefinition[];
    items: readonly EconomyItem[];
    lanes: readonly EconomyLane[];
    wheel?: EconomyWheelConfig;
}
export interface EconomySave {
    version: 1;
    balances: Record<string, number>;
    inventory: Record<string, number>;
    adProgress: Record<string, number>;
    claims: Record<string, number>;
    readyAt: Record<string, number>;
    /** External, idempotent purchases (e.g. customization). */
    entitlements: string[];
}
export interface EconomyHost {
    /** Resolve completed only after the SDK verifies completion, never when the ad merely closes. */
    rewarded(placement: string): Promise<'completed' | 'cancelled' | 'unavailable'>;
    /** Atomically persist the whole snapshot; reject on failure. */
    save(state: EconomySave): Promise<void>;
    report(error: unknown): void;
    now?(): number;
}
const identifier = (id: string): boolean => /^[a-zA-Z0-9][a-zA-Z0-9:_-]*$/.test(id) && !['constructor', 'prototype'].includes(id);
const entitlementId = (id: string): boolean => id.length > 0 && id.length <= 256 && !/[\u0000-\u001f]/.test(id);
function integer(value: number, min = 0): boolean { return Number.isSafeInteger(value) && value >= min; }
function checkedRecord(value: unknown): value is Record<string, number> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
        && Object.entries(value).every(([key, amount]) => identifier(key) && typeof amount === 'number' && integer(amount));
}
export function parseEconomySave(value: unknown): EconomySave {
    if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
        || !('balances' in value) || !checkedRecord(value.balances)
        || !('inventory' in value) || !checkedRecord(value.inventory)
        || !('adProgress' in value) || !checkedRecord(value.adProgress)
        || !('claims' in value) || !checkedRecord(value.claims)
        || !('readyAt' in value) || !checkedRecord(value.readyAt)
        || !('entitlements' in value) || !Array.isArray(value.entitlements)
        || !value.entitlements.every((id): id is string => typeof id === 'string' && entitlementId(id))
        || new Set(value.entitlements).size !== value.entitlements.length) throw new Error('Invalid economy save');
    return structuredClone({
        version: 1, balances: value.balances, inventory: value.inventory, adProgress: value.adProgress,
        claims: value.claims, readyAt: value.readyAt, entitlements: value.entitlements,
    });
}

/** Portable single-account economy. No UI, storage backend or platform SDK dependencies. */
export class Economy {
    private state: EconomySave;
    public busy = false;
    public revision = 0;
    public readonly config: EconomyConfig;
    private readonly rewardListeners = new Set<(event: EconomyRewardEvent) => void>();

    public constructor(config: EconomyConfig, public readonly host: EconomyHost, saved?: EconomySave) {
        this.config = structuredClone(config);
        const unique = (ids: string[]) => ids.every(identifier) && new Set(ids).size === ids.length;
        if (!config.currencies.length || !unique(config.currencies.map(c => c.id)) || !unique(config.items.map(i => i.id))
            || !unique(config.lanes.map(l => l.id)) || !unique(config.lanes.flatMap(l => l.offers.map(o => o.id)))
            || config.currencies.some(c => !integer(c.initial))) throw new Error('Invalid economy catalog identifiers or initial balances');
        for (const lane of config.lanes) {
            if (lane.currency && !config.currencies.some(c => c.id === lane.currency)) throw new Error('Unknown lane currency');
            for (const offer of lane.offers) {
                this.validateReward(offer.reward);
                if ('currency' in offer.price) {
                    const { currency, amount } = offer.price;
                    if (!config.currencies.some(c => c.id === currency) || !integer(amount, 1)) throw new Error('Invalid offer price');
                } else if ('ads' in offer.price) {
                    if (!integer(offer.price.ads, 1)) throw new Error('Invalid ad requirement');
                } else if (!('free' in offer.price) || offer.price.free !== true) throw new Error('Invalid offer price');
                if (offer.chest && (!integer(offer.chest.waitMs, 1) || !('free' in offer.price))) throw new Error('Timed chests require a positive wait and free claim');
            }
        }
        const wheel = this.config.wheel;
        if (wheel) {
            if (!identifier(wheel.id) || !integer(wheel.waitMs, 1) || wheel.prizes.length !== 8
                || !unique(wheel.prizes.map(prize => prize.id)) || this.offers.some(offer => offer.id === wheel.id)
                || wheel.prizes.some(prize => !integer(prize.weight, 1))
                || !integer(wheel.prizes.reduce((sum, prize) => sum + prize.weight, 0), 1)) throw new Error('Invalid reward wheel');
            for (const prize of wheel.prizes) this.validateReward(prize.reward);
        }
        const now = this.now();
        this.state = saved ? parseEconomySave(saved) : {
            version: 1, balances: {}, inventory: {}, adProgress: {}, claims: {}, readyAt: {}, entitlements: [],
        };
        for (const currency of config.currencies) this.state.balances[currency.id] ??= currency.initial;
        for (const item of config.items) this.state.inventory[item.id] ??= 0;
        for (const offer of this.offers) {
            if (offer.chest) {
                this.state.readyAt[offer.id] ??= now + offer.chest.waitMs;
                if (!integer(this.state.readyAt[offer.id])) throw new Error('Chest timer overflow');
            }
            const progress = this.state.adProgress[offer.id] ?? 0;
            if (progress && (!('ads' in offer.price) || progress >= offer.price.ads)) throw new Error(`Invalid saved ad progress: ${offer.id}`);
            if (!offer.repeatable && (this.state.claims[offer.id] ?? 0) > 1) throw new Error(`Invalid claim count: ${offer.id}`);
        }
        if (wheel) this.state.readyAt[wheel.id] ??= 0;
    }

    public get offers(): readonly EconomyOffer[] { return this.config.lanes.flatMap(l => l.offers); }
    public snapshot(): EconomySave { return structuredClone(this.state); }
    public now(): number {
        const now = this.host.now?.() ?? Date.now();
        if (!integer(now)) throw new Error('Economy clock must return non-negative integer milliseconds');
        return now;
    }
    public balance(id: string): number {
        if (!this.config.currencies.some(c => c.id === id)) throw new Error(`Unknown currency: ${id}`);
        return this.state.balances[id];
    }
    public owns(id: string): boolean { return (this.state.inventory[id] ?? 0) > 0; }
    public hasEntitlement(id: string): boolean { return this.state.entitlements.includes(id); }
    public offer(id: string): EconomyOffer {
        const offer = this.offers.find(o => o.id === id);
        if (!offer) throw new Error(`Unknown economy offer: ${id}`);
        return offer;
    }
    public progress(id: string): number { this.offer(id); return this.state.adProgress[id] ?? 0; }
    public claimed(id: string): boolean { this.offer(id); return (this.state.claims[id] ?? 0) > 0; }
    public remaining(id: string): number {
        const offer = this.offer(id);
        return offer.chest ? Math.max(0, this.state.readyAt[id] - this.now()) : 0;
    }
    public async persist(): Promise<void> { await this.transaction(async () => { await this.commit(this.snapshot()); }); }
    public onReward(listener: (event: EconomyRewardEvent) => void): () => void {
        this.rewardListeners.add(listener);
        return () => this.rewardListeners.delete(listener);
    }
    public wheelRemaining(): number {
        const wheel = this.config.wheel;
        if (!wheel) throw new Error('No reward wheel configured');
        return Math.max(0, this.state.readyAt[wheel.id] - this.now());
    }
    public async spinWheel(useAd = false, random: () => number = Math.random): Promise<{ prize: EconomyWheelPrize; index: number } | 'cancelled'> {
        return this.transaction(async () => {
            const wheel = this.config.wheel;
            if (!wheel) throw new Error('No reward wheel configured');
            if (useAd) {
                if (!wheel.allowRewarded) throw new Error('Rewarded wheel spins are disabled');
                const result = await this.host.rewarded(`economy:wheel:${wheel.id}`);
                if (result === 'unavailable') throw new Error('Rewarded ad unavailable. Please try again later.');
                if (result !== 'completed') return 'cancelled';
            } else if (this.wheelRemaining() > 0) throw new Error('The next free spin is still charging');
            const roll = random();
            if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw new Error('Invalid wheel random sample');
            const total = wheel.prizes.reduce((sum, prize) => sum + prize.weight, 0);
            let remaining = roll * total;
            const index = wheel.prizes.findIndex(prize => (remaining -= prize.weight) < 0);
            if (index < 0) throw new Error('Could not select wheel prize');
            const prize = wheel.prizes[index];
            const next = this.snapshot();
            this.reward(next, prize.reward);
            next.claims[wheel.id] = (next.claims[wheel.id] ?? 0) + 1;
            if (!integer(next.claims[wheel.id])) throw new Error('Wheel claim count overflow');
            if (!useAd) {
                next.readyAt[wheel.id] = this.now() + wheel.waitMs;
                if (!integer(next.readyAt[wheel.id])) throw new Error('Wheel timer overflow');
            }
            await this.commit(next, { source: 'wheel', title: prize.label, icon: prize.icon,
                reward: prize.reward, confetti: !!prize.confetti, chest: !!prize.chest });
            return { prize, index };
        });
    }
    /** Gameplay earnings/quest rewards. Replaying a receipt never awards twice. */
    public async grant(receipt: string, reward: EconomyReward, presentation?: { title?: string; icon?: string; confetti?: boolean }): Promise<void> {
        if (!entitlementId(`grant:${receipt}`) || !receipt) throw new Error('Invalid reward receipt');
        this.validateReward(reward);
        await this.transaction(async () => {
            const id = `grant:${receipt}`;
            if (this.hasEntitlement(id)) return;
            const next = this.snapshot();
            this.reward(next, reward);
            next.entitlements.push(id);
            await this.commit(next, { source: 'gameplay', title: presentation?.title ?? 'REWARD!', icon: presentation?.icon,
                reward, confetti: presentation?.confetti ?? false });
        });
    }
    /**
     * Repeatable gameplay income (pickups, level rewards): no receipt is kept, so call it once per earning.
     * Silent (no reward event) unless `presentation` is given. Waits for an operation in progress instead of failing.
     */
    public async earn(reward: EconomyReward, presentation?: { title?: string; icon?: string; confetti?: boolean }): Promise<void> {
        this.validateReward(reward);
        while (this.busy) await new Promise(resolve => setTimeout(resolve, 16));
        await this.transaction(async () => {
            const next = this.snapshot();
            this.reward(next, reward);
            await this.commit(next, presentation ? { source: 'gameplay', title: presentation.title ?? 'REWARD!', icon: presentation.icon,
                reward, confetti: presentation.confetti ?? false } : undefined);
        });
    }
    public async claim(id: string, skipWait = false): Promise<'granted' | 'progress' | 'cancelled'> {
        return this.transaction(async () => {
            const offer = this.offer(id);
            if (this.claimed(id) && !offer.repeatable) throw new Error('This offer has already been claimed');
            const waiting = this.remaining(id) > 0;
            if (skipWait && (!waiting || !offer.chest?.skipWithAd)) throw new Error('Ad skip is not available');
            if (waiting && !skipWait) throw new Error('This chest is still charging');
            const next = this.snapshot();
            if ('ads' in offer.price || skipWait) {
                const result = await this.host.rewarded(`economy:${id}`);
                if (result === 'unavailable') throw new Error('Rewarded ad unavailable. Please try again later.');
                if (result !== 'completed') return 'cancelled';
                if ('ads' in offer.price) {
                    const progress = this.progress(id) + 1;
                    if (progress < offer.price.ads) {
                        next.adProgress[id] = progress;
                        await this.commit(next);
                        return 'progress';
                    }
                    next.adProgress[id] = 0;
                }
            } else if ('currency' in offer.price) this.debit(next, offer.price.currency, offer.price.amount);
            this.reward(next, offer.reward);
            next.claims[id] = (next.claims[id] ?? 0) + 1;
            if (!integer(next.claims[id])) throw new Error('Claim count overflow');
            if (offer.chest) {
                next.readyAt[id] = this.now() + offer.chest.waitMs;
                if (!integer(next.readyAt[id])) throw new Error('Chest timer overflow');
            }
            await this.commit(next, { source: 'offer', offerId: id, title: offer.title, icon: offer.icon, reward: offer.reward, confetti: !!offer.confetti, chest: !!offer.chest });
            return 'granted';
        });
    }
    public async acquireEntitlement(id: string, price: { currency: string; amount: number } | 'rewarded'): Promise<'granted' | 'cancelled'> {
        if (!entitlementId(id)) throw new Error('Invalid entitlement identifier');
        return this.transaction(async () => {
            if (this.hasEntitlement(id)) return 'granted';
            const next = this.snapshot();
            if (price === 'rewarded') {
                const result = await this.host.rewarded(`cosmetic:${id}`);
                if (result === 'unavailable') throw new Error('Rewarded ad unavailable. Please try again later.');
                if (result !== 'completed') return 'cancelled';
            } else this.debit(next, price.currency, price.amount);
            next.entitlements.push(id);
            await this.commit(next);
            return 'granted';
        });
    }
    private validateReward(reward: EconomyReward): void {
        let count = 0;
        for (const [entries, definitions] of [
            [reward.currencies, this.config.currencies], [reward.items, this.config.items],
        ] as const) {
            for (const [id, amount] of Object.entries(entries ?? {})) {
                if (!definitions.some(d => d.id === id) || !integer(amount, 1)) throw new Error(`Invalid reward: ${id}`);
                count++;
            }
        }
        if (!count) throw new Error('An offer must have at least one reward');
    }
    private debit(state: EconomySave, currency: string, amount: number): void {
        this.balance(currency);
        if (!integer(amount, 1)) throw new Error('Invalid currency amount');
        if (state.balances[currency] < amount) throw new Error(`Not enough ${this.config.currencies.find(c => c.id === currency)!.label}`);
        state.balances[currency] -= amount;
    }
    private reward(state: EconomySave, reward: EconomyReward): void {
        for (const [entries, target] of [[reward.currencies, state.balances], [reward.items, state.inventory]] as const) {
            for (const [id, amount] of Object.entries(entries ?? {})) {
                const value = (target[id] ?? 0) + amount;
                if (!integer(value)) throw new Error(`Reward balance overflow: ${id}`);
                target[id] = value;
            }
        }
    }
    private async commit(next: EconomySave, reward?: EconomyRewardEvent): Promise<void> {
        await this.host.save(structuredClone(next));
        this.state = next;
        this.revision++;
        if (reward) for (const listener of this.rewardListeners) {
            try { listener(structuredClone(reward)); } catch (error) { this.host.report(error); }
        }
    }
    private async transaction<T>(work: () => Promise<T>): Promise<T> {
        if (this.busy) throw new Error('Wait for the current economy operation');
        this.busy = true;
        try { return await work(); } finally { this.busy = false; }
    }
}
