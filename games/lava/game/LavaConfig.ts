// LavaConfig.ts
//
// The lava course's numbers: the player's levels (coins collected fill the bar; each level runs faster and jumps higher),
// the coins (worth, respawn), the checkpoints' trophies, the lava, and the effects' switches (all in the ?debug panel).

import { DEFAULT_CAMERA_LIMITS, type CameraLimits } from '../../character/game/CameraRig';
import type { HudLandscape } from '../../character/game/PlayHud';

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
/** `beamWarn`: how long before firing its line (the laser) starts blinking (s; under the period). */
export const ARROWS = { length: 1, speed: 11, warn: 0.6, beamWarn: 1.2, stuck: 0.5, reach: 0.18, knock: [5, 3] };
/** The swinging axes (core's Pendulum, a 3 m axe): pivot to head (m), widest swing (rad), a swing there and back (s),
 * the head's middle over the way at the bottom (m); a hit's shove (across, up). */
export const PENDULUMS = { length: 4.2, amplitude: 0.95, period: 2.8, head: 1.25, knock: [7, 4] };
/** The stompers (core's Stomper): how high they're held (m), a cycle (s); a hit's shove (out, up). */
export const STOMPERS = { rise: 2.6, period: 3.2, knock: [5, 5] };
/** Trampolines (core Trampoline): the pad's radius, its launch (m/s up: a jump's 7; 9.5 clears about 2.25 m, holding jump
 * x boost about 3.5 m). */
export const TRAMPOLINES = { radius: 1.1, bounce: 9.5, boost: 1.25 };
/** Spinners (core Spinner): the hub (its top's safe), the bars; a bar throws you (`knock`: across, up m/s: no ragdoll, play
 * on), then a moment's `immune`. */
export const SPINNERS = { hubRadius: 0.9, hubHeight: 0.9, arms: 2, armLength: 2.2, armHeight: 0.5, speed: 1.3, knock: [8, 5], immune: 0.6 };

/** A hazard's hit: limp (the ragdoll) this long before back at its checkpoint. */
export const KNOCK = { ragdoll: 1.2 };

/** The other runners (made up, to feel like company): how many at once at most, how often one turns up, how far they go. */
export const RUNNERS = { max: 3, every: [3, 7], speed: [0.85, 1.1], fail: 0.07, pause: 0.5, far: 45, behind: [2, 5],
    /** How often one turns up on a checkpoint (as if back from the lava) rather than behind you. */
    checkpoint: 0.45,
    /** Where one turns up: within this of a checkpoint, of a step's middle (m). */
    spread: [1.6, 4.5],
    /** A jump's time in the air (s): at least, at most (the player's is about 0.7). */
    air: [0.4, 0.75],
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
/** `fov`: the field of view (degrees). `limits`: the package's CameraRig limits (CameraLimits): here the pitch can't go
 * under 0.15 (it used to dip under the player, looking up: hard to see where to jump), and the framed height keeps up
 * closer on the climbs. All tunable in the debug overlay's Camera panel (?debug). */
export const CAMERA = {
    distance: 7, pitch: 0.36, turnRate: 1.6, fov: 55,
    /** The near clipping plane (m): higher, the depth buffer's finer far off (less flicker down long rooms). */
    near: 0.12,
    limits: { ...DEFAULT_CAMERA_LIMITS, minPitch: 0.15, maxPitch: 1.1, minDistance: 3, maxDistance: 11, followBelow: 1,
        frameBelow: 1.4 } as CameraLimits,
};

/** The HUD on wide (landscape) screens (the package's HudLandscape; shares of the screen's height): the top bar and the
 * bottom bars smaller, the jump button square, big and up where the thumb rests, the stick likewise. */
export const HUD_LANDSCAPE: HudLandscape = {
    toolbar: 0.68, bars: 0.72,
    jump: { size: 0.3, up: 0.25, in: 0.2 },
    stick: { up: 0.25, in: 0.25, scale: 1.1 },
};

/** Gameplay options (the debug overlay's Gameplay panel). `autoSnap`: the landing assist: in the air, facing a platform
 * close by (`snapReach` metres), the jump homes in onto it (`snapSpeed` m/s sideways, up to `snapAngle` off the facing,
 * aiming `snapInset` in from its edge). */
/** checkpointGate: a safe room's whole landing saves (and takes its trophy), not only touching the trophy; showGates:
 * those areas drawn (debug). */
export const GAMEPLAY = {
    /** Back from a death: the camera stays as it was (off: it turns round to the checkpoint's way on). */
    keepCameraOnDeath: true, autoSnap: true, snapReach: 1.6, snapSpeed: 3.5, snapAngle: 0.8, snapInset: 0.45, checkpointGate: true, showGates: false };

/** The timed chest under the wheel (core's RewardChest, as in mow and dig): coins it gives (by level), its size (px). */
export const CHEST = { coins: (level: number): number => 60 + level * 15, size: 92 };

/** jumpCut: a jump let go early keeps this much of its rise (a tap hops a fair way: holding is never required). */
/** maxJumps: one jump only, no double jump (the controller's; set here so a package default can't change it). */
export const FORGIVING = { coyoteTime: 0.22, jumpBuffer: 0.22, jumpCut: 0.72, maxJumps: 1 };

/** Keys to find: the rooms (numbers) whose last gem is a key, the first time through. */
export const KEYS = { rooms: [2, 4, 6, 8, 10, 12] };

/** The guide's arrows: through the first `stages` stages, till you've reached room `until` once. */
export const GUIDE_ON = { stages: 3, until: 6 };

/** The buy button's pointing glove: shown till this many taps on a buy or ad button (saved). */
export const BUY_FINGER = { taps: 10 };

/** A door sliding open: how long (s). */
export const DOOR_SLIDE = { seconds: 0.9 };

export const LAVA_FX = {
    /** The way signs: >>> on the runs' walls to the way out, and at the start to the shops and portals (off: none). */
    wayArrows: true,
    /** The first rooms' arrow to the trophy (off: none). Off for now: the user found it confusing. */
    guide: false,
    /** The playroom ramp's boulders (off: none roll). */
    boulders: true,
    /** The bedroom gallery's arrow traps (off: none fire). */
    arrows: true,
    /** The arrows' lines (lasers): faint when safe, blinking before they fire, red while they fly. */
    arrowBeams: true,
    /** The swinging axes (the kitchen). */
    pendulums: true,
    /** The stompers (the attic). */
    stompers: true,
    /** The trampolines (the runs' detours to their keys; off: hidden, no bounce, their pad's collider stays). */
    trampolines: true,
    /** The spinners (the runs' detours; off: hidden and harmless, their hub stays). */
    spinners: true,
    /** The made-up other runners (off: none). */
    runners: true,
    /** Into a new wing, the camera eases round to look down it (off: it stays where you left it). */
    cornerCamera: true,
    /** Hit by a boulder or an arrow: a moment limp (the ragdoll) first (off: straight back). */
    ragdoll: true,
    /** A puff and sparkles where you come back (lava, a hit, the portal home). */
    respawnFx: true,
    /** A glove pointing at the pad's buy or ad button, till the player's tapped one BUY_FINGER.taps times (off: none). */
    buyFinger: true,
    /** A locked door's OPEN button sits on the door itself, bigger and pulsing (off: bottom middle like the stands'). */
    doorButton: true,
    /** Doors slide open into the wall beside them (off: they vanish at once). */
    doorSlide: true,
    /** A glowing, breathing gold frame round every door: the way on (off: none). */
    doorGlow: true,
    /** A new look for the walls every 5 rooms (brick, planks, a dungeon's stone...) and its name on the way in (off: the
     * plain house all the way). */
    wallThemes: true,
    /** Out in the open (the tower's top, the sky hub's roof): the sky, the far view, the land below (off: indoors' haze). */
    openSky: true,
    /** Footsteps, the jump, landings, ledge grabs (off: silent moves). */
    moveSounds: true,
    /** Into the lava: a sizzle over the burn (off: just the burn). */
    sizzle: true,
    /** The wardrobe pad's pop, a stand's, a teleporter's whoosh (off: none). */
    interactSounds: true,
    /** Into a run: its number big on screen a moment (off: none). */
    roomBanner: true,
    /** The room numbers over the doorways, the best gold, the hub's BEST board (off: none; the HUD says the room). */
    roomSigns: false,
    /** Light beams up from the hub's stands (off: just the pads). */
    shopBeams: true,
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
