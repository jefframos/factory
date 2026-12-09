import * as THREE from 'three';
import { LAVA_FX } from './LavaConfig';

/**
 * The house's looks, a new one every THEME_EVERY rooms (after each teleporter's locked door): the walls' pattern (a
 * canvas texture laid in world space, so it tiles the same on any size of wall), their colours, the wainscot's and the
 * ceiling's. The first is the plain house the start always had. LAVA_FX.wallThemes off: the plain house all the way.
 */
export const THEME_EVERY = 5;

type Pattern = 'plain' | 'stripes' | 'brick' | 'planks' | 'stone' | 'tiles' | 'blocks' | 'damask';

export interface WallTheme {
    name: string;
    pattern: Pattern;
    /** The walls' base colour and the pattern's lines (mortar, grooves, stripes). */
    wall: string;
    line: string;
    wainscot: string;
    ceiling: string;
    /** How big one pattern tile is (m). */
    tile: number;
}

export const WALL_THEMES: readonly WallTheme[] = [
    { name: 'THE HOUSE', pattern: 'plain', wall: '#e8d6b8', line: '#e8d6b8', wainscot: '#b98c5f', ceiling: '#f4ede0', tile: 4 },
    { name: 'THE NURSERY', pattern: 'stripes', wall: '#a9d8f0', line: '#d9f0fb', wainscot: '#4f8fc0', ceiling: '#f2fbff', tile: 2 },
    { name: 'THE CELLAR', pattern: 'brick', wall: '#b2563b', line: '#d9c7b0', wainscot: '#5a3a2a', ceiling: '#6b5a4c', tile: 2 },
    { name: 'THE CABIN', pattern: 'planks', wall: '#b9814a', line: '#6e4524', wainscot: '#6e4524', ceiling: '#d9b58a', tile: 3 },
    { name: 'THE DUNGEON', pattern: 'stone', wall: '#7c7f86', line: '#3c3e44', wainscot: '#3f4148', ceiling: '#4a4c52', tile: 3 },
    { name: 'THE BATHHOUSE', pattern: 'tiles', wall: '#7fd1c3', line: '#ffffff', wainscot: '#2f8f84', ceiling: '#eafaf7', tile: 1.6 },
    { name: 'THE CASTLE', pattern: 'blocks', wall: '#d7bf8a', line: '#8f7a52', wainscot: '#7a5f3a', ceiling: '#b9a477', tile: 4 },
    { name: 'THE PALACE', pattern: 'damask', wall: '#8e3b6e', line: '#d8a24a', wainscot: '#4b1d3a', ceiling: '#f3dfb0', tile: 2.4 },
];

/** Wing `index`'s look (room n is wing 2(n - 1), its corridor the next: a corridor keeps its room's). */
export function themeOf(wing: number): WallTheme {
    if (!LAVA_FX.wallThemes || wing < 0) return WALL_THEMES[0];
    return WALL_THEMES[Math.floor(Math.floor(wing / 2) / THEME_EVERY) % WALL_THEMES.length];
}

/** Whether wing `index` is the first of a new look (its first room). */
export function themeStarts(wing: number): boolean {
    return LAVA_FX.wallThemes && wing > 0 && wing % 2 === 0 && (wing / 2) % THEME_EVERY === 0;
}

const SIZE = 256;

function drawPattern(theme: WallTheme): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const g = canvas.getContext('2d')!;
    g.fillStyle = theme.wall;
    g.fillRect(0, 0, SIZE, SIZE);
    // (A little speckle on all but the plain house: walls read as a material, not a flat colour.)
    const speckle = (amount: number) => {
        for (let i = 0; i < amount; i++) {
            g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.06)';
            const s = 2 + Math.random() * 5;
            g.fillRect(Math.random() * SIZE, Math.random() * SIZE, s, s);
        }
    };
    const shade = (x: number, y: number, w: number, h: number) => {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + Math.random() * 0.1})`;
        g.fillRect(x, y, w, h);
    };
    g.strokeStyle = g.fillStyle = theme.line;
    switch (theme.pattern) {
        case 'plain': break;
        case 'stripes':
            g.fillStyle = theme.line;
            for (let x = 0; x < SIZE; x += 64) g.fillRect(x, 0, 24, SIZE);
            g.fillStyle = 'rgba(255,255,255,0.35)';
            for (let x = 40; x < SIZE; x += 64) g.fillRect(x, 0, 4, SIZE);
            break;
        case 'brick': {
            const rows = 8, h = SIZE / rows, w = SIZE / 4;
            for (let r = 0; r < rows; r++) {
                const off = r % 2 ? w / 2 : 0;
                for (let c = -1; c < 5; c++) shade(c * w + off + 3, r * h + 3, w - 6, h - 6);
            }
            g.fillStyle = theme.line;
            for (let r = 0; r <= rows; r++) g.fillRect(0, r * h - 3, SIZE, 6);
            for (let r = 0; r < rows; r++) for (let c = 0; c <= 4; c++) g.fillRect(c * w + (r % 2 ? w / 2 : 0) - 3, r * h, 6, h);
            speckle(400);
            break;
        }
        case 'planks': {
            const w = SIZE / 6;
            for (let c = 0; c < 6; c++) {
                shade(c * w, 0, w, SIZE);
                // (The grain: thin wavy lines.)
                g.strokeStyle = 'rgba(80,45,20,0.25)';
                g.lineWidth = 1.5;
                for (let k = 0; k < 3; k++) {
                    g.beginPath();
                    const x0 = c * w + 6 + Math.random() * (w - 12);
                    for (let y = 0; y <= SIZE; y += 16) g.lineTo(x0 + Math.sin(y / 30 + k) * 3, y);
                    g.stroke();
                }
                const cut = Math.random() * SIZE;
                g.fillStyle = theme.line;
                g.fillRect(c * w, cut, w, 3);
            }
            g.fillStyle = theme.line;
            for (let c = 0; c <= 6; c++) g.fillRect(c * w - 2, 0, 4, SIZE);
            break;
        }
        case 'stone': {
            // (Rough blocks of mixed widths, rows of two heights: a dungeon's.)
            let y = 0;
            const heights = [48, 64, 48, 32, 64];
            for (const h of heights) {
                let x = -Math.random() * 40;
                while (x < SIZE) {
                    const w = 48 + Math.random() * 56;
                    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + Math.random() * 0.14})`;
                    g.beginPath();
                    g.roundRect(x + 4, y + 4, w - 8, h - 8, 8);
                    g.fill();
                    g.fillStyle = theme.line;
                    g.fillRect(x - 3, y, 6, h);
                    if (x + w > SIZE) g.fillRect(x + w - SIZE - 3, y, 6, h);
                    x += w;
                }
                g.fillStyle = theme.line;
                g.fillRect(0, y - 3, SIZE, 6);
                y += h;
            }
            speckle(900);
            break;
        }
        case 'tiles': {
            const n = 4, s = SIZE / n;
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) shade(c * s, r * s, s, s);
            g.fillStyle = theme.line;
            for (let i = 0; i <= n; i++) { g.fillRect(i * s - 3, 0, 6, SIZE); g.fillRect(0, i * s - 3, SIZE, 6); }
            g.fillStyle = 'rgba(255,255,255,0.25)';
            for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) g.fillRect(c * s + 8, r * s + 8, s * 0.3, 5);
            break;
        }
        case 'blocks': {
            const rows = 4, h = SIZE / rows, w = SIZE / 2;
            for (let r = 0; r < rows; r++) for (let c = -1; c < 3; c++) shade(c * w + (r % 2 ? w / 2 : 0) + 4, r * h + 4, w - 8, h - 8);
            g.fillStyle = theme.line;
            for (let r = 0; r <= rows; r++) g.fillRect(0, r * h - 4, SIZE, 8);
            for (let r = 0; r < rows; r++) for (let c = 0; c <= 2; c++) g.fillRect(c * w + (r % 2 ? w / 2 : 0) - 4, r * h, 8, h);
            speckle(500);
            break;
        }
        case 'damask': {
            // (Gold diamonds on a deep wall: a palace's paper.)
            g.fillStyle = theme.line;
            const s = SIZE / 2;
            for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
                const cx = c * s + (r % 2 ? s / 2 : 0), cy = r * s - s / 2 + s / 2;
                g.beginPath();
                g.moveTo(cx, cy - 34); g.lineTo(cx + 22, cy); g.lineTo(cx, cy + 34); g.lineTo(cx - 22, cy); g.closePath();
                g.fill();
                g.beginPath();
                g.arc(cx, cy, 6, 0, Math.PI * 2);
                g.fillStyle = theme.wall;
                g.fill();
                g.fillStyle = theme.line;
            }
            g.fillRect(0, 0, SIZE, 3);
            break;
        }
    }
    return canvas;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();

/**
 * A theme's wall material: its pattern laid by world position (the face's two axes; boxes here are all square to the
 * world), so every wall piece, whatever its size, carries it the same size and lined up with the next.
 */
export function wallMaterial(theme: WallTheme): THREE.MeshStandardMaterial {
    const found = materials.get(theme.name);
    if (found) return found;
    const texture = new THREE.CanvasTexture(drawPattern(theme));
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
    material.onBeforeCompile = shader => {
        shader.uniforms.wallMap = { value: texture };
        shader.uniforms.wallTile = { value: theme.tile };
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWallPos;\nvarying vec3 vWallNormal;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWallPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWallNormal = normalize(mat3(modelMatrix) * objectNormal);');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vWallPos;\nvarying vec3 vWallNormal;\nuniform sampler2D wallMap;\nuniform float wallTile;')
            .replace('#include <map_fragment>', `#include <map_fragment>
vec3 wallAxis = abs(vWallNormal);
vec2 wallUv = wallAxis.y > max(wallAxis.x, wallAxis.z) ? vWallPos.xz : (wallAxis.x > wallAxis.z ? vec2(vWallPos.z, vWallPos.y) : vWallPos.xy);
diffuseColor.rgb *= texture2D(wallMap, wallUv / wallTile).rgb;`);
    };
    material.customProgramCacheKey = () => `wall-${theme.name}`;
    materials.set(theme.name, material);
    return material;
}
