// TrackMesh.ts
//
// The track drawn, a chunk at a time (TRACK_MESH.chunk samples each), in runs by what its samples are (TrackGenerator's
// kinds), all following the samples' frames (banked with the road, round a loop):
//
//  - land ('road'): the road (asphalt, edge lines, dashed lanes), a kerb each side, the ground beyond. On one land the
//    ground falls away to the ground far below (a long skirt); on islands it ends in a cliff, rock under it down to a keel
//    under the road, the island narrowing to a tip where it ends (a cap of rock closing it).
//  - a bridge: the road and its kerbs on a deck, walls each side.
//  - a loop: its own track (the Hot Wheels kind), walls each side, a deck under it.
//  - a wind tunnel: no road, a glowing pipe round the line, the wind's streaks rushing through it.
//
// The land never reaches over another stretch of road (a bend coming back by, a road the other side of a hairpin): each
// sample's reach each side stops halfway to it (TRACK_MESH.clear).
//
// Drawn from small canvas textures (no assets), in the map's look (MapStyles: its colours, a glowing grid on the ground,
// how much it glows).

import * as THREE from 'three';
import type { Kind, Sample, TrackGenerator } from './TrackGenerator';
import { COAST, type MapStyle, type TrackLook } from './MapStyles';

/**
 * Its sizes (units): the road's width, how many lanes, the kerbs' width, the grass's each side and how far down its far
 * edge goes, then (one land) a bank beyond it falling to the ground below (how wide, how far down); how much of a bend's
 * radius the inside may reach; how many samples a chunk; how long each texture repeat is along it; the land kept off
 * other stretches of road (and how far ahead the track's made to know where they are).
 */
export const TRACK_MESH = {
    width: 11, lanes: 3, kerb: 0.9, grass: 36, fall: 2.5, skirt: 90, skirtDrop: 80, inside: 0.8, chunk: 40, roadRepeat: 10,
    kerbRepeat: 3, grassRepeat: 16, clear: true, clearAhead: 300,
};

/**
 * Islands and links (units): an island's depth under the road, how far from its end it narrows (and how narrow its tip, a
 * share), its cliff's lip; the islands this far over what's below; the walls' height on a bridge or loop and its deck's
 * thickness; a wind tunnel's radius, its middle's height over the line, its sides, a ring each so far, the wind's flow.
 */
export const ISLAND = {
    depth: 26, tip: 32, tipShare: 0.12, lip: 1.6, below: 70,
    wall: 1.1, deck: 0.8, tubeRadius: 7.8, tubeLift: 2.2, tubeSides: 22, tubeRing: 9, flow: 1.6,
};

interface Col {
    at: number;
    lift: number;
    /** Its u (else by the column, or the distance across). */
    u?: number;
}

function canvasTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 128, h = 128): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    draw(canvas.getContext('2d')!, w, h);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    return texture;
}

/**
 * The road's look: across (u) its edge lines and dashed lanes; along (v) one repeat (a dash and its gap), and the
 * arcade racers' light and dark bands across the road (the speed reads off them).
 */
function roadTexture(look: TrackLook): THREE.CanvasTexture {
    return canvasTexture((g, w, h) => {
        g.fillStyle = look.asphalt;
        g.fillRect(0, 0, w, h);
        g.fillStyle = look.asphaltBand;
        g.fillRect(0, h / 2, w, h / 2);
        // (A little grain.)
        for (let k = 0; k < 400; k++) {
            g.fillStyle = Math.random() < 0.5 ? look.grain : look.grainLight;
            g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        g.fillStyle = look.edge;
        const edge = w * 0.025;
        g.fillRect(w * 0.03, 0, edge, h);
        g.fillRect(w - w * 0.03 - edge, 0, edge, h);
        g.fillStyle = look.dash;
        for (let lane = 1; lane < TRACK_MESH.lanes; lane++) {
            const x = (w * lane) / TRACK_MESH.lanes;
            g.fillRect(x - edge / 2, 0, edge, h * 0.5);
        }
    }, 256, 256);
}

function kerbTexture(look: TrackLook): THREE.CanvasTexture {
    return canvasTexture((g, w, h) => {
        g.fillStyle = look.kerbA;
        g.fillRect(0, 0, w, h / 2);
        g.fillStyle = look.kerbB;
        g.fillRect(0, h / 2, w, h / 2);
    }, 8, 64);
}

/**
 * The ground beside the road: mown stripes along it (light and dark), and the grid if the map has one (lines along and
 * across, `gridCells` of them a tile, glowing: a soft wide line under a bright thin one). Repeated both ways.
 */
export function groundTexture(look: TrackLook): THREE.CanvasTexture {
    const light = `#${new THREE.Color(look.grass).getHexString()}`;
    const dark = `#${new THREE.Color(look.grassDark).getHexString()}`;
    const texture = canvasTexture((g, w, h) => {
        g.fillStyle = light;
        g.fillRect(0, 0, w, h / 2);
        g.fillStyle = dark;
        g.fillRect(0, h / 2, w, h / 2);
        if (!look.grid) return;
        const cell = w / look.gridCells;
        for (const [width, alpha] of [[10, 0.25], [5, 0.5], [2, 1]] as const) {
            g.globalAlpha = alpha;
            g.fillStyle = look.grid;
            for (let k = 0; k < look.gridCells; k++) {
                g.fillRect(k * cell - width / 2, 0, width, h);
                g.fillRect(0, k * cell - width / 2, w, width);
            }
            // (The lines at the tile's far edges too: they're cut in half at the near ones.)
            g.fillRect(w - width / 2, 0, width, h);
            g.fillRect(0, h - width / 2, w, width);
        }
        g.globalAlpha = 1;
    }, 128, 128);
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
}

/** An island's rock: across (u) from its lip (0) down to its keel (1), its colour from top to bottom, a few strata; its line along the lip. */
function rockTexture(map: MapStyle): THREE.CanvasTexture {
    const { rockTop, rockBottom, rockLine } = map.links;
    return canvasTexture((g, w, h) => {
        const gradient = g.createLinearGradient(0, 0, w, 0);
        gradient.addColorStop(0, rockTop);
        gradient.addColorStop(1, rockBottom);
        g.fillStyle = gradient;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.18;
        g.fillStyle = '#000000';
        for (let k = 0; k < 7; k++) g.fillRect(w * (0.12 + k * 0.12) + Math.random() * 6, 0, 3 + Math.random() * 4, h);
        g.globalAlpha = 1;
        if (rockLine) {
            g.fillStyle = rockLine;
            g.fillRect(0, 0, w * 0.045, h);
        }
    }, 128, 16);
}

/** A loop's track: the plastic's colour, darker edges, its lane lines (dashed). */
function loopTexture(map: MapStyle): THREE.CanvasTexture {
    const { loop, loopLine } = map.links;
    return canvasTexture((g, w, h) => {
        g.fillStyle = loop;
        g.fillRect(0, 0, w, h);
        g.globalAlpha = 0.25;
        g.fillStyle = '#000000';
        g.fillRect(0, 0, w * 0.06, h);
        g.fillRect(w * 0.94, 0, w * 0.06, h);
        g.globalAlpha = 1;
        g.fillStyle = loopLine;
        for (let lane = 1; lane < TRACK_MESH.lanes; lane++) g.fillRect((w * lane) / TRACK_MESH.lanes - 3, 0, 6, h * 0.55);
    }, 128, 128);
}

/** A wind tunnel's skin: a ring across it each repeat, the wind's streaks along it (a soft glow each); see-through. */
function tubeTexture(map: MapStyle): THREE.CanvasTexture {
    const texture = canvasTexture((g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = map.links.tube;
        g.globalAlpha = 0.07;
        g.fillRect(0, 0, w, h);
        for (const [width, alpha] of [[14, 0.25], [6, 0.6], [2, 1]] as const) {
            g.globalAlpha = alpha;
            g.fillRect(0, h * 0.1 - width / 2, w, width);
        }
        let seed = 7;
        const random = () => {
            seed = (seed * 16807) % 2147483647;
            return (seed - 1) / 2147483646;
        };
        for (let k = 0; k < 26; k++) {
            g.globalAlpha = 0.25 + random() * 0.5;
            g.fillRect(random() * w, random() * h, 2, h * (0.15 + random() * 0.3));
        }
        g.globalAlpha = 1;
    }, 256, 256);
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
}

/**
 * How far out from the middle `at` can go here: on the inside of a bend, no further than most of its radius (past its
 * centre the strip would fold over itself); the road and kerbs always whole.
 */
export function insideLimit(sample: Sample, at: number): number {
    if (sample.turn === 0 || Math.sign(at) !== Math.sign(sample.turn)) return at;
    const most = Math.max(TRACK_MESH.width / 2 + TRACK_MESH.kerb + 0.5, TRACK_MESH.inside / Math.abs(sample.turn));
    return Math.sign(at) * Math.min(Math.abs(at), most);
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * The land beside the road at a sample, one side (1 right, -1 left), from the road's edge outwards: its top (the grass)
 * and, on islands, its rock (the cliff's lip, under it, the keel under the road's middle). Drawn in to the sample's
 * reach, and narrower and shallower towards an island's end.
 */
export function landProfile(sample: Sample, side: 1 | -1, islands: boolean): { top: Col[]; rock: Col[]; depth: number } {
    const e = TRACK_MESH.width / 2 + TRACK_MESH.kerb;
    const g = TRACK_MESH.grass;
    const reach = (side > 0 ? sample.land?.right : sample.land?.left) ?? Infinity;
    if (!islands) {
        const outer = g + TRACK_MESH.skirt;
        const f = Math.max(0.02, Math.min(1, (reach - e) / outer));
        const top = [{ at: e, lift: 0.04 }, { at: e + g * 0.3 * f, lift: -0.4 }, { at: e + g * f, lift: -TRACK_MESH.fall }, { at: e + outer * f, lift: -TRACK_MESH.skirtDrop }];
        return { top: top.map((c) => ({ ...c, at: c.at * side })), rock: [], depth: 0 };
    }
    const taper = smooth(Math.max(0, Math.min(1, sample.land?.taper ?? 1)));
    const outer = g + ISLAND.lip;
    const f = Math.max(0.02, Math.min(1, (reach - e) / outer)) * (ISLAND.tipShare + (1 - ISLAND.tipShare) * taper);
    const depth = ISLAND.depth * (0.3 + 0.7 * taper);
    const edge = e + g * f;
    const top = [{ at: e, lift: 0.04 }, { at: e + g * 0.3 * f, lift: -0.4 }, { at: edge, lift: -TRACK_MESH.fall }];
    const rock = [
        { at: edge, lift: -TRACK_MESH.fall, u: 0 },
        { at: e + outer * f, lift: -TRACK_MESH.fall - 2.5, u: 0.08 },
        { at: e + g * 0.7 * f, lift: -TRACK_MESH.fall - depth * 0.45, u: 0.45 },
        { at: e * 0.6, lift: -depth * 0.9, u: 0.85 },
        { at: 0, lift: -depth, u: 1 },
    ];
    return { top: top.map((c) => ({ ...c, at: c.at * side })), rock: rock.map((c) => ({ ...c, at: c.at * side })), depth };
}

/** How far down the land's top is `across` from the middle (on it), or null past its edge. */
export function landLift(sample: Sample, across: number, islands: boolean): number | null {
    const top = landProfile(sample, across >= 0 ? 1 : -1, islands).top;
    const x = Math.abs(across);
    for (let k = 1; k < top.length; k++) {
        const a = Math.abs(top[k - 1].at);
        const b = Math.abs(top[k].at);
        if (x <= b) return top[k - 1].lift + ((top[k].lift - top[k - 1].lift) * (x - a)) / Math.max(1e-4, b - a);
    }
    return null;
}

/**
 * A strip along the samples: across it, these columns (offsets right of the middle, heights up from the road; the same
 * for each sample, or each sample's own), u 0..1 across, each column's own, or (`acrossRepeat`) by the distance across
 * (the ground's grid square). Kept inside bends (`limit`).
 */
function strip(samples: Sample[], from: number, columns: Col[] | ((sample: Sample) => Col[]), repeat: number, acrossRepeat = 0, limit = true): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    const p = new THREE.Vector3();
    let count = 0;
    samples.forEach((sample, row) => {
        const cols = typeof columns === 'function' ? columns(sample) : columns;
        count = cols.length;
        for (let c = 0; c < count; c++) {
            const { at, lift, u } = cols[c];
            p.copy(sample.pos).addScaledVector(sample.right, limit ? insideLimit(sample, at) : at).addScaledVector(sample.up, lift);
            positions.push(p.x, p.y, p.z);
            uvs.push(u ?? (acrossRepeat ? at / acrossRepeat : c / (count - 1)), (from + row) / repeat);
        }
        if (row === 0) return;
        for (let c = 0; c < count - 1; c++) {
            const a = (row - 1) * count + c;
            const b = row * count + c;
            // (Wound to face up: right of the middle is +right, ahead is +row.)
            index.push(a, a + 1, b, a + 1, b + 1, b);
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
}

export interface Chunk {
    index: number;
    group: THREE.Group;
}

export class TrackMesh {
    public readonly group = new THREE.Group();
    private readonly chunks = new Map<number, Chunk>();
    private readonly road = new THREE.MeshLambertMaterial();
    private readonly kerb = new THREE.MeshLambertMaterial();
    private readonly grass = new THREE.MeshLambertMaterial();
    private readonly rock = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    private readonly loop = new THREE.MeshLambertMaterial();
    private readonly wall = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    private readonly tube = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    private readonly materials = new Set<THREE.Material>([this.road, this.kerb, this.grass, this.rock, this.loop, this.wall, this.tube]);
    private look: TrackLook = COAST.road;

    public constructor(private track: TrackGenerator, private readonly dress?: (chunk: Chunk, samples: Sample[], from: number) => void) {
        this.setLook(COAST);
    }

    /** The map's look: every texture drawn again in its colours; their glow (their own light, the picture's). */
    public setLook(map: MapStyle): void {
        const look = map.road;
        this.look = look;
        const made: [THREE.MeshLambertMaterial, THREE.CanvasTexture, number][] = [
            [this.road, roadTexture(look), look.glow], [this.kerb, kerbTexture(look), look.glow], [this.grass, groundTexture(look), look.glow],
            [this.rock, rockTexture(map), map.links.rockLine ? look.glow * 0.6 : 0], [this.loop, loopTexture(map), map.links.glow],
        ];
        for (const [material, texture, glow] of made) {
            material.map?.dispose();
            material.map = texture;
            material.emissiveMap = glow > 0 ? texture : null;
            material.emissive.setScalar(glow);
            material.needsUpdate = true;
        }
        this.wall.color.set(map.links.loopWall);
        this.wall.emissive.set(map.links.loopWall).multiplyScalar(map.links.glow * 0.7);
        this.tube.map?.dispose();
        this.tube.map = tubeTexture(map);
        this.tube.needsUpdate = true;
    }

    /** Each frame: the wind rushing through the tunnels. */
    public tick(dt: number): void {
        if (this.tube.map) this.tube.map.offset.y -= ISLAND.flow * dt;
    }

    /** Chunks from behind `s` (by `behind` units) to `ahead` units in front: made if missing; those out of it dropped. */
    public update(s: number, behind: number, ahead: number): void {
        const size = TRACK_MESH.chunk;
        const first = Math.max(0, Math.floor((s - behind) / size));
        const last = Math.floor((s + ahead) / size);
        for (const [index, chunk] of this.chunks) {
            if (index >= first && index <= last) continue;
            this.dispose(chunk);
            this.chunks.delete(index);
        }
        // (Not a chunk whose samples are already dropped: a hit can put the car back a little.)
        for (let index = first; index <= last; index++) if (!this.chunks.has(index) && index * size >= this.track.base) this.chunks.set(index, this.build(index));
        // (The samples a chunk behind the first aren't needed any more.)
        this.track.dropBefore((first - 1) * size - 2);
    }

    /**
     * The land at sample `index`, worked out once: how far it may reach each side (halfway to any other stretch of road
     * near it across: one the track comes back by, much nearer straight across than along the road), and on islands how
     * far it is from an island's end (a link's sample within ISLAND.tip).
     */
    private measure(index: number): void {
        const sample = this.track.sample(index);
        if (!sample || sample.land) return;
        const route = this.track.route;
        const e = TRACK_MESH.width / 2 + TRACK_MESH.kerb;
        const most = e + TRACK_MESH.grass + (route.islands ? ISLAND.lip : TRACK_MESH.skirt);
        let left = most;
        let right = most;
        if (TRACK_MESH.clear) {
            const rx = sample.right.x;
            const rz = sample.right.z;
            const rl = Math.hypot(rx, rz) || 1;
            const ax = -rz / rl;
            const az = rx / rl;
            this.track.samples.forEach((other, k) => {
                const apart = Math.abs(this.track.base + k - index);
                if (apart < 12 || other.kind === 'loop') return;
                const dx = other.pos.x - sample.pos.x;
                const dz = other.pos.z - sample.pos.z;
                const distance = Math.hypot(dx, dz);
                if (distance > most + e + 3 || distance > apart * 0.6) return;
                if (Math.abs(dx * ax + dz * az) > e + 2) return;
                const along = (dx * rx + dz * rz) / rl;
                const room = Math.max(e + 1, Math.min(Math.abs(along) / 2, Math.abs(along) - e - 1));
                if (along > 0) right = Math.min(right, room);
                else left = Math.min(left, room);
            });
        }
        let taper = 1;
        if (route.islands) {
            for (let d = 0; d <= ISLAND.tip; d++) {
                const near = [this.track.sample(index - d), this.track.sample(index + d)].some((other) => other && other.kind !== 'road');
                if (near) {
                    taper = d / ISLAND.tip;
                    break;
                }
            }
        }
        sample.land = { left, right, taper };
    }

    private build(index: number): Chunk {
        const size = TRACK_MESH.chunk;
        const from = index * size;
        this.track.ensure(from + size + 1 + TRACK_MESH.clearAhead);
        const samples = this.track.samples.slice(from - this.track.base, from + size + 1 - this.track.base);
        for (let k = 0; k < samples.length; k++) this.measure(from + k);
        const group = new THREE.Group();
        // (Runs of segments of one kind: a segment touching a link is the link's.)
        const kindOf = (k: number): Kind => (samples[k].kind !== 'road' ? samples[k].kind : samples[k + 1].kind);
        let start = 0;
        for (let k = 1; k <= samples.length - 1; k++) {
            if (k < samples.length - 1 && kindOf(k) === kindOf(start)) continue;
            this.buildRun(group, samples.slice(start, k + 1), from + start, kindOf(start), start === 0 ? this.track.sample(from - 1) : samples[start - 1], k === samples.length - 1 ? this.track.sample(from + samples.length) : samples[k + 1]);
            start = k;
        }
        this.group.add(group);
        const chunk = { index, group };
        this.dress?.(chunk, samples, from);
        return chunk;
    }

    /** A run of one kind: its meshes (`before` and `after`: the samples either side of it, an island's end there if a link). */
    private buildRun(group: THREE.Group, samples: Sample[], from: number, kind: Kind, before: Sample | undefined, after: Sample | undefined): void {
        const half = TRACK_MESH.width / 2;
        const k = TRACK_MESH.kerb;
        const islands = this.track.route.islands;
        const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material) => group.add(new THREE.Mesh(geometry, material));
        // (Walls each side, over the top, down the outside, and the deck under it: going round, so each face faces out.)
        const walls = (e: number): Col[] => {
            const h = ISLAND.wall;
            const t = 0.3;
            const d = -ISLAND.deck;
            return [{ at: e, lift: 0.02 }, { at: e, lift: h }, { at: e + t, lift: h }, { at: e + t, lift: d }, { at: -e - t, lift: d }, { at: -e - t, lift: h }, { at: -e, lift: h }, { at: -e, lift: 0.02 }];
        };
        if (kind === 'tube') {
            const r = ISLAND.tubeRadius;
            const sides = ISLAND.tubeSides;
            const ring: Col[] = Array.from({ length: sides + 1 }, (_, c) => {
                const angle = (c / sides) * Math.PI * 2;
                return { at: Math.cos(angle) * r, lift: ISLAND.tubeLift + Math.sin(angle) * r, u: c / sides };
            });
            const tube = new THREE.Mesh(strip(samples, from, ring, ISLAND.tubeRing, 0, false), this.tube);
            tube.renderOrder = 2;
            group.add(tube);
            return;
        }
        if (kind === 'loop') {
            mesh(strip(samples, from, [{ at: -half, lift: 0 }, { at: half, lift: 0 }], TRACK_MESH.roadRepeat, 0, false), this.loop);
            mesh(strip(samples, from, walls(half + 0.15), TRACK_MESH.kerbRepeat, 0, false), this.wall);
            return;
        }
        mesh(strip(samples, from, [{ at: -half, lift: 0 }, { at: half, lift: 0 }], TRACK_MESH.roadRepeat), this.road);
        mesh(strip(samples, from, [{ at: -half - k, lift: 0.06 }, { at: -half, lift: 0.02 }], TRACK_MESH.kerbRepeat), this.kerb);
        mesh(strip(samples, from, [{ at: half, lift: 0.02 }, { at: half + k, lift: 0.06 }], TRACK_MESH.kerbRepeat), this.kerb);
        if (kind === 'bridge') {
            mesh(strip(samples, from, walls(half + k), TRACK_MESH.kerbRepeat), this.wall);
            return;
        }
        // The land: its top each side (wound to face up: from the outside in on the left), its rock under it.
        const tile = this.look.gridTile;
        mesh(strip(samples, from, (sample) => landProfile(sample, -1, islands).top.reverse(), tile, tile), this.grass);
        mesh(strip(samples, from, (sample) => landProfile(sample, 1, islands).top, tile, tile), this.grass);
        if (!islands) return;
        mesh(strip(samples, from, (sample) => landProfile(sample, -1, islands).rock.reverse(), ISLAND.depth), this.rock);
        mesh(strip(samples, from, (sample) => landProfile(sample, 1, islands).rock, ISLAND.depth), this.rock);
        // (An island's end: its cross-section closed with rock.)
        if (before && before.kind !== 'road') mesh(this.cap(samples[0], islands), this.rock);
        if (after && after.kind !== 'road') mesh(this.cap(samples[samples.length - 1], islands), this.rock);
    }

    /** An island's end closed: its cross-section (the road's top, the land each side, the rock round under) filled from inside it. */
    private cap(sample: Sample, islands: boolean): THREE.BufferGeometry {
        const right = landProfile(sample, 1, islands);
        const left = landProfile(sample, -1, islands);
        // (Round it: the right's top outwards, its rock down to the keel, the left's rock back up, its top in to the road;
        // each shared corner once.)
        const ring: Col[] = [...right.top, ...right.rock.slice(1), ...left.rock.slice(1, -1).reverse(), ...left.top.slice().reverse()];
        const middle = { at: 0, lift: -right.depth * 0.35 };
        const positions: number[] = [];
        const uvs: number[] = [];
        const point = (c: Col) => {
            const p = sample.pos.clone().addScaledVector(sample.right, insideLimit(sample, c.at)).addScaledVector(sample.up, c.lift);
            positions.push(p.x, p.y, p.z);
            uvs.push(Math.max(0, Math.min(1, -c.lift / Math.max(1, right.depth))), 0);
        };
        point(middle);
        ring.forEach(point);
        const index: number[] = [];
        for (let c = 0; c < ring.length; c++) index.push(0, 1 + c, 1 + ((c + 1) % ring.length));
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geometry.setIndex(index);
        geometry.computeVertexNormals();
        return geometry;
    }

    private dispose(chunk: Chunk): void {
        chunk.group.removeFromParent();
        chunk.group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            // (Only the strips' own geometry: scenery shares its models'.)
            if (mesh.isMesh && mesh.userData.ownGeometry !== false && this.materials.has(mesh.material as THREE.Material)) mesh.geometry.dispose();
        });
    }

    /** Another track (every chunk of this one dropped). */
    public setTrack(track: TrackGenerator): void {
        this.clear();
        this.track = track;
    }

    /** Every chunk dropped (a new track). */
    public clear(): void {
        for (const chunk of this.chunks.values()) this.dispose(chunk);
        this.chunks.clear();
    }

    public destroy(): void {
        this.clear();
        for (const material of this.materials) {
            (material as THREE.MeshLambertMaterial).map?.dispose();
            material.dispose();
        }
    }
}
