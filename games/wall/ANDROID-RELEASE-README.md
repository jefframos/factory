# WALLBREAK: Google Play release

This is the Android release checklist for **Break a Wall**, with AdMob ads and optional in-app purchases (IAP). It describes the repository as inspected on 2026-12-09; Play Console, AdMob and RevenueCat account status cannot be verified from code. Check current policies and the dashboards before release.

**AdSense approval is not the same as confirming AdMob app readiness.** Sign in to [AdMob](https://admob.google.com/) with the appropriate Google account, complete any AdMob account verification and payment steps, and check this app's own verification and readiness status. The app can be set up before it is publicly listed; full ad serving depends on AdMob's verification and review after a supported store listing is available. See [AdMob signup](https://support.google.com/admob/answer/7356219) and [app readiness](https://support.google.com/admob/answer/10564477).

## What is already in the game

- Android is a Capacitor app using [CapacitorPlatform](../../core/platforms/CapacitorPlatform.ts). Its package is `io.hyperchip.breakawall`, its current version is `1.0` / version code `1`, and it targets Android API 36 in [variables.gradle](../../native/wall/android/variables.gradle). The current [Play target requirement](https://support.google.com/googleplay/android-developer/answer/11926878) for new mobile apps is API 36 or higher; check again at submission.
- [platforms.config.json](platforms.config.json) already contains an Android AdMob app ID, interstitial and rewarded unit IDs, plus RevenueCat Google Play and Test Store public SDK keys. Their existence does **not** prove the accounts, ad units or products are active. AdMob `test` is currently `true`.
- AdMob initialization, interstitial and rewarded requests, consent-form calls, background pause and local app saves are implemented. Interstitials are limited in code to none in the first 90 seconds and then at most one every 120 seconds. See [README: Ads](README.md#ads) for the game's placements; verify them on Android.
- The shop and RevenueCat purchase methods exist. The shop appears from wall 5, offers prices from the store when available, grants successful purchases, and attempts to restore durable purchases at startup. `NO ADS` removes break ads, not optional rewarded videos.
- `npm run android` opens the Android panel; the build tools generate the Android icon/splash from the game's icon and can create a signed AAB. See [phone app instructions](../../native/README.md).

## Release risks to address first

These are code findings, not claims that Google has already rejected the game:

- [ ] **Consent:** [CapacitorPlatform](../../core/platforms/CapacitorPlatform.ts) requests consent information and may show a form, but it logs `canRequestAds` without using it to gate ad loading; it also continues after consent errors. Respect the updated consent state before requesting ads, including after errors, and add an accessible privacy-options entry point when required. Configure and test the applicable EEA, UK, Switzerland and other regional messages using [Google's UMP guidance](https://developers.google.com/admob/android/privacy).
- [ ] **No fake store in production:** Android's `canBuy()` always returns true, and a missing key or RevenueCat initialization failure falls back to a fake BUY/CANCEL dialog that grants items. Gate or disable this fallback in release builds. If launching without IAP, explicitly hide/disable the Android shop; merely removing the RevenueCat key will activate the mock shop.
- [ ] **No fake ads in production:** Android can fall back to a fake rewarded-ad screen, including after initialization failure or via the settings' mock-ads switch. Prevent mock ads and the mock toggle from being available to production players; an unavailable real rewarded ad must not grant a reward.
- [ ] **Play privacy policy:** host a public, app-specific privacy policy and link it both in the Play listing and inside the app. Review the data collected or shared by AdMob, RevenueCat and other included SDKs before completing Data safety. See [Play review requirements](https://support.google.com/googleplay/android-developer/answer/9859455).
- [ ] **Before enabling IAP:** fix the purchase and restore risks in the IAP section below, then test actual Play Billing transactions. The current mock and RevenueCat Test Store do not verify Play Billing.

## 1. Set up Google Play

- [ ] Create or verify the Play Console developer account and complete the identity, contact and device verification steps that apply to it.
- [ ] Create the game in [Play Console](https://play.google.com/console/) with package `io.hyperchip.breakawall`, or decide on a different package **before** the first upload. Package names are permanent; keep the Capacitor config and Gradle `applicationId` consistent.
- [ ] Complete the dashboard: app name, descriptions, category, support email, icon, screenshots and other listing assets; countries/regions; content rating; target audience; ads declaration (**contains ads**); Data safety; privacy policy; app access instructions if applicable. Check Families requirements if children are in the target audience.
- [ ] Configure Play App Signing and create a separate upload key using `npm run android` > Keys. Keep the upload keystore and passwords outside the repository and backed up. Play uses the app signing key for distribution; the upload key signs submissions.
- [ ] Check the account's production eligibility. For a **personal developer account created after November 13, 2023**, Google requires at least 12 testers continuously opted in to a closed test for 14 days before applying for production access. Internal testing alone does not satisfy this. See [testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465).

## 2. Configure and test AdMob

- [ ] In AdMob, verify the existing app and both ad units belong to the correct account and to `io.hyperchip.breakawall`. If needed, create the Android app as not yet listed, create interstitial and rewarded units, and put their IDs in [platforms.config.json](platforms.config.json). The app ID uses `~`; ad unit IDs use `/`.
- [ ] Finish account/payment verification and set up and publish the relevant consent messages in AdMob Privacy & messaging. Fix the consent handling above before requesting live ads.
- [ ] Keep `android.admob.test: true` during development and use Google test ads/test devices. Do not click your own live ads. Exercise both formats on a device: no-fill, no network, cancellation, app backgrounding, pause, audio restoration and rewards only after the actual reward callback.
- [ ] Set the developer website in the Play listing and host Google's AdMob-provided `app-ads.txt` entry at the website root. Once the public store listing can be linked, link it in AdMob, request app verification if prompted, and monitor [app-ads.txt verification](https://support.google.com/admob/answer/14538460) and app readiness. Ad serving may be limited during review; this is separate from Play publishing approval.
- [ ] Before the production AAB, change `android.admob.test` to `false` after testing, verify the real IDs, and confirm neither mock ads nor test-only controls are available to players.

## 3. Decide whether to launch without purchases

IAP is optional for publication. To release ads-only, disable the Android shop and mock purchase path in production code, verify no purchase buttons are visible, and test that the game works without a billing connection. Do not assume deleting the `iap` keys disables the shop: it selects mock purchases instead. The changes above are not yet implemented.

## 4. Set up IAP when ready

### Console setup

- [ ] Set up a Google Play payments/merchant profile, agreements, tax and payout information as required by Play Console. Create and activate one-time products with the IDs below and set prices and availability. Confirm the products and offers are available to the test track and countries.
- [ ] Connect the Play app in RevenueCat using its [Google Play service credentials](https://www.revenuecat.com/docs/service-credentials/creating-play-service-credentials), grant the requested Play permissions, upload the private credential **only to RevenueCat**, and verify the connection. Credentials can take time to propagate. Never commit the service-account JSON to the repo.
- [ ] Import/configure the products in RevenueCat and verify the existing `goog_` public SDK key belongs to this project and Play app. Configure real-time notifications as appropriate for purchase/refund handling. Entitlements and offerings may be useful for durable products, but the current code fetches products directly by ID rather than using offerings.

| Product ID | Intended type | In-game item |
| --- | --- | --- |
| `starter` | One-time | Starter pack: weapon levels, cash, medals and a rare look |
| `no_ads` | Durable | No break ads |
| `double_cash` | Durable | Double cash |
| `auto_hold` | Durable | Auto hold |
| `medals_20` | Consumable | 20 medals |
| `medals_60` | Consumable | 60 medals |
| `medals_150` | Consumable | 150 medals |

Use the shop definitions in [wall.json](ui/wall.json) as the source for IDs and contents. Set and verify the correct consumable/non-consumable behavior in Play and RevenueCat; don't attach consumables to permanent entitlements. Avoid showing the hardcoded fallback dollar prices as authoritative when store prices are unavailable.

### Code and purchase reliability

- [ ] Change the Android activity from `singleTask` to a RevenueCat-supported `standard` or `singleTop` launch mode, then test return from external payment authentication. The current [AndroidManifest.xml](../../native/wall/android/app/src/main/AndroidManifest.xml) uses `singleTask`; [RevenueCat's Capacitor setup](https://www.revenuecat.com/docs/getting-started/installation/capacitor) warns it can cancel purchases during bank-app verification.
- [ ] Implement reliable, idempotent fulfillment and recovery for pending/interrupted purchases and consumables. Currently the shop grants after a purchase call returns true, but there is no transaction-ID fulfillment ledger or recovery of an interrupted medal grant. Review RevenueCat's [consumable guidance](https://www.revenuecat.com/docs/platform-resources/non-subscriptions); a backend ledger/webhook or another durable, verified approach is needed so paid items aren't lost or duplicated.
- [ ] Define and test restore semantics for the starter pack: [WallProgress](game/data/WallProgress.ts) currently restores its ownership flag only, not its weapon levels, cash, medals or rare look. Decide which contents are durable and ensure a paid purchase interrupted before fulfillment can be recovered without duplicating already granted items.
- [ ] Verify durable items, refund/revocation handling, repeat consumable purchases, pending transactions and Google Play purchase acknowledgement/consumption with the installed RevenueCat SDK. Confirm restore after reinstall and account/device changes. Android game progress is stored locally; do not assume normal progress or spent consumables synchronize across devices.
- [ ] Review the starter pack's randomized rare look and any paid-currency random rewards against [Google Play monetization and randomized-item policies](https://support.google.com/googleplay/android-developer/answer/9858738), including any required odds disclosure and territory restrictions.

### Test real Play Billing

- [ ] Run `npm run test:wall-iap` from the repository root. This checks local entitlement and medal handling, unavailable offerings, checkout and restore blocking, interstitial suppression, and optional rewarded ads with mocked platform APIs. It does not verify an actual ad, RevenueCat's servers, Google Play Billing or recovery across uninstall.
- [ ] Debug `npm run android:run` and `npm run android:apk` use RevenueCat's `test_` Test Store key: useful for simulated success/cancel/failure, but not a Google Play transaction. An AAB built with `npm run android:aab` selects the `goog_` key. Never submit the RevenueCat Test Store key in a release build.
- [ ] Upload a signed AAB to a Play testing track, add license testers and track testers, opt in, and install the app **from Google Play** using a test account. Use [Google Play Billing testing](https://developer.android.com/google/play/billing/test) and verify that products, local prices and purchases appear through the real Play flow.
- [ ] Test successful, cancelled, declined, pending and interrupted purchases, duplicate taps, consumables bought twice, restart/reinstall and restore. Test the NO ADS entitlement separately from rewarded ads. Check RevenueCat and Play order records and ensure players receive exactly what they paid for.

## 5. Build and submit

1. Set `GAME=wall` in `.env`, install Android Studio/SDK and dependencies, and use `npm run android` to check package, keys and device setup. For local testing, use `npm run android:run` or `npm run android:apk`.
2. Resolve the release risks above, decide whether the shop is enabled, verify production ad configuration and increment `versionCode` for every subsequent upload.
3. Use the Android panel's **Build AAB** or run `npm run android:aab`. The output is `native/wall/android/app/build/outputs/bundle/release/app-release.aab`. Confirm the bundle is signed with the upload key and contains the expected app ID, ad settings and Google Play RevenueCat key.
4. Upload to internal testing, install and test from Play, review the pre-launch report and fix issues. If the account requires closed testing, complete it and obtain production access before proceeding.
5. Complete all Play Console dashboard declarations, submit the production release for review, and monitor both Play review and AdMob readiness. See [Google's release guide](https://support.google.com/googleplay/android-developer/answer/9859348).