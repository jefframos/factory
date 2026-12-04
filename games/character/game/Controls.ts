/** Keyboard shortcuts shared by gameplay input and the on-screen guide. */
export const KEY_BINDINGS = {
    jump: 'Space', interact: 'KeyF', throw: 'KeyQ', cycleCamera: 'KeyC',
    attack: 'KeyE', roll: 'KeyR', customize: 'KeyB', mouseCapture: 'KeyL', help: 'KeyH',
    run: 'ShiftLeft',
} as const;
export const MOVEMENT_INPUT = { walk: 0.5, run: 1 } as const;
let pointerQuery: MediaQueryList | undefined;
let touchOverride: boolean | undefined;
const modeChanges = new EventTarget();

export function primaryPointer(): MediaQueryList {
    return pointerQuery ??= window.matchMedia('(pointer: coarse)');
}

export function usesTouchControls(): boolean { return touchOverride ?? primaryPointer().matches; }

/** Undefined restores automatic primary-pointer detection. */
export function setTouchControls(touch: boolean | undefined): void {
    if (touchOverride === touch) return;
    touchOverride = touch;
    modeChanges.dispatchEvent(new Event('change'));
}

export function onControlModeChange(changed: () => void, signal: AbortSignal): void {
    modeChanges.addEventListener('change', changed, { signal });
    primaryPointer().addEventListener('change', changed, { signal });
}

export function keyLabel(action: keyof typeof KEY_BINDINGS): string {
    return KEY_BINDINGS[action].replace(/^Key/, '').replace(/^Shift(Left|Right)$/, 'Shift').toUpperCase();
}

export function touchInstructions(text: string, action = 'ACTION'): string {
    return text.replace(/\bF\s*\/\s*LET GO\b/g, 'LET GO')
        .replace(/\b(SPACE|F|Q|E|W\/S|A\/D)\b/gi, (key) => {
            switch (key.toUpperCase()) {
                case 'SPACE': return 'JUMP';
                case 'F': return 'GRAB';
                case 'Q': return 'THROW';
                case 'E': return action;
                case 'W/S': return 'Stick up/down';
                case 'A/D': return 'Stick left/right';
                default: throw new Error(`Unknown control hint: ${key}`);
            }
        });
}
