import { DebugOverlay } from '../../../core/debug/DebugOverlay';

/** Bridges the existing item authoring model to the shared debug overlay. */
export class PlaygroundGui {
    private readonly gui = DebugOverlay.instance;
    private readonly names = ['Character', 'Hair lab', 'Equipment', 'Item authoring', 'Item fit', 'Import', 'Camera', 'Wardrobe theme'];
    private timer?: number;
    private signature = '';
    private readonly handles = { visible: false };
    private restoreVisible = false;

    public constructor(private readonly itemEditing: (visible: boolean) => void) {
        const params = new URLSearchParams(window.location.search);
        this.gui.initialize(Boolean(params.get('dev') || params.get('debug')), 'character');
        if (this.gui.isEnabled) {
            this.refresh();
            this.timer = window.setInterval(() => {
                const signature = this.optionsSignature();
                if (signature !== this.signature) this.refresh();
            }, 1000);
        }
    }

    private panel(name: string) {
        return this.gui.panel(name, { id: `character.${name.toLowerCase().replaceAll(' ', '-')}`, persist: false });
    }

    private optionsSignature(): string {
        return [...document.querySelectorAll<HTMLSelectElement>('#panel select')]
            .map((select) => `${select.id}:${[...select.options].map((option) => `${option.value}=${option.text}`).join('|')}`).join(';');
    }
    public refresh(): void {
        this.signature = this.optionsSignature();
        for (const name of this.names) this.panel(name).clear();
        const group = (name: string, root: Element) => {
            const controls = root.matches('input,select,button') ? [root] : [...root.querySelectorAll('input,select,button')];
            for (const node of controls) {
                if (!(node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLButtonElement)) continue;
                const element = node;
                if (!element.id && !element.closest('.hair-lab') && !element.closest('#item-transform')) continue;
                if (name === 'Character' && element.closest('.hair-lab')) continue;
                if (name === 'Item authoring' && element.closest('#item-transform')) continue;
                if (element.id === 'panel-toggle' || element.id.endsWith('-tab')) continue;
                const parent = element.closest('label');
                const label = (element.id === 'item-record' ? 'Start / stop recording'
                    : element.id === 'use-weapon' ? 'Preview equipped action'
                    : parent?.childNodes[0]?.textContent?.trim() || element.textContent?.trim() || element.getAttribute('aria-label') || element.id).trim();
                if (!label) continue;
                const folder = this.panel(name);
                if (element instanceof HTMLButtonElement || element instanceof HTMLInputElement && element.type === 'file') {
                    folder.button(label, () => element.click());
                    continue;
                }
                const owner: Record<string, string | number | boolean> = {};
                Object.defineProperty(owner, 'value', {
                    enumerable: true,
                    get: () => element instanceof HTMLInputElement && element.type === 'checkbox' ? element.checked
                        : element instanceof HTMLInputElement && (element.type === 'range' || element.type === 'number')
                            ? (Number.isFinite(element.valueAsNumber) ? element.valueAsNumber : 0) : element.value,
                    set: (value: string | number | boolean) => {
                        if (element instanceof HTMLInputElement && element.type === 'checkbox') element.checked = Boolean(value);
                        else element.value = String(value);
                        element.dispatchEvent(new Event('input', { bubbles: true }));
                        element.dispatchEvent(new Event('change', { bubbles: true }));
                    },
                });
                const options = { label, id: element.id || label, listen: true, persist: false };
                if (element instanceof HTMLSelectElement) {
                    const choices = Object.fromEntries([...element.options].map((option) => [option.text, option.value]));
                    folder.select(owner, 'value', choices, options);
                } else if (element.type === 'color') folder.color(owner, 'value', options);
                else if (element.type === 'number' || element.type === 'range') {
                    const min = element.min === '' ? -10 : Number(element.min);
                    const max = element.max === '' ? 10 : Number(element.max);
                    const step = element.step === '' || element.step === 'any' ? 0.01 : Number(element.step);
                    folder.number(owner, 'value', { ...options, min, max, step });
                } else if (element.type === 'checkbox') folder.toggle(owner, 'value', options);
                else folder.text(owner, 'value', options);
            }
        };
        const get = (selector: string) => {
            const node = document.querySelector(selector);
            if (!node) throw new Error(`Missing debug controls: ${selector}`);
            return node;
        };
        const appearance = document.querySelector('#appearance-panel');
        if (appearance) group('Character', appearance);
        const lab = document.querySelector('.hair-lab');
        if (lab) group('Hair lab', lab);
        for (const id of ['pack']) group('Character', get(`#${id}`));
        // (The item authoring panel: only on the Tool Studio's page (tools.html); the gym has none.)
        if (!document.querySelector('#item-fields')) { this.mirrorCamera(group, get); return; }
        for (const id of ['weapon', 'item-preview-speed']) group('Equipment', get(`#${id}`));
        for (const id of ['use-weapon', 'roll', 'item-stop', 'item-record', 'item-translate', 'item-rotate', 'item-reset-fit', 'item-export', 'item-save']) {
            group('Equipment', get(`#${id}`));
        }
        this.panel('Equipment').button('Download recording', () => {
            const link = get('#item-download-video');
            if (!(link instanceof HTMLAnchorElement) || link.hidden || !link.href) {
                const status = get('#status');
                if (status instanceof HTMLOutputElement) status.value = 'Record and stop a video before downloading.';
                return;
            }
            link.click();
        });
        group('Item authoring', get('#item-fields'));
        group('Item fit', get('#item-transform'));
        group('Import', get('#item-import-fields'));
        this.panel('Equipment').toggle(this.handles, 'visible', {
            label: 'Show item handles', persist: false,
            onChange: (visible) => this.itemEditing(visible),
        });
        this.mirrorCamera(group, get);
    }

    /** The camera and wardrobe theme controls (the gym's page). */
    private mirrorCamera(group: (name: string, root: Element) => void, get: (selector: string) => Element): void {
        if (!document.querySelector('#camera-mode')) return;
        for (const id of ['camera-mode', 'distance', 'height']) group('Camera', get(`#${id}`));
        this.panel('Camera').button('Reset position', () => (get('#reset') as HTMLButtonElement).click());
        group('Wardrobe theme', get('#wardrobe-color').closest('details')!);
    }
    public dispose(): void {
        if (this.timer !== undefined) window.clearInterval(this.timer);
        for (const name of this.names) this.gui.removePanel(`character.${name.toLowerCase().replaceAll(' ', '-')}`);
    }
    public setVisible(visible: boolean): void {
        if (!visible) {
            this.restoreVisible = this.gui.isVisible;
            this.gui.hide();
        } else if (this.restoreVisible) this.gui.show();
    }
}
