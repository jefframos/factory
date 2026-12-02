// TrackGenerator.ts
//
// The track: an endless centre line, made a unit at a time as it's needed, from a queue of pieces (a straight, a sweep, a
// tight bend, an S, a hairpin, a hill, a dip, a roller, a bend over a crest...). Each piece asks for a turn (how fast the
// heading turns, radians a unit) and a slope (radians); the line eases towards them (never a kink), and banks into its
// turns. It wanders but never doubles back (its heading kept within TRACK.wander of where it set off), and its height
// stays in a band.
//
// The route (ROUTE): the road runs over islands, floating ones (or one land, `islands` off), and every so far it leaves
// one for the next over a link: a loop (the Hot Wheels kind: straight in, all the way round, out beside where it went in),
// a wind tunnel (no road: the cars fly through it, faster, rising and falling to the next island), a bridge. Before a link
// the road straightens. Each sample says what it is (`kind`): 'road' is land, the rest are links.
//
// Each sample (one a unit): where it is, and its frame: ahead (tangent), right, up (banked; in a loop, towards its middle);
// its turn (for the push out of a bend). `at(s)` reads anywhere along it (s: distance from the start), between samples.

import * as THREE from 'three';

/**
 * How it's made: the ease towards a piece's turn and slope (a unit); most turn and slope; how far the heading may wander
 * from its start (radians) and the height band; the bank (radians for a turn of a radian a unit) and its most; how wild
 * the pieces are (0 calm .. 1 crazy) at the start and how much wilder each 1000 units, to its most.
 */
export const TRACK = {
    easeTurn: 0.04, easePitch: 0.03, maxTurn: 0.055, maxPitch: 0.24, wander: 1.25, low: -25, high: 45,
    bank: 7, maxBank: 0.42, wild: 0.3, wilder: 0.06, wildest: 1,
};

/**
 * The route (a new race to see): islands (floating, gaps between them) or one land; the links over the gaps, each on or
 * off (one land: only loops); the first link this far in, then one every `islandMin`..`islandMax` units; the straight run
 * before a link; a loop's run in and out over the gap (decks), its radius and how far its way out is beside its way in;
 * a wind tunnel's length and its rise (radians up, then down); a bridge's length.
 */
export const ROUTE = {
    islands: true, loops: true, tubes: true, bridges: true, only: null as LinkKind | null,
    first: 170, islandMin: 260, islandMax: 420, approach: 40,
    deck: 22, loopRadius: 13, loopShift: 15,
    tubeMin: 90, tubeMax: 140, tubeRise: 0.1,
    bridgeMin: 40, bridgeMax: 80,
};

/** What a sample is: land ('road'), or a link: a bridge, a loop (and its decks), a wind tunnel. */
export type Kind = 'road' | LinkKind;
export type LinkKind = 'bridge' | 'loop' | 'tube';

export interface Sample {
    pos: THREE.Vector3;
    ahead: THREE.Vector3;
    right: THREE.Vector3;
    up: THREE.Vector3;
    /** How fast it's turning here (radians a unit; + right). */
    turn: number;
    kind: Kind;
    /** The land beside it (TrackMesh works it out once): how far out it may reach each side (units from the middle), how far from an island's end (1: not near one). */
    land?: { left: number; right: number; taper: number };
}

interface Piece {
    length: number;
    turn: number;
    pitch: number;
    kind?: Kind;
    /** Eased towards quicker (a straightening before a link). */
    ease?: number;
    /** All the way round: its samples worked out when it starts. */
    loop?: boolean;
}

export class TrackGenerator {
    /** The samples kept (the first is sample `base`). */
    public readonly samples: Sample[] = [];
    public base = 0;
    /** The route as it was when the track was made (the debug changes the next one), with this track's own changes (a test: `only` one kind of link). */
    public readonly route: typeof ROUTE;
    private yaw = 0;
    private pitch = 0;
    private turn = 0;
    private bank = 0;
    private readonly pos = new THREE.Vector3();
    private readonly queue: Piece[] = [];
    private left = 0;
    private piece: Piece = { length: 0, turn: 0, pitch: 0 };
    private seed: number;
    /** Land to go before the next link (units); a loop's samples still to come. */
    private untilLink: number;
    private loopSamples: Sample[] = [];

    public constructor(seed = 1, change: Partial<typeof ROUTE> = {}) {
        this.seed = seed;
        this.route = { ...ROUTE, ...change };
        this.untilLink = this.route.first;
        // (A straight run to start on.)
        this.queue.push({ length: 60, turn: 0, pitch: 0 });
    }

    /** Samples made so far (the last's index + 1). */
    public get end(): number {
        return this.base + this.samples.length;
    }

    /** Made up to sample `index` (at least). */
    public ensure(index: number): void {
        while (this.end <= index) this.step();
    }

    /** Samples before `index` dropped. */
    public dropBefore(index: number): void {
        const drop = Math.min(this.samples.length - 2, index - this.base);
        if (drop <= 0) return;
        this.samples.splice(0, drop);
        this.base += drop;
    }

    /** The sample `index` if it's kept. */
    public sample(index: number): Sample | undefined {
        return this.samples[index - this.base];
    }

    /** The track at `s` (units from the start), between its samples: into `out`. */
    public at(s: number, out: Sample): Sample {
        this.ensure(Math.ceil(s) + 1);
        const i = Math.max(this.base, Math.min(this.end - 2, Math.floor(s)));
        const t = Math.max(0, Math.min(1, s - i));
        const a = this.samples[i - this.base];
        const b = this.samples[i + 1 - this.base];
        out.pos.lerpVectors(a.pos, b.pos, t);
        out.ahead.lerpVectors(a.ahead, b.ahead, t).normalize();
        out.up.lerpVectors(a.up, b.up, t).normalize();
        out.right.crossVectors(out.ahead, out.up).normalize();
        out.turn = a.turn + (b.turn - a.turn) * t;
        out.kind = t < 0.5 ? a.kind : b.kind;
        return out;
    }

    /** How wild the pieces are at sample `index`. */
    private wildAt(index: number): number {
        return Math.min(TRACK.wildest, TRACK.wild + (index / 1000) * TRACK.wilder);
    }

    private random(): number {
        // (Seeded: the same seed, the same track.)
        this.seed = (this.seed * 16807) % 2147483647;
        return (this.seed - 1) / 2147483646;
    }

    private range(a: number, b: number): number {
        return a + (b - a) * this.random();
    }

    /** The links that can be made: on islands, those turned on (none on: bridges); on one land, loops only. */
    private links(): LinkKind[] {
        const route = this.route;
        if (route.only) return [route.only];
        if (!route.islands) return route.loops ? ['loop'] : [];
        const on = ([['loop', route.loops], ['tube', route.tubes], ['bridge', route.bridges]] as const).filter(([, yes]) => yes).map(([kind]) => kind);
        return on.length ? on : ['bridge'];
    }

    /** A link next: the road straightened, then the link's pieces; then the next island's length. */
    private planLink(kind: 'loop' | 'tube' | 'bridge'): void {
        const route = this.route;
        this.queue.push({ length: route.approach, turn: 0, pitch: 0, ease: 0.12 });
        if (kind === 'loop') {
            const deck = route.islands ? route.deck : 0;
            if (deck) this.queue.push({ length: deck, turn: 0, pitch: 0, kind: 'loop', ease: 0.2 });
            this.queue.push({ length: 0, turn: 0, pitch: 0, kind: 'loop', loop: true });
            if (deck) this.queue.push({ length: deck, turn: 0, pitch: 0, kind: 'loop', ease: 0.2 });
        } else if (kind === 'tube') {
            const length = this.range(route.tubeMin, route.tubeMax);
            this.queue.push({ length: length / 2, turn: 0, pitch: route.tubeRise, kind: 'tube' }, { length: length / 2, turn: 0, pitch: -route.tubeRise, kind: 'tube' });
        } else {
            const side = this.random() < 0.5 ? -1 : 1;
            this.queue.push({ length: this.range(route.bridgeMin, route.bridgeMax), turn: side * this.range(0, 0.25) * TRACK.maxTurn, pitch: 0, kind: 'bridge' });
        }
        this.untilLink = this.range(route.islandMin, route.islandMax);
    }

    /** The next pieces: a link if the island's done, else picked by weight, as wild as it is here, turning back if the heading's wandered far. */
    private plan(): void {
        const links = this.links();
        if (this.untilLink <= 0 && links.length) {
            this.planLink(links[Math.floor(this.random() * links.length)]);
            return;
        }
        const wild = this.wildAt(this.end);
        // (Which way a turn goes: either, or back towards the start's heading if it's wandered.)
        const side = (): number => {
            if (this.yaw > TRACK.wander * 0.6) return -1;
            if (this.yaw < -TRACK.wander * 0.6) return 1;
            return this.random() < 0.5 ? -1 : 1;
        };
        // (A slope: up or down, or back into the height band.)
        const slope = (): number => {
            if (this.pos.y > TRACK.high * 0.7) return -1;
            if (this.pos.y < TRACK.low * 0.7) return 1;
            return this.random() < 0.5 ? -1 : 1;
        };
        const T = TRACK.maxTurn;
        const P = TRACK.maxPitch;
        const pieces: { weight: number; make: () => Piece[] }[] = [
            { weight: 1.2 - wild * 0.6, make: () => [{ length: this.range(30, 70), turn: 0, pitch: 0 }] },
            { weight: 1.4, make: () => [{ length: this.range(60, 120), turn: side() * this.range(0.2, 0.35) * T, pitch: 0 }] },
            { weight: 0.6 + wild, make: () => [{ length: this.range(30, 55), turn: side() * this.range(0.5, 0.75) * T * (0.7 + wild * 0.4), pitch: 0 }] },
            {
                weight: 0.5 + wild,
                make: () => {
                    const s = side();
                    const t = this.range(0.4, 0.65) * T * (0.7 + wild * 0.4);
                    return [{ length: this.range(28, 45), turn: s * t, pitch: 0 }, { length: this.range(28, 45), turn: -s * t, pitch: 0 }];
                },
            },
            { weight: wild * 0.7, make: () => [{ length: this.range(50, 70), turn: side() * this.range(0.8, 1) * T, pitch: 0 }] },
            {
                weight: 0.9,
                make: () => {
                    const s = slope();
                    const p = this.range(0.4, 0.8) * P * (0.6 + wild * 0.5);
                    return [{ length: this.range(35, 60), turn: 0, pitch: s * p }, { length: this.range(35, 60), turn: 0, pitch: -s * p * 0.8 }, { length: 20, turn: 0, pitch: 0 }];
                },
            },
            {
                weight: wild * 0.8,
                make: () => {
                    const p = this.range(0.35, 0.6) * P;
                    const out: Piece[] = [];
                    for (let k = 0; k < 4; k++) out.push({ length: this.range(16, 24), turn: 0, pitch: (k % 2 ? -1 : 1) * p });
                    out.push({ length: 15, turn: 0, pitch: 0 });
                    return out;
                },
            },
            {
                weight: 0.4 + wild * 0.9,
                make: () => {
                    const s = side();
                    const p = slope() * this.range(0.5, 0.9) * P;
                    return [{ length: this.range(40, 60), turn: s * this.range(0.45, 0.7) * T, pitch: p }, { length: this.range(30, 50), turn: s * this.range(0.3, 0.6) * T, pitch: -p * 0.7 }];
                },
            },
        ];
        const total = pieces.reduce((sum, p) => sum + Math.max(0, p.weight), 0);
        let roll = this.random() * total;
        for (const p of pieces) {
            roll -= Math.max(0, p.weight);
            if (roll <= 0) {
                this.queue.push(...p.make());
                return;
            }
        }
        this.queue.push(...pieces[0].make());
    }

    /**
     * A loop's samples, from here (the road level and straight by now: what's left of its turn, slope and bank dropped):
     * round a circle standing up ahead (its middle `loopRadius` up), drifting sideways as it goes (eased: none at the ends,
     * `loopShift` in all) so the way out runs beside the way in; a unit apart along it; each one's up towards the middle.
     */
    private makeLoop(): Sample[] {
        this.turn = this.pitch = this.bank = 0;
        const R = this.route.loopRadius;
        const shift = (this.random() < 0.5 ? -1 : 1) * this.route.loopShift;
        const heading = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        const worldUp = new THREE.Vector3(0, 1, 0);
        const side = new THREE.Vector3().crossVectors(heading, worldUp).normalize();
        const start = this.pos.clone();
        const point = (theta: number, out: THREE.Vector3) => out.copy(start)
            .addScaledVector(heading, R * Math.sin(theta))
            .addScaledVector(worldUp, R * (1 - Math.cos(theta)))
            .addScaledVector(side, (shift * (theta - Math.sin(theta))) / (Math.PI * 2));
        // (Its length measured finely, then a sample each unit along it.)
        const fine = 2400;
        const lengths = [0];
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        point(0, a);
        for (let k = 1; k <= fine; k++) {
            point((k / fine) * Math.PI * 2, b);
            lengths.push(lengths[k - 1] + a.distanceTo(b));
            a.copy(b);
        }
        const total = lengths[fine];
        const count = Math.max(8, Math.round(total));
        const out: Sample[] = [];
        let k = 0;
        for (let m = 1; m <= count; m++) {
            const want = (m / count) * total;
            while (k < fine && lengths[k + 1] < want) k++;
            const t = (want - lengths[k]) / Math.max(1e-6, lengths[k + 1] - lengths[k]);
            const theta = ((k + t) / fine) * Math.PI * 2;
            const pos = point(theta, new THREE.Vector3());
            const ahead = new THREE.Vector3()
                .addScaledVector(heading, R * Math.cos(theta))
                .addScaledVector(worldUp, R * Math.sin(theta))
                .addScaledVector(side, (shift * (1 - Math.cos(theta))) / (Math.PI * 2))
                .normalize();
            const middle = start.clone().addScaledVector(worldUp, R).addScaledVector(side, (shift * (theta - Math.sin(theta))) / (Math.PI * 2));
            const up = middle.sub(pos);
            up.addScaledVector(ahead, -up.dot(ahead)).normalize();
            const right = new THREE.Vector3().crossVectors(ahead, up).normalize();
            out.push({ pos, ahead, right, up, turn: 0, kind: 'loop' });
        }
        // (The last one exactly level, heading on as it came in.)
        const last = out[out.length - 1];
        last.ahead.copy(heading);
        last.up.copy(worldUp);
        last.right.copy(side);
        return out;
    }

    /** One more sample: eased towards the piece's turn and slope, banked into the turn (or the loop's next). */
    private step(): void {
        if (this.left <= 0) {
            if (!this.queue.length) this.plan();
            this.piece = this.queue.shift()!;
            if (this.piece.loop) {
                this.loopSamples = this.makeLoop();
                this.piece.length = this.loopSamples.length;
            }
            this.left = this.piece.length;
        }
        this.left--;
        const kind = this.piece.kind ?? 'road';
        if (this.loopSamples.length) {
            const next = this.loopSamples.shift()!;
            this.pos.copy(next.pos);
            this.samples.push(next);
            return;
        }
        if (kind === 'road') this.untilLink--;
        // (Never past the wander: turning back once it's there.)
        let wantTurn = this.piece.turn;
        if (Math.abs(this.yaw) > TRACK.wander && Math.sign(wantTurn) === Math.sign(this.yaw)) wantTurn = -Math.sign(this.yaw) * TRACK.maxTurn * 0.4;
        let wantPitch = this.piece.pitch;
        if (this.pos.y > TRACK.high && wantPitch > 0) wantPitch = -TRACK.maxPitch * 0.3;
        if (this.pos.y < TRACK.low && wantPitch < 0) wantPitch = TRACK.maxPitch * 0.3;
        const easeTurn = Math.max(TRACK.easeTurn, this.piece.ease ?? 0);
        const easePitch = Math.max(TRACK.easePitch, this.piece.ease ?? 0);
        this.turn += (wantTurn - this.turn) * easeTurn;
        this.pitch += (wantPitch - this.pitch) * easePitch;
        this.bank += (Math.max(-TRACK.maxBank, Math.min(TRACK.maxBank, this.turn * TRACK.bank)) - this.bank) * easeTurn;
        if (this.samples.length) this.yaw += this.turn;
        const ahead = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
        if (this.samples.length) this.pos.add(ahead);
        // (Level right and up, then banked: into the turn, the right side lower on a right turn.)
        const right0 = new THREE.Vector3().crossVectors(ahead, new THREE.Vector3(0, 1, 0)).normalize();
        const up0 = new THREE.Vector3().crossVectors(right0, ahead).normalize();
        const c = Math.cos(this.bank);
        const s = Math.sin(this.bank);
        const right = right0.clone().multiplyScalar(c).addScaledVector(up0, -s);
        const up = up0.clone().multiplyScalar(c).addScaledVector(right0, s);
        this.samples.push({ pos: this.pos.clone(), ahead, right, up, turn: this.turn, kind });
    }
}
