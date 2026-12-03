// RaceAnalytics.ts
//
// Every event the race sends, in one place (PlatformHandler.measure(): Poki's exports name one category-what-action, so what
// belongs together shares its beginning and sorts together; numbers are two figures, so they sort in order). As the wall's
// (games/wall WallAnalytics) and the mow's.
//
// PROGRESSION (start / complete / fail: Poki's progress export, which also gives the time each took and where players leave)
//   category   what                 action                  when
//   session    new | returning      start                   the first touch or key this session (all else comes after it)
//   step       <nn>-<name>          start, complete         the first minutes' funnel (STEPS): it's the next one (the furthest
//                                                           done + 1; again each session: a retry), it's done (once per player)
//   race       <nn>                 start, complete, fail   race nn (the player's nn-th): the tap to start; finished (any
//                                                           place); fail: run dry, or left from the pause menu
//
// THE REST (kept out of the progress export by their actions)
//   place      <nn>-p<place>        reached     where race nn ended (the first RACE_DETAIL races)
//   dry        <nn>                 reached     race nn lost to an empty tank
//   race-time  <nn>-<seconds>       reached     race nn's time, in steps of RACE_TIME.bucket (the first RACE_DETAIL races)
//   upgrade    <stat>-lv<nn>        bought      a rating's level nn bought (once per player each)
//   car        <id>                 bought      a car (or a car's variation) bought
//   shop       <id>                 bought      a colour or a sticker bought
//   tab        <tab>                visible     a garage tab opened (once a session each)
//   button     upgrade | pause      interact    the gold UPGRADE button, the pause button (once a session each)
//   offer      magnet-start         visible, interact   the magnet offered at a race's start (once a session each)
//   settings   music-<on|off> | sfx-<on|off>   interact   a switch flipped
//   playtime   min-<nn>             reached     minutes this session since the first touch (not while hidden or an ad's on)
//   fps        <speed>-<touch|desktop>-<size>   reached   the frame rate once, after FPS.after seconds of racing
//   fps-min    <nn>-<speed>         reached     with each playtime mark, once the speed's known
//   load       <under-3|3-5|5-8|8-15|over-15>-<touch|desktop>   reached   how long to the first screen (seconds)
//
// Nothing floods it: but for PROGRESSION, one event goes out at most once a second and GUARD.most times a session.
// The steps' numbers are their place in STEPS: once released, new ones go on the end.
// Add an event here (and to the table) rather than calling PlatformHandler.measure() directly.

import PlatformHandler from 'core/platforms/PlatformHandler';
import type { AnalyticsAction } from 'core/platforms/PlatformHandler';
import { CleanProgress } from '../data/CleanProgress';
import { Gameplay } from '../data/Gameplay';

/** The first minutes' funnel, in play order. */
export const STEPS = [
    'tap-start', 'first-nitro', 'race-01', 'garage', 'first-upgrade', 'race-02', 'race-03', 'first-paint', 'race-04', 'first-sticker', 'race-05',
    'first-car', 'race-06', 'race-08', 'race-10', 'race-12', 'race-15', 'race-20', 'race-25', 'race-30', 'race-40', 'race-50',
] as const;
export type Step = (typeof STEPS)[number];

const PLAYTIME_MINUTES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120];
/** Races with their place and time sent; the time's step (s). */
const RACE_DETAIL = 20;
const RACE_TIME = { bucket: 10 };
/** The frame rate measured over this long once this much racing has gone by (s). */
const FPS = { after: 15, over: 10 };
const GUARD = { apartMs: 1000, most: 20 };
const PROGRESSION = ['session', 'step', 'race', 'level'];

const two = (n: number) => String(Math.max(0, Math.min(99, Math.floor(n)))).padStart(2, '0');
const stepId = (index: number) => `${two(index + 1)}-${STEPS[index]}`;
const touch = () => (window.matchMedia?.('(pointer: coarse)').matches ? 'touch' : 'desktop');

let begun = false;
const early: [string, string, AnalyticsAction][] = [];
const startedSteps = new Set<number>();
const sessionOnce = new Set<string>();
const sent = new Map<string, { at: number; times: number; told?: boolean }>();
let playSeconds = 0;
let nextMinute = 0;
let deviceSpeed = '';
const fps = { racing: 0, frames: 0, seconds: 0, sent: false };

/** Whether it's one too many (told in the console, once: something's calling it over and over). */
function tooMany(event: string): boolean {
    const now = performance.now();
    const before = sent.get(event);
    if (before && (now - before.at < GUARD.apartMs || before.times >= GUARD.most)) {
        if (!before.told) console.warn(`[RaceAnalytics] ${event}: too often, not sent`);
        before.told = true;
        before.at = now;
        return true;
    }
    sent.set(event, { at: now, times: (before?.times ?? 0) + 1 });
    return false;
}

function send(category: string, what: string, action: AnalyticsAction): void {
    if (!PROGRESSION.includes(category) && tooMany(`${category} ${what} ${action}`)) return;
    if (begun) PlatformHandler.instance.measure(category, what, action);
    else early.push([category, what, action]);
}

/** Once a session (`key`). */
function onceThisSession(key: string): boolean {
    if (sessionOnce.has(key)) return false;
    sessionOnce.add(key);
    return true;
}

/** The goal now (the step after the furthest done), started if it isn't yet this session. */
function startCurrentStep(): void {
    let furthest = -1;
    STEPS.forEach((name, i) => {
        if (CleanProgress.sentBefore(`race-step-${name}`)) furthest = i;
    });
    const index = furthest + 1;
    if (index >= STEPS.length || startedSteps.has(index)) return;
    startedSteps.add(index);
    send('step', stepId(index), 'start');
}

// (Playtime: a second at a time, while the page is seen and no ad is on.)
window.setInterval(() => {
    if (!begun || Gameplay.inAd || document.visibilityState !== 'visible') return;
    playSeconds += 1;
    while (nextMinute < PLAYTIME_MINUTES.length && playSeconds >= PLAYTIME_MINUTES[nextMinute] * 60) {
        send('playtime', `min-${two(PLAYTIME_MINUTES[nextMinute])}`, 'reached');
        if (deviceSpeed) send('fps-min', `${two(PLAYTIME_MINUTES[nextMinute])}-${deviceSpeed}`, 'reached');
        nextMinute++;
    }
}, 1000);

export const RaceAnalytics = {
    /** The first touch or key this session: the session, then what came before it, the goal's start. */
    begin(): void {
        if (begun) return;
        begun = true;
        const fresh = !CleanProgress.sentBefore('race-played');
        CleanProgress.once('race-played');
        PlatformHandler.instance.measure('session', fresh ? 'new' : 'returning', 'start');
        early.splice(0).forEach(([category, what, action]) => PlatformHandler.instance.measure(category, what, action));
        startCurrentStep();
    },

    /** A step done (once per player): its complete (a start first if it had none), then the next goal's start. */
    step(name: Step): void {
        const index = (STEPS as readonly string[]).indexOf(name);
        if (index < 0 || !begun) return;
        if (!CleanProgress.once(`race-step-${name}`)) return;
        if (!startedSteps.has(index)) {
            startedSteps.add(index);
            send('step', stepId(index), 'start');
        }
        send('step', stepId(index), 'complete');
        startCurrentStep();
    },

    /** Race `number` (1: the first) under way (the tap to start). */
    raceStart(number: number): void {
        this.step('tap-start');
        send('race', two(number), 'start');
    },

    /** Race `number` ended: its place (or run dry), how long it took (s). */
    raceEnd(number: number, place: number, dry: boolean, seconds: number): void {
        send('race', two(number), dry ? 'fail' : 'complete');
        if (dry) send('dry', two(number), 'reached');
        if (number <= RACE_DETAIL) {
            send('place', `${two(number)}-p${place}`, 'reached');
            send('race-time', `${two(number)}-${Math.round(seconds / RACE_TIME.bucket) * RACE_TIME.bucket}`, 'reached');
        }
        const name = `race-${two(number)}`;
        if ((STEPS as readonly string[]).includes(name)) this.step(name as Step);
    },

    /** Race `number` left part way (the pause menu's garage). */
    raceLeft(number: number): void {
        send('race', two(number), 'fail');
    },

    /** A rating's level bought (once per player each). */
    upgrade(stat: string, level: number): void {
        this.step('first-upgrade');
        if (CleanProgress.once(`race-upgrade-${stat}-${level}`)) send('upgrade', `${stat}-lv${two(level)}`, 'bought');
    },

    /** A car (or a variation) bought. */
    car(id: string): void {
        this.step('first-car');
        send('car', id, 'bought');
    },

    /** New cars offered (the pick shown), one picked. */
    carChoice(action: 'visible' | 'interact', id?: string): void {
        send('offer', 'car-choice', action);
        if (id) this.car(id);
    },

    /** A car's step (CarJourney: paint, racing, side) given before race `number`. */
    look(number: number, step: string): void {
        send('look', `${two(number)}-${step}`, 'reached');
    },

    /** Level `level` (1: the first) ended: won in 1st (on to the next), or lost (to be played again). */
    level(level: number, won: boolean): void {
        send('level', two(level), won ? 'complete' : 'fail');
    },

    /** An end screen card taken: what kind (car, paint, racing, side, or an upgrade with its tier: upgrade-t1..t3). */
    cardPick(kind: string): void {
        send('card', kind, 'interact');
    },

    /** The end screen left with cards on it and none taken. */
    cardsSkipped(): void {
        send('card', 'none', 'reached');
    },

    /** The cards shuffled. */
    shuffle(): void {
        send('card', 'shuffle', 'interact');
    },

    /** MY CARS: opened; another car driven, or a colour changed in it. */
    myCars(action: 'open' | 'change'): void {
        send('my-cars', action, 'interact');
    },

    /** A colour or a sticker bought. */
    shop(id: string): void {
        send('shop', id, 'bought');
    },

    /** A garage tab opened (once a session each). */
    tab(tab: string): void {
        if (onceThisSession(`tab-${tab}`)) send('tab', tab, 'visible');
    },

    /** A button pressed (once a session each). */
    button(name: 'upgrade' | 'pause'): void {
        if (onceThisSession(`button-${name}`)) send('button', name, 'interact');
    },

    /** The magnet offered at a race's start: shown, taken (once a session each). */
    magnetOffer(action: 'visible' | 'interact'): void {
        if (onceThisSession(`offer-magnet-${action}`)) send('offer', 'magnet-start', action);
    },

    /** A settings switch flipped. */
    setting(name: 'music' | 'sfx', on: boolean): void {
        send('settings', `${name}-${on ? 'on' : 'off'}`, 'interact');
    },

    /** The first screen's up, after so many seconds. */
    loaded(after: number): void {
        const group = after < 3 ? 'under-3' : after < 5 ? '3-5' : after < 8 ? '5-8' : after < 15 ? '8-15' : 'over-15';
        send('load', `${group}-${touch()}`, 'reached');
    },

    /** A frame of racing (gameplay on): the frame rate, once a session, after a while. */
    racingFrame(delta: number): void {
        if (fps.sent) return;
        fps.racing += delta;
        if (fps.racing < FPS.after) return;
        fps.frames++;
        fps.seconds += delta;
        if (fps.seconds < FPS.over) return;
        fps.sent = true;
        const rate = fps.frames / fps.seconds;
        const speed = rate < 30 ? 'under30' : rate < 45 ? '30to45' : rate < 55 ? '45to55' : '55plus';
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const megapixels = (window.innerWidth * window.innerHeight * ratio * ratio) / 1e6;
        const size = megapixels < 1 ? 'small' : megapixels <= 2.1 ? 'hd' : megapixels <= 4 ? 'qhd' : '4k';
        deviceSpeed = `${speed}-${touch()}`;
        send('fps', `${speed}-${touch()}-${size}`, 'reached');
    },
};
