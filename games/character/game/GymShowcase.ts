// GymShowcase.ts: the gym's stations for the movement features that came from Eggs, each standing where the level puts
// it (levels/*.json, made in the level editor), so another game can lift any of them:
//   - wing stand (`wings` marker): step on the pad for the next pair (Wings.ts): more jumps, flutter, a flap each air jump;
//   - pools (the level's `pools`, SurfacePool.ts): water slows (the controller's speed modifier 'water'), lava and poison
//     kill and send you back to the last safe spot (SafeSpot.ts);
//   - treadmill (`treadmill` marker, Treadmill.ts): stop on the belt and it runs you in place, counting reps;
//   - fly pad (`fly-pad` marker): a timed flight (FreeController.fly): hold jump to climb, let go to glide down;
//   - pickups (`pickup` markers): collected on touch, back after a while;
//   - the guide (GuideTrail.ts): arrows on the ground to the nearest station not tried yet.
// Every effect has a switch (`fx`: the Effects debug panel).

import * as THREE from 'three';
import type { CharacterInstance } from '../packs/types';
import type { FreeController } from './FreeController';
import type { PhysicsWorld } from './Physics';
import type { LevelScene } from '../level/LevelBuilder';
import { DEADLY_POOLS, type LevelMarker, type LevelPool } from '../level/LevelTypes';
import { SafeSpot } from './SafeSpot';
import { SharkPool } from './SharkPool';
import { Treadmill } from './Treadmill';
import { Wings } from './Wings';
import { WINGS, wingJumps } from './WingConfig';
import { GuideTrail } from './GuideTrail';
import { merged, type Rect } from './Detour';
import { ECONOMY_MODELS } from '../economy/EconomyModelList';

export const SHOWCASE = {
    /** A pad's reach (m, from its middle) and look. */
    pad: { radius: 0.95, height: 0.08 },
    /** Wading: the speed's share in water. */
    water: { slow: 0.78 },
    /** Lava and poison: how far inside the edge counts (m); a safe spot stays this far from any (m). */
    lava: { inside: 0.15, margin: 0.6 },
    /** Flight: how long (s), how fast (m/s), the glide down (share of the speed) and the highest it goes (m). */
    fly: { seconds: 7, speed: 6, sink: 0.3, ceiling: 14 },
    /** A pickup: how near collects it (m); back after (s). */
    pickup: { reach: 1, back: 12 },
    /** Treadmill reps that count as tried. */
    reps: 3,
};

export interface ShowcaseHost {
    scene: THREE.Scene;
    level: LevelScene;
    physics: PhysicsWorld;
    controller: FreeController;
    character(): CharacterInstance | undefined;
    status(text: string): void;
    report(error: unknown): void;
    /** A sound by name (game/CharacterAudio.ts's), at `rate` and `volume` (x). */
    sound(name: string, rate?: number, volume?: number): void;
    /** Jumps with no wings (the play options'). */
    baseJumps(): number;
    /** Back to the start (lava with no safe spot yet). */
    home(): void;
    /** Put back at a spot as a moment (RespawnDrop: dropped in, the controls off a beat); none: a plain teleport. */
    dropIn?(position: THREE.Vector3, heading: number, cause: 'lava' | 'poison' | 'shark'): void;
    /** Dying already (the lava's death under way): no more of it. */
    dying?(): boolean;
}

/** A pickup's sound, by what it is: coins and cash jingle, gems (and stars, clovers, energy) ring like glass, keys and
 *  locks jangle, chests knock like wood, trophies and medals clink like metal. */
function pickupSound(model: string): string {
    if (/^(coin|cash|gold)/.test(model)) return `coin-${Math.floor(Math.random() * 3)}`;
    if (/^(key|lock)/.test(model)) return 'keys';
    if (/^chest/.test(model)) return 'chest';
    if (/^(trophy|medal)/.test(model)) return 'metal';
    return 'gem';
}

type StationId = 'wings' | 'water' | 'lava' | 'treadmill' | 'fly';
interface Station { id: StationId; at: THREE.Vector3; tried: boolean }
interface Pad { marker: LevelMarker; view: THREE.Group; on: boolean; spin?: THREE.Object3D }

export class GymShowcase {
    /** Each effect, switchable (the Effects debug panel). */
    public readonly fx = { guide: true, wingFlutter: true, wingFlap: true, poolMotion: true, belt: true, pads: true };
    public readonly wings: Wings;
    public readonly treadmills: Treadmill[] = [];
    public readonly safe: SafeSpot;
    public readonly guide: GuideTrail;
    private readonly view = new THREE.Group();
    private readonly wingPads: Pad[] = [];
    private readonly flyPads: Pad[] = [];
    private readonly stations: Station[] = [];
    private readonly obstacles: Rect[];
    private readonly pickupBack = new Map<number, number>();
    /** Collected this visit, by model (the status line's count). */
    private readonly collected = new Map<string, number>();
    private wingIndex = -1;
    private flying = 0;
    private flown = 0;
    private airJumps = 0;
    private time = 0;
    private textPrompt = '';
    private disposed = false;
    /** In the water last step (a splash going in). */
    private wading = false;
    /** Wading now (footsteps splash). */
    public get inWater(): boolean { return this.wading; }
    /** Each shark pool's sharks. */
    private readonly sharks = new Map<LevelPool, SharkPool>();

    public constructor(private readonly host: ShowcaseHost) {
        this.view.name = 'GymShowcase';
        host.scene.add(this.view);
        const level = host.level;
        this.wings = new Wings(host.report);
        this.guide = new GuideTrail(this.view);
        const lava = () => level.pools.filter(pool => DEADLY_POOLS.includes(pool.def.kind));
        // (Shark water: its sharks, steering round the blocks standing in it.)
        for (const { def } of level.pools) {
            if (def.kind !== 'shark') continue;
            const [x0, x1, z0, z1] = [def.x - def.w / 2, def.x + def.w / 2, def.z - def.d / 2, def.z + def.d / 2];
            const standing = level.boxes.filter(box => box.min[0] < x1 && box.max[0] > x0 && box.min[2] < z1 && box.max[2] > z0 && box.min[1] < 0.5)
                .map(box => ({ x0: box.min[0], x1: box.max[0], z0: box.min[2], z1: box.max[2] }));
            this.sharks.set(def, new SharkPool(host.scene, def, standing, (name, rate, volume) => host.sound(name, rate, volume)));
        }
        this.safe = new SafeSpot(host.controller, p => !level.poolAt(p.x, p.y, p.z, SHOWCASE.lava.margin, DEADLY_POOLS));
        for (const marker of level.markers('wings')) this.wingPads.push(this.pad(marker, '#b990f4', 'wings'));
        for (const marker of level.markers('fly-pad')) this.flyPads.push(this.pad(marker, '#61c3ff', 'fly'));
        for (const marker of level.markers('treadmill')) {
            const mill = new Treadmill(host.physics, marker.x, marker.z);
            mill.view.position.y = marker.y;
            mill.onRep = reps => {
                if (reps % 10 === 0) host.sound('reward');
                if (reps >= SHOWCASE.reps) this.tried('treadmill');
            };
            this.view.add(mill.view);
            this.treadmills.push(mill);
            this.stations.push({ id: 'treadmill', at: new THREE.Vector3(marker.x, marker.y, marker.z - 2), tried: false });
        }
        for (const { def } of level.pools) {
            const id = def.kind === 'water' ? 'water' : 'lava';
            if (this.stations.some(station => station.id === id)) continue;
            // (Lava: the guide goes to its near side; water, into it.)
            this.stations.push({ id, at: new THREE.Vector3(id === 'lava' ? def.x - def.w / 2 - 1 : def.x, 0, def.z), tried: false });
        }
        // (What the guide goes round: anything too tall to step over, and the lava and poison.)
        const blocking: Rect[] = level.boxes.filter(box => box.max[1] - Math.max(0, box.min[1]) > 0.4 && box.min[1] < 2)
            .map(box => ({ x0: box.min[0], x1: box.max[0], z0: box.min[2], z1: box.max[2] }));
        for (const { def } of lava()) blocking.push({ x0: def.x - def.w / 2, x1: def.x + def.w / 2, z0: def.z - def.d / 2, z1: def.z + def.d / 2 });
        // (The level's outer walls (as long as the ground) don't count: the guide never crosses them.)
        const size = level.level.ground.size;
        this.obstacles = merged(blocking.filter(r => Math.max(r.x1 - r.x0, r.z1 - r.z0) < size * 0.6), 0.3);
    }

    /** A station's pad: a glowing disc, a ring, a beam; the wing stand shows the next pair over it, the fly pad an arrow. */
    private pad(marker: LevelMarker, color: string, id: StationId): Pad {
        const view = new THREE.Group();
        view.position.set(marker.x, marker.y, marker.z);
        const { radius, height } = SHOWCASE.pad;
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius + 0.1, height, 32),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.6 }));
        disc.position.y = height / 2;
        disc.receiveShadow = true;
        view.add(disc);
        const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.22, radius - 0.08, 40).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: '#ffffff' }));
        ring.position.y = height + 0.005;
        view.add(ring);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius * 0.8, 3, 24, 1, true),
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
        beam.position.y = 1.5;
        beam.name = 'beam';
        view.add(beam);
        const pad: Pad = { marker, view, on: false };
        if (id === 'fly') {
            const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.8, 4), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, flatShading: true }));
            arrow.position.y = 2.4;
            view.add(arrow);
            pad.spin = arrow;
        } else {
            pad.spin = new THREE.Group();
            pad.spin.position.y = 2.4;
            view.add(pad.spin);
            this.showNextPair(pad);
        }
        this.view.add(view);
        this.stations.push({ id, at: new THREE.Vector3(marker.x, marker.y, marker.z), tried: false });
        return pad;
    }

    /** The wing stand's display: the pair the next step gives (none: the last one's on, the next step takes it off). */
    private showNextPair(pad: Pad): void {
        const holder = pad.spin;
        if (!holder) return;
        holder.clear();
        const next = WINGS.designs[this.wingIndex + 1];
        if (!next) return;
        void this.wings.pair(next.id).then(pair => {
            if (this.disposed || WINGS.designs[this.wingIndex + 1] !== next) return;
            pair.scale.setScalar(0.75);
            pair.userData.pivots.forEach((pivot, i) => { pivot.rotation.y = i ? -0.3 : 0.3; });
            holder.clear();
            holder.add(pair);
        }).catch(this.host.report);
    }

    /** The prompt line (the HUD's): reps on the treadmill, the flight's time. */
    public get prompt(): string { return this.textPrompt; }
    /** Running on a treadmill (the game draws the character at `treadSpot`, running in place). */
    public get treading(): Treadmill | undefined { return this.treadmills.find(mill => mill.running); }
    public get isFlying(): boolean { return this.flying > 0; }
    /** A shark's jaws have shut on the player (hide them). */
    public get swallowed(): boolean { return [...this.sharks.values()].some(sharks => sharks.swallowed); }

    /**
     * Each fixed step, instead of the controller's step when it returns true (on a treadmill, flying). `direction`: the
     * move input (as given to controller.step), `heading`: the camera's.
     */
    public stepInstead(delta: number, direction: THREE.Vector2, heading: number): boolean {
        const controller = this.host.controller;
        if (this.flying > 0) {
            this.flying -= delta;
            this.flown += delta;
            const climbing = controller.holdingJump && controller.position.y < SHOWCASE.fly.ceiling;
            controller.fly(delta, direction, heading, climbing ? 1 : -SHOWCASE.fly.sink, SHOWCASE.fly.speed);
            // (Gliding down onto something (or the ground): landed, the flight's over.)
            const landed = !climbing && this.flown > 0.4 && this.supportUnder(controller.position);
            if (this.flying <= 0 || landed) this.land(landed);
            else return true;
        }
        const stick = direction.length();
        for (const mill of this.treadmills) if (mill.fixedUpdate(delta, controller, stick)) return true;
        return false;
    }

    /** Something to stand on just under (or at) the feet. */
    private supportUnder(p: THREE.Vector3): boolean {
        if (p.y <= 0.02) return true;
        return this.host.physics.statics.some(box => p.x >= box.min.x && p.x <= box.max.x && p.z >= box.min.z && p.z <= box.max.z
            && box.max.y <= p.y + 0.02 && box.max.y >= p.y - 0.2);
    }

    /** The flight ends: physics again from here (in the air: a fall). */
    private land(landed: boolean): void {
        this.flying = 0;
        this.textPrompt = '';
        const controller = this.host.controller;
        controller.teleport(controller.position.clone(), controller.heading);
        this.host.status(landed ? 'Landed!' : 'Flight over: falling!');
    }

    /** Each fixed step, after the controller's: the pools, the pads, the pickups, the safe spot. */
    public fixedUpdate(delta: number): void {
        const { controller, level } = this.host;
        const p = controller.position;
        // (Water, shark water: slower while wading.)
        const wading = !this.flying && !!level.poolAt(p.x, p.y, p.z, 0, ['water', 'shark']);
        if (wading) { controller.speedModifiers.set('water', SHOWCASE.water.slow); this.tried('water'); }
        else controller.speedModifiers.delete('water');
        // (Into the water: a splash.)
        if (wading && !this.wading) this.host.sound('splash-small', 0.95 + Math.random() * 0.1, 0.8);
        this.wading = wading;
        // (Lava, poison: back to safe ground at once. Shark water: when its shark gets them (SharkPool.hunt: a moment's
        // grace, then it charges; out of the water first and it gives up).)
        const inside = !this.host.dying?.() && !this.flying && controller.mode !== 'hang' && p.y < 0.1
            ? level.poolAt(p.x, p.y, p.z, -SHOWCASE.lava.inside, DEADLY_POOLS) : undefined;
        let caught = false;
        for (const [pool, sharks] of this.sharks) caught = sharks.hunt(inside === pool ? p : undefined, delta) || caught;
        const deadly = inside && (inside.kind !== 'shark' || caught) ? inside : undefined;
        if (deadly) {
            const cause = deadly.kind === 'poison' || deadly.kind === 'shark' ? deadly.kind : 'lava';
            // (Shark water: a shark comes up under them.)
            if (cause === 'shark') this.sharks.get(deadly)?.attack(p);
            this.host.sound('click');
            if (!this.safe.known) this.host.home();
            else if (this.host.dropIn) this.host.dropIn(this.safe.position, this.safe.heading, cause);
            else this.safe.restore();
            this.host.status(cause === 'shark' ? 'Shark attack! Back to safe ground.' : cause === 'poison' ? 'Toxic! Back to safe ground.' : 'Too hot! Back to safe ground.');
        } else this.safe.update();
        // (On a stone standing in the lava: tried.)
        if (controller.grounded && p.y > 0.2 && level.poolAt(p.x, 0, p.z, 0, DEADLY_POOLS)) this.tried('lava');
        for (const pad of this.wingPads) if (this.entered(pad)) this.nextWings(pad);
        for (const pad of this.flyPads) if (this.entered(pad)) this.takeOff();
        this.collect(delta);
        // (Air jumps: the wings beat.)
        if (controller.airJumps > this.airJumps) this.wings.flap();
        this.airJumps = controller.airJumps;
    }

    /** Stepped onto the pad (just now). */
    private entered(pad: Pad): boolean {
        const p = this.host.controller.position;
        const on = this.host.controller.grounded && Math.hypot(p.x - pad.marker.x, p.z - pad.marker.z) < SHOWCASE.pad.radius
            && Math.abs(p.y - pad.marker.y) < 0.4;
        const entered = on && !pad.on;
        pad.on = on;
        return entered;
    }

    /** The next pair (after the last: off). */
    private nextWings(pad: Pad): void {
        this.wingIndex = this.wingIndex + 1 >= WINGS.designs.length ? -1 : this.wingIndex + 1;
        const design = WINGS.designs[this.wingIndex];
        this.applyWings();
        this.host.sound(design ? 'reward' : 'click');
        this.host.status(design ? `${design.label}: ${design.jumps} jumps! Try the perches.` : 'Wings off.');
        if (design) this.tried('wings');
        for (const stand of this.wingPads) this.showNextPair(stand);
        void pad;
    }

    /** The wings worn into the controller (and on the character: again after a rebuild). */
    public applyWings(): void {
        const design = WINGS.designs[this.wingIndex];
        this.wings.wear(design?.id, this.host.character());
        wingJumps(this.host.controller, design, this.host.baseJumps());
    }

    private takeOff(): void {
        this.flying = SHOWCASE.fly.seconds;
        this.flown = 0;
        this.host.sound('jump');
        this.host.status('Flying! Hold JUMP to climb, let go to glide.');
        this.tried('fly');
    }

    private collect(delta: number): void {
        const p = this.host.controller.position;
        this.host.level.pickups.forEach((entry, i) => {
            if (entry.collected) {
                const left = (this.pickupBack.get(i) ?? 0) - delta;
                this.pickupBack.set(i, left);
                if (left <= 0) { entry.collected = false; entry.pickup.view.visible = true; }
                return;
            }
            // (Props (cash stacks, gold piles) are scenery.)
            if (ECONOMY_MODELS[entry.model].kind === 'prop') return;
            const at = entry.pickup.view.position;
            if (Math.hypot(p.x - at.x, p.z - at.z) > SHOWCASE.pickup.reach || p.y < at.y - 1.2 || p.y > at.y + 1.2) return;
            entry.collected = true;
            entry.pickup.view.visible = false;
            this.pickupBack.set(i, SHOWCASE.pickup.back);
            const count = (this.collected.get(entry.model) ?? 0) + 1;
            this.collected.set(entry.model, count);
            const total = [...this.collected.values()].reduce((sum, n) => sum + n, 0);
            this.host.sound(pickupSound(entry.model), 0.94 + Math.random() * 0.12);
            this.host.status(`${ECONOMY_MODELS[entry.model].label}! ×${count} (${total} collected)`);
        });
    }

    private tried(id: StationId): void {
        for (const station of this.stations) if (station.id === id) station.tried = true;
    }

    /** Each frame: the wings, the pads, the belt, the prompt, the guide. `at`: where the player's drawn. */
    public update(delta: number, at: THREE.Vector3): void {
        this.time += delta;
        // (A new character (a rebuild) wears the pair again; the play options changed (debug): the jumps kept.)
        this.applyWings();
        this.wings.flutter = this.fx.wingFlutter;
        this.wings.flapping = this.fx.wingFlap;
        this.wings.update(delta, this.flying > 0);
        for (const pad of [...this.wingPads, ...this.flyPads]) {
            const beam = pad.view.getObjectByName('beam');
            if (beam) beam.visible = this.fx.pads;
            if (pad.spin && this.fx.pads) {
                pad.spin.rotation.y += delta * 1.2;
                pad.spin.position.y = 2.4 + Math.sin(this.time * 2 + pad.marker.x) * 0.1;
            }
        }
        for (const mill of this.treadmills) { mill.animated = this.fx.belt; mill.update(delta); }
        for (const sharks of this.sharks.values()) sharks.update(delta);
        for (const { mesh } of this.host.level.pools) (mesh.userData.setMoving as (on: boolean) => void)(this.fx.poolMotion);
        const mill = this.treading;
        this.textPrompt = this.flying > 0 ? `FLYING ${Math.ceil(this.flying)}s: HOLD JUMP TO CLIMB`
            : mill ? `REPS ${mill.reps}: MOVE TO STEP OFF` : '';
        // (The guide: to the nearest station not tried yet.)
        this.guide.enabled = this.fx.guide;
        let goal: THREE.Vector3 | undefined, nearest = Infinity;
        if (!mill && !this.flying) for (const station of this.stations) {
            if (station.tried) continue;
            const d = station.at.distanceTo(at);
            if (d < nearest) { nearest = d; goal = station.at; }
        }
        // (There already: no arrows.)
        this.guide.set(at, goal && nearest > 2 ? goal : undefined, this.obstacles);
        this.guide.update(delta);
    }

    /** Respawned, knocked out, a menu: off the treadmill, out of the air. */
    public interrupt(): void {
        for (const mill of this.treadmills) mill.stepOff(this.host.controller);
        if (this.flying > 0) { this.flying = 0; this.textPrompt = ''; }
        this.safe.reset();
    }

    public dispose(): void {
        this.disposed = true;
        this.host.controller.speedModifiers.delete('water');
        this.wings.dispose();
        this.guide.dispose();
        for (const mill of this.treadmills) mill.dispose();
        for (const sharks of this.sharks.values()) sharks.dispose();
        this.view.removeFromParent();
        this.view.traverse(o => {
            if (!(o instanceof THREE.Mesh)) return;
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
        });
    }
}
