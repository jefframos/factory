// Tower.ts: upstairs, the last room. In from the left a little down onto a big toy block, then up and up: toy blocks
// climbing across the room, a crate going up and down, arrows shooting across from the right wall; or the left way, round
// by the wall (no lift, longer). Both to the yellow block, then the big gold summit block: the gold trophy; over a bridge
// and out the door on the right to the sky hub.

import * as THREE from 'three';
import { ArrowTraps, type ArrowTrapDef } from '../ArrowTraps';
import { DOOR, HALF, TOYS, ENTRY_X, type WingKit, type WingResult } from '../Wing';

const LENGTH = 34;

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, true, 'TOWER');
    w.hop(ENTRY_X, 1.8, 4.4, 3, 4, TOYS.blue);
    w.hop(-0.6, 5.2, 2.2, 2.2, 4.6, TOYS.yellow);
    w.hop(2.4, 8.2, 2.2, 2.2, 5.2, TOYS.pink);
    // (A crate going up and down: its top from 5.2 to 6.8.)
    w.moving(new THREE.Vector3(2, 0.8, 2), (t, out) => out.set(5, 5.6 - Math.cos(t * 0.7) * 0.8, 11.4), w.model('crate'));
    w.hop(4.6, 15, 2.2, 2.2, 6.6, TOYS.green);
    w.hop(2, 18.4, 2.4, 2.2, 7.2, TOYS.teal);
    w.hop(-1, 21.4, 2.2, 2.2, 7.8, TOYS.purple);
    w.hop(-3.6, 24.8, 2.2, 2.2, 8.4, TOYS.yellow);
    w.hop(-1.2, 29.6, 5, 4.4, 8.4, TOYS.yellow);
    // (The bridge from the summit to the way out, the sky hub's floor beyond, level with it.)
    w.hop((1.3 + HALF) / 2, LENGTH - (DOOR.from + DOOR.to) / 2, HALF - 1.3, DOOR.from - DOOR.to, 8.4, TOYS.purple);

    // (The other way: off the pink block left, round by the wall, back onto the yellow one.)
    w.toy(-0.4, 11.4, 2.2, 2.2, 5.8, TOYS.blue);
    w.toy(-3.2, 14.4, 2.2, 2.2, 6.4, TOYS.yellow);
    w.toy(-4.6, 17.8, 2, 2, 7, TOYS.pink);
    w.toy(-4.2, 21.4, 2, 2, 7.6, TOYS.green);
    w.gem(-4.6, 9.1, 17.8);

    // (Arrows from the right wall across the climb, over the green and teal blocks.)
    const back = w.world(2.4, 5.2, 8.2);
    const traps: ArrowTrapDef[] = [[15, 6.6], [18.4, 7.2]].map(([z, top], i): ArrowTrapDef => ({
        at: [HALF - 0.05, top + 0.9, z], direction: '-x', range: HALF * 2, period: 2.4, offset: i * 1.1, back }));
    const arrows = new ArrowTraps(w.frame, traps, w.model('arrow_A'));

    w.decor('lamp_standing', 6.8, 0, 3);
    w.decor('pictureframe_large_A', -7.8, 5, 8, 1, false);
    w.decor('pictureframe_large_A', 0, 6, LENGTH - 0.05, 2, false);
    return { trophy: w.world(-1.2, 8.4, 29), spawn: w.world(-2.6, 8.4, 30.4), heading: w.heading(Math.PI),
        hazards: [arrows] };
}
