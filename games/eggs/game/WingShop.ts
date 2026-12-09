// WingShop.ts: Egg Run's wings. Stands on the hub's floor (the look of the character package's StandShop: a glowing pad,
// a beam, the item floating over it, its price on a tag), each a pair of wings (assets/models/wings, baked by
// tools/bake-wings.mjs from the library's wing icon) for the sanctuary's coins. Stand on a pad: the big button buys it,
// or wears it if it's yours. The pair worn sits on the player's back, flutters, and flaps on a double jump: any pair
// gives one (the game sets the controller's maxJumps from `worn`). Owned and worn are the save's (Sanctuary.wings).

import * as THREE from 'three';
import { STAND_COLORS, roundRect, type DrawIcon, type StandRarity } from '../../character/customization/StandShop';
import { disposeObject, loader } from '../../character/packs/runtime';
import type { CharacterInstance } from '../../character/packs/types';
import type { Sanctuary } from '../simulator/domain/Sanctuary';
import { EGGS_FX, RIVALS, WINGS } from './EggsConfig';

const urls = import.meta.glob<string>('../assets/models/wings/*.glb', { query: '?url', import: 'default' });

export type WingDesign = (typeof WINGS.designs)[number];

/** The stand you're on: what the big button does. */
export interface WingPrompt { design: WingDesign; action: 'buy' | 'wear' | 'wearing'; price: number; affordable: boolean }

interface Stand {
    design: WingDesign;
    view: THREE.Group;
    pad: THREE.Mesh;
    beam: THREE.Mesh;
    holder: THREE.Group;
    tag: THREE.Sprite;
    canvas: HTMLCanvasElement;
    state: string;
    phase: number;
}

/** How near a pad counts as on it; the floating pair's height and size, its tag's height; the bob and spin. */
const STAND = { reach: 0.95, itemHeight: 3.4, itemSize: 1.5, tagHeight: 2.2, bob: 0.08, spin: 1.2 };

export class WingShop {
    public readonly view = new THREE.Group();
    public active?: WingPrompt;
    /** The stand you're on changed (a sound). */
    public onEnter?: () => void;
    /** Beams of light up from the pads (as the shoe stands had). */
    public beams = true;
    private readonly stands: Stand[] = [];
    private readonly models = new Map<string, Promise<THREE.Object3D>>();
    private on?: Stand;
    private disposed = false;
    /** The pair on the player's back: its id, the two pivots (right, left), the character it's on. */
    private worn?: { id: string; group: THREE.Group; pivots: THREE.Group[]; on: CharacterInstance; token: number };
    private wornToken = 0;
    private flap = 0;
    private clock = 0;

    public constructor(private readonly sanctuary: Sanctuary, private readonly drawIcon: DrawIcon,
        private readonly report: (error: unknown) => void, rivals: boolean) {
        this.view.name = 'WingShop';
        const rows = rivals ? RIVALS.wings : WINGS;
        WINGS.designs.forEach((design, i) => {
            const at = new THREE.Vector3(rows.x + (i % rows.perRow) * rows.gap, 0, rows.rows[Math.floor(i / rows.perRow)] ?? rows.rows[0]);
            this.add(design, at);
        });
    }

    /** The design worn (undefined: none), and how high its second jump goes (the controller's airJumpScale). */
    public get wearing(): WingDesign | undefined { return WINGS.designs.find(d => d.id === this.sanctuary.wingWorn); }

    /** The stand you're on: buys (and wears) or wears. 'poor': not enough coins. */
    public act(): 'bought' | 'worn' | 'poor' | 'none' {
        const prompt = this.active;
        if (!prompt || prompt.action === 'wearing') return 'none';
        if (prompt.action === 'wear') { this.sanctuary.wearWing(prompt.design.id); return 'worn'; }
        return this.sanctuary.buyWing(prompt.design.id, prompt.price).ok ? 'bought' : 'poor';
    }

    /** Each frame: the stands (which you're on, the floating) and the pair on `character`'s back. */
    public update(delta: number, feet: THREE.Vector3, enabled: boolean, character: CharacterInstance | undefined): void {
        this.clock += delta;
        let on: Stand | undefined;
        for (const stand of this.stands) {
            stand.phase += delta;
            stand.holder.position.y = STAND.itemHeight + Math.sin(stand.phase * 2) * STAND.bob;
            stand.holder.rotation.y += delta * STAND.spin;
            stand.beam.visible = this.beams;
            this.refresh(stand);
            const at = stand.view.position;
            if (enabled && Math.hypot(feet.x - at.x, feet.z - at.z) < STAND.reach && Math.abs(feet.y - at.y) < 0.7) on = stand;
        }
        if (on !== this.on) {
            this.on = on;
            if (on) this.onEnter?.();
        }
        this.active = on ? this.prompt(on) : undefined;
        this.dress(character);
        this.animate(delta);
    }

    /** A double jump: the worn pair flaps. */
    public flapNow(): void { this.flap = WINGS.flap.seconds; }

    public dispose(): void {
        this.disposed = true;
        this.worn?.group.removeFromParent();
        for (const stand of this.stands) (stand.tag.material.map as THREE.Texture | null)?.dispose();
        disposeObject(this.view);
        this.view.removeFromParent();
        // (The worn pair shares the models' geometry: the sources go once, here.)
        for (const model of this.models.values()) void model.then(disposeObject).catch(() => undefined);
    }

    private add(design: WingDesign, at: THREE.Vector3): void {
        const color = new THREE.Color(STAND_COLORS[design.rarity as StandRarity]);
        const view = new THREE.Group();
        view.position.copy(at);
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.92, 0.08, 36),
            new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.6 }));
        pad.position.y = 0.04;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 3.9, 24, 1, true), new THREE.MeshBasicMaterial({
            color, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
        beam.position.y = 2.03;
        const holder = new THREE.Group();
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 160;
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
        tag.scale.set(1.4, 0.88, 1);
        tag.position.y = STAND.tagHeight + 0.22;
        view.add(pad, beam, holder, tag);
        this.view.add(view);
        const stand: Stand = { design, view, pad, beam, holder, tag, canvas, state: '', phase: this.stands.length * 0.7 };
        this.stands.push(stand);
        // (The floating pair, STAND.itemSize across, its middle at the holder.)
        void this.pair(design.id).then(pair => {
            if (this.disposed) return;
            pair.scale.setScalar(STAND.itemSize / 2);
            pair.position.y = -STAND.itemSize / 4;
            holder.add(pair);
        }).catch(this.report);
    }

    private prompt(stand: Stand): WingPrompt {
        const design = stand.design;
        const owned = this.sanctuary.ownsWing(design.id);
        const action = owned ? (this.sanctuary.wingWorn === design.id ? 'wearing' : 'wear') : 'buy';
        return { design, action, price: design.price, affordable: owned || this.sanctuary.coins >= design.price };
    }

    /** The tag, redrawn only when what it shows changed: the jumps it gives (a yellow badge) over the price (coin),
     *  OWNED or WEARING. */
    private refresh(stand: Stand): void {
        const prompt = this.prompt(stand);
        const state = `${prompt.action}|${prompt.affordable}`;
        if (state === stand.state) return;
        stand.state = state;
        const context = stand.canvas.getContext('2d')!;
        context.clearRect(0, 0, stand.canvas.width, stand.canvas.height);
        context.font = '800 40px CharacterWardrobe, Arial Black, sans-serif';
        context.textBaseline = 'middle';
        context.textAlign = 'center';
        roundRect(context, 26, 6, 204, 64, 32);
        context.fillStyle = '#ffd23f';
        context.fill();
        context.lineWidth = 5;
        context.strokeStyle = '#5a3a00';
        context.stroke();
        context.fillStyle = '#5a3a00';
        context.fillText(`${stand.design.jumps} JUMPS`, 128, 40);
        context.textAlign = 'left';
        context.translate(0, 80);
        roundRect(context, 4, 4, 248, 72, 34);
        context.fillStyle = prompt.action === 'wearing' ? '#2ec27e' : prompt.action === 'wear' ? '#3a86ff' : '#1f1a2e';
        context.fill();
        context.lineWidth = 5;
        context.strokeStyle = 'rgba(255,255,255,0.85)';
        context.stroke();
        const icon = prompt.action === 'buy' ? 'Economy_Coin' : undefined;
        const text = prompt.action === 'wearing' ? 'WEARING' : prompt.action === 'wear' ? 'OWNED' : shortPrice(prompt.price);
        context.font = '800 44px CharacterWardrobe, Arial Black, sans-serif';
        context.textBaseline = 'middle';
        const width = context.measureText(text).width + (icon ? 58 : 0);
        let x = 128 - width / 2;
        if (icon) { this.drawIcon(context, icon, x, 14, 52); x += 58; }
        context.fillStyle = prompt.affordable ? '#ffffff' : '#ff8a8a';
        context.fillText(text, x, 42);
        context.setTransform(1, 0, 0, 1, 0, 0);
        (stand.tag.material.map as THREE.Texture).needsUpdate = true;
    }

    /** One wing's model (the right one: root bottom-left, tip top-right, facing +z, 1 m across, its middle at 0). */
    private model(id: string): Promise<THREE.Object3D> {
        let model = this.models.get(id);
        if (!model) {
            const url = urls[`../assets/models/wings/${id}.glb`];
            if (!url) return Promise.reject(new Error(`Missing wing: ${id}`));
            model = url().then(href => loader.loadAsync(href)).then(gltf => gltf.scene);
            this.models.set(id, model);
        }
        return model;
    }

    /** A pair, 2 m across (each wing 1 m), in a group: two pivots at the roots (x ±0, right first), tips outward. */
    private async pair(id: string): Promise<THREE.Group & { userData: { pivots: THREE.Group[] } }> {
        const source = await this.model(id);
        const group = new THREE.Group() as THREE.Group & { userData: { pivots: THREE.Group[] } };
        const pivots = [1, -1].map(side => {
            const pivot = new THREE.Group();
            const wing = source.clone(true);
            // (The root, near the icon's bottom-left corner, at the pivot.)
            wing.position.set(0.42, 0.36, 0);
            pivot.add(wing);
            pivot.scale.x = side;
            group.add(pivot);
            return pivot;
        });
        group.userData.pivots = pivots;
        return group;
    }

    /** The worn pair on the character's back (or off): rebuilt when the pair or the character changes. */
    private dress(character: CharacterInstance | undefined): void {
        const id = EGGS_FX.playerWings ? this.sanctuary.wingWorn : undefined;
        if (this.worn && (this.worn.id !== id || this.worn.on !== character)) {
            this.worn.group.removeFromParent();
            this.worn = undefined;
        }
        if (this.worn || !id || !character || this.disposed) return;
        const token = ++this.wornToken;
        const placeholder = { id, group: new THREE.Group(), pivots: [] as THREE.Group[], on: character, token };
        this.worn = placeholder;
        void this.pair(id).then(pair => {
            if (this.disposed || this.worn !== placeholder || token !== this.wornToken) return;
            const scale = character.metrics.height / 1.8;
            const group = placeholder.group;
            group.add(pair);
            pair.scale.setScalar(WINGS.size * scale);
            placeholder.pivots = pair.userData.pivots;
            placeholder.pivots.forEach((pivot, i) => { pivot.position.x = (i ? -1 : 1) * WINGS.root * scale / (WINGS.size * scale); });
            // (Behind the shoulders: the character faces +z, its back is -z.)
            group.position.set(0, character.metrics.shoulder + WINGS.up * scale, -WINGS.back * scale);
            character.root.add(group);
        }).catch(this.report);
    }

    /** The flutter, and the flap after a double jump: the tips, swept back (spread), beat forward and back. */
    private animate(delta: number): void {
        this.flap = Math.max(0, this.flap - delta);
        if (!this.worn) return;
        const moving = EGGS_FX.wingFlap;
        const flutter = moving ? Math.sin(this.clock * WINGS.flutter.speed) * WINGS.flutter.angle : 0;
        const flap = moving && this.flap > 0 ? Math.sin((1 - this.flap / WINGS.flap.seconds) * Math.PI) * WINGS.flap.angle : 0;
        // (The left pivot is mirrored (scale.x -1): its angle the other way round swings it the same way.)
        const angle = WINGS.spread + flutter - flap;
        this.worn.pivots.forEach((pivot, i) => { pivot.rotation.y = i ? -angle : angle; });
    }
}

/** 950, 12.5K, 3.2M: fits a tag. */
function shortPrice(n: number): string {
    if (n < 10000) return `${n}`;
    const [d, s] = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : [1e3, 'K'];
    return `${Math.round(n / d * 10) / 10}${s}`;
}
