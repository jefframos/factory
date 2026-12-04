// Bedroom.ts: the third wing, the long one. In from the left, a drop onto the big bed; the nightstand, the desk, a storage
// crate going up and down, three shelves up a wall, the crate stack. Then the arrow gallery: tall toy pillars in a line
// with gaps between, slits in the left wall shooting arrows across in a wave, turning right at the end (more slits in the
// end wall) to the way out. Other ways: the guest bed (coins, a gem); a climb up toy towers on the right, and off the last
// one the high road down the right side (the same arrows across it) to the way out.

import * as THREE from 'three';
import { ArrowTraps, type ArrowTrapDef } from '../ArrowTraps';
import { BOXES, COLORS, HALF, TOYS, ENTRY_X, type WingKit, type WingResult } from '../Wing';

const LENGTH = 42.3;
/** The gallery's pillars: their tops, where the line runs (x), where it turns right (z). */
const GALLERY = { top: 4.8, x: -3.6, turn: LENGTH - 4.2 };

export function build(w: WingKit): WingResult {
    w.walls(LENGTH, true, 'BEDROOM');
    w.step('bed_double_A', ENTRY_X, 2.6, 0.5, 0, 0, BOXES.bed_double_A);
    w.step('cabinet_small', -2.8, 5.3, 1);
    w.arc();
    w.step('desk', -3.6, 8, 1, 1);
    // (A storage crate going up and down: its top from 1 to 3.)
    w.moving(new THREE.Vector3(2, 0.8, 2), (t, out) => out.set(-3.6, 1.6 - Math.cos(t * 0.7), 11), w.model('crate'));
    // (A wall down the room, three shelves up its side.)
    w.block(-4.05, 17.1, 0.3, 8.6, 6, COLORS.partition);
    for (const [z, top] of [[14.2, 3.4], [17, 3.8], [19.8, 4.2]]) {
        // (A shelf's top is 0.1 over its origin; its back against the wall.)
        w.path(w.prop('shelf_A_big', -3.9, top - 0.1, z, 1), top);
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
    w.coin(GALLERY.x, GALLERY.top + 1.6, 27.1);
    w.coin(GALLERY.x, GALLERY.top + 1.6, 30.3);
    w.coin(GALLERY.x, GALLERY.top + 1.6, 33.5);
    w.coin(1.3, GALLERY.top + 1.6, GALLERY.turn);
    const start = w.world(-3.6, GALLERY.top, 22.6);
    const corner = w.world(GALLERY.x, GALLERY.top, GALLERY.turn);
    const traps: ArrowTrapDef[] = [
        // (Down the left wall, across the line: a wave running along it.)
        ...[25.5, 28.7, 31.9, 35.1].map((z, i): ArrowTrapDef => ({
            at: [-HALF + 0.05, GALLERY.top + 0.9, z], direction: 'x', range: HALF * 2, period: 2.6, offset: i * 0.55, back: start })),
        // (Out of the end wall, across the way to the door.)
        ...[-0.3, 2.9].map((x, i): ArrowTrapDef => ({
            at: [x, GALLERY.top + 0.9, LENGTH - 0.05], direction: '-z', range: 10, period: 2.2, offset: 0.4 + i * 0.7, back: corner })),
    ];
    const arrows = new ArrowTraps(w.frame, traps, w.model('arrow_A'));
    w.sign('MIND THE ARROWS', GALLERY.x, 7, 23.8, Math.PI, 3);

    // (Off the big bed to the right: a nightstand, then the guest bed with its coins and a gem.)
    w.decor('cabinet_small', -0.35, 0, 4.1);
    w.decor('bed_single_A', 1.85, 0, 4.6);
    w.cluster(1.85, 0.5, 4.4, 3, false);
    w.gem(1.85, 1.45, 5.6);
    // (The climb up the right: off the desk onto a block, then three towers, each one a climb, over to the crates.)
    w.toy(-1, 8.4, 1.8, 2, 1.6, TOYS.green);
    w.toy(0.2, 11.8, 2, 2, 3.4, TOYS.blue);
    w.toy(-0.4, 15.2, 2, 2, 5, TOYS.purple);
    w.toy(-1, 19, 2, 2, 5.2, TOYS.yellow);
    w.cluster(0.2, 3.4, 11.8, 2);
    w.cluster(-1, 5.2, 19, 2, false);
    w.gem(-0.4, 6.6, 15.2);
    // (Off the last tower: the high road down the right side, the gallery's arrows across it too, to the way out.)
    const road: [number, number, string][] = [[1.6, 22.4, TOYS.teal], [3.2, 25.8, TOYS.blue], [4.2, 29.2, TOYS.green],
        [4.6, 32.6, TOYS.pink], [5.4, 35.6, TOYS.yellow]];
    for (const [x, z, color] of road) w.toy(x, z, 2.2, 2.2, GALLERY.top, color);
    w.cluster(3.2, GALLERY.top, 25.8, 2);
    w.cluster(4.6, GALLERY.top, 32.6, 2);
    // (Along the top of the wall: for the high levels.)
    w.cluster(-4.05, 6, 16.1, 4, false);

    w.decor('lamp_standing', 6.5, 0, 9);
    w.decor('book_set', -3.0, 1.25, 8.4, 1, false);
    w.decor('pictureframe_large_A', -7.8, 3, 5, 1, false);
    w.decor('pictureframe_large_A', 7.8, 3, 14, 3, false);
    return { trophy: w.world(6.6, GALLERY.top, GALLERY.turn), spawn: w.world(5.6, GALLERY.top, GALLERY.turn),
        heading: w.heading(Math.PI / 2), hazards: [arrows] };
}
