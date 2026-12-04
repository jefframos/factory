import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GameplaySession, type GameplaySessionHost } from '../../../core/platforms/GameplaySession';
import { onControlModeChange, setTouchControls, usesTouchControls } from '../game/Controls';

function fixture() {
    const calls: string[] = [];
    let reward = true;
    const host: GameplaySessionHost = {
        platform: {
            async gameplayStart() { calls.push('start'); },
            async gameplayStop() { calls.push('stop'); },
            async showCommercialBreak() { calls.push('commercial'); },
            async showRewardedVideo(placement) { calls.push(`reward:${placement}`); return reward; },
        },
        adsEnabled: () => true,
        changed: blocked => calls.push(`blocked:${blocked}`),
        activeChanged: active => calls.push(`active:${active}`),
        hush: blocked => calls.push(`hush:${blocked}`),
        report: error => calls.push(`error:${String(error)}`),
    };
    const session = new GameplaySession(host);
    return { session, calls, host, reward(value: boolean) { reward = value; } };
}

test('gameplay begins only after load and interaction, with balanced popup-close ad notifications', async () => {
    const { session, calls } = fixture();
    session.begin();
    await session.settled();
    assert(!calls.includes('start'));
    session.ready();
    await session.settled();
    assert.equal(calls.filter(c => c === 'start').length, 1);
    session.setPopup('settings', true);
    session.setPopup('settings', true);
    await session.settled();
    assert.equal(calls.filter(c => c === 'stop').length, 1);
    assert(!calls.includes('commercial'));
    session.setPopup('settings', false);
    session.setPopup('settings', false);
    assert(session.adPlaying);
    await session.settled();
    await new Promise(resolve => setImmediate(resolve));
    await session.settled();
    assert.equal(calls.filter(c => c === 'commercial').length, 1);
    assert.equal(calls.filter(c => c === 'start').length, 2);
    assert(calls.indexOf('stop') < calls.indexOf('commercial'));
    session.dispose();
    await session.settled();
    assert.equal(calls.at(-1), 'stop');
});

test('nested popup/platform/visibility blockers never resume prematurely or request duplicate ads', async () => {
    const { session, calls } = fixture();
    session.ready(); session.begin();
    session.setPopup('wardrobe', true);
    session.setPopup('settings', true);
    session.setPopup('settings', false);
    assert(!calls.includes('commercial'));
    session.setBlocked('platform', true);
    session.setBlocked('hidden', true);
    session.setPopup('wardrobe', false);
    await new Promise(resolve => setImmediate(resolve));
    assert(!session.gameplayActive);
    session.setBlocked('platform', false);
    assert(!session.gameplayActive);
    session.setBlocked('hidden', false);
    assert(session.gameplayActive);
});

test('rewarded videos require true completion, block input/audio, and restore on failure', async () => {
    const { session, calls, host, reward } = fixture();
    session.ready(); session.begin();
    let finish!: (value: boolean) => void;
    host.platform.showRewardedVideo = () => new Promise(resolve => { finish = resolve; });
    const pending = session.watchRewarded('coins');
    assert(session.adPlaying);
    assert(session.blocked);
    assert.equal(await session.watchRewarded('coins'), 'unavailable');
    await session.settled();
    finish(true);
    assert.equal(await pending, 'completed');
    assert.equal(session.adPlaying, false);
    assert.equal(calls.filter(c => c === 'hush:true').length, 1);
    host.platform.showRewardedVideo = async () => false;
    reward(false);
    assert.equal(await session.watchRewarded('cash'), 'cancelled');
    host.platform.showRewardedVideo = async () => { throw new Error('SDK unavailable'); };
    await assert.rejects(session.watchRewarded('gems'), /SDK unavailable/);
    assert(!session.adPlaying);
    assert(session.gameplayActive);
    assert(calls.includes('hush:false'));
    host.adsEnabled = () => false;
    assert.equal(await session.watchRewarded('coins'), 'unavailable');
});

test('closing for mouse capture can suppress the commercial and commercial failures are reported', async () => {
    const { session, host, calls } = fixture();
    session.ready(); session.begin();
    session.setPopup('settings', true);
    session.setPopup('settings', false, false);
    await session.settled();
    assert(!calls.includes('commercial'));
    host.platform.showCommercialBreak = async () => { throw new Error('Ad failed'); };
    await session.commercialBreak();
    assert(calls.some(c => c.includes('Ad failed')));
    assert(session.gameplayActive);
    assert(!session.adPlaying);
});

test('manual input mode overrides detection and notifies all consumers; abort removes subscriptions', () => {
    const prior = Object.getOwnPropertyDescriptor(globalThis, 'window');
    const query = Object.assign(new EventTarget(), { matches: false });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { matchMedia: () => query } });
    const abort = new AbortController();
    const modes: boolean[] = [];
    try {
        onControlModeChange(() => modes.push(usesTouchControls()), abort.signal);
        assert(!usesTouchControls());
        setTouchControls(true);
        assert(usesTouchControls());
        setTouchControls(true);
        setTouchControls(false);
        query.matches = true;
        query.dispatchEvent(new Event('change'));
        assert(!usesTouchControls());
        setTouchControls(undefined);
        assert(usesTouchControls());
        assert.deepEqual(modes, [true, false, false, true]);
        abort.abort();
        setTouchControls(false);
        assert.deepEqual(modes, [true, false, false, true]);
    } finally {
        setTouchControls(undefined);
        if (prior) Object.defineProperty(globalThis, 'window', prior);
        else Reflect.deleteProperty(globalThis, 'window');
    }
});
