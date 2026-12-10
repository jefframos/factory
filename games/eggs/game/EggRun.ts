// EggRun.ts: the Egg Run game type's catch. Nests down the lane, each with an egg sitting in it whose shell already
// shows its look and size (the rules roll it when it appears: Sanctuary.previewCatch; deeper in a biome, better). Walk
// up and it's picked up on its own (each biome's three nests get better further in: the last is up a flight of steps to
// jump, where no guardian can reach; a new biome's first eggs are luckier still), hugged in both arms (the character package's hold rig, as its gym's giant egg; a
// giant or colossal one slows you right down), and carry it home into the pen, through its gate: it's settled as the egg you saw (settleCatch with the preset) and hops into its pen through Launch's hatch.
// Each biome has a guardian, a big one of its animals outlined in red (it's the bad one): it patrols its nests, sees you ("!"), chases, and gives up when
// you leave its biome or after a few seconds, so there's always a way out. Touched: caught, the egg goes back in its
// nest and you're back at the hub. The meadow's guardian sleeps until the first eggs are home (the preset's wakeAfter).
// The tunings that are being tested (egg-plan) come from a RunPreset: the gentle first chase (once per save: the pickup
// of the meadow's middle egg wakes its guardian, slower and slower to react), power paid at delivery (a normal or heavy
// egg, a chase escaped, a new species, the first escape), the chase's length; and (phase2b) two more nests a biome, the
// super egg at each biome's far end (huge, glowing, a beam over it, the biome's best; taking it enrages the guardian),
// the first chase's guardian kept away at the far end, and the deer's charge and the tiger's pounce (telegraphed on the
// ground, committed before they go: a sidestep beats them). The made-up players take ordinary eggs too (takeForFake).

import * as THREE from 'three';
import type { CharacterInstance } from '../../character/packs/types';
import type { Incubating, Refusal, Sanctuary } from '../simulator/domain/Sanctuary';
import type { Resolved } from '../simulator/domain/resolve';
import type { Creature } from '../simulator/domain/Sanctuary';
import { createAnimal, disposeEgg, eggMesh, type AnimalView } from './world/Animals';
import { eggDesignFor } from './world/EggDesign';
import { gltfLoader } from './world/gltf';
import crownUrl from '../../character/packs/block/assets/hats/Crown.glb?url';
import binUrl from '../assets/models/bin.glb?url';
import type { BiomeStrip, World } from './world/World';
import { detour } from './world/Detour';
import { disposeLabel, worldLabel } from './world/WorldLabel';
import { EGGS_FX, HUB, RUN, planFor, stepsFor, type GuardianAbility } from './EggsConfig';
import { carryFor, deliveryPower, incubateSeconds, superEggFor, type RunPreset } from '../simulator/variants/eggrunPresets';

export interface EggRunHost {
    /** The player's feet. */
    player(): THREE.Vector3;
    /** The character now (the wardrobe can swap it). */
    character(): CharacterInstance | undefined;
    refused(reason: Refusal): void;
    grabbed(rolled: Resolved, isSuper: boolean): void;
    /** A guardian touched the player, or they stepped into lava: send them home (`biome`: where; `carrying`: an egg went
     *  back to its nest). */
    caught(biome: string, carrying: boolean, by: 'guardian' | 'lava'): void;
    /** Safe while learning (the preset's safeStart): a guardian reached the player and gave up, or lava: the player's put
     *  back at `back` (the ground beside it); the egg stays in their arms. */
    spared(biome: string, by: 'guardian' | 'lava', back?: THREE.Vector3): void;
    /** A super egg was lost (caught or lava): `power` paid anyway, for trying. */
    consoled?(power: number): void;
    /** An egg came home: it leaves the player's hands at `at`; `power` was paid for it (the preset's rewards). `creature`:
     *  settled, to hatch now; undefined: set down to hatch on a timer (the preset's `incubate`; `hatch` comes later). */
    delivered(creature: Creature | undefined, isNew: boolean, egg: THREE.Group, at: THREE.Vector3, run: DeliveryInfo): void;
    /** A waiting egg is ready and the player came to it: hatch it now, where it stands (`at`). */
    hatch(creature: Creature, isNew: boolean, egg: THREE.Group, at: THREE.Vector3, isSuper: boolean): void;
    /** A guardian saw the player. */
    spotted(): void;
    /** A guardian began chasing (`intro`: the gentle first chase; `rage`: after its super egg); and it ended (`escape`:
     *  gave up, not a catch). */
    chase(biome: string, phase: 'start' | 'escape', intro: boolean, rage: boolean): void;
    /** The egg in the arms was thrown away at the bin (back in its nest). */
    discarded(rolled: Resolved): void;
    /** A guardian used its ability (the deer's charge, the tiger's pounce): its windup began. */
    ability(biome: string, kind: GuardianAbility['kind']): void;
    /** Picking up is allowed now (not mid-hatch, no panel open). */
    canGrab(): boolean;
    /** A guardian's model is made (hidden till its biome opens): get it ready to draw (shaders, textures) now. */
    prepare(root: THREE.Object3D): Promise<void>;
}

/** What a delivery was (for the rewards, the reveal and the metrics). */
export interface DeliveryInfo { biome: string; level: number; size: Resolved['size']; heavy: boolean; escaped: boolean; power: number; firstEscape: boolean; seconds: number; super: boolean }

interface Nest {
    strip: BiomeStrip;
    at: THREE.Vector3;
    quality: number;
    /** 0 plain, 1 better, 2 the top one, 3 the super egg's (RUN.nests). */
    level: number;
    /** The gentle first chase's nest (the meadow's), the super egg's. */
    introSpot: boolean;
    isSuper: boolean;
    /** The super egg's beam of light and sparkles (shown while it holds its egg). */
    beam?: THREE.Group;
    /** Rolled while its biome was new to the player (re-rolled once it isn't). */
    fresh: boolean;
    view: THREE.Group;
    egg?: THREE.Group;
    rolled?: Resolved;
    /** Rolled as the guaranteed first animal / for the first chase (never heavy) / with this gear tier (re-rolled when
     *  those change). */
    first: boolean;
    intro: boolean;
    /** Tests only (?dev): the next egg here is this size (a fixture), until one is picked up. */
    force?: Resolved['size'];
    tier: number;
    refill: number;
    bob: number;
}

type GuardianState = 'sleep' | 'patrol' | 'alert' | 'chase' | 'back';

interface Guardian {
    strip: BiomeStrip;
    view?: AnimalView;
    loading: boolean;
    state: GuardianState;
    position: THREE.Vector3;
    heading: number;
    route: THREE.Vector3[];
    stop: number;
    wait: number;
    clock: number;
    rest: number;
    clip: string;
    /** This chase is the gentle first one; this one is after its super egg (faster, longer). */
    intro: boolean;
    rage: boolean;
    /** Its ability (RUN.abilities) now: winding up, going, recovering; and seconds till it may use it again. */
    ability?: { spec: GuardianAbility; phase: 'windup' | 'go' | 'recover'; t: number; from: THREE.Vector3; to: THREE.Vector3 };
    cooldown: number;
    /** The ability's warning on the ground (an arrow, a circle; its fill grows through the windup). */
    tele?: THREE.Group;
    teleFill?: THREE.Object3D;
    outlines: THREE.Object3D[];
    mark: THREE.Sprite;
    zzz: THREE.Sprite;
}

/** An egg home, waiting to hatch (the preset's `incubate`): on its spot in the pen, under its countdown. */
interface Waiting {
    id: string; egg: THREE.Group; slot: number; spot: THREE.Vector3; nest: THREE.Mesh; isSuper: boolean;
    /** The hop from the arms to the spot (0..1) and where it began. */
    hop: number; from: THREE.Vector3;
    /** The countdown: the ring, its canvas, its whole time (s) and what's drawn now. */
    ring: THREE.Sprite; canvas: HTMLCanvasElement; total: number; drawn: string; bob: number;
    /** "Egg Ready!" over it once it's ready (in place of the countdown). */
    ready?: THREE.Sprite;
}

interface Carried {
    nest: Nest; egg: THREE.Group; rolled: Resolved; attempt: number; heavy: boolean; radius: number; scale: number; shrink: number;
    /** A guardian chased the player while carrying this one. */
    chased: boolean;
    /** Seconds since the pickup. */
    age: number;
    isSuper: boolean;
}

/** A made-up player's egg (FakePlayers): its mesh, theirs now, and its half width (m) as it sat in the nest. */
export interface FakeEgg { egg: THREE.Group; radius: number }

/** The biggest egg the arms hug as it is (the gym's giant egg); a bigger one is carried a little smaller (a super egg,
 *  a little bigger still). */
const HUG_RADIUS = 0.46, SUPER_HUG = 0.6;
/** The made-up players never take an egg within this of the player (m). */
const FAKE_KEEP_OFF = 12;
/** The guardians' red edge (m, in the world). */
const OUTLINE = { color: '#ff2a2a', width: 0.045 };

const step = new THREE.Vector3();
const held = new THREE.Vector3();

export class EggRun {
    public readonly group = new THREE.Group();
    /** The dev panel's Cheats: every biome's nests and guardians live (locked or not), and no catch or lava. */
    public readonly cheats = { openAll: false, god: false };
    /** The bin (RUN.bin): the can and its spot. */
    private readonly bin = new THREE.Group();
    private readonly nests: Nest[] = [];
    private readonly guardians: Guardian[] = [];
    private carried?: Carried;
    private readonly waiting: Waiting[] = [];
    private readonly straw = new THREE.MeshStandardMaterial({ color: RUN.levelColors[0], roughness: 1, flatShading: true });
    private readonly strawRing = new THREE.TorusGeometry(0.55, 0.16, 6, 14).rotateX(Math.PI / 2);
    private holder?: CharacterInstance;
    private rolls = 0;
    private refuseIn = 0;
    private disposed = false;
    /** The block character's Crown hat: on every super egg. */
    private crown?: THREE.Object3D;

    public constructor(private readonly world: World, private readonly sanctuary: Sanctuary, private readonly host: EggRunHost,
        private readonly report: (error: unknown) => void, private readonly preset: RunPreset) {
        this.group.name = 'EggRun';
        if (preset.superEgg) gltfLoader.loadAsync(crownUrl).then(gltf => { this.crown = gltf.scene; }).catch(report);
        this.group.add(this.bin);
        this.bin.position.set(RUN.bin.x, 0, RUN.bin.z);
        // (Its spot on the ground, red, shown while carrying.)
        const spot = new THREE.Mesh(new THREE.RingGeometry(RUN.bin.reach - 0.25, RUN.bin.reach, 40).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: '#ff4a4a', transparent: true, opacity: 0.6, depthWrite: false }));
        spot.position.y = 0.04;
        spot.name = 'BinSpot';
        spot.visible = false;
        this.bin.add(spot);
        gltfLoader.loadAsync(binUrl).then(gltf => {
            if (this.disposed) return;
            const can = gltf.scene;
            const box = new THREE.Box3().setFromObject(can);
            can.scale.setScalar(RUN.bin.height / Math.max(0.01, box.max.y - box.min.y));
            can.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
            this.bin.add(can);
            return this.host.prepare(can);
        }).catch(report);
        const ring = new THREE.TorusGeometry(0.55, 0.16, 6, 14).rotateX(Math.PI / 2);
        const straws = RUN.levelColors.map((color, level) => new THREE.MeshStandardMaterial({
            color, roughness: level === 2 ? 0.35 : 1, metalness: level === 2 ? 0.5 : 0, flatShading: true, emissive: level === 2 ? '#4a3000' : '#000000',
        }));
        const topStep = RUN.steps[RUN.steps.length - 1][2];
        const wanted = (n: { more?: boolean; super?: boolean }) => (!n.more || preset.extraNests) && (!n.super || preset.superEgg);
        for (const strip of world.strips) {
            // (Each biome its own layout: BIOME_PLANS.)
            const plan = planFor(strip.biome.id), foot = stepsFor(plan.side, plan.stepsShift)[0];
            for (const spec of plan.nests.filter(wanted)) {
                const { share, x, level } = spec;
                const z = strip.start + share * (strip.end - strip.start);
                // (Up the steps, or on top of the climb tower.)
                const at = new THREE.Vector3(x, spec.raised ? topStep : spec.climb ? world.topAt(x, z) : 0, z);
                const view = new THREE.Group();
                const nest = new THREE.Mesh(ring, straws[level] ?? straws[0]);
                nest.position.y = 0.1;
                nest.receiveShadow = true;
                if (spec.super) nest.scale.setScalar(1.8);
                view.add(nest);
                const beam = spec.super ? superBeam() : undefined;
                if (beam) view.add(beam);
                view.position.copy(at);
                this.group.add(view);
                this.nests.push({ strip, at, quality: share, level, introSpot: !!spec.intro, isSuper: !!spec.super, beam, fresh: false, view, first: false,
                    intro: false, tier: 0, refill: 0, bob: Math.random() * 6 });
            }
            // (Its round: beside each ground nest, the foot of the steps, nearest the hub first; it sleeps at the far end
            // (beside the super egg).)
            const route = this.nests.filter(n => n.strip === strip).map(n => n.at.y > 0
                ? new THREE.Vector3(n.at.y === topStep ? (plan.side > 0 ? foot[0] - 1.6 : foot[1] + 1.6) : n.at.x > 0 ? n.at.x - 3 : n.at.x + 3, 0, n.at.z)
                : n.at.clone().setY(0).add(new THREE.Vector3(n.at.x < 0 ? 2.2 : -2.2, 0, n.isSuper ? 1.2 : -1.6)))
                .sort((a, b) => a.z - b.z);
            const mark = textSprite('!', '#ffd23f', 1.1);
            const zzz = textSprite('Zzz', '#ffffff', 1.3);
            mark.visible = zzz.visible = false;
            this.group.add(mark, zzz);
            this.guardians.push({
                strip, loading: false, state: 'patrol', position: route[route.length - 1].clone(), heading: 0, route, stop: 0, wait: 0, clock: 0,
                rest: 0, clip: '', intro: false, rage: false, cooldown: 0, outlines: [], mark, zzz,
                ...telegraph(RUN.abilities[strip.biome.id], this.group),
            });
        }
        // (The guardians are made after the first frame (loadGuardians), not with it.)
        // (Eggs left waiting in the pen last time: back on their spots, their time still running.)
        for (const egg of sanctuary.incubating) {
            const slot = this.freeSlot();
            if (slot < 0) break;
            this.setDown(egg, this.eggFor(egg.rolled, !!egg.super), slot);
        }
    }

    // ---- eggs waiting to hatch (the preset's `incubate`) ----

    /** The first free spot in the pen for a waiting egg, or -1 (every one taken). */
    private freeSlot(): number {
        const spots = RUN.incubator.spots;
        for (let i = 0; i < spots.length; i++) if (!this.waiting.some(w => w.slot === i)) return i;
        return -1;
    }

    private spotAt(slot: number): THREE.Vector3 {
        const [inward, dz] = RUN.incubator.spots[slot];
        return new THREE.Vector3(HUB.pens.x + HUB.pens.width / 2 - inward, 0, HUB.pens.z + dz);
    }

    /** An egg's mesh, as a nest shows it (the super egg bigger). */
    private eggFor(rolled: Resolved, isSuper: boolean): THREE.Group {
        const egg = eggMesh(rolled.appearance, rolled.size, eggDesignFor(this.sanctuary.balance, rolled.species));
        if (isSuper) egg.scale.multiplyScalar(this.preset.superEgg?.scale ?? 1);
        return egg;
    }

    /** A waiting egg onto spot `slot`, on a straw nest under its countdown; hopping there from `from` (the arms), if given. */
    private setDown(egg: Incubating, mesh: THREE.Group, slot: number, from?: THREE.Vector3): void {
        const spot = this.spotAt(slot);
        const nest = new THREE.Mesh(this.strawRing, this.straw);
        nest.position.copy(spot).setY(0.1);
        nest.receiveShadow = true;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 128;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
        ring.scale.setScalar(0.95);
        if (mesh.parent !== this.group) { mesh.removeFromParent(); this.group.add(mesh); }
        mesh.position.copy(from ?? spot);
        this.group.add(nest, ring);
        const total = Math.max(1, incubateSeconds(this.preset, egg.rolled.size, !!egg.super, Infinity) * this.sanctuary.hatchScale, (egg.readyAt - Date.now()) / 1000);
        this.waiting.push({ id: egg.id, egg: mesh, slot, spot, nest, isSuper: !!egg.super, hop: from ? 0 : 1, from: (from ?? spot).clone(),
            ring, canvas, total, drawn: '', bob: Math.random() * 10 });
    }

    /** The waiting eggs: hop in, count down, shake once ready; walking up to a ready one hatches it. */
    private updateWaiting(player: THREE.Vector3, delta: number): void {
        const now = Date.now();
        let near: Waiting | undefined, nearest: number = RUN.incubator.reach;
        for (const w of this.waiting) {
            const egg = this.sanctuary.incubating.find(e => e.id === w.id);
            if (!egg) { this.removeWaiting(w); continue; }
            if (w.isSuper && !w.egg.userData.crowned && this.crown) crownEgg(w.egg, this.crown);
            w.bob += delta;
            const left = Math.max(0, (egg.readyAt - now) / 1000);
            const ready = left <= 0;
            const base = w.spot.y + 0.12;
            if (w.hop < 1) {
                w.hop = Math.min(1, w.hop + delta / RUN.incubator.hop);
                w.egg.position.lerpVectors(w.from, w.spot, w.hop);
                w.egg.position.y = THREE.MathUtils.lerp(w.from.y, base, w.hop) + Math.sin(Math.PI * w.hop) * 1.2;
            } else w.egg.position.set(w.spot.x, base, w.spot.z);
            // (Ready: a shake every second, the way an egg about to hatch does. Waiting: a slow sway.)
            const shake = ready && w.bob % 1 < 0.35;
            w.egg.rotation.set(0, Math.sin(w.bob * 0.8) * 0.2, shake ? Math.sin(w.bob * 40) * 0.16 : Math.sin(w.bob * 1.7) * 0.04);
            const height = 0.84 * w.egg.scale.x;
            w.ring.position.set(w.spot.x, base + height + 0.75, w.spot.z);
            w.ring.userData.bendBaseY = w.ring.position.y;
            // (Ready: the words, bobbing, in place of the ring.)
            w.ring.visible = !ready;
            if (ready && !w.ready) {
                w.ready = worldLabel([{ text: 'Egg', color: '#5ab8ff', size: 56 }, { text: 'Ready!', size: 72 }], 1.15);
                this.group.add(w.ready);
            }
            if (w.ready) {
                w.ready.position.set(w.spot.x, base + height + 1 + Math.abs(Math.sin(w.bob * 3)) * 0.15, w.spot.z);
                w.ready.userData.bendBaseY = w.ready.position.y;
            }
            const label = ready ? '!' : String(Math.ceil(left));
            const share = ready ? 1 : 1 - left / w.total;
            const key = `${label}|${Math.round(share * 60)}`;
            if (key !== w.drawn) { w.drawn = key; drawCountdown(w.canvas, share, label, ready); w.ring.material.map!.needsUpdate = true; }
            if (ready && w.hop >= 1) {
                const d = Math.hypot(player.x - w.spot.x, player.z - w.spot.z);
                if (d < nearest) { nearest = d; near = w; }
            }
        }
        if (near && !this.carried && this.host.canGrab()) this.hatchWaiting(near);
    }

    private hatchWaiting(w: Waiting): void {
        const egg = this.sanctuary.incubating.find(e => e.id === w.id);
        if (!egg) return;
        const isNew = !this.sanctuary.save.discovered.includes(egg.rolled.species);
        const result = this.sanctuary.hatch(w.id, Date.now());
        if (!result.ok) return;
        const mesh = w.egg;
        this.removeWaiting(w, false);
        mesh.rotation.set(0, 0, 0);
        this.host.hatch(result.value, isNew, mesh, mesh.position.clone(), w.isSuper);
    }

    /** A waiting egg's spot cleared: its nest and countdown, and its egg too unless `dropEgg` is false (it's hatching). */
    private removeWaiting(w: Waiting, dropEgg = true): void {
        const i = this.waiting.indexOf(w);
        if (i >= 0) this.waiting.splice(i, 1);
        this.group.remove(w.nest, w.ring);
        if (w.ready) disposeLabel(w.ready);
        w.ring.material.map?.dispose();
        w.ring.material.dispose();
        if (dropEgg) { w.egg.removeFromParent(); disposeEgg(w.egg); }
    }

    /** Where the next ready egg waits (the guide's goal), if one does. */
    public get readyEgg(): THREE.Vector3 | undefined {
        const now = Date.now();
        const ready = this.waiting.find(w => w.hop >= 1 && (this.sanctuary.incubating.find(e => e.id === w.id)?.readyAt ?? Infinity) <= now);
        return ready?.spot.clone();
    }

    /** Carrying an egg home. */
    public get carrying(): boolean { return !!this.carried; }
    /** A guardian has chased the egg in the arms. */
    public get chased(): boolean { return !!this.carried?.chased; }
    /** Hugging a giant or colossal egg. */
    public get heavy(): boolean { return !!this.carried?.heavy; }
    /** The player's speed now, times this (the egg's size: the preset's carry factor). */
    public get speedScale(): number { return this.carried ? carryFor(this.preset, this.carried.rolled.size, RUN.carry).speed : 1; }
    /** The player's jump height now, times this (0: no jump). */
    public get jumpScale(): number { return this.carried ? carryFor(this.preset, this.carried.rolled.size, RUN.carry).jump : 1; }

    /** The egg to label (the preset's range; none while carrying): the nearest within reach of the eye, its top. */
    public labelNear(p: THREE.Vector3): { rolled: Resolved; top: THREE.Vector3; isSuper: boolean } | undefined {
        const range = this.preset.eggLabelRange;
        if (!range || this.carried) return undefined;
        // (The nearest egg in range; a super egg is read from twice as far, and wins unless another is almost in reach.)
        let best: Nest | undefined, bestDistance = Infinity, superNest: Nest | undefined;
        for (const nest of this.nests) {
            if (!nest.egg || !nest.rolled || !nest.view.visible) continue;
            const d = Math.hypot(p.x - nest.at.x, p.y - nest.at.y, p.z - nest.at.z);
            if (nest.isSuper) { if (d < range * 2) superNest = nest; }
            else if (d < range && d < bestDistance) { best = nest; bestDistance = d; }
        }
        if (superNest && bestDistance > RUN.reach * 2) best = superNest;
        if (!best?.egg || !best.rolled) return undefined;
        const box = new THREE.Box3().setFromObject(best.egg);
        return { rolled: best.rolled, top: new THREE.Vector3(best.at.x, box.max.y + 0.5, best.at.z), isSuper: best.isSuper };
    }

    /** The arms back round the carried egg (after something else posed the hands: the climbing). */
    public rehold(): void { this.holder = undefined; }

    /** Carrying an egg, standing at the bin. */
    public atBin(p: THREE.Vector3): boolean {
        return !!this.carried && Math.hypot(p.x - RUN.bin.x, p.z - RUN.bin.z) < RUN.bin.reach;
    }

    /** At the bin, confirmed: the egg in the arms goes back in its nest, nothing paid (as caught, but no guardian). */
    public discard(): void {
        const carried = this.carried;
        if (!carried) return;
        this.returnEgg(carried);
        for (const g of this.guardians) if (g.state === 'alert' || g.state === 'chase') this.giveUp(g);
        this.host.discarded(carried.rolled);
    }

    /** Carrying a super egg. */
    public get carryingSuper(): boolean { return !!this.carried?.isSuper; }

    /** A super egg waiting in a nest of an open biome (for the guide): its nest. */
    public get superWaiting(): THREE.Vector3 | undefined {
        return this.nests.find(n => n.isSuper && n.egg && n.view.visible)?.at;
    }

    /** The nest with an egg within reach of `p`, if any (and nothing carried). */
    public nestNear(p: THREE.Vector3): THREE.Vector3 | undefined {
        if (this.carried) return undefined;
        return this.reachable(p)?.at;
    }

    /** Where the guide sends the player for an egg: the first nest of this biome with one in it. */
    public nestIn(biome: string): THREE.Vector3 | undefined {
        // (The easiest: a plain nest (lowest level), nearest the way in; never the super egg's.)
        return this.nests.filter(n => n.strip.biome.id === biome && n.egg && !n.isSuper)
            .sort((a, b) => a.level - b.level || a.at.z - b.at.z)[0]?.at;
    }

    /** The gentle first chase is next: the meadow's guardian is awake and the player hasn't escaped it yet. */
    public get introPending(): boolean {
        const s = this.sanctuary.save;
        return !!this.preset.tutorialChase && !s.run?.chaseIntro && s.catches >= this.preset.wakeAfter;
    }

    /** The first chase's nest (the meadow's middle one), while it holds an egg. */
    public get introNest(): THREE.Vector3 | undefined {
        const nest = this.nests.find(n => n.strip === this.world.strips[0] && n.introSpot);
        return nest?.egg ? nest.at : undefined;
    }

    /** Where a carried egg goes: into the pen, through its gate. */
    public get homeSpot(): THREE.Vector3 { return this.world.penGate; }

    /** Walking into a nest picks its egg up (a refusal, the bag full, said once every few seconds). */
    private grab(nest: Nest): void {
        if (!nest.egg || !nest.rolled || this.refuseIn > 0) return;
        const begun = this.sanctuary.beginCatch();
        if (!begun.ok) { this.refuseIn = 3; this.host.refused(begun.reason); return; }
        const egg = nest.egg;
        const heavy = nest.rolled.size === 'giant' || nest.rolled.size === 'colossal';
        const box = new THREE.Box3().setFromObject(egg);
        const radius = (box.max.x - box.min.x) / 2;
        const hug = nest.isSuper ? SUPER_HUG : HUG_RADIUS;
        this.carried = { nest, egg, rolled: nest.rolled, attempt: begun.value, heavy, radius: Math.min(radius, hug), scale: egg.scale.x,
            shrink: Math.min(1, hug / Math.max(0.01, radius)), chased: false, age: 0, isSuper: nest.isSuper };
        // (The super egg: its guardian wakes, furious, wherever it is.)
        if (nest.isSuper) {
            const g = this.guardians.find(x => x.strip === nest.strip);
            if (g?.view && g.state !== 'chase') {
                g.state = 'alert';
                g.clock = 0;
                g.rest = 0;
                g.intro = false;
                g.rage = true;
                this.host.spotted();
            } else if (g) g.rage = true;
        }
        // (The first chase: taking the meadow's middle egg wakes its guardian, gentler this once.)
        const tutorial = this.preset.tutorialChase;
        if (tutorial && !nest.isSuper && nest.intro && this.introPending) {
            const g = this.guardians.find(x => x.strip === nest.strip);
            if (g && g.view && (g.state === 'patrol' || g.state === 'back')) {
                g.state = 'alert';
                g.clock = 0;
                g.rest = 0;
                g.intro = true;
                this.host.spotted();
            }
        }
        nest.egg = undefined;
        nest.rolled = undefined;
        nest.force = undefined;
        this.holder = undefined;
        this.host.grabbed(this.carried.rolled, nest.isSuper);
    }

    public update(delta: number): void {
        const open = this.cheats.openAll ? this.world.strips.map(s => s.biome.id) : this.sanctuary.save.unlocked;
        const player = this.host.player();
        const spot = this.bin.getObjectByName('BinSpot');
        if (spot) spot.visible = !!this.carried;
        this.refuseIn = Math.max(0, this.refuseIn - delta);
        if (this.carried) this.carried.age += delta;
        this.updateWaiting(player, delta);
        for (const nest of this.nests) this.updateNest(nest, open.includes(nest.strip.biome.id), delta);
        if (!this.carried && this.host.canGrab()) {
            const nest = this.reachable(player);
            if (nest) this.grab(nest);
        }
        for (const guardian of this.guardians) this.updateGuardian(guardian, open.includes(guardian.strip.biome.id), player, delta);
        // (The last spot on the ground well clear of any lava: where lava puts a learner back.)
        if (player.y <= 0.35 && !this.world.inLava(player, -0.9)) this.lastSafe.copy(player);
        // (Into a lava pool: home, as caught; the egg back in its nest. Safe while learning: back on the ground beside it.)
        if (this.world.inLava(player) && !this.cheats.god) {
            // (The lava gap before a biome counts as that biome's: crossing into a new one is part of learning it.)
            const strip = this.world.stripAt(player.z), ahead = this.world.stripAt(player.z + RUN.gap.depth + 0.5);
            if (this.safeIn(strip) || this.safeIn(ahead)) {
                this.host.spared(strip.biome.id, 'lava', this.lastSafe.clone());
                return;
            }
            const carried = this.carried;
            this.console(carried);
            if (carried) this.returnEgg(carried);
            for (const g of this.guardians) if (g.state === 'alert' || g.state === 'chase') this.giveUp(g);
            this.host.caught(this.world.stripAt(player.z).biome.id, !!carried, 'lava');
        }
    }

    /** After the character's update (its arms posed): the egg to its hands; home, it's delivered. */
    public sync(): void {
        this.updateCarry(this.host.player());
    }

    private reachable(p: THREE.Vector3): Nest | undefined {
        let best: Nest | undefined, bestDistance: number = RUN.reach;
        for (const nest of this.nests) {
            if (!nest.egg) continue;
            const d = Math.hypot(p.x - nest.at.x, p.z - nest.at.z);
            // (Up on its steps: only from up there.)
            if (d < bestDistance && Math.abs(p.y - nest.at.y) < 1) { best = nest; bestDistance = d; }
        }
        return best;
    }

    // ---- nests ----

    private updateNest(nest: Nest, open: boolean, delta: number): void {
        nest.view.visible = open;
        if (nest.beam) nest.beam.visible = open && !!nest.egg && EGGS_FX.superBeam;
        if (!open) return;
        if (nest.isSuper) { this.updateSuper(nest, delta); return; }
        const s = this.sanctuary.save;
        // (Before the first catch, the meadow's first nest holds the guaranteed first animal; luck changes with the
        // gear: an egg not yet taken is rolled again.)
        const firstNest = nest === this.nests[0];
        const wantFirst = firstNest && s.catches === 0;
        const wantIntro = nest.strip === this.world.strips[0] && nest.introSpot && !!this.preset.tutorialChase && !s.run?.chaseIntro;
        const fresh = !s.discovered.some(id => this.sanctuary.species(id)?.biome === nest.strip.biome.id);
        if (nest.egg && (nest.first !== wantFirst || nest.intro !== wantIntro || nest.tier !== s.gearTier || nest.fresh !== fresh)) this.clearEgg(nest);
        if (!nest.egg) {
            if (nest.refill > 0) { nest.refill -= delta; return; }
            if (this.carried?.nest === nest) return;
            nest.first = wantFirst;
            nest.intro = wantIntro;
            nest.tier = s.gearTier;
            nest.fresh = fresh;
            const bonus = (RUN.levelBoost[nest.level] ?? 0) + (fresh ? RUN.newBiomeBoost : 0);
            const salt = () => s.catches * 977 + this.nests.indexOf(nest) * 131 + ++this.rolls;
            nest.rolled = this.sanctuary.previewCatch(nest.strip.biome.id, nest.quality, salt(), wantFirst, bonus);
            // (No two eggs alike showing in one biome (same species and look: the same egg twice): rolled again, up to
            // 12 times. What shows is still what you get.)
            const alike = (r: Resolved) => this.nests.some(n => n !== nest && !n.isSuper && n.strip === nest.strip && n.rolled?.species === r.species && n.rolled.appearance === r.appearance);
            for (let i = 0; i < 12 && !wantFirst && alike(nest.rolled); i++) nest.rolled = this.sanctuary.previewCatch(nest.strip.biome.id, nest.quality, salt(), false, bonus);
            // (The first chase's egg is never a heavy one: decided before it shows, nothing swapped in sight.)
            if (wantIntro && (nest.rolled.size === 'giant' || nest.rolled.size === 'colossal')) nest.rolled = { ...nest.rolled, size: 'normal' };
            if (nest.force) nest.rolled = { ...nest.rolled, size: nest.force };
            nest.egg = eggMesh(nest.rolled.appearance, nest.rolled.size, eggDesignFor(this.sanctuary.balance, nest.rolled.species));
            nest.egg.position.y = 0.12;
            nest.view.add(nest.egg);
        }
        nest.bob += delta;
        nest.egg.rotation.y = Math.sin(nest.bob * 1.3) * 0.25;
        nest.egg.rotation.z = Math.sin(nest.bob * 2.1) * 0.05;
    }

    /**
     * The super egg's nest: empty until `after` eggs are home and the gentle first chase is over, then the biome's best
     * (superEggFor), huge, turning slowly over its beam, sparkles circling it. Back `refill` s after one is taken home.
     */
    private updateSuper(nest: Nest, delta: number): void {
        const spec = this.preset.superEgg!;
        const s = this.sanctuary.save;
        const ready = s.catches >= spec.after && (!this.preset.tutorialChase || !!s.run?.chaseIntro);
        if (!nest.egg) {
            if (!ready || this.carried?.nest === nest) return;
            if (nest.refill > 0) { nest.refill -= delta; return; }
            nest.rolled = superEggFor(this.sanctuary.balance, nest.strip.biome.id, s.catches * 977 + this.nests.indexOf(nest) * 131 + ++this.rolls);
            nest.egg = eggMesh(nest.rolled.appearance, nest.rolled.size, eggDesignFor(this.sanctuary.balance, nest.rolled.species));
            nest.egg.scale.multiplyScalar(spec.scale);
            nest.egg.position.y = 0.15;
            nest.view.add(nest.egg);
        }
        if (!nest.egg.userData.crowned && this.crown) crownEgg(nest.egg, this.crown);
        nest.bob += delta;
        nest.egg.rotation.y = nest.bob * 0.6;
        nest.egg.position.y = 0.15 + Math.sin(nest.bob * 1.8) * 0.06;
        const beam = nest.beam;
        if (beam?.visible) {
            const sparkles = beam.getObjectByName('SuperSparkles');
            if (sparkles) { sparkles.rotation.y = nest.bob * 1.4; sparkles.position.y = 1.2 + Math.sin(nest.bob * 1.1) * 0.3; }
            const glow = beam.getObjectByName('SuperGlow') as THREE.Mesh | undefined;
            if (glow) (glow.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(nest.bob * 3) * 0.04;
        }
    }

    private clearEgg(nest: Nest): void {
        if (!nest.egg) return;
        nest.view.remove(nest.egg);
        disposeEgg(nest.egg);
        nest.egg = undefined;
        nest.rolled = undefined;
    }

    // ---- carrying ----

    private updateCarry(player: THREE.Vector3): void {
        const carried = this.carried;
        if (!carried) return;
        const character = this.host.character();
        if (character && character !== this.holder) {
            this.holder = character;
            // (The hands reach from the egg in the nest, its middle, into the hug.)
            const from = new THREE.Box3().setFromObject(carried.egg).getCenter(new THREE.Vector3());
            character.setHold({ kind: 'two-hand', radius: carried.radius }, from);
            if (carried.egg.parent !== this.group) {
                carried.egg.removeFromParent();
                carried.egg.scale.setScalar(carried.scale * carried.shrink);
                this.group.add(carried.egg);
            }
        }
        // (The hold point is the egg's middle; the egg's own origin is at its bottom: 0.42 of its unit height below.)
        const height = 0.84 * carried.egg.scale.x;
        if (character?.holdPoint(held)) carried.egg.position.copy(held).setY(held.y - height / 2);
        else carried.egg.position.copy(player).setY(1);
        if (character) carried.egg.quaternion.copy(character.root.quaternion);
        // (Home: carried into the pen.)
        if (this.world.inPen(player)) this.deliver(carried, player);
    }

    private deliver(carried: Carried, player: THREE.Vector3): void {
        this.carried = undefined;
        this.holder?.setHold({ kind: 'none' });
        this.holder = undefined;
        carried.nest.refill = carried.isSuper ? this.preset.superEgg?.refill ?? RUN.refill : RUN.refill;
        const known = new Set(this.sanctuary.save.discovered);
        // (Escaped: a guardian chased this egg and it's home. The very first escape pays once, and ends the gentle chase.)
        const escaped = carried.chased;
        const firstEscape = escaped && !!this.preset.tutorialChase && !this.sanctuary.save.run?.chaseIntro;
        // (On a timer (the preset's `incubate`): set down on a free spot to hatch later; every spot taken, or no timer: now.)
        const biome = carried.nest.strip.biome.id;
        const seconds = incubateSeconds(this.preset, carried.rolled.size, carried.isSuper, this.sanctuary.save.catches) * this.sanctuary.hatchScale;
        const slot = seconds > 0 ? this.freeSlot() : -1;
        let creature: Creature | undefined, waiting: Incubating | undefined;
        if (slot >= 0) {
            const result = this.sanctuary.incubate(carried.attempt, biome, carried.rolled, Date.now() + seconds * 1000, carried.isSuper);
            if (!result.ok) { disposeEgg(carried.egg); carried.egg.removeFromParent(); return; }
            waiting = result.value;
        } else {
            const result = this.sanctuary.settleCatch(carried.attempt, biome, carried.nest.quality, true, carried.rolled);
            if (!result.ok) { disposeEgg(carried.egg); carried.egg.removeFromParent(); return; }
            creature = result.value;
        }
        const isNew = !known.has(carried.rolled.species);
        const power = this.sanctuary.earnPower(deliveryPower(this.preset, { heavy: carried.heavy, escaped, isNew, firstEscape, super: carried.isSuper }));
        if (firstEscape) this.sanctuary.setRunProgress({ chaseIntro: 'done' });
        for (const g of this.guardians) { g.intro = false; g.rage = false; }
        const at = carried.egg.position.clone();
        if (at.distanceTo(player) > 3) at.copy(player).setY(1);
        carried.egg.scale.setScalar(carried.scale);
        carried.egg.quaternion.identity();
        if (waiting) this.setDown(waiting, carried.egg, slot, at);
        this.host.delivered(creature, isNew, carried.egg, at, {
            biome: carried.nest.strip.biome.id, level: carried.nest.level, size: carried.rolled.size, heavy: carried.heavy, escaped, power, firstEscape, seconds: carried.age,
            super: carried.isSuper,
        });
    }

    /** The last spot on the ground clear of lava (safe while learning: lava puts the player back here). */
    private readonly lastSafe = new THREE.Vector3();

    /**
     * Safe while learning (the preset's safeStart): the first eggs, and a biome (not the first) till its first animal's
     * found; never carrying a super egg.
     */
    private safeIn(strip: BiomeStrip): boolean {
        const spec = this.preset.safeStart;
        if (!spec || this.carried?.isSuper) return false;
        const s = this.sanctuary.save;
        if (s.catches < spec.eggs) return true;
        return spec.newBiome && strip !== this.world.strips[0] && !s.discovered.some(id => this.sanctuary.species(id)?.biome === strip.biome.id);
    }

    /** A guardian reached the player: caught, or (safe while learning) it gives up and rests. */
    private touched(g: Guardian): void {
        // (The dev panel's god mode: it just gives up.)
        if (this.cheats.god) { this.giveUp(g); g.rest = 2; return; }
        if (!this.safeIn(g.strip)) { this.caught(g); return; }
        this.host.chase(g.strip.biome.id, 'escape', g.intro, g.rage);
        this.giveUp(g);
        g.rest = this.preset.safeStart!.rest;
        this.host.spared(g.strip.biome.id, 'guardian');
    }

    /** A super egg lost: the preset's consolation paid. */
    private console(carried: Carried | undefined): void {
        const power = carried?.isSuper ? this.preset.superEgg?.consolation ?? 0 : 0;
        if (power <= 0) return;
        this.host.consoled?.(this.sanctuary.earnPower(power));
    }

    /** Caught: the egg goes back in its nest, every guardian back to its round. */
    private caught(by: Guardian): void {
        const carried = this.carried;
        this.console(carried);
        if (carried) this.returnEgg(carried);
        for (const guardian of this.guardians) if (guardian.state === 'alert' || guardian.state === 'chase') this.giveUp(guardian);
        this.host.caught(by.strip.biome.id, !!carried, 'guardian');
    }

    /** The egg in the arms back in its nest, as it was; the reservation released. */
    private returnEgg(carried: Carried): void {
        this.carried = undefined;
        this.holder?.setHold({ kind: 'none' });
        this.holder = undefined;
        this.sanctuary.cancelCatch(carried.attempt);
        const nest = carried.nest;
        if (nest.egg) this.clearEgg(nest);
        carried.egg.removeFromParent();
        carried.egg.position.set(0, 0.12, 0);
        carried.egg.rotation.set(0, 0, 0);
        carried.egg.scale.setScalar(carried.scale);
        nest.view.add(carried.egg);
        nest.egg = carried.egg;
        nest.rolled = carried.rolled;
        nest.refill = 0;
    }

    // ---- guardians ----

    private updateGuardian(g: Guardian, open: boolean, player: THREE.Vector3, delta: number): void {
        const visible = open;
        if (g.view) g.view.root.visible = visible;
        g.mark.visible = g.zzz.visible = false;
        if (g.tele) g.tele.visible = false;
        if (!open || !g.view) return;
        const strip = g.strip;
        const sleeping = strip === this.world.strips[0] && this.sanctuary.save.catches < this.preset.wakeAfter && !g.rage;
        if (sleeping) g.state = 'sleep';
        else if (g.state === 'sleep') g.state = 'patrol';
        g.rest = Math.max(0, g.rest - delta);
        g.cooldown = Math.max(0, g.cooldown - delta);
        const inStrip = player.z >= strip.start - 0.2 && player.z < strip.end;
        const distance = Math.hypot(player.x - g.position.x, player.z - g.position.z);
        const sight = this.carried?.nest.strip === strip ? RUN.sightCarrying : RUN.sight;
        // (Before the gentle first chase, the meadow's guardian keeps to the far end: its round's last stops.)
        const far = strip.start + 0.75 * (strip.end - strip.start);
        const farFrom = this.keepAway(g) && g.route.some(r => r.z >= far) ? far : -Infinity;
        if (g.route[g.stop].z < farFrom) g.stop = g.route.findIndex(r => r.z >= farFrom);
        let speed = 0;
        let lift = 0;
        let target: THREE.Vector3 | undefined;
        if (g.state === 'patrol' || g.state === 'back') {
            if (inStrip && g.rest <= 0 && distance < sight) {
                g.state = 'alert';
                g.clock = 0;
                // (Until the first escape, the meadow's guardian chases gently, however it saw the player.)
                g.intro = strip === this.world.strips[0] && this.introPending && !g.rage;
                this.host.spotted();
            } else if (g.state === 'back') {
                target = g.route[g.stop];
                speed = RUN.patrolSpeed * 1.5;
                if (Math.hypot(target.x - g.position.x, target.z - g.position.z) < 0.3) g.state = 'patrol';
            } else if (g.wait > 0) g.wait -= delta;
            else {
                target = g.route[g.stop];
                speed = RUN.patrolSpeed;
                if (Math.hypot(target.x - g.position.x, target.z - g.position.z) < 0.3) {
                    do g.stop = (g.stop + 1) % g.route.length; while (g.route[g.stop].z < farFrom);
                    g.wait = 1 + Math.random() * 1.5;
                }
            }
        }
        const rage = g.rage ? this.preset.superEgg?.rage : undefined;
        if (g.state === 'alert') {
            g.clock += delta;
            g.heading = turn(g.heading, Math.atan2(player.x - g.position.x, player.z - g.position.z), delta * 8);
            const intro = g.intro ? this.preset.tutorialChase : undefined;
            if (g.clock >= (rage?.react ?? intro?.react ?? RUN.react)) {
                g.state = 'chase';
                g.clock = 0;
                if (this.carried) this.carried.chased = true;
                this.host.chase(strip.biome.id, 'start', g.intro, g.rage);
            }
        } else if (g.state === 'chase') {
            g.clock += delta;
            const intro = g.intro ? this.preset.tutorialChase : undefined;
            const chaseSpeed = (intro?.speed ?? this.preset.chaseSpeed?.[strip.biome.id] ?? RUN.chase[strip.biome.id] ?? 4) * (rage?.speed ?? 1);
            if (!inStrip || g.clock > (rage?.seconds ?? intro?.maxSeconds ?? this.preset.chaseSeconds)) {
                this.host.chase(strip.biome.id, 'escape', g.intro, g.rage);
                this.giveUp(g);
            } else if (g.ability || this.startAbility(g, player, distance, !!intro)) {
                if (this.carried) this.carried.chased = true;
                const hit = this.updateAbility(g, player, delta);
                lift = hit.lift;
                if (hit.caught) { this.touched(g); return; }
            } else {
                target = player;
                speed = chaseSpeed;
                if (this.carried) this.carried.chased = true;
                // (Up on the steps: out of reach.)
                if (distance < RUN.catchDistance && player.y < RUN.reachUp) { this.touched(g); return; }
            }
        }
        if (target && speed > 0) {
            // (Round a block or a lava pool in the way, by its nearest corner, rather than pressing against it.)
            const by = detour(g.position, target, this.world.obstacles, 0.9);
            if (by) target = by;
            step.set(target.x - g.position.x, 0, target.z - g.position.z);
            const length = step.length();
            if (length > 0.01) {
                g.position.addScaledVector(step.normalize(), Math.min(length, speed * delta));
                g.heading = turn(g.heading, Math.atan2(step.x, step.z), delta * 8);
            }
        }
        this.keepIn(g.position, strip);
        for (const outline of g.outlines) outline.visible = EGGS_FX.guardianOutline;
        const root = g.view.root;
        root.position.copy(g.position);
        root.position.y = lift;
        root.rotation.y = g.heading;
        const going = g.ability?.phase === 'go';
        const clip = going || (g.state === 'chase' && !g.ability) ? 'run' : speed > 0 ? 'walk' : g.state === 'sleep' ? 'eat' : 'idle';
        if (clip !== g.clip) { g.clip = clip; g.view.play(clip); }
        g.view.mixer.update(delta);
        // (Winding up: a shiver.)
        if (g.ability?.phase === 'windup') root.position.x += Math.sin(g.ability.t * 70) * 0.05;
        const top = g.view.height * RUN.guardianScale + 0.6;
        if (EGGS_FX.guardianMarks) {
            g.mark.visible = g.state === 'alert' || g.state === 'chase';
            g.zzz.visible = g.state === 'sleep';
            // (Signs are lowered by the world's bend from the height in userData.bendBaseY: Bend.ts.)
            g.mark.position.copy(g.position);
            g.mark.userData.bendBaseY = g.mark.position.y = top + lift + (g.state === 'alert' || g.ability?.phase === 'windup' ? Math.sin(performance.now() / 33) * 0.08 : 0);
            g.zzz.position.copy(g.position);
            g.zzz.userData.bendBaseY = g.zzz.position.y = top + Math.sin(performance.now() / 500) * 0.12;
        }
    }

    /** Never out of its biome, never through the lane's fences, never into the steps: pushed out the nearest side. */
    private keepIn(p: THREE.Vector3, strip: BiomeStrip): void {
        const half = this.world.halfAt(THREE.MathUtils.clamp(p.z, strip.start + 0.8, strip.end - 0.8)) - 1;
        p.x = THREE.MathUtils.clamp(p.x, -half, half);
        p.z = THREE.MathUtils.clamp(p.z, strip.start + 0.8, strip.end - 0.8);
        const pad = 0.9;
        for (const b of [...this.world.steps, ...this.world.lava]) {
            if (p.x <= b.x0 - pad || p.x >= b.x1 + pad || p.z <= b.z0 - pad || p.z >= b.z1 + pad) continue;
            const out = [[b.x0 - pad - p.x, 0], [b.x1 + pad - p.x, 0], [0, b.z0 - pad - p.z], [0, b.z1 + pad - p.z]]
                .sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]))[0];
            p.x += out[0];
            p.z += out[1];
        }
    }

    /** Before the gentle first chase (a preset with keepAway): the meadow's guardian keeps to the far end. */
    private keepAway(g: Guardian): boolean {
        return g.strip === this.world.strips[0] && !!this.preset.tutorialChase?.keepAway && this.introPending && g.state !== 'chase' && !g.rage;
    }

    /**
     * Starts its ability, when it has one (RUN.abilities, a preset with them, EGGS_FX.guardianAbilities), it's ready, and
     * the player is in range on the ground: the windup, its warning on the ground, where it goes decided now (no tracking
     * after). Never in the gentle first chase.
     */
    private startAbility(g: Guardian, player: THREE.Vector3, distance: number, intro: boolean): boolean {
        const spec = RUN.abilities[g.strip.biome.id];
        if (!spec || !this.preset.guardianAbilities || !EGGS_FX.guardianAbilities || intro) return false;
        if (g.cooldown > 0 || g.clock < spec.first || distance < spec.range[0] || distance > spec.range[1] || player.y >= RUN.reachUp) return false;
        const from = g.position.clone();
        let to: THREE.Vector3;
        if (spec.kind === 'charge') {
            const chase = RUN.chase[g.strip.biome.id] ?? 4;
            const length = chase * spec.speed * spec.go;
            to = from.clone().add(new THREE.Vector3(player.x - from.x, 0, player.z - from.z).normalize().multiplyScalar(length));
        } else to = new THREE.Vector3(player.x, 0, player.z);
        this.keepIn(to, g.strip);
        // (A pounce onto the steps: not this time.)
        if (spec.kind === 'pounce' && Math.hypot(to.x - player.x, to.z - player.z) > 0.6) { g.cooldown = 1; return false; }
        g.ability = { spec, phase: 'windup', t: 0, from, to };
        g.heading = Math.atan2(to.x - from.x, to.z - from.z);
        this.host.ability(g.strip.biome.id, spec.kind);
        return true;
    }

    /** Its ability, a frame on: still while winding up, then along its line (or arcing onto its circle), then a rest. */
    private updateAbility(g: Guardian, player: THREE.Vector3, delta: number): { caught: boolean; lift: number } {
        const a = g.ability!;
        const spec = a.spec;
        a.t += delta;
        let caught = false, lift = 0;
        if (a.phase === 'windup') {
            this.showTelegraph(g, Math.min(1, a.t / spec.windup));
            if (a.t >= spec.windup) { a.phase = 'go'; a.t = 0; }
        } else if (a.phase === 'go') {
            const k = Math.min(1, a.t / spec.go);
            g.position.lerpVectors(a.from, a.to, spec.kind === 'charge' ? k : k * k * (3 - 2 * k));
            if (spec.kind === 'pounce') lift = Math.sin(Math.PI * k) * 1.8;
            else this.showTelegraph(g, 1);
            const d = Math.hypot(player.x - g.position.x, player.z - g.position.z);
            // (The charge: touching on the way. The pounce: landing on the player.)
            if (player.y < RUN.reachUp && (spec.kind === 'charge' ? d < RUN.catchDistance : k >= 1 && d < spec.radius)) caught = true;
            if (k >= 1) { a.phase = 'recover'; a.t = 0; }
        } else if (a.t >= spec.recover) {
            g.ability = undefined;
            g.cooldown = spec.cooldown;
        }
        return { caught, lift };
    }

    /** The ability's warning: the deer's arrow along its line, the tiger's circle where it lands; filling up to `k`. */
    private showTelegraph(g: Guardian, k: number): void {
        const a = g.ability;
        if (!g.tele || !a) return;
        g.tele.visible = true;
        if (a.spec.kind === 'charge') {
            const length = Math.max(1, a.from.distanceTo(a.to) + 1);
            g.tele.position.set(a.from.x, 0.06, a.from.z);
            g.tele.rotation.y = Math.atan2(a.to.x - a.from.x, a.to.z - a.from.z);
            g.tele.scale.set(1, 1, length);
            g.teleFill?.scale.set(1, 1, Math.max(0.01, k));
        } else {
            g.tele.position.set(a.to.x, 0.06, a.to.z);
            g.tele.rotation.y = 0;
            g.tele.scale.setScalar(a.spec.radius);
            g.teleFill?.scale.setScalar(Math.max(0.01, k));
        }
    }

    private giveUp(g: Guardian): void {
        g.state = 'back';
        g.intro = false;
        g.rage = false;
        g.ability = undefined;
        g.rest = RUN.rest;
        g.clock = 0;
    }

    private guardianChain: Promise<void> = Promise.resolve();
    /**
     * The guardians of the open biomes and the next one, made one after another, hidden till their biome opens (so none
     * loads mid-chase); called after the first frame and again when a biome opens. Later biomes' wait till then.
     */
    public loadGuardians(): Promise<void> {
        // (With the debug cheat opening every biome: every guardian.)
        const reach = this.cheats.openAll ? Infinity : this.sanctuary.save.unlocked.length + 1;
        for (const g of this.guardians) {
            if (this.sanctuary.balance.biomes.findIndex(b => b.id === g.strip.biome.id) >= reach) continue;
            this.guardianChain = this.guardianChain.then(() => this.loadGuardian(g));
        }
        return this.guardianChain;
    }

    private async loadGuardian(g: Guardian): Promise<void> {
        if (g.loading) return;
        const species = this.sanctuary.species(RUN.guardians[g.strip.biome.id] ?? '')
            ?? this.sanctuary.balance.species.find(sp => sp.biome === g.strip.biome.id);
        if (!species) return;
        g.loading = true;
        try {
            const view = await createAnimal(species, 'normal', 'colossal');
            if (this.disposed) return;
            view.root.scale.multiplyScalar(RUN.guardianScale);
            view.root.traverse(o => { o.castShadow = true; });
            g.outlines = outline(view.root);
            view.root.position.copy(g.position);
            view.root.visible = false;
            this.group.add(view.root);
            await this.host.prepare(view.root);
            g.view = view;
        } catch (error) { g.loading = false; this.report(error); }
    }

    // ---- the made-up players (FakePlayers) ----

    /** Where a made-up player could fetch an egg now: ground nests of open biomes with an ordinary egg, far from the player. */
    public fakeNests(player: THREE.Vector3): THREE.Vector3[] {
        return this.nests.filter(n => this.fakeMayTake(n, player)).map(n => n.at.clone());
    }

    /** A made-up player at the nest at `at` takes its egg (if it's still there and still theirs to take): the mesh, theirs now. */
    public takeForFake(at: THREE.Vector3, player: THREE.Vector3): FakeEgg | undefined {
        const nest = this.nests.find(n => n.at.distanceToSquared(at) < 0.01);
        if (!nest?.egg || !this.fakeMayTake(nest, player)) return undefined;
        const egg = nest.egg;
        const box = new THREE.Box3().setFromObject(egg);
        nest.view.remove(egg);
        nest.egg = undefined;
        nest.rolled = undefined;
        nest.force = undefined;
        nest.refill = RUN.refill;
        return { egg, radius: (box.max.x - box.min.x) / 2 };
    }

    /** Never the super egg, the first animal, the first chase's, one up the steps or one near the player. */
    private fakeMayTake(n: Nest, player: THREE.Vector3): boolean {
        return !!n.egg && n.view.visible && !n.isSuper && !n.first && !n.intro && !n.force && n.at.y === 0
            && this.carried?.nest !== n && Math.hypot(player.x - n.at.x, player.z - n.at.z) > FAKE_KEEP_OFF;
    }

    /** Tests only (?dev): the egg in this nest becomes this size now (a fixture for the heavy-route checks). */
    public debugForceSize(biome: string, level: number, size: Resolved['size']): boolean {
        const nest = this.nests.find(n => n.strip.biome.id === biome && n.level === level);
        if (!nest || this.carried?.nest === nest) return false;
        nest.force = size;
        this.clearEgg(nest);
        nest.refill = 0;
        return true;
    }

    /** Tests only (?dev): this biome's guardian sees the player now (the ability checks). */
    public debugAlert(biome: string): boolean {
        const g = this.guardians.find(x => x.strip.biome.id === biome);
        if (!g?.view || g.state === 'chase') return false;
        g.state = 'alert';
        g.clock = 0;
        g.rest = 0;
        return true;
    }

    /** Dev and tests (read-only): every nest and guardian now. */
    public debugState() {
        return {
            nests: this.nests.map(n => ({
                biome: n.strip.biome.id, level: n.level, x: n.at.x, y: n.at.y, z: n.at.z, intro: n.intro, super: n.isSuper, crowned: !!n.egg?.userData.crowned,
                egg: n.rolled ? { species: n.rolled.species, size: n.rolled.size, appearance: n.rolled.appearance } : null,
            })),
            guardians: this.guardians.map(g => ({ biome: g.strip.biome.id, state: g.state, intro: g.intro, rage: g.rage, x: g.position.x, z: g.position.z,
                ready: !!g.view, ability: g.ability ? `${g.ability.spec.kind}:${g.ability.phase}` : null })),
            carried: this.carried ? { biome: this.carried.nest.strip.biome.id, level: this.carried.nest.level, species: this.carried.rolled.species,
                size: this.carried.rolled.size, chased: this.carried.chased, super: this.carried.isSuper } : null,
            waiting: this.waiting.map(w => ({ id: w.id, slot: w.slot, x: w.spot.x, z: w.spot.z, super: w.isSuper,
                left: Math.max(0, ((this.sanctuary.incubating.find(e => e.id === w.id)?.readyAt ?? 0) - Date.now()) / 1000) })),
        };
    }

    public dispose(): void {
        this.disposed = true;
        for (const g of this.guardians) {
            g.view?.mixer.stopAllAction();
            for (const sprite of [g.mark, g.zzz]) { sprite.material.map?.dispose(); sprite.material.dispose(); }
            g.tele?.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
        }
        for (const nest of this.nests) {
            this.clearEgg(nest);
            nest.beam?.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
        }
        if (this.carried) disposeEgg(this.carried.egg);
        for (const w of [...this.waiting]) this.removeWaiting(w);
        this.strawRing.dispose();
        this.straw.dispose();
        this.group.removeFromParent();
    }
}

/**
 * A red edge around every mesh under `root` (skinned ones too: the shell shares the skeleton): an inverted hull, the
 * back faces pushed out along the normals by OUTLINE.width in the world. Added as each mesh's child.
 */
function outline(root: THREE.Object3D): THREE.Object3D[] {
    root.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    root.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const scale = new THREE.Vector3();
    return meshes.map(mesh => {
        mesh.getWorldScale(scale);
        const width = OUTLINE.width / Math.max(0.0001, (scale.x + scale.y + scale.z) / 3);
        // (The width is a uniform: one shader for every outline.)
        const material = new THREE.MeshBasicMaterial({ color: OUTLINE.color, side: THREE.BackSide });
        material.onBeforeCompile = shader => {
            shader.uniforms.uOutline = { value: width };
            shader.vertexShader = `uniform float uOutline;\n${shader.vertexShader}`.replace('#include <begin_vertex>',
                '#include <begin_vertex>\n\ttransformed += normalize(normal) * uOutline;');
        };
        material.customProgramCacheKey = () => 'eggs-outline';
        const skinned = mesh as THREE.SkinnedMesh;
        let shell: THREE.Mesh;
        if (skinned.isSkinnedMesh) {
            const s = new THREE.SkinnedMesh(skinned.geometry, material);
            s.bind(skinned.skeleton, skinned.bindMatrix);
            shell = s;
        } else shell = new THREE.Mesh(mesh.geometry, material);
        shell.name = 'GuardianOutline';
        shell.frustumCulled = false;
        mesh.add(shell);
        return shell;
    });
}

function turn(from: number, to: number, rate: number): number {
    return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, rate);
}

/** A word over a guardian's head: bold, outlined. */
/** A waiting egg's countdown: a dark disc, a ring filling as it goes (`share`), the seconds left, green '!' once ready. */
function drawCountdown(canvas: HTMLCanvasElement, share: number, label: string, ready: boolean): void {
    const c = canvas.getContext('2d')!;
    const m = canvas.width / 2;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.beginPath();
    c.arc(m, m, 58, 0, Math.PI * 2);
    c.fillStyle = ready ? 'rgba(22, 96, 40, 0.9)' : 'rgba(23, 18, 14, 0.78)';
    c.fill();
    c.lineWidth = 11;
    c.beginPath();
    c.arc(m, m, 50, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    c.stroke();
    c.beginPath();
    c.arc(m, m, 50, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2);
    c.strokeStyle = ready ? '#6dff7a' : '#ffd23f';
    c.lineCap = 'round';
    c.stroke();
    c.font = `bold ${label.length > 1 ? 50 : 60}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 9;
    c.strokeStyle = '#17120e';
    c.strokeText(label, m, m + 4);
    c.fillStyle = '#ffffff';
    c.fillText(label, m, m + 4);
}

function textSprite(text: string, color: string, height: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const context = canvas.getContext('2d')!;
    context.font = 'bold 96px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 14;
    context.strokeStyle = '#17120e';
    context.strokeText(text, 128, 68);
    context.fillStyle = color;
    context.fillText(text, 128, 68);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false, transparent: true }));
    sprite.scale.set(height * 2, height, 1);
    return sprite;
}

/** A guardian ability's warning on the ground, flat, red, see-through (hidden till used): the outline and its fill. */
function telegraph(spec: GuardianAbility | undefined, parent: THREE.Object3D): { tele?: THREE.Group; teleFill?: THREE.Object3D } {
    if (!spec) return {};
    const tele = new THREE.Group();
    tele.name = 'GuardianTelegraph';
    const material = (opacity: number) => new THREE.MeshBasicMaterial({ color: OUTLINE.color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
    let shape: THREE.BufferGeometry, fill: THREE.Mesh;
    if (spec.kind === 'charge') {
        // (An arrow 1 m long down +z from its origin, as wide as the deer: scaled to the charge's length.)
        const arrow = new THREE.Shape();
        arrow.moveTo(-0.55, 0).lineTo(0.55, 0).lineTo(0.55, 0.72).lineTo(0.95, 0.72).lineTo(0, 1).lineTo(-0.95, 0.72).lineTo(-0.55, 0.72).closePath();
        shape = new THREE.ShapeGeometry(arrow).rotateX(Math.PI / 2);
        fill = new THREE.Mesh(shape.clone(), material(0.5));
    } else {
        shape = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
        fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), material(0.45));
    }
    const edge = new THREE.Mesh(shape, material(spec.kind === 'charge' ? 0.22 : 0.85));
    for (const mesh of [edge, fill]) { mesh.renderOrder = 2; tele.add(mesh); }
    fill.position.y = 0.01;
    tele.visible = false;
    parent.add(tele);
    return { tele, teleFill: fill };
}

/** The super egg's beam of light (seen from the hub, down the lane) and the sparkles circling the egg. */
function superBeam(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'SuperBeam';
    // (Soft gold, not white: added light on a bright sky turns white, so it's blended normally, see-through.)
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.65, 16, 14, 8, true), new THREE.MeshBasicMaterial({
        color: '#ffc93c', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide,
    }));
    glow.name = 'SuperGlow';
    glow.position.y = 8;
    group.add(glow);
    const sparkles = new THREE.Group();
    sparkles.name = 'SuperSparkles';
    const gem = new THREE.OctahedronGeometry(0.13);
    const shine = new THREE.MeshBasicMaterial({ color: '#fff6c2' });
    for (let i = 0; i < 8; i++) {
        const sparkle = new THREE.Mesh(i ? gem.clone() : gem, i ? shine.clone() : shine);
        const angle = (i / 8) * Math.PI * 2;
        sparkle.position.set(Math.cos(angle) * 1.5, Math.sin(i * 2.1) * 0.7, Math.sin(angle) * 1.5);
        sparkles.add(sparkle);
    }
    group.add(sparkles);
    group.visible = false;
    return group;
}

/**
 * The crown on a super egg's top, as wide as about half the egg, a child of the egg (it goes where the egg goes). Its own
 * copy of the geometry and materials: disposeEgg drops them with the egg.
 */
function crownEgg(egg: THREE.Group, source: THREE.Object3D): void {
    egg.userData.crowned = true;
    const crown = source.clone(true);
    crown.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry = mesh.geometry.clone();
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(m => m.clone()) : mesh.material.clone();
        mesh.castShadow = true;
    });
    // (In the egg's own units: its shell is 0.84 tall from its bottom, about 0.6 wide.)
    const box = new THREE.Box3().setFromObject(crown);
    const scale = 0.34 / Math.max(0.01, box.max.x - box.min.x);
    crown.scale.setScalar(scale);
    crown.position.set(-(box.min.x + box.max.x) / 2 * scale, 0.8 - box.min.y * scale, -(box.min.z + box.max.z) / 2 * scale);
    crown.rotation.z = 0.12;
    crown.name = 'SuperCrown';
    egg.add(crown);
}
