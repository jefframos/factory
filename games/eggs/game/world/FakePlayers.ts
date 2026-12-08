// FakePlayers.ts: other "players" in the hub, made up so it feels like a Roblox server (it isn't multiplayer): a few
// people in random outfits from the wardrobe, each with a name over their head and their own pets trotting behind.
// They stroll between the places a player goes (the treat stand, the training bar, the pens, beside the throw pad),
// stop a while, swing as if throwing at the pad, and now and then one leaves and someone new turns up at the hub's
// edge. They touch nothing: no collisions, no coins, never on the pad itself. EGGS_FX.fakePlayers off: none.
// In Egg Run (an EggSource given) there's no pad: they run egg trips instead, down the lane to a nest, the egg hugged
// in both arms back to the pen, where it's gone into the pen (they take real eggs, ordinary ones only, never near the
// player: EggRun.takeForFake), or run on the treadmill. Not every trip works: about a third are caught on the way
// home (FAKE_PLAYERS.caught): they vanish with the egg and turn up again at the hub, empty-handed, as the player would.

import * as THREE from 'three';
import type { CharacterInstance, CharacterPack } from '../../../character/packs/types';
import { randomLook } from '../../../character/customization/randomLook';
import type { Appearance, Size, Species } from '../../simulator/config/balance';
import { FAKE_PLAYERS, HUB } from '../EggsConfig';
import { disposeEgg } from './Animals';
import { Followers } from './Followers';
import { detour, type Rect } from './Detour';

/** Egg Run's eggs for the made-up players (EggRun's fakeNests / takeForFake), and the pen they carry them to. */
export interface EggSource {
    nests(player: THREE.Vector3): THREE.Vector3[];
    take(at: THREE.Vector3, player: THREE.Vector3): { egg: THREE.Group; radius: number } | undefined;
    /** Just inside the pen's gate, and its middle. */
    gate: THREE.Vector3;
    middle: THREE.Vector3;
    /** What to walk round in the lane (lava pools, steps, climb towers). */
    obstacles: Rect[];
}

/** The arms' hug (as EggRun's): a bigger egg is carried smaller. */
const HUG = 0.46;
const held = new THREE.Vector3();

const NAMES = ['EggHunter22', 'bunny_lover', 'xX_Tamer_Xx', 'Pickles', 'mochi.cat', 'ZooKeeperZed', 'Lulu', 'sunny_d', 'Nugget',
    'TheRealTomas', 'kai_throws', 'Jellybean', 'GrandmaGamer', 'Waffles', 'PandaPal', 'lil_sprout', 'Rocket', 'bea', 'CarrotKing',
    'hatchling09', 'Momo', 'Captain_Moo', 'ike', 'Sparrow'];

type Doing = 'walk' | 'wait' | 'throw' | 'train' | 'grab' | 'drop' | 'caught';

interface Person {
    character: CharacterInstance;
    tag: THREE.Sprite;
    pets: Followers;
    name: string;
    doing: Doing;
    to: THREE.Vector3;
    wait: number;
    /** How long it stays before leaving (seconds), and whether it's on its way out. */
    life: number;
    leaving: boolean;
    grow: number;
    lift: number;
    /** Waypoints after `to`, in order (Egg Run: out through the lane's mouth, into the pen by its gate). */
    path: THREE.Vector3[];
    /** The nest it's going to; the egg in its arms. */
    nest?: THREE.Vector3;
    egg?: THREE.Group;
    inPen: boolean;
    /** This trip home ends caught, here (z, on the way back down the lane). */
    caughtAt?: number;
    /** Corners added to get round things on the way to the current stop (capped: never stuck going between corners). */
    rounds: number;
}

/** A pet for a made-up player: any species the player has seen open (its biomes), now and then a golden or bigger one. */
export type PetPicker = () => { species: Species; look: Appearance; size: Size } | undefined;

export class FakePlayers {
    public readonly group = new THREE.Group();
    private readonly people: Person[] = [];
    private spawning = false;
    private nextIn = 1.5;
    private disposed = false;
    private petIds = 0;
    /** Egg Run: eggs taken from nests, and carried into the pen (dev and tests). */
    private taken = 0;
    private homes = 0;
    private caught = 0;
    /** Eggs let go of in the pen, shrinking away. */
    private readonly dropped: { egg: THREE.Group; age: number }[] = [];

    public constructor(private readonly pack: CharacterPack, private readonly pickPet: PetPicker,
        private readonly report: (error: unknown) => void,
        private readonly limits: { count: number; maxPets: number } = FAKE_PLAYERS,
        /** Egg Run: the training spot is a treadmill this high (they run on it); undefined: the bar (reps). */
        private readonly treadmill?: number,
        /** Gets a new person ready to draw (shaders, textures) before they appear: no hitch when they walk in. */
        private readonly prepare?: (root: THREE.Object3D) => Promise<void>,
        /** Egg Run: egg trips instead of throws. */
        private readonly eggs?: EggSource) {
        this.group.name = 'FakePlayers';
    }

    public update(delta: number, player: THREE.Vector3, enabled: boolean): void {
        this.group.visible = enabled;
        if (!enabled) return;
        this.nextIn -= delta;
        if (this.nextIn <= 0 && !this.spawning && this.people.length < this.limits.count) {
            this.nextIn = THREE.MathUtils.randFloat(...FAKE_PLAYERS.arriveEvery);
            void this.spawn(player.clone());
        }
        for (const person of [...this.people]) this.step(person, delta, player);
        for (const drop of [...this.dropped]) {
            drop.age += delta;
            drop.egg.scale.multiplyScalar(Math.max(0, 1 - delta * 5));
            drop.egg.position.y -= delta * 0.5;
            if (drop.age > 0.6) { this.dropped.splice(this.dropped.indexOf(drop), 1); drop.egg.removeFromParent(); disposeEgg(drop.egg); }
        }
    }

    private async spawn(player: THREE.Vector3): Promise<void> {
        this.spawning = true;
        try {
            const character = await this.pack.create(randomLook(this.pack));
            if (this.disposed) { character.dispose(); return; }
            const taken = new Set(this.people.map(p => p.name));
            const free = NAMES.filter(n => !taken.has(n));
            const name = free[Math.floor(Math.random() * free.length)] ?? 'Guest';
            const tag = nameTag(name);
            tag.position.y = FAKE_PLAYERS.tagHeight;
            character.root.add(tag);
            const start = this.edge();
            character.root.position.copy(start);
            const pets = new Followers(this.report, `pets:${name}`);
            const count = 1 + Math.floor(Math.random() * this.limits.maxPets);
            const list = [];
            for (let i = 0; i < count; i++) {
                const pet = this.pickPet();
                if (pet) list.push({ id: `fake-${++this.petIds}`, ...pet });
            }
            pets.sync(list, start);
            if (this.prepare) await this.prepare(character.root);
            if (this.disposed) { character.dispose(); pets.dispose(); return; }
            this.group.add(character.root, pets.group);
            const person: Person = {
                character, tag, pets, name, doing: 'walk', to: start.clone(), path: [], wait: 0, grow: 0, lift: 0,
                life: THREE.MathUtils.randFloat(...FAKE_PLAYERS.stay), leaving: false, inPen: false, rounds: 0,
            };
            this.goSomewhere(person, player);
            this.people.push(person);
        } catch (error) {
            this.report(error);
        } finally {
            this.spawning = false;
        }
    }

    private step(person: Person, delta: number, player: THREE.Vector3): void {
        const root = person.character.root;
        person.life -= delta;
        // (Time to go: not with an egg in its arms, or mid-grab.)
        if (person.life <= 0 && !person.leaving && !person.egg && person.doing !== 'grab' && person.doing !== 'caught') {
            person.leaving = true;
            person.doing = 'walk';
            person.path = [this.edge()];
            person.to = person.inPen && this.eggs ? this.eggs.gate.clone().setX(this.eggs.gate.x + 3.5) : person.path.shift()!;
            person.inPen = false;
            person.nest = undefined;
        }
        person.grow = person.doing === 'caught' ? Math.max(0, person.grow - delta * 4) : Math.min(1, person.grow + delta * 3);
        root.scale.setScalar(Math.max(0.01, person.grow));
        let moving = 0;
        if (person.doing === 'walk') {
            const away = new THREE.Vector3().subVectors(person.to, root.position).setY(0);
            const distance = away.length();
            if (distance < 0.2) {
                const next = person.path.shift();
                person.rounds = 0;
                if (next) person.to = next;
                else if (person.leaving) { this.remove(person); return; }
                else this.arrive(person);
            } else {
                // (Round something in the way first: its corner is the next stop.)
                if (this.eggs && person.rounds < 3 && this.goRound(person, root.position)) away.subVectors(person.to, root.position).setY(0);
                moving = person.egg ? 0.8 : 1;
                // (Caught on the way home: gone with the egg, back at the hub in a moment.)
                if (person.egg && person.caughtAt !== undefined && root.position.z <= person.caughtAt) { this.catchPerson(person); return; }
                const left = away.length();
                root.position.addScaledVector(away.normalize(), Math.min(left, FAKE_PLAYERS.speed * moving * delta));
                this.face(root, Math.atan2(away.x, away.z), delta);
            }
        } else {
            person.wait -= delta;
            if (person.doing === 'train' && this.treadmill !== undefined) {
                // (Running on the treadmill, down the lane.)
                person.lift = this.treadmill;
                moving = 1;
                root.rotation.y = 0;
            } else if (person.doing === 'train') {
                // (Reps: up towards the bar and down.)
                person.lift = Math.abs(Math.sin(person.wait * Math.PI / 0.42)) * 0.5;
            } else if (person.doing === 'throw' && Math.random() < delta / 2.2) {
                try { person.character.playAction('slash', 1.4); } catch { /* (busy) */ }
            }
            if (person.doing === 'caught') {
                if (person.wait <= 0) {
                    // (Back at the hub, where the player is sent: a little to one side.)
                    root.position.set((Math.random() - 0.5) * 6, 0, 0.5 + Math.random() * 2);
                    person.pets.update(0, root.position.clone(), root.rotation.y);
                    person.grow = 0;
                    this.goSomewhere(person, player);
                }
                root.scale.setScalar(Math.max(0.01, person.grow));
                return;
            }
            if (person.wait <= 0 && person.doing === 'grab') this.grab(person, player);
            else if (person.wait <= 0 && person.doing === 'drop') this.drop(person, player);
            else if (person.wait <= 0) { person.lift = 0; this.goSomewhere(person, player); }
        }
        root.position.y = person.lift;
        person.character.update(delta, moving, true, 0);
        // (The egg in its arms, as the player carries one.)
        if (person.egg) {
            const height = 0.84 * person.egg.scale.x;
            if (person.character.holdPoint(held)) person.egg.position.copy(held).setY(held.y - height / 2);
            else person.egg.position.copy(root.position).setY(1);
            person.egg.quaternion.copy(root.quaternion);
        }
        person.tag.visible = root.position.distanceTo(player) < FAKE_PLAYERS.tagRange;
        person.pets.update(delta, root.position.clone().setY(0), root.rotation.y);
    }

    /** Something in the way of the next stop (a lava pool, the steps, a tower): its corner goes first. */
    private goRound(person: Person, at: THREE.Vector3): boolean {
        const corner = detour(at, person.to, this.eggs!.obstacles, 0.6);
        if (!corner || corner.distanceTo(person.to) < 0.3) return false;
        person.path.unshift(person.to);
        person.to = corner;
        person.rounds++;
        return true;
    }

    /** Off somewhere new: in Egg Run, half the time an egg trip (down the lane to a nest), else a spot in the hub. */
    private goSomewhere(person: Person, player: THREE.Vector3): void {
        person.doing = 'walk';
        const from = person.character.root.position;
        // (Out of the pen by its gate first.)
        const out = person.inPen && this.eggs ? [this.eggs.gate.clone(), this.eggs.gate.clone().setX(this.eggs.gate.x + 3.5)] : [];
        person.inPen = false;
        const nests = this.eggs?.nests(player) ?? [];
        let path: THREE.Vector3[];
        if (nests.length && Math.random() < 0.6) {
            const nest = nests[Math.floor(Math.random() * nests.length)];
            person.nest = nest;
            // (Through the gap in the hub's front fence, the lane's mouth, then the nest; stopping just short of it.)
            const mouth = new THREE.Vector3(THREE.MathUtils.clamp(nest.x, -5, 5), 0, HUB.lane.start - 1.5);
            const short = new THREE.Vector3(nest.x + (nest.x < 0 ? 0.9 : -0.9), 0, nest.z - 0.4);
            path = [...out, ...(from.z < HUB.lane.start - 1 ? [mouth] : []), short];
        } else {
            person.nest = undefined;
            const spot = this.target();
            path = [...out, ...(from.z > HUB.lane.start - 1 ? [new THREE.Vector3(THREE.MathUtils.clamp(from.x, -5, 5), 0, HUB.lane.start - 1.5)] : []), spot];
        }
        person.to = path.shift()!;
        person.path = path;
    }

    /** At a nest: the egg, if it's still there (else somewhere else), and home with it to the pen. */
    private grab(person: Person, player: THREE.Vector3): void {
        const got = person.nest && this.eggs?.take(person.nest, player);
        person.nest = undefined;
        if (!got || !this.eggs) { this.goSomewhere(person, player); return; }
        const egg = got.egg;
        const from = new THREE.Box3().setFromObject(egg).getCenter(new THREE.Vector3());
        egg.scale.multiplyScalar(Math.min(1, HUG / Math.max(0.01, got.radius)));
        this.group.add(egg);
        person.egg = egg;
        this.taken++;
        // (Some trips fail: caught somewhere between the nest and the lane's start.)
        const nestZ = person.character.root.position.z;
        person.caughtAt = Math.random() < FAKE_PLAYERS.caught ? THREE.MathUtils.randFloat(HUB.lane.start + 1, Math.max(HUB.lane.start + 1, nestZ - 2)) : undefined;
        person.character.setHold({ kind: 'two-hand', radius: Math.min(HUG, got.radius) }, from);
        const root = person.character.root.position;
        const gate = this.eggs.gate, middle = this.eggs.middle;
        person.doing = 'walk';
        person.path = [
            new THREE.Vector3(THREE.MathUtils.clamp(root.x, -5, 5), 0, HUB.lane.start - 1.5),
            gate.clone().setX(gate.x + 3.5), gate.clone(),
            middle.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 6)),
        ];
        person.to = person.path.shift()!;
    }

    /** Caught with an egg: the egg shrinks away, they shrink away, then turn up at the hub (the 'caught' wait). */
    private catchPerson(person: Person): void {
        if (person.egg) {
            this.dropped.push({ egg: person.egg, age: 0 });
            person.egg = undefined;
            person.character.setHold({ kind: 'none' });
        }
        this.caught++;
        person.caughtAt = undefined;
        person.path = [];
        person.doing = 'caught';
        person.wait = 0.6;
    }

    /** In the pen: the egg let go (it shrinks away into the pen), a moment, then off again. */
    private drop(person: Person, player: THREE.Vector3): void {
        if (person.egg) {
            this.dropped.push({ egg: person.egg, age: 0 });
            this.homes++;
            person.egg = undefined;
            person.character.setHold({ kind: 'none' });
        }
        person.inPen = true;
        this.goSomewhere(person, player);
    }

    /** At its spot: what it does there, for how long. */
    private arrive(person: Person): void {
        const at = person.to;
        if (this.eggs) {
            // (Egg Run: at the nest, a moment to pick it up; in the pen with an egg, a moment to put it down.)
            if (person.nest) { person.doing = 'grab'; person.wait = 0.5; this.face(person.character.root, Math.atan2(person.nest.x - at.x, person.nest.z - at.z), 1); return; }
            if (person.egg) { person.doing = 'drop'; person.wait = 0.4; return; }
        }
        const nearPad = Math.hypot(at.x - HUB.pad.x, at.z - HUB.pad.z) < HUB.pad.radius + 2.5;
        const atBar = Math.hypot(at.x - HUB.training.x, at.z - HUB.training.z) < 1;
        person.doing = atBar ? 'train' : nearPad && !this.eggs ? 'throw' : 'wait';
        person.wait = THREE.MathUtils.randFloat(...(atBar ? FAKE_PLAYERS.train : FAKE_PLAYERS.wait));
        // (Facing what it came for: down the lane at the pad, the bar, else anywhere.)
        if (nearPad && !this.eggs) person.character.root.rotation.y = 0;
    }

    private face(root: THREE.Object3D, target: number, delta: number): void {
        const turn = Math.atan2(Math.sin(target - root.rotation.y), Math.cos(target - root.rotation.y));
        root.rotation.y += turn * Math.min(1, delta * 10);
    }

    /** Somewhere a player goes: the stand, the bar, in front of the pens, beside the pad (never on it; not in Egg Run), or anywhere. */
    private target(): THREE.Vector3 {
        const jitter = (v: THREE.Vector3, r: number) => v.add(new THREE.Vector3((Math.random() - 0.5) * r, 0, (Math.random() - 0.5) * r));
        let roll = Math.random();
        if (this.eggs && roll >= 0.35 && roll < 0.6) roll = Math.random() < 0.5 ? 0.25 : 0.7;
        if (roll < 0.2) return jitter(new THREE.Vector3(HUB.shop.x - HUB.shop.front - 0.6, 0, HUB.shop.z), 1.2);
        if (roll < 0.35) return new THREE.Vector3(HUB.training.x, 0, HUB.training.z);
        if (roll < 0.6) {
            const side = Math.random() < 0.5 ? -1 : 1;
            return jitter(new THREE.Vector3(HUB.pad.x + side * (HUB.pad.radius + 1.4), 0, HUB.pad.z + 1), 1);
        }
        if (roll < 0.8) return jitter(new THREE.Vector3(HUB.pens.x + HUB.pens.width / 2 + 1.4, 0, HUB.pens.z), 4);
        const b = HUB.bounds;
        return new THREE.Vector3(THREE.MathUtils.randFloat(-12, b.right - 3), 0, THREE.MathUtils.randFloat(-8, 8));
    }

    /** Where people come from and go to: the back of the hub, out of the way. */
    private edge(): THREE.Vector3 {
        return new THREE.Vector3(THREE.MathUtils.randFloat(-10, 10), 0, HUB.bounds.back + 6);
    }

    private remove(person: Person): void {
        const at = this.people.indexOf(person);
        if (at >= 0) this.people.splice(at, 1);
        person.tag.material.map?.dispose();
        person.tag.material.dispose();
        person.character.root.removeFromParent();
        person.character.dispose();
        person.pets.dispose();
        if (person.egg) { person.egg.removeFromParent(); disposeEgg(person.egg); }
    }

    /** Dev and tests (read-only): who's here, doing what. */
    public debugState() {
        return {
            people: this.people.map(p => ({ name: p.name, doing: p.doing, carrying: !!p.egg, toNest: !!p.nest, x: p.character.root.position.x, z: p.character.root.position.z })),
            taken: this.taken, homes: this.homes, caught: this.caught,
        };
    }

    public dispose(): void {
        this.disposed = true;
        for (const drop of this.dropped) { drop.egg.removeFromParent(); disposeEgg(drop.egg); }
        this.dropped.length = 0;
        for (const person of [...this.people]) this.remove(person);
        this.group.removeFromParent();
    }
}

/** A name over a head: white on a dark rounded plate. */
function nameTag(name: string): THREE.Sprite {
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
