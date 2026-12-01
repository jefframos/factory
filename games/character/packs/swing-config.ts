export interface SwingSettings {
    style: 'side' | 'overhead' | 'reverse';
    hands: 'one' | 'two';
    duration: number;
    arc: number;
    reach: number;
    height: number;
    windup: number;
    recovery: number;
    body: number;
}

export const DEFAULT_SWING: SwingSettings = {
    style: 'side', hands: 'one', duration: 0.38, arc: 120, reach: 0.75,
    height: -0.15, windup: 0.2, recovery: 0.25, body: 0.8,
};

export function parseSwing(value: unknown): SwingSettings {
    if (typeof value !== 'object' || value === null) throw new Error('Missing procedural swing settings');
    const data = value as Record<string, unknown>;
    if (data.style !== 'side' && data.style !== 'overhead' && data.style !== 'reverse') throw new Error('Choose a side, overhead/back, or reverse swing');
    if (data.hands !== 'one' && data.hands !== 'two') throw new Error('Choose one or two hands');
    const number = (key: string, min: number, max: number): number => {
        const n = data[key];
        if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) throw new Error(`Swing ${key} must be between ${min} and ${max}`);
        return n;
    };
    const result: SwingSettings = {
        style: data.style, hands: data.hands, duration: number('duration', 0.04, 3),
        arc: number('arc', 20, 170), reach: number('reach', 0.25, 0.95),
        height: number('height', -0.6, 0.4), windup: number('windup', 0.05, 0.4),
        recovery: number('recovery', 0.1, 0.45),
        body: data.body === undefined ? DEFAULT_SWING.body : number('body', 0, 1.5),
    };
    if (result.windup + result.recovery > 0.8) throw new Error('Wind-up and recovery must leave at least 20% of the swing for the strike');
    return result;
}
