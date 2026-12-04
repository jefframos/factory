// SuperSword.ts
//
// The HOLO KATANA: claimed from its button over HOLD (for a rewarded video), it's in hand for `seconds`, every hit of the
// player's `damage` times what their own hit does (it grows with them, so it's a boost, never the game), the blade
// shimmering through the colours, sparkling, bursting where it lands. Then it cools down for `cooldown` seconds, and can be
// had again. Its time runs only while there's something to hit (like the power-ups'). Not saved.

/**
 * on (debug); from this wall on; in hand (s); cooling down after (s); the player's own hit times this; a rewarded video to
 * claim it (off: free); sparkles on the blade and bursts as it lands.
 */
export const SUPER_SWORD = { on: true, fromWall: 3, seconds: 30, cooldown: 30, damage: 3, video: true, particles: true };

export type SwordPhase = 'ready' | 'active' | 'cooling';

let phase: SwordPhase = 'ready';
let left = 0;

export const SuperSword = {
    get phase(): SwordPhase {
        return phase;
    },
    /** In hand now. */
    get active(): boolean {
        return phase === 'active';
    },
    /** Seconds it's in hand still, or till it can be had again. */
    get left(): number {
        return left;
    },
    /** How much of its time is left (in hand), or how near it is to being ready (cooling); 1 when ready. */
    get share(): number {
        if (phase === 'ready') return 1;
        return phase === 'active' ? left / SUPER_SWORD.seconds : 1 - left / SUPER_SWORD.cooldown;
    },

    start(): void {
        phase = 'active';
        left = SUPER_SWORD.seconds;
    },

    /** (Debug.) Ready now. */
    ready(): void {
        phase = 'ready';
        left = 0;
    },

    /** Only while there's something to hit. */
    update(delta: number): void {
        if (phase === 'ready') return;
        left -= delta;
        if (left > 0) return;
        phase = phase === 'active' ? 'cooling' : 'ready';
        left = phase === 'cooling' ? SUPER_SWORD.cooldown : 0;
    },
};
