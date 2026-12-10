// EggDesign.ts: what an egg's shell looks like, as data: a pattern, a base colour and an accent, drawn once into a
// canvas texture (cached by the three) that wraps the shell. The base colour is the rarity of what's inside (the
// usual game colours: green, blue, purple, orange, gold, pink), the pattern its biome's (each biome has a pair, a
// species keeps one of them), so a better egg reads from across the lane; the shapes' colour is the species' own
// (ACCENTS, by its place in its biome): no two species of a biome lay the same egg. New looks: add a pattern to
// PATTERNS and a drawing to draw().

import * as THREE from 'three';
import type { Balance, Rarity } from '../../simulator/config/balance';

export type EggPattern = 'spots' | 'hearts' | 'stripes' | 'zigzag' | 'stars' | 'diamonds';
export interface EggDesign { pattern: EggPattern; base: string; accent: string }

export const RARITY_COLORS: Record<Rarity, string> = {
    common: '#6fd24a', uncommon: '#36a9f5', rare: '#a06bff', epic: '#ff8a2b', legendary: '#ffc81f', mythical: '#ff4fa3',
};

/** Each biome's two patterns (by its place in the lane); past the list, round again. */
const PATTERNS: EggPattern[][] = [['spots', 'hearts'], ['zigzag', 'stripes'], ['stars', 'diamonds'],
    // (phase4's lagoon, desert, glacier, volcano: the same shapes, paired anew.)
    ['hearts', 'zigzag'], ['diamonds', 'spots'], ['stars', 'stripes'], ['zigzag', 'hearts']];

/** The shapes' colours, one per species of a biome in order (they all read on every rarity colour). */
const ACCENTS = ['#ffffff', '#ffe94d', '#ff6fb1', '#ff8f3a', '#7ff3ff', '#2b2d6b', '#5b2a12', '#c9ff5c'];

/** The design of an egg holding this species (an unknown id: a plain common one). */
export function eggDesignFor(balance: Balance, speciesId: string): EggDesign {
    const species = balance.species.find(s => s.id === speciesId);
    const biome = Math.max(0, balance.biomes.findIndex(b => b.id === species?.biome));
    const pair = PATTERNS[biome % PATTERNS.length];
    // (Its place among its biome's species: pattern and colour together, never the same pair twice in a biome.)
    const place = Math.max(0, balance.species.filter(s => s.biome === species?.biome).findIndex(s => s.id === speciesId));
    return { pattern: pair[place % pair.length], base: RARITY_COLORS[species?.rarity ?? 'common'], accent: ACCENTS[place % ACCENTS.length] };
}

const textures = new Map<string, THREE.CanvasTexture>();

/** The shell's texture for a design (shared: never dispose it). */
export function eggTexture(design: EggDesign): THREE.CanvasTexture {
    const key = `${design.pattern}|${design.base}|${design.accent}`;
    let texture = textures.get(key);
    if (!texture) {
        texture = new THREE.CanvasTexture(draw(design));
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        textures.set(key, texture);
    }
    return texture;
}

/** 512 × 256: the shell's way round is about twice its height, so shapes stay round. v = 0 is the bottom. */
function draw({ pattern, base, accent }: EggDesign): HTMLCanvasElement {
    const W = 512, H = 256;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d')!;
    c.fillStyle = base;
    c.fillRect(0, 0, W, H);
    // (A darker band low down and a lighter cap: rounder, and the shapes show on both.)
    const shade = c.createLinearGradient(0, 0, 0, H);
    shade.addColorStop(0, 'rgba(255,255,255,0.28)');
    shade.addColorStop(0.45, 'rgba(255,255,255,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.22)');
    c.fillStyle = shade;
    c.fillRect(0, 0, W, H);
    const edge = new THREE.Color(base).multiplyScalar(0.55).getStyle();
    c.lineJoin = c.lineCap = 'round';
    /** Fills a shape in the accent with a dark edge, drawn again across the seam (it wraps round). */
    const paint = (path: (x: number, y: number) => void, x: number, y: number) => {
        for (const dx of [-W, 0, W]) {
            c.beginPath();
            path(x + dx, y);
            c.fillStyle = accent;
            c.strokeStyle = edge;
            c.lineWidth = 7;
            c.stroke();
            c.fill();
        }
    };
    const grid = (rows: number[], per: number, shape: (x: number, y: number) => void) => rows.forEach((y, row) => {
        for (let i = 0; i < per; i++) paint(shape, (i + (row % 2 ? 0.5 : 0)) * (W / per), y);
    });
    const band = (y: number, h: number) => {
        for (const offset of [-h / 2 - 5, h / 2 + 5]) { c.fillStyle = edge; c.fillRect(0, y + offset - 3, W, 6); }
        c.fillStyle = accent;
        c.fillRect(0, y - h / 2, W, h);
    };
    if (pattern === 'spots') grid([60, 120, 185], 6, (x, y) => c.arc(x, y, 20, 0, Math.PI * 2));
    else if (pattern === 'hearts') grid([70, 135, 195], 6, (x, y) => {
        const s = 22;
        c.moveTo(x, y + s);
        c.bezierCurveTo(x - s * 1.6, y - s * 0.2, x - s * 0.6, y - s * 1.3, x, y - s * 0.35);
        c.bezierCurveTo(x + s * 0.6, y - s * 1.3, x + s * 1.6, y - s * 0.2, x, y + s);
    });
    else if (pattern === 'stripes') { band(85, 22); band(150, 30); band(205, 16); }
    else if (pattern === 'zigzag') {
        for (const y of [95, 175]) {
            const step = W / 8, amp = 18;
            c.beginPath();
            c.moveTo(-step, y);
            for (let i = -1; i <= 9; i++) c.lineTo(i * step + step / 2, y + (i % 2 ? amp : -amp));
            c.strokeStyle = edge;
            c.lineWidth = 30;
            c.stroke();
            c.strokeStyle = accent;
            c.lineWidth = 18;
            c.stroke();
        }
    } else if (pattern === 'stars') grid([70, 135, 195], 6, (x, y) => {
        for (let i = 0; i < 10; i++) {
            const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 10 : 24;
            if (i) c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        c.closePath();
    });
    else grid([90, 165], 8, (x, y) => { c.moveTo(x, y - 26); c.lineTo(x + 18, y); c.lineTo(x, y + 26); c.lineTo(x - 18, y); c.closePath(); });
    return canvas;
}
