import * as THREE from 'three';
import rows from './head-profile.json';

// Matches the exported head's loft, relative to its center, not its head-bone origin.
export function headSection(y: number): { width: number; depth: number } {
    const height = THREE.MathUtils.clamp(y, rows[0][0], rows[rows.length - 1][0]);
    const upper = rows.findIndex((row) => row[0] >= height);
    const a = rows[Math.max(0, upper - 1)];
    const b = rows[upper];
    const t = a === b ? 0 : (height - a[0]) / (b[0] - a[0]);
    return { width: THREE.MathUtils.lerp(a[1], b[1], t), depth: THREE.MathUtils.lerp(a[2], b[2], t) };
}

export function faceSurface(x: number, y: number): number {
    const { width, depth } = headSection(y);
    return depth * Math.max(0, 1 - Math.abs(x / width) ** 5) ** 0.2;
}
