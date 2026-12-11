// MoveSounds.ts: the controller's sounds: footsteps while it runs on the ground (one every stride, longer the faster it
// goes, a different step each time, a touch of pitch), the jump (every one: buffered and coyote jumps too, from the
// controller's counters), the landing (a real drop; a small one's just a step), a ledge grabbed. The game gives its own
// sound names and a play function (core's AudioChannels' play, say).
//
//   const sounds = new MoveSounds(controller, (name, rate, volume) => audio.play(name, rate, volume),
//       { steps: ['step-0', 'step-1', 'step-2'], jump: 'jump', land: 'land', grab: 'grab' });
//   (steps by surface: `steps: () => onStone ? STONE : DIRT`; `airJump`, `landHard`: optional.)
//   sounds.update(delta);            // each frame, after the controller's steps (paused: update(delta, false))

import type { FreeController } from './FreeController';

export interface MoveSoundNames {
    /** Footsteps: one picked each step (never the same twice running); or, by what's underfoot, a function giving them. */
    steps?: readonly string[] | (() => readonly string[] | undefined);
    jump?: string;
    /** A jump in the air (a double jump; a function: by what's worn, wings say); none: `jump`. */
    airJump?: string | (() => string | undefined);
    land?: string;
    /** A heavy landing (from `hardFrom` m/s down), over a step. */
    landHard?: string;
    grab?: string;
}

/** stride: metres between steps at a standstill, `perSpeed` more for each m/s; landFrom: fall speed (m/s) a landing
 * sounds from (slower: a step); pitch: how much each sound's pitch varies (either way). */
export const MOVE_SOUNDS = { stride: 0.55, perSpeed: 0.12, landFrom: 4, hardFrom: 11, pitch: 0.08,
    /** Footsteps' volume walking slowly and at `loudAt` m/s (louder running). */
    quiet: 0.55, loudAt: 7 };

export class MoveSounds {
    public readonly settings = { ...MOVE_SOUNDS };
    private jumps: number;
    private airJumps: number;
    private landings: number;
    private grabs: number;
    private travelled = 0;
    private lastStep = -1;

    public constructor(private readonly controller: FreeController, private readonly play: (name: string, rate?: number, volume?: number) => void,
        private readonly names: MoveSoundNames) {
        this.jumps = controller.jumps;
        this.airJumps = controller.airJumps;
        this.landings = controller.landings;
        this.grabs = controller.grabs;
    }

    /** Each frame, after the controller's steps. `enabled` false (paused, a cut scene): kept in step, nothing played. */
    public update(delta: number, enabled = true): void {
        const controller = this.controller;
        if (controller.jumps !== this.jumps) {
            this.jumps = controller.jumps;
            const inAir = controller.airJumps !== this.airJumps;
            const air = typeof this.names.airJump === 'function' ? this.names.airJump() : this.names.airJump;
            const name = inAir && air ? air : this.names.jump;
            // (A double jump with no sound of its own: the jump's, a touch higher.)
            if (enabled && name) this.sound(name, inAir && !air ? 1.15 : 1);
        }
        this.airJumps = controller.airJumps;
        if (controller.landings !== this.landings) {
            this.landings = controller.landings;
            if (enabled) {
                const speed = controller.landingSpeed;
                if (speed >= this.settings.hardFrom && this.names.landHard) { this.sound(this.names.landHard); this.step(1); }
                else if (speed >= this.settings.landFrom && this.names.land) this.sound(this.names.land);
                else this.step(0.8);
            }
            this.travelled = 0;
        }
        if (controller.grabs !== this.grabs) {
            this.grabs = controller.grabs;
            if (enabled && this.names.grab) this.sound(this.names.grab);
        }
        const speed = controller.velocity.length();
        if (!enabled || controller.mode !== 'ground' || speed < 0.4 || speed > 30) {
            // (Standing: the first step comes soon after setting off.)
            this.travelled = this.settings.stride * 0.6;
            return;
        }
        this.travelled += speed * delta;
        const stride = this.settings.stride + speed * this.settings.perSpeed;
        if (this.travelled < stride) return;
        this.travelled = 0;
        const { quiet, loudAt } = this.settings;
        this.step(quiet + (1 - quiet) * Math.min(1, speed / loudAt));
    }

    private step(volume = 1): void {
        const steps = typeof this.names.steps === 'function' ? this.names.steps() : this.names.steps;
        if (!steps?.length) return;
        let index = Math.floor(Math.random() * steps.length);
        if (steps.length > 1 && index === this.lastStep) index = (index + 1) % steps.length;
        this.lastStep = index % steps.length;
        this.sound(steps[index], 1, volume);
    }

    private sound(name: string, rate = 1, volume = 1): void {
        this.play(name, rate * (1 + (Math.random() * 2 - 1) * this.settings.pitch), volume);
    }
}
