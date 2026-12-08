// LavaAnalytics.ts
//
// Every analytics event floor-is-lava sends: one place, so the names stay the same from build to build. Goes through
// PlatformHandler.measure() (Poki: PokiSDK.measure(); the mock platform logs them). Milestones only: never a coin each.
// Values are ids and numbers, not display text.
//
// THE FUNNEL (Poki's progress export: `start` then exactly one `complete` or `fail`):
//   session  new | returning      start     the player's first touch this session (new: their first ever)
//   room     <nn>                 start     into room nn (and again after each death in it: an attempt)
//   room     <nn>                 fail      died in it (the lava or a trap)
//   room     <nn>                 complete  on into a room further up (a teleport away mid-attempt: neither, a drop-off)
//
// DEATHS AND COMING BACK:
//   death        <nn>-lava | <nn>-trap   hit      where and how (a trap: a boulder, an arrow, an axe, a stomper, a spinner)
//   room-deaths  <nn>-<bucket>           reached  room nn cleared the first time, after so many deaths in it
//                                                 (0, 1, 2, 3to5, 6to10, 11plus)
//   deaths       <n>                     reached  lifetime deaths (DEATH_MARKS)
//   respawn      home                    reached  sent back home (the portal home), not a death
//
// PROGRESSION (once per player each):
//   best-room  <nn>        reached   the furthest room so far
//   level      <n>         reached   a level up
//   trophy     <stage>     reached   a checkpoint's trophy
//   summit     gold        reached   the top
//   skyhub     first       reached   the sky hub unlocked
//   coins      <n>         reached   lifetime coin pickups, every COIN_STEP (20, 40, ...)
//   gems       <n>         reached   lifetime gem pickups, every GEM_STEP (5, 10, ...)
//   key        room-<nn>   found     a run's key
//
// THE SHOP:
//   buy-button  stand-buy | stand-ad | portal-open | key-cash | key-ad | gate-key | gate-ad
//                                                                        visible   shown (each time a pad brings it up)
//   buy-button  (the same)                                               interact  tapped
//   purchase    <what>-done | <what>-poor | <what>-cancelled             reached   what came of the tap (<what>: the
//                                                                                  item id, portal-<nn>, key, gate-<n>: the
//                                                                                  locked door after room n)
//   panel       shop | keys | wardrobe   interact   opened (once a session each)
//   ad-offer    <placement>-<result>     reached    a rewarded offer taken (completed, cancelled, unavailable)
//
// EVERYTHING ELSE:
//   playtime  min-<n>   reached   n minutes of play this session (PLAYTIME_MINUTES)
//
// The lifetime counts (coins, gems, deaths) and the once-per-player marks are saved (ANALYTICS_KEY). Add an event here
// (and to the table) rather than calling PlatformHandler.measure() directly.

import PlatformHandler from 'core/platforms/PlatformHandler';
import { SaveStorage } from 'core/platforms/SaveStorage';

export const ANALYTICS_KEY = 'lava.analytics';

const PLAYTIME_MINUTES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 90, 120];
const COIN_STEP = 20;
const GEM_STEP = 5;
const DEATH_MARKS = [1, 5, 10, 25, 50, 100, 200, 500, 1000];

interface Saved { coins: number; gems: number; deaths: number; once: string[] }

const pad = (n: number) => String(n).padStart(2, '0');
const deathBucket = (n: number) => n <= 2 ? String(n) : n <= 5 ? '3to5' : n <= 10 ? '6to10' : '11plus';

const saved: Saved = { coins: 0, gems: 0, deaths: 0, once: [] };
let loaded = false;
let sessionOpen = false;
const early: [string, string | number, string][] = [];
const sessionOnce = new Set<string>();
let playSeconds = 0;
let nextMinute = 0;
/** The room attempt open (its number; 0: none), and deaths in each room before it's first cleared. */
let attempt = 0;
const deathsIn = new Map<number, number>();
let lastButton = '';
/** The room last died in (a respawn there is a new attempt; elsewhere, walking back in is). */
let failedIn = 0;

function load(): void {
    if (loaded) return;
    loaded = true;
    try {
        const raw = SaveStorage.getItem(ANALYTICS_KEY);
        if (!raw) return;
        const data = JSON.parse(raw) as Partial<Saved>;
        for (const key of ['coins', 'gems', 'deaths'] as const) {
            if (Number.isSafeInteger(data[key]) && data[key]! >= 0) saved[key] = data[key]!;
        }
        if (Array.isArray(data.once)) saved.once = data.once.filter(v => typeof v === 'string');
    } catch (error) {
        console.warn('[lava] could not read analytics', error);
    }
}

function store(): void {
    try { SaveStorage.setItem(ANALYTICS_KEY, JSON.stringify(saved)); } catch { /* analytics never breaks play */ }
}

function send(category: string, what: string | number, action: string): void {
    if (!sessionOpen) { early.push([category, what, action]); return; }
    PlatformHandler.instance.measure(category, what, action);
}

/** True the first time ever (`key`, saved). */
function oncePerPlayer(key: string): boolean {
    load();
    if (saved.once.includes(key)) return false;
    saved.once.push(key);
    store();
    return true;
}

function onceThisSession(key: string): boolean {
    if (sessionOnce.has(key)) return false;
    sessionOnce.add(key);
    return true;
}

/** A lifetime count up by `amount`: each step of `step` crossed sent. */
function count(name: 'coins' | 'gems', amount: number, step: number): void {
    load();
    const before = saved[name];
    saved[name] += amount;
    for (let mark = (Math.floor(before / step) + 1) * step; mark <= saved[name]; mark += step) send(name, mark, 'reached');
    store();
}

export const LavaAnalytics = {
    /** The first touch this session. */
    touched(): void {
        if (sessionOpen) return;
        sessionOpen = true;
        const fresh = oncePerPlayer('session');
        PlatformHandler.instance.measure('session', fresh ? 'new' : 'returning', 'start');
        early.splice(0).forEach(([category, what, action]) => PlatformHandler.instance.measure(category, what, action));
    },

    /** Play going on (each frame while it's on): the playtime marks. */
    playTime(delta: number): void {
        playSeconds += delta;
        while (nextMinute < PLAYTIME_MINUTES.length && playSeconds >= PLAYTIME_MINUTES[nextMinute] * 60) {
            send('playtime', `min-${PLAYTIME_MINUTES[nextMinute]}`, 'reached');
            nextMinute++;
        }
    },

    /** Into room `number` (0: the hub or out of the runs). Further up than the open attempt: that one's complete. */
    enterRoom(number: number): void {
        if (number <= 0 || number === attempt) return;
        if (attempt && number > attempt) {
            send('room', pad(attempt), 'complete');
            if (oncePerPlayer(`cleared-${attempt}`)) send('room-deaths', `${pad(attempt)}-${deathBucket(deathsIn.get(attempt) ?? 0)}`, 'reached');
        }
        // (Back down (a room you've cleared): the attempt up there stays open, the way back's no new start.)
        if (attempt && number < attempt) return;
        attempt = number;
        send('room', pad(number), 'start');
    },

    /** Died in room `number` (0: outside the runs): the attempt's fail, the cause, the lifetime marks. */
    died(number: number, cause: 'lava' | 'trap'): void {
        load();
        saved.deaths++;
        store();
        if (DEATH_MARKS.includes(saved.deaths)) send('deaths', saved.deaths, 'reached');
        if (number <= 0) return;
        send('death', `${pad(number)}-${cause}`, 'hit');
        deathsIn.set(number, (deathsIn.get(number) ?? 0) + 1);
        if (attempt === number) {
            send('room', pad(number), 'fail');
            attempt = 0;
        }
        failedIn = number;
    },

    /** Back after a death, in room `number`: still in the room died in, a new attempt there (back in a room before it,
     * walking in again starts one). */
    respawned(number: number): void {
        if (number > 0 && attempt === 0 && number === failedIn) {
            attempt = number;
            send('room', pad(number), 'start');
        }
    },

    /** Teleported (a portal, home): the attempt open is dropped (no complete, no fail). */
    teleported(home: boolean): void {
        attempt = 0;
        if (home) send('respawn', 'home', 'reached');
    },

    bestRoom(number: number): void { if (oncePerPlayer(`best-${number}`)) send('best-room', pad(number), 'reached'); },
    levelUp(level: number): void { if (oncePerPlayer(`level-${level}`)) send('level', level, 'reached'); },
    trophy(stage: number, summit: boolean): void {
        if (summit) { if (oncePerPlayer('summit')) send('summit', 'gold', 'reached'); return; }
        if (oncePerPlayer(`trophy-${stage}`)) send('trophy', stage, 'reached');
    },
    skyHub(): void { if (oncePerPlayer('skyhub')) send('skyhub', 'first', 'reached'); },
    pickup(gem: boolean): void { if (gem) count('gems', 1, GEM_STEP); else count('coins', 1, COIN_STEP); },
    key(receipt: string): void { send('key', receipt.replace(/^key-/, ''), 'found'); },

    /** The pad's buy or ad button now (undefined: none up): `visible` as one comes up. */
    buyButton(kind: string | undefined): void {
        if (kind === lastButton) return;
        lastButton = kind ?? '';
        if (kind) send('buy-button', kind, 'visible');
    },
    /** It's tapped, and what came of it. */
    buyTapped(kind: string): void { send('buy-button', kind, 'interact'); },
    purchase(what: string, result: string): void { send('purchase', `${what}-${result}`, 'reached'); },

    panel(name: 'shop' | 'keys' | 'wardrobe'): void { if (onceThisSession(`panel-${name}`)) send('panel', name, 'interact'); },
    adOffer(placement: string, result: string): void { send('ad-offer', `${placement.replace(/\s+/g, '-')}-${result}`, 'reached'); },
};
