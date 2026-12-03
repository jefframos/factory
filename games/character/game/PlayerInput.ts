import * as THREE from 'three';

export interface InputActions {
    jump(): void;
    interact(): void;
    throw(): void;
    cycleCamera(): void;
}

export class PlayerInput {
    public enabled = true;
    private readonly keys = new Set<string>();
    private readonly analog = new THREE.Vector2();
    private readonly output = new THREE.Vector2();
    private pointer: number | null = null;
    private readonly abort = new AbortController();

    public constructor(stick: HTMLElement, knob: HTMLElement, jumpButton: HTMLElement, grabButton: HTMLElement, actions: InputActions) {
        const jump = () => actions.jump();
        const options = { signal: this.abort.signal };
        const clear = () => {
            this.keys.clear();
            this.analog.set(0, 0);
            if (this.pointer !== null && stick.hasPointerCapture(this.pointer)) stick.releasePointerCapture(this.pointer);
            this.pointer = null;
            knob.style.transform = '';
        };
        const editable = (target: EventTarget | null) => target instanceof HTMLElement
            && (target.matches('input, select, textarea, button') || target.isContentEditable);
        window.addEventListener('keydown', (event) => {
            if (!this.enabled) return;
            if (editable(event.target)) return;
            if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
            if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
                if (event.code === 'Space') jump();
                else if (event.code === 'KeyF') actions.interact();
                else if (event.code === 'KeyQ') actions.throw();
                else if (event.code === 'KeyC') actions.cycleCamera();
            }
            this.keys.add(event.code);
        }, options);
        window.addEventListener('keyup', (event) => this.keys.delete(event.code), options);
        window.addEventListener('blur', clear, options);
        document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, options);
        const move = (event: PointerEvent) => {
            if (event.pointerId !== this.pointer) return;
            const box = stick.getBoundingClientRect();
            const radius = box.width / 2 - 24;
            this.analog.set((event.clientX - box.left - box.width / 2) / radius, (event.clientY - box.top - box.height / 2) / radius);
            this.analog.clampLength(0, 1);
            knob.style.transform = `translate(${this.analog.x * radius}px, ${this.analog.y * radius}px)`;
        };
        stick.addEventListener('pointerdown', (event) => {
            if (!this.enabled) return;
            if (this.pointer !== null || event.button !== 0) return;
            event.preventDefault();
            this.pointer = event.pointerId;
            stick.setPointerCapture(event.pointerId);
            move(event);
        }, options);
        stick.addEventListener('pointermove', move, options);
        for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
            stick.addEventListener(name, (event) => { if (event.pointerId === this.pointer) clear(); }, options);
        }
        jumpButton.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            jump();
        }, options);
        jumpButton.addEventListener('click', (event) => { if (event.detail === 0) jump(); }, options);
        grabButton.addEventListener('pointerdown', (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            actions.interact();
        }, options);
        grabButton.addEventListener('click', (event) => { if (event.detail === 0) actions.interact(); }, options);
    }

    public read(): THREE.Vector2 {
        if (!this.enabled) {
            this.keys.clear();
            this.analog.set(0, 0);
            return this.output.set(0, 0);
        }
        const x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
        const y = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'));
        if (x || y) return this.output.set(x, y).normalize();
        return this.output.copy(this.analog);
    }

    public dispose(): void {
        this.abort.abort();
    }
}
