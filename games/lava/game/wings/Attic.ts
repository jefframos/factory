// Attic.ts: upstairs, the first room (its floor UPSTAIRS.floor up: its lava's up there too). In through a doorway in its
// near wall off the playroom's stairs, onto a landing; then two ways up toy blocks to the teal one: the right, climbing
// steadily (one to climb, coins), or the left, round by the wall (a gem on the tall blue one) and back across. On over the
// purple block to the yellow one by the way out, the checkpoint. Crate stacks along the walls.

import { COLORS, TOYS, type WingKit, type WingResult } from '../Wing';
import { UPSTAIRS } from '../House';

const LENGTH = 30;

export function build(w: WingKit): WingResult {
    // (The landing's top: the corridor's, up from this floor.)
    const landing = UPSTAIRS.landing - UPSTAIRS.floor;
    const half = UPSTAIRS.hole.width / 2;
    w.walls(LENGTH, true, 'ATTIC', { entry: { from: -half, to: half, bottom: landing, top: landing + 4.5 } });
    w.path([w.block(0, 1.2, UPSTAIRS.hole.width, 2.4, landing, COLORS.floor)], landing);

    // ---- the right way: steadily up ----
    w.hop(0.4, 4.2, 2.4, 2.2, 1.2, TOYS.blue, true);
    w.hop(2.8, 7.2, 2.2, 2.2, 1.9, TOYS.yellow);
    w.hop(4.8, 10.6, 2, 2, 2.6, TOYS.pink, true);
    w.hop(4.4, 14, 2.2, 2.2, 3.2, TOYS.green);
    w.hop(2, 17.2, 2.4, 2.2, 3.8, TOYS.teal, true);
    w.hop(4.6, 21, 2.2, 2.2, 4.4, TOYS.purple);
    w.hop(6.4, 25.8, 2.8, 4.4, 4.4, TOYS.yellow, true);
    w.cluster(4.8, 2.6, 10.6, 2, false);
    w.cluster(4.4, 3.2, 14, 2);

    // ---- the left way: round by the wall, back across to the teal block ----
    w.toy(-3, 3.6, 2.2, 2.2, 1, TOYS.green);
    w.toy(-5.4, 6.4, 2, 2, 1.8, TOYS.pink);
    w.toy(-5.6, 9.8, 2, 2, 2.6, TOYS.blue);
    w.toy(-4.4, 13.2, 2.2, 2.2, 3.2, TOYS.yellow);
    w.toy(-1.6, 16.4, 2, 2, 3.6, TOYS.purple);
    w.gem(-5.6, 4.6, 9.8);
    w.cluster(-4.4, 3.2, 13.2, 3, false);

    // (Crates stacked by the walls, to look at.)
    for (const [x, z, high] of [[7, 4, 3], [7.1, 15.6, 2], [-7, 21, 4], [-7.1, 26.4, 2]] as const) {
        for (let level = 0; level < high; level++) w.decor('crate', x, level * 0.8, z);
    }
    w.decor('lamp_standing', -6.8, 0, 2);
    w.decor('pictureframe_large_A', -7.8, 4, 12, 1, false);
    w.decor('pictureframe_large_A', 0, 5, LENGTH - 0.05, 2, false);
    return { trophy: w.world(6.4, 4.4, 24.4), spawn: w.world(6.4, 4.4, 26.8), heading: w.heading(Math.PI / 2) };
}
