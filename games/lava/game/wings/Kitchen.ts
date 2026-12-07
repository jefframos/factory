// Kitchen.ts: the second wing. In from the left: two small blocks, a long one, up a step, up onto a taller one; turning
// right along a high block; then the high road on toy blocks (one to climb, a gem on it) to the way out in the end wall
// (the way on: plain toy blocks only, as the stools, table, counters, oven and fridges were; the kitchen's furniture stands
// by the walls). Other ways: off the second stool right, toy blocks up the right side (one to climb, coins) onto the high
// road; down off the oven to the left, the counters along the wall, coins, the sink (a gem).

import { TOYS, ENTRY_X, type WingKit, type WingResult } from '../Wing';
import { EXITS } from '../House';
import { axes } from '../Traps';

const LENGTH = 26;

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, { end: EXITS.kitchen }, 'KITCHEN');
    // (Where the stools, the table and counter, the pot, the oven and the fridges were: the same tops.)
    w.hop(ENTRY_X, 1, 0.8, 0.8, 0.5, TOYS.blue);
    w.hop(-2.6, 2.7, 0.8, 0.8, 0.5, TOYS.yellow);
    w.hop(-2.6, 6.02, 3, 4.04, 1, TOYS.green);
    w.hop(-2.6, 9.1, 2, 2.04, 1.5, TOYS.purple);
    w.hop(-2.6, 11.75, 2, 2.35, 2, TOYS.pink);
    // (Right, along the high block.)
    w.hop(0.4, 11.72, 4, 2.24, 2.5, TOYS.blue);
    // (The high road: a block, one to climb (a gem on it), down to the pink one in the doorway.)
    w.hop(3.4, 15, 2, 2, 2.2, TOYS.teal);
    w.hop(5.6, 17.8, 2, 2, 3.6, TOYS.yellow);
    w.gem(5.6, 5.2, 17.8);
    w.hop(7, 21.8, 2, 3, 3, TOYS.pink);
    // (On to the way out.)
    w.hop(EXITS.kitchen, 24.4, 2.5, 3.2, 3, TOYS.green);

    // (Off the second stool to the right: blocks stepping up the right side, onto the high road's teal one.)
    w.toy(0, 3, 2.2, 2.2, 1, TOYS.green);
    w.toy(3, 5.6, 2, 2, 1.6, TOYS.blue);
    w.toy(5.6, 8.4, 2, 2, 2.2, TOYS.purple);
    w.toy(4.4, 11.8, 2.2, 2.2, 2.6, TOYS.yellow);

    // (Down off the oven to the left: counters along the wall, coins, up onto the sink for a gem.)
    w.decor('kitchencounter_straight_A', -5.6, 0, 12);
    w.decor('kitchencounter_straight_A', -5.6, 0, 14.08);
    w.decor('kitchencounter_sink', -5.6, 0, 16.16);
    w.decor('pan_A', -5.6, 1, 12, 0, false);
    w.gem(-5.6, 3.4, 16.2);

    // (The kitchen by the walls, off the way: the stove, the fridges.)
    w.decor('stove_multi_countertop', -6.85, 0, 2, 1);
    w.decor('fridge_A', 6.8, 0, 4, 3);
    w.decor('lamp_standing', 6.8, 0, 1.5);
    w.decor('pictureframe_large_A', -7.8, 3, 6, 1, false);
    w.decor('pictureframe_large_A', 0, 3.5, LENGTH - 0.05, 2, false);
    // (Two axes swinging across the way: over the long green block (across it, side to side), and over the high blue
    // one (along the way, so you cross its line); time the run past. A hit: back on the block before.)
    const blades = axes(w, [
        { x: -2.6, z: 6.2, top: 1, axis: 'x', back: [-2.6, 0.5, 2.7] },
        { x: 0.4, z: 11.72, top: 2.5, axis: 'z', phase: 0.5, back: [-2.6, 2, 11.75] },
    ]);
    return { spawn: w.world(ENTRY_X, 0.5, 1), heading: w.heading(0), hazards: [blades] };
}
