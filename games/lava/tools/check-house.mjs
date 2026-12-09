#!/usr/bin/env node
// check-house.mjs: the level review. Every room in games/lava/rooms/house.json, from its layout alone:
//
//   node games/lava/tools/check-house.mjs [--all]
//
// - beatable: every jump of the way within the base jump's reach (score.js REACH: 2.3 across, 1 up), or off a trampoline
//   on the way (its bounce: about 2.45 up, 1.8 across), or onto a moving block where it comes nearest; the way's start
//   under the spawn, its end at the way out;
// - nothing solid in the way: no two blocks of the way overlapping (they're columns from the floor), nor a block off the
//   way over one;
// - hazards: never on the first or the last block (the warm-up and the doorway);
// - clutter: the pieces off the way (a gem's block, a detour's), the gems, the hazards, counted: more than BUSY is flagged.
// Prints a line a room (its sections, score against the curve) and the problems; exits 1 if any room can't be beaten.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REACH, entryLanding, jump, routeSteps, scoreRoom, targetScore } from '../web/public/score.js';

const ROOMS = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'rooms');
const ALL = process.argv.includes('--all');
const BOUNCE = { rise: 2.5, gap: 1.9 };
/** Hand-made rooms may ask for a ledge grab: a step up to this much is a grab, not a fail. */
const GRAB = 2.0;
const BUSY = 6;

const read = file => JSON.parse(readFileSync(file, 'utf-8'));
const house = read(join(ROOMS, 'house.json'));
const inside = (p, b, pad = 0.2) => Math.abs(p[0] - b.x) <= b.w / 2 + pad && Math.abs(p[2] - b.z) <= b.d / 2 + pad;
const crosses = (a, b, m = 0.05) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 - m && Math.abs(a.z - b.z) < (a.d + b.d) / 2 - m;

let failed = 0, flagged = 0;
const ENTRY_X = -3.65;
for (const [index, plan] of house.rooms.entries()) {
    const file = read(join(ROOMS, `${plan.layout}.json`));
    // (As the game builds it: a safe platform inside its way in (after a straight corridor, the middle; else ENTRY_X)
    // if the doorway opens onto lava, the way's first step.)
    const before = house.rooms[index - 1];
    const landing = before ? entryLanding(file, (before.turn ?? 'right') === 'straight' ? 0 : ENTRY_X) : undefined;
    const room = landing ? { ...file, route: [{ kind: 'hop', ...landing, color: 'teal' }, ...file.route] } : file;
    const generated = room.source === 'generated';
    const steps = routeSteps(room);
    const fails = [], notes = [];
    const pads = room.hazards.filter(h => h.kind === 'trampolines').flatMap(h => h.defs).filter(d => !d.side);
    // (The jumps.)
    let hardest = 0;
    for (let i = 1; i < steps.length; i++) {
        const a = steps[i - 1];
        // (A ramp (many boxes): you jump onto its foot, its lowest.)
        const b = steps[i].boxes.length > 1 ? { ...steps[i], reach: { ...steps[i].reach, low: Math.min(...steps[i].boxes.map(box => box.y1)) } } : steps[i];
        const j = jump(a, b);
        if (j.past && j.gap <= REACH.gap && j.rise <= REACH.rise + 0.05) continue;
        hardest = Math.max(hardest, j.past ? 1 : j.near);
        if (!j.past) continue;
        const bounced = pads.some(p => a.boxes.some(box => inside([p.x, 0, p.z], box)));
        if (bounced && j.rise <= BOUNCE.rise && j.gap <= BOUNCE.gap) continue;
        if (!generated && j.gap <= REACH.gap && j.rise <= GRAB) { notes.push(`step ${i}->${i + 1}: a ledge grab (${j.rise.toFixed(2)} up)`); continue; }
        fails.push(`step ${i}->${i + 1} out of reach: ${j.gap.toFixed(2)} across, ${j.rise.toFixed(2)} up${bounced ? ' (even with the bounce)' : ''}`);
    }
    // (The start and the way out.)
    if (steps.length && !steps.slice(0, landing ? 2 : 1).some(step => step.boxes.some(box => inside(room.spawn, box, 0.6)))) fails.push('the spawn is not on the first step');
    const end = steps.at(-1);
    // (The way's furthest step (a room can double back to its key before the door).)
    const furthest = Math.max(...steps.map(step => step.reach.maxZ));
    if (end && (room.exit ?? 'end') === 'end' && furthest < room.length - 2) (generated ? fails : notes).push(`the way ends ${(room.length - furthest).toFixed(1)} m short of the way out`);
    // (Overlaps: the way's own blocks, the pieces off it.)
    const hops = room.route.filter(s => s.kind === 'hop');
    for (let i = 0; i < hops.length; i++) for (let k = i + 1; k < hops.length; k++) {
        if (crosses(hops[i], hops[k])) fails.push(`blocks of the way overlap (${i + 1}, ${k + 1})`);
    }
    for (const toy of room.toys) for (const [i, hop] of hops.entries()) {
        if (crosses(toy, hop)) fails.push(`a block off the way overlaps the way's block ${i + 1}`);
    }
    // (Hazards: not on the first block nor the last.)
    const first = hops[0], last = hops.at(-1);
    for (const h of room.hazards) for (const def of h.defs ?? []) {
        const at = def.at ? [def.at[0], def.at[1], def.at[2]] : [def.x, 0, def.z];
        if (h.kind === 'arrows') {
            const list = generated ? fails : notes;
            if (first && Math.abs(at[2] - first.z) < first.d / 2 + 0.5) list.push('arrows over the first block');
            if (last && Math.abs(at[2] - last.z) < last.d / 2 + 0.5) list.push('arrows over the last block');
        } else if (!def.side && h.kind !== 'trampolines') {
            if (first && inside(at, first, 0)) fails.push(`${h.kind} on the first block`);
            if (last && inside(at, last, 0)) fails.push(`${h.kind} on the last block`);
        }
    }
    // (Clutter.)
    const hazards = room.hazards.reduce((n, h) => n + (h.defs?.length ?? 1), 0);
    const busy = room.toys.length + room.gems.length + hazards + room.movers.filter((_m, i) => !room.route.some(s => s.kind === 'mover' && s.index === i)).length;
    if (busy > BUSY) notes.push(`busy: ${busy} pieces besides the way`);
    const score = scoreRoom(room).score, target = targetScore(plan.n);
    if (fails.length) failed++;
    if (notes.length) flagged++;
    if (ALL || fails.length || notes.length) {
        const sections = room.sections?.length ? room.sections.join(',') : room.source ?? 'hand-made';
        console.log(`${String(plan.n).padStart(2)} ${plan.layout.padEnd(12)} ${sections.padEnd(34)} ${score.toFixed(1)}/${target.toFixed(1)} `
            + `${steps.length} steps, hardest ${Math.round(hardest * 100)}%${fails.length ? '  FAIL' : ''}`);
        for (const f of fails) console.log(`     x ${f}`);
        for (const n of notes) console.log(`     - ${n}`);
    }
}
console.log(`\n${house.rooms.length} rooms: ${house.rooms.length - failed} beatable, ${failed} not; ${flagged} flagged.`);
process.exit(failed ? 1 : 0);
