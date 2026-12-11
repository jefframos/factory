// VehicleStudio.ts: the Tool Studio's Vehicles mode (tools.html #vehicles-panel). Sets up how a rider looks in each
// vehicle with the character seated in it on the stage: the model and its size, then the seat (where the hips go), the
// hands (the wheel) and where they step off (the legs: the pack's sitting clip), each dragged with a handle or typed; the chase
// camera (previewed with "Rider's camera") and the driving numbers. Save writes vehicles/vehicles.json (the package's
// dev server: /api/vehicles), which the game reads.

import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { CharacterInstance } from '../packs/types';
import { VEHICLES_API } from '../tools/item-editor-meta';
import { Vehicle, VEHICLE_MODELS } from './Vehicle';
import { BLADE_DEFAULTS, CAMERA_DEFAULTS, parseVehicle, parseVehicleCatalog, VEHICLE_DEFAULTS, VEHICLE_KINDS, type VehicleCamera, type VehicleDef, type VehicleKind, type VehiclePoint } from './VehicleTypes';

export interface VehicleStudioHost {
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    canvas: HTMLCanvasElement;
    orbit: OrbitControls;
    character(): CharacterInstance | undefined;
    status(message: string): void;
    report(error: unknown): void;
}

type PointId = 'seat' | 'hands' | 'feet' | 'exit';
const POINTS: readonly { id: PointId; label: string; color: string }[] = [
    { id: 'seat', label: 'Seat (the hips)', color: '#ffd84a' },
    { id: 'hands', label: 'Hands (the wheel / the grips)', color: '#ff6fb5' },
    { id: 'feet', label: 'Feet (a bike\'s pegs)', color: '#5ec8ff' },
    { id: 'exit', label: 'Getting out (beside it)', color: '#6fe07a' },
];
/** The numbers in the panel: [group, key, label, step]. */
const NUMBERS: readonly [('drive' | 'suspension' | 'crash'), string, string, number][] = [
    ['drive', 'speed', 'Top speed (m/s)', 0.5], ['drive', 'reverse', 'Reverse speed (m/s)', 0.5],
    ['drive', 'accel', 'Acceleration (m/s²)', 0.5], ['drive', 'brake', 'Braking (m/s²)', 0.5],
    ['drive', 'turn', 'Turning (rad/s)', 0.1], ['drive', 'turnFrom', 'Full turning from (m/s)', 0.25],
    ['drive', 'lean', 'Lean into turns (rad; 0 none)', 0.05], ['drive', 'hop', 'Hop (m/s up; 0 none)', 0.5],
    ['drive', 'bodyRoll', 'Body roll, a car (rad; 0 none)', 0.01], ['drive', 'drift', 'Handbrake drift (0 none .. 1)', 0.05],
    ['suspension', 'travel', 'Travel (m)', 0.01], ['suspension', 'stiffness', 'Stiffness', 10], ['suspension', 'damping', 'Damping', 1],
    ['crash', 'speed', 'Crash into things at (m/s; 0 never)', 0.5], ['crash', 'landing', 'Crash landing at (m/s down; 0 never)', 0.5],
];
const GROUP_TITLES = { drive: 'Driving', suspension: 'Suspension (a ForkSlider / Swingarm)', crash: 'Crashing (falls apart)' };
const round = (value: number) => Math.round(value * 100) / 100;

function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (!(found instanceof type)) throw new Error(`Missing vehicle studio element: ${id}`);
    return found;
}

export class VehicleStudio {
    private vehicles: VehicleDef[] = [];
    /** Each kind's chase camera (shared by every vehicle of the kind: vehicles.json's `cameras`). */
    private cameras: Record<VehicleKind, VehicleCamera> = structuredClone(CAMERA_DEFAULTS);
    private current?: VehicleDef;
    private vehicle?: Vehicle;
    private building = 0;
    private active = false;
    private chase = false;
    private dirty = false;
    private point: PointId = 'seat';
    private readonly handles = new THREE.Group();
    private readonly gizmo: TransformControls;
    private readonly select = element('vehicle', HTMLSelectElement);
    private readonly fields = element('vehicle-fields', HTMLDivElement);
    private readonly saveButton = element('vehicle-save', HTMLButtonElement);
    private readonly state = element('vehicle-state', HTMLOutputElement);
    private readonly ready: Promise<void>;
    private readonly saved = { position: new THREE.Vector3(), target: new THREE.Vector3() };

    public constructor(private readonly host: VehicleStudioHost) {
        this.gizmo = new TransformControls(host.camera, host.canvas);
        this.gizmo.setSize(0.7);
        this.gizmo.addEventListener('dragging-changed', (event) => { host.orbit.enabled = !event.value && !this.chase; });
        this.gizmo.addEventListener('objectChange', () => this.dragged());
        host.scene.add(this.gizmo.getHelper());
        this.handles.name = 'VehicleHandles';
        this.select.addEventListener('change', () => this.show(this.select.value));
        element('vehicle-new', HTMLButtonElement).addEventListener('click', () => this.addVehicle());
        element('vehicle-chase', HTMLButtonElement).addEventListener('click', () => this.setChase(!this.chase));
        this.saveButton.addEventListener('click', () => { void this.save(); });
        this.ready = this.load();
    }

    public get isActive(): boolean { return this.active; }
    /** The vehicle shown (the meta remembers it). */
    public get selected(): string | undefined { return this.current?.id; }

    private async load(): Promise<void> {
        try {
            const response = await fetch(VEHICLES_API);
            if (!response.ok) throw new Error(`${response.status}`);
            const catalog = parseVehicleCatalog(await response.json());
            this.vehicles = catalog.vehicles;
            this.cameras = catalog.cameras;
        } catch {
            // (Not the package's dev server (no vehicle API). Not imported here as a fallback: Vite would reload the
            // studio on every save.)
            this.saveButton.disabled = true;
            this.state.value = 'The vehicles need the package\'s dev server: npm --prefix games/character run dev (port 8010).';
        }
        this.fillSelect();
    }

    private fillSelect(): void {
        this.select.replaceChildren(...this.vehicles.map((vehicle) => new Option(vehicle.label, vehicle.id)));
        if (this.current) this.select.value = this.current.id;
    }

    /** Into the Vehicles mode (`id`: the vehicle to show), or out of it. */
    public async setActive(active: boolean, id?: string): Promise<void> {
        this.active = active;
        await this.ready;
        if (this.active !== active) return;
        if (active) await this.show(id ?? this.current?.id ?? this.vehicles[0]?.id);
        else {
            this.setChase(false);
            this.gizmo.detach();
            this.handles.removeFromParent();
            this.vehicle?.view.removeFromParent();
            const character = this.host.character();
            if (character) {
                this.vehicle?.unseat(character);
                character.root.position.set(0, 0, 0);
                character.root.quaternion.identity();
            }
        }
    }

    private async show(id: string | undefined): Promise<void> {
        const def = this.vehicles.find((vehicle) => vehicle.id === id) ?? this.vehicles[0];
        if (!def) { this.host.status('No vehicles yet: New makes one.'); return; }
        this.current = def;
        this.select.value = def.id;
        await this.rebuild();
        this.renderFields();
    }

    /** The vehicle's model again (a new model), or just fitted again. */
    private async rebuild(): Promise<void> {
        const def = this.current;
        if (!def) return;
        if (this.vehicle && this.vehicle.def.model === def.model) {
            this.vehicle.fit(def);
            this.placeHandles();
            return;
        }
        const build = ++this.building;
        this.host.status(`Loading ${def.label}...`);
        try {
            const vehicle = await Vehicle.create(def);
            if (build !== this.building || !this.active) { vehicle.dispose(); return; }
            this.vehicle?.dispose();
            this.vehicle = vehicle;
            this.host.scene.add(vehicle.view);
            vehicle.view.add(this.handles);
            this.placeHandles();
            this.host.status(`${def.label}: drag the handles, or type`);
        } catch (error) { this.host.report(error); }
    }

    /** Each frame, before character.update(): the rider in the seat. */
    public update(): void {
        const character = this.host.character();
        if (!this.active || !this.vehicle || !character) return;
        // (The turn preview: the bars turned and the lean, as when riding a curve: the hands should follow.)
        const turn = Number(element('vehicle-turn-preview', HTMLInputElement).value) || 0;
        this.vehicle.view.rotation.set(0, 0, turn * this.vehicle.def.drive.lean, 'YXZ');
        this.vehicle.steer(-turn * 0.45);
        this.vehicle.seat(character);
        // (Its blade where it's set, spinning as it would cutting.)
        this.vehicle.updateBlade(1 / 60, true, 1);
        if (this.chase) {
            const { distance, height } = this.cameras[this.vehicle.def.kind];
            const camera = this.host.camera;
            camera.position.set(0, height, -distance);
            camera.lookAt(0, 1.1, 0);
        }
    }

    // ------------------------------------------------------------ handles

    private placeHandles(): void {
        const def = this.current;
        if (!def) return;
        this.gizmo.detach();
        this.handles.clear();
        for (const { id, color } of POINTS) {
            if (id === 'feet' && !def.feet) continue;
            const value = this.pointOf(def, id);
            for (const mirror of id === 'seat' ? [false] : [false, true]) {
                const handle = new THREE.Mesh(new THREE.SphereGeometry(id === 'seat' ? 0.07 : 0.05, 16, 12),
                    new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
                handle.renderOrder = 10;
                handle.position.set(mirror ? -value.x : value.x, value.y, value.z);
                handle.userData = { id, mirror };
                this.handles.add(handle);
                if (id === this.point && !mirror) this.gizmo.attach(handle);
            }
        }
        this.gizmo.showY = this.point !== 'exit';
    }

    private pointOf(def: VehicleDef, id: PointId): VehiclePoint {
        if (id === 'feet') return def.feet ?? { x: 0.2, y: 0.42, z: -0.05 };
        return id === 'exit' ? { x: def.exit.x, y: 0, z: def.exit.z } : def[id];
    }

    private dragged(): void {
        const def = this.current;
        const handle = this.gizmo.object;
        if (!def || !handle) return;
        const { x, y, z } = handle.position;
        const id = handle.userData.id as PointId;
        if (id === 'exit') { def.exit = { x: round(x), z: round(z) }; handle.position.y = 0; }
        else def[id] = { x: id === 'seat' ? 0 : round(x), y: round(y), z: round(z) };
        if (id === 'seat') handle.position.x = 0;
        // (Its mirror follows.)
        for (const other of this.handles.children) {
            if (other.userData.id === id && other.userData.mirror) other.position.set(-handle.position.x, handle.position.y, handle.position.z);
        }
        this.changed();
        this.renderPoint();
    }

    // ------------------------------------------------------------ the panel

    private renderFields(): void {
        const def = this.current;
        if (!def) return;
        const fields: HTMLElement[] = [];
        const label = (text: string, input: HTMLElement) => {
            const wrap = document.createElement('label');
            wrap.append(text, input);
            return wrap;
        };
        const number = (value: number, step: number, apply: (value: number) => void, min?: number) => {
            const input = document.createElement('input');
            input.type = 'number';
            input.step = String(step);
            if (min !== undefined) input.min = String(min);
            input.value = String(value);
            input.addEventListener('change', () => {
                if (!Number.isFinite(input.valueAsNumber)) return;
                apply(input.valueAsNumber);
                this.changed();
            });
            return input;
        };
        const name = document.createElement('input');
        name.type = 'text';
        name.maxLength = 60;
        name.value = def.label;
        name.addEventListener('change', () => {
            def.label = name.value.trim() || def.id;
            this.fillSelect();
            this.changed();
        });
        const model = document.createElement('select');
        model.append(...VEHICLE_MODELS.map((value) => new Option(value, value)));
        model.value = def.model;
        model.addEventListener('change', () => { def.model = model.value; this.changed(); void this.rebuild(); });
        fields.push(label('Name', name), label('Model (assets/models/vehicles)', model),
            label('Height (m)', number(def.height, 0.05, (value) => { def.height = Math.max(0.1, value); void this.rebuild(); }, 0.1)),
            label('Turn (degrees, so its front faces the arrow)', number(round(THREE.MathUtils.radToDeg(def.rotationY)), 90,
                (value) => { def.rotationY = THREE.MathUtils.degToRad(value); void this.rebuild(); })));
        // The rider's points.
        const rider = document.createElement('fieldset');
        const legend = document.createElement('legend');
        legend.textContent = 'Rider';
        const which = document.createElement('select');
        which.append(...POINTS.map(({ id, label: text }) => new Option(text, id)));
        which.value = this.point;
        which.addEventListener('change', () => {
            this.point = which.value as PointId;
            if (this.point === 'feet' && !def.feet) { def.feet = this.pointOf(def, 'feet'); pegs.checked = true; this.changed(); }
            this.placeHandles();
            this.renderPoint();
        });
        // (Feet on pegs: a bike's; off, the sitting clip's legs (the mower's).)
        const pegs = document.createElement('input');
        pegs.type = 'checkbox';
        pegs.checked = !!def.feet;
        pegs.addEventListener('change', () => {
            if (pegs.checked) def.feet = this.pointOf(def, 'feet');
            else delete def.feet;
            if (!pegs.checked && this.point === 'feet') { this.point = 'seat'; which.value = 'seat'; }
            this.changed();
            this.placeHandles();
            this.renderPoint();
        });
        const pegsLabel = document.createElement('label');
        const pegsRow = document.createElement('span');
        pegsRow.append(pegs, ' Feet on pegs (a bike)');
        pegsLabel.append(pegsRow);
        const xyz = document.createElement('div');
        xyz.id = 'vehicle-xyz';
        const help = document.createElement('p');
        help.className = 'help';
        help.textContent = 'Drag the handle on the stage, or type (m, in the vehicle: +z its front, +x its left). The seat is where the hips sit (the pack\'s sitting pose does the legs). Hands and getting out: the left side; the right mirrors it.';
        rider.append(legend, label('Edit', which), xyz, pegsLabel, help);
        fields.push(rider);
        // (Its kind, and the kind's chase camera: every vehicle of the kind has it.)
        const chase = document.createElement('fieldset');
        const chaseTitle = document.createElement('legend');
        chaseTitle.textContent = 'Chase camera (every one of its kind)';
        const kind = document.createElement('select');
        kind.append(...VEHICLE_KINDS.map((value) => new Option(value, value)));
        kind.value = def.kind;
        kind.addEventListener('change', () => { def.kind = kind.value as VehicleKind; this.changed(); this.renderFields(); });
        const camera = this.cameras[def.kind];
        chase.append(chaseTitle, label('Kind', kind),
            label('Distance behind (m)', number(camera.distance, 0.25, (value) => { camera.distance = Math.max(1, value); }, 1)),
            label('Height (m)', number(camera.height, 0.1, (value) => { camera.height = value; })));
        fields.push(chase);
        for (const group of ['drive', 'suspension', 'crash'] as const) {
            const set = document.createElement('fieldset');
            const title = document.createElement('legend');
            title.textContent = GROUP_TITLES[group];
            set.append(title);
            for (const [inGroup, key, text, step] of NUMBERS) {
                if (inGroup !== group) continue;
                const values = def[group] as unknown as Record<string, number>;
                set.append(label(text, number(values[key], step, (value) => { values[key] = Math.max(0, value); }, 0)));
            }
            fields.push(set);
        }
        // (A mower's blade: Mow's saw, cutting the grass it's driven over (game/GymGrass.ts).)
        const blade = document.createElement('fieldset');
        const bladeTitle = document.createElement('legend');
        bladeTitle.textContent = 'Blade (cuts grass)';
        const cuts = document.createElement('input');
        cuts.type = 'checkbox';
        cuts.checked = !!def.blade;
        const cutsRow = document.createElement('span');
        cutsRow.append(cuts, ' Cuts grass (a mower)');
        const bladeNumbers = document.createElement('div');
        const renderBlade = () => {
            const values = def.blade;
            bladeNumbers.replaceChildren(...(values ? ([['x', 'Across (m; + left)', 0.05], ['z', 'Along (m; + front)', 0.05], ['y', 'Up (m)', 0.02], ['radius', 'Radius (its cutting width / 2)', 0.05]] as const)
                .map(([key, text, step]) => label(text, number(values[key], step, (value) => { values[key] = key === 'radius' ? Math.max(0.05, value) : value; }))) : []));
        };
        cuts.addEventListener('change', () => {
            if (cuts.checked) def.blade = { ...BLADE_DEFAULTS }; else delete def.blade;
            renderBlade();
            this.changed();
        });
        const cutsLabel = document.createElement('label');
        cutsLabel.append(cutsRow);
        renderBlade();
        blade.append(bladeTitle, cutsLabel, bladeNumbers);
        fields.push(blade);
        // (Rails: jumped onto one, it grinds it (game/RailGrind.ts).)
        const rails = document.createElement('fieldset');
        const railsTitle = document.createElement('legend');
        railsTitle.textContent = 'Rails';
        const grinds = document.createElement('input');
        grinds.type = 'checkbox';
        grinds.checked = !!def.grind;
        grinds.addEventListener('change', () => {
            if (grinds.checked) def.grind = true; else delete def.grind;
            this.changed();
        });
        const grindsLabel = document.createElement('label');
        grindsLabel.append(grinds, ' Grinds rails (hopped onto one)');
        rails.append(railsTitle, grindsLabel);
        fields.push(rails);
        this.fields.replaceChildren(...fields);
        this.renderPoint();
    }

    /** The edited point's x / y / z fields. */
    private renderPoint(): void {
        const def = this.current;
        const holder = document.getElementById('vehicle-xyz');
        if (!def || !holder) return;
        const value = this.pointOf(def, this.point);
        const axes = (this.point === 'exit' ? ['x', 'z'] : this.point === 'seat' ? ['y', 'z'] : ['x', 'y', 'z']) as (keyof VehiclePoint)[];
        holder.replaceChildren(...axes.map((axis) => {
            const wrap = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'number';
            input.step = '0.01';
            input.value = String(value[axis]);
            input.addEventListener('change', () => {
                if (!Number.isFinite(input.valueAsNumber)) return;
                if (this.point === 'exit') def.exit = { ...def.exit, [axis]: input.valueAsNumber };
                else def[this.point] = { ...this.pointOf(def, this.point), [axis]: input.valueAsNumber };
                this.changed();
                this.placeHandles();
            });
            wrap.append(axis, input);
            return wrap;
        }));
    }

    private changed(): void {
        this.dirty = true;
        this.state.value = 'Unsaved changes';
    }

    private addVehicle(): void {
        const base = this.current;
        let n = this.vehicles.length + 1;
        while (this.vehicles.some((vehicle) => vehicle.id === `vehicle-${n}`)) n++;
        const def = parseVehicle({
            ...structuredClone(base ?? VEHICLE_DEFAULTS), id: `vehicle-${n}`, label: `Vehicle ${n}`, model: base?.model ?? VEHICLE_MODELS[0],
        });
        this.vehicles.push(def);
        this.fillSelect();
        this.changed();
        void this.show(def.id);
    }

    private setChase(on: boolean): void {
        if (on === this.chase) return;
        const { camera, orbit } = this.host;
        this.chase = on && this.active;
        if (this.chase) {
            this.saved.position.copy(camera.position);
            this.saved.target.copy(orbit.target);
        } else {
            camera.position.copy(this.saved.position);
            orbit.target.copy(this.saved.target);
        }
        orbit.enabled = !this.chase;
        element('vehicle-chase', HTMLButtonElement).textContent = this.chase ? 'Free camera' : "Rider's camera";
    }

    private async save(): Promise<void> {
        try {
            const catalog = parseVehicleCatalog({ version: 1, vehicles: this.vehicles, cameras: this.cameras });
            const response = await fetch(VEHICLES_API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(catalog) });
            const body = await response.json().catch(() => ({})) as { error?: string };
            if (!response.ok) throw new Error(body.error ?? response.statusText);
            this.dirty = false;
            this.state.value = 'Saved to vehicles/vehicles.json';
        } catch (error) {
            this.state.value = `Not saved: ${error instanceof Error ? error.message : String(error)}`;
            this.host.report(error);
        }
    }

    public get unsaved(): boolean { return this.dirty; }

    public dispose(): void {
        this.gizmo.detach();
        this.gizmo.getHelper().removeFromParent();
        this.gizmo.dispose();
        this.vehicle?.dispose();
    }
}
