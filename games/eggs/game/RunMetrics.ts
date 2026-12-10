// RunMetrics.ts: Egg Run's session funnel (egg-plan tests/VALIDATION.md), counted in ACTIVE seconds: only while the
// game runs after the first input (no pause, hidden tab, ad or open panel counts). Kept in memory for this page only,
// apart from the save and the platform's analytics (those get the events through measure()): the dev panel shows it
// and "Print run metrics" logs it as JSON, tagged with the preset's version so tunings are never mixed.
// Nothing personal is kept: times, counts, biome ids, egg sizes.

export type RunMilestone =
    | 'first-delivery' | 'first-chase' | 'first-escape' | 'first-fail' | 'first-upgrade' | 'first-heavy'
    | 'forest' | 'jungle' | 'lagoon' | 'desert' | 'glacier' | 'volcano' | 'first-forest-egg' | 'first-jungle-egg' | 'first-shoes' | 'first-wings' | 'pen-full'
    | 'first-super-pickup' | 'first-super' | 'first-hatch';

export interface RunEvent { at: number; name: string; detail?: string }

export class RunMetrics {
    /** Active seconds this session. */
    public active = 0;
    /** Active seconds on the treadmill. */
    public training = 0;
    public readonly firsts = new Map<RunMilestone, number>();
    public readonly counts = { pickups: 0, deliveries: 0, chases: 0, escapes: 0, fails: 0, heavyPickups: 0, heavyFails: 0, gateBumps: 0,
        superPickups: 0, superDeliveries: 0, superFails: 0, abilities: 0, discards: 0, lava: 0, hatches: 0 };
    /** Every event, in order (capped: a long session keeps its first 500). */
    public readonly events: RunEvent[] = [];

    public constructor(public readonly preset: string, public readonly variant: string) {}

    /** The frame's time, when it counts (`training`: spent on the treadmill). */
    public tick(seconds: number, training: boolean): void {
        if (!(seconds > 0)) return;
        this.active += seconds;
        if (training) this.training += seconds;
    }

    /** Something happened (once-only milestones keep their first time). */
    public note(name: string, detail?: string): void {
        if (this.events.length < 500) this.events.push({ at: round(this.active), name, detail });
    }

    public first(milestone: RunMilestone): void {
        if (this.firsts.has(milestone)) return;
        this.firsts.set(milestone, round(this.active));
        this.note(milestone);
    }

    /** Training's share of the first two active minutes (0..1), once two minutes have passed. */
    public trainingShare = 0;
    private sampled = false;
    public sample(): void {
        if (this.sampled || this.active < 120) return;
        this.sampled = true;
        this.trainingShare = round(this.training / this.active);
    }

    public summary(): Record<string, unknown> {
        return {
            preset: this.preset, variant: this.variant, active: round(this.active), training: round(this.training),
            trainingShareFirst2Min: this.sampled ? this.trainingShare : undefined,
            firsts: Object.fromEntries(this.firsts), counts: { ...this.counts },
            escapeRate: this.counts.chases ? round(this.counts.escapes / this.counts.chases) : undefined,
        };
    }

    /** One line for the dev panel. */
    public line(): string {
        const f = (m: RunMilestone) => this.firsts.has(m) ? `${this.firsts.get(m)}s` : '-';
        return `active ${Math.round(this.active)}s · 1st egg ${f('first-delivery')} · chase ${f('first-chase')} · forest ${f('forest')} · jungle ${f('jungle')}`;
    }
}

const round = (x: number) => Math.round(x * 10) / 10;
