// TrackGenerator.ts
//
// The track: an endless centre line, made a unit at a time as it's needed, from a queue of pieces (a straight, a sweep, a
// tight bend, an S, a hairpin, a hill, a dip, a roller, a bend over a crest...). Each piece asks for a turn (how fast the
// heading turns, radians a unit) and a slope (radians); the line eases towards them (never a kink), and banks into its
// turns. It wanders but never doubles back (its heading kept within TRACK.wander of where it set off), and its height
// stays in a band, so it never crosses itself.
//
// Each sample (one a unit): where it is, and its frame: ahead (tangent), right, up (banked); its turn (for the push out of
// a bend). `at(s)` reads anywhere along it (s: distance from the start), between samples.

import * as THREE from 'three';

/**
 * How it's made: the ease towards a piece's turn and slope (a unit); most turn and slope; how far the heading may wander
 * from its start (radians) and the height band; the bank (radians for a turn of a radian a unit) and its most; how wild
 * the pieces are (0 calm .. 1 crazy) at the start and how much wilder each 1000 units, to its most.
 */
export const TRACK = {
    easeTurn: 0.05, easePitch: 0.035, maxTurn: 0.075, maxPitch: 0.32, wander: 1.25, low: -25, high: 45,
    bank: 7, maxBank: 0.42, wild: 0.45, wilder: 0.08, wildest: 1,
};

export interface Sample {
    pos: THREE.Vector3;
    ahead: THREE.Vector3;
    right: THREE.Vector3;
    up: THREE.Vector3;
    /** How fast it's turning here (radians a unit; + right). */
    turn: number;
}

interface Piece {
    length: number;
    turn: number;
    pitch: number;
}

export class TrackGenerator {
    /** The samples kept (the first is sample `base`). */
    public readonly samples: Sample[] = [];
    public base = 0;
    private yaw = 0;
    private pitch = 0;
    private turn = 0;
    private bank = 0;
    private readonly pos = new THREE.Vector3();
    private readonly queue: Piece[] = [];
    private left = 0;
    private piece: Piece = { length: 0, turn: 0, pitch: 0 };
    private seed: number;

    public constructor(seed = 1) {
        this.seed = seed;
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

    /** The next pieces: picked by weight, as wild as it is here, turning back if the heading's wandered far. */
    private plan(): void {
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

    /** One more sample: eased towards the piece's turn and slope, banked into the turn. */
    private step(): void {
        if (this.left <= 0) {
            if (!this.queue.length) this.plan();
            this.piece = this.queue.shift()!;
            this.left = this.piece.length;
        }
        this.left--;
        // (Never past the wander: turning back once it's there.)
        let wantTurn = this.piece.turn;
        if (Math.abs(this.yaw) > TRACK.wander && Math.sign(wantTurn) === Math.sign(this.yaw)) wantTurn = -Math.sign(this.yaw) * TRACK.maxTurn * 0.4;
        let wantPitch = this.piece.pitch;
        if (this.pos.y > TRACK.high && wantPitch > 0) wantPitch = -TRACK.maxPitch * 0.3;
        if (this.pos.y < TRACK.low && wantPitch < 0) wantPitch = TRACK.maxPitch * 0.3;
        this.turn += (wantTurn - this.turn) * TRACK.easeTurn;
        this.pitch += (wantPitch - this.pitch) * TRACK.easePitch;
        this.bank += (Math.max(-TRACK.maxBank, Math.min(TRACK.maxBank, this.turn * TRACK.bank)) - this.bank) * TRACK.easeTurn;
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
        this.samples.push({ pos: this.pos.clone(), ahead, right, up, turn: this.turn });
    }
}
