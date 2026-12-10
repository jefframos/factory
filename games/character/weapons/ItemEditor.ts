import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CharacterInstance, CharacterPack } from '../packs/types';
import { WeaponPreview, itemAssetUrl } from './WeaponPreview';
import { ITEM_API, fitFor, parseFit, parseItem, validItemId, type CatalogSnapshot, type ItemDefinition, type ItemFit } from './catalog';
import { importItem, loadItems, saveItem } from './catalog-client';
import { ItemTrail } from './ItemTrail';
import { applyItemFit, readItemFit } from './transforms';
import { CanvasRecorder } from './CanvasRecorder';
import { KEY_BINDINGS, usesTouchControls } from '../game/Controls';

interface EditorHost {
    scene: THREE.Scene;
    camera: THREE.Camera;
    canvas: HTMLCanvasElement;
    interactionCanvas?: HTMLCanvasElement;
    orbit: OrbitControls;
    character(): CharacterInstance | undefined;
    pack(): CharacterPack | undefined;
    grounded(): boolean;
    canRoll?(): boolean;
    canAct?(): boolean;
    attacked?(item: ItemDefinition): void;
    report(error: unknown): void;
    status(message: string): void;
}

/** The tag for a control's type (a stand-in when the page has no authoring panel). */
const TAGS = new Map<unknown, string>([[HTMLSelectElement, 'select'], [HTMLInputElement, 'input'], [HTMLButtonElement, 'button'],
    [HTMLFieldSetElement, 'fieldset'], [HTMLParagraphElement, 'p'], [HTMLOutputElement, 'output'], [HTMLAnchorElement, 'a']]);

/**
 * A control of the authoring panel (tools.html: the Tool Studio). A page without the panel (the gym: equipment only)
 * gets a detached stand-in, so the editor runs headless there: it equips and uses items, nothing to fit or save.
 */
function element<T extends HTMLElement>(id: string, type: { new(): T }): T {
    const found = document.getElementById(id);
    if (found instanceof type) return found;
    if (found) throw new Error(`Item editor element ${id} is the wrong kind`);
    const standIn = standIns.get(id) ?? document.createElement(TAGS.get(type) ?? 'div');
    if (!(standIn instanceof type)) throw new Error(`Missing item editor element: ${id}`);
    standIns.set(id, standIn);
    return standIn;
}
const standIns = new Map<string, HTMLElement>();

export class ItemEditor {
    private readonly preview: WeaponPreview;
    private readonly gizmo: TransformControls;
    private readonly trail: ItemTrail;
    private readonly recorder: CanvasRecorder;
    private readonly abort = new AbortController();
    private readonly ready: Promise<void>;
    private snapshot?: CatalogSnapshot;
    private readonly items = new Map<string, ItemDefinition>();
    private readonly dirty = new Set<string>();
    private readonly fields = new Map<string, { number: HTMLInputElement; range: HTMLInputElement }>();
    private readonly select = element('weapon', HTMLSelectElement);
    private readonly name = element('item-name', HTMLInputElement);
    private readonly animation = element('item-animation', HTMLSelectElement);
    private readonly hold = element('item-hold', HTMLSelectElement);
    private readonly speed = element('item-speed', HTMLInputElement);
    private readonly motion = element('item-motion', HTMLSelectElement);
    private readonly fitTarget = element('item-fit-target', HTMLSelectElement);
    private readonly markers = element('item-show-markers', HTMLInputElement);
    private readonly freeze = element('item-freeze', HTMLInputElement);
    private readonly showGizmo = element('item-gizmo', HTMLInputElement);
    private readonly editFields = element('item-fields', HTMLFieldSetElement);
    private readonly importFields = element('item-import-fields', HTMLFieldSetElement);
    private readonly use = element('use-weapon', HTMLButtonElement);
    private readonly roll = element('roll', HTMLButtonElement);
    private readonly save = element('item-save', HTMLButtonElement);
    private readonly scope = element('item-scope', HTMLParagraphElement);
    private readonly savedState = element('item-state', HTMLOutputElement);
    private equipping = false;
    private writing = false;
    private equipmentReady = false;
    private disposed = false;
    private token = 0;
    private visible = false;
    private orbitWasEnabled = false;
    private invalidFit = false;
    private invalidMetadata = false;
    private authoringAvailable = false;

    /** Item currently selected for the right hand, if any. */
    public get equippedId(): string | undefined { return this.selected?.id; }
    public get changing(): boolean { return this.equipping; }
    public get actionLabel(): string | undefined {
        return this.selected ? this.selected.action === 'shoot' ? 'FIRE' : this.selected.action === 'mine' ? 'MINE' : 'ATTACK' : undefined;
    }
    public attack(): void { this.perform(); }
    public rollAction(): void { this.perform(true); }
    public setPointerBlocked(blocked: boolean): void { this.gizmo.enabled = !blocked; }

    public async catalogItems(): Promise<{ id: string; label: string; url: string }[]> {
        await this.ready;
        return [...this.items.values()].map((item) => ({ id: item.id, label: item.label, url: this.assetUrl(item.asset) }));
    }

    /** Equips a catalog item (or empties the hand) as if chosen in the Equipment list. */
    public async equipItem(id?: string): Promise<boolean> {
        await this.ready;
        if (this.disposed) return false;
        if (id !== undefined && !this.items.has(id)) throw new Error(`Unknown item: ${id}`);
        this.select.value = id ?? 'none';
        return this.equip();
    }

    public get frozen(): boolean { return this.freeze.checked || this.gizmo.dragging; }
    public get dragging(): boolean { return this.gizmo.dragging; }
    public get playbackRate(): number { return Number(element('item-preview-speed', HTMLSelectElement).value) || 1; }
    private get selected(): ItemDefinition | undefined { return this.items.get(this.select.value); }
    private get editTarget(): THREE.Object3D | undefined {
        return this.fitTarget.value === 'trail' ? this.trail.emitter
            : this.fitTarget.value === 'support' ? this.preview.supportTarget : this.preview.target;
    }

    private assetUrl(asset: string): string {
        return this.authoringAvailable ? `${ITEM_API}/assets/${encodeURIComponent(asset)}` : itemAssetUrl(asset);
    }

    private currentFit(item: ItemDefinition, pack: string): ItemFit {
        return this.fitTarget.value === 'trail' ? item.trail.emitter
            : this.fitTarget.value === 'support' ? item.offHand : fitFor(item, pack);
    }

    public constructor(private readonly host: EditorHost) {
        this.preview = new WeaponPreview((asset) => this.assetUrl(asset));
        this.trail = new ItemTrail(host.scene);
        this.recorder = new CanvasRecorder(host.canvas, element('item-record', HTMLButtonElement),
            element('item-download-video', HTMLAnchorElement), host.status, host.report);
        this.gizmo = new TransformControls(host.camera, host.interactionCanvas ?? host.canvas);
        this.gizmo.setSize(0.65);
        host.scene.add(this.gizmo.getHelper());
        const options = { signal: this.abort.signal };
        this.buildTransformFields();
        this.select.addEventListener('change', () => { void this.equip(); }, options);
        const detailIds = [
            'swing-style', 'swing-hands', 'swing-duration', 'swing-arc', 'swing-reach', 'swing-height', 'swing-windup', 'swing-recovery', 'swing-body',
            'trail-enabled', 'trail-shape', 'trail-length', 'trail-radius', 'trail-lifetime', 'trail-color', 'trail-opacity',
        ];
        for (const control of [this.name, this.animation, this.hold, this.speed, this.motion, ...detailIds.map((id) => element(id, HTMLElement))]) {
            control.addEventListener('change', () => {
                const item = this.selected;
                if (!item) return;
                try {
                    const next = parseItem({
                        ...item, label: this.name.value, action: this.animation.value,
                        hold: this.hold.value, speed: this.speed.valueAsNumber, motion: this.motion.value,
                        swing: {
                            style: element('swing-style', HTMLSelectElement).value,
                            hands: element('swing-hands', HTMLSelectElement).value,
                            ...Object.fromEntries(['duration', 'arc', 'reach', 'height', 'windup', 'recovery', 'body'].map((key) => [key, element(`swing-${key}`, HTMLInputElement).valueAsNumber])),
                        },
                        trail: {
                            ...item.trail,
                            enabled: element('trail-enabled', HTMLInputElement).checked,
                            shape: element('trail-shape', HTMLSelectElement).value,
                            color: element('trail-color', HTMLInputElement).value,
                            ...Object.fromEntries(['length', 'radius', 'lifetime', 'opacity'].map((key) => [key, element(`trail-${key}`, HTMLInputElement).valueAsNumber])),
                        },
                    });
                    this.items.set(next.id, next);
                    this.invalidMetadata = false;
                    this.select.selectedOptions[0].textContent = next.label;
                    this.markDirty(next);
                    if (next.action !== item.action || next.motion !== item.motion) void this.equip();
                    else {
                        host.character()?.setArmed(next.hold === 'aim');
                        this.applyStance(next);
                        this.trail.configure(next.trail);
                        this.updateGizmo();
                        host.status(`Unsaved settings for ${next.label}`);
                    }
                } catch (error) { this.invalidMetadata = true; host.report(error); }
            }, options);
        }
        this.showGizmo.addEventListener('change', () => this.updateGizmo(), options);
        this.markers.addEventListener('change', () => this.updateGizmo(), options);
        this.fitTarget.addEventListener('change', () => {
            const item = this.selected;
            const pack = host.pack();
            if (item && pack) {
                this.showFit(this.currentFit(item, pack.id));
                this.invalidFit = false;
            }
            this.updateGizmo();
        }, options);
        for (const mode of ['translate', 'rotate'] as const) {
            element(`item-${mode}`, HTMLButtonElement).addEventListener('click', () => {
                this.showGizmo.checked = true;
                this.gizmo.setMode(mode);
                this.gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
                this.updateGizmo();
            }, options);
        }
        this.gizmo.addEventListener('dragging-changed', (event) => {
            if (event.value === true) {
                this.orbitWasEnabled = host.orbit.enabled;
                host.orbit.enabled = false;
                this.freeze.checked = true;
            } else {
                host.orbit.enabled = this.orbitWasEnabled;
            }
        });
        this.gizmo.addEventListener('objectChange', () => {
            const target = this.editTarget;
            if (!target) return;
            this.editFit(readItemFit(target));
        });
        this.use.addEventListener('click', () => this.perform(), options);
        element('item-stop', HTMLButtonElement).addEventListener('click', () => {
            host.character()?.cancelAction();
            this.freeze.checked = false;
            this.trail.resetHistory();
            if (this.selected) this.applyStance(this.selected);
        }, options);
        this.roll.addEventListener('click', () => this.perform(true), options);
        this.save.addEventListener('click', () => { void this.bake(); }, options);
        element('item-export', HTMLButtonElement).addEventListener('click', () => this.exportItem(), options);
        element('item-reset-fit', HTMLButtonElement).addEventListener('click', () => {
            const saved = this.snapshot?.catalog.items.find((item) => item.id === this.selected?.id);
            const pack = host.pack();
            const item = this.selected;
            if (saved && pack && item) {
                if (this.fitTarget.value === 'trail') item.trail.emitter = parseFit(saved.trail.emitter);
                else if (this.fitTarget.value === 'support') item.offHand = parseFit(saved.offHand);
                else if (saved.fits[pack.id]) item.fits[pack.id] = parseFit(saved.fits[pack.id]);
                else delete item.fits[pack.id];
                const fit = this.currentFit(item, pack.id);
                if (this.editTarget) applyItemFit(this.editTarget, fit);
                this.trail.resetHistory();
                this.showFit(fit);
                this.invalidFit = false;
                this.markDirty(item);
            }
        }, options);
        element('item-import', HTMLButtonElement).addEventListener('click', () => { void this.addItem(); }, options);
        element('item-file', HTMLInputElement).addEventListener('change', () => {
            const file = element('item-file', HTMLInputElement).files?.[0];
            if (!file) return;
            element('item-new-name', HTMLInputElement).value = file.name.replace(/\.glb$/i, '').replace(/[-_]/g, ' ');
            element('item-new-id', HTMLInputElement).value = file.name.replace(/\.glb$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
        }, options);
        window.addEventListener('keydown', (event) => {
            if (usesTouchControls() || this.host.canAct?.() === false || event.repeat || event.ctrlKey || event.altKey || event.metaKey
                || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement
                || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLElement && event.target.isContentEditable) return;
            if (event.code === KEY_BINDINGS.attack || event.code === KEY_BINDINGS.roll) {
                event.preventDefault();
                this.perform(event.code === KEY_BINDINGS.roll);
            }
        }, options);
        window.addEventListener('beforeunload', (event) => {
            if (this.dirty.size) {
                event.preventDefault();
                event.returnValue = '';
            }
        }, options);
        this.ready = loadItems().then((snapshot) => {
            if (this.disposed) return;
            this.authoringAvailable = snapshot.authoring;
            element('item-preview-notice', HTMLParagraphElement).hidden = snapshot.authoring;
            this.snapshot = snapshot;
            // (Empty hands first: the gym's stand-in list has no options of its own, and without this one a select
            // set to 'none' falls back to its first item, so dropping the first catalog item re-equipped it.)
            if (![...this.select.options].some((option) => option.value === 'none')) this.select.add(new Option('Empty hands', 'none'), 0);
            for (const item of snapshot.catalog.items) {
                this.items.set(item.id, parseItem(item));
                this.select.add(new Option(item.label, item.id));
            }
        });
        void this.ready.catch(host.report);
    }

    private buildTransformFields(): void {
        const container = element('item-transform', HTMLDivElement);
        const specs = [
            ...['x', 'y', 'z'].map((axis) => ({ key: axis, label: `Position ${axis.toUpperCase()}`, min: -1, max: 1, step: 0.005, limit: 10 })),
            ...['x', 'y', 'z'].map((axis) => ({ key: `r${axis}`, label: `Rotation ${axis.toUpperCase()}`, min: -180, max: 180, step: 1, limit: 3600 })),
            { key: 'scale', label: 'Scale', min: 0.02, max: 3, step: 0.01, limit: 20 },
        ];
        for (const spec of specs) {
            const label = document.createElement('label');
            label.textContent = spec.label;
            const row = document.createElement('span');
            row.className = 'fit-row';
            const range = document.createElement('input');
            range.type = 'range';
            range.min = String(spec.min);
            range.max = String(spec.max);
            range.step = String(spec.step);
            range.setAttribute('aria-label', spec.label);
            const number = document.createElement('input');
            number.type = 'number';
            number.min = String(spec.key === 'scale' ? 0.001 : -spec.limit);
            number.max = String(spec.limit);
            number.step = String(spec.step);
            number.setAttribute('aria-label', `${spec.label} exact value`);
            this.fields.set(spec.key, { number, range });
            for (const input of [range, number]) {
                input.addEventListener('input', () => {
                    if (input === range) number.value = range.value;
                    const value = (key: string) => this.fields.get(key)!.number.valueAsNumber;
                    this.editFit({
                        position: [value('x'), value('y'), value('z')],
                        rotation: [value('rx'), value('ry'), value('rz')], scale: value('scale'),
                    });
                }, { signal: this.abort.signal });
            }
            row.append(range, number);
            label.append(row);
            container.append(label);
        }
    }

    private showFit(fit: ItemFit): void {
        const values = [...fit.position, ...fit.rotation, fit.scale];
        [...this.fields.values()].forEach(({ number, range }, index) => {
            const value = values[index];
            if (document.activeElement !== number) number.value = String(Number(value.toFixed(5)));
            range.min = String(Math.min(Number(range.min), value));
            range.max = String(Math.max(Number(range.max), value));
            range.value = String(value);
        });
    }

    private editFit(value: unknown): void {
        const item = this.selected;
        const pack = this.host.pack();
        if (!item || !pack) return;
        try {
            const fit = parseFit(value);
            this.invalidFit = false;
            if (this.fitTarget.value === 'trail') item.trail.emitter = fit;
            else if (this.fitTarget.value === 'support') item.offHand = fit;
            else item.fits[pack.id] = fit;
            if (this.editTarget) applyItemFit(this.editTarget, fit);
            this.trail.resetHistory();
            this.showFit(fit);
            this.markDirty(item);
            this.host.status(`Unsaved ${this.fitTarget.selectedOptions[0].text} fit for ${item.label}`);
        } catch (error) {
            this.invalidFit = true;
            if (this.editTarget) applyItemFit(this.editTarget, this.currentFit(item, pack.id));
            this.host.report(error);
        }
    }

    private markDirty(item: ItemDefinition): void {
        const saved = this.snapshot?.catalog.items.find((entry) => entry.id === item.id);
        if (JSON.stringify(saved) === JSON.stringify(item)) this.dirty.delete(item.id);
        else this.dirty.add(item.id);
        this.savedState.value = this.dirty.has(item.id) ? 'Unsaved item edits' : 'Saved in project';
    }

    private applyStance(item: ItemDefinition): void {
        this.host.character()?.setSwingStance(item.motion === 'procedural' ? item.swing : undefined, this.preview.supportTarget);
    }

    public async equip(): Promise<boolean> {
        const token = ++this.token;
        this.equipping = true;
        this.equipmentReady = false;
        this.gizmo.detach();
        try {
            await this.ready;
            if (this.disposed || token !== this.token) return false;
            const character = this.host.character();
            const pack = this.host.pack();
            if (!character || !pack) return false;
            const item = this.selected;
            character.cancelAction();
            character.setArmed(false);
            this.trail.clear();
            await this.preview.equip(character.root, item, item ? fitFor(item, pack.id) : undefined);
            if (this.disposed || token !== this.token) return false;
            character.setArmed(item?.hold === 'aim');
            this.invalidFit = false;
            this.invalidMetadata = false;
            this.equipmentReady = true;
            this.use.textContent = item ? 'Preview action (E)' : 'Equip an item';
            if (item) {
                this.name.value = item.label;
                this.animation.value = item.action;
                this.hold.value = item.hold;
                this.speed.value = String(item.speed);
                this.motion.value = item.motion;
                element('swing-style', HTMLSelectElement).value = item.swing.style;
                element('swing-hands', HTMLSelectElement).value = item.swing.hands;
                for (const key of ['duration', 'arc', 'reach', 'height', 'windup', 'recovery', 'body'] as const) {
                    element(`swing-${key}`, HTMLInputElement).value = String(item.swing[key]);
                }
                element('trail-enabled', HTMLInputElement).checked = item.trail.enabled;
                element('trail-shape', HTMLSelectElement).value = item.trail.shape;
                element('trail-color', HTMLInputElement).value = item.trail.color;
                for (const key of ['length', 'radius', 'lifetime', 'opacity'] as const) {
                    element(`trail-${key}`, HTMLInputElement).value = String(item.trail[key]);
                }
                if (this.preview.target) this.trail.bind(this.preview.target, item.trail);
                this.applyStance(item);
                this.scope.textContent = `Fit: ${pack.label} (${pack.id}). Mesh: ${item.asset}`;
                this.showFit(this.currentFit(item, pack.id));
                this.markDirty(item);
            } else {
                this.freeze.checked = false;
                this.scope.textContent = 'Import or select an item to edit its hand fit.';
                this.savedState.value = '';
            }
            this.updateGizmo();
            this.host.status(item ? `${item.label} equipped` : 'Empty hands');
            return true;
        } catch (error) {
            if (!this.disposed && token === this.token) this.host.report(error);
            else console.error('Superseded item load failed:', error);
            return false;
        } finally {
            if (token === this.token) this.equipping = false;
        }
    }

    private stowed = false;
    /** Put away (driving a vehicle): the item hidden, the hands free (no stance, not aiming); back in hand when false. */
    public setStowed(stowed: boolean): void {
        if (stowed === this.stowed) return;
        this.stowed = stowed;
        const character = this.host.character();
        const item = this.selected;
        if (this.preview.target) this.preview.target.visible = !stowed;
        this.trail.clear();
        if (stowed) {
            character?.cancelAction();
            character?.setArmed(false);
            character?.setSwingStance(undefined);
        } else if (item) {
            character?.setArmed(item.hold === 'aim');
            this.applyStance(item);
        }
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.updateGizmo();
    }

    public detach(): void {
        ++this.token;
        this.equipmentReady = false;
        this.gizmo.detach();
        this.host.character()?.cancelAction();
        this.trail.clear();
        this.preview.dispose();
    }

    private updateGizmo(): void {
        this.trail.showHelper(this.visible && this.markers.checked && !!this.selected);
        if (this.preview.supportTarget) this.preview.supportTarget.visible = this.visible && this.markers.checked
            && (this.selected?.swing.hands === 'two' || this.fitTarget.value === 'support');
        if (this.visible && this.showGizmo.checked && this.editTarget && this.equipmentReady) {
            this.gizmo.attach(this.editTarget);
        } else this.gizmo.detach();
    }

    private perform(roll = false): void {
        if (this.host.canAct?.() === false) return;
        if (roll && this.host.canRoll && !this.host.canRoll()) {
            this.host.status('Rolling is disabled in this game');
            return;
        }
        const character = this.host.character();
        const item = this.selected;
        if (!character || !this.host.pack() || this.equipping || this.writing || !this.equipmentReady || !this.host.grounded() || character.busy) {
            this.host.status('Wait until the character is ready and grounded; unpause a frozen action to finish it');
            return;
        }
        if (!roll && !item) {
            this.host.status('Equip an item first');
            return;
        }
        try {
            this.freeze.checked = false;
            if (roll) character.playAction('roll');
            else if (item?.motion === 'procedural') character.playSwing(item.swing, this.preview.supportTarget, item.speed);
            else if (item) character.playAction(item.action, item.speed);
            if (!roll && item?.motion === 'clip' && item.action === 'shoot') this.preview.fire();
            if (!roll && item) this.host.attacked?.(item);
            this.host.status(`Previewing ${character.state}`);
        } catch (error) { this.host.report(error); }
    }

    private async bake(): Promise<void> {
        const item = this.selected;
        if (!item || !this.snapshot || this.writing) return;
        this.writing = true;
        try {
            if (this.invalidFit || this.invalidMetadata) throw new Error('Correct the invalid item fields before saving');
            this.snapshot = await saveItem(parseItem(item), this.snapshot.revision);
            if (this.disposed) return;
            this.markDirty(item);
            this.host.status(`Saved ${item.label}: motion, trail, and edited character fits are baked into items.json`);
        } catch (error) { this.host.report(error); }
        finally { this.writing = false; }
    }

    private async addItem(): Promise<void> {
        if (!this.snapshot || this.writing) return;
        const file = element('item-file', HTMLInputElement).files?.[0];
        const id = element('item-new-id', HTMLInputElement).value.trim();
        const name = element('item-new-name', HTMLInputElement).value.trim();
        try {
            if (!file || !/\.glb$/i.test(file.name)) throw new Error('Choose a self-contained GLB mesh');
            if (file.size > 32 * 1024 * 1024) throw new Error('Mesh imports must be 32 MB or smaller');
            if (!validItemId(id) || this.items.has(id)) throw new Error('Choose a unique ID starting with a lowercase letter, using letters, numbers, and hyphens');
            if (!name || name.length > 80) throw new Error('Enter an item name with 1-80 characters');
            this.writing = true;
            const next = await importItem(file, id, name, this.snapshot.revision);
            if (this.disposed) return;
            this.snapshot = next;
            const item = next.catalog.items.find((entry) => entry.id === id);
            if (!item) throw new Error('Imported item is missing from the saved catalog');
            this.items.set(id, parseItem(item));
            this.select.add(new Option(item.label, id));
            this.select.value = id;
            if (await this.equip()) {
                this.host.status(`Imported ${name}. Fit it to the hand, choose an animation, then Save / bake item.`);
            }
        } catch (error) { this.host.report(error); }
        finally { this.writing = false; }
    }

    private exportItem(): void {
        const item = this.selected;
        if (!item) return;
        if (this.invalidFit || this.invalidMetadata) {
            this.host.report(new Error('Correct the invalid item fields before exporting'));
            return;
        }
        const url = URL.createObjectURL(new Blob([`${JSON.stringify(parseItem(item), null, 2)}\n`], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${item.id}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    public update(delta: number): void {
        this.preview.update(this.frozen ? 0 : delta);
        this.trail.update(this.frozen ? 0 : delta, this.host.character()?.striking ?? false);
        const item = this.selected;
        const character = this.host.character();
        const unavailable = this.equipping || this.writing || !this.equipmentReady || !this.host.pack();
        this.select.disabled = this.equipping || this.writing || !this.snapshot;
        this.editFields.disabled = !item || unavailable;
        this.animation.disabled = item?.motion === 'procedural';
        element('item-swing-fields', HTMLFieldSetElement).disabled = item?.motion !== 'procedural';
        this.importFields.disabled = !this.authoringAvailable || this.writing || !this.snapshot;
        this.save.disabled = !this.authoringAvailable || !item || !this.dirty.has(item.id) || unavailable || this.invalidFit || this.invalidMetadata;
        const actionBlocked = !character || !this.host.pack() || unavailable || character.busy || !this.host.grounded();
        this.use.disabled = !item || actionBlocked;
        this.roll.disabled = actionBlocked;
    }

    public dispose(): void {
        this.disposed = true;
        ++this.token;
        this.abort.abort();
        this.gizmo.detach();
        this.gizmo.getHelper().removeFromParent();
        this.gizmo.dispose();
        this.recorder.dispose();
        this.trail.dispose();
        this.preview.dispose();
    }
}
