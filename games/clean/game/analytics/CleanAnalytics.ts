// CleanAnalytics.ts
//
// Every analytics event the car wash sends: one place, so the names stay the same from build to build. Goes through
// PlatformHandler.measure() (Poki: PokiSDK.measure(); the mock platform logs them). Values are ids, not display text.
//
// THE FUNNEL (Poki's PROGRESS export: only `start` / `complete` show there, so it reads as steps, the time spent on each,
// and where players leave):
//   session  new | returning   start      the player's first touch this session (new: their first ever)
//   step     <nn>-<name>       start      that step became the goal (the one after the furthest done; again each session
//                                         while it's still the goal: total_starts are retries)
//   step     <nn>-<name>       complete   done (once per player); the next one's start follows. One done out of order
//                                         gets its start right before its complete.
//   The steps (STEPS, play order): the first touch, each car done (car-01 ...), and each new thing's first use (washer,
//   cloth, wax, paint gun, stickers) and the first rare finish seen.
//
// EVERYTHING ELSE (its own action, kept out of the progress export):
//   playtime   min-<n>                     reached    n minutes of active play this session (PLAYTIME_MINUTES)
//   fps-min    <n>-<speed>-<touch|desktop> reached    with each playtime mark once the speed's known
//   fps        <speed>-<touch|desktop>-<size> reached once a session, after FPS.after seconds of play
//   car-time   <nn>-<seconds>              reached    car nn's cleaning time, in CAR_TIME.bucket-second steps (first cars)
//   hint       <nn>                        interact   the hint button used on car nn (once a car)
//   blocked    <tool>-<nn>                 hit        the wrong tool rubbed on something only another can do (once a car)
//   gift       <tool>                      visible    a new tool's card shown (once per player)
//   tool       <tool>                      interact   a tool picked by the player (once per player each)
//   rare       <finish>                    found      a rare finish shown through the dirt
//   request    paint | sticker             reached    a car's request met (its colour sprayed on, its sticker put on)
//   style      brush | flag                interact   a clean car: styled, or sent off as it is
//   mycars     kept | full                 interact   the keep heart: kept, or no room
//   collection <count>                     reached    the garage wall's count of vehicles found (once per player each)
//   panel      garage | settings           interact   opened (once a session each)
//   settings   music-<on|off> | sfx-<on|off> interact a switch flipped
//
// Gameplay (Gameplay.ts: the platform's gameplayStart / gameplayStop): starts on the player's first touch, stops while the
// settings or the garage wall is open, starts again on the next touch. Playtime counts only while it's on.
//
// Add an event here (and to the table) rather than calling PlatformHandler.measure() directly.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { CleanProgress } from '../data/CleanProgress';

/**
 * The funnel, in play order: `step` / `<nn>-<name>` (nn its place here, from 01). New steps go in play order only before
 * a build's first release; after that, on the end (renumbering breaks the comparison with older exports).
 */
export const STEPS = [
    'touch', 'car-01', 'washer', 'car-02', 'cloth', 'rare', 'car-03', 'wax', 'car-04', 'car-05', 'paint-gun', 'car-06',
    'car-07', 'stickers', 'car-08', 'car-09', 'car-10', 'car-11', 'car-12', 'car-13', 'car-14', 'car-15', 'car-20',
    'car-25', 'car-30', 'car-40', 'car-50',
] as const;

/** A tool's first use, as its step (the sponge's is the first touch). */
const TOOL_STEP: Partial<Record<string, string>> = { washer: 'washer', cloth: 'cloth', wax: 'wax', spray: 'paint-gun', detail: 'stickers' };

const PLAYTIME_MINUTES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120];
/** Cars whose cleaning time is sent, and its step (seconds). */
const CAR_TIME = { cars: 15, bucket: 15 };
/** The frame rate measured over this long once this much play has gone by (s). */
const FPS = { after: 20, over: 10 };

const pad = (n: number) => String(n).padStart(2, '0');
const stepId = (index: number) => `${pad(index + 1)}-${STEPS[index]}`;

let sessionOpen = false;
const early: [string, string | number, string][] = [];
const startedSteps = new Set<number>();
let playSeconds = 0;
let nextMinute = 0;
let deviceSpeed = '';
const fps = { frames: 0, seconds: 0, sent: false };
/** Sent once a session (or once a car). */
const sessionOnce = new Set<string>();

function send(category: string, what: string | number, action: string): void {
    if (!sessionOpen) {
        early.push([category, what, action]);
        return;
    }
    PlatformHandler.instance.measure(category, what, action as never);
}

/** The goal now (the step after the furthest done), started if it isn't yet this session. */
function startCurrentStep(): void {
    let furthest = -1;
    STEPS.forEach((name, i) => {
        if (CleanProgress.sentBefore(`step-${name}`)) furthest = i;
    });
    const index = furthest + 1;
    if (index >= STEPS.length || startedSteps.has(index)) return;
    startedSteps.add(index);
    send('step', stepId(index), 'start');
}

/** A step done (once per player): its complete (a start first if it had none), then the next goal's start. */
function step(name: string): void {
    const index = (STEPS as readonly string[]).indexOf(name);
    if (index < 0 || !sessionOpen) return;
    if (!CleanProgress.once(`step-${name}`)) return;
    if (!startedSteps.has(index)) {
        startedSteps.add(index);
        send('step', stepId(index), 'start');
    }
    send('step', stepId(index), 'complete');
    startCurrentStep();
}

/** Once a session (`key`). */
function onceThisSession(key: string): boolean {
    if (sessionOnce.has(key)) return false;
    sessionOnce.add(key);
    return true;
}

export const CleanAnalytics = {
    /** The first touch this session: the session, the first touch's step, the goal's start. */
    touched(): void {
        if (sessionOpen) return;
        const fresh = !CleanProgress.sentBefore('step-touch');
        sessionOpen = true;
        send('session', fresh ? 'new' : 'returning', 'start');
        early.splice(0).forEach(([category, what, action]) => PlatformHandler.instance.measure(category, what, action));
        step('touch');
        startCurrentStep();
    },

    /** The first screen's up, after so many seconds. */
    loaded(after: number): void {
        const group = after < 3 ? 'under-3' : after < 5 ? '3-5' : after < 8 ? '5-8' : after < 15 ? '8-15' : 'over-15';
        const touch = window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'desktop';
        send('load', `${group}-${touch}`, 'reached');
    },

    /** Active play (each frame while gameplay's on): the playtime marks; the frame rate once. */
    playTime(delta: number): void {
        playSeconds += delta;
        while (nextMinute < PLAYTIME_MINUTES.length && playSeconds >= PLAYTIME_MINUTES[nextMinute] * 60) {
            send('playtime', `min-${PLAYTIME_MINUTES[nextMinute]}`, 'reached');
            if (deviceSpeed) send('fps-min', `${PLAYTIME_MINUTES[nextMinute]}-${deviceSpeed}`, 'reached');
            nextMinute++;
        }
        if (fps.sent || playSeconds < FPS.after) return;
        fps.frames++;
        fps.seconds += delta;
        if (fps.seconds < FPS.over) return;
        fps.sent = true;
        const rate = fps.frames / fps.seconds;
        const speed = rate < 30 ? 'under30' : rate < 45 ? '30to45' : rate < 55 ? '45to55' : '55plus';
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const megapixels = (window.innerWidth * window.innerHeight * ratio * ratio) / 1e6;
        const size = megapixels < 1 ? 'small' : megapixels <= 2.1 ? 'hd' : megapixels <= 4 ? 'qhd' : '4k';
        const touch = window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'desktop';
        deviceSpeed = `${speed}-${touch}`;
        send('fps', `${speed}-${touch}-${size}`, 'reached');
    },

    /** Car `count` (1: the first) done, after `seconds` of cleaning; what it asked for, met. */
    carDone(count: number, seconds: number, request: { paint: boolean; sticker: boolean }): void {
        step(`car-${pad(count)}`);
        if (count <= CAR_TIME.cars) send('car-time', `${pad(count)}-${Math.round(seconds / CAR_TIME.bucket) * CAR_TIME.bucket}`, 'reached');
        if (request.paint) send('request', 'paint', 'reached');
        if (request.sticker) send('request', 'sticker', 'reached');
    },

    /** A tool used on the car (its first use is a step; the sponge's is the first touch's). */
    toolUsed(tool: string): void {
        const name = TOOL_STEP[tool];
        if (name) step(name);
    },

    /** A tool picked by the player (once per player each). */
    toolPicked(tool: string): void {
        if (CleanProgress.once(`tool-${tool}`)) send('tool', tool, 'interact');
    },

    /** A new tool's card shown (once per player each). */
    gift(tool: string): void {
        if (CleanProgress.once(`gift-${tool}`)) send('gift', tool, 'visible');
    },

    /** A rare finish seen through the dirt (the first one's a step). */
    rare(finish: string): void {
        step('rare');
        send('rare', finish, 'found');
    },

    /** The hint button, on car `count` (once a car). */
    hint(count: number): void {
        if (onceThisSession(`hint-${count}`)) send('hint', pad(count), 'interact');
    },

    /** The wrong tool on something only `needed` can do, on car `count` (once a car). */
    blocked(needed: string, count: number): void {
        if (onceThisSession(`blocked-${needed}-${count}`)) send('blocked', `${needed}-${pad(count)}`, 'hit');
    },

    /** A clean car: styled (brush) or sent off (flag). */
    style(choice: 'brush' | 'flag'): void {
        send('style', choice, 'interact');
    },

    /** The keep heart: kept, or no room. */
    kept(ok: boolean): void {
        send('mycars', ok ? 'kept' : 'full', 'interact');
    },

    /** The garage wall's count of vehicles found (once per player each). */
    collection(count: number): void {
        if (CleanProgress.once(`collection-${count}`)) send('collection', count, 'reached');
    },

    /** A panel opened (once a session each). */
    panel(name: 'garage' | 'settings'): void {
        if (onceThisSession(`panel-${name}`)) send('panel', name, 'interact');
    },

    /** A settings switch flipped. */
    setting(name: 'music' | 'sfx', on: boolean): void {
        send('settings', `${name}-${on ? 'on' : 'off'}`, 'interact');
    },
};
