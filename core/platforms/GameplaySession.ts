import type { IPlatformConnection } from './IPlatformConnection';

export interface GameplaySessionHost {
    platform: Pick<IPlatformConnection, 'gameplayStart' | 'gameplayStop' | 'showCommercialBreak' | 'showRewardedVideo'>;
    adsEnabled(): boolean;
    changed(blocked: boolean): void;
    activeChanged(active: boolean): void;
    hush(blocked: boolean): void;
    report(error: unknown): void;
}

/** Balanced gameplay notifications and ad breaks shared by a game's popup/input/audio layers. */
export class GameplaySession {
    private readonly blocks = new Set<string>(['loading']);
    private readonly popups = new Set<string>();
    private begun = false;
    private active = false;
    private ad = false;
    private disposed = false;
    private notifications = Promise.resolve();

    public constructor(private readonly host: GameplaySessionHost) {}
    public get blocked(): boolean { return this.blocks.size > 0; }
    public get adPlaying(): boolean { return this.ad; }
    public get gameplayActive(): boolean { return this.active; }

    public begin(): void { this.begun = true; this.refresh(); }
    public ready(): void { this.setBlocked('loading', false); }

    public setBlocked(reason: string, on: boolean): void {
        if (this.disposed || this.blocks.has(reason) === on) return;
        if (on) this.blocks.add(reason);
        else this.blocks.delete(reason);
        this.refresh();
        this.host.changed(this.blocked);
    }

    /** Like Wall: stop on open; request an interstitial on close, before resuming play. */
    public setPopup(id: string, open: boolean, commercial = true): void {
        if (this.disposed || this.popups.has(id) === open) return;
        if (open) this.popups.add(id);
        else {
            this.popups.delete(id);
            if (commercial && this.popups.size === 0) void this.commercialBreak();
        }
        this.setBlocked(`popup:${id}`, open);
    }

    public async commercialBreak(): Promise<void> {
        if (this.disposed || !this.begun || !this.host.adsEnabled() || this.ad || this.blocks.has('platform') || this.blocks.has('hidden')) return;
        try {
            await this.withAd(() => this.host.platform.showCommercialBreak());
        } catch (error) { this.host.report(error); }
    }

    public async watchRewarded(placement: string): Promise<'completed' | 'cancelled' | 'unavailable'> {
        if (this.disposed || !this.host.adsEnabled() || this.ad || this.blocks.has('platform') || this.blocks.has('hidden')) return 'unavailable';
        return this.withAd(async () => await this.host.platform.showRewardedVideo(placement) === true ? 'completed' : 'cancelled');
    }

    private async withAd<T>(show: () => Promise<T>): Promise<T> {
        this.ad = true;
        this.host.hush(true);
        this.setBlocked('ad', true);
        try {
            await this.notifications;
            return await show();
        } finally {
            this.ad = false;
            this.host.hush(false);
            this.setBlocked('ad', false);
        }
    }

    private refresh(): void {
        const active = !this.disposed && this.begun && !this.blocked;
        if (active === this.active) return;
        this.active = active;
        this.host.activeChanged(active);
        this.notifications = this.notifications.then(() => active
            ? this.host.platform.gameplayStart() : this.host.platform.gameplayStop()).catch(error => this.host.report(error));
    }

    public async settled(): Promise<void> { await this.notifications; }
    public dispose(): void { this.disposed = true; this.refresh(); }
}
