import type { RoomData } from '../../game/wings/RoomJson';

export function scoreRoom(room: RoomData): { score: number };
export function entryLanding(room: RoomData, entryX: number): { x: number; z: number; w: number; d: number; top: number } | undefined;
