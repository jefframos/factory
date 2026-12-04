// LavaConfig.ts
//
// The lava course's numbers: the player's levels (coins collected fill the bar; each level runs faster and jumps higher),
// the coins (worth, respawn), the checkpoints' trophies, the lava, and the effects' switches (all in the ?debug panel).

/**
 * Levels: collecting fills the bar (a coin 1, a gem GEMS.xp); a full bar levels up at once, in big steps: each level adds
 * this much speed and jump (a share of the base, felt at once), up to `cap` (levels past it still pay the bonus).
 */
export const LEVELS = {
    coinsFor: (level: number): number => 6 + level * 3,
    speedPer: 0.05,
    jumpPer: 0.035,
    cap: 12,
    /** Coins given at once on a level up (flying out of the banner). */
    bonus: (level: number): number => level * 25,
    /** The banner's time on screen (s). */
    banner: 1.6,
};

/**
 * Coins (few, where a good jump gets them: House.ts): what one's worth at a level, how long till it's back, how near
 * takes it, its size, spin and float. A streak: coins within `streak` seconds of each
 * other climb in pitch (by `pitch` each, up to `pitchMax` steps).
 */
export const COINS = {
    value: (level: number): number => 2 + Math.floor(level / 2),
    respawn: 12,
    reach: 0.95,
    size: 0.62,
    spin: 2.6,
    float: 0.95,
    bob: 0.12,
    streak: 1.1,
    pitch: 0.045,
    pitchMax: 14,
};

/** Gems: rarer, on the harder spots and up high (some need levels to reach): coins they're worth, XP, respawn, size. */
/** A gem pickup: gems it gives, xp, how long till it's back, its size and spin. */
export const GEMS = { value: 1, xp: 4, respawn: 25, size: 0.8, spin: 1.6 };

/** The checkpoints' trophies: coins each gives (bronze, silver, gold), their size, how near takes one. */
/** The sky hub reached the first time: coins and cash. */
export const SKY_HUB = { coins: 200, cash: 30 };

export const TROPHIES = { reward: [20, 40, 60, 80, 100, 150], cash: [5, 10, 15, 20, 25, 40], size: 1.5, reach: 1.5 };

/** The playroom ramp's boulders: how big, how fast down, how often one comes (seconds), across how many lanes. */
/** knock: a hit's shove [along, up] (the ragdoll's kick). */
export const BOULDERS = { radius: 0.65, speed: 4, every: 1.3, lanes: 3, knock: [6, 4] };

/**
 * The arrow traps: how long an arrow is, how fast it flies, how long the slit glows before it fires, how long it stays
 * stuck in the far wall, and how close it must pass to hit.
 */
export const ARROWS = { length: 1, speed: 11, warn: 0.6, stuck: 0.5, reach: 0.18, knock: [5, 3] };

/** A hazard's hit: limp (the ragdoll) this long before back at its checkpoint. */
export const KNOCK = { ragdoll: 1.2 };

/** The other runners (made up, to feel like company): how many at once at most, how often one turns up, how far they go. */
export const RUNNERS = { max: 3, every: [3, 7], speed: [0.85, 1.1], fail: 0.07, pause: 0.5, far: 45, behind: [2, 5],
    /** How often one turns up on a checkpoint (as if back from the lava) rather than behind you. */
    checkpoint: 0.45,
    /** In the sky hub: how long one wanders round (seconds) before it takes the teleporter. */
    wander: [8, 18] };

/**
 * The lava: its top (the floor's height), how long sinking takes; its colours (dark crust, crust, hot red, orange,
 * yellow-hot cracks and rim); how far from the blocks the crust is thickest (deepAt), the rim's width there; the plates'
 * scale (bigger: smaller plates), how fast it all flows; the shore texture's detail along a wing.
 */
export const LAVA = {
    top: 0, sink: 0.55,
    colors: { crustDark: '#6a0400', crust: '#b00a02', hot: '#ff0c00', orange: '#ff2a06', yellow: '#ff8a2a' },
    /** Crust cover at the blocks' feet and far out (0 to 1), and the overall glow (1: as the colours). */
    crust: [0.1, 0.55], glow: 1.25,
    deepAt: 5, rim: 0.35, scale: 0.55, speed: 1,
    resolution: 256,
};

/** Every effect, switchable (the ?debug panel). */
/** More forgiving than the package's controller: a jump still goes a little after running off an edge (coyote), and a
 * press a little before landing still jumps (buffer). */
/** Coyote time and jump buffer, generous; jumpCut: letting go of jump while rising keeps this much of the rise speed
 * (a tap hops about a quarter as high, a hold jumps full: Mario-like). */
/** The follow camera: how far behind the player, how steeply it looks down (the package's are 5.5 and 0.32), and how fast
 * it eases round on its own (into a new wing, after a respawn; per second: lower is gentler). */
export const CAMERA = { distance: 7, pitch: 0.36, turnRate: 1.6 };

/** The timed chest under the wheel (core's RewardChest, as in mow and dig): coins it gives (by level), its size (px). */
export const CHEST = { coins: (level: number): number => 60 + level * 15, size: 92 };

export const FORGIVING = { coyoteTime: 0.22, jumpBuffer: 0.22, jumpCut: 0.5 };

export const LAVA_FX = {
    /** The playroom ramp's boulders (off: none roll). */
    boulders: true,
    /** The bedroom gallery's arrow traps (off: none fire). */
    arrows: true,
    /** The made-up other runners (off: none). */
    runners: true,
    /** Into a new wing, the camera eases round to look down it (off: it stays where you left it). */
    cornerCamera: true,
    /** Hit by a boulder or an arrow: a moment limp (the ragdoll) first (off: straight back). */
    ragdoll: true,
    /** A puff and sparkles where you come back (lava, a hit, the portal home). */
    respawnFx: true,
    /** The loading cover opens with a wipe from the middle (off: it just goes). */
    loadWipe: true,
    flash: true,
    flow: true,
    embers: true,
    coinFly: true,
    coinPop: true,
    /** "+N" over each pickup, bigger in a streak. */
    coinText: true,
    /** A streak's coins climb in pitch. */
    streakPitch: true,
    /** The LEVEL UP banner (with what got better), its coins flying to the wallet. */
    levelBanner: true,
    /** The ring and sparks round the player on a level up. */
    levelBurst: true,
    trophyGlow: true,
};
