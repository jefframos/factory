import bundledCatalog from './items.json';
import { DEFAULT_SWING, parseSwing, type SwingSettings } from '../packs/swing-config';

export const ITEM_API = '/__character-items';
export type WeaponAction = 'mine' | 'slash' | 'shoot';
export type Triple = [number, number, number];
export interface ItemFit {
    position: Triple;
    rotation: Triple;
    scale: number;
}
export interface TrailSettings {
    enabled: boolean;
    shape: 'line' | 'sphere';
    length: number;
    radius: number;
    lifetime: number;
    color: string;
    opacity: number;
    emitter: ItemFit;
}
export const DEFAULT_TRAIL: TrailSettings = {
    enabled: true, shape: 'line', length: 0.65, radius: 0.06, lifetime: 0.18,
    color: '#8aeee0', opacity: 0.65,
    emitter: { position: [0, 0.35, 0], rotation: [0, 0, 0], scale: 1 },
};
export interface ItemDefinition {
    id: string;
    label: string;
    asset: string;
    action: WeaponAction;
    hold: 'relaxed' | 'aim';
    speed: number;
    fit: ItemFit;
    fits: Record<string, ItemFit>;
    motion: 'procedural' | 'clip';
    swing: SwingSettings;
    offHand: ItemFit;
    trail: TrailSettings;
}
export interface ItemCatalog { version: 1; items: ItemDefinition[] }
export interface CatalogSnapshot { catalog: ItemCatalog; revision: string }

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validItemId(value: unknown): value is string {
    return typeof value === 'string' && value !== 'none' && /^[a-z][a-z0-9-]{0,63}$/.test(value);
}

function triple(value: unknown, limit: number, label: string): Triple {
    if (!Array.isArray(value) || value.length !== 3
        || !value.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= limit)) {
        throw new Error(`${label} requires three finite numbers between -${limit} and ${limit}`);
    }
    return [value[0], value[1], value[2]];
}

export function parseFit(value: unknown): ItemFit {
    if (!isRecord(value) || typeof value.scale !== 'number' || !Number.isFinite(value.scale)
        || value.scale < 0.001 || value.scale > 20) throw new Error('Item scale must be between 0.001 and 20');
    return {
        position: triple(value.position, 10, 'Position'),
        rotation: triple(value.rotation, 3600, 'Rotation (degrees)'),
        scale: value.scale,
    };
}

export function parseTrail(value: unknown): TrailSettings {
    if (!isRecord(value) || typeof value.enabled !== 'boolean'
        || (value.shape !== 'line' && value.shape !== 'sphere')) throw new Error('Choose a line or sphere trail emitter');
    const number = (key: string, min: number, max: number) => {
        const n = value[key];
        if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`Trail ${key} must be between ${min} and ${max}`);
        return n;
    };
    if (typeof value.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.color)) throw new Error('Trail color must be a hex color');
    return {
        enabled: value.enabled, shape: value.shape, length: number('length', 0.01, 5),
        radius: number('radius', 0.005, 2), lifetime: number('lifetime', 0.03, 1),
        color: value.color, opacity: number('opacity', 0.05, 1), emitter: parseFit(value.emitter),
    };
}

export function parseItem(value: unknown): ItemDefinition {
    if (!isRecord(value) || !validItemId(value.id)) throw new Error('Item ID must start with a lowercase letter and use letters, numbers, or hyphens; "none" is reserved');
    if (typeof value.label !== 'string' || !value.label.trim() || value.label.length > 80) throw new Error('Item name must contain 1-80 characters');
    if (typeof value.asset !== 'string' || !/^[a-z][a-z0-9-]{0,63}\.glb$/.test(value.asset)) throw new Error('Item mesh must be a local GLB filename');
    if (value.action !== 'mine' && value.action !== 'slash' && value.action !== 'shoot') throw new Error('Choose a mining, sword, or shooting animation');
    if (value.hold !== 'relaxed' && value.hold !== 'aim') throw new Error('Choose a relaxed or aiming hold pose');
    if (typeof value.speed !== 'number' || !Number.isFinite(value.speed) || value.speed < 0.1 || value.speed > 3) throw new Error('Animation speed must be between 0.1 and 3');
    if (!isRecord(value.fits)) throw new Error('Item fits must be keyed by character pack');
    const motion = value.motion === undefined ? (value.action === 'shoot' ? 'clip' : 'procedural') : value.motion;
    if (motion !== 'procedural' && motion !== 'clip') throw new Error('Choose procedural swings or an animation clip');
    const fits: Record<string, ItemFit> = {};
    for (const [pack, fit] of Object.entries(value.fits)) {
        if (!validItemId(pack) || ['constructor', 'prototype', '__proto__'].includes(pack)) throw new Error(`Invalid character pack: ${pack}`);
        fits[pack] = parseFit(fit);
    }
    return {
        id: value.id, label: value.label.trim(), asset: value.asset,
        action: value.action, hold: value.hold, speed: value.speed, fit: parseFit(value.fit), fits,
        motion,
        swing: parseSwing(value.swing === undefined ? { ...DEFAULT_SWING, style: value.action === 'mine' ? 'overhead' : 'side', arc: value.action === 'mine' ? 150 : 120 } : value.swing),
        offHand: parseFit(value.offHand === undefined ? { position: [0, -0.15, 0], rotation: [0, 180, 0], scale: 1 } : value.offHand),
        trail: parseTrail(value.trail === undefined ? { ...DEFAULT_TRAIL, enabled: value.action !== 'shoot' } : value.trail),
    };
}

export function parseCatalog(value: unknown): ItemCatalog {
    if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.items)) throw new Error('Unsupported item catalog');
    const items = value.items.map(parseItem);
    if (new Set(items.map((item) => item.id)).size !== items.length) throw new Error('Item IDs must be unique');
    return { version: 1, items };
}

export function fitFor(item: ItemDefinition, pack: string): ItemFit {
    return parseFit(item.fits[pack] ?? item.fit);
}

export const DEFAULT_CATALOG = parseCatalog(bundledCatalog);
