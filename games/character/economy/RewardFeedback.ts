import * as PIXI from 'pixi.js';
import gsap from 'gsap';
import { WardrobeParts } from '../customization/parts';
import type { Economy, EconomyRewardEvent } from './Economy';

export interface RewardFeedbackOptions {
    screen(): { width: number; height: number };
    target(currency?: string, item?: string): PIXI.Point;
    hold(currency: string, amount: number): void;
    release(currency: string, amount: number): void;
    sound(): void;
}

/** Presentation only: rewards must already be committed by the host economy. */
export class RewardFeedback {
    public readonly view = new PIXI.Container();
    private readonly timelines = new Set<gsap.core.Timeline>();
    private readonly held = new Map<string, number>();
    private disposed = false;
    private paused = false;

    public constructor(private readonly economy: Economy, private readonly ui: WardrobeParts,
        private readonly options: RewardFeedbackOptions) {
        this.view.eventMode = 'none';
    }

    /** Reserve displayed balances immediately; the returned reveal can wait for a wheel to land. */
    public prepare(event: EconomyRewardEvent): (origin?: PIXI.Point) => void {
        if (this.disposed) throw new Error('Reward feedback is disposed');
        const entries = [
            ...Object.entries(event.reward.currencies ?? {}).map(([id, amount]) => {
                const currency = this.economy.config.currencies.find(currency => currency.id === id);
                if (!currency) throw new Error(`Unknown reward currency: ${id}`);
                return { id, amount, icon: currency.icon, currency: id };
            }),
            ...Object.entries(event.reward.items ?? {}).map(([id, amount]) => {
                const item = this.economy.config.items?.find(item => item.id === id);
                if (!item) throw new Error(`Unknown reward item: ${id}`);
                return { id, amount, icon: item.icon, currency: undefined };
            }),
        ];
        for (const entry of entries) if (entry.currency) {
            this.options.hold(entry.currency, entry.amount);
            this.held.set(entry.currency, (this.held.get(entry.currency) ?? 0) + entry.amount);
        }
        let revealed = false;
        return origin => {
            if (revealed || this.disposed) return;
            revealed = true;
            this.view.parent?.addChild(this.view);
            this.options.sound();
            const screen = this.options.screen();
            const point = origin ?? new PIXI.Point(screen.width / 2, screen.height * 0.46);
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const title = this.ui.text(event.title.toUpperCase(), Math.min(34, screen.width / 13), 0xffffff, screen.width * 0.85);
            title.position.set(screen.width / 2, Math.min(point.y - 78, screen.height * 0.3));
            this.view.addChild(title);
            const timeline = gsap.timeline({ paused: this.paused, onComplete: () => { title.destroy(); this.timelines.delete(timeline); } });
            this.timelines.add(timeline);
            timeline.fromTo(title, { alpha: 0, y: title.y + 20 }, { alpha: 1, y: title.y, duration: 0.22 });
            timeline.to(title, { alpha: 0, duration: 0.3 }, reduced ? 0.6 : 1.65);
            entries.forEach((entry, group) => {
                const count = reduced ? 1 : Math.min(9, entry.amount);
                let distributed = 0;
                for (let index = 0; index < count; index++) {
                    const amount = index === count - 1 ? entry.amount - distributed : Math.floor(entry.amount / count);
                    distributed += amount;
                    const icon = this.ui.sprite(entry.icon, reduced ? 42 : 52);
                    const wrapper = new PIXI.Container();
                    wrapper.addChild(icon);
                    wrapper.position.copyFrom(point);
                    wrapper.scale.set(0);
                    this.view.addChild(wrapper);
                    const angle = index * Math.PI * 2 / count + group;
                    const spread = reduced ? 0 : 35 + (index % 3) * 14;
                    const start = new PIXI.Point(point.x + Math.cos(angle) * spread, point.y + Math.sin(angle) * spread);
                    const delay = group * 0.13 + index * 0.035;
                    timeline.to(wrapper.scale, { x: 1, y: 1, duration: reduced ? 0.1 : 0.3, ease: 'back.out(2)' }, delay);
                    timeline.to(wrapper, { x: start.x, y: start.y, duration: 0.3, ease: 'power2.out' }, delay);
                    const progress = { t: 0 };
                    timeline.to(progress, {
                        t: 1, duration: reduced ? 0.1 : 0.65, ease: 'power2.inOut',
                        onUpdate: () => {
                            const target = this.options.target(entry.currency, entry.currency ? undefined : entry.id);
                            const t = progress.t, inverse = 1 - t;
                            const bend = reduced ? 0 : Math.min(170, screen.height * 0.2);
                            wrapper.position.set(
                                inverse * inverse * start.x + 2 * inverse * t * (start.x + target.x) / 2 + t * t * target.x,
                                inverse * inverse * start.y + 2 * inverse * t * (Math.min(start.y, target.y) - bend) + t * t * target.y,
                            );
                            wrapper.scale.set(1 - t * 0.4);
                        },
                        onComplete: () => {
                            if (entry.currency) this.release(entry.currency, amount);
                            wrapper.destroy({ children: true });
                        },
                    }, delay + (reduced ? 0.25 : 0.65));
                }
            });
            if (event.confetti && !reduced) this.confetti(point);
        };
    }

    private release(id: string, amount: number): void {
        this.options.release(id, amount);
        const remaining = (this.held.get(id) ?? 0) - amount;
        if (remaining > 0) this.held.set(id, remaining);
        else this.held.delete(id);
    }
    private confetti(point: PIXI.Point): void {
        const layer = new PIXI.Container();
        this.view.addChild(layer);
        const colors = [0xffcf4b, 0xff6fae, 0x7be6d6, 0xb7a0ff, 0xffffff];
        const timeline = gsap.timeline({ paused: this.paused, onComplete: () => { layer.destroy({ children: true }); this.timelines.delete(timeline); } });
        this.timelines.add(timeline);
        for (let index = 0; index < 54; index++) {
            const particle = new PIXI.Sprite(PIXI.Texture.WHITE);
            particle.tint = colors[index % colors.length];
            particle.anchor.set(0.5);
            particle.width = 5 + Math.random() * 5;
            particle.height = 3 + Math.random() * 5;
            const vx = (Math.random() - 0.5) * 550, vy = -180 - Math.random() * 360;
            const turn = (Math.random() - 0.5) * 18;
            layer.addChild(particle);
            const progress = { t: 0 };
            timeline.to(progress, { t: 1.8, duration: 1.8, ease: 'none', onUpdate: () => {
                const t = progress.t;
                particle.position.set(point.x + vx * t, point.y + vy * t + 300 * t * t);
                particle.rotation = turn * t;
                particle.alpha = Math.min(1, (1.8 - t) * 2);
            } }, 0);
        }
    }
    public setPaused(on: boolean): void {
        this.paused = on;
        for (const timeline of this.timelines) timeline.paused(on);
    }
    public dispose(): void {
        this.disposed = true;
        for (const timeline of this.timelines) timeline.kill();
        this.timelines.clear();
        for (const [id, amount] of this.held) this.options.release(id, amount);
        this.held.clear();
        this.view.destroy({ children: true });
    }
}
