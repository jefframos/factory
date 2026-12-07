// Runners.ts
//
// Other runners on the course, made up so it feels like company (it isn't multiplayer): at most RUNNERS.max at a time,
// each in a random look from the wardrobe's catalog, with a name over their head. One turns up every few seconds a few
// steps of the way behind the player (popping in), or on a checkpoint as if back from the lava (`appeared`: the respawn
// sparkles there), runs the way from there (along each top, jumping the gaps,
// climbing the tall blocks), now and then misses a jump and sinks in the lava, and goes when it's far off or at the end of
// the way. Made it to the sky hub: it wanders round it a while (strolling, stopping), then walks onto the teleporter and
// is gone in its sparkles.
// They touch nothing: no collisions, no coins, no trophies. LAVA_FX.runners off: none.

import * as THREE from 'three';
import type { CharacterInstance, CharacterLook, CharacterPack } from '../../character/packs/types';
import { catalogFor, defaults, type Section } from '../../character/customization/catalog';
import { LAVA_FX, RUNNERS } from './LavaConfig';
import { centreOf, footprint, topOf, type RouteStep } from './Wing';

/**
 * The runners' way from step `a` to step `b`: the nearest points of the two (their footprints, `margin` in from the
 * edges), not their middles: two that touch are walked across, a gap jumped straight over (a big floor next to a small
 * block: the shortest way, not a leap across the lava toward its middle). Where both span the same stretch (x or z),
 * the crossing is as near `near` (where the runner is) as that stretch allows: straight on, no zigzag.
 */
export function crossing(a: RouteStep, b: RouteStep, near: THREE.Vector2, margin = 0.3): { from: THREE.Vector3; to: THREE.Vector3; gap: number } {
    const fa = footprint(a), fb = footprint(b);
    const from = new THREE.Vector2(), to = new THREE.Vector2(), rawFrom = new THREE.Vector2(), rawTo = new THREE.Vector2();
    for (const axis of ['x', 'y'] as const) {
        const a0 = fa.min[axis], a1 = fa.max[axis], b0 = fb.min[axis], b1 = fb.max[axis];
        const inset = (lo: number, hi: number, value: number) => {
            const m = Math.min(margin, (hi - lo) / 2);
            return THREE.MathUtils.clamp(value, lo + m, hi - m);
        };
        const lo = Math.max(a0, b0), hi = Math.min(a1, b1);
        if (lo <= hi) {
            // (Side by side along this axis: cross where the runner already is (within both).)
            const at = THREE.MathUtils.clamp(near[axis], lo, hi);
            from[axis] = inset(a0, a1, at);
            to[axis] = inset(b0, b1, at);
            rawFrom[axis] = rawTo[axis] = at;
        } else if (a1 < b0) {
            from[axis] = inset(a0, a1, a1);
            to[axis] = inset(b0, b1, b0);
            rawFrom[axis] = a1;
            rawTo[axis] = b0;
        } else {
            from[axis] = inset(a0, a1, a0);
            to[axis] = inset(b0, b1, b1);
            rawFrom[axis] = a0;
            rawTo[axis] = b1;
        }
    }
    return {
        from: new THREE.Vector3(from.x, topOf(a, from.x, from.y), from.y),
        to: new THREE.Vector3(to.x, topOf(b, to.x, to.y), to.y),
        gap: rawFrom.distanceTo(rawTo),
    };
}

/** A random spot on `step` within `radius` of `around` (kept in from its edges). */
function scatter(step: RouteStep, around: THREE.Vector2, radius: number, inset = 0.5): THREE.Vector2 {
    const { min, max } = footprint(step);
    const angle = Math.random() * Math.PI * 2, distance = Math.sqrt(Math.random()) * radius;
    const clamp = (value: number, lo: number, hi: number) =>
        hi - lo > inset * 2 ? THREE.MathUtils.clamp(value, lo + inset, hi - inset) : (lo + hi) / 2;
    return new THREE.Vector2(clamp(around.x + Math.cos(angle) * distance, min.x, max.x),
        clamp(around.y + Math.sin(angle) * distance, min.y, max.y));
}

const NAMES = ['LavaLeaper', 'toastyfeet', 'Pixel_Pip', 'mira.jpg', 'kai_jumps', 'Jellybean', 'Zed', 'sunny_d', 'FloorIsLava99',
    'hopscotch', 'NotOnTheFloor', 'Bubbles', 'Captain_Couch', 'Marsh', 'ninjacat', 'Lulu', 'TheRealTomas', 'speedy.g', 'Momo',
    'xX_Jumper_Xx', 'ana_b', 'Pickles', 'Rocket', 'bea', 'GrandmaGamer', 'Nugget', 'lil_ember', 'Waffles', 'ike', 'Sparrow'];

/** A random look from the wardrobe's catalog: one of each part, a hat about half the time, now and then glasses or a watch. */
export function randomLook(pack: CharacterPack): CharacterLook {
    const look = defaults(pack);
    const items = catalogFor(pack).filter(item => !item.id.endsWith(':none'));
    const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
    const wear = (section: Section) => {
        const options = items.filter(item => item.section === section);
        if (!options.length) return;
        const item = pick(options);
        Object.assign(look, item.look);
        if (item.variations?.length) Object.assign(look, pick(item.variations).look);
    };
    for (const section of ['body', 'hair', 'hairColor', 'face', 'skin', 'top', 'pants', 'shoes'] as const) wear(section);
    if (Math.random() < 0.55) wear('hats');
    if (Math.random() < 0.3) wear('headAccessories');
    if (Math.random() < 0.3) wear('handAccessories');
    return look;
}

/** A piece of a runner's way: running along a top, jumping (or climbing) to the next, waiting, or sinking. */
interface Leg { kind: 'run' | 'jump' | 'wait' | 'sink'; from: THREE.Vector3; to: THREE.Vector3; time: number; duration: number; apex: number }

interface Runner {
    character: CharacterInstance;
    tag: THREE.Sprite;
    /** The step it's on (or leaving). */
    step: number;
    leg: Leg;
    speed: number;
    grow: number;
    leaving: number;
    lastY: number;
    /** In the sky hub: seconds of wandering left. */
    wander?: number;
    /** On its way onto the hub's teleporter (there: gone). */
    toPad?: boolean;
}

/** The sky hub, for the runners: its floor's step of the way, its teleporter (world). */
export interface RunnerHub { step: RouteStep; pad: THREE.Vector3 }

export class Runners {
    public readonly view = new THREE.Group();
    private readonly runners: Runner[] = [];
    private wait = 1.5;
    private spawning = false;
    private disposed = false;
    private readonly position = new THREE.Vector3();

    public constructor(private readonly pack: CharacterPack, private readonly route: readonly RouteStep[], private readonly playerSpeed: () => number,
        private readonly report: (error: unknown) => void,
        /** Where players come back (world): the hub's spawn and each built wing's checkpoint. */
        private readonly checkpoints: () => readonly THREE.Vector3[] = () => [],
        /** One turned up on a checkpoint (or went through the teleporter), there. */
        private readonly appeared?: (at: THREE.Vector3) => void,
        /** The sky hub, once built. */
        private readonly hub: () => RunnerHub | undefined = () => undefined) {
        this.view.name = 'Runners';
    }

    public update(delta: number, player: THREE.Vector3): void {
        this.view.visible = LAVA_FX.runners;
        if (!LAVA_FX.runners) {
            while (this.runners.length) this.remove(this.runners[0]);
            return;
        }
        this.wait -= delta;
        if (this.wait <= 0 && !this.spawning && this.runners.length < RUNNERS.max && this.route.length > 3) {
            this.wait = THREE.MathUtils.randFloat(RUNNERS.every[0], RUNNERS.every[1]);
            void this.spawn(player).catch(this.report);
        }
        for (const runner of [...this.runners]) this.move(runner, delta, player);
    }

    /** The step of the way nearest the player (its footprint holding them, else the closest middle). */
    private nearest(player: THREE.Vector3): number {
        let best = 0, bestDistance = Infinity;
        const at = new THREE.Vector2(player.x, player.z);
        this.route.forEach((step, i) => {
            const distance = centreOf(step).distanceTo(at) + Math.abs(topOf(step, player.x, player.z) - player.y) * 2;
            if (distance < bestDistance) { best = i; bestDistance = distance; }
        });
        return best;
    }

    private async spawn(player: THREE.Vector3): Promise<void> {
        // (On a checkpoint in reach (not on top of the player), as if back from the lava; else a few steps behind.)
        const points = this.checkpoints().filter(point => point.distanceTo(player) > 3 && point.distanceTo(player) < RUNNERS.far * 0.7);
        const checkpoint = points.length && Math.random() < RUNNERS.checkpoint ? points[Math.floor(Math.random() * points.length)] : undefined;
        let step = checkpoint ? this.nearest(checkpoint)
            : Math.max(0, this.nearest(player) - THREE.MathUtils.randInt(RUNNERS.behind[0], RUNNERS.behind[1]));
        step = Math.min(step, this.route.length - 3);
        // (Never on something moving, never right on top of the player.)
        while (step < this.route.length - 2 && this.route[step].moving) step++;
        // (Round a spot, not on it: a checkpoint, the hub's start (its floor's huge: by the way out), else the step's
        // middle; spread over the step, so no two turn up in the same place.)
        const start0 = this.checkpoints()[0];
        const around = checkpoint ? new THREE.Vector2(checkpoint.x, checkpoint.z)
            : this.route[step].wing === 0 && start0 ? new THREE.Vector2(start0.x, start0.z) : centreOf(this.route[step]);
        const at = scatter(this.route[step], around, checkpoint ? RUNNERS.spread[0] : RUNNERS.spread[1]);
        if (at.distanceTo(new THREE.Vector2(player.x, player.z)) < 3) return;
        this.spawning = true;
        try {
            const character = await this.pack.create(randomLook(this.pack));
            if (this.disposed || !LAVA_FX.runners) { character.dispose(); return; }
            const y = topOf(this.route[step], at.x, at.y);
            const start = new THREE.Vector3(at.x, y, at.y);
            const tag = this.nameTag(NAMES[Math.floor(Math.random() * NAMES.length)]);
            tag.position.y = character.metrics.height + 0.45;
            character.root.add(tag);
            character.root.position.copy(start);
            character.root.scale.setScalar(0.01);
            this.view.add(character.root);
            const runner: Runner = { character, tag, step, speed: THREE.MathUtils.randFloat(RUNNERS.speed[0], RUNNERS.speed[1]), grow: 0, leaving: -1,
                lastY: y, leg: { kind: 'wait', from: start, to: start.clone(), time: 0, duration: 0.4 + Math.random() * 0.4, apex: 0 } };
            this.runners.push(runner);
            if (checkpoint) this.appeared?.(start);
        } finally {
            this.spawning = false;
        }
    }

    /** The next leg from where it is: along its top to the edge, then across (or a miss), then on. */
    private plan(runner: Runner): void {
        const from = runner.character.root.position.clone();
        const next = runner.step + 1;
        const hub = this.hub();
        if (hub && this.route[runner.step] === hub.step) { this.wander(runner, hub, from); return; }
        if (next >= this.route.length) {
            // (The end of the way (as far as it's built): stand a while, then go.)
            runner.leg = { kind: 'wait', from, to: from.clone(), time: 0, duration: 2.5, apex: 0 };
            runner.leaving = runner.leaving < 0 ? 2.5 : runner.leaving;
            return;
        }
        const a = this.route[runner.step], b = this.route[next];
        const way = crossing(a, b, new THREE.Vector2(from.x, from.z));
        const speed = this.playerSpeed() * runner.speed;
        if (from.distanceTo(way.from) > 0.25) {
            runner.leg = { kind: 'run', from, to: way.from, time: 0, duration: from.distanceTo(way.from) / speed, apex: 0 };
            return;
        }
        const rise = way.to.y - way.from.y;
        if (way.gap < 0.35 && Math.abs(rise) <= 0.4) {
            runner.leg = { kind: 'run', from, to: way.to, time: 0, duration: Math.max(0.05, from.distanceTo(way.to) / speed), apex: 0 };
            runner.step = next;
            return;
        }
        // (A jump, or a climb up a tall one; now and then a miss, into the lava between.)
        const miss = Math.random() < RUNNERS.fail && rise < 1;
        // (A miss: down to the lava (its floor's, upstairs).)
        const to = miss ? way.from.clone().lerp(way.to, 0.55).setY(a.lava ?? 0) : way.to.clone();
        const across = Math.hypot(to.x - from.x, to.z - from.z);
        const climb = rise > 1.25;
        // (As long in the air as a jump that far takes (the player's jump: about RUNNERS.air), never a slow float.)
        runner.leg = { kind: 'jump', from, to, time: 0, apex: Math.max(from.y, to.y) + (climb ? 0.4 : 0.9),
            duration: THREE.MathUtils.clamp(across / (speed * 1.1), climb ? 0.6 : RUNNERS.air[0], RUNNERS.air[1]) };
        if (miss) runner.leaving = 0;
        else runner.step = next;
    }

    private move(runner: Runner, delta: number, player: THREE.Vector3): void {
        const root = runner.character.root;
        if (root.position.distanceTo(player) > RUNNERS.far) { this.remove(runner); return; }
        runner.grow = Math.min(1, runner.grow + delta * 3);
        const leg = runner.leg;
        leg.time += delta;
        const t = Math.min(1, leg.time / Math.max(0.01, leg.duration));
        let moving = 0;
        let grounded = true;
        if (leg.kind === 'run') {
            this.position.lerpVectors(leg.from, leg.to, t);
            const step = this.route[runner.step];
            if (step) this.position.y = topOf(step, this.position.x, this.position.z);
            moving = 1;
        } else if (leg.kind === 'jump') {
            // (A parabola through the apex: up, over, down.)
            this.position.lerpVectors(leg.from, leg.to, t);
            const lift = 4 * t * (1 - t);
            this.position.y = THREE.MathUtils.lerp(leg.from.y, leg.to.y, t) + lift * (leg.apex - Math.max(leg.from.y, leg.to.y));
            grounded = false;
            moving = 1;
        } else if (leg.kind === 'sink') {
            this.position.copy(leg.from).setY(leg.from.y - t * 1.4);
        } else {
            this.position.copy(leg.from);
            // (Standing on something moving: up and down with it.)
            const step = this.route[runner.step];
            if (step?.moving) this.position.y = topOf(step, this.position.x, this.position.z);
        }
        const dx = this.position.x - root.position.x, dz = this.position.z - root.position.z;
        if (Math.hypot(dx, dz) > 1e-3) {
            const target = Math.atan2(dx, dz);
            const turn = Math.atan2(Math.sin(target - root.rotation.y), Math.cos(target - root.rotation.y));
            root.rotation.y += turn * Math.min(1, delta * 12);
        }
        const vertical = (this.position.y - runner.lastY) / Math.max(1e-3, delta);
        runner.lastY = this.position.y;
        root.position.copy(this.position);
        const scale = runner.grow * (runner.leaving > 0 && leg.kind === 'wait' ? Math.max(0, 1 - leg.time / leg.duration) : 1);
        root.scale.setScalar(Math.max(0.01, scale));
        runner.tag.visible = root.position.distanceTo(player) < 24;
        runner.character.update(delta, moving, grounded, grounded ? 0 : vertical);
        if (runner.wander !== undefined) runner.wander -= delta;
        if (t < 1) return;
        if (runner.toPad) {
            // (On the teleporter: gone, in its sparkles.)
            this.appeared?.(this.position.clone());
            this.remove(runner);
            return;
        }
        if (leg.kind === 'sink' || (leg.kind === 'wait' && runner.leaving > 0)) { this.remove(runner); return; }
        if (leg.kind === 'jump' && runner.leaving === 0) {
            // (Missed: sinking.)
            runner.leg = { kind: 'sink', from: this.position.clone(), to: this.position.clone(), time: 0, duration: 0.7, apex: 0 };
            return;
        }
        if (leg.kind === 'jump' && Math.random() < 0.35) {
            // (A breath after landing, now and then.)
            runner.leg = { kind: 'wait', from: this.position.clone(), to: this.position.clone(), time: 0, duration: Math.random() * RUNNERS.pause, apex: 0 };
            return;
        }
        this.plan(runner);
    }

    /** In the sky hub: stroll to a spot on its floor, stand a moment, again; time up, onto the teleporter. */
    private wander(runner: Runner, hub: RunnerHub, from: THREE.Vector3): void {
        runner.wander ??= THREE.MathUtils.randFloat(RUNNERS.wander[0], RUNNERS.wander[1]);
        const stroll = this.playerSpeed() * runner.speed * 0.4;
        let to: THREE.Vector3;
        if (runner.wander <= 0) {
            runner.toPad = true;
            to = hub.pad.clone();
        } else if (runner.leg.kind === 'run') {
            runner.leg = { kind: 'wait', from, to: from.clone(), time: 0, duration: THREE.MathUtils.randFloat(0.6, 2.6), apex: 0 };
            return;
        } else {
            const { min, max } = footprint(hub.step);
            const inset = 1.6;
            to = new THREE.Vector3(THREE.MathUtils.randFloat(min.x + inset, max.x - inset), 0, THREE.MathUtils.randFloat(min.y + inset, max.y - inset));
        }
        to.y = topOf(hub.step, to.x, to.z);
        runner.leg = { kind: 'run', from, to, time: 0, duration: Math.max(0.2, from.distanceTo(to) / stroll), apex: 0 };
    }

    private nameTag(name: string): THREE.Sprite {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const context = canvas.getContext('2d')!;
        context.font = 'bold 30px system-ui, sans-serif';
        const width = Math.min(248, context.measureText(name).width + 28);
        context.fillStyle = 'rgba(20, 12, 10, 0.55)';
        context.beginPath();
        context.roundRect((256 - width) / 2, 10, width, 44, 22);
        context.fill();
        context.fillStyle = '#ffffff';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(name, 128, 33);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
        sprite.scale.set(1.6, 0.4, 1);
        return sprite;
    }

    private remove(runner: Runner): void {
        const at = this.runners.indexOf(runner);
        if (at >= 0) this.runners.splice(at, 1);
        runner.tag.material.map?.dispose();
        runner.tag.material.dispose();
        runner.character.root.removeFromParent();
        runner.character.dispose();
    }

    public dispose(): void {
        this.disposed = true;
        while (this.runners.length) this.remove(this.runners[0]);
        this.view.removeFromParent();
    }
}
