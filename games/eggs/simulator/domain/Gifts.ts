// Gifts.ts: the playtime gifts' clock (BALANCE.gifts). Counts the seconds played this session (the game only passes time
// while it's running: not paused, not hidden) and says which gifts have come due, each once. The coins are the
// sanctuary's (claimGift). A new session starts the clock again, as on Roblox.

export class PlaytimeGifts {
    private played = 0;
    private next = 0;

    public constructor(private readonly gifts: readonly { at: number }[]) {}

    /** Seconds played; the gifts due now (their indices). */
    public update(seconds: number): number[] {
        if (!(seconds > 0) || !Number.isFinite(seconds)) return [];
        this.played += seconds;
        const due: number[] = [];
        while (this.next < this.gifts.length && this.played >= this.gifts[this.next].at) due.push(this.next++);
        return due;
    }

    /** The next gift: which, and the seconds still to play for it (undefined: all given). */
    public get upcoming(): { index: number; remaining: number } | undefined {
        const gift = this.gifts[this.next];
        return gift ? { index: this.next, remaining: Math.max(0, gift.at - this.played) } : undefined;
    }

    public get playedSeconds(): number { return this.played; }
}
