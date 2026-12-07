// MoveSounds.ts: the controller's sounds: footsteps while it runs on the ground (one every stride, longer the faster it
// goes, a different step each time, a touch of pitch), the jump (every one: buffered and coyote jumps too, from the
// controller's counters), the landing (a real drop; a small one's just a step), a ledge grabbed. The game gives its own
// sound names and a play function (core's AudioChannels' play, say).
//
//   const sounds = new MoveSounds(controller, (name, rate) => audio.play(name, rate),
//       { steps: ['step-0', 'step-1', 'step-2'], jump: 'jump', land: 'land', grab: 'grab' });
//   sounds.update(delta);            // each frame, after the controller's steps (paused: update(delta, false))

import type { FreeController } from './FreeController';

export interface MoveSoundNames {
    /** Footsteps: one picked each step (never the same twice running). */
    steps?: readonly string[];
    jump?: string;
    land?: string;
    grab?: string;
}

/** stride: metres between steps at a standstill, `perSpeed` more for each m/s; landFrom: fall speed (m/s) a landing
 * sounds from (slower: a step); pitch: how much each sound's pitch varies (either way). */
export const MOVE_SOUNDS = { stride: 0.55, perSpeed: 0.12, landFrom: 4, pitch: 0.08 };

export class MoveSounds {
    public readonly settings = { ...MOVE_SOUNDS };
    private jumps: number;
    private landings: number;
    private grabs: number;
    private travelled = 0;
    private lastStep = -1;

    public constructor(private readonly controller: FreeController, private readonly play: (name: string, rate?: number) => void,
        private readonly names: MoveSoundNames) {
        this.jumps = controller.jumps;
        this.landings = controller.landings;
        this.grabs = controller.grabs;
    }

    /** Each frame, after the controller's steps. `enabled` false (paused, a cut scene): kept in step, nothing played. */
    public update(delta: number, enabled = true): void {
        const controller = this.controller;
        if (controller.jumps !== this.jumps) {
            this.jumps = controller.jumps;
            if (enabled && this.names.jump) this.sound(this.names.jump);
        }
        if (controller.landings !== this.landings) {
            this.landings = controller.landings;
            if (enabled) {
                if (controller.landingSpeed >= this.settings.landFrom && this.names.land) this.sound(this.names.land);
                else this.step();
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
        this.step();
    }

    private step(): void {
        const steps = this.names.steps;
        if (!steps?.length) return;
        let index = Math.floor(Math.random() * steps.length);
        if (steps.length > 1 && index === this.lastStep) index = (index + 1) % steps.length;
        this.lastStep = index;
        this.sound(steps[index]);
    }

    private sound(name: string): void {
        this.play(name, 1 + (Math.random() * 2 - 1) * this.settings.pitch);
    }
}
