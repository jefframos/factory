// LavaProgress.ts
//
// The player's level, saved (lava.progress): coins collected fill the bar to the next level; a full bar levels up at once
// (no claim). The controller's speed and jump come from the level. And whether the sky hub's been reached (the hallway's
// teleporter up to it unlocked), and the best room reached (its number: House's ROOM_NUMBER).

import { SaveStorage } from 'core/platforms/SaveStorage';
import { CONTROLLER_SETTINGS } from '../../character/game/FreeController';
import { LEVELS } from './LavaConfig';

export const PROGRESS_KEY = 'lava.progress';

export type TutorialStage = 'move' | 'camera' | 'jump' | 'done';
interface Saved { level: number; xp: number; runs: number; skyHub?: boolean; bestRoom?: number; body?: string; buyTaps?: number; tutorial?: TutorialStage }

export class LavaProgress {
    public level = 1;
    /** Coins collected toward the next level. */
    public xp = 0;
    /** Times the summit was reached. */
    public runs = 0;
    /** The sky hub reached once: the hallway's teleporter takes you up to it. */
    public skyHub = false;
    /** The furthest room reached (its number; 0: none yet). */
    public bestRoom = 0;
    /** Boy or girl, picked the first time (none yet: ask). */
    public body?: string;
    /** Taps on a pad's buy or ad button (the pointing glove goes after BUY_FINGER.taps). */
    public buyTaps = 0;
    public tutorial: TutorialStage = 'move';

    public constructor() {
        try {
            const raw = SaveStorage.getItem(PROGRESS_KEY);
            if (!raw) return;
            const data = JSON.parse(raw) as Partial<Saved>;
            if (Number.isSafeInteger(data.level) && data.level! >= 1) this.level = data.level!;
            if (Number.isSafeInteger(data.xp) && data.xp! >= 0) this.xp = data.xp!;
            if (Number.isSafeInteger(data.runs) && data.runs! >= 0) this.runs = data.runs!;
            this.skyHub = data.skyHub === true;
            if (Number.isSafeInteger(data.bestRoom) && data.bestRoom! >= 0) this.bestRoom = data.bestRoom!;
            if (Number.isSafeInteger(data.buyTaps) && data.buyTaps! >= 0) this.buyTaps = data.buyTaps!;
            if (data.body === 'boy' || data.body === 'girl') this.body = data.body;
            this.tutorial = data.tutorial === 'move' || data.tutorial === 'camera' || data.tutorial === 'jump' || data.tutorial === 'done'
                ? data.tutorial : this.body ? 'done' : 'move';
        } catch (error) {
            console.warn('[lava] could not read progress', error);
        }
    }

    public get needed(): number { return LEVELS.coinsFor(this.level); }

    /** A coin taken: the new levels reached (usually none). */
    public collect(count = 1): number[] {
        this.xp += count;
        const reached: number[] = [];
        while (this.xp >= this.needed) {
            this.xp -= this.needed;
            this.level++;
            reached.push(this.level);
        }
        this.save();
        return reached;
    }

    /** Into the sky hub: saved as reached (true the first time). */
    public reachSkyHub(): boolean {
        if (this.skyHub) return false;
        this.skyHub = true;
        this.save();
        return true;
    }

    /** Into room `room` (its number): saved if it's the furthest yet (true then). */
    public reachRoom(room: number): boolean {
        if (room <= this.bestRoom) return false;
        this.bestRoom = room;
        this.save();
        return true;
    }

    /** Boy or girl picked: saved (never asked again). */
    public chooseBody(body: string): void {
        this.body = body;
        this.save();
    }

    public setTutorial(stage: TutorialStage): void {
        this.tutorial = stage;
        this.save();
    }

    /** A tap on a buy or ad button. */
    public tapBuy(): void {
        this.buyTaps++;
        this.save();
    }

    public finishRun(): void {
        this.runs++;
        this.save();
    }

    /** The controller's speed and jump at this level. */
    public movement(): { speed: number; jumpSpeed: number } {
        const steps = Math.min(this.level, LEVELS.cap) - 1;
        return {
            speed: CONTROLLER_SETTINGS.speed * (1 + LEVELS.speedPer * steps),
            jumpSpeed: CONTROLLER_SETTINGS.jumpSpeed * (1 + LEVELS.jumpPer * steps),
        };
    }

    private save(): void {
        SaveStorage.setItem(PROGRESS_KEY, JSON.stringify({ level: this.level, xp: this.xp, runs: this.runs, skyHub: this.skyHub, bestRoom: this.bestRoom, body: this.body, buyTaps: this.buyTaps, tutorial: this.tutorial } satisfies Saved));
    }
}
