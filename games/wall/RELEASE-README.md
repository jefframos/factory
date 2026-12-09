# WALLBREAK: CrazyGames Release

This checklist separates publishing without in-app purchases (IAP) from the additional work needed to sell items. Approval to publish does not by itself confirm Full Launch or access to IAP. Check the current [CrazyGames requirements](https://docs.crazygames.com/requirements/intro/) and the game's status in the Developer Portal before release.

## Choose the launch

- **Basic Launch:** SDK integration is optional; CrazyGames monetization and IAP are unavailable. The game must still work when ads are disabled.
- **Full Launch:** the SDK and full integration requirements apply. CrazyGames ads can be used; IAP requires a separate invitation and Xsolla setup.

## Publish without IAP

### Already implemented

- The CrazyGames SDK v3 is loaded and initialized in [CrazyGamesPlatform](../../core/platforms/CrazyGamesPlatform.ts).
- Gameplay start and stop events are sent through [Gameplay](game/ads/Gameplay.ts). The game reports gameplay start on the first player input.
- Progress uses the CrazyGames Data module when available, with a browser-storage fallback.
- CrazyGames' `muteAudio` setting is applied as a platform mute, separate from Wall's music and sound-effects settings. The platform mute takes priority.
- The CrazyGames adapter does not implement purchases, so Wall's shop is hidden on that platform. Android's RevenueCat integration does not enable CrazyGames purchases.
- `loadingStart()` is sent when loading begins and `loadingStop()` when the first screen is ready, always as a pair.
- Ads: the game pauses and blocks input from the ad request, and mutes only on `adStarted`. Sound comes back on `adFinished` or `adError`. Rewarded ads always pass `adError`, and an error is never rewarded.
- No midgame ad when a window closes (shop, settings, wardrobe, crew, wheel): on CrazyGames, breaks come only after a boss and after a rewind.
- Ad blocker or ads disabled (`hasAdblock()` at start, or an `adsDisabled`/`adblock` error): video-only offers are removed (floating chest and double cash, video look offers, the wheel's video spin, the power's video badge). Offers that work without ads (katana, wardrobe items) become free, so no button is left doing nothing. The `crazygames-no-ads` build does the same, instead of giving every video reward away.
- `happytime()` when a boss is beaten (only then, so it stays rare).
- `reportGameCompletedPercentage`: the best wall out of 100 (the last content unlock), sent at load, after each wall and after a rewind. 100 only at wall 100.
- `setGameContext`: wall, best wall, rewinds and gems, for player feedback reports.
- `user-select: none` on the page body, with the vendor prefixes.
- Account integration: Wall shows no player name or profile, and progress goes through the Data module, so the username/avatar items don't apply.

These are code-level observations, not a substitute for testing the uploaded build.

### Before submitting

- [ ] Confirm whether the game is in Basic or Full Launch with CrazyGames.
- [ ] Build Wall's CrazyGames variant using the repository build process: select `GAME=wall` in `.env`, then run `npm run build-all`. Upload the CrazyGames output, not the default cached build, and confirm the selected variant and its contents.
- [ ] Enable the Data Module in the Developer Portal's progress-save settings. Test guest progress, login, account switching, reload, and cross-device saves in Preview. Review the local-storage fallback and migration so one player's local progress cannot overwrite another account's progress. See [Data module](https://docs.crazygames.com/sdk/data/).
- [ ] Test platform mute on startup and when it changes, alongside the in-game music and sound switches. Verify unmuting the platform preserves the player's in-game preferences.
- [ ] Check the actual upload: at most 1,500 files and 250 MB total; initial download at most 50 MB (20 MB for mobile homepage eligibility). Measure initial download up to the first gameplay-start event. Use relative paths for bundled files. See [technical requirements](https://docs.crazygames.com/requirements/technical/).
- [ ] Test the Developer Portal Preview: first playable state, gameplay start/stop events, controls, readability, saves, sound, loading, and ad-disabled/ad-blocked play. Test desktop and supported mobile browsers, orientations, and CrazyGames App safe areas.
- [ ] Verify gameplay and submission requirements: direct gameplay or at most one click for Full Launch, English text, PEGI 12 suitability, no prohibited cross-promotion or in-game fullscreen button, and complete description, controls, covers and video as requested by the portal.

### Ads and Basic Launch

- [x] **Katana (video):** no longer on screen all the time. It first appears after 1 minute of play; once used (30 s in hand), it's hidden for 1 minute, then offered again (`SUPER_SWORD.first`, `cooldown`). Rule: "The request button should not appear on an active gameplay screen"; "Do not offer a rewarded ad too often. Inform the user of this with a timer or hide the ad request button."
- [x] **Wheel:** kept as it is. Its main prize is a free spin on a timer; the video spin is inside the wheel's window, which pauses play.
- [ ] **Still on the live wall (reviewer's call):** the power buttons' video badge (to skip the charge, behind a visible timer), the floating chest and double cash, and the video look offer. They come and go or sit behind timers; change them only if CrazyGames flags them.
- [ ] Test in Preview: ad callbacks, input blocking during a request, mute only once the ad shows, `adCooldown`/`unfilled` handled quietly, and play with an ad blocker (no video offers, nothing frozen).
- [ ] For Basic Launch, use the `crazygames-no-ads` build and check no video offer appears.
- [ ] Escape closes Wall's popups; on CrazyGames it also leaves fullscreen. The quality guidelines suggest avoiding it. Optional.

**Options for the rewarded placements:**
1. Show the video offers only at breaks: after a wall is cleared, while the next one comes in, with a short cooldown. Hide them during a fight.
2. Keep them on screen, but only every few minutes (timed), and only between fights. The docs allow "a timer or hidden button" to limit frequency.
3. Move them into windows (wardrobe, wheel, a "boosts" panel). Windows pause play, so they aren't the active gameplay screen.

## Publish with IAP

Complete the Full Launch checklist above first. IAP is not required for publication, but it is [invite-only](https://docs.crazygames.com/sdk/in-game-purchases/) and cannot be enabled merely by showing Wall's shop.

### CrazyGames and Xsolla setup

- [ ] Confirm Full Launch and request IAP access from CrazyGames. Obtain an invitation to the CrazyGames Xsolla project and the project ID and token setup needed for the chosen authentication flow.
- [ ] Configure products, product IDs, prices and payment settings in Xsolla. Map them to Wall's products; Android store configuration is separate.
- [ ] Configure PayStation with a working close button. Hide the post-payment "Back to the game" link using Xsolla's manual redirect setting; notify players if popups must be allowed when payment opens in a new tab.

### Implementation and testing

- [ ] Implement CrazyGames purchase availability, product prices, purchase and restore methods in [CrazyGamesPlatform](../../core/platforms/CrazyGamesPlatform.ts), and connect them to [Shop](game/ui/Shop.ts). The current adapter has none of these methods.
- [ ] Allow purchases only for signed-in CrazyGames users. Use the CrazyGames Xsolla token or another permitted flow that associates each order with the CrazyGames user ID. Obtain short-lived tokens when needed; never use an unverified client ID for server authentication.
- [ ] Show the store only where `SDK.store.isAvailable` permits it; account for offline mode and supported CrazyGames App versions and countries. Test guest, signed-in, web and app cases.
- [ ] Reliably confirm and fulfill paid orders using Xsolla inventory or webhooks; client-side tracking can supplement, but must be validated. Recover purchases after interruption, avoid duplicate grants, and restore durable purchases across devices. Handle consumables separately so paid items are not lost or granted twice.
- [ ] Test prices, successful and cancelled payments, errors, closing during processing, delayed confirmation, recovery and restoration using sandbox orders in the CrazyGames Developer Portal Preview. Disable sandbox orders for the submitted release.
- [ ] Review any randomized paid rewards or rewards bought with paid currency against CrazyGames' loot-box territory restrictions.

## Optional SDK features

Progress percentage, game context, happytime, loading events, the Data module and the mute setting are all in. Profile information (Wall shows none), multiplayer and banners don't apply to a single-player game without a profile. Banners would only be allowed on screens open 5 s or more and never during play, so Wall doesn't use them.