// Kitchen.ts: the second wing. In from the left: stools, the table, the counters (the stove, a pot on top), up onto the
// oven; turning right along the fridges' tops; then the high road on toy blocks (one to climb, a gem on it) to the way out
// on the right. Other ways: off the second stool right, toy blocks up the right side (one to climb, coins) onto the high
// road; down off the oven to the left, the counters along the wall, coins, the sink (a gem).

import { TOYS, ENTRY_X, type WingKit, type WingResult } from '../Wing';

const LENGTH = 26;

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, true, 'KITCHEN');
    w.step('chair_stool', ENTRY_X, 1, 0.5);
    w.arc();
    w.step('chair_stool', -2.6, 2.7, 0.5);
    w.arc();
    w.step('table_medium_long', -2.6, 5, 1);
    w.step('kitchencounter_straight_A', -2.6, 7, 1);
    w.decor('stove_multi_countertop', -2.6, 0, 7);
    w.prop('kitchencounter_straight_A', -2.6, 0, 9.08);
    w.step('pot_A', -2.6, 9.3, 1.5, 0, 1);
    w.step('oven', -2.6, 11.6, 2);
    // (Right, along the fridges.)
    w.step('fridge_A', -0.6, 11.6, 2.5);
    w.step('fridge_A', 1.4, 11.6, 2.5);
    // (The high road: a block, one to climb (a gem on it), down to the pink one in the doorway.)
    w.hop(3.4, 15, 2, 2, 2.2, TOYS.teal, true);
    w.hop(5.6, 17.8, 2, 2, 3.6, TOYS.yellow);
    w.gem(5.6, 5.2, 17.8);
    w.hop(7, 21.8, 2, 3, 3, TOYS.pink, true);

    // (Off the second stool to the right: blocks stepping up the right side, onto the high road's teal one.)
    w.toy(0, 3, 2.2, 2.2, 1, TOYS.green);
    w.toy(3, 5.6, 2, 2, 1.6, TOYS.blue);
    w.toy(5.6, 8.4, 2, 2, 2.2, TOYS.purple);
    w.toy(4.4, 11.8, 2.2, 2.2, 2.6, TOYS.yellow);
    w.cluster(3, 1.6, 5.6, 2);
    w.cluster(4.4, 2.6, 11.8, 3, false);

    // (Down off the oven to the left: counters along the wall, coins, up onto the sink for a gem.)
    w.decor('kitchencounter_straight_A', -5.6, 0, 12);
    w.decor('kitchencounter_straight_A', -5.6, 0, 14.08);
    w.decor('kitchencounter_sink', -5.6, 0, 16.16);
    w.decor('pan_A', -5.6, 1, 12, 0, false);
    w.cluster(-5.6, 1, 13.6, 3, false);
    w.gem(-5.6, 3.4, 16.2);

    w.decor('lamp_standing', 6.8, 0, 1.5);
    w.decor('pictureframe_large_A', -7.8, 3, 6, 1, false);
    w.decor('pictureframe_large_A', 0, 3.5, LENGTH - 0.05, 2, false);
    return { trophy: w.world(7, 3, 21.2), spawn: w.world(7, 3, 22.6), heading: w.heading(Math.PI / 2) };
}
