// rules.test.ts: Egg Run's rules without 3D (egg-plan tests/VALIDATION.md, the U-numbered checks that live in the
// rules). Run: npm --prefix games/eggs test (bundled with esbuild, then node's test runner). The checks that need the
// world (pickup by walking, guardians, refill, camera) are in tests/browser/egg-run.e2e.mjs.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALANCE, RARITIES, validateBalance, type Balance } from '../simulator/config/balance';
import { Sanctuary, newSave, type SaveData } from '../simulator/domain/Sanctuary';
import { Session, saveKey, type SaveStore } from '../simulator/application/Session';
import { resolveCatch, speciesOdds } from '../simulator/domain/resolve';
import { DEFAULT_RUN_PRESET, RUN_PRESETS, carryFor, deliveryPower, eggRunBalance, incubateSeconds, runProgressFor, superEggFor, treadmillBonus } from '../simulator/variants/eggrunPresets';
import { ANIMALS, BIOME_PLANS, RUN, laneSpans, planFor, stepsFor, variantColors } from '../game/EggsConfig';
import { detour, merged } from '../game/world/Detour';
import * as THREE from 'three';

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

test('phase2b: phase2 plus more nests, super eggs, abilities, a gentler first chase', () => {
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

test('each biome its own ground: longer than the last, laid out differently', () => {
    const ids = ['meadow', 'forest', 'jungle'];
    const plans = ids.map(id => planFor(id));
    for (let i = 1; i < plans.length; i++) assert.ok(plans[i].length > plans[i - 1].length, `${ids[i]} longer than ${ids[i - 1]}`);
    const spans = laneSpans(ids);
    for (let i = 1; i < spans.length; i++) assert.ok(Math.abs(spans[i].start - (spans[i - 1].start + spans[i - 1].length + RUN.gap.depth)) < 1e-9, 'one after another, a lava gap between');
    // (Not the same layout: the nests' places in metres differ.)
    const key = (id: string) => planFor(id).nests.map(n => `${n.x},${Math.round(n.share * planFor(id).length)}`).join('|');
    assert.equal(new Set(ids.map(key)).size, ids.length);
});

test('nests: the first three as before (the sim), the others off the middle line and off the steps', () => {
    const ids = Object.keys(BIOME_PLANS);
    ids.forEach((id, i) => {
        const plan = planFor(id), nests = plan.nests, length = plan.length;
        assert.deepEqual(nests.slice(0, 3).map(n => n.level), [0, 1, 2], id);
        assert.equal(nests.filter(n => n.intro).length, 1, id);
        assert.equal(nests.filter(n => n.raised).length, 1, id);
        assert.equal(nests.filter(n => n.super).length, 1, id);
        const top = nests.find(n => n.raised)!, steps = stepsFor(plan.side, plan.stepsShift), half = RUN.stepDepth / 2;
        const sx0 = Math.min(...steps.map(s => s[0])), sx1 = Math.max(...steps.map(s => s[1]));
        assert.ok(top.x > sx0 && top.x < sx1, `${id}: the top nest on its steps`);
        for (const n of nests.filter(x => !x.raised)) {
            assert.ok(Math.abs(n.x) > RUN.reach, `${id}: nest at ${n.x} is off the middle line`);
            const onSteps = n.x > sx0 - 1 && n.x < sx1 + 1 && Math.abs(n.share - top.share) * length < half + 1;
            assert.ok(!onSteps, `${id}: nest at share ${n.share} is clear of the steps`);
        }
        // (The super egg: well off the straight walk from this biome's start to the next biome's first nest.)
        const next = planFor(ids[i + 1] ?? id);
        const sup = nests.find(n => n.super)!;
        const ax = 0, az = 0, bx = next.nests[0].x, bz = length + next.nests[0].share * next.length, px = sup.x, pz = sup.share * length;
        const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));
        assert.ok(Math.hypot(px - (ax + t * (bx - ax)), pz - (az + t * (bz - az))) > RUN.reach * 1.5, `${id}: super egg off the way through`);
        // (No two nests within reach of each other: one pickup at a time.)
        for (const a of nests) for (const b of nests) {
            if (a === b) continue;
            assert.ok(Math.hypot(a.x - b.x, (a.share - b.share) * length) > RUN.reach * 2, `${id}: nests ${a.share} and ${b.share} apart`);
        }
    });
});

test('layouts: climbable stone, lava near the end, no nest in lava or a block', () => {
    const jump = 1.22;
    for (const [biome, plan] of Object.entries(BIOME_PLANS)) {
        const length = plan.length, laneHalf = plan.width / 2;
        const wide = plan.width > RUN.lane.width;
        const box = (r: { x: number; share: number; w: number; d: number }) =>
            ({ x0: r.x - r.w / 2, x1: r.x + r.w / 2, z0: r.share * length - r.d / 2, z1: r.share * length + r.d / 2 });
        const blocks = plan.blocks.map(b => ({ ...box(b), h: b.h, kind: b.kind }));
        // (The jump course: each pillar a jump higher than the last, at most 1 m apart.)
        const course = blocks.filter(b => b.kind === 'pillar').sort((p, q) => p.z0 - q.z0);
        assert.ok(course[0].h < jump - 0.1, `${biome}: the first pillar can be jumped onto`);
        for (let i = 1; i < course.length; i++) {
            assert.ok(course[i].h - course[i - 1].h < jump - 0.15, `${biome}: pillar ${i} a jump higher`);
            assert.ok(course[i].z0 - course[i - 1].z1 <= 1.01, `${biome}: pillar ${i} close enough to jump to`);
        }
        // (The tower: too tall to jump onto from the ground; from its hop block, its edge can be grabbed (hang ~1.85 m).)
        const hop = blocks.find(b => b.kind === 'hop')!, tower = blocks.find(b => b.kind === 'tower')!;
        assert.ok(tower.h > jump + 0.5 && tower.h - hop.h - jump < 2.1 && tower.h - hop.h > 1.15, `${biome}: tower ${tower.h} m from a ${hop.h} m block`);
        // (Every block inside the lane, clear of the steps.)
        const top = plan.nests.find(n => n.raised)!, steps = stepsFor(plan.side, plan.stepsShift);
        for (const b of blocks) {
            assert.ok(b.x0 > -laneHalf + 0.5 && b.x1 < laneHalf - 0.5, `${biome}: block inside the lane`);
            for (const [x0, x1] of steps) {
                const zc = top.share * length, half = RUN.stepDepth / 2;
                assert.ok(b.x1 < x0 - 1 || b.x0 > x1 + 1 || b.z1 < zc - half - 1 || b.z0 > zc + half + 1, `${biome}: block clear of the steps`);
            }
        }
        for (const p of plan.lava) {
            // (The first three: lava only near the end. The wide biomes (later in the game): rivers of it anywhere past the start.)
            assert.ok(wide ? p.share * length > 8 : p.share > 0.85, `${biome}: lava near the end`);
            assert.ok(Math.min(p.w, p.d) <= 2.5, `${biome}: pool jumpable`);
            assert.ok(laneHalf - Math.abs(p.x) - p.w / 2 > 2 || Math.abs(p.x) - p.w / 2 > 1.2, `${biome}: a way round`);
        }
        const solids = [...blocks.map(b => ({ ...b, name: 'block' })), ...plan.lava.map(p => ({ ...box(p), name: 'lava' })),
            ...plan.water.map(p => ({ ...box(p), name: 'water' }))];
        for (const n of plan.nests) {
            const nx = n.x, nz = n.share * length;
            const under = solids.filter(r => r.name === 'block' && nx > r.x0 && nx < r.x1 && nz > r.z0 && nz < r.z1);
            // (A climb nest on a block: a spire on a ridge counts as one, the taller (it stands on top).)
            if (n.climb) { assert.ok(under.length >= 1 && under.length <= 2, `${biome}: climb nest at ${n.x},${n.share} on a block`); continue; }
            for (const r of solids) {
                const d = Math.hypot(Math.max(r.x0 - nx, 0, nx - r.x1), Math.max(r.z0 - nz, 0, nz - r.z1));
                assert.ok(d > 1, `${biome}: nest at ${n.x},${n.share} is ${d.toFixed(2)} m from a ${r.name}`);
            }
        }
    }
});

test('wide biomes (phase4): wider and longer each, the way through walkable, every egg reachable, the high ones high', () => {
    const ids = ['jungle', 'lagoon', 'desert', 'glacier', 'volcano'];
    for (let i = 1; i < ids.length; i++) {
        assert.ok(planFor(ids[i]).width > planFor(ids[i - 1]).width, `${ids[i]} wider`);
        assert.ok(planFor(ids[i]).length > planFor(ids[i - 1]).length, `${ids[i]} longer`);
    }
    for (const id of ['meadow', 'forest', 'jungle']) {
        assert.equal(planFor(id).width, RUN.lane.width, `${id}: as it was`);
        assert.deepEqual([planFor(id).water, planFor(id).props, planFor(id).stepsShift], [[], [], 0], `${id}: as it was`);
    }
    for (const id of ids.slice(1)) {
        const plan = planFor(id), L = plan.length, half = plan.width / 2, cell = 0.5;
        // (On the ground: in the way are blocks, lava, the steps and the lane's trees and boulders (walked round, kept
        // 0.4 m off: the player's own size). Water is walked through.)
        const top = plan.nests.find(n => n.raised)!;
        const rects = [
            ...plan.blocks.map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.share * L - b.d / 2, z1: b.share * L + b.d / 2 })),
            ...plan.lava.map(b => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, z0: b.share * L - b.d / 2, z1: b.share * L + b.d / 2 })),
            ...stepsFor(plan.side, plan.stepsShift).map(([x0, x1]) => ({ x0, x1, z0: top.share * L - RUN.stepDepth / 2, z1: top.share * L + RUN.stepDepth / 2 })),
            ...plan.props.map(o => { const r = o.kind === 'tree' ? 0.45 : o.size * 0.42; return { x0: o.x - r, x1: o.x + r, z0: o.share * L - r, z1: o.share * L + r }; }),
        ];
        const cols = Math.floor(plan.width / cell), rows = Math.floor(L / cell);
        const free = (c: number, r: number) => {
            const x = -half + (c + 0.5) * cell, z = (r + 0.5) * cell;
            return Math.abs(x) < half - 0.4 && rects.every(b => x < b.x0 - 0.4 || x > b.x1 + 0.4 || z < b.z0 - 0.4 || z > b.z1 + 0.4);
        };
        const seen = new Uint8Array(cols * rows), queue: number[] = [];
        for (let c = 0; c < cols; c++) if (free(c, 0)) { seen[c] = 1; queue.push(c); }
        while (queue.length) {
            const k = queue.pop()!, c = k % cols, r = Math.floor(k / cols);
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nc = c + dc, nr = r + dr, nk = nr * cols + nc;
                if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || seen[nk] || !free(nc, nr)) continue;
                seen[nk] = 1;
                queue.push(nk);
            }
        }
        const reached = (x: number, z: number, within: number) => {
            for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                if (seen[r * cols + c] && Math.hypot(-half + (c + 0.5) * cell - x, (r + 0.5) * cell - z) <= within) return true;
            }
            return false;
        };
        assert.ok(Array.from({ length: cols }, (_, c) => seen[(rows - 1) * cols + c]).some(Boolean), `${id}: the far end reached on foot`);
        for (const n of plan.nests) {
            // (A ground egg: walked up to; one up high: its block's foot reached.)
            if (n.climb) {
                const b = plan.blocks.filter(k => Math.abs(k.x - n.x) < k.w / 2 && Math.abs(k.share * L - n.share * L) < k.d / 2).sort((p, q) => p.h - q.h)[0];  // (a spire on a ridge: the ridge's foot)
                assert.ok(reached(b.x, b.share * L, Math.max(b.w, b.d) / 2 + 1.5), `${id}: block under the egg at ${n.x},${n.share * L} reached`);
            } else if (!n.raised) assert.ok(reached(n.x, n.share * L, RUN.reach), `${id}: egg at ${n.x},${(n.share * L).toFixed(1)} reached`);
        }
        // (Eggs up high: at least four on blocks, one 5 m up or more; a spire next to a ridge to climb from.)
        const high = plan.nests.filter(n => n.climb).map(n => Math.max(...plan.blocks.filter(k => Math.abs(k.x - n.x) < k.w / 2 && Math.abs(k.share - n.share) * L < k.d / 2).map(k => k.h)));
        assert.ok(high.length >= 5 && Math.max(...high) >= 5, `${id}: eggs up high (${high.join(', ')})`);
        // (Trees and boulders: in the lane, never on a nest.)
        assert.ok(plan.props.length >= 10, `${id}: trees and boulders in the lane`);
        for (const o of plan.props) {
            assert.ok(Math.abs(o.x) < half - 0.5, `${id}: prop inside the lane`);
            for (const n of plan.nests) assert.ok(Math.hypot(o.x - n.x, (o.share - n.share) * L) > 1.5, `${id}: prop clear of the egg at ${n.x}`);
        }
    }
    assert.ok(planFor('lagoon').water.length >= 2, 'the lagoon: shallow water');
});

test('eggs hatch on a timer (phase2b): counted when set down, an animal only once hatched and ready; kept in the save', () => {
    const p2b = RUN_PRESETS.phase2b;
    assert.equal(incubateSeconds(p2b, 'normal', false, 0), p2b.incubate!.first, 'the very first egg: short');
    assert.ok(incubateSeconds(p2b, 'colossal', false, 5) > incubateSeconds(p2b, 'normal', false, 5), 'bigger eggs wait longer');
    assert.equal(incubateSeconds(p2b, 'normal', true, 5), p2b.incubate!.super);
    assert.equal(incubateSeconds(RUN_PRESETS.phase2, 'normal', false, 5), 0, 'older presets: at once');

    const store = new MemoryStore();
    const session = new Session('eggrun', store, runBalance, 1000);
    const s = session.sanctuary;
    const rolled = s.previewCatch('meadow', 0.5, 11, true);
    const begun = s.beginCatch();
    assert.ok(begun.ok);
    const set = s.incubate(begun.value, 'meadow', rolled, 5000);
    assert.ok(set.ok);
    assert.equal(s.save.catches, 1, 'counted when set down');
    assert.equal(s.save.creatures.length, 0, 'no animal yet');
    assert.equal(s.incubating.length, 1);
    assert.ok(s.beginCatch().ok, 'the next egg can be taken meanwhile');
    assert.equal(s.hatch(set.value.id, 4999).ok, false, 'not before it is ready');
    // (Saved and loaded: still waiting, same time.)
    session.save();
    const again = new Session('eggrun', store, runBalance, 2000).sanctuary;
    assert.deepEqual(again.incubating.map(e => [e.id, e.readyAt, e.rolled.species]), [[set.value.id, 5000, rolled.species]]);
    const hatched = again.hatch(set.value.id, 5000);
    assert.ok(hatched.ok);
    assert.equal(hatched.value.species, rolled.species, 'the egg shown is the animal');
    assert.equal(hatched.value.id, set.value.id);
    assert.ok(again.isPlaced(hatched.value.id), 'into a free pen');
    assert.ok(again.save.discovered.includes(rolled.species));
    assert.equal(again.incubating.length, 0);
    assert.equal(again.hatch(set.value.id, 9999).ok, false, 'once only');
});

test('a bought pen is filled at once: the best animal in storage moves in', () => {
    const s = fresh();
    for (let i = 0; i < s.save.pens + 2; i++) deliver(s);
    assert.equal(s.save.placed.length, s.save.pens, 'pens full, the rest in storage');
    s.grant(s.penCost! + 1);
    const before = s.save.placed.length;
    assert.ok(s.buyPen().ok);
    assert.equal(s.save.placed.length, before + 1, 'one more animal in the pens');
    s.grant(s.penCost! + 1);
    s.buyPen();
    s.grant(s.penCost! + 1);
    assert.ok(s.buyPen().ok, 'still sells with storage empty');
    assert.equal(s.save.placed.length, s.save.creatures.length);
});

test('faster eggs and coin boost: Egg Run only, each tier as configured, back to none on rebirth', () => {
    assert.equal(BALANCE.hatchSpeed, undefined, 'Launch has neither');
    assert.equal(BALANCE.coinBoost, undefined);
    assert.equal(runBalance.hatchSpeed, undefined, 'no hatch timer (phase1): no faster eggs');
    const timed = eggRunBalance(BALANCE, RUN_PRESETS.phase2b);
    const s = fresh(timed);
    assert.equal(s.hatchScale, 1);
    assert.equal(s.coinBoost, 1);
    s.grant(s.hatchCost! + s.coinBoostCost! + 1);
    assert.ok(s.buyHatchSpeed().ok);
    assert.ok(s.buyCoinBoost().ok);
    assert.ok(Math.abs(s.hatchScale - (1 - timed.hatchSpeed!.cut)) < 1e-9);
    assert.ok(Math.abs(s.coinBoost - (1 + timed.coinBoost!.per)) < 1e-9);
    for (const b of s.balance.biomes) if (!s.save.unlocked.includes(b.id)) (s.save.unlocked as string[]).push(b.id);
    s.grant(s.rebirthCost + 1);
    assert.ok(s.rebirth().ok);
    assert.equal(s.hatchScale, 1);
    assert.equal(s.coinBoost, 1);
});

test('species: meadow 8, then 12 a biome (rows of four in the Index); every one with a model the package has', () => {
    const per = (id: string) => BALANCE.species.filter(sp => sp.biome === id).length;
    assert.deepEqual(BALANCE.biomes.map(b => per(b.id)), [8, 12, 12]);
    const models = ['bunny', 'chick', 'penguin', 'cat', 'dog', 'pig', 'cow', 'caterpillar', 'bee', 'crab', 'beaver', 'hog', 'polar', 'fox', 'deer',
        'parrot', 'monkey', 'koala', 'panda', 'elephant', 'tiger', 'lion', 'giraffe'];
    for (const sp of BALANCE.species) assert.ok(models.includes(sp.model), `${sp.id}: ${sp.model}`);
    // (A recoloured species is taller the rarer it is; never smaller than its model.)
    for (const sp of BALANCE.species) assert.ok((sp.scale ?? 1) >= 1, sp.id);
});

test('colour variants: four for most, one for the panda, penguin and polar bear; rarer ones earn more; eyes never painted', () => {
    const b = eggRunBalance(BALANCE, RUN_PRESETS.phase2b);
    const seen = new Map<string, Set<number>>();
    for (let seed = 1; seed < 6000; seed++) {
        for (const biome of b.biomes) {
            const r = resolveCatch(b, biome.id, 0, seed);
            if (!seen.has(r.species)) seen.set(r.species, new Set());
            seen.get(r.species)!.add(r.variant ?? 0);
        }
    }
    for (const id of ['panda', 'king-panda', 'penguin', 'polar']) assert.deepEqual([...seen.get(id) ?? []], [0], id);
    assert.equal(seen.get('bunny')?.size, 4);
    for (const sp of b.species) {
        if (b.colorVariants!.count?.[sp.id] === 1) continue;
        assert.equal(ANIMALS.variants[sp.id]?.length, 3, `${sp.id} has three other colours`);
        for (let v = 0; v < 4; v++) {
            const map = variantColors(sp, v) ?? {};
            assert.ok(!('3,2' in map) && !('15,3' in map), `${sp.id} variant ${v} paints an eye`);
        }
    }
    const s = fresh(b);
    const plain = { id: 'a', species: 'bunny', appearance: 'normal', size: 'normal', placed: true } as const;
    assert.equal(s.incomeOf({ ...plain, variant: 3 }) / s.incomeOf({ ...plain, variant: 0 }), 2.5);
});

test('NPC ways round: touching boxes count as one (no corner inside the next); never round the box it is going into', () => {
    const steps = [{ x0: 0, x1: 1, z0: 0, z1: 1 }, { x0: 1, x1: 2, z0: 0, z1: 1 }, { x0: 5, x1: 6, z0: 0, z1: 1 }];
    assert.deepEqual(merged(steps, 0.6), [{ x0: 0, x1: 2, z0: 0, z1: 1 }, { x0: 5, x1: 6, z0: 0, z1: 1 }]);
    const into = detour(new THREE.Vector3(0.5, 0, -5), new THREE.Vector3(0.5, 0, 0.5), steps, 0.6);
    assert.equal(into, undefined);
    const round = detour(new THREE.Vector3(1, 0, -5), new THREE.Vector3(1, 0, 5), merged(steps, 0.6), 0.6)!;
    assert.ok(round.x < -0.6 || round.x > 2.6, 'the corner is clear of both steps');
});

test('phase3: phase2b tuned on the first playtest (instant first hatches, safe start, gentler chases)', () => {
    const p3 = RUN_PRESETS.phase3, p2b = RUN_PRESETS.phase2b;
    // (The first three eggs hatch at once; the fourth waits as in phase2b.)
    for (const catches of [0, 1, 2]) assert.equal(incubateSeconds(p3, 'colossal', false, catches), 0);
    assert.equal(incubateSeconds(p3, 'normal', false, 3), p2b.incubate!.seconds.normal);
    assert.equal(incubateSeconds(p3, 'normal', true, 3), p2b.incubate!.super);
    assert.ok(p3.safeStart && p3.safeStart.eggs >= 2 && p3.safeStart.newBiome);
    // (Meadow and forest guardians slower, chases shorter; the jungle's left as it was.)
    assert.ok(p3.chaseSpeed!.meadow < 3.8 && p3.chaseSpeed!.forest < 4.4 && p3.chaseSpeed!.jungle === undefined);
    assert.ok(p3.chaseSeconds < p2b.chaseSeconds);
    // (The super egg's guardian less fierce, a lost one pays a little.)
    assert.ok(p3.superEgg!.rage.speed < p2b.superEgg!.rage.speed && p3.superEgg!.rage.react > p2b.superEgg!.rage.react);
    assert.ok((p3.superEgg!.consolation ?? 0) > 0 && (p2b.superEgg!.consolation ?? 0) === 0);
    // (Everything else as phase2b.)
    assert.deepEqual(p3.rewards, p2b.rewards);
    assert.deepEqual(p3.incubate, p2b.incubate);
    assert.equal(p3.superEgg!.power, p2b.superEgg!.power);
});

test('wings: bought with coins and worn, kept through a reload; a bad save loses only the bad bits', () => {
    const s = fresh();
    s.grant(5000);
    const before = s.coins;
    assert.equal(s.buyWing('angel', 1000).ok, true);
    assert.equal(s.coins, before - 1000);
    assert.equal(s.wingWorn, 'angel');
    assert.deepEqual(s.buyWing('angel', 1000), { ok: false, reason: 'settled' });
    assert.deepEqual(s.buyWing('gold', 1e9), { ok: false, reason: 'coins' });
    assert.equal(s.ownsWing('gold'), false);
    s.wearWing('gold');
    assert.equal(s.wingWorn, 'angel');
    s.wearWing(undefined);
    assert.equal(s.wingWorn, undefined);
    s.wearWing('angel');

    const store = new MemoryStore();
    const session = new Session('eggrun', store, runBalance, 0);
    session.sanctuary.grant(2000);
    session.sanctuary.buyWing('leaf', 1500);
    session.save();
    const again = new Session('eggrun', store, runBalance, 0).sanctuary;
    assert.equal(again.ownsWing('leaf'), true);
    assert.equal(again.wingWorn, 'leaf');

    const broken = { ...JSON.parse(store.getItem(saveKey('eggrun'))!), wings: { owned: ['leaf', 7], worn: 'gold' } };
    store.setItem(saveKey('eggrun'), JSON.stringify(broken));
    const fixed = new Session('eggrun', store, runBalance, 0).sanctuary;
    assert.deepEqual(fixed.save.wings, { owned: ['leaf'], worn: undefined });
});

test('phase4 is the default: phase3 as it was, plus the lagoon, desert, glacier and volcano (rebirth still with the jungle)', () => {
    assert.equal(DEFAULT_RUN_PRESET, 'phase4');
    const p3 = RUN_PRESETS.phase3, p4 = RUN_PRESETS.phase4;
    // (Nothing of phase3 changed but the biomes: the same tuning, its balance the same.)
    const { id: _a, version: _b, moreBiomes: _c, biomePower: power4, ...rest4 } = p4;
    const { id: _d, version: _e, biomePower: power3, ...rest3 } = p3;
    assert.deepEqual(rest4, rest3);
    for (const [id, power] of Object.entries(power3)) assert.equal(power4[id], power);
    const b3 = eggRunBalance(BALANCE, p3), b4 = eggRunBalance(BALANCE, p4);
    assert.deepEqual(b3.biomes.map(b => b.id), ['meadow', 'forest', 'jungle']);
    assert.deepEqual(b4.biomes.map(b => b.id), ['meadow', 'forest', 'jungle', 'lagoon', 'desert', 'glacier', 'volcano']);
    assert.deepEqual(b4.biomes.slice(0, 3), b3.biomes);
    assert.deepEqual(b4.species.slice(0, b3.species.length), b3.species);
    validateBalance(b4);
    // (Every new biome: 12 animals, its guardian one of them, a layout, a chase; each animal's colours paintable.)
    const ids = new Set<string>();
    for (const sp of b4.species) { assert.ok(!ids.has(sp.id), `${sp.id} once`); ids.add(sp.id); }
    for (const biome of ['lagoon', 'desert', 'glacier', 'volcano']) {
        const list = b4.species.filter(sp => sp.biome === biome);
        assert.equal(list.length, 12, `${biome}: 12 animals`);
        assert.ok(list.some(sp => sp.id === RUN.guardians[biome]), `${biome}: its guardian lives there`);
        assert.ok(BIOME_PLANS[biome] && RUN.chase[biome] && RUN.abilities[biome], `${biome}: layout, chase, ability`);
        for (const sp of list) {
            const one = (b4.colorVariants?.count[sp.id] ?? 4) === 1;
            assert.ok(one || ANIMALS.variants[sp.id]?.length === 3, `${sp.id}: three colour variants`);
            assert.ok(one || ANIMALS.roles[sp.model], `${sp.id}: ${sp.model} can be recoloured`);
        }
    }
    // (Rebirth opens with the jungle, as before, not the last biome.)
    const s = new Sanctuary(b4, newSave(b4, 'eggrun', 7, 0));
    assert.equal(s.rebirthBiome?.id, 'jungle');
    s.grant(0, 500);
    assert.ok(s.save.unlocked.includes('jungle') && !s.save.unlocked.includes('desert'));
    assert.ok(s.rebirthOpen);
});
