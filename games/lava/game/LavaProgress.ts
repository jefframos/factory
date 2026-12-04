// LavaProgress.ts
//
// The player's level, saved (lava.progress): coins collected fill the bar to the next level; a full bar levels up at once
// (no claim). The controller's speed and jump come from the level. And whether the sky hub's been reached (the hallway's
// teleporter up to it unlocked).

import { SaveStorage } from 'core/platforms/SaveStorage';
import { CONTROLLER_SETTINGS } from '../../character/game/FreeController';
import { LEVELS } from './LavaConfig';

export const PROGRESS_KEY = 'lava.progress';

interface Saved { level: number; xp: number; runs: number; skyHub?: boolean }

export class LavaProgress {
    public level = 1;
    /** Coins collected toward the next level. */
    public xp = 0;
    /** Times the summit was reached. */
    public runs = 0;
    /** The sky hub reached once: the hallway's teleporter takes you up to it. */
    public skyHub = false;

    public constructor() {
        try {
            const raw = SaveStorage.getItem(PROGRESS_KEY);
            if (!raw) return;
            const data = JSON.parse(raw) as Partial<Saved>;
            if (Number.isSafeInteger(data.level) && data.level! >= 1) this.level = data.level!;
            if (Number.isSafeInteger(data.xp) && data.xp! >= 0) this.xp = data.xp!;
            if (Number.isSafeInteger(data.runs) && data.runs! >= 0) this.runs = data.runs!;
            this.skyHub = data.skyHub === true;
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
        SaveStorage.setItem(PROGRESS_KEY, JSON.stringify({ level: this.level, xp: this.xp, runs: this.runs, skyHub: this.skyHub } satisfies Saved));
    }
}
