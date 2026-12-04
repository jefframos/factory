import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Economy, parseEconomySave, type EconomyConfig, type EconomyHost, type EconomySave } from '../economy/Economy';
import { createDemoEconomy, DEMO_ECONOMY } from '../economy/demo';

function fixture(config: EconomyConfig = DEMO_ECONOMY, saved?: EconomySave) {
    let time = 1000000, fail = false, result: 'completed' | 'cancelled' | 'unavailable' = 'completed';
    const writes: EconomySave[] = [], placements: string[] = [];
    const host: EconomyHost = {
        now: () => time,
        async save(state) { if (fail) throw new Error('Storage unavailable'); writes.push(state); },
        async rewarded(placement) { placements.push(placement); return result; },
        report(error) { throw error; },
    };
    const economy = new Economy(config, host, saved);
    return { economy, host, writes, placements,
        advance(ms: number) { time += ms; },
        fail(on: boolean) { fail = on; },
        ad(next: typeof result) { result = next; },
    };
}

test('wheel commits prize and exact offline cooldown together, with no free replay after reload', async () => {
    const f = fixture();
    assert.equal(f.economy.wheelRemaining(), 0);
    const before = f.economy.balance('coins');
    const result = await f.economy.spinWheel(false, () => 0);
    assert.notEqual(result, 'cancelled');
    if (result === 'cancelled') throw new Error('Expected prize');
    assert.equal(result.index, 0);
    assert.equal(f.economy.balance('coins'), before + 150);
    assert.equal(f.writes.length, 1);
    assert.equal(f.economy.wheelRemaining(), 300000);
    const resumed = fixture(DEMO_ECONOMY, f.writes[0]);
    await assert.rejects(resumed.economy.spinWheel(), /still charging/);
    resumed.advance(299999);
    assert.equal(resumed.economy.wheelRemaining(), 1);
    await assert.rejects(resumed.economy.spinWheel(), /still charging/);
    resumed.advance(1);
    assert.equal(resumed.economy.wheelRemaining(), 0);
    await resumed.economy.spinWheel(false, () => 0.999999);
    assert.equal(resumed.economy.balance('gems'), 25);
    assert.equal(resumed.economy.snapshot().claims['lucky-wheel'], 2);
});

test('wheel uses exact weighted boundaries and validates its catalog and random samples', async () => {
    const config = structuredClone(DEMO_ECONOMY);
    config.wheel!.prizes.forEach(prize => { prize.weight = 1; });
    for (let index = 0; index < 8; index++) {
        const f = fixture(config);
        const result = await f.economy.spinWheel(false, () => index / 8);
        assert.notEqual(result, 'cancelled');
        if (result !== 'cancelled') assert.equal(result.index, index);
    }
    for (const roll of [-1, 1, NaN, Infinity]) {
        const f = fixture();
        await assert.rejects(f.economy.spinWheel(false, () => roll), /random sample/);
        assert.equal(f.writes.length, 0);
    }
    assert.throws(() => fixture({ ...config, wheel: { ...config.wheel!, prizes: config.wheel!.prizes.slice(1) } }), /Invalid reward wheel/);
    assert.throws(() => fixture({ ...config, wheel: { ...config.wheel!, id: 'coins-ad' } }), /Invalid reward wheel/);
    assert.throws(() => fixture({ ...config, wheel: { ...config.wheel!, waitMs: 0 } }), /Invalid reward wheel/);
});

test('rewarded wheel spins require completion and do not delay the next timed free spin', async () => {
    const f = fixture();
    await f.economy.spinWheel(false, () => 0);
    f.advance(12345);
    const remaining = f.economy.wheelRemaining();
    const before = f.economy.snapshot();
    f.ad('cancelled');
    assert.equal(await f.economy.spinWheel(true), 'cancelled');
    assert.deepEqual(f.economy.snapshot(), before);
    f.ad('unavailable');
    await assert.rejects(f.economy.spinWheel(true), /unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    f.ad('completed');
    await f.economy.spinWheel(true, () => 0);
    assert.equal(f.economy.wheelRemaining(), remaining);
    assert.equal(f.economy.balance('coins'), 2300);
    assert.equal(f.placements[0], 'economy:wheel:lucky-wheel');
    const config = structuredClone(DEMO_ECONOMY);
    config.wheel!.allowRewarded = false;
    await assert.rejects(fixture(config).economy.spinWheel(true), /disabled/);
});

test('wheel persistence failure and concurrent attempts cannot grant or consume a second spin', async () => {
    const f = fixture();
    const before = f.economy.snapshot();
    f.fail(true);
    await assert.rejects(f.economy.spinWheel(), /Storage unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    assert.equal(f.economy.busy, false);
    f.fail(false);
    const first = f.economy.spinWheel(false, () => 0);
    await assert.rejects(f.economy.spinWheel(), /current economy operation/);
    await first;
    assert.equal(f.economy.balance('coins'), 2150);
    assert.equal(f.writes.length, 1);
});

test('reward presentation fires once, after persistence, never for partial ads, failures or duplicate receipts', async () => {
    const f = fixture();
    const events: string[] = [];
    const unsubscribe = f.economy.onReward(event => {
        assert.equal(f.writes.at(-1)?.balances.coins, f.economy.balance('coins'));
        events.push(event.offerId ?? event.source);
        event.reward.currencies = { coins: 999999 };
    });
    await f.economy.claim('coins-stack');
    await f.economy.claim('coins-stack');
    assert.deepEqual(events, []);
    await f.economy.claim('coins-stack');
    assert.deepEqual(events, ['coins-stack']);
    f.fail(true);
    await assert.rejects(f.economy.claim('coins-ad'));
    assert.equal(events.length, 1);
    f.fail(false);
    await f.economy.grant('test-reward-feedback', { currencies: { coins: 5 } });
    await f.economy.grant('test-reward-feedback', { currencies: { coins: 5 } });
    await f.economy.spinWheel(false, () => 0);
    assert.deepEqual(events, ['coins-stack', 'gameplay', 'wheel']);
    assert.equal(f.economy.balance('coins'), 3655);
    unsubscribe();
    await f.economy.claim('coins-ad');
    assert.equal(events.length, 3);
});

test('economy validates catalogs and saves and returns independent snapshots', () => {
    const { economy } = fixture();
    assert.equal(economy.balance('coins'), 2000);
    assert.equal(economy.balance('cash'), 150);
    assert.equal(economy.balance('gems'), 10);
    const snapshot = economy.snapshot();
    snapshot.balances.coins = 0;
    assert.equal(economy.balance('coins'), 2000);
    assert.throws(() => economy.balance('bad'), /Unknown currency/);
    assert.throws(() => parseEconomySave({}), /Invalid economy/);
    assert.throws(() => parseEconomySave({ ...snapshot, balances: { coins: -1 } }), /Invalid economy/);
    assert.throws(() => parseEconomySave({ ...snapshot, balances: { coins: Infinity } }), /Invalid economy/);
    assert.throws(() => fixture({ ...DEMO_ECONOMY, currencies: [...DEMO_ECONOMY.currencies, DEMO_ECONOMY.currencies[0]] }), /Invalid economy/);
    assert.throws(() => fixture({ ...DEMO_ECONOMY, lanes: [{ id: 'bad', title: '', subtitle: '', offers: [
        { id: 'bad', title: '', description: '', icon: '', price: { ads: 0 }, reward: { currencies: { coins: 1 } } },
    ] }] }), /Invalid ad requirement/);
    assert.throws(() => fixture({ ...DEMO_ECONOMY, lanes: [{ id: 'bad', title: '', subtitle: '', offers: [
        { id: 'bad', title: '', description: '', icon: '', price: { ads: 1 }, reward: { items: { missing: 1 } } },
    ] }] }), /Invalid reward/);
});

test('multi-ad offers persist across sessions, grant only at threshold, and cannot double-claim', async () => {
    const f = fixture();
    assert.equal(await f.economy.claim('coins-stack'), 'progress');
    assert.equal(f.economy.progress('coins-stack'), 1);
    assert.equal(f.economy.balance('coins'), 2000);
    const resumed = fixture(DEMO_ECONOMY, f.writes[0]);
    assert.equal(await resumed.economy.claim('coins-stack'), 'progress');
    assert.equal(await resumed.economy.claim('coins-stack'), 'granted');
    assert.equal(resumed.economy.balance('coins'), 3500);
    assert.equal(resumed.economy.progress('coins-stack'), 0);
    await assert.rejects(resumed.economy.claim('coins-stack'), /already been claimed/);
    assert.equal(resumed.placements.length, 2);
    assert.equal(await resumed.economy.claim('coins-ad'), 'granted');
    assert.equal(await resumed.economy.claim('coins-ad'), 'granted');
    assert.equal(resumed.economy.balance('coins'), 4100);
});

test('cancelled, unavailable and failed rewarded ads never change rewards or progress', async () => {
    const f = fixture(), before = f.economy.snapshot();
    f.ad('cancelled');
    assert.equal(await f.economy.claim('cash-stack'), 'cancelled');
    assert.deepEqual(f.economy.snapshot(), before);
    f.ad('unavailable');
    await assert.rejects(f.economy.claim('cash-stack'), /unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    f.host.rewarded = async () => { throw new Error('SDK failure'); };
    await assert.rejects(f.economy.claim('cash-stack'), /SDK failure/);
    assert.deepEqual(f.economy.snapshot(), before);
    assert.equal(f.economy.busy, false);
});

test('exchanges atomically debit one currency and grant another; insufficient funds change nothing', async () => {
    const f = fixture();
    await f.economy.claim('coins-exchange');
    assert.equal(f.economy.balance('cash'), 100);
    assert.equal(f.economy.balance('coins'), 2500);
    await f.economy.claim('cash-exchange');
    assert.equal(f.economy.balance('gems'), 5);
    assert.equal(f.economy.balance('cash'), 200);
    await f.economy.claim('cash-exchange');
    const before = f.economy.snapshot();
    await assert.rejects(f.economy.claim('cash-exchange'), /Not enough Gems/);
    assert.deepEqual(f.economy.snapshot(), before);
    assert.equal(f.placements.length, 0);
});

test('timed chests require the exact wait, count offline time, claim free and recharge from claim time', async () => {
    const f = fixture();
    assert.equal(f.economy.remaining('chest-wood'), 60000);
    await assert.rejects(f.economy.claim('chest-wood'), /still charging/);
    f.advance(59999);
    assert.equal(f.economy.remaining('chest-wood'), 1);
    await assert.rejects(f.economy.claim('chest-wood'), /still charging/);
    f.advance(1);
    assert.equal(await f.economy.claim('chest-wood'), 'granted');
    assert.equal(f.economy.balance('coins'), 2150);
    assert.equal(f.economy.balance('cash'), 160);
    assert.equal(f.economy.remaining('chest-wood'), 60000);
    assert.equal(f.placements.length, 0, 'Free claim must not play an ad');
    const resumed = fixture(DEMO_ECONOMY, f.economy.snapshot());
    resumed.advance(120000);
    assert.equal(resumed.economy.remaining('chest-wood'), 0, 'Elapsed wall-clock time must count across reloads');
});

test('optional chest ad skip awards once and resets timer; cancelled skip does neither', async () => {
    const f = fixture();
    f.ad('cancelled');
    const before = f.economy.snapshot();
    assert.equal(await f.economy.claim('chest-gold', true), 'cancelled');
    assert.deepEqual(f.economy.snapshot(), before);
    f.ad('completed');
    await f.economy.claim('chest-gold', true);
    assert.equal(f.economy.balance('coins'), 2600);
    assert.equal(f.economy.balance('gems'), 12);
    assert.equal(f.economy.remaining('chest-gold'), 300000);
    await assert.rejects(f.economy.claim('coins-ad', true), /skip is not available/);
});

test('item packs grant persistent inventory and bundle currencies without extra claims', async () => {
    const f = fixture();
    await f.economy.claim('item-pickaxe');
    assert(f.economy.owns('pickaxe'));
    assert.equal(f.economy.balance('cash'), 75);
    assert.equal(f.economy.balance('coins'), 2100);
    const resumed = fixture(DEMO_ECONOMY, f.economy.snapshot());
    assert(resumed.economy.owns('pickaxe'));
    await assert.rejects(resumed.economy.claim('item-pickaxe'), /already been claimed/);
});

test('storage failures surface without mutating state or keeping the transaction lock', async () => {
    const f = fixture(), before = f.economy.snapshot();
    f.fail(true);
    await assert.rejects(f.economy.claim('coins-exchange'), /Storage unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    await assert.rejects(f.economy.claim('cash-stack'), /Storage unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    assert.equal(f.economy.busy, false);
    f.fail(false);
    await f.economy.claim('coins-exchange');
    assert.equal(f.economy.balance('coins'), 2500);
});

test('one shared transaction lock prevents concurrent spending and ad requests', async () => {
    const f = fixture();
    let finish!: (value: 'completed') => void;
    f.host.rewarded = () => new Promise(resolve => { finish = resolve; });
    const pending = f.economy.claim('coins-ad');
    await assert.rejects(f.economy.claim('coins-ad'), /current economy operation/);
    await assert.rejects(f.economy.acquireEntitlement('block:hat:one', { currency: 'coins', amount: 100 }), /current economy operation/);
    finish('completed');
    await pending;
    assert.equal(f.economy.balance('coins'), 2300);
});

test('cosmetic entitlements share the wallet, remain idempotent and recover after wardrobe-save failure', async () => {
    const f = fixture();
    assert.equal(await f.economy.acquireEntitlement('block:shirt:#abcdef', { currency: 'coins', amount: 175 }), 'granted');
    assert.equal(f.economy.balance('coins'), 1825);
    const resumed = fixture(DEMO_ECONOMY, f.economy.snapshot());
    assert.equal(await resumed.economy.acquireEntitlement('block:shirt:#abcdef', { currency: 'coins', amount: 175 }), 'granted');
    assert.equal(resumed.economy.balance('coins'), 1825);
    f.ad('cancelled');
    assert.equal(await f.economy.acquireEntitlement('block:hat:test', 'rewarded'), 'cancelled');
    assert.equal(f.economy.hasEntitlement('block:hat:test'), false);
    await assert.rejects(f.economy.acquireEntitlement('x', { currency: 'coins', amount: -1 }), /Invalid currency/);
});

test('overflow and invalid saved ad progress are explicit errors, not success-shaped fallbacks', async () => {
    const f = fixture(), saved = f.economy.snapshot();
    saved.balances.coins = Number.MAX_SAFE_INTEGER;
    const overflow = fixture(DEMO_ECONOMY, saved);
    await assert.rejects(overflow.economy.claim('coins-ad'), /overflow/);
    assert.equal(overflow.economy.balance('coins'), Number.MAX_SAFE_INTEGER);
    saved.adProgress['coins-stack'] = 3;
    assert.throws(() => fixture(DEMO_ECONOMY, saved), /Invalid saved ad progress/);
});

test('host gameplay rewards support multiple currencies/items and idempotent persistent receipts', async () => {
    const f = fixture();
    const reward = { currencies: { coins: 25, gems: 2 }, items: { sword: 1 } };
    await f.economy.grant('quest-1', reward);
    await f.economy.grant('quest-1', reward);
    assert.equal(f.economy.balance('coins'), 2025);
    assert.equal(f.economy.balance('gems'), 12);
    assert.equal(f.economy.snapshot().inventory.sword, 1);
    const resumed = fixture(DEMO_ECONOMY, f.economy.snapshot());
    await resumed.economy.grant('quest-1', reward);
    assert.equal(resumed.economy.balance('coins'), 2025);
    await assert.rejects(resumed.economy.grant('quest-bad', { currencies: { coins: 0 } }), /Invalid reward/);
    await assert.rejects(resumed.economy.grant('quest-unknown', { items: { missing: 1 } }), /Invalid reward/);
    await assert.rejects(resumed.economy.grant('', reward), /Invalid reward receipt/);
    const before = f.economy.snapshot();
    f.fail(true);
    await assert.rejects(f.economy.grant('quest-retry', reward), /Storage unavailable/);
    assert.deepEqual(f.economy.snapshot(), before);
    f.fail(false);
    await f.economy.grant('quest-retry', reward);
    assert.equal(f.economy.balance('coins'), 2050);
});

test('new chest deadlines reject overflowing clocks instead of persisting an invalid timer', () => {
    const host: EconomyHost = {
        now: () => Number.MAX_SAFE_INTEGER,
        async save() {},
        async rewarded() { return 'cancelled'; },
        report(error) { throw error; },
    };
    assert.throws(() => new Economy(DEMO_ECONOMY, host), /Chest timer overflow/);
});

test('demo migration retains old coins/grants and new saves take precedence on reload', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const values = new Map<string, string>([['character.wardrobe.demo-account.v1',
        JSON.stringify({ coins: 321, grants: ['block:shirt:#abcdef'] })]]);
    const storage: Storage = {
        get length() { return values.size; },
        clear() { values.clear(); },
        getItem(key) { return values.get(key) ?? null; },
        setItem(key, value) { values.set(key, value); },
        removeItem(key) { values.delete(key); },
        key(index) { return [...values.keys()][index] ?? null; },
    };
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
    try {
        const host = fixture().host;
        const economy = await createDemoEconomy(host);
        assert.equal(economy.balance('coins'), 321);
        assert.equal(economy.balance('cash'), 150);
        assert(economy.hasEntitlement('block:shirt:#abcdef'));
        const deadlines = economy.snapshot().readyAt;
        await economy.acquireEntitlement('block:new-hat', { currency: 'coins', amount: 100 });
        const resumed = await createDemoEconomy(host);
        assert.equal(resumed.balance('coins'), 221);
        assert.deepEqual(resumed.snapshot().readyAt, deadlines);
        await resumed.acquireEntitlement('block:new-hat', { currency: 'coins', amount: 100 });
        assert.equal(resumed.balance('coins'), 221);
    } finally {
        if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
        else Reflect.deleteProperty(globalThis, 'localStorage');
    }
});
