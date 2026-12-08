// sim-economy.ts: plays Launch's rules (simulator/, no 3D) as a steady player and prints when each purchase and biome
// happens, to tune balance.ts. Run: npm --prefix games/eggs run sim (bundled with esbuild, then node).
// The player: throws back to back (CATCH s each), aims well most of the time, keeps the best earners in the pens,
// sells the extras, buys whatever it can afford (cheapest first), and trains in blocks when the next biome needs power.
// Its best pets follow it, the playtime gifts are paid as they come, and it rebirths as soon as it can.
import { BALANCE, validateBalance, type Balance } from '../simulator/config/balance';
import { Sanctuary, newSave } from '../simulator/domain/Sanctuary';
import { PlaytimeGifts } from '../simulator/domain/Gifts';
import { LAUNCH, TRAINING } from '../game/EggsConfig';

const CATCH = 4.2, MINUTES = Number(process.argv[2] ?? 30), TRAIN_BLOCK = 25, TRAIN_GAP = 45;

export function run(balance: Balance, seed = 1, log = true): { at: number; what: string }[] {
    const s = new Sanctuary(balance, newSave(balance, 'launch', seed, 0));
    const events: { at: number; what: string }[] = [];
    let t = 0;
    const note = (what: string) => { events.push({ at: t, what }); };
    s.on(e => {
        if (e.type === 'bought') note(`${e.what} ${e.tier}`);
        else if (e.type === 'unlocked') note(`BIOME ${e.biome.id}`);
        else if (e.type === 'milestone') note(`milestone +${e.coins}`);
        else if (e.type === 'rebirth') note(`REBIRTH ${e.rebirths} (income x${s.rebirthIncome})`);
        else if (e.type === 'gift') note(`gift +${e.coins}`);
    });
    const gifts = new PlaytimeGifts(balance.gifts);
    let rnd = seed * 9301 + 49297;
    const random = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };
    let busy = 0, training = 0, lastTraining = -Infinity, rep = 0;
    const dt = 0.25;
    while (t < MINUTES * 60) {
        s.tick(dt);
        t += dt;
        for (const index of gifts.update(dt)) s.claimGift(index);
        if (s.canRebirth) s.rebirth();
        // (Buy anything affordable, cheapest first.)
        for (;;) {
            const options = [['gear', s.gearCost], ['pen', s.penCost], ['training', s.trainingCost]]
                .filter((o): o is [string, number] => o[1] !== undefined && o[1] <= s.coins).sort((a, b) => a[1] - b[1]);
            if (!options.length) break;
            const what = options[0][0];
            if (what === 'gear') s.buyGear(); else if (what === 'pen') s.buyPen(); else s.buyTraining();
        }
        const next = s.nextBiome;
        if (training > 0) {
            training -= dt;
            rep += dt;
            if (rep >= TRAINING.rep) { rep -= TRAINING.rep; s.trainRep(); }
            if (!s.nextBiome || s.nextBiome !== next) training = 0;
            continue;
        }
        if (next && s.save.gearTier >= 2 && t - lastTraining > TRAIN_GAP) { training = TRAIN_BLOCK; lastTraining = t; continue; }
        busy -= dt;
        if (busy > 0) continue;
        busy = CATCH;
        const begun = s.beginCatch();
        if (!begun.ok) continue;
        const meter = Math.min(1, 0.35 + random() * 0.75);
        const open = s.save.unlocked;
        const biome = meter > 0.55 ? open[open.length - 1] : open[Math.max(0, open.length - 2)];
        s.settleCatch(begun.value, biome, meter >= LAUNCH.perfect ? 1 : meter * 0.8);
        s.equipBest();
        s.followBest();
        // (Extras sold, the worst first, keeping one of each species and the pets.)
        const extras = s.save.creatures.filter(c => !s.isPlaced(c.id) && !s.isFollowing(c.id)).sort((a, b) => s.incomeOf(a) - s.incomeOf(b));
        for (const c of extras) if (s.save.creatures.length > s.save.pens + 4) s.sell(c.id);
    }
    if (log) {
        const mmss = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
        for (const e of events) console.log(mmss(e.at).padStart(6), e.what);
        console.log(`end ${mmss(t)}: coins ${Math.floor(s.coins)}, income ${s.incomePerSecond.toFixed(1)}/s, power ${s.power}, rebirths ${s.save.rebirths}, pets +${Math.round(s.followBonus * 100)}%, species ${s.save.discovered.length}, catches ${s.save.catches}`);
    }
    return events;
}

validateBalance(BALANCE);
run(BALANCE);
