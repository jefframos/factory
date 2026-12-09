// ByteBrewAnalytics.ts
//
// ByteBrew (CrazyGames' analytics partner: its SDK has no custom events of its own), fed the same events as Poki's measure():
// category, what, action. Off until the game's platforms.config.json gives the web app's keys (`bytebrew`: appId, sdkKey);
// with them, its SDK is fetched then (its own chunk: no other build downloads it), started, and sent each event as a custom
// event named by the category with `what` and `action` as its values. Events before it's up wait (the first few dozen).
//
// Turning it on collects data beyond the platform's own SDK: CrazyGames asks for a Terms / Privacy notice to new players then.

import type { ByteBrewConfig } from 'core/platforms/PlatformHandler';

type Sdk = typeof import('bytebrew-web-sdk').ByteBrew;

/** ByteBrew drops names with spaces, periods or colons: those (and anything else odd) become `_`. */
const clean = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64) || '_';

/** Events kept while the SDK loads (the rest are dropped: a slow or blocked load mustn't grow this forever). */
const WAITING_MAX = 50;

let sdk: Sdk | undefined;
let starting: Promise<void> | undefined;
const waiting: [string, string, string][] = [];

function send(category: string, what: string, action: string): void {
    try {
        sdk?.newCustomEvent(clean(category), { what: clean(what), action: clean(action) });
    } catch (error) {
        console.warn('[ByteBrew] event failed', error);
    }
}

export const ByteBrewAnalytics = {
    /** Whether keys were given (it's on, or coming). */
    get configured(): boolean {
        return !!starting;
    },

    /** Starts it if the config has both keys; nothing otherwise (no account yet: off). Once only. */
    start(config: ByteBrewConfig | undefined): void {
        if (starting || !config?.appId || !config.sdkKey) return;
        starting = import('bytebrew-web-sdk')
            .then((module) => {
                const ByteBrew: Sdk = (module as { ByteBrew?: Sdk }).ByteBrew ?? (module as unknown as { default: { ByteBrew: Sdk } }).default.ByteBrew;
                ByteBrew.initializeByteBrew(config.appId, config.sdkKey, config.version || '1.0.0');
                sdk = ByteBrew;
                for (const [category, what, action] of waiting.splice(0)) send(category, what, action);
            })
            .catch((error: unknown) => {
                // (Blocked or failed: the game goes on without it.)
                console.warn('[ByteBrew] not started', error);
                waiting.length = 0;
            });
    },

    /** One event (PlatformHandler.measure's, already cleaned for Poki): sent, or kept till the SDK's up; ignored when off. */
    measure(category: string, what: string, action: string): void {
        if (!starting) return;
        if (sdk) send(category, what, action);
        else if (waiting.length < WAITING_MAX) waiting.push([category, what, action]);
    },
};
