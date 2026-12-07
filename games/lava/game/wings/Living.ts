// Living.ts: the first wing, on from the hub. No gaps at all: a walkway on from the hub's floor (level with it), one low
// step up to the corridor, across to the right and on through the doorway in the end wall: you can just walk to the
// first door. The way on is
// plain toy blocks only (the first rooms: easy to read); the furniture stands round the walls. Two other ways: off the third
// block right, a cabinet (coins, a gem) and toy blocks up the right side to the doorway's block; off the corridor left, a
// tall block to climb (coins) and down two more back to the corridor's end.

import { TOYS, type WingKit, type WingResult } from '../Wing';
import { EXITS } from '../House';

const LENGTH = 26;

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, { end: EXITS.living }, 'LIVING ROOM');
    // (The walkway: on from the hub's floor at its height, end to end with the step (they touch: nothing overlaps); the
    // step up to the corridor (0.25: under the controller's step height, walked up).)
    w.hop(0.3, 5.65, 2.4, 11.3, 0.5, TOYS.blue);
    w.hop(0.3, 11.75, 2.4, 0.9, 0.75, TOYS.yellow);
    // (The corridor: one long block (blocks end to end would flicker where they meet), then right along to the doorway.)
    w.hop(0, 17.2, 2, 10, 1, TOYS.teal);
    w.hop(4.3, 21.8, 6.6, 2, 1, TOYS.teal);
    // (On to the way out: a block up to the end wall's doorway.)
    w.hop(EXITS.living, 24.4, 3.2, 3.2, 1, TOYS.teal);

    // (Off the first long table to the left: a wide green block, then a purple one to climb, coins on top.)
    w.toy(-3, 15.7, 2, 2.6, 1.4, TOYS.green);
    w.toy(-5.6, 15.9, 2.2, 2.2, 3.1, TOYS.purple);
    w.toy(-5.4, 19.2, 2.2, 2.2, 2.4, TOYS.blue);
    w.toy(-2.8, 21.4, 2.2, 2, 1.6, TOYS.yellow);
    // (Off the armchair to the right: a small table, a cabinet with coins and a gem, then toy blocks up the right side
    // over to the doorway's tables.)
    w.decor('table_small', 3.2, 0, 8);
    w.decor('cabinet_medium', 5.6, 0, 8, 1);
    w.gem(5.6, 2.6, 8);
    w.toy(5.6, 11, 2.2, 2.2, 1.6, TOYS.blue);
    w.toy(5.2, 14.2, 2.2, 2.2, 2.2, TOYS.yellow);
    w.toy(5.8, 17.4, 2.4, 2.2, 2.6, TOYS.pink);
    w.toy(6.2, 19.9, 2, 1.4, 1.8, TOYS.green);
    // (Over the seam of the first two tables: a jump for it.)
    w.gem(0, 2.6, 14.2);

    // (The furniture round the walls, off the way: a couch and its table, an armchair.)
    w.decor('couch', -6.9, 0, 3, 1);
    w.decor('table_low', -4.8, 0, 3, 1);
    w.decor('armchair', -6.6, 0, 8, 1);
    w.decor('lamp_standing', -5.5, 0, 6);
    w.decor('lamp_standing', -6.5, 0, 24.6);
    w.decor('cabinet_medium_decorated', -6.6, 0, 10.5, 1);
    w.decor('cactus_medium_A', -3.5, 0, 25.2);
    w.decor('pictureframe_large_A', -7.8, 3, 9, 1, false);
    w.decor('pictureframe_large_A', 0, 3.5, LENGTH - 0.05, 2, false);
    return { spawn: w.world(0.3, 0.5, 2.2), heading: w.heading(0) };
}
