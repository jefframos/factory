// DemoConfig.ts: the character demo's play options, camera and landscape HUD (PlayOptions.ts): everything on, as tuned
// in lava, but auto run and auto climb (the gym walks and grabs on purpose). The debug overlay (?debug) edits these in
// place; its COPY buttons give the values to paste back here.

import type { HudLandscape } from './PlayHud';
import { PLATFORMER_CAMERA, PLATFORMER_HUD, PLATFORMER_OPTIONS, type CameraSetup, type PlayOptions } from './PlayOptions';

export const DEMO_PLAY: PlayOptions = { ...PLATFORMER_OPTIONS, autoRun: false, autoClimb: false };
export const DEMO_CAMERA: CameraSetup = structuredClone(PLATFORMER_CAMERA) as CameraSetup;
export const DEMO_HUD: HudLandscape = structuredClone(PLATFORMER_HUD) as HudLandscape;
