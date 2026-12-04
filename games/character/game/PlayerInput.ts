import * as THREE from 'three';
import { KEY_BINDINGS, onControlModeChange, usesTouchControls } from './Controls';

export interface InputActions {
    jump(): void;
    /** Optional: jump let go (key up, button released), for variable jumps. */
    jumpRelease?(): void;
    interact(): void;
    throw(): void;
    cycleCamera(): void;
    customize(): void;
    toggleMouseCapture(): void;
    showControls(): void;
}

export class PlayerInput {
    public enabled = true;
    private readonly keys = new Set<string>();
    private readonly analog = new THREE.Vector2();
    private readonly output = new THREE.Vector2();
    private pointer: number | null = null;
    private touchRunning = false;
    private readonly abort = new AbortController();

    public constructor(stick: HTMLElement, knob: HTMLElement, jumpButton: HTMLElement, grabButton: HTMLElement, actions: InputActions) {
        const jump = () => actions.jump();
        const options = { signal: this.abort.signal };
        const clear = () => {
            this.keys.clear();
            this.analog.set(0, 0);
            this.touchRunning = false;
            if (this.pointer !== null && stick.hasPointerCapture(this.pointer)) stick.releasePointerCapture(this.pointer);
            this.pointer = null;
            knob.style.transform = '';
        };
        const editable = (target: EventTarget | null) => target instanceof HTMLElement
            && (target.matches('input, select, textarea, button') || target.isContentEditable);
        window.addEventListener('keydown', (event) => {
            if (!this.enabled || usesTouchControls()) return;
            if (editable(event.target)) return;
            if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
            if (!event.repeat && !event.ctrlKey && !event.altKey && !event.metaKey) {
                if (event.code === KEY_BINDINGS.jump) jump();
                else if (event.code === KEY_BINDINGS.interact) actions.interact();
                else if (event.code === KEY_BINDINGS.throw) actions.throw();
                else if (event.code === KEY_BINDINGS.cycleCamera) actions.cycleCamera();
                else if (event.code === KEY_BINDINGS.customize) actions.customize();
                else if (event.code === KEY_BINDINGS.mouseCapture) actions.toggleMouseCapture();
                else if (event.code === KEY_BINDINGS.help) actions.showControls();
            }
            this.keys.add(event.code);
        }, options);
        window.addEventListener('keyup', (event) => {
            if (event.code === KEY_BINDINGS.jump && this.keys.has(event.code)) actions.jumpRelease?.();
            this.keys.delete(event.code);
        }, options);
        window.addEventListener('blur', clear, options);
        document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); }, options);
        onControlModeChange(clear, this.abort.signal);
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
        for (const name of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
            jumpButton.addEventListener(name, () => actions.jumpRelease?.(), options);
        }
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
        if (usesTouchControls()) return this.output.copy(this.analog);
        const x = Number(this.keys.has('KeyD') || this.keys.has('ArrowRight')) - Number(this.keys.has('KeyA') || this.keys.has('ArrowLeft'));
        const y = Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) - Number(this.keys.has('KeyW') || this.keys.has('ArrowUp'));
        if (x || y) return this.output.set(x, y).normalize();
        return this.output.set(0, 0);
    }

    public setAnalog(x: number, y: number): void {
        if (usesTouchControls()) this.analog.set(x, y).clampLength(0, 1);
    }

    public get running(): boolean {
        return this.enabled && (usesTouchControls() ? this.touchRunning
            : this.keys.has(KEY_BINDINGS.run) || this.keys.has('ShiftRight'));
    }

    public toggleRunning(): void {
        if (this.enabled && usesTouchControls()) this.touchRunning = !this.touchRunning;
    }

    public dispose(): void {
        this.abort.abort();
    }
}
