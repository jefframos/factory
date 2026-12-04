export type ProgressionSlot = 'main' | 'secondary';

export interface ProgressionState {
    value: number;
    max: number;
    label: string;
    visible?: boolean;
}

/** Games own progression rules and persistence; presentation only saturates the fill at max. */
export function progressionRatio(state: ProgressionState): number {
    if (!Number.isFinite(state.value) || state.value < 0 || !Number.isFinite(state.max) || state.max <= 0
        || typeof state.label !== 'string') throw new Error('Progression requires a non-negative value, positive max and label');
    return Math.min(1, state.value / state.max);
}
