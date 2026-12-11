// DemoConfig.ts: the character demo's play options, camera and landscape HUD (PlayOptions.ts): everything on, as tuned
// in lava, but auto run and auto climb (the gym walks and grabs on purpose). The debug overlay (?debug) edits these in
// place; its COPY buttons give the values to paste back here.

import { STRUCTURE_OCCLUSION, type CameraOcclusionConfig } from 'core/three/effects/CameraOcclusion';
import type { HudLandscape } from './PlayHud';
import { PLATFORMER_CAMERA, PLATFORMER_HUD, PLATFORMER_OPTIONS, type CameraSetup, type PlayOptions } from './PlayOptions';

/** The demo's: a double jump (maxJumps 2: the package's default is 1, none). */
export const DEMO_PLAY: PlayOptions = { ...PLATFORMER_OPTIONS, autoRun: false, autoClimb: false, maxJumps: 2 };
export const DEMO_CAMERA: CameraSetup = structuredClone(PLATFORMER_CAMERA) as CameraSetup;
export const DEMO_HUD: HudLandscape = structuredClone(PLATFORMER_HUD) as HudLandscape;

/**
 * Camera obstruction (Pizza's): tall blocks and platforms between the camera and the player dither out of its way, and
 * the camera doesn't pull in for them (shorter ones still pull it in). `enabled` false: the old pull-in for all.
 * `targetHeight`: the player's end of the camera line, above their feet (their torso: what a wall hides).
 */
/**
 * The world bend (core/services/BendService: the ground curves away round the player, as in Pizza, Mow...): looks only,
 * the physics stay flat. `strength`: world-Y drop per m^2 of distance (0.001 subtle, 0.002 a gentle horizon, 0.005 a
 * small planet). On by default; off (?debug, Effects): strength 0, the bent materials stay bent but flat.
 */
export const DEMO_BEND = { enabled: true, strength: 0.002 };

export const DEMO_OCCLUSION: CameraOcclusionConfig & { enabled: boolean; targetHeight: number } = {
    ...STRUCTURE_OCCLUSION, enabled: true, targetHeight: 1,
};
