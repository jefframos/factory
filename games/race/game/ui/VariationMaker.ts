// VariationMaker.ts
//
// The variation maker: the game opened by the editor's Variations tab (`?variation=<car>`, `&id=<variation>` to change
// one, `&editor=<the editor's address>`) goes straight to the garage with that car (in that variation's look). The
// garage's own tools do the details (the paint gun, stickers, stripes); this panel over it (plain HTML: a tool, not the
// game's UI) gives the whole body a colour (its shades kept) or its own paint back, a name, and saves the look to the
// editor (data/cars.json, with a picture of it). The game reloads with the file: the saved variation back on.
// Back to the editor: this tab closed (the editor opened it), the editor's in front.
//
// The picture maker (`?pictures=missing` or `=all`, `&editor=`): every variation without a picture (or all of them) put
// on its car in the garage, one at a time, its picture taken and sent to the editor (only the picture: the file's not
// touched, so the game doesn't reload part way).

import type CleanScene from '../scenes/CleanScene';
import { GARAGE, GARAGE_DROP } from '../scenes/CleanScene';
import type { Variation } from '../data/RaceCars';

/** Body colours to start from (the synthwave ones first); any other from the picker. */
const SWATCHES = ['#ff2e88', '#ff4fd8', '#b04dff', '#6a3dff', '#2fd6ff', '#27e0b4', '#ffd23c', '#ff7a1a', '#e8302c', '#f2f2f2', '#3a4a6b', '#16131f'];

export class VariationMaker {
    private readonly root = document.createElement('div');
    private readonly status = document.createElement('div');
    private readonly nameInput = document.createElement('input');
    private id: string | null;

    public constructor(private readonly garage: CleanScene, private readonly car: string, id: string | null, name: string, private readonly editor: string) {
        this.id = id;
        const root = this.root;
        Object.assign(root.style, {
            position: 'fixed', left: '12px', top: '12px', zIndex: '100000', width: '230px', padding: '12px', borderRadius: '12px',
            background: 'rgba(20, 23, 28, 0.92)', color: '#e8ebf0', font: '13px/1.4 Inter, "Segoe UI", sans-serif',
            boxShadow: '0 6px 24px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', gap: '8px',
        });
        const title = document.createElement('div');
        title.innerHTML = `<b>VARIATION</b> · ${car}<br><span style="opacity:.65;font-size:11px">Details: the garage's paint gun and detail tool. Body: below.</span>`;
        this.nameInput.value = name;
        this.nameInput.placeholder = 'Its name';
        Object.assign(this.nameInput.style, { padding: '6px 8px', borderRadius: '6px', border: '1px solid #323946', background: '#222730', color: 'inherit' });
        const swatches = document.createElement('div');
        Object.assign(swatches.style, { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '5px' });
        for (const color of SWATCHES) {
            const swatch = document.createElement('button');
            Object.assign(swatch.style, { height: '26px', borderRadius: '6px', border: '2px solid #323946', background: color, cursor: 'pointer' });
            swatch.title = color;
            swatch.onclick = () => this.body(color);
            swatches.append(swatch);
        }
        const picker = document.createElement('input');
        picker.type = 'color';
        picker.value = '#ff2e88';
        picker.oninput = () => this.body(picker.value);
        Object.assign(picker.style, { width: '100%', height: '30px', border: 'none', background: 'none', cursor: 'pointer' });
        const own = this.button('Its own paint back', () => this.body(null));
        const save = this.button(id ? '💾 Save' : '💾 Save as a new variation', () => void this.save(false), true);
        const saveNew = this.button('💾 Save as a new one', () => void this.save(true));
        saveNew.style.display = id ? '' : 'none';
        const label = (text: string) => {
            const made = document.createElement('div');
            made.textContent = text;
            Object.assign(made.style, { fontSize: '11px', fontWeight: '700', letterSpacing: '.08em', opacity: '0.65', marginTop: '4px' });
            return made;
        };
        this.status.style.fontSize = '12px';
        this.status.style.opacity = '0.8';
        root.append(title, label('NAME'), this.nameInput, label('BODY PAINT'), swatches, picker, own, label('SAVE'), save, saveNew, this.status, backButton(editor));
        document.body.append(root);
    }

    private button(text: string, action: () => void, primary = false): HTMLButtonElement {
        const button = document.createElement('button');
        button.textContent = text;
        button.onclick = action;
        Object.assign(button.style, {
            padding: '7px 10px', borderRadius: '7px', border: '1px solid #323946', cursor: 'pointer', fontWeight: '600',
            background: primary ? '#2fd27a' : '#2a303b', color: primary ? '#062414' : '#e8ebf0',
        });
        return button;
    }

    /** The whole body this colour (its shades kept), or its own paint (null). */
    private body(color: string | null): void {
        this.garage.garageCar?.paint(color);
    }

    /** The look sent to the editor (as this variation, or a new one), with a picture of it. */
    private async save(asNew: boolean): Promise<void> {
        const car = this.garage.garageCar;
        if (!car) return;
        this.status.textContent = 'Saving…';
        try {
            const response = await fetch(`${this.editor}/api/variations`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ car: this.car, id: asNew ? null : this.id, name: this.nameInput.value.trim(), style: car.exportStyle(), thumb: this.garage.snapshot(320, 240) }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error ?? response.statusText);
            this.id = result.id;
            // (The game reloads with the file: back on this variation.)
            const url = new URL(window.location.href);
            url.searchParams.set('id', result.id);
            window.history.replaceState(null, '', url);
            this.status.textContent = `Saved: ${result.name}`;
        } catch (error) {
            this.status.textContent = `Not saved: ${(error as Error).message}. Is the editor running (npm run editor)?`;
        }
    }
}

/** A panel over the game (top left), dark, as the editor's. */
function panel(): HTMLDivElement {
    const root = document.createElement('div');
    Object.assign(root.style, {
        position: 'fixed', left: '12px', top: '12px', zIndex: '100000', width: '230px', padding: '12px', borderRadius: '12px',
        background: 'rgba(20, 23, 28, 0.92)', color: '#e8ebf0', font: '13px/1.4 Inter, "Segoe UI", sans-serif',
        boxShadow: '0 6px 24px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', gap: '8px',
    });
    document.body.append(root);
    return root;
}

/** Back to the editor: this tab closed if the editor opened it (the editor's in front again), else the editor here. */
function backButton(editor: string): HTMLButtonElement {
    const button = document.createElement('button');
    button.textContent = '↩ Back to the editor';
    Object.assign(button.style, { padding: '7px 10px', borderRadius: '7px', border: '1px solid #323946', cursor: 'pointer', fontWeight: '600', background: '#4c8dff', color: '#ffffff' });
    button.onclick = () => {
        if (window.opener && !window.opener.closed) {
            window.opener.focus();
            window.close();
        }
        // (Not closed: the editor in this tab.)
        window.setTimeout(() => (window.location.href = editor), 150);
    };
    return button;
}

const frames = (count: number) => new Promise<void>((resolve) => {
    const step = () => (--count <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
});

/**
 * The picture maker: the variations without a picture (`all`: every one) from the editor, each on its car in the garage
 * (no drop: still), its picture taken and sent; the count shown as it goes.
 */
export async function makePictures(garage: CleanScene, editor: string, which: string): Promise<void> {
    const root = panel();
    const status = document.createElement('div');
    root.append(Object.assign(document.createElement('b'), { textContent: 'PICTURES' }), status, backButton(editor));
    const all = which === 'all';
    let data: { variations: Record<string, (Variation & { thumb: string | null })[]> };
    try {
        data = await (await fetch(`${editor}/api/cars`)).json();
    } catch {
        status.textContent = 'The editor isn\'t answering: is it running (npm run editor)?';
        return;
    }
    const todo = Object.entries(data.variations ?? {}).flatMap(([car, list]) => list.filter((variation) => (which === 'test' ? variation.test : all || !variation.thumb)).map((variation) => ({ car, variation })));
    const drop = GARAGE_DROP.on;
    GARAGE_DROP.on = false;
    let done = 0;
    for (const { car, variation } of todo) {
        status.textContent = `${done + 1} of ${todo.length}: ${car}, ${variation.name}`;
        GARAGE.vehicle = car;
        GARAGE.style = variation.style;
        await garage.openGarage();
        // (A few frames: the look drawn on, the camera settled.)
        await frames(20);
        await fetch(`${editor}/api/variations/thumb`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ car, id: variation.id, thumb: garage.snapshot(320, 240) }),
        });
        done++;
    }
    GARAGE_DROP.on = drop;
    status.textContent = todo.length ? `Done: ${done} pictures. Back in the editor they show.` : 'Every variation has its picture already.';
}
