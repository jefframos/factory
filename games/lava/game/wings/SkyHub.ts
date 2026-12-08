// SkyHub.ts: the second hub, straight on past the tower, up at the summit's height: a safe wooden floor over the whole room
// (no lava to fall in), the gold trophy, a few things to look at, and the teleporter back down to the first hub. Reaching it saves (it unlocks the first
// hub's teleporter up here). The house's last room: `floor` the summit room's last top, in through its end at `entryX`.

import { type WingKit, type WingResult } from '../Wing';
import { EXITS } from '../House';
import { PARAPET } from './RoomJson';

const LENGTH = 20;
/** The floor's top: level with the tower's summit block. */
export const SKY_FLOOR = 8.4;

export function build(w: WingKit, floor = SKY_FLOOR, entryX: number = EXITS.tower): WingResult {
    const SKY_FLOOR = floor;
    // (A roof in the open: a parapet round it, the sky over it.)
    w.walls(LENGTH, false, 'SKY HUB', { open: SKY_FLOOR + PARAPET });
    // (In straight on from the tower's end wall, through its doorway.)
    w.path(w.entryFloor(0, 15.7, LENGTH, SKY_FLOOR, entryX), SKY_FLOOR);
    w.decor('rug_rectangle_A', 0, SKY_FLOOR, 9, 1, false);
    w.decor('armchair', -5.6, SKY_FLOOR, 16, 2);
    w.decor('table_low', -2.8, SKY_FLOOR, 16.6, 1);
    w.decor('lamp_standing', 6.8, SKY_FLOOR, 18.8);
    w.decor('lamp_standing', -6.8, SKY_FLOOR, 2);
    w.decor('cactus_medium_A', 6.6, SKY_FLOOR, 2, 0, false);
    w.decor('pictureframe_large_A', 0, SKY_FLOOR + 3, LENGTH - 0.05, 2, false);
    return { trophy: w.world(-1.2, SKY_FLOOR, 7), spawn: w.world(-3.6, SKY_FLOOR, 4.5), heading: w.heading(0),
        hub: { pad: w.world(3.2, SKY_FLOOR, 12) } };
}
