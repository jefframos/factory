// Bedroom.ts: the third wing, the long one. In from the left, a drop onto a big block (where the bed was), a small one, a
// long one, a storage crate going up and down, three ledges up a wall, the crate stack (the way on: toy blocks and crates
// only; the bed and desk stand by the walls). Then the arrow gallery: tall toy pillars in a line
// with gaps between, two slits in the left wall shooting arrows across together (a long safe gap between), across to the
// right at the end (one slit in the end wall) to the way out in the end wall. Other ways: the guest bed (coins, a gem); a climb up toy towers on the right, and off the last
// one the high road down the right side (the same arrows across it) to the way out.

import * as THREE from 'three';
import { ArrowTraps, type ArrowTrapDef } from '../ArrowTraps';
import { COLORS, HALF, TOYS, ENTRY_X, type WingKit, type WingResult } from '../Wing';
import { EXITS } from '../House';

const LENGTH = 42.3;
/** The gallery's pillars: their tops, where the line runs (x), where it turns right (z). */
const GALLERY = { top: 4.8, x: -3.6, turn: LENGTH - 4.2 };

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, { end: EXITS.bedroom }, 'BEDROOM');
    // (Where the bed, the nightstand and the desk were: the same tops.)
    w.hop(-3.65, 2.6, 3.1, 3, 0.5, TOYS.blue);
    w.hop(-2.8, 5.3, 1, 1, 1, TOYS.yellow);
    w.hop(-3.6, 8, 1.5, 3, 1, TOYS.green);
    // (A storage crate going up and down: its top from 1 to 3.)
    w.moving(new THREE.Vector3(2, 0.8, 2), (t, out) => out.set(-3.6, 1.6 - Math.cos(t * 0.7), 11), w.model('crate'));
    // (A wall down the room, three shelves up its side.)
    w.block(-4.05, 17.1, 0.3, 8.6, 6, COLORS.partition);
    for (const [z, top] of [[14.2, 3.4], [17, 3.8], [19.8, 4.2]]) {
        // (A ledge where a shelf was: half a metre out from the wall, two wide.)
        w.path([w.toy(-3.65, z, 0.5, 2, top, TOYS.yellow, top - 0.4)], top);
    }
    const crates: ReturnType<WingKit['prop']> = [];
    for (const x of [-4.6, -2.6]) for (let level = 0; level < 6; level++) crates.push(...w.prop('crate', x, level * 0.8, 22.6));
    w.path(crates.filter(crate => crate.max.y > 4.7), GALLERY.top);

    // ---- the arrow gallery ----
    const colors = [TOYS.blue, TOYS.yellow, TOYS.green, TOYS.purple];
    [25.5, 28.7, 31.9, 35.1].forEach((z, i) => w.hop(GALLERY.x, z, 2.2, 2.6, GALLERY.top, colors[i]));
    w.hop(GALLERY.x, GALLERY.turn, 2.2, 2.2, GALLERY.top, TOYS.pink);
    [-0.3, 2.9].forEach((x, i) => w.hop(x, GALLERY.turn, 2.6, 2.2, GALLERY.top, colors[i + 2]));
    w.hop(6.4, GALLERY.turn, 3.2, 2.2, GALLERY.top, TOYS.teal);
    // (On to the way out.)
    w.hop(EXITS.bedroom + 0.1, (GALLERY.turn + 1.1 + LENGTH) / 2, 3.2, LENGTH - GALLERY.turn - 1.1, GALLERY.top, TOYS.pink);
    const start = w.world(-3.6, GALLERY.top, 22.6);
    const corner = w.world(GALLERY.x, GALLERY.top, GALLERY.turn);
    const traps: ArrowTrapDef[] = [
        // (Down the left wall, across the line: two, firing together (one long safe gap between, the lines green).)
        ...[27, 33].map((z): ArrowTrapDef => ({
            at: [-HALF + 0.05, GALLERY.top + 0.9, z], direction: 'x', range: HALF * 2, period: 4.2, offset: 0, back: start })),
        // (Out of the end wall, across the way to the door: one, out of step with the wall's.)
        { at: [1.3, GALLERY.top + 0.9, LENGTH - 0.05], direction: '-z', range: 10, period: 4.2, offset: 2.1, back: corner },
    ];
    const arrows = new ArrowTraps(w.frame, traps, w.model('arrow_A'));
    w.sign('MIND THE ARROWS', GALLERY.x, 7, 23.8, Math.PI, 3);

    // (Off the big bed to the right: a nightstand, then the guest bed with its coins and a gem.)
    w.decor('cabinet_small', -0.35, 0, 4.1);
    w.decor('bed_single_A', 1.85, 0, 4.6);
    w.gem(1.85, 1.45, 5.6);
    // (The climb up the right: off the desk onto a block, then three towers, each one a climb, over to the crates.)
    w.toy(-1, 8.4, 1.8, 2, 1.6, TOYS.green);
    w.toy(0.2, 11.8, 2, 2, 3.4, TOYS.blue);
    w.toy(-0.4, 15.2, 2, 2, 5, TOYS.purple);
    w.toy(-1, 19, 2, 2, 5.2, TOYS.yellow);
    w.gem(-0.4, 6.6, 15.2);
    // (Off the last tower: the high road down the right side, the gallery's arrows across it too, to the way out.)
    const road: [number, number, string][] = [[1.6, 22.4, TOYS.teal], [3.2, 25.8, TOYS.blue], [4.2, 29.2, TOYS.green],
        [4.6, 32.6, TOYS.pink], [5.4, 35.6, TOYS.yellow]];
    for (const [x, z, color] of road) w.toy(x, z, 2.2, 2.2, GALLERY.top, color);
    // (Along the top of the wall: for the high levels.)

    // (The bedroom by the walls, off the way: the bed, the desk and its books.)
    w.decor('bed_double_A', -6.3, 0, 7, 1);
    w.decor('desk', 6.8, 0, 12, 3);
    w.decor('book_set', 6.8, 1, 12, 3, false);
    w.decor('lamp_standing', 6.5, 0, 9);
    w.decor('pictureframe_large_A', -7.8, 3, 5, 1, false);
    w.decor('pictureframe_large_A', 7.8, 3, 14, 3, false);
    return { spawn: w.world(ENTRY_X, 0.5, 2.6), heading: w.heading(0), hazards: [arrows] };
}
