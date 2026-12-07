// Attic.ts: upstairs, the first run (its lava up there too). In from the safe room at the top of the big stairs onto a
// landing; then two ways up toy blocks to the teal one: the right, climbing steadily (one to climb, coins), or the left,
// round by the wall (a gem on the tall blue one) and back across. On over the purple block to the yellow one and the way
// out in the end wall. Crate stacks along the walls.

import { ENTRY_X, TOYS, type WingKit, type WingResult } from '../Wing';
import { EXITS } from '../House';
import { stompers } from '../Traps';

const LENGTH = 30;

export function build(w: WingKit): WingResult {
    // (The landing: from the way in (the safe room's landing, level) across to the first blocks.)
    const landing = 0.5;
    w.walls(LENGTH, { end: EXITS.attic }, 'ATTIC');
    const from = ENTRY_X - 1.8, to = 1;
    w.path(w.entryFloor((from + to) / 2, to - from, 2.4, landing, ENTRY_X), landing);

    // ---- the right way: steadily up ----
    w.hop(0.4, 4.2, 2.4, 2.2, 1.2, TOYS.blue);
    w.hop(2.8, 7.2, 2.2, 2.2, 1.9, TOYS.yellow);
    w.hop(4.8, 10.6, 2, 2, 2.6, TOYS.pink);
    w.hop(4.4, 14, 2.2, 2.2, 3.2, TOYS.green);
    w.hop(2, 17.2, 2.4, 2.2, 3.8, TOYS.teal);
    w.hop(4.6, 21, 2.2, 2.2, 4.4, TOYS.purple);
    w.hop(6.4, 25.8, 2.8, 4.4, 4.4, TOYS.yellow);
    // (On to the way out.)
    w.hop(EXITS.attic + 0.1, 29, 3.2, 2, 4.4, TOYS.blue);

    // ---- the left way: round by the wall, back across to the teal block ----
    w.toy(-3, 3.6, 2.2, 2.2, 1, TOYS.green);
    w.toy(-5.4, 6.4, 2, 2, 1.8, TOYS.pink);
    w.toy(-5.6, 9.8, 2, 2, 2.6, TOYS.blue);
    w.toy(-4.4, 13.2, 2.2, 2.2, 3.2, TOYS.yellow);
    w.toy(-1.6, 16.4, 2, 2, 3.6, TOYS.purple);
    w.gem(-5.6, 4.6, 9.8);

    // (Crates stacked by the walls, to look at.)
    for (const [x, z, high] of [[7, 4, 3], [7.1, 15.6, 2], [-7, 21, 4], [-7.1, 26.4, 2]] as const) {
        for (let level = 0; level < high; level++) w.decor('crate', x, level * 0.8, z);
    }
    w.decor('lamp_standing', -6.8, 0, 2);
    w.decor('pictureframe_large_A', -7.8, 4, 12, 1, false);
    w.decor('pictureframe_large_A', 0, 5, LENGTH - 0.05, 2, false);
    // (Stompers: over the green block (jump on when it's up), and over the wide yellow one by the way out (run under it).
    // A hit: back on the block before.)
    const slams = stompers(w, [
        { x: 4.4, z: 14, width: 2.2, depth: 2.2, top: 3.2, back: [4.8, 2.6, 10.6] },
        { x: 6.4, z: 25.8, width: 2.6, depth: 2.6, top: 4.4, phase: 0.45, back: [4.6, 4.4, 21] },
    ]);
    return { spawn: w.world(ENTRY_X, landing, 1.2), heading: w.heading(0), hazards: [slams] };
}
