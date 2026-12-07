// PlayOptions.ts: the character controller's play options, one object a game sets (all off by default: as before).
// What lava proved out, for any game: auto run (always full speed), auto climb (an edge grabbed climbs at once), auto
// snap (the landing assist: a jump homes in onto the platform ahead), forgiving jumps (coyote time, a jump buffer, a
// short hop when jump's let go), and the corner camera (into a new area, the camera eases round to look down it).
// Also the camera's setup (distance, pitch, field of view, limits) and the debug overlay's Camera, Gameplay and HUD
// panels for tuning all of it (core's DebugOverlay, ?debug).
//
//   const options: PlayOptions = { ...PLAY_OPTIONS, autoRun: true, autoSnap: true };
//   applyPlayOptions(controller, options);                  // and again after changing them
//   direction.multiplyScalar(moveScale(options, input.running));
//   controller.step(...); afterStep(controller, options);     // each fixed step
//   corner.enter(areaKey, areaYaw); corner.update(rig, delta, options); rig.update(...); corner.settle(rig);

import type * as THREE from 'three';
import { DebugOverlay } from 'core/debug/DebugOverlay';
import type { DebugPanel } from 'core/debug/DebugPanel';
import { DEFAULT_CAMERA_LIMITS, type CameraLimits, type CameraRig } from './CameraRig';
import { MOVEMENT_INPUT } from './Controls';
import { CONTROLLER_SETTINGS, type FreeController } from './FreeController';
import type { HudLandscape, PlayHud } from './PlayHud';

export interface PlayOptions {
    /** Always full speed (the stick's or the keys' full reach runs; no walking). */
    autoRun: boolean;
    /** An edge grabbed climbs up at once (no room on top: lets go): no grab button needed. */
    autoClimb: boolean;
    /** The landing assist: in the air, facing a platform close by (`snapReach` m), the jump homes in onto it
     * (`snapSpeed` m/s sideways, up to `snapAngle` off the facing, aiming `snapInset` in from its edge). */
    autoSnap: boolean;
    snapReach: number;
    snapSpeed: number;
    snapAngle: number;
    snapInset: number;
    /** A jump just after running off an edge still works (s); a jump pressed just before landing still happens (s). */
    coyoteTime: number;
    jumpBuffer: number;
    /** Letting go of jump while rising scales the rise by this (1: off, every jump full height). */
    jumpCut: number;
    /** Jumps before landing again: 1 no double jump, 2 a double jump, 3 a triple... */
    maxJumps: number;
    /** Into a new area (a level's room, corridor...), the camera eases round to look down it, `cornerRate` a second,
     * till the player turns it. */
    cornerCamera: boolean;
    cornerRate: number;
}

/** The package's defaults: everything off, the controller as it was. */
export const PLAY_OPTIONS: Readonly<PlayOptions> = {
    autoRun: false, autoClimb: false,
    autoSnap: false, snapReach: 1.6, snapSpeed: 3.5, snapAngle: 0.8, snapInset: 0.45,
    coyoteTime: CONTROLLER_SETTINGS.coyoteTime, jumpBuffer: CONTROLLER_SETTINGS.jumpBuffer, jumpCut: CONTROLLER_SETTINGS.jumpCut,
    maxJumps: CONTROLLER_SETTINGS.maxJumps,
    cornerCamera: false, cornerRate: 1.6,
};

/** Everything on, as tuned in lava (a platformer's: forgiving jumps, the assist, the corner camera; auto run and climb
 * are a game's own call: off). */
export const PLATFORMER_OPTIONS: Readonly<PlayOptions> = {
    ...PLAY_OPTIONS, autoSnap: true, coyoteTime: 0.22, jumpBuffer: 0.22, jumpCut: 0.5, cornerCamera: true,
};

/** Into the controller's settings (the landing assist, the forgiving jumps). */
export function applyPlayOptions(controller: FreeController, options: PlayOptions): void {
    Object.assign(controller.settings, {
        landAssist: options.autoSnap ? options.snapReach : 0, landAssistSpeed: options.snapSpeed,
        landAssistAngle: options.snapAngle, landAssistInset: options.snapInset,
        coyoteTime: options.coyoteTime, jumpBuffer: options.jumpBuffer, jumpCut: options.jumpCut,
        maxJumps: Math.max(1, Math.round(options.maxJumps ?? 1)),
    });
}

/** How far the stick or keys reach: full (running) with auto run, else running's or walking's. */
export function moveScale(options: PlayOptions, running: boolean): number {
    return options.autoRun || running ? MOVEMENT_INPUT.run : MOVEMENT_INPUT.walk;
}

/** After each fixed step: auto climb (hanging: up if there's room, else let go). */
export function afterStep(controller: FreeController, options: PlayOptions): void {
    if (!options.autoClimb || controller.mode !== 'hang') return;
    if (controller.canClimb) controller.jump();
    else controller.drop();
}

/** What the corner camera reads (a game may keep these elsewhere: getters will do). */
export type CornerOptions = Pick<PlayOptions, 'cornerCamera' | 'cornerRate'>;

/**
 * The corner camera: into a new area (`enter`: its key, the way down it), the camera's yaw eases round to it, till the
 * player turns the camera themselves (then it's theirs). Call `update` before the rig's update, `settle` after.
 */
export class CornerCamera {
    private area: unknown;
    private to?: number;
    private set?: number;

    /** Where the player is now (an area key, undefined: none) and which way it looks (yaw); a new area eases there. */
    public enter(area: unknown, yaw: number | undefined, options: CornerOptions): void {
        if (area === undefined || area === this.area) return;
        this.area = area;
        this.to = options.cornerCamera ? yaw : undefined;
    }

    /** Start over (a respawn): in `area`, easing to `yaw` (the player's heading). */
    public reset(area: unknown, yaw: number | undefined, options: CornerOptions): void {
        this.area = area;
        this.to = options.cornerCamera ? yaw : undefined;
        this.set = undefined;
    }

    public update(rig: CameraRig, delta: number, options: CornerOptions): void {
        // (The player turned the camera since last frame: theirs now, no more easing.)
        if (this.set !== undefined && Math.abs(rig.yaw - this.set) > 1e-4) this.to = undefined;
        if (this.to === undefined || !options.cornerCamera) return;
        const turn = Math.atan2(Math.sin(this.to - rig.yaw), Math.cos(this.to - rig.yaw));
        if (Math.abs(turn) < 0.01) this.to = undefined;
        else rig.yaw += turn * Math.min(1, delta * options.cornerRate);
    }

    public settle(rig: CameraRig): void { this.set = rig.yaw; }
}

/** The camera's setup: how far, how steep, the field of view, its limits. */
export interface CameraSetup { distance: number; pitch: number; fov: number; limits: CameraLimits }

/** The package's camera (as CameraRig starts). */
export const CAMERA_SETUP: Readonly<CameraSetup> = { distance: 5.5, pitch: 0.32, fov: 52, limits: { ...DEFAULT_CAMERA_LIMITS } };
/** Lava's: further out, never under the player. */
export const PLATFORMER_CAMERA: Readonly<CameraSetup> = {
    distance: 7, pitch: 0.36, fov: 55,
    limits: { ...DEFAULT_CAMERA_LIMITS, minPitch: 0.15, maxPitch: 1.1, minDistance: 3, maxDistance: 11, followBelow: 1, frameBelow: 1.4 },
};
/** Lava's landscape HUD: a bigger square jump button, the controls lower, a smaller top bar. */
export const PLATFORMER_HUD: Readonly<HudLandscape> = {
    toolbar: 0.68, bars: 0.72, jump: { size: 0.3, up: 0.25, in: 0.2 }, stick: { up: 0.25, in: 0.25, scale: 1.1 },
};

/** Puts a camera setup on the rig and the camera. */
export function applyCameraSetup(setup: CameraSetup, rig: CameraRig, camera: THREE.PerspectiveCamera): void {
    rig.distance = setup.distance;
    rig.pitch = setup.pitch;
    Object.assign(rig.limits, setup.limits);
    camera.fov = setup.fov;
    camera.updateProjectionMatrix();
}

/**
 * The debug overlay's Camera, Gameplay and HUD (landscape) panels (core's DebugOverlay: initialise it first), editing
 * `camera`, `options` and `landscape` in place (their COPY buttons log and copy them, to paste into the game's config).
 * `apply`: after a gameplay change (put the options on the controller). Returns the panels (a game adds its own rows).
 */
export function addPlayDebug(target: {
    id: string; rig: CameraRig; camera: THREE.PerspectiveCamera; cameraSetup: CameraSetup; options: PlayOptions;
    apply(): void; hud?: PlayHud; landscape?: HudLandscape;
}): { camera: DebugPanel; gameplay: DebugPanel; hud?: DebugPanel } {
    const { rig, camera, cameraSetup, options } = target;
    const copy = (name: string, value: unknown) => {
        const text = JSON.stringify(value);
        console.log(`[${name}]`, text);
        void navigator.clipboard?.writeText(text).catch(() => undefined);
    };
    const debug = DebugOverlay.instance;

    const view = debug.panel('Camera', { id: `${target.id}.camera` });
    view.button('COPY (camera setup)', () => copy('Camera', { ...cameraSetup, limits: rig.limits }));
    view.monitor('Now', () => `distance ${rig.distance.toFixed(2)}, pitch ${rig.pitch.toFixed(2)}, yaw ${rig.yaw.toFixed(2)}`);
    const start = view.folder('Start');
    start.number(cameraSetup, 'distance', { label: 'Distance', min: 2, max: 14, step: 0.1, onChange: v => { rig.distance = v; } });
    start.number(cameraSetup, 'pitch', { label: 'Pitch (looking down)', min: -0.4, max: 1.3, step: 0.01, onChange: v => { rig.pitch = v; } });
    start.number(cameraSetup, 'fov', { label: 'Field of view', min: 30, max: 90, step: 1,
        onChange: v => { camera.fov = v; camera.updateProjectionMatrix(); } });
    start.number(rig, 'height', { label: 'Height (raises the look)', min: 0, max: 6, step: 0.05 });
    const l = rig.limits;
    const limits = view.folder('Limits');
    limits.number(l, 'minPitch', { label: 'Lowest pitch', min: -0.5, max: 1, step: 0.01 });
    limits.number(l, 'maxPitch', { label: 'Highest pitch', min: 0.2, max: 1.5, step: 0.01 });
    limits.number(l, 'minDistance', { label: 'Closest zoom', min: 1, max: 10, step: 0.1 });
    limits.number(l, 'maxDistance', { label: 'Farthest zoom', min: 4, max: 20, step: 0.1 });
    const follow = view.folder('Follow');
    follow.number(l, 'followBelow', { label: 'Jump: rise before it follows', min: 0, max: 4, step: 0.05 });
    follow.number(l, 'followAbove', { label: 'Fall: drop before it follows', min: 0, max: 4, step: 0.05 });
    follow.number(l, 'frameBelow', { label: 'Most it lags below', min: 0.2, max: 4, step: 0.05 });
    follow.number(l, 'frameAbove', { label: 'Most it lags above', min: 0.2, max: 4, step: 0.05 });
    follow.number(l, 'followRate', { label: 'Position ease', min: 1, max: 40, step: 0.5 });
    follow.number(l, 'lookRate', { label: 'Look ease', min: 1, max: 40, step: 0.5 });
    const framing = view.folder('Framing');
    framing.number(l, 'shoulder', { label: 'Shoulder offset', min: -1.5, max: 1.5, step: 0.05 });
    framing.number(l, 'lookHeight', { label: 'Look-at height', min: 0, max: 3, step: 0.05 });
    framing.number(l, 'yawSpeed', { label: 'Drag: turn speed', min: 0.001, max: 0.02, step: 0.0005 });
    framing.number(l, 'pitchSpeed', { label: 'Drag: tilt speed', min: 0.001, max: 0.02, step: 0.0005 });
    const corner = view.folder('Corner camera');
    corner.toggle(options, 'cornerCamera', { label: 'Eases round into a new area' });
    corner.number(options, 'cornerRate', { label: 'Ease (per second)', min: 0.2, max: 6, step: 0.1 });

    const play = debug.panel('Gameplay', { id: `${target.id}.gameplay` });
    const apply = () => target.apply();
    play.button('COPY (play options)', () => copy('Gameplay', options));
    const moving = play.folder('Moving');
    moving.toggle(options, 'autoRun', { label: 'Auto run (no walking)', onChange: apply });
    moving.toggle(options, 'autoClimb', { label: 'Auto climb (grab climbs at once)', onChange: apply });
    const snap = play.folder('Auto snap on platforms');
    snap.toggle(options, 'autoSnap', { label: 'On', onChange: apply });
    snap.number(options, 'snapReach', { label: 'Reach (m)', min: 0.2, max: 4, step: 0.05, onChange: apply });
    snap.number(options, 'snapSpeed', { label: 'Pull (m/s)', min: 0.5, max: 10, step: 0.1, onChange: apply });
    snap.number(options, 'snapAngle', { label: 'Facing cone (rad)', min: 0.1, max: 1.6, step: 0.05, onChange: apply });
    snap.number(options, 'snapInset', { label: 'Aim in from edge (m)', min: 0, max: 1.2, step: 0.05, onChange: apply });
    const jump = play.folder('Jump');
    jump.number(options, 'coyoteTime', { label: 'Coyote time (s)', min: 0, max: 0.5, step: 0.01, onChange: apply });
    jump.number(options, 'jumpBuffer', { label: 'Jump buffer (s)', min: 0, max: 0.5, step: 0.01, onChange: apply });
    jump.number(options, 'jumpCut', { label: 'Jump cut (1 = off)', min: 0.1, max: 1, step: 0.05, onChange: apply });
    jump.number(options, 'maxJumps', { label: 'Jumps (1 = no double jump)', min: 1, max: 5, step: 1, onChange: apply });

    const { hud, landscape } = target;
    if (!hud || !landscape) return { camera: view, gameplay: play };
    const hudPanel = debug.panel('HUD (landscape)', { id: `${target.id}.hud` });
    hudPanel.button('COPY (HUD landscape)', () => copy('HUD', landscape));
    const relayout = () => hud.relayout();
    const sizes = hudPanel.folder('Sizes');
    sizes.number(landscape, 'toolbar', { label: 'Top bar scale', min: 0.3, max: 1.5, step: 0.01, onChange: relayout });
    sizes.number(landscape, 'bars', { label: 'Level bars scale', min: 0.3, max: 1.5, step: 0.01, onChange: relayout });
    const jumpButton = hudPanel.folder('Jump button (shares of the height)');
    jumpButton.number(landscape.jump, 'size', { id: 'jump-size', label: 'Size', min: 0.1, max: 0.6, step: 0.01, onChange: relayout });
    jumpButton.number(landscape.jump, 'up', { id: 'jump-up', label: 'Up from bottom', min: 0.1, max: 0.9, step: 0.01, onChange: relayout });
    jumpButton.number(landscape.jump, 'in', { id: 'jump-in', label: 'In from right', min: 0.05, max: 0.8, step: 0.01, onChange: relayout });
    const stick = hudPanel.folder('Stick (shares of the height)');
    stick.number(landscape.stick, 'scale', { id: 'stick-scale', label: 'Scale', min: 0.5, max: 2, step: 0.05, onChange: relayout });
    stick.number(landscape.stick, 'up', { id: 'stick-up', label: 'Up from bottom', min: 0.1, max: 0.9, step: 0.01, onChange: relayout });
    stick.number(landscape.stick, 'in', { id: 'stick-in', label: 'In from left', min: 0.05, max: 0.8, step: 0.01, onChange: relayout });
    return { camera: view, gameplay: play, hud: hudPanel };
}
