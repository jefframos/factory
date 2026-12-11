// BikeConfig.ts: Bike Up's tunables, in one place.

/** The climb's rules. */
/**
 * The bike's jump: `hop` m/s up (gravity 20: 2 m high; the gym's bike is 6.5, 1 m), a second in the air (`maxJumps` 2)
 * as strong (`air`). The tower's jump gaps are sized to these (tools/build-climb.mjs): change them together.
 */
/** The ride: its top speed (m/s; the gym's stunt bike is 13). Acceleration stays the bike's own (vehicles.json). */
export const RIDE = { top: 16.5 };

export const JUMP = { hop: 9, maxJumps: 2, air: 1,
    /** Its look: the ring at the wheels (m wide at its widest, s long). */
    ring: 2.6, ringTime: 0.35 };

export const CLIMB = {
    /** Landed this far (m) below the last checkpoint's ground: put back on it (falls lose height, never past it). */
    floor: 3,
    /** Fell under the world this far (m): put back on the checkpoint. */
    void: -20,
    /** The finish's moment: this long (s) before the next climb starts back at the hub. */
    finishHold: 6,
    /** A message (checkpoint!, ...) stays up this long (s). */
    toastTime: 2.2,
    /** The controls line shows this long (s) at the start (keyboard). */
    helpTime: 8,
    /** The last stable ground is remembered every this long (s) (where a crash off a deck puts the bike back). */
    safeEvery: 0.25,
};

/** The gates (checkpoints and the finish): posts this far apart (m), this tall; passing between them counts. */
/**
 * A checkpoint: a glowing circle on the deck (`radius` m: the corner decks are 10 across) with a flag on its outer edge
 * (`pole` m high). Ridden anywhere into it (`reach` m from its middle, a little past the drawn edge), it's reached.
 */
export const GATE = { radius: 4, line: 0.45, reach: 4.6, pole: 4.2, poleWidth: 0.1 };

/** The sky by height: the ground's day blue up through deep blue into space (the finish's height: all space). */
export const SKY = {
    day: '#8fd3ff', high: '#3d6fd8', space: '#05071a',
    /** Fog (the far ground melts into the sky): near and far (m), thinned up high. */
    fogNear: 70, fogFar: 320,
    /** Stars fade in from this share of the way up. */
    starsFrom: 0.55,
};

export const CAMERA = {
    /** The camera's look for the ground over it (CameraRig groundReach): under the tower's gap between turns (12 m+),
     *  so the floor above isn't taken for a slope to ride the camera up over. */
    groundReach: 4, fov: 62, far: 900 };
