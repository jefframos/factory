// Portals.ts
//
// The hub's portal hall: ten portals down its sides, facing in, each to a checkpoint further up (a safe room: you come
// out on its landing, the next room ahead). A portal is
//  - locked (grey) till you've got that far yourself (its room reached once),
//  - then opened with a key (gold till it is: one key each, for good),
//  - then a way up (blue): stand in it, GO.
// Keys: found on the course (a run's hidden gem, the first time), or at the two key stands down the hall's middle (one
// for cash, one for an ad: the economy's key offers). The HUD's button does what the pad you're on offers.

import * as THREE from 'three';
import type { Economy } from '../../character/economy/Economy';
import { loadEconomyModel } from '../../character/economy/EconomyModels';
import { KEY_STANDS, PORTAL_SLOTS, ROOM_NUMBER, WINGS } from './House';
import { roundRect, type DrawIcon } from './HubShop';

/** The key offers (LavaEconomy's keys lane). */
export const KEY_OFFERS = { cash: 'key-cash', ad: 'key-ad' };
export const KEY_CASH_PRICE = 20;

/** Where the portals go: the safe rooms with a room after them, from the second (the first's a room away) on: ten. */
export const PORTAL_WINGS: readonly number[] = WINGS.map((_wing, i) => i)
    .filter(i => WINGS[i].safe && i + 1 < WINGS.length && ROOM_NUMBER[i + 1] > 0).slice(1, 1 + PORTAL_SLOTS.length);

export const PORTALS = { reach: 1.1, colors: { locked: '#7a7f88', key: '#ffc83d', open: '#68dbef' } };

export interface PortalPrompt {
    kind: 'locked' | 'open' | 'go' | 'key-cash' | 'key-ad';
    /** The room you come out before (its number). */
    room: number;
    price: number;
    affordable: boolean;
}

interface Portal {
    wing: number;
    room: number;
    at: THREE.Vector3;
    view: THREE.Group;
    ring: THREE.Mesh;
    swirl: THREE.Mesh;
    material: THREE.MeshStandardMaterial;
    sign: THREE.Sprite;
    canvas: HTMLCanvasElement;
    state: string;
}

export interface PortalsHost {
    economy: Economy;
    /** The furthest room reached (its number). */
    bestRoom(): number;
    /** The sky hub reached before (an old save: its portal counts as reached). */
    skyHub(): boolean;
    /** Off up to safe room `wing`. */
    go(wing: number): Promise<boolean>;
    drawIcon: DrawIcon;
    report(error: unknown): void;
}

export class Portals {
    public readonly view = new THREE.Group();
    public active?: PortalPrompt;
    /** You stepped onto a pad (a sound, say). */
    public onEnter?: () => void;
    private readonly portals: Portal[] = [];
    private readonly keyStands: { kind: 'key-cash' | 'key-ad'; at: THREE.Vector3; holder: THREE.Group; tag: THREE.Sprite; canvas: HTMLCanvasElement; state: string }[] = [];
    private on?: string;
    private clock = 0;

    public constructor(private readonly host: PortalsHost) {
        this.view.name = 'Portals';
        PORTAL_WINGS.forEach((wing, i) => this.portals.push(this.makePortal(wing, PORTAL_SLOTS[i].at, PORTAL_SLOTS[i].facing)));
        this.makeKeyStand('key-cash', KEY_STANDS.cash);
        this.makeKeyStand('key-ad', KEY_STANDS.ad);
    }

    /** What the pad you're on does: open the portal (a key), go, or get a key. 'poor': not enough (show the shop). */
    public async act(): Promise<'done' | 'went' | 'poor' | 'cancelled'> {
        const prompt = this.active;
        if (!prompt || prompt.kind === 'locked') return 'cancelled';
        const economy = this.host.economy;
        if (prompt.kind === 'go') {
            const portal = this.portals.find(portal => portal.room === prompt.room);
            return portal && await this.host.go(portal.wing) ? 'went' : 'cancelled';
        }
        if (!prompt.affordable) return 'poor';
        if (prompt.kind === 'open') {
            const portal = this.portals.find(portal => portal.room === prompt.room)!;
            return await economy.acquireEntitlement(portalId(portal.wing), { currency: 'keys', amount: 1 }) === 'granted' ? 'done' : 'cancelled';
        }
        const result = await economy.claim(prompt.kind === 'key-cash' ? KEY_OFFERS.cash : KEY_OFFERS.ad);
        return result === 'granted' ? 'done' : 'cancelled';
    }

    public update(delta: number, feet: THREE.Vector3, enabled: boolean): void {
        this.clock += delta;
        let on: string | undefined;
        let prompt: PortalPrompt | undefined;
        const near = (at: THREE.Vector3) => enabled && Math.hypot(feet.x - at.x, feet.z - at.z) < PORTALS.reach && Math.abs(feet.y - at.y) < 0.7;
        for (const portal of this.portals) {
            const kind = this.kindOf(portal);
            this.refresh(portal, kind);
            if (kind === 'go') portal.ring.rotation.z += delta * 0.8;
            portal.swirl.rotation.z -= delta * 1.6;
            if (near(portal.at)) {
                on = `portal${portal.wing}`;
                prompt = { kind, room: portal.room, price: 1, affordable: this.host.economy.balance('keys') >= 1 };
            }
        }
        for (const stand of this.keyStands) {
            stand.holder.rotation.y += delta * 1.4;
            stand.holder.position.y = 2.9 + Math.sin(this.clock * 2) * 0.08;
            const cash = stand.kind === 'key-cash';
            const affordable = !cash || this.host.economy.balance('cash') >= KEY_CASH_PRICE;
            const state = `${affordable}`;
            if (state !== stand.state) { stand.state = state; this.drawKeyTag(stand.canvas, cash, affordable); (stand.tag.material.map as THREE.Texture).needsUpdate = true; }
            if (near(stand.at)) { on = stand.kind; prompt = { kind: stand.kind, room: 0, price: cash ? KEY_CASH_PRICE : 0, affordable }; }
        }
        if (on !== this.on) {
            this.on = on;
            if (on) this.onEnter?.();
        }
        this.active = prompt;
    }

    public dispose(): void {
        this.view.traverse(child => {
            if (child instanceof THREE.Sprite) child.material.map?.dispose();
        });
        this.view.removeFromParent();
    }

    private kindOf(portal: Portal): 'locked' | 'open' | 'go' {
        if (this.host.economy.hasEntitlement(portalId(portal.wing))) return 'go';
        const reached = this.host.bestRoom() >= portal.room || (WINGS[portal.wing].name === 'SKY HUB' && this.host.skyHub());
        return reached ? 'open' : 'locked';
    }

    private makePortal(wing: number, at: THREE.Vector3, facing: number): Portal {
        const material = new THREE.MeshStandardMaterial({ color: PORTALS.colors.locked, emissive: '#000000', emissiveIntensity: 1 });
        const view = new THREE.Group();
        view.position.copy(at);
        view.rotation.y = facing;
        // (The ring stands up facing `facing` (the hall's middle): the torus lies in its x-y plane, facing +z.)
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 12, 40), material);
        ring.position.y = 1.4;
        const swirl = new THREE.Mesh(new THREE.CircleGeometry(0.95, 32), new THREE.MeshBasicMaterial({
            color: PORTALS.colors.open, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
        swirl.position.y = 1.4;
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.3, 0.1, 32), material);
        pad.position.y = 0.05;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 96;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        sign.scale.set(1.8, 0.68, 1);
        sign.position.y = 3.05;
        view.add(ring, swirl, pad, sign);
        this.view.add(view);
        return { wing, room: ROOM_NUMBER[wing + 1], at: at.clone(), view, ring, swirl, material, sign, canvas, state: '' };
    }

    private refresh(portal: Portal, kind: 'locked' | 'open' | 'go'): void {
        if (kind === portal.state) return;
        portal.state = kind;
        const color = kind === 'go' ? PORTALS.colors.open : kind === 'open' ? PORTALS.colors.key : PORTALS.colors.locked;
        portal.material.color.set(color);
        portal.material.emissive.set(kind === 'locked' ? '#000000' : color).multiplyScalar(0.45);
        portal.swirl.visible = kind === 'go';
        const context = portal.canvas.getContext('2d')!;
        context.clearRect(0, 0, 256, 96);
        roundRect(context, 4, 4, 248, 88, 30);
        context.fillStyle = kind === 'locked' ? '#3d4048' : '#1f1a2e';
        context.fill();
        context.lineWidth = 5;
        context.strokeStyle = color;
        context.stroke();
        context.font = '800 46px CharacterWardrobe, Arial Black, sans-serif';
        context.textBaseline = 'middle';
        context.textAlign = 'center';
        context.fillStyle = kind === 'locked' ? '#a9adb6' : '#ffffff';
        const label = `ROOM ${portal.room}`;
        if (kind === 'open') {
            // (A key to open it: the key icon by the number.)
            const width = context.measureText(label).width + 56;
            this.host.drawIcon(context, 'Economy_Key', 128 - width / 2, 24, 48);
            context.textAlign = 'left';
            context.fillText(label, 128 - width / 2 + 56, 50);
        } else context.fillText(label, 128, 50);
        (portal.sign.material.map as THREE.Texture).needsUpdate = true;
    }

    private makeKeyStand(kind: 'key-cash' | 'key-ad', at: THREE.Vector3): void {
        const color = new THREE.Color(kind === 'key-ad' ? '#ff5fa2' : '#ffc83d');
        const view = new THREE.Group();
        view.position.copy(at);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.08, 36),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.6 }));
        pad.position.y = 0.04;
        const holder = new THREE.Group();
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 80;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        tag.scale.set(1.4, 0.44, 1);
        tag.position.y = 2.2;
        view.add(pad, holder, tag);
        this.view.add(view);
        this.keyStands.push({ kind, at: at.clone(), holder, tag, canvas, state: '' });
        void loadEconomyModel('key', 0.9).then(model => holder.add(model)).catch(this.host.report);
    }

    private drawKeyTag(canvas: HTMLCanvasElement, cash: boolean, affordable: boolean): void {
        const context = canvas.getContext('2d')!;
        context.clearRect(0, 0, 256, 80);
        roundRect(context, 4, 4, 248, 72, 34);
        context.fillStyle = cash ? '#1f1a2e' : '#ff5fa2';
        context.fill();
        context.lineWidth = 5;
        context.strokeStyle = 'rgba(255,255,255,0.85)';
        context.stroke();
        const text = cash ? `${KEY_CASH_PRICE}` : 'FREE';
        context.font = '800 44px CharacterWardrobe, Arial Black, sans-serif';
        context.textBaseline = 'middle';
        const width = context.measureText(text).width + 58;
        this.host.drawIcon(context, cash ? 'Economy_Cash' : 'ItemIcon_Video', 128 - width / 2, 14, 52);
        context.fillStyle = affordable ? '#ffffff' : '#ff8a8a';
        context.fillText(text, 128 - width / 2 + 58, 42);
    }
}

/** A portal opened (an economy entitlement: saved with the rest). */
export function portalId(wing: number): string { return `portal:${wing}`; }
