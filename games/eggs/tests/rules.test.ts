// rules.test.ts: Egg Run's rules without 3D (egg-plan tests/VALIDATION.md, the U-numbered checks that live in the
// rules). Run: npm --prefix games/eggs test (bundled with esbuild, then node's test runner). The checks that need the
// world (pickup by walking, guardians, refill, camera) are in tests/browser/egg-run.e2e.mjs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE, RARITIES, validateBalance, type Balance } from '../simulator/config/balance';
import { Sanctuary, newSave, type SaveData } from '../simulator/domain/Sanctuary';
import { Session, saveKey, type SaveStore } from '../simulator/application/Session';
import { resolveCatch, speciesOdds } from '../simulator/domain/resolve';
import { DEFAULT_RUN_PRESET, RUN_PRESETS, carryFor, deliveryPower, eggRunBalance, runProgressFor, superEggFor, treadmillBonus } from '../simulator/variants/eggrunPresets';
import { RUN } from '../game/EggsConfig';

const phase1 = RUN_PRESETS.phase1, baseline = RUN_PRESETS.baseline;
const runBalance = eggRunBalance(BALANCE, phase1);

class MemoryStore implements SaveStore {
    public readonly data = new Map<string, string>();
    public getItem(key: string) { return this.data.get(key) ?? null; }
    public setItem(key: string, value: string) { this.data.set(key, value); }
    public removeItem(key: string) { this.data.delete(key); }
}

const fresh = (balance: Balance = runBalance, seed = 7) => new Sanctuary(balance, newSave(balance, 'eggrun', seed, 0));

/** One egg delivered the way EggRun does it: reserve, settle the shown egg, pay the preset's power. */
function deliver(s: Sanctuary, biome = 'meadow', opts: { escaped?: boolean; heavy?: boolean } = {}) {
    const rolled = s.previewCatch(biome, 0.5, s.save.catches + 11, s.save.catches === 0);
    const begun = s.beginCatch();
    assert.ok(begun.ok);
    const known = new Set(s.save.discovered);
    const firstEscape = !!opts.escaped && !s.save.run?.chaseIntro;
    const made = s.settleCatch(begun.value, biome, 0.5, true, rolled);
    assert.ok(made.ok);
    const power = s.earnPower(deliveryPower(phase1, { heavy: !!opts.heavy, escaped: !!opts.escaped, isNew: !known.has(made.value.species), firstEscape }));
    if (firstEscape) s.setRunProgress({ chaseIntro: 'done' });
    return { creature: made.value, power };
}

test('balances are valid: shared, both Egg Run presets', () => {
    validateBalance(BALANCE);
    for (const preset of Object.values(RUN_PRESETS)) validateBalance(eggRunBalance(BALANCE, preset));
});

test('U01 the first egg is a normal Bunny, the same every time, one creature', () => {
    const s = fresh();
    const a = s.previewCatch('meadow', 0.18, 1, true), b = s.previewCatch('meadow', 0.18, 999, true);
    assert.deepEqual(a, { species: 'bunny', appearance: 'normal', size: 'normal' });
    assert.deepEqual(a, b);
    deliver(s);
    assert.equal(s.save.creatures.length, 1);
    assert.equal(s.save.creatures[0].species, 'bunny');
});

test('U02 one reservation at a time', () => {
    const s = fresh();
    const first = s.beginCatch();
    assert.ok(first.ok);
    const second = s.beginCatch();
    assert.deepEqual(second, { ok: false, reason: 'busy' });
});

test('U03 caught before delivery: nothing awarded, the reservation released', () => {
    const s = fresh();
    deliver(s);
    const before = { coins: s.save.coinsMilli, power: s.power, catches: s.save.catches, creatures: s.save.creatures.length };
    const begun = s.beginCatch();
    assert.ok(begun.ok);
    s.cancelCatch(begun.value);
    assert.deepEqual({ coins: s.save.coinsMilli, power: s.power, catches: s.save.catches, creatures: s.save.creatures.length }, before);
    assert.ok(s.beginCatch().ok, 'a new pickup is allowed after the catch');
});

test('U04 a delivery settles once: a second settle of the same attempt is refused', () => {
    const s = fresh();
    const begun = s.beginCatch();
    assert.ok(begun.ok);
    assert.ok(s.settleCatch(begun.value, 'meadow', 0.5).ok);
    assert.deepEqual(s.settleCatch(begun.value, 'meadow', 0.5), { ok: false, reason: 'settled' });
    assert.equal(s.save.creatures.length, 1);
});

test('U06 a full collection refuses the pickup without losing anything', () => {
    const s = fresh();
    for (let i = 0; i < runBalance.capacity; i++) deliver(s);
    const owned = s.save.creatures.length;
    assert.deepEqual(s.beginCatch(), { ok: false, reason: 'full' });
    assert.equal(s.save.creatures.length, owned);
});

test('U07 delivery power: +5 normal, +10 heavy, +3 escaped, +10 new, +15 first escape; no old +2 on top', () => {
    assert.equal(runBalance.powerPerCatch, 0);
    assert.equal(eggRunBalance(BALANCE, baseline).powerPerCatch, BALANCE.powerPerCatch);
    assert.equal(deliveryPower(phase1, { heavy: false, escaped: false, isNew: false, firstEscape: false }), 5);
    assert.equal(deliveryPower(phase1, { heavy: true, escaped: false, isNew: false, firstEscape: false }), 10);
    assert.equal(deliveryPower(phase1, { heavy: false, escaped: true, isNew: true, firstEscape: true }), 33);
    assert.equal(deliveryPower(baseline, { heavy: true, escaped: true, isNew: true, firstEscape: true }), 0);
    const s = fresh();
    assert.equal(deliver(s).power, 15, 'the bunny: normal + new');
    assert.equal(s.power, 15);
    const second = deliver(s, 'meadow', { escaped: true });
    assert.equal(second.power, s.save.discovered.length === 2 ? 33 : 23);
});

test('U08 the first-escape bonus is paid once, kept across reload and rebirth', () => {
    const store = new MemoryStore();
    const session = new Session('eggrun', store, runBalance, 0);
    const s = session.sanctuary;
    s.setRunProgress(runProgressFor(s.save) ?? {});
    deliver(s);
    const paid = deliver(s, 'meadow', { escaped: true }).power;
    assert.ok(paid >= 23);
    assert.equal(s.save.run?.chaseIntro, 'done');
    session.save(0);
    const again = new Session('eggrun', store, runBalance, 0).sanctuary;
    assert.equal(again.save.run?.chaseIntro, 'done');
    assert.equal(deliver(again, 'meadow', { escaped: true }).power <= 18, true, 'no second +15');
    // (Rebirth keeps it.)
    again.grant(runBalance.rebirth.cost, 400);
    assert.ok(again.rebirth().ok);
    assert.equal(again.save.run?.chaseIntro, 'done');
});

test('U13 luck tables: every roll is a real species of the biome, never an empty rarity', () => {
    for (const biome of BALANCE.biomes) {
        for (const boost of [0, 0.4, 1, 1.6, 2.4]) {
            const odds = speciesOdds(runBalance, biome.id, boost);
            const total = odds.reduce((sum, [, w]) => sum + w, 0);
            assert.ok(total > 0 && Number.isFinite(total));
            for (let seed = 1; seed < 2000; seed++) {
                const r = resolveCatch(runBalance, biome.id, boost, seed);
                const sp = runBalance.species.find(x => x.id === r.species);
                assert.ok(sp, `unknown species ${r.species}`);
                assert.equal(sp.biome, biome.id);
            }
        }
    }
    assert.ok(RARITIES.includes('mythical') && !runBalance.species.some(s => s.rarity === 'mythical'), 'no mythical species yet: never rolled');
});

test('U14 old saves load, migrate once, keep everything', () => {
    const store = new MemoryStore();
    const old = newSave(BALANCE, 'eggrun', 3, 0) as Partial<SaveData>;
    Object.assign(old, { catches: 5, coinsMilli: 123000, power: 150, unlocked: ['meadow', 'forest'], discovered: ['bunny', 'chick'],
        creatures: [{ id: 'c1', species: 'bunny', appearance: 'normal', size: 'normal', protected: false, caught: 1 }], placed: ['c1'] });
    delete old.run;
    delete (old as { following?: unknown }).following;
    delete (old as { rebirths?: unknown }).rebirths;
    store.setItem(saveKey('eggrun'), JSON.stringify(old));
    const s = new Session('eggrun', store, runBalance, 0).sanctuary;
    assert.equal(s.coins, 123);
    assert.equal(s.save.creatures.length, 1);
    assert.deepEqual(s.save.following, []);
    const patch = runProgressFor(s.save);
    assert.deepEqual(patch, { chaseIntro: 'skipped' });
    s.setRunProgress(patch!);
    assert.equal(runProgressFor(s.save), undefined, 'idempotent');
    // (The jungle is cheaper now: an old save past it opens it on its next power, and nothing ever re-locks.)
    s.grant(0, 300);
    assert.ok(s.save.unlocked.includes('jungle'));
    // (A new save, or one with a single egg, keeps the gentle chase.)
    assert.deepEqual(runProgressFor(newSave(BALANCE, 'eggrun', 1, 0)), {});
    // (A broken value is dropped, the rest kept.)
    const broken = { ...JSON.parse(store.getItem(saveKey('eggrun'))!), run: { chaseIntro: 'nonsense' } };
    store.setItem(saveKey('eggrun'), JSON.stringify(broken));
    assert.equal(new Session('eggrun', store, runBalance, 0).sanctuary.save.run?.chaseIntro, undefined);
});

test('U19 offline income: 25%, at most 2 hours', () => {
    const s = fresh();
    deliver(s);
    const income = s.incomePerSecond;
    const before = s.coins;
    const paid = s.claimOffline(10 * 3600 * 1000);
    assert.equal(paid, Math.floor(income * 0.25 * 7200));
    assert.equal(s.coins, before + paid);
});

test('U20 Launch is untouched: BALANCE not changed, saves apart', () => {
    const snapshot = JSON.stringify(BALANCE);
    eggRunBalance(BALANCE, phase1);
    assert.equal(JSON.stringify(BALANCE), snapshot);
    assert.equal(BALANCE.biomes.find(b => b.id === 'jungle')?.power, 1200);
    assert.equal(runBalance.biomes.find(b => b.id === 'jungle')?.power, 400);
    assert.notEqual(saveKey('launch'), saveKey('eggrun'));
    const store = new MemoryStore();
    store.setItem(saveKey('launch'), JSON.stringify(newSave(BALANCE, 'eggrun', 1, 0)));
    new Session('launch', store, BALANCE, 0);
    assert.ok(store.getItem(`${saveKey('launch')}.bad`), "another type's save is kept aside, never used");
});

test('phase1 prices and gates', () => {
    assert.equal(runBalance.gearCosts[1], 100);
    assert.equal(runBalance.trainingCosts[1], 150);
    assert.equal(runBalance.pens.costs[0], 100);
    assert.equal(runBalance.milestones.find(m => m.id === 'first-place')?.coins, 50);
    assert.deepEqual(runBalance.biomes.map(b => b.power), [0, 100, 400]);
});

test('treadmill tier 1 pays 3 a second in whole numbers; tier 2 still better', () => {
    const s = fresh();
    const steps = 1 / 0.5;
    let power = 0;
    for (let i = 0; i < 20; i++) power += s.trainRep(treadmillBonus(phase1, 1, s.save.reps, s.powerPerRep, steps));
    assert.equal(power, 30, '10 s at 2 steps a second');
    assert.equal(treadmillBonus(phase1, 2, 1, 2, 2.24), 0);
    assert.equal(treadmillBonus(baseline, 1, 1, 1, 2), 0);
    assert.ok(runBalance.powerPerRep[1] * 2 * 1.12 > 3);
});

test('U09 carry by size: phase2 per size, older presets as before (normal / heavy)', () => {
    const fallback = { normal: 0.92, heavy: 0.7 };
    const p2 = RUN_PRESETS.phase2;
    assert.deepEqual(carryFor(p2, 'tiny', fallback), { speed: 0.98, jump: 1 });
    assert.deepEqual(carryFor(p2, 'normal', fallback), { speed: 0.92, jump: 1 });
    assert.deepEqual(carryFor(p2, 'giant', fallback), { speed: 0.78, jump: 0.65 });
    assert.deepEqual(carryFor(p2, 'colossal', fallback), { speed: 0.65, jump: 0 });
    assert.deepEqual(carryFor(phase1, 'tiny', fallback), { speed: 0.92, jump: 1 });
    assert.deepEqual(carryFor(phase1, 'giant', fallback), { speed: 0.7, jump: 0 });
    // (A giant's jump, 0.65 of ~1.22 m, still clears one 0.75 m step: the top nest stays reachable with it.)
    assert.ok(1.22 * 0.65 > 0.75);
});

test('phase2b is the default: phase2 plus more nests, super eggs, abilities, a gentler first chase', () => {
    assert.equal(DEFAULT_RUN_PRESET, 'phase2b');
    const b = RUN_PRESETS.phase2b, a = RUN_PRESETS.phase2;
    assert.deepEqual(b.carry, a.carry);
    assert.deepEqual(b.rewards, a.rewards);
    assert.ok(b.extraNests && b.superEgg && b.guardianAbilities);
    assert.ok(b.tutorialChase!.speed < a.tutorialChase!.speed && b.tutorialChase!.react > a.tutorialChase!.react && b.tutorialChase!.keepAway);
    assert.ok(!a.extraNests && !a.superEgg && !a.guardianAbilities, 'phase2 stays as it was (rollback)');
});

test("super eggs: the biome's rarest species, a special look, colossal, the same for a seed", () => {
    for (const biome of BALANCE.biomes.map(b => b.id)) {
        const here = BALANCE.species.filter(sp => sp.biome === biome);
        const ranks = here.map(sp => RARITIES.indexOf(sp.rarity)).sort((x, y) => y - x);
        const seen = new Set<string>();
        for (let seed = 0; seed < 200; seed++) {
            const egg = superEggFor(BALANCE, biome, seed);
            const sp = BALANCE.species.find(x => x.id === egg.species)!;
            assert.equal(sp.biome, biome);
            assert.ok(RARITIES.indexOf(sp.rarity) >= ranks[Math.min(2, ranks.length - 1)], `${egg.species} is one of the three rarest`);
            assert.notEqual(egg.appearance, 'normal');
            assert.equal(egg.size, 'colossal');
            assert.deepEqual(superEggFor(BALANCE, biome, seed), egg);
            seen.add(egg.species);
        }
        assert.ok(seen.size >= 2, `${biome}: more than one species`);
    }
});

test('a super egg home pays its bonus on top of a heavy egg; settled as shown', () => {
    const b = RUN_PRESETS.phase2b;
    assert.equal(deliveryPower(b, { heavy: true, escaped: true, isNew: false, firstEscape: false, super: true }), 10 + 3 + 40);
    assert.equal(deliveryPower(RUN_PRESETS.phase2, { heavy: true, escaped: false, isNew: false, firstEscape: false, super: true }), 10);
    const s = fresh(eggRunBalance(BALANCE, b));
    const shown = superEggFor(s.balance, 'meadow', 5);
    const begun = s.beginCatch();
    assert.ok(begun.ok);
    const made = s.settleCatch(begun.value, 'meadow', 0.94, true, shown);
    assert.ok(made.ok);
    assert.equal(made.value.species, shown.species);
    assert.equal(made.value.appearance, shown.appearance);
    assert.equal(made.value.size, 'colossal');
});

test('nests: the first three as before (the sim), the others off the middle line and off the steps', () => {
    assert.deepEqual(RUN.nests.slice(0, 3).map(n => n.level), [0, 1, 2]);
    assert.equal(RUN.nests.filter(n => n.intro).length, 1);
    assert.equal(RUN.nests.filter(n => n.raised).length, 1);
    assert.equal(RUN.nests.filter(n => n.super).length, 1);
    const top = RUN.nests.find(n => n.raised)!;
    const length = RUN.lane.length, half = RUN.stepDepth / 2;
    for (const n of RUN.nests.filter(x => !x.raised)) {
        assert.ok(Math.abs(n.x) > RUN.reach, `nest at ${n.x} is off the middle line`);
        const onSteps = n.x > RUN.steps[0][0] - 1 && Math.abs(n.share - top.share) * length < half + 1;
        assert.ok(!onSteps, `nest at share ${n.share} is clear of the steps`);
    }
    // (The super egg: well off the straight walk from the lane's mouth to the next biome's first nest.)
    const sup = RUN.nests.find(n => n.super)!, next = RUN.nests[0];
    const ax = 0, az = -length, bx = next.x, bz = (1 + next.share) * length - length, px = sup.x, pz = sup.share * length - length;
    const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
    assert.ok(Math.hypot(px - (ax + t * (bx - ax)), pz - (az + t * (bz - az))) > RUN.reach * 1.5, 'super egg off the way through');
    // (No two nests within reach of each other: one pickup at a time.)
    for (const a of RUN.nests) for (const b of RUN.nests) {
        if (a === b) continue;
        assert.ok(Math.hypot(a.x - b.x, (a.share - b.share) * length) > RUN.reach * 2, `nests ${a.share} and ${b.share} apart`);
    }
});

test('layouts: climbable stone, lava near the end, no nest in lava or a block', () => {
    const length = RUN.lane.length, laneHalf = RUN.lane.width / 2, jump = 1.22;
    for (const [biome, spec] of Object.entries(RUN.layout)) {
        const box = (r: { x: number; share: number; w: number; d: number }) =>
            ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.share * length - r.d / 2, z1: r.share * length + r.d / 2 });
        const blocks = spec.blocks.map(b => ({ ...box(b), h: b.h }));
        // (The jump course: each pillar a jump higher than the last, at most 1 m apart.)
        const course = blocks.filter(b => b.x0 < 0).sort((p, q) => p.z0 - q.z0);
        assert.ok(course[0].h < jump - 0.1, `${biome}: the first pillar can be jumped onto`);
        for (let i = 1; i < course.length; i++) {
            assert.ok(course[i].h - course[i - 1].h < jump - 0.15, `${biome}: pillar ${i} a jump higher`);
            assert.ok(course[i].z0 - course[i - 1].z1 <= 1.01, `${biome}: pillar ${i} close enough to jump to`);
        }
        // (The tower: too tall to jump onto from the ground; from its hop block, its edge can be grabbed (hang ~1.85 m).)
        const right = blocks.filter(b => b.x0 > 0).sort((p, q) => p.h - q.h);
        const [hop, tower] = right;
        assert.ok(tower.h > jump + 0.5 && tower.h - hop.h - jump < 2.1 && tower.h - hop.h > 1.15, `${biome}: tower ${tower.h} m from a ${hop.h} m block`);
        for (const p of spec.lava) {
            assert.ok(p.share > 0.85, `${biome}: lava near the end`);
            assert.ok(Math.min(p.w, p.d) <= 2.5, `${biome}: pool jumpable`);
            assert.ok(laneHalf - Math.abs(p.x) - p.w / 2 > 2 || Math.abs(p.x) - p.w / 2 > 1.2, `${biome}: a way round`);
        }
        const solids = [...blocks.map(b => ({ ...b, name: 'block' })), ...spec.lava.map(p => ({ ...box(p), name: 'lava' }))];
        for (const n of RUN.nests) {
            const nx = n.x, nz = n.share * length;
            const under = solids.filter(r => r.name === 'block' && nx > r.x0 && nx < r.x1 && nz > r.z0 && nz < r.z1);
            if (n.climb) { assert.equal(under.length, 1, `${biome}: climb nest at ${n.x},${n.share} on a block`); continue; }
            for (const r of solids) {
                const d = Math.hypot(Math.max(r.x0 - nx, 0, nx - r.x1), Math.max(r.z0 - nz, 0, nz - r.z1));
                assert.ok(d > 1, `${biome}: nest at ${n.x},${n.share} is ${d.toFixed(2)} m from a ${r.name}`);
            }
        }
    }
});
