// Living.ts: the first wing, on from the hallway. It teaches: big tops, short gaps, nothing moving; then the tables end to
// end, a corridor to run (no gaps to fall through), turning right at the end into the doorway. Two other ways: off the
// armchair right, a cabinet (coins, a gem) and toy blocks up the right side to the doorway's tables; off the tables left,
// a tall block to climb (coins) and down two more back to the corridor's end.

import { BOXES, TOYS, type WingKit, type WingResult } from '../Wing';

const LENGTH = 26;

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, true, 'LIVING ROOM');
    w.step('couch', 0.3, 2.2, 0.5, 1, 0, BOXES.couch);
    w.step('table_low', 0.3, 5.3, 0.5, 1);
    w.step('armchair', 0.6, 8, 0.5, 2, 0, BOXES.armchair);
    w.arc();
    w.step('cabinet_medium', 0, 10.3, 1, 1);
    // (The tables end to end: a corridor.)
    w.step('table_medium', 0, 13.2, 1);
    w.step('table_medium_long', 0, 15.7, 1, 1);
    w.arc();
    w.step('table_medium', 0, 18.2, 1);
    w.step('table_medium_long', 0, 20.7, 1, 1);
    // (Turning right, on through the doorway.)
    w.step('table_medium_long', 2.5, 21.8, 1);
    w.step('table_medium', 5, 21.8, 1);
    w.step('table_medium', 7, 21.8, 1);

    // (Off the first long table to the left: a wide green block, then a purple one to climb, coins on top.)
    w.toy(-3, 15.7, 2, 2.6, 1.4, TOYS.green);
    w.toy(-5.6, 15.9, 2.2, 2.2, 3.1, TOYS.purple);
    w.cluster(-5.6, 3.1, 15.9, 3, false);
    w.toy(-5.4, 19.2, 2.2, 2.2, 2.4, TOYS.blue);
    w.toy(-2.8, 21.4, 2.2, 2, 1.6, TOYS.yellow);
    w.cluster(-5.4, 2.4, 19.2, 2);
    // (Off the armchair to the right: a small table, a cabinet with coins and a gem, then toy blocks up the right side
    // over to the doorway's tables.)
    w.decor('table_small', 3.2, 0, 8);
    w.decor('cabinet_medium', 5.6, 0, 8, 1);
    w.cluster(5.6, 1, 8, 2, false);
    w.gem(5.6, 2.6, 8);
    w.toy(5.6, 11, 2.2, 2.2, 1.6, TOYS.blue);
    w.toy(5.2, 14.2, 2.2, 2.2, 2.2, TOYS.yellow);
    w.toy(5.8, 17.4, 2.4, 2.2, 2.6, TOYS.pink);
    w.toy(6.2, 19.9, 2, 1.4, 1.8, TOYS.green);
    w.cluster(5.2, 2.2, 14.2, 2, false);
    w.cluster(5.8, 2.6, 17.4, 2);
    // (Over the seam of the first two tables: a jump for it.)
    w.gem(0, 2.6, 14.2);

    w.decor('lamp_standing', -5.5, 0, 6);
    w.decor('lamp_standing', -6.5, 0, 24.6);
    w.decor('cabinet_medium_decorated', -6.6, 0, 10.5, 1);
    w.decor('cactus_medium_A', -3.5, 0, 25.2);
    w.decor('pictureframe_large_A', -7.8, 3, 9, 1, false);
    w.decor('pictureframe_large_A', 0, 3.5, LENGTH - 0.05, 2, false);
    return { trophy: w.world(5, 1, 21.8), spawn: w.world(2.5, 1, 21.8), heading: w.heading(Math.PI / 2) };
}
