// Gameplay.ts (as Mow's)
//
// The platform's gameplay events (YouTube Playables, CrazyGames, Poki…): gameplayStart() on the player's first touch,
// gameplayStop() while a panel that stops play is open (the settings, the garage wall), gameplayStart() again on the next
// touch. Each sent once per change, never twice in a row.

import PlatformHandler from 'core/platforms/PlatformHandler';

let active = false;

export const Gameplay = {
    get active(): boolean {
        return active;
    },

    start(): void {
        if (active) return;
        active = true;
        PlatformHandler.instance.isGameplayActive = true;
        void PlatformHandler.instance.platform.gameplayStart();
    },

    stop(): void {
        if (!active) return;
        active = false;
        PlatformHandler.instance.isGameplayActive = false;
        void PlatformHandler.instance.platform.gameplayStop();
    },
};
