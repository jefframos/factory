// sim-eggrun.ts: plays Egg Run's rules (simulator/, no 3D) with simulated players, to compare presets
// (simulator/variants/eggrunPresets.ts) before a playtest. Run: npm --prefix games/eggs run sim:eggrun [minutes] [seeds]
//
// What is real: the economy (Sanctuary: rolls, income, prices, milestones, gifts, rebirth), the preset's rewards and
// prices, the nests' places and luck, the hub's distances, the player's speed (4.5 m/s × runSpeed(power) × shoes ×
// carry), the treadmill's rate, the hatch times. What is ASSUMED (calibrated on the first playtest; see ASSUME): how often a trip
// meets a chase, how often a chase ends in a catch, and how long a player dithers. Every number printed is simulated
// active time, never a measured retention or playtime: compare presets with it, don't quote it as a result.

import { BALANCE, type Balance } from '../simulator/config/balance';
import { Sanctuary, newSave } from '../simulator/domain/Sanctuary';
import { PlaytimeGifts } from '../simulator/domain/Gifts';
import { RUN_PRESETS, carryFor, deliveryPower, eggRunBalance, treadmillBonus, type RunPreset } from '../simulator/variants/eggrunPresets';
import { HUB, LAUNCH, RUN, SHOES, laneSpans, planFor, runSpeed } from '../game/EggsConfig';

const MINUTES = Number(process.argv[2] ?? 40);
const SEEDS = Number(process.argv[3] ?? 100);

/** The assumptions (tune them from real sessions: RunMetrics' escape rate, trip times). */
const ASSUME = {
    /** Chance a trip to a nest of this level meets a chase, its guardian awake. */
    chase: [0.35, 0.7, 0.5],
    /** Chance a chase ends in a catch at this level, before speed: the top nest is safe up there, only the way down.
     *  Calibrated (with `lost`) on the first playtest (2026-12-09, phase2b): about a third of trips ended caught or in lava. */
    caught: [0.3, 0.55, 0.4],
    /** Chance a trip ends in lava (or a fall) by biome index, whatever the guardian does (the playtest: forest lava most). */
    lost: [0.08, 0.14, 0.14],
    /** A heavy egg: this much more. */
    heavyCaught: 0.25,
    /** Faster than the guardian: the catch chance times clamp(edge - carry/chase, min, max). */
    edge: 1.6, edgeMin: 0.2, edgeMax: 1.5,
    /** Paths aren't straight: distances times this. */
    detour: 1.15,
    /** Jumping up the top nest's steps (s). */
    climb: 2.5,
};

interface Policy {
    id: string;
    /** Nest level it goes for (the highest it dares). */
    level: number;
    /** Follows the guide (the preset's steps); else plays its own way. */
    guided: boolean;
    /** Time taken thinking/looking per trip (s), walking slower (×), catches more often (×). */
    dither: number; slow: number; clumsy: number;
    /** Trains when the treadmill needs at most this long to open the next biome (s); 0: only as the guide says. */
    trainWithin: number;
}
const POLICIES: Policy[] = [
    { id: 'guided', level: 1, guided: true, dither: 1.5, slow: 1.1, clumsy: 1, trainWithin: 0 },
    { id: 'cautious', level: 0, guided: false, dither: 2, slow: 1.1, clumsy: 0.8, trainWithin: 40 },
    { id: 'active', level: 2, guided: false, dither: 0.5, slow: 1, clumsy: 1, trainWithin: 20 },
    { id: 'novice', level: 1, guided: true, dither: 4, slow: 1.4, clumsy: 1.6, trainWithin: 0 },
];

type P = [number, number];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) * ASSUME.detour;
const PEN: P = [HUB.pens.x + HUB.pens.width / 2 - 1.5, HUB.pens.z];
const LANE: P = [0, HUB.bounds.front];
const SHOP: P = [HUB.shop.x - HUB.shop.front, HUB.shop.z];
const TREAD: P = [HUB.training.x, HUB.training.z];
const SPAWN: P = [0, 1.5];
/** A nest of `level` in biome `index` of `ids` (each biome its own length and layout: BIOME_PLANS). */
const nestAt = (ids: readonly string[], index: number, level: number): P => {
    const span = laneSpans(ids)[index], n = planFor(span.id).nests[level];
    return [n.x, span.start + n.share * span.length];
};
/** From a hub spot to a nest (through the lane's gate) and the nest back to the pen. */
const outbound = (from: P, nest: P) => dist(from, LANE) + dist(LANE, nest);
const homeward = (nest: P) => dist(nest, LANE) + dist(LANE, PEN);

interface Outcome {
    firsts: Record<string, number>;
    trainingFirst2: number;
    deliveries: number; fails: number; chases: number;
    end: { power: number; coins: number; income: number; species: number; rebirths: number };
}

function play(preset: RunPreset, balance: Balance, policy: Policy, seed: number): Outcome {
    const s = new Sanctuary(balance, newSave(balance, 'eggrun', seed, 0));
    s.setRunProgress({});
    const gifts = new PlaytimeGifts(balance.gifts);
    let rnd = (seed * 2654435761) >>> 0;
    const random = () => { rnd = (rnd * 1664525 + 1013904223) >>> 0; return rnd / 2 ** 32; };
    let t = 0, training = 0, trainingFirst2 = -1, shoes = 0, at: P = SPAWN;
    const firsts: Record<string, number> = {};
    const first = (name: string) => { if (firsts[name] === undefined) firsts[name] = Math.round(t); };
    let deliveries = 0, fails = 0, chases = 0;
    s.on(e => {
        if (e.type === 'unlocked') first(e.biome.id);
        else if (e.type === 'bought') first('first-upgrade');
        else if (e.type === 'rebirth') first(`rebirth-${e.rebirths}`);
    });
    /** Time passes (income, gifts). */
    const spend = (seconds: number, onTreadmill = false) => {
        let left = seconds;
        while (left > 0) {
            const dt = Math.min(0.5, left);
            s.tick(dt);
            for (const i of gifts.update(dt)) s.claimGift(i);
            t += dt;
            if (onTreadmill) training += dt;
            if (trainingFirst2 < 0 && t >= 120) trainingFirst2 = training / t;
            left -= dt;
        }
    };
    const speed = (carry = 1) => 4.5 * runSpeed(s.power) * (1 + SHOES.speed * shoes) * carry / policy.slow;
    const shoePrices = SHOES.prices.map((p, i) => i === 0 ? preset.firstPrices.shoes : p);
    const shop = () => {
        spend(dist(at, SHOP) / speed() + 1.5);
        at = SHOP;
        for (;;) {
            const options = ([['gear', s.gearCost], ['training', s.trainingCost], ['pen', s.penCost], ['shoes', shoePrices[shoes]]] as [string, number | undefined][])
                .filter((o): o is [string, number] => o[1] !== undefined && o[1] <= s.coins).sort((a, b) => a[1] - b[1]);
            if (!options.length) break;
            const what = options[0][0];
            if (what === 'gear') s.buyGear(); else if (what === 'training') s.buyTraining(); else if (what === 'pen') s.buyPen();
            else if (s.spendCoins(options[0][1])) { shoes++; first('first-upgrade'); }
        }
    };
    const affordable = () => Math.min(s.gearCost ?? Infinity, s.trainingCost ?? Infinity, s.penCost ?? Infinity, shoePrices[shoes] ?? Infinity) <= s.coins;
    const treadRate = () => {
        const tier = s.save.trainingTier;
        const pace = 1 + RUN.treadmill.perTier * (tier - 1);
        const steps = pace / RUN.treadmill.step;
        return { steps, perStep: s.powerPerRep + (tier === 1 && preset.treadmillTier1PerSecond ? preset.treadmillTier1PerSecond / steps - s.powerPerRep : 0) };
    };
    const train = (seconds: number) => {
        spend(dist(at, TREAD) / speed() + 0.5);
        at = TREAD;
        const start = s.nextBiome;
        let left = seconds;
        while (left > 0 && s.nextBiome === start) {
            const { steps } = treadRate();
            spend(1 / steps, true);
            left -= 1 / steps;
            s.trainRep(treadmillBonus(preset, s.save.trainingTier, s.save.reps, s.powerPerRep, steps));
        }
    };
    const treadmillSecondsLeft = () => {
        const next = s.nextBiome;
        if (!next) return Infinity;
        const { steps, perStep } = treadRate();
        return (next.power - s.power) / (perStep * steps * s.rebirthPower);
    };
    let catches = -1;
    while (t < MINUTES * 60) {
        // (With phase4's biomes, rebirth opens at the jungle still; the sim's player goes on to the last biome first.)
        if (s.canRebirth && (!preset.moreBiomes || s.save.unlocked.length === balance.biomes.length)) { s.rebirth(); at = SPAWN; }
        // (Shopping: whenever something is affordable and the player's in the hub.)
        if (affordable()) shop();
        // (Training: the guide's way, or the policy's.)
        const left = treadmillSecondsLeft();
        const save = s.save;
        if (policy.guided && save.rebirths === 0) {
            const forestShut = !save.unlocked.includes('forest');
            const baselineTrain = !preset.rewards && save.catches > 0 && forestShut;
            const phase1Train = !!preset.rewards && left <= 20 && save.run?.chaseIntro !== undefined;
            if (baselineTrain || phase1Train) { train(Math.min(left + 1, 90)); continue; }
            if (!preset.rewards && !forestShut && s.nextBiome && left <= 60) { train(30); continue; }
        } else if (save.catches > 0 && left <= policy.trainWithin || (!preset.rewards && s.nextBiome && left <= Math.max(policy.trainWithin, 45))) {
            train(Math.min(left + 1, 60));
            continue;
        }
        // (A trip: the newest open biome, the policy's nest (the intro: the middle one, the first: the plain one).)
        const biomeIndex = save.unlocked.length - 1;
        const biome = balance.biomes[biomeIndex].id;
        const intro = !!preset.tutorialChase && !save.run?.chaseIntro && save.catches >= preset.wakeAfter && biomeIndex === 0;
        const level = save.catches === 0 ? 0 : intro && policy.guided ? 1 : policy.level;
        const nest = nestAt(balance.biomes.map(b => b.id), biomeIndex, level);
        spend(policy.dither + outbound(at, nest) / speed() + (level === 2 ? ASSUME.climb : 0));
        const fresh = !save.discovered.some(id => s.species(id)?.biome === biome);
        const bonus = (RUN.levelBoost[level] ?? 0) + (fresh ? RUN.newBiomeBoost : 0);
        let rolled = s.previewCatch(biome, planFor(biome).nests[level].share, ++catches * 977 + level * 131, save.catches === 0, bonus);
        if (intro && level === 1 && (rolled.size === 'giant' || rolled.size === 'colossal')) rolled = { ...rolled, size: 'normal' };
        const heavy = rolled.size === 'giant' || rolled.size === 'colossal';
        const carry = speed(carryFor(preset, rolled.size, RUN.carry).speed);
        const back = homeward(nest) / carry;
        // (The guardian: asleep for the first eggs; the intro chase always comes, gently.)
        const awake = !(biomeIndex === 0 && save.catches < preset.wakeAfter);
        const chased = awake && (intro && level === 1 ? true : random() < ASSUME.chase[level]);
        let caught = false;
        if (chased) {
            chases++;
            first('first-chase');
            const chaseSpeed = intro ? preset.tutorialChase!.speed : preset.chaseSpeed?.[biome] ?? RUN.chase[biome] ?? 4;
            const edge = Math.min(ASSUME.edgeMax, Math.max(ASSUME.edgeMin, ASSUME.edge - carry / chaseSpeed));
            // (A shorter chase: fewer catches, in proportion.)
            const length = preset.chaseSeconds / 5.5;
            caught = random() < Math.min(0.9, (ASSUME.caught[level] + (heavy ? ASSUME.heavyCaught : 0)) * edge * policy.clumsy * length);
        }
        if (!caught) caught = random() < (ASSUME.lost[biomeIndex] ?? 0.14) * policy.clumsy;
        // (Safe while learning (safeStart): the first eggs, and a new biome till its first animal: never lost.)
        const safe = preset.safeStart && (save.catches < preset.safeStart.eggs || (preset.safeStart.newBiome && biomeIndex > 0 && fresh));
        if (safe) caught = false;
        if (caught) {
            fails++;
            spend(back * random());
            at = SPAWN;
            continue;
        }
        spend(back);
        at = PEN;
        const begun = s.beginCatch();
        if (!begun.ok) break;
        const known = new Set(s.save.discovered);
        const firstEscape = chased && !!preset.tutorialChase && !s.save.run?.chaseIntro;
        const made = s.settleCatch(begun.value, biome, planFor(biome).nests[level].share, true, rolled);
        if (!made.ok) break;
        const isNew = !known.has(made.value.species);
        s.earnPower(deliveryPower(preset, { heavy, escaped: chased, isNew, firstEscape }));
        if (firstEscape) s.setRunProgress({ chaseIntro: 'done' });
        deliveries++;
        first('first-delivery');
        if (biome !== 'meadow') first(`first-${biome}-egg`);
        // (The hatch: the player waits for it; a repeat is quick in a preset with quickReveal.)
        const q = preset.quickReveal;
        const repeat = !!q && !isNew && made.value.appearance === 'normal' && (made.value.size === 'normal' || made.value.size === 'tiny');
        spend(repeat ? q.drop + q.hatch + q.card : LAUNCH.returnTime + LAUNCH.hatch + LAUNCH.show);
        s.equipBest();
        s.followBest();
        const extras = s.save.creatures.filter(c => !s.isPlaced(c.id) && !s.isFollowing(c.id)).sort((a, b) => s.incomeOf(a) - s.incomeOf(b));
        for (const c of extras) if (s.save.creatures.length > s.save.pens + 4) s.sell(c.id, true);
    }
    return {
        firsts, trainingFirst2: trainingFirst2 < 0 ? training / Math.max(1, t) : trainingFirst2, deliveries, fails, chases,
        end: { power: s.power, coins: s.coins, income: s.incomePerSecond, species: s.save.discovered.length, rebirths: s.save.rebirths },
    };
}

const mmss = (x: number | undefined) => x === undefined ? '  -  ' : `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
function quantile(sorted: number[], q: number): number | undefined {
    return sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : undefined;
}

const MILESTONES = ['first-delivery', 'first-chase', 'first-upgrade', 'forest', 'first-forest-egg', 'jungle', 'first-jungle-egg',
    'lagoon', 'first-lagoon-egg', 'desert', 'first-desert-egg', 'glacier', 'first-glacier-egg', 'volcano', 'first-volcano-egg', 'rebirth-1', 'rebirth-2'];
console.log(`Egg Run sim: ${SEEDS} seeds × ${MINUTES} active minutes per policy. Simulated time, assumed chase odds (ASSUME): compare presets, don't quote.`);
console.log('Each cell: median (p10–p90), and how many runs got there by the end (censored runs excluded from the times).\n');
for (const preset of Object.values(RUN_PRESETS)) {
    const balance = eggRunBalance(BALANCE, preset);
    console.log(`=== preset ${preset.id} (${preset.version})`);
    for (const policy of POLICIES) {
        const runs = Array.from({ length: SEEDS }, (_, i) => play(preset, balance, policy, i + 1));
        console.log(`  -- ${policy.id}`);
        for (const m of MILESTONES) {
            const times = runs.map(r => r.firsts[m]).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
            console.log(`     ${m.padEnd(17)} ${mmss(quantile(times, 0.5)).padStart(6)} (${mmss(quantile(times, 0.1))}–${mmss(quantile(times, 0.9))})  ${times.length}/${SEEDS}`);
        }
        const avg = (f: (r: Outcome) => number) => runs.reduce((sum, r) => sum + f(r), 0) / runs.length;
        console.log(`     training share of first 2 min ${(avg(r => r.trainingFirst2) * 100).toFixed(0)}% · per 10 min: ${(avg(r => r.deliveries) / MINUTES * 10).toFixed(1)} eggs home, ${(avg(r => r.fails) / MINUTES * 10).toFixed(1)} caught, ${(avg(r => r.chases) / MINUTES * 10).toFixed(1)} chases · trips failed ${(avg(r => r.fails / Math.max(1, r.fails + r.deliveries)) * 100).toFixed(0)}%`);
        console.log(`     at ${MINUTES} min: power ${avg(r => r.end.power).toFixed(0)}, income ${avg(r => r.end.income).toFixed(0)}/s, species ${avg(r => r.end.species).toFixed(1)}, rebirths ${avg(r => r.end.rebirths).toFixed(2)}`);
    }
    console.log('');
}
