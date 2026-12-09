// SafeRoomDef.ts: a safe room's size and settings (SafeRoom.ts builds it; House.ts lists them).

import { HALF } from '../Wing';

/** How long a safe room is: as wide plus 4 m (room to walk in before the stairs; web/public/editor.js has the same). */
export const SAFE_LENGTH = HALF * 2 + 4;

export interface SafeRoomDef {
    /** Where the way in is across x (the room before's doorway). */
    entryX: number;
    /** The floor's top (up from this room's frame): the room before's last top. */
    floor: number;
    /** How far the stairs climb. */
    rise: number;
    /** Which way it turns ('straight': on through its end wall, no turn; 'none': the last room, no way on). */
    turn: 'right' | 'left' | 'straight' | 'none';
}
