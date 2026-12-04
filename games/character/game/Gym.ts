import * as THREE from 'three';
import { loader } from '../packs/runtime';
import type { CharacterInstance, HoldPose } from '../packs/types';
import type { CharacterMetrics } from '../packs/types';
import type { FreeController, Ladder, Ledge } from './FreeController';
import { LimbStepper, stepPair } from './LimbStepper';
import { Body, PhysicsWorld, type Collider } from './Physics';
import { Hittable } from './Hittable';
import type { ItemDefinition } from '../weapons/catalog';
import { FocusShopArea } from '../customization/FocusShopArea';
import type { CustomizationOptions } from '../customization/Popup';

type PropKind = 'weapon' | 'egg' | 'giant-egg' | 'crate';

interface Prop {
    kind: PropKind;
    label: string;
    body: Body;
    mesh: THREE.Object3D;
    radius: number;
    itemId?: string;
    /** Resting orientation the mesh settles back to. */
    rest: THREE.Quaternion;
    spin: THREE.Vector3;
}

export interface GymEquipment {
    readonly equippedId: string | undefined;
    readonly changing: boolean;
    equipItem(id?: string): Promise<boolean>;
    catalogItems(): Promise<{ id: string; label: string; url: string }[]>;
}

export interface GymHost {
    scene: THREE.Scene;
    controller: FreeController;
    equipment: GymEquipment;
    character(): CharacterInstance | undefined;
    status(message: string): void;
    report(error: unknown): void;
    canShop(): boolean;
    openShop(section: NonNullable<CustomizationOptions['section']>): Promise<void>;
    closeShop(): void;
}

const COLORS = {
    wood: '#b9814f', crate: '#c98f52', concrete: '#9aa3ad', wall: '#b6a58e', step: '#d6c9b0',
    jump: ['#6b9db2', '#79b38a', '#e0b45a', '#d97c6a', '#9b86c4'], lip: '#ffd34d', boundary: '#7d8f95',
};
const PICK_RANGE = 1.4;
const LADDER_RANGE = 1;
const UP = new THREE.Vector3(0, 1, 0);

function eggGeometry(radius: number): THREE.LatheGeometry {
    const points: THREE.Vector2[] = [];
    for (let i = 0; i <= 20; i++) {
        const t = (i / 20) * Math.PI;
        // Wider at the bottom, pointed at the top.
        points.push(new THREE.Vector2(Math.sin(t) * radius * (1 + 0.12 * Math.cos(t)), -Math.cos(t) * radius * 1.25));
    }
    return new THREE.LatheGeometry(points, 28);
}

interface LadderProp {
    ladder: Ladder;
    material: THREE.MeshStandardMaterial;
    glow: THREE.Mesh;
}

/** Interaction gym: weapons, eggs, crates, jump boxes, stairs, a ladder and a climbing wall on box physics. */
export class Gym {
    public readonly physics = new PhysicsWorld();
    private readonly group = new THREE.Group();
    private readonly props: Prop[] = [];
    private readonly ring: THREE.Mesh;
    private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
    private readonly materials = new Map<string, THREE.MeshStandardMaterial>();
    private held?: Prop;
    private heldWeapon?: Prop;
    private pickupFrom?: THREE.Vector3;
    private nearest?: Prop;
    private readonly ladders: LadderProp[] = [];
    private nearLadder?: LadderProp;
    private readonly hands = { right: new LimbStepper(0.15), left: new LimbStepper(0.15) };
    private readonly feet = { right: new LimbStepper(0.18), left: new LimbStepper(0.18) };
    private limbMode = '';
    private movingPlatform?: { collider: Collider; mesh: THREE.Mesh };
    private platformTime = 0;
    private busy = false;
    private disposed = false;
    private time = 0;
    private prompt = '';
    private readonly targets: Hittable[] = [];
    private readonly reactions: { mesh: THREE.Object3D; material?: THREE.MeshStandardMaterial; time: number; direction: THREE.Vector3 }[] = [];
    private npc?: CharacterInstance;
    private shopkeeper?: CharacterInstance;
    private shopArea?: FocusShopArea;
    private readonly npcAnchor = new THREE.Group();
    private pendingImpact?: { item: ItemDefinition; remaining: number; character: CharacterInstance };
    private readonly sparks: THREE.Points;
    private readonly sparkVelocities: THREE.Vector3[] = [];
    private sparkTime = 0;

    public constructor(private readonly host: GymHost) {
        this.group.name = 'Gym';
        host.scene.add(this.group);
        this.ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 40), new THREE.MeshBasicMaterial({
            color: '#ffe27a', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
        }));
        this.ring.rotation.x = -Math.PI / 2;
        this.ring.visible = false;
        this.group.add(this.ring);
        const sparkGeometry = new THREE.BufferGeometry();
        sparkGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(24), 3));
        this.sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({
            color: '#ffe592', size: 0.13, transparent: true, depthWrite: false,
        }));
        this.sparks.visible = false;
        this.group.add(this.sparks);
        for (let i = 0; i < 8; i++) this.sparkVelocities.push(new THREE.Vector3());
        this.buildLayout();
        this.spawnEggs();
        this.spawnCrates();
        this.spawnTargets();
        void this.spawnNpc().catch(host.report);
        void this.spawnHatShop().catch(host.report);
        void this.spawnWeapons().catch(host.report);
    }

    /** Two-handed carry: no jumping, walking pace only. */
    public get heavy(): boolean { return this.held?.kind === 'giant-egg'; }
    public get promptText(): string { return this.prompt; }
    /** Hanging or on a ladder: the grab action lets go. */
    public get gripping(): boolean { return this.host.controller.mode === 'hang' || this.host.controller.mode === 'ladder'; }
    public get canThrow(): boolean { return !!this.held || !!this.host.equipment.equippedId; }

    private spawnTargets(): void {
        this.sign('HIT TARGETS', 0, 3, -6.8);
        for (const [x, color] of [[-1.6, '#e58a4d'], [1.6, '#5caabc']] as const) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 1.2),
                new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
            mesh.position.set(x, 0.7, -6);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.group.add(mesh);
            const bounds = new THREE.Box3().setFromCenterAndSize(mesh.position, new THREE.Vector3(1.2, 1.4, 1.2));
            this.physics.addStatic(bounds.min.clone(), bounds.max.clone(), false);
            const reaction = { mesh, material: mesh.material, time: 0, direction: new THREE.Vector3() };
            this.reactions.push(reaction);
            this.targets.push(new Hittable('Practice block', () => bounds, (impact) => {
                reaction.direction.copy(impact.direction);
                reaction.time = 0.35;
                mesh.material.emissive.set('#ff9d35');
                mesh.material.emissiveIntensity = 0.8;
            }));
        }
    }

    private async spawnNpc(): Promise<void> {
        const [{ default: pack }, { defaults }] = await Promise.all([import('../packs/block'), import('../customization/catalog')]);
        const npc = await pack.create({ ...defaults(pack), shirt: '#f18536', topPattern: 'stars' });
        if (this.disposed) { npc.dispose(); return; }
        this.npc = npc;
        this.npcAnchor.position.set(3.8, 0, -6);
        this.npcAnchor.add(npc.root);
        this.group.add(this.npcAnchor);
        this.sign('PRACTICE NPC', 3.8, 2.7, -6.2);
        const reaction = { mesh: npc.root, time: 0, direction: new THREE.Vector3() };
        this.reactions.push(reaction);
        this.targets.push(new Hittable('Practice NPC', () => {
            const center = this.npcAnchor.position;
            return new THREE.Box3(new THREE.Vector3(center.x - 0.4, center.y, center.z - 0.35),
                new THREE.Vector3(center.x + 0.4, center.y + npc.metrics.height, center.z + 0.35));
        }, (impact) => {
            reaction.direction.copy(impact.direction).applyAxisAngle(UP, -this.npcAnchor.rotation.y);
            reaction.time = 0.38;
        }));
    }

    private async spawnHatShop(): Promise<void> {
        const [{ default: pack }, { defaults }] = await Promise.all([import('../packs/block'), import('../customization/catalog')]);
        const hat = pack.fields.find((field) => field.id === 'hat')?.options?.find((option) => option.value !== 'none');
        if (!hat) throw new Error('Hat shop NPC needs a hat');
        const keeper = await pack.create({ ...defaults(pack), shirt: '#9b5ce5', topPattern: 'stars', hat: hat.value });
        if (this.disposed) { keeper.dispose(); return; }
        this.shopkeeper = keeper;
        keeper.root.position.set(-5, 0, 4);
        this.group.add(keeper.root);
        this.physics.addStatic(new THREE.Vector3(-5.4, 0, 3.65), new THREE.Vector3(-4.6, keeper.metrics.height, 4.35), false);
        this.sign('HAT SHOP', -5, 2.8, 3.9);
        const zone = new THREE.Box3(new THREE.Vector3(-6.5, 0, 4.6), new THREE.Vector3(-3.5, 2.5, 7.2));
        this.shopArea = new FocusShopArea(zone, 'hats',
            (section) => { void this.host.openShop(section).catch(this.host.report); },
            () => this.host.closeShop());
        const pad = new THREE.Mesh(new THREE.PlaneGeometry(3, 2.6), new THREE.MeshStandardMaterial({
            color: '#b990f4', transparent: true, opacity: 0.65, roughness: 1,
        }));
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(-5, 0.015, 5.9);
        pad.receiveShadow = true;
        this.group.add(pad);
        this.sign('STEP IN TO SHOP', -5, 0.35, 7.1);
    }

    /** Called only when an equipped action actually starts. */
    public attack(item: ItemDefinition): void {
        const character = this.host.character();
        if (!character) return;
        const impactPhase = item.swing.windup + (1 - item.swing.recovery - item.swing.windup) * 0.6;
        this.pendingImpact = { item, character, remaining: item.action === 'shoot' ? 0 : (item.motion === 'procedural'
            ? item.swing.duration * impactPhase / item.speed : 0.22 / item.speed) };
    }

    private resolveImpact(item: ItemDefinition): void {
        const controller = this.host.controller;
        const origin = controller.position.clone().add(new THREE.Vector3(0, 1, 0));
        const range = item.action === 'shoot' ? 24 : 2;
        let best: { target: Hittable; point: THREE.Vector3; distance: number; direction: THREE.Vector3 } | undefined;
        const angles = item.action === 'shoot' ? [0] : [0, -0.2, 0.2, -0.4, 0.4];
        for (const angle of angles) {
            const direction = this.forward().applyAxisAngle(UP, angle);
            const ray = new THREE.Ray(origin, direction);
            for (const target of this.targets) {
                const point = target.intersect(ray, range);
                if (!point) continue;
                const distance = point.distanceTo(origin);
                if (best && distance >= best.distance) continue;
                const blocked = this.physics.colliders().some((collider) => {
                    const hit = ray.intersectBox(new THREE.Box3(collider.min, collider.max), new THREE.Vector3());
                    return hit && hit.distanceTo(origin) + 0.03 < distance;
                });
                if (!blocked) best = { target, point, distance, direction };
            }
        }
        if (best) {
            best.target.hit({ action: item.action, point: best.point, direction: best.direction });
            this.sparks.position.copy(best.point);
            this.sparks.visible = true;
            this.sparkTime = 0.35;
            const material = this.sparks.material as THREE.PointsMaterial;
            material.color.set(item.action === 'shoot' ? '#b7ebff' : '#ffe592');
            material.opacity = 1;
            const positions = this.sparks.geometry.getAttribute('position');
            for (let i = 0; i < this.sparkVelocities.length; i++) {
                const angle = i * Math.PI * 2 / this.sparkVelocities.length;
                this.sparkVelocities[i].set(Math.cos(angle) * 0.7, 0.5 + (i % 3) * 0.25, Math.sin(angle) * 0.7)
                    .addScaledVector(best.direction, -0.5);
                positions.setXYZ(i, 0, 0, 0);
            }
            positions.needsUpdate = true;
            this.host.status(`${item.label} hit ${best.target.label}!`);
        } else this.host.status(`${item.label}: no target in range`);
    }

    private material(color: string): THREE.MeshStandardMaterial {
        let material = this.materials.get(color);
        if (!material) {
            material = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
            this.materials.set(color, material);
        }
        return material;
    }

    private block(x: number, z: number, width: number, depth: number, height: number, color: string, base = 0, ledge = true): void {
        const mesh = new THREE.Mesh(this.unitBox, this.material(color));
        mesh.scale.set(width, height, depth);
        mesh.position.set(x, base + height / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        const min = new THREE.Vector3(x - width / 2, base, z - depth / 2);
        const max = new THREE.Vector3(x + width / 2, base + height, z + depth / 2);
        this.physics.addStatic(min, max, ledge);
        if (ledge && base + height >= 1.2) {
            // Yellow lip frame marks edges that can be grabbed; it sits just proud of the top to avoid z-fighting.
            const top = base + height;
            for (const [lx, lz, lw, ld] of [
                [x, z - depth / 2, width + 0.02, 0.1], [x, z + depth / 2, width + 0.02, 0.1],
                [x - width / 2, z, 0.1, depth + 0.02], [x + width / 2, z, 0.1, depth + 0.02],
            ]) {
                const lip = new THREE.Mesh(this.unitBox, this.material(COLORS.lip));
                lip.scale.set(lw, 0.06, ld);
                lip.position.set(lx, top - 0.027, lz);
                this.group.add(lip);
            }
        }
    }

    private sign(text: string, x: number, y: number, z: number, rotation = 0): void {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('2D canvas is unavailable for gym signs');
        context.fillStyle = 'rgba(23, 37, 61, 0.85)';
        context.beginPath();
        context.roundRect(4, 4, 504, 120, 28);
        context.fill();
        context.fillStyle = '#fff6de';
        context.font = 'bold 64px system-ui, sans-serif';
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(text, 256, 68);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }));
        mesh.position.set(x, y, z);
        mesh.rotation.y = rotation;
        this.group.add(mesh);
    }

    private buildLayout(): void {
        this.physics.addStatic(new THREE.Vector3(-25, -1, -25), new THREE.Vector3(25, 0, 25), false);
        // Boundary walls cannot be grabbed.
        for (const [x, z, w, d] of [[0, -24.8, 50, 0.4], [-15, 24.8, 20, 0.4], [15, 24.8, 20, 0.4], [-24.8, 0, 0.4, 50], [24.8, 0, 0.4, 50]]) {
            this.block(x, z, w, d, 1, COLORS.boundary, 0, false);
        }
        const pad = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshStandardMaterial({ color: '#f3e6c4', roughness: 1 }));
        pad.rotation.x = -Math.PI / 2;
        pad.position.y = 0.01;
        pad.receiveShadow = true;
        this.group.add(pad);

        this.block(-5, -3, 2.8, 0.9, 0.8, COLORS.wood);
        this.sign('WEAPONS', -5, 2.1, -3.6);

        const nest = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 8, 32), new THREE.MeshStandardMaterial({ color: '#d8b56a', roughness: 1 }));
        nest.rotation.x = -Math.PI / 2;
        nest.position.set(5, 0.12, -3);
        nest.receiveShadow = true;
        this.group.add(nest);
        this.sign('EGGS', 5.8, 2.4, -4.6);

        [0.5, 0.9, 1.3, 1.7].forEach((height, i) => this.block(-11 + i * 1.6, -10, 1.4, 1.4, height, COLORS.jump[i]));
        this.block(-4.4, -10, 2.2, 2.2, 2.1, COLORS.jump[4]);
        this.sign('JUMP BOXES', -8, 3.4, -10.8);

        for (let i = 0; i < 9; i++) this.block(6, -7.75 - i * 0.5, 2.4, 0.5, (i + 1) * 0.25, COLORS.step);
        this.block(6, -13.5, 2.4, 3, 2.25, COLORS.concrete);
        this.sign('STAIRS', 6, 3.3, -7.2);

        this.block(-6, -17, 6, 4, 2, COLORS.wall);
        this.block(0, -17, 6, 4, 2.8, COLORS.concrete);
        this.block(6, -17, 6, 4, 2.25, COLORS.wall);
        this.block(0, -18.2, 3, 1.6, 0.9, COLORS.jump[3], 2.8);
        this.sign('CLIMB WALL', -2, 4.4, -14.9);

        this.block(13, -8, 1.2, 6, 2.4, COLORS.wall);
        this.block(13, -14, 1.2, 4, 3.1, COLORS.concrete);
        this.sign('HIGH LEDGES', 11.5, 4.3, -8, -Math.PI / 2);
        this.sign('PUSH CRATES', -10.5, 2.6, -1.2);

        this.block(-17, -14, 4, 4, 4, COLORS.concrete);
        this.ladder(-17, -12, 4);
        this.sign('LADDER', -17, 5.2, -11.9);
        const platform = new THREE.Mesh(this.unitBox, this.material('#61b9cf'));
        platform.scale.set(2.4, 0.4, 2.4);
        platform.position.set(17, 0.5, 3);
        platform.castShadow = true;
        platform.receiveShadow = true;
        this.group.add(platform);
        this.movingPlatform = {
            mesh: platform,
            collider: this.physics.addStatic(new THREE.Vector3(15.8, 0.3, 1.8), new THREE.Vector3(18.2, 0.7, 4.2), false),
        };
        this.sign('MOVING PLATFORM', 17, 2.7, 2.9);
    }

    /** Ladder on the +Z face of the block whose face is at `z`, rising to `top`. */
    private ladder(x: number, z: number, top: number): void {
        const collider = this.physics.colliders().find((box) => box.max.z === z && box.min.x < x && box.max.x > x && box.max.y === top);
        if (!collider) throw new Error('Ladder needs a wall block behind it');
        const width = 0.6;
        const spacing = 0.3;
        const material = new THREE.MeshStandardMaterial({ color: '#8b5a2b', roughness: 0.7, emissive: '#ffd34d', emissiveIntensity: 0 });
        const group = new THREE.Group();
        group.position.set(x, 0, z);
        for (const side of [-1, 1]) {
            const rail = new THREE.Mesh(this.unitBox, material);
            rail.scale.set(0.06, top + 0.5, 0.06);
            rail.position.set(side * width / 2, (top + 0.5) / 2, 0.12);
            rail.castShadow = true;
            group.add(rail);
        }
        const rung = new THREE.CylinderGeometry(0.025, 0.025, width, 10).rotateZ(Math.PI / 2);
        for (let y = spacing; y < top - 0.1; y += spacing) {
            const mesh = new THREE.Mesh(rung, material);
            mesh.position.set(0, y, 0.12);
            mesh.castShadow = true;
            group.add(mesh);
        }
        // Highlight volume shown while the player is close enough to climb on.
        const glow = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.35, top + 0.5), new THREE.MeshBasicMaterial({
            color: '#ffe27a', transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide,
        }));
        glow.position.set(0, (top + 0.5) / 2, 0.2);
        glow.visible = false;
        group.add(glow);
        this.group.add(group);
        this.ladders.push({
            ladder: { collider, base: new THREE.Vector3(x, 0, z), normal: new THREE.Vector3(0, 0, 1), top, width, rungSpacing: spacing },
            material, glow,
        });
    }

    private addProp(prop: Omit<Prop, 'rest' | 'spin'>, position: THREE.Vector3): Prop {
        const full: Prop = { ...prop, rest: prop.mesh.quaternion.clone(), spin: new THREE.Vector3() };
        full.body.position.copy(position);
        this.physics.add(full.body);
        full.mesh.position.copy(position);
        full.mesh.traverse((object) => {
            if (object instanceof THREE.Mesh) {
                object.castShadow = true;
                object.receiveShadow = true;
            }
        });
        this.group.add(full.mesh);
        this.props.push(full);
        return full;
    }

    private spawnEggs(): void {
        const small = [['#f4ecdc', 4.5, -2.6], ['#9fd3e8', 5.5, -2.8], ['#f2a7c3', 5, -3.6]] as const;
        for (const [color, x, z] of small) {
            const radius = 0.13;
            const mesh = new THREE.Mesh(eggGeometry(radius), new THREE.MeshStandardMaterial({ color, roughness: 0.45 }));
            this.addProp({
                kind: 'egg', label: 'egg', mesh, radius,
                body: new Body({ half: new THREE.Vector3(radius, radius * 1.25, radius), mass: 0.5, restitution: 0.3, friction: 2.5 }),
            }, new THREE.Vector3(x, radius * 1.25, z));
        }
        const radius = 0.42;
        const mesh = new THREE.Mesh(eggGeometry(radius), new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.35, metalness: 0.25 }));
        this.addProp({
            kind: 'giant-egg', label: 'giant egg (two hands)', mesh, radius,
            body: new Body({ half: new THREE.Vector3(radius, radius * 1.25, radius), mass: 8, restitution: 0.15, friction: 4 }),
        }, new THREE.Vector3(7.6, radius * 1.25, -5));
    }

    private spawnCrates(): void {
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.9, 0.9, 0.9));
        for (const [x, y, z] of [[-10, 0.45, -3], [-11.4, 0.45, -4.4], [-11.4, 1.35, -4.4], [-12.8, 0.45, -3]]) {
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), this.material(COLORS.crate));
            mesh.add(new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: '#6d4525' })));
            this.addProp({
                kind: 'crate', label: 'crate', mesh, radius: 0.45,
                body: new Body({ half: new THREE.Vector3(0.45, 0.45, 0.45), mass: 6, solid: true, restitution: 0, friction: 10 }),
            }, new THREE.Vector3(x, y, z));
        }
    }

    private async loadWeapon(id: string, label: string, url: string): Promise<Prop> {
        const source = (await loader.loadAsync(url)).scene;
        const inner = new THREE.Group();
        inner.add(source);
        const box = new THREE.Box3().setFromObject(source);
        const size = box.getSize(new THREE.Vector3());
        const scale = 0.85 / Math.max(size.x, size.y, size.z, 1e-4);
        source.scale.multiplyScalar(scale);
        source.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-scale));
        // Tools are authored along +Y; lay them flat on their side.
        inner.rotation.z = Math.PI / 2;
        const mesh = new THREE.Group();
        mesh.add(inner);
        const half = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).multiplyScalar(0.5).max(new THREE.Vector3(0.04, 0.04, 0.04));
        return this.addProp({
            kind: 'weapon', label, mesh, radius: Math.max(half.x, half.z), itemId: id,
            body: new Body({ half, mass: 1, restitution: 0.25, friction: 8 }),
        }, new THREE.Vector3(0, -10, 0));
    }

    private async spawnWeapons(): Promise<void> {
        const items = (await this.host.equipment.catalogItems()).slice(0, 4);
        let index = 0;
        for (const item of items) {
            const prop = await this.loadWeapon(item.id, item.label, item.url);
            if (this.disposed) return;
            const x = -5 - (items.length - 1) * 0.325 + index++ * 0.65;
            prop.mesh.rotation.y = Math.PI / 2;
            prop.mesh.quaternion.setFromEuler(prop.mesh.rotation);
            prop.rest.copy(prop.mesh.quaternion);
            const half = prop.body.half;
            [half.x, half.z] = [half.z, half.x];
            prop.body.position.set(x, 0.8 + half.y + 0.01, -3);
            prop.body.sync();
        }
    }

    private forward(target = new THREE.Vector3()): THREE.Vector3 {
        const heading = this.host.controller.heading;
        return target.set(Math.sin(heading), 0, Math.cos(heading));
    }

    private findNearest(): Prop | undefined {
        const player = this.host.controller.position;
        const forward = this.forward();
        let best: Prop | undefined;
        let bestScore = Infinity;
        for (const prop of this.props) {
            if (prop.kind === 'crate' || prop.body.held) continue;
            const offset = prop.body.position.clone().sub(player);
            if (offset.y < -0.6 || offset.y > 1.4) continue;
            offset.y = 0;
            const distance = offset.length();
            if (distance > PICK_RANGE + prop.radius) continue;
            const score = distance - 0.5 * (distance > 0.001 ? offset.normalize().dot(forward) : 1);
            if (score < bestScore) {
                bestScore = score;
                best = prop;
            }
        }
        return best;
    }

    private ready(): CharacterInstance | undefined {
        const character = this.host.character();
        if (this.busy || this.host.equipment.changing || !character || character.busy || this.host.controller.mode !== 'ground') return undefined;
        return character;
    }

    /** F: let go of a ledge/ladder, climb onto a ladder, pick up the nearest prop, swap, or drop. */
    public interact(): void {
        const controller = this.host.controller;
        if (this.gripping) {
            controller.drop();
            return;
        }
        if (!this.ready()) return;
        if (this.nearLadder && !this.held) {
            if (controller.mountLadder(this.nearLadder.ladder)) this.host.status('On the ladder: W/S or stick up/down to climb. F or LET GO to let go.');
            return;
        }
        if (this.held) {
            this.release(false);
            return;
        }
        const target = this.nearest;
        if (!target) {
            if (this.host.equipment.equippedId) void this.run(() => this.dropWeapon(false));
            else this.host.status('Nothing in reach. Walk up to a weapon or egg.');
            return;
        }
        void this.run(async () => {
            if (this.host.equipment.equippedId) await this.dropWeapon(false);
            if (target.kind === 'weapon') await this.pickWeapon(target);
            else this.pickCarry(target);
        });
    }

    /** Q: throw whatever is held. */
    public throwHeld(): void {
        if (!this.ready()) return;
        if (this.held) this.release(true);
        else if (this.host.equipment.equippedId) void this.run(() => this.dropWeapon(true));
    }

    private async run(task: () => Promise<void>): Promise<void> {
        this.busy = true;
        try { await task(); } catch (error) { this.host.report(error); } finally { this.busy = false; }
    }

    private async pickWeapon(prop: Prop): Promise<void> {
        prop.body.held = true;
        prop.mesh.visible = false;
        this.heldWeapon = prop;
        if (!await this.host.equipment.equipItem(prop.itemId)) {
            this.heldWeapon = undefined;
            this.place(prop, prop.body.position, new THREE.Vector3());
            throw new Error(`Could not equip ${prop.label}`);
        }
        this.host.status(`Picked up ${prop.label}. E to use, F to drop, Q to throw.`);
    }

    private pickCarry(prop: Prop): void {
        const character = this.host.character();
        if (!character) return;
        prop.body.held = true;
        prop.body.velocity.set(0, 0, 0);
        this.held = prop;
        this.pickupFrom = prop.body.position.clone();
        this.host.controller.canGrab = false;
        if (prop.kind === 'giant-egg') this.host.controller.jumpScale = 0;
        this.host.status(prop.kind === 'giant-egg'
            ? 'Hugging the giant egg with both hands: walking pace, no jumping. F to set it down, Q to toss.'
            : 'Holding an egg in one hand. F to drop, Q to throw.');
    }

    private holdPose(prop: Prop): HoldPose {
        return { kind: prop.kind === 'giant-egg' ? 'two-hand' : 'one-hand', radius: prop.radius };
    }

    private place(prop: Prop, position: THREE.Vector3, velocity: THREE.Vector3): void {
        prop.body.held = false;
        prop.body.position.copy(position);
        prop.body.position.y = Math.max(prop.body.position.y, prop.body.half.y);
        prop.body.velocity.copy(velocity);
        prop.body.sync();
        prop.mesh.visible = true;
        prop.mesh.position.copy(prop.body.position);
    }

    private release(thrown: boolean): void {
        const prop = this.held;
        if (!prop) return;
        const controller = this.host.controller;
        const forward = this.forward();
        const giant = prop.kind === 'giant-egg';
        const velocity = thrown
            ? forward.clone().multiplyScalar(giant ? 4 : 8).addScaledVector(UP, giant ? 2.5 : 3.5).add(controller.velocity)
            : forward.clone().multiplyScalar(0.6).addScaledVector(controller.velocity, 0.6);
        const position = prop.mesh.position.clone();
        if (giant && !thrown) {
            position.copy(controller.position).addScaledVector(forward, 0.4 + prop.radius);
            position.y += prop.body.half.y + 0.05;
        }
        this.held = undefined;
        this.place(prop, position, velocity);
        prop.spin.set(0, 0, 0);
        controller.canGrab = true;
        controller.jumpScale = 1;
        this.host.status(thrown ? `Threw the ${prop.label}` : `Put down the ${prop.label}`);
    }

    private async dropWeapon(thrown: boolean): Promise<void> {
        const id = this.host.equipment.equippedId;
        const character = this.host.character();
        if (!id || !character) return;
        const socket = character.root.getObjectByName('WeaponSocket');
        const forward = this.forward();
        const position = socket ? socket.getWorldPosition(new THREE.Vector3())
            : this.host.controller.position.clone().addScaledVector(forward, 0.4).setY(this.host.controller.position.y + 1);
        let prop = this.heldWeapon?.itemId === id ? this.heldWeapon : undefined;
        if (!prop) {
            const item = (await this.host.equipment.catalogItems()).find((entry) => entry.id === id);
            if (!item) throw new Error(`Unknown item: ${id}`);
            prop = await this.loadWeapon(item.id, item.label, item.url);
        }
        this.heldWeapon = undefined;
        await this.host.equipment.equipItem(undefined);
        const right = new THREE.Vector3().crossVectors(UP, forward);
        this.launch(prop, position, thrown);
        prop.spin.copy(thrown ? right.multiplyScalar(-14) : right.multiplyScalar(-3));
        this.host.status(thrown ? `Threw the ${prop.label}` : `Dropped the ${prop.label}`);
    }

    private launch(prop: Prop, position: THREE.Vector3, thrown: boolean): void {
        const forward = this.forward();
        const controller = this.host.controller;
        const velocity = thrown
            ? forward.clone().multiplyScalar(8).addScaledVector(UP, 3).add(controller.velocity)
            : forward.clone().multiplyScalar(1.2).addScaledVector(UP, 1).addScaledVector(controller.velocity, 0.5);
        prop.rest.setFromAxisAngle(UP, controller.heading + Math.PI / 2);
        // Weapons were built lying along local X; keep their footprint axis in sync with the yaw.
        const half = prop.body.half;
        const alongZ = Math.abs(Math.cos(controller.heading)) > Math.abs(Math.sin(controller.heading));
        const long = Math.max(half.x, half.z);
        const short = Math.min(half.x, half.z);
        half.x = alongZ ? short : long;
        half.z = alongZ ? long : short;
        prop.mesh.quaternion.copy(prop.rest);
        this.place(prop, position, velocity);
    }

    /** Before the character update: choose the arm pose for carrying or hanging. */
    public update(delta: number): void {
        this.time += delta;
        if (this.pendingImpact) {
            const pending = this.pendingImpact;
            pending.remaining -= delta;
            if (pending.character !== this.host.character() || this.host.equipment.equippedId !== pending.item.id || !pending.character.busy) {
                this.pendingImpact = undefined;
            } else if (pending.remaining <= 0) {
                this.pendingImpact = undefined;
                this.resolveImpact(pending.item);
            }
        }
        this.npc?.update(delta, 0, true, 0);
        this.shopkeeper?.update(delta, 0, true, 0);
        this.shopArea?.update(this.host.controller.position, this.host.controller.settings.bodyRadius,
            this.host.controller.height, this.host.canShop());
        if (this.sparkTime > 0) {
            this.sparkTime = Math.max(0, this.sparkTime - delta);
            const elapsed = 0.35 - this.sparkTime;
            const positions = this.sparks.geometry.getAttribute('position');
            this.sparkVelocities.forEach((velocity, i) => positions.setXYZ(i, velocity.x * elapsed,
                velocity.y * elapsed - 1.8 * elapsed * elapsed, velocity.z * elapsed));
            positions.needsUpdate = true;
            (this.sparks.material as THREE.PointsMaterial).opacity = this.sparkTime / 0.35;
            this.sparks.visible = this.sparkTime > 0;
        }
        for (const reaction of this.reactions) {
            if (reaction.time <= 0) continue;
            reaction.time = Math.max(0, reaction.time - delta);
            if (reaction.material) reaction.material.emissiveIntensity = reaction.time / 0.35 * 0.8;
            else {
                const amount = Math.sin(reaction.time / 0.38 * Math.PI) * 0.17;
                reaction.mesh.position.copy(reaction.direction).multiplyScalar(amount);
                reaction.mesh.rotation.z = amount * 0.7;
            }
        }
        const character = this.host.character();
        const controller = this.host.controller;
        const equipment = this.host.equipment;
        if (!this.busy && !equipment.changing) {
            // The Equipment list can change the hand directly; keep props consistent with it.
            if (this.heldWeapon && equipment.equippedId !== this.heldWeapon.itemId) {
                const prop = this.heldWeapon;
                this.heldWeapon = undefined;
                this.place(prop, controller.position.clone().addScaledVector(this.forward(), 0.7).setY(controller.position.y + 0.5), new THREE.Vector3());
            }
            if (this.held && equipment.equippedId) this.release(false);
        }
        if (controller.mode !== this.limbMode) {
            this.limbMode = controller.mode;
            for (const limb of [this.hands.right, this.hands.left, this.feet.right, this.feet.left]) limb.reset();
        }
        if (character) {
            const ledge = controller.ledge;
            if (ledge && (controller.mode === 'hang' || controller.mode === 'climb')) character.setHold(this.ledgePose(character.metrics, ledge, delta));
            else if (controller.ladder && controller.mode === 'ladder') character.setHold(this.ladderPose(character.metrics, controller.ladder, delta));
            else if (this.held) {
                character.setHold(this.holdPose(this.held), this.pickupFrom);
                this.pickupFrom = undefined;
            } else character.setHold({ kind: 'none' });
        }
        this.updateLadderHighlight();
        this.nearest = this.held || controller.mode !== 'ground' ? undefined : this.findNearest();
        this.ring.visible = !!this.nearest;
        if (this.nearest) {
            const body = this.nearest.body;
            this.ring.position.set(body.position.x, body.min.y + 0.02, body.position.z);
            this.ring.scale.setScalar(Math.max(0.6, this.nearest.radius * 2.6) * (1 + Math.sin(this.time * 6) * 0.06));
        }
        this.prompt = controller.mode === 'hang'
            ? `${controller.canClimb ? 'SPACE climb up' : 'No room to climb'} · A/D shimmy · F / LET GO to drop`
            : controller.mode === 'ladder' ? 'W/S climb · F / LET GO to drop'
            : this.nearLadder ? 'F climb ladder'
            : this.held ? `F put down ${this.held.label} · Q throw${this.heavy ? ' · heavy: no jump' : ''}`
            : this.nearest ? `F ${equipment.equippedId ? 'swap for' : 'pick up'} ${this.nearest.label}`
            : equipment.equippedId ? 'E use · F drop · Q throw' : '';
    }

    private updateLadderHighlight(): void {
        const controller = this.host.controller;
        this.nearLadder = undefined;
        if (controller.mode === 'ground' && controller.abilities.ladders && !this.held && !this.busy) {
            let best = LADDER_RANGE;
            for (const entry of this.ladders) {
                const { base, normal } = entry.ladder;
                if (Math.abs(controller.position.y - base.y) > 0.3) continue;
                const distance = Math.hypot(controller.position.x - (base.x + normal.x * 0.4), controller.position.z - (base.z + normal.z * 0.4));
                if (distance < best) {
                    best = distance;
                    this.nearLadder = entry;
                }
            }
        }
        const pulse = 0.5 + Math.sin(this.time * 6) * 0.5;
        for (const entry of this.ladders) {
            const near = entry === this.nearLadder;
            entry.glow.visible = near;
            entry.material.emissiveIntensity = near ? 0.25 + pulse * 0.35 : 0;
            if (near && entry.glow.material instanceof THREE.MeshBasicMaterial) entry.glow.material.opacity = 0.14 + pulse * 0.14;
        }
    }

    private axes(): { right: THREE.Vector3; forward: THREE.Vector3 } {
        const heading = this.host.controller.heading;
        return { right: new THREE.Vector3(-Math.cos(heading), 0, Math.sin(heading)), forward: new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)) };
    }

    /** Feet against the wall below a hang, knees slightly bent. */
    private bracedFeet(metrics: CharacterMetrics): { right: THREE.Vector3; left: THREE.Vector3 } {
        const { right, forward } = this.axes();
        const base = this.host.controller.position.clone().addScaledVector(forward, 0.2);
        base.y += metrics.ankle + 0.1;
        return { right: base.clone().addScaledVector(right, metrics.hipWidth / 2), left: base.clone().addScaledVector(right, -metrics.hipWidth / 2) };
    }

    private ledgePose(metrics: CharacterMetrics, ledge: Ledge, delta: number): HoldPose {
        const controller = this.host.controller;
        const { right } = this.axes();
        const width = metrics.shoulderWidth * 0.55 + 0.05;
        const grip = ledge.point.clone().addScaledVector(ledge.normal, -0.04);
        grip.y += 0.03;
        const idealRight = grip.clone().addScaledVector(right, width);
        const idealLeft = grip.clone().addScaledVector(right, -width);
        const braced = this.bracedFeet(metrics);
        const { hands, feet } = this;
        if (controller.mode === 'hang') {
            const moving = Math.abs(controller.climbSpeed) > 0.05;
            const lead = moving ? ledge.tangent.clone().multiplyScalar(Math.sign(controller.climbSpeed) * 0.1) : new THREE.Vector3();
            const threshold = moving ? 0.14 : 0.04;
            stepPair(hands.right, hands.left, idealRight, idealLeft, threshold, lead,
                new THREE.Vector3(0, 0.07, 0).addScaledVector(ledge.normal, 0.05), delta);
            stepPair(feet.right, feet.left, braced.right, braced.left, threshold, lead.clone().multiplyScalar(0.8),
                new THREE.Vector3(0, 0.05, 0).addScaledVector(ledge.normal, 0.1), delta);
        } else {
            // Climbing up: hands stay planted, one foot steps onto the top, then both feet stand.
            if (!hands.right.placed) hands.right.place(idealRight);
            if (!hands.left.placed) hands.left.place(idealLeft);
            const p = controller.climbProgress;
            const stand = (sign: number) => controller.position.clone().addScaledVector(right, sign * metrics.hipWidth / 2).setY(controller.position.y + metrics.ankle);
            const onTop = ledge.point.clone().addScaledVector(ledge.normal, -0.15).addScaledVector(right, metrics.hipWidth / 2);
            onTop.y = ledge.point.y + metrics.ankle;
            feet.right.place(p < 0.3 ? braced.right : p < 0.75 ? onTop : stand(1));
            feet.left.place(p < 0.6 ? braced.left : stand(-1));
        }
        return { kind: 'ledge', right: hands.right.position, left: hands.left.position, rightFoot: feet.right.position, leftFoot: feet.left.position };
    }

    private ladderPose(metrics: CharacterMetrics, ladder: Ladder, delta: number): HoldPose {
        const position = this.host.controller.position;
        const { right } = this.axes();
        const { base, normal, rungSpacing, top } = ladder;
        const count = Math.floor((top - 0.1 - base.y) / rungSpacing);
        // Rung i sits at base + spacing * (i + 1); index `count` is the top edge, -1 the floor.
        const rungY = (index: number) => index >= count ? top : base.y + rungSpacing * (index + 1);
        const nearest = (height: number, parity: number, min: number) => {
            const index = Math.round(((height - base.y) / rungSpacing - 1 - parity) / 2) * 2 + parity;
            return THREE.MathUtils.clamp(index, min, count);
        };
        const handHeight = position.y + metrics.shoulder + 0.3;
        const hand = (parity: number, sign: number) => {
            const index = nearest(handHeight, parity, 0);
            const point = base.clone().addScaledVector(right, sign * ladder.width * 0.35);
            if (index >= count) point.addScaledVector(normal, -0.04).setY(top + 0.03);
            else point.addScaledVector(normal, 0.16).setY(rungY(index) - 0.06);
            return point;
        };
        const foot = (parity: number, sign: number) => {
            const index = nearest(position.y, parity, -1);
            return base.clone().addScaledVector(normal, 0.2).addScaledVector(right, sign * metrics.hipWidth / 2)
                .setY((index < 0 ? base.y : rungY(Math.min(index, count - 1))) + metrics.ankle);
        };
        const { hands, feet } = this;
        const away = normal.clone().multiplyScalar(0.1);
        stepPair(hands.right, hands.left, hand(0, 1), hand(1, -1), 0.05, new THREE.Vector3(), away, delta);
        stepPair(feet.right, feet.left, foot(1, 1), foot(0, -1), 0.05, new THREE.Vector3(), away.clone().setY(0.04), delta);
        return { kind: 'ladder', right: hands.right.position, left: hands.left.position, rightFoot: feet.right.position, leftFoot: feet.left.position };
    }

    public fixedUpdate(delta: number): void {
        this.platformTime += delta;
        if (this.movingPlatform) {
            const x = 17 + Math.sin(this.platformTime * 0.65) * 2.5;
            const y = 0.5 + (Math.sin(this.platformTime * 0.4) + 1) * 0.15;
            const { mesh, collider } = this.movingPlatform;
            mesh.position.set(x, y, 3);
            collider.min.set(x - 1.2, y - 0.2, 1.8);
            collider.max.set(x + 1.2, y + 0.2, 4.2);
        }
        const controller = this.host.controller;
        this.physics.step(delta, {
            position: controller.position, velocity: controller.desired, radius: 0.3, height: controller.height,
        });
    }

    public interrupt(): void {
        if (this.held) this.release(false);
        this.host.controller.drop();
        this.host.character()?.cancelAction();
        this.host.character()?.setHold({ kind: 'none' });
    }

    /** After the character update: move props to their bodies and held props to the hands. */
    public sync(delta: number): void {
        const character = this.host.character();
        const point = new THREE.Vector3();
        for (const prop of this.props) {
            if (prop === this.held) {
                if (character?.holdPoint(point)) {
                    prop.mesh.position.copy(point);
                    prop.body.position.copy(point);
                }
                if (character) prop.mesh.quaternion.copy(character.root.quaternion);
                continue;
            }
            if (prop.body.held) continue;
            const body = prop.body;
            prop.mesh.position.copy(body.position);
            if (prop.kind === 'crate') continue;
            if (prop.kind === 'weapon' && !body.grounded) {
                const angle = prop.spin.length() * delta;
                if (angle > 0) prop.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(prop.spin.clone().normalize(), angle));
                continue;
            }
            const speed = Math.hypot(body.velocity.x, body.velocity.z);
            if (prop.kind !== 'weapon' && speed > 0.15) {
                // Eggs roll along the ground.
                const axis = new THREE.Vector3(body.velocity.z, 0, -body.velocity.x).normalize();
                prop.mesh.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, speed * delta / prop.radius));
            } else prop.mesh.quaternion.slerp(prop.rest, 1 - Math.exp(-(prop.kind === 'weapon' ? 12 : 3) * delta));
        }
    }

    public dispose(): void {
        this.disposed = true;
        this.npc?.dispose();
        this.npc = undefined;
        this.shopkeeper?.dispose();
        this.shopkeeper = undefined;
        this.group.traverse((object) => {
            if (object instanceof THREE.Mesh || object instanceof THREE.LineSegments || object instanceof THREE.Points) {
                object.geometry.dispose();
                for (const material of [object.material].flat()) {
                    for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
                    material.dispose();
                }
            }
        });
        this.group.removeFromParent();
    }
}
