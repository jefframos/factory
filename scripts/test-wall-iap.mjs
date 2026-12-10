import { build } from 'esbuild';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.window = globalThis;
globalThis.wallTestSave = new Map();

const stubs = {
    name: 'wall-iap-stubs',
    setup(builder) {
        builder.onResolve({ filter: /^core\/platforms\/(SaveStorage|PlatformHandler)$/ }, ({ path }) => ({ path, namespace: 'wall-iap' }));
        builder.onLoad({ filter: /.*/, namespace: 'wall-iap' }, ({ path }) => ({
            contents: path.endsWith('SaveStorage')
                ? 'export const SaveStorage = { getItem: key => globalThis.wallTestSave.get(key) ?? null, setItem: (key, value) => globalThis.wallTestSave.set(key, value), saveOnLeave: () => {} };'
                : 'export default { instance: { platformIfReady: null } };',
            loader: 'js',
        }));
    },
};

const result = await build({ entryPoints: ['games/wall/game/data/WallProgress.ts'], bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [stubs] });
const module = { exports: {} };
new Function('module', 'exports', result.outputFiles[0].text)(module, module.exports);
const { WallProgress } = module.exports;
const products = JSON.parse(fs.readFileSync('games/wall/ui/wall.json', 'utf8')).shop.products;

WallProgress.begin();
assert.equal(WallProgress.holdButton, false, 'HOLD starts locked before the first rewind');
assert.equal(WallProgress.holdRateWhile(true), WallProgress.holdRate, 'holding has the normal rate without Auto Hold');
const initialLevel = WallProgress.punchLevel;
const owned = ['starter', 'no_ads', 'double_cash', 'auto_hold'];
assert.equal(WallProgress.applyStoreOwnership(owned), true);
assert.equal(WallProgress.punchLevel, initialLevel + 5);
assert.equal(WallProgress.medals, 15);
assert.equal(WallProgress.noAds, true);
assert.equal(WallProgress.boughtMult('cash'), 2);
assert.equal(WallProgress.autoHold, true);
assert.equal(WallProgress.holdRateWhile(false), WallProgress.holdRate, 'automatic attacks use the normal rate');
assert.equal(WallProgress.holdRateWhile(true), WallProgress.holdRate * 4, 'holding with Auto Hold quadruples the attack rate');
assert.equal(WallProgress.holdButton, true, 'buying Auto Hold unlocks the button before the first rewind');
assert.equal(WallProgress.applyStoreOwnership(owned), false);
assert.equal(WallProgress.medals, 15);
for (const id of ['medals_20', 'medals_60', 'medals_150', 'medals_20']) {
    WallProgress.grant(products.find((product) => product.id === id));
}
assert.equal(WallProgress.medals, 265);
assert.equal(WallProgress.claimShopChest('hourly', 3600, 1), true);
assert.equal(WallProgress.claimShopChest('hourly', 3600, 1), false);
assert.equal(WallProgress.claimShopChest('threeHour', 10800, 3), true);
assert.equal(WallProgress.medals, 269);
WallProgress.saveNow();
WallProgress.begin();
assert.equal(WallProgress.applyStoreOwnership(owned), false);
assert.equal(WallProgress.medals, 269);
assert.ok(WallProgress.shopChestIn('hourly') > 0, 'chest cooldown persists after reload');
assert.equal(WallProgress.shopChestIn('daily'), 0, 'chest cooldowns are independent');
WallProgress.applyStoreOwnership([]);
assert.equal(WallProgress.noAds, false);
assert.equal(WallProgress.boughtMult('cash'), 1);
assert.equal(WallProgress.autoHold, false);
assert.equal(WallProgress.holdRateWhile(true), WallProgress.holdRate, 'the speed boost ends when ownership is revoked');
assert.equal(WallProgress.holdButton, false, 'the button remains locked before rewind if Auto Hold is revoked');
WallProgress.saveNow();
console.log('Wall IAP progress checks passed.');

globalThis.addEventListener = () => { };
globalThis.removeEventListener = () => { };
const holdStubs = {
    'pixi.js': 'export class Container { constructor() { this.children = []; this.scale = { set() {} }; this.position = { set() {} }; } addChild(...children) { this.children.push(...children); } on() {} } export class Circle {}',
    'gsap': 'export default { killTweensOf() {}, to() {} };',
    './parts': 'import { Container } from "pixi.js"; export class RoundFace extends Container {} export const sprite = () => new Container(); export const text = value => Object.assign(new Container(), { text: value });',
};
const holdBundle = await build({
    entryPoints: ['games/wall/game/ui/HoldButton.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
    plugins: [{
        name: 'wall-hold-stubs',
        setup(builder) {
            builder.onResolve({ filter: /.*/ }, ({ path }) => holdStubs[path] ? { path, namespace: 'wall-hold' } : undefined);
            builder.onLoad({ filter: /.*/, namespace: 'wall-hold' }, ({ path }) => ({ contents: holdStubs[path], loader: 'js' }));
        },
    }],
});
const holdModule = { exports: {} };
new Function('module', 'exports', holdBundle.outputFiles[0].text)(holdModule, holdModule.exports);
const hold = new holdModule.exports.HoldButton();
hold.latching = true;
assert.equal(hold.pressed, true, 'Auto Hold starts attacking as soon as the entitlement becomes active');
hold.press(1);
assert.equal(hold.holding, true, 'holding the button exposes the speed boost');
hold.onUp({ pointerId: 1, type: 'pointerup' });
assert.equal(hold.pressed, false, 'tapping Auto Hold pauses attacks');
hold.press(2);
hold.onUp({ pointerId: 2, type: 'pointerup' });
assert.equal(hold.pressed, true, 'tapping Auto Hold again resumes attacks');
hold.press(3);
hold.pointerStartedAt -= 400;
hold.onUp({ pointerId: 3, type: 'pointerup' });
assert.equal(hold.pressed, true, 'releasing a long hold leaves automatic attacks running');
assert.equal(hold.holding, false, 'releasing the button ends the speed boost');
hold.latching = false;
assert.equal(hold.pressed, false, 'revoking Auto Hold stops automatic attacks');
console.log('Wall Auto Hold checks passed.');

const platformStubs = {
    '@capacitor/core': 'export const Capacitor = globalThis.wallIapFixture.capacitor;',
    '@capacitor/app': 'export const App = globalThis.wallIapFixture.app;',
    '@capacitor/preferences': 'export const Preferences = globalThis.wallIapFixture.preferences;',
    '@capacitor-community/admob': 'export const AdMob = globalThis.wallIapFixture.admob; export const AdmobConsentStatus = {}; export const InterstitialAdPluginEvents = {}; export const RewardAdPluginEvents = {};',
    '@revenuecat/purchases-capacitor': 'export const Purchases = globalThis.wallIapFixture.sdk; export const LOG_LEVEL = { DEBUG: "debug" }; export const PURCHASES_ERROR_CODE = { PURCHASE_CANCELLED_ERROR: "cancelled" };',
    '../audio/SoundManager': 'export default { instance: globalThis.wallIapFixture.sound };',
    './MockPlatform': 'export const fakePurchase = () => { throw new Error("unexpected mock purchase"); }; export const fakeRewardedVideo = async () => {};',
    './PlatformHandler': 'export default globalThis.wallIapFixture.handler;',
};
const platformBundle = await build({
    entryPoints: ['core/platforms/CapacitorPlatform.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    define: { 'import.meta.env.VITE_IAP_TEST': 'true' },
    plugins: [{
        name: 'wall-iap-platform-stubs',
        setup(builder) {
            builder.onResolve({ filter: /.*/ }, ({ path }) => platformStubs[path] ? { path, namespace: 'wall-iap-platform' } : undefined);
            builder.onLoad({ filter: /.*/, namespace: 'wall-iap-platform' }, ({ path }) => ({ contents: platformStubs[path], loader: 'js' }));
        },
    }],
});

globalThis.localStorage = { getItem: () => null, setItem: () => { }, removeItem: () => { } };
globalThis.wallIapFixture = {
    capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' },
    app: {},
    preferences: {},
    admob: {},
    sound: { muteAllSounds: () => { }, restoreSound: () => { } },
    handler: { IAP: { revenuecatTest: 'test_fixture' } },
    sdk: {
        setLogLevel: async () => { },
        configure: async () => { },
        addCustomerInfoUpdateListener: async () => { },
        getVirtualCurrencies: async () => ({ virtualCurrencies: { all: {} } }),
        getOfferings: async () => ({ current: { identifier: 'shop', availablePackages: [{ identifier: 'no_ads', product: { priceString: '$2.99' } }] } }),
    },
};
const platformModule = { exports: {} };
new Function('module', 'exports', platformBundle.outputFiles[0].text)(platformModule, platformModule.exports);
const platform = new platformModule.exports.default();
assert.deepEqual(await platform.productPrices(['no_ads']), { no_ads: '$2.99' });
globalThis.wallIapFixture.sdk.getOfferings = async () => { throw new Error('offline'); };
assert.deepEqual(await platform.productPrices(['no_ads']), {}, 'a failed offering refresh must not expose stale prices');
let finishAdLoad;
let adLoads = 0;
globalThis.wallIapFixture.handler.ADMOB = { rewarded: 'test-unit', test: true };
globalThis.wallIapFixture.admob.prepareRewardVideoAd = () => {
    adLoads++;
    return new Promise((resolve) => { finishAdLoad = resolve; });
};
platform.realRewarded = true;
const firstAdLoad = platform.loadRewarded();
const secondAdLoad = platform.loadRewarded();
assert.equal(firstAdLoad, secondAdLoad, 'repeated ad requests must share one pending load');
assert.equal(adLoads, 1);
finishAdLoad();
assert.equal(await firstAdLoad, true);
console.log('Wall RevenueCat offering checks passed.');

globalThis.wallAdsFixture = {
    noAds: false,
    breaks: 0,
    videos: 0,
};
const adsStubs = {
    'core/platforms/PlatformHandler': 'const platform = { gameplayStart: async () => {}, gameplayStop: async () => {}, showCommercialBreak: async () => { globalThis.wallAdsFixture.breaks++; }, showRewardedVideo: async () => { globalThis.wallAdsFixture.videos++; return globalThis.wallAdsFixture.videoResult ?? true; } }; export default { ENABLE_VIDEO_ADS: true, instance: { platform } };',
    '../audio/WallAudio': 'export const WallAudio = { hush: () => {} };',
    '../data/WallProgress': 'export const WallProgress = { get noAds() { return globalThis.wallAdsFixture.noAds; } };',
};
const adsBundle = await build({
    entryPoints: ['games/wall/game/ads/Gameplay.ts'],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    define: { 'import.meta.env.VITE_PLATFORM': '"android"' },
    plugins: [{
        name: 'wall-ads-stubs',
        setup(builder) {
            builder.onResolve({ filter: /.*/ }, ({ path }) => adsStubs[path] ? { path, namespace: 'wall-ads' } : undefined);
            builder.onLoad({ filter: /.*/, namespace: 'wall-ads' }, ({ path }) => ({ contents: adsStubs[path], loader: 'js' }));
        },
    }],
});
const adsModule = { exports: {} };
new Function('module', 'exports', adsBundle.outputFiles[0].text)(adsModule, adsModule.exports);
const { Gameplay } = adsModule.exports;
Gameplay.begin();
Gameplay.setInterstitialsReady(false);
await Gameplay.commercialBreak();
assert.equal(globalThis.wallAdsFixture.breaks, 0, 'interstitials wait for entitlement verification');
Gameplay.setInterstitialsReady(true);
Gameplay.setBlocked('shop', true);
Gameplay.setBlocked('purchase', true);
Gameplay.setBlocked('shop', false);
assert.equal(Gameplay.active, true, 'gameplay resumes when the shop closes during checkout');
await Gameplay.commercialBreak();
assert.equal(await Gameplay.watchVideo(), false);
assert.equal(globalThis.wallAdsFixture.breaks, 0, 'checkout blocks interstitials');
assert.equal(globalThis.wallAdsFixture.videos, 0, 'checkout blocks rewarded ads');
Gameplay.setBlocked('purchase', false);
assert.equal(globalThis.wallAdsFixture.breaks, 0, 'finishing checkout does not trigger an interstitial');
await Gameplay.commercialBreak();
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'interstitials still work without No Ads');
globalThis.wallAdsFixture.noAds = true;
Gameplay.setBlocked('settings', true);
Gameplay.setBlocked('settings', false);
await Gameplay.commercialBreak();
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'No Ads blocks automatic and explicit interstitials');
assert.equal(await Gameplay.watchVideo(), true);
assert.equal(globalThis.wallAdsFixture.videos, 1, 'No Ads leaves optional rewarded ads available');
let finishVideo;
globalThis.wallAdsFixture.videoResult = new Promise((resolve) => { finishVideo = resolve; });
const video = Gameplay.watchVideo();
assert.equal(Gameplay.videoStatus, 'loading');
finishVideo(false);
assert.equal(await video, false);
assert.equal(Gameplay.videoStatus, 'unavailable');
globalThis.wallAdsFixture.videoResult = true;
assert.equal(await Gameplay.watchVideo(), true);
assert.equal(Gameplay.videoStatus, 'idle');
console.log('Wall checkout and No Ads checks passed.');

let finishPurchase;
let finishRestore;
globalThis.wallShopFixture = {
    medals: 0,
    handler: {
        instance: {
            platformIfReady: {
                purchase: () => new Promise((resolve) => { finishPurchase = resolve; }),
                restorePurchases: () => new Promise((resolve) => { finishRestore = resolve; }),
                getEntitlements: async () => [],
            }
        }
    },
    gameplay: Gameplay,
};
const shopStubs = {
    'pixi.js': 'export class Container {} export class Circle {} export class Graphics {}',
    'gsap': 'export default { fromTo: () => {} };',
    'core/Game': 'export const Game = {};',
    'core/platforms/PlatformHandler': 'export default globalThis.wallShopFixture.handler;',
    '../ads/Gameplay': 'export const Gameplay = globalThis.wallShopFixture.gameplay;',
    '../analytics/WallAnalytics': 'export const WallAnalytics = { shop: () => {} };',
    '../audio/WallAudio': 'export const WallAudio = { play: () => {} };',
    '../data/Looks': 'export const LOOK_TABS = []; export const gainLook = () => {}; export const ownsLook = () => false;',
    '../data/WallConfig': 'export const PRODUCTS = []; export const short = value => String(value);',
    '../data/WallProgress': 'export const WallProgress = { get medals() { return globalThis.wallShopFixture.medals; }, grant: def => { globalThis.wallShopFixture.medals += def.give.medals ?? 0; }, saveNow: () => {}, applyStoreOwnership: () => false };',
    './parts': 'export const fit = () => {}; export const frame = () => {}; export const plainText = () => {}; export const sprite = () => {}; export const text = () => {}; export const write = () => {};',
};
const shopBundle = await build({
    entryPoints: ['games/wall/game/ui/Shop.ts'], bundle: true, platform: 'node', format: 'cjs', write: false,
    loader: { '.png': 'dataurl' },
    plugins: [{
        name: 'wall-shop-stubs',
        setup(builder) {
            builder.onResolve({ filter: /.*/ }, ({ path }) => shopStubs[path] ? { path, namespace: 'wall-shop' } : undefined);
            builder.onLoad({ filter: /.*/, namespace: 'wall-shop' }, ({ path }) => ({ contents: shopStubs[path], loader: 'js' }));
        },
    }],
});
const shopModule = { exports: {} };
new Function('module', 'exports', shopBundle.outputFiles[0].text)(shopModule, shopModule.exports);
const panel = Object.create(shopModule.exports.ShopPanel.prototype);
Object.assign(panel, { isOpen: true, buying: false, message: '', got: () => { }, build: () => { }, onToggle: () => { } });
globalThis.wallAdsFixture.noAds = false;
Gameplay.setBlocked('shop', true);
const purchase = panel.buy({ id: 'no_ads', kind: 'once', give: {} }, { scale: {} });
assert.equal(panel.message, 'Purchase processing...');
panel.setOpen(false);
assert.equal(panel.isOpen, false, 'shop can be closed while a purchase is in progress');
await Gameplay.commercialBreak();
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'a pending purchase must block interstitials');
globalThis.wallAdsFixture.noAds = true;
finishPurchase(true);
await purchase;
assert.equal(panel.buying, false, 'purchase lock must be released');
assert.equal(panel.message, 'Purchase complete.');
panel.isOpen = true;
Gameplay.setBlocked('shop', true);
const restore = panel.restore();
assert.equal(panel.message, 'Restoring purchases...');
panel.setOpen(false);
assert.equal(panel.isOpen, false, 'shop can be closed while restore is in progress');
finishRestore(['no_ads']);
await restore;
assert.equal(panel.buying, false, 'restore lock must be released');
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'successful No Ads purchase and restore must not trigger an interstitial');
globalThis.wallAdsFixture.noAds = false;
globalThis.wallShopFixture.handler.instance.platformIfReady.purchase = async () => { throw new Error('test failure'); };
await panel.buy({ id: 'no_ads', kind: 'once', give: {} }, { scale: {} });
assert.equal(panel.buying, false, 'a failed purchase must release the checkout lock');
assert.equal(panel.message, 'Purchase failed. Please try again.');
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'a failed purchase must not trigger an interstitial');
assert.equal(await Gameplay.watchVideo(), true, 'rewarded ads work again after checkout fails');
globalThis.wallShopFixture.handler.instance.platformIfReady.restorePurchases = async () => { throw new Error('test failure'); };
await panel.restore();
assert.equal(panel.buying, false, 'a failed restore must release the checkout lock');
assert.equal(panel.message, 'Restore failed. Please try again.');
assert.equal(globalThis.wallAdsFixture.breaks, 1, 'a failed restore must not trigger an interstitial');
globalThis.wallShopFixture.handler.instance.platformIfReady.purchase = async () => true;
let announcedMedals = 0;
panel.got = (_product, amount) => { announcedMedals = amount; };
await panel.buy({ id: 'medals_150', kind: 'consumable', give: { medals: 150 } }, { scale: {} });
assert.equal(globalThis.wallShopFixture.medals, 150);
assert.equal(announcedMedals, 150);
assert.equal(panel.message, '+150 MEDALS');
console.log('Wall shop checkout and restore checks passed.');