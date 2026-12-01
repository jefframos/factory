// TrackMesh.ts
//
// The track drawn, a chunk at a time (TRACK_MESH.chunk samples each): the road (asphalt, white edge lines, dashed lanes),
// a kerb each side (red and white), and grass beyond (mown stripes, falling away from the road a little), all following
// the samples' frames (banked with the road). Drawn from small canvas textures repeated along it (no assets).

import * as THREE from 'three';
import type { Sample, TrackGenerator } from './TrackGenerator';

/**
 * Its sizes (units): the road's width, how many lanes, the kerbs' width, the grass's each side and how far down its far
 * edge goes, then a bank beyond it falling to the ground below (how wide, how far down); how much of a bend's radius the inside may reach; how many samples a chunk; how long each texture repeat is along it.
 */
export const TRACK_MESH = { width: 11, lanes: 3, kerb: 0.9, grass: 36, fall: 2.5, skirt: 90, skirtDrop: 80, inside: 0.8, chunk: 40, roadRepeat: 10, kerbRepeat: 3, grassRepeat: 16 };

/** The colours. */
const COLORS = { asphalt: '#4b5059', asphaltDark: '#40454d', line: '#f4f4f4', kerbRed: '#e2322f', kerbWhite: '#f4f4f4', grass: 0x5fbf4a, grassDark: 0x52ad40 };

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

/** The road's look: across (u) its edge lines and dashed lanes; along (v) one repeat (a dash and its gap). */
function roadTexture(): THREE.CanvasTexture {
    return canvasTexture((g, w, h) => {
        g.fillStyle = COLORS.asphalt;
        g.fillRect(0, 0, w, h);
        // (A little grain.)
        for (let k = 0; k < 400; k++) {
            g.fillStyle = Math.random() < 0.5 ? COLORS.asphaltDark : '#565b64';
            g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        g.fillStyle = COLORS.line;
        const edge = w * 0.025;
        g.fillRect(w * 0.03, 0, edge, h);
        g.fillRect(w - w * 0.03 - edge, 0, edge, h);
        for (let lane = 1; lane < TRACK_MESH.lanes; lane++) {
            const x = (w * lane) / TRACK_MESH.lanes;
            g.fillRect(x - edge / 2, 0, edge, h * 0.5);
        }
    }, 256, 256);
}

function kerbTexture(): THREE.CanvasTexture {
    return canvasTexture((g, w, h) => {
        g.fillStyle = COLORS.kerbRed;
        g.fillRect(0, 0, w, h / 2);
        g.fillStyle = COLORS.kerbWhite;
        g.fillRect(0, h / 2, w, h / 2);
    }, 8, 64);
}

function grassTexture(): THREE.CanvasTexture {
    const light = `#${new THREE.Color(COLORS.grass).getHexString()}`;
    const dark = `#${new THREE.Color(COLORS.grassDark).getHexString()}`;
    return canvasTexture((g, w, h) => {
        g.fillStyle = light;
        g.fillRect(0, 0, w, h / 2);
        g.fillStyle = dark;
        g.fillRect(0, h / 2, w, h / 2);
    }, 8, 64);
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

/** A strip along the samples: across it, these offsets (right of the middle) at these heights (up from the road); u 0..1 across. */
function strip(samples: Sample[], from: number, across: { at: number; lift: number }[], repeat: number): THREE.BufferGeometry {
    const columns = across.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    const p = new THREE.Vector3();
    samples.forEach((sample, row) => {
        for (let c = 0; c < columns; c++) {
            const { at, lift } = across[c];
            p.copy(sample.pos).addScaledVector(sample.right, insideLimit(sample, at)).addScaledVector(sample.up, lift);
            positions.push(p.x, p.y, p.z);
            uvs.push(c / (columns - 1), (from + row) / repeat);
        }
        if (row === 0) return;
        for (let c = 0; c < columns - 1; c++) {
            const a = (row - 1) * columns + c;
            const b = row * columns + c;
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
    private readonly road: THREE.MeshLambertMaterial;
    private readonly kerb: THREE.MeshLambertMaterial;
    private readonly grass: THREE.MeshLambertMaterial;

    public constructor(private track: TrackGenerator, private readonly dress?: (chunk: Chunk, samples: Sample[], from: number) => void) {
        this.road = new THREE.MeshLambertMaterial({ map: roadTexture() });
        this.kerb = new THREE.MeshLambertMaterial({ map: kerbTexture() });
        this.grass = new THREE.MeshLambertMaterial({ map: grassTexture() });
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

    private build(index: number): Chunk {
        const size = TRACK_MESH.chunk;
        const from = index * size;
        this.track.ensure(from + size + 1);
        const samples = this.track.samples.slice(from - this.track.base, from + size + 1 - this.track.base);
        const half = TRACK_MESH.width / 2;
        const k = TRACK_MESH.kerb;
        const g = TRACK_MESH.grass;
        const group = new THREE.Group();
        const road = new THREE.Mesh(strip(samples, from, [{ at: -half, lift: 0 }, { at: half, lift: 0 }], TRACK_MESH.roadRepeat), this.road);
        const kerbLeft = new THREE.Mesh(strip(samples, from, [{ at: -half - k, lift: 0.06 }, { at: -half, lift: 0.02 }], TRACK_MESH.kerbRepeat), this.kerb);
        const kerbRight = new THREE.Mesh(strip(samples, from, [{ at: half, lift: 0.02 }, { at: half + k, lift: 0.06 }], TRACK_MESH.kerbRepeat), this.kerb);
        const grassLeft = new THREE.Mesh(strip(samples, from, [{ at: -half - k - g - TRACK_MESH.skirt, lift: -TRACK_MESH.skirtDrop }, { at: -half - k - g, lift: -TRACK_MESH.fall }, { at: -half - k - g * 0.3, lift: -0.4 }, { at: -half - k, lift: 0.04 }], TRACK_MESH.grassRepeat), this.grass);
        const grassRight = new THREE.Mesh(strip(samples, from, [{ at: half + k, lift: 0.04 }, { at: half + k + g * 0.3, lift: -0.4 }, { at: half + k + g, lift: -TRACK_MESH.fall }, { at: half + k + g + TRACK_MESH.skirt, lift: -TRACK_MESH.skirtDrop }], TRACK_MESH.grassRepeat), this.grass);
        group.add(road, kerbLeft, kerbRight, grassLeft, grassRight);
        this.group.add(group);
        const chunk = { index, group };
        this.dress?.(chunk, samples, from);
        return chunk;
    }

    private dispose(chunk: Chunk): void {
        chunk.group.removeFromParent();
        chunk.group.traverse((child) => {
            const mesh = child as THREE.Mesh;
            // (Only the strips' own geometry: scenery shares its models'.)
            if (mesh.isMesh && mesh.userData.ownGeometry !== false && (mesh.material === this.road || mesh.material === this.kerb || mesh.material === this.grass)) mesh.geometry.dispose();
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
        for (const material of [this.road, this.kerb, this.grass]) {
            material.map?.dispose();
            material.dispose();
        }
    }
}
