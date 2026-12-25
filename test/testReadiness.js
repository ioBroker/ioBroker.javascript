'use strict';

/**
 * Waiting for instances and states: the start condition of a script and `waitForReady()` (#2568).
 *
 * The clock is a fake one, so nothing here waits for real. How the adapter uses it - a script that starts late, is
 * stopped or restarted while it waits - is tested in testFunctions.js.
 *
 * Run: npx mocha test/testReadiness.js --exit
 */

const assert = require('node:assert').strict;
const {
    ReadinessWatcher,
    normalizeReadyOptions,
    describeMissing,
    ReadyTimeoutError,
} = require('../build/lib/readiness');

const SOC = 'alias.0.battery.soc';
const ALIVE = 'system.adapter.modbus.0.alive';
const CONNECTION = 'modbus.0.info.connection';

/** States, objects and a clock that only moves with `advance()` */
class FakeHost {
    constructor() {
        this.wall = 1_800_000_000_000;
        this.mono = 0;
        this.states = {};
        this.objects = new Set();
        this.listeners = new Map();
        this.timers = new Map();
        this.nextTimer = 1;
        this.reads = [];
        /** ID -> function that answers a read instead of the states */
        this.answers = {};
    }

    getState(id) {
        this.reads.push(id);
        return this.answers[id] ? this.answers[id]() : Promise.resolve(this.states[id]);
    }

    objectExists(id) {
        return Promise.resolve(this.objects.has(id));
    }

    watch(id, callback) {
        if (!this.listeners.has(id)) {
            this.listeners.set(id, new Set());
        }
        this.listeners.get(id).add(callback);
        return () => {
            this.listeners.get(id).delete(callback);
            if (!this.listeners.get(id).size) {
                this.listeners.delete(id);
            }
        };
    }

    now() {
        return this.wall;
    }

    monotonic() {
        return this.mono;
    }

    setTimeout(callback, ms) {
        assert.ok(ms >= 0 && ms <= 0x7fffffff, `invalid delay ${ms}`);
        const id = this.nextTimer++;
        this.timers.set(id, { at: this.mono + ms, callback });
        return id;
    }

    clearTimeout(id) {
        this.timers.delete(id);
    }

    /** Writes a state as an adapter does; `age`: how long ago */
    set(id, val, { ack = true, q = 0, age = 0 } = {}) {
        this.states[id] = { val, ack, q, ts: this.wall - age, lc: 1 };
        this.objects.add(id);
        this.emit(id, this.states[id]);
    }

    emit(id, state) {
        for (const callback of [...(this.listeners.get(id) || [])]) {
            callback(state);
        }
    }

    async advance(ms) {
        const end = this.mono + ms;
        for (;;) {
            await settle();
            const next = [...this.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) {
                break;
            }
            this.timers.delete(next[0]);
            this.wall += next[1].at - this.mono;
            this.mono = next[1].at;
            next[1].callback();
        }
        this.wall += end - this.mono;
        this.mono = end;
        await settle();
    }

    get clean() {
        return !this.listeners.size && !this.timers.size;
    }
}

/** Lets the pending promises run */
async function settle() {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
    }
}

function watch(host, options) {
    const log = { ready: 0, timeouts: [], changes: [] };
    log.watcher = new ReadinessWatcher(normalizeReadyOptions(options), host, {
        onReady: () => log.ready++,
        onTimeout: missing => log.timeouts.push(missing),
        onChange: missing => log.changes.push(missing.map(m => m.reason)),
    });
    return log;
}

const reasons = log => log.watcher.getMissing().map(m => m.reason);

describe('Readiness of instances and states (#2568)', () => {
    let host;
    beforeEach(() => (host = new FakeHost()));

    it('is ready once, after two stable seconds, when Modbus is connected and the value is new', async () => {
        host.set(ALIVE, true);
        host.set(CONNECTION, false);
        const log = watch(host, {
            all: [{ instance: 'modbus.0', connected: true }, { id: SOC, maxAgeMs: 30_000, ack: true, q: 0 }],
            stableMs: 2000,
            timeoutMs: 60_000,
        });
        await settle();
        assert.deepEqual(reasons(log), ['notConnected', 'noValue']);

        await host.advance(1000);
        host.set(CONNECTION, true);
        assert.deepEqual(reasons(log), ['noValue']);
        host.set(SOC, 55, { age: 60_000 });
        assert.deepEqual(reasons(log), ['tooOld']);

        await host.advance(5000);
        assert.equal(log.ready, 0);
        host.set(SOC, 56);
        await host.advance(1999);
        assert.equal(log.ready, 0);
        await host.advance(1);
        assert.equal(log.ready, 1);
        assert.ok(host.clean, 'listeners or timers are left');

        host.set(CONNECTION, false);
        host.set(CONNECTION, true);
        await host.advance(100_000);
        assert.equal(log.ready, 1);
        assert.deepEqual(log.timeouts, []);
    });

    it('is ready at once if everything is met already, but never from the constructor', async () => {
        host.set(SOC, 50);
        const log = watch(host, { all: [{ id: SOC }] });
        assert.equal(log.ready, 0);
        await settle();
        assert.equal(log.ready, 1);
        assert.ok(host.clean);
    });

    it('starts the stable time again when the connection flaps', async () => {
        host.set(ALIVE, true);
        host.set(CONNECTION, true);
        const log = watch(host, { all: [{ instance: 'modbus.0' }], stableMs: 2000 });
        for (let i = 0; i < 5; i++) {
            await host.advance(1500);
            host.set(CONNECTION, false);
            await host.advance(100);
            host.set(CONNECTION, true);
        }
        assert.equal(log.ready, 0);
        await host.advance(2000);
        assert.equal(log.ready, 1);
    });

    it('takes 0, false and an empty text as values, but not null', async () => {
        for (const val of [0, false, '']) {
            host.set(SOC, val);
            const log = watch(host, { all: [{ id: SOC, ack: true, q: 0 }] });
            await settle();
            assert.equal(log.ready, 1, JSON.stringify(val));
        }
        host.set(SOC, null);
        const log = watch(host, { all: [{ id: SOC }] });
        await settle();
        assert.deepEqual(reasons(log), ['noValue']);
    });

    it('does not overwrite an event with an older answer', async () => {
        let answer;
        host.answers[SOC] = () => new Promise(resolve => (answer = resolve));
        const log = watch(host, { all: [{ id: SOC, equals: true }], stableMs: 1000 });
        host.set(SOC, true);
        await host.advance(500);
        answer({ val: false, ack: true, ts: host.wall - 1000 });
        await host.advance(500);
        assert.equal(log.ready, 1);
    });

    it('notices that a value gets too old without any event', async () => {
        host.set(SOC, 50);
        const log = watch(host, { all: [{ id: SOC, maxAgeMs: 1000 }], stableMs: 5000 });
        await host.advance(1000);
        assert.deepEqual(reasons(log), []);
        await host.advance(1);
        assert.deepEqual(reasons(log), ['tooOld']);
        await host.advance(10_000);
        assert.equal(log.ready, 0);

        // the same value again: `lc` does not change, `ts` does
        for (let i = 0; i < 11; i++) {
            host.set(SOC, 50);
            await host.advance(500);
        }
        assert.equal(log.ready, 1);
    });

    it('checks ack, quality, the value and the range', async () => {
        const check = async (condition, val, options) => {
            host.set(SOC, val, options);
            const log = watch(host, { all: [{ id: SOC, ...condition }] });
            await settle();
            const result = log.ready ? 'ready' : reasons(log)[0];
            log.watcher.cancel();
            return result;
        };
        assert.equal(await check({ ack: true }, 1, { ack: false }), 'ack');
        assert.equal(await check({ ack: false }, 1, { ack: false }), 'ready');
        assert.equal(await check({ q: 0 }, 1, { q: 0x42 }), 'quality');
        assert.equal(await check({}, 1, { q: 0x42 }), 'ready');
        assert.equal(await check({ equals: 1 }, '1'), 'value');
        assert.equal(await check({ equals: false }, false), 'ready');
        assert.equal(await check({ min: 0, max: 100 }, 0), 'ready');
        assert.equal(await check({ min: 0, max: 100 }, 101), 'value');
        assert.equal(await check({ min: 0 }, -1), 'value');
        assert.equal(await check({ min: 0 }, 'unknown'), 'value');
        assert.equal(await check({ max: 5 }, NaN), 'value');
    });

    it('keeps apart: does not run, is not connected, has no indicator', async () => {
        const log = watch(host, { all: [{ instance: 'modbus.0' }] });
        await settle();
        assert.deepEqual(reasons(log), ['notRunning']);
        host.set(ALIVE, true);
        assert.deepEqual(reasons(log), ['noIndicator']);
        assert.match(describeMissing(log.watcher.getMissing()[0]), /no state "modbus\.0\.info\.connection"/);
        host.set(CONNECTION, false);
        assert.deepEqual(reasons(log), ['notConnected']);
        // a stopped instance may leave `true` behind
        host.set(ALIVE, false);
        host.set(CONNECTION, true);
        assert.deepEqual(reasons(log), ['notRunning']);
        // the expired state is deleted
        host.emit(ALIVE, null);
        assert.deepEqual(reasons(log), ['notRunning']);
        host.set(ALIVE, true);
        assert.equal(log.ready, 1);

        const running = watch(host, { all: [{ instance: 'modbus.0', connected: false }] });
        host.set(CONNECTION, false);
        await settle();
        assert.equal(running.ready, 1);
    });

    it('understands a list of clients as connection', async () => {
        host.set(ALIVE, true);
        host.set(CONNECTION, '');
        const log = watch(host, { all: [{ instance: 'modbus.0' }] });
        await settle();
        assert.deepEqual(reasons(log), ['notConnected']);
        host.set(CONNECTION, 'tablet, phone');
        assert.equal(log.ready, 1);
    });

    it('tells once that the time is over and goes on, or ends if it is canceled then', async () => {
        const log = watch(host, { all: [{ id: SOC }], timeoutMs: 60_000 });
        await host.advance(59_999);
        assert.equal(log.timeouts.length, 0);
        await host.advance(100_000);
        assert.equal(log.timeouts.length, 1);
        assert.equal(log.timeouts[0][0].reason, 'noValue');
        host.set(SOC, 1);
        assert.equal(log.ready, 1);

        let ready = 0;
        const watcher = new ReadinessWatcher(normalizeReadyOptions({ all: [{ id: 'a.0.b' }], timeoutMs: 10 }), host, {
            onReady: () => ready++,
            onTimeout: () => watcher.cancel(),
        });
        await host.advance(10);
        host.set('a.0.b', 1);
        await host.advance(10);
        assert.equal(ready, 0);
        assert.ok(host.clean);
    });

    it('leaves nothing behind when it is canceled, also while it reads', async () => {
        host.answers[SOC] = () => Promise.reject(new Error('late'));
        const log = watch(host, { all: [{ instance: 'modbus.0' }, { id: SOC }], stableMs: 10, timeoutMs: 1000 });
        log.watcher.cancel();
        assert.ok(host.clean);
        await host.advance(100_000);
        assert.ok(host.clean);
        assert.equal(log.ready + log.timeouts.length + log.changes.length, 0);
    });

    it('names a missing permission and reads again later', async () => {
        host.answers[SOC] = () => Promise.reject(new Error('permissionError'));
        const log = watch(host, { all: [{ id: SOC }], timeoutMs: 1000 });
        await host.advance(1000);
        assert.equal(log.timeouts[0][0].reason, 'error');
        assert.match(describeMissing(log.timeouts[0][0]), /permissionError/);
        delete host.answers[SOC];
        host.states[SOC] = { val: 1, ack: true, ts: host.wall };
        await host.advance(30_000);
        assert.equal(log.ready, 1);
        assert.ok(host.clean);
    });

    it('measures durations without the wall clock, which jumps when the time is set after the boot', async () => {
        host.set(SOC, 1);
        const log = watch(host, { all: [{ id: SOC }], stableMs: 2000, timeoutMs: 60_000 });
        await host.advance(100);
        host.wall += 86_400_000;
        await host.advance(100);
        assert.equal(log.ready + log.timeouts.length, 0);
        await host.advance(1800);
        assert.equal(log.ready, 1);
        assert.equal(log.timeouts.length, 0);
    });

    it('waits longer than a timer can', async () => {
        const log = watch(host, { all: [{ id: SOC }], timeoutMs: 30 * 86_400_000 });
        await host.advance(29 * 86_400_000);
        assert.equal(log.timeouts.length, 0);
        await host.advance(86_400_000);
        assert.equal(log.timeouts.length, 1);
    });

    it('two that wait for each other time out and can be canceled', async () => {
        const a = watch(host, { all: [{ id: '0_userdata.0.b' }], timeoutMs: 1000 });
        const b = watch(host, { all: [{ id: '0_userdata.0.a' }], timeoutMs: 1000 });
        await host.advance(5000);
        assert.deepEqual([a.ready, b.ready, a.timeouts.length, b.timeouts.length], [0, 0, 1, 1]);
        a.watcher.cancel();
        b.watcher.cancel();
        assert.ok(host.clean);
    });

    it('refuses options that can never be met', () => {
        const invalid = [
            undefined,
            {},
            { all: [] },
            { all: ['modbus.0'] },
            { all: [{}] },
            { all: [{ instance: 'modbus' }] },
            { all: [{ instance: 'modbus.0', id: 'a.0.b' }] },
            { all: [{ instance: 'modbus.0', connected: 'yes' }] },
            { all: [{ id: 'a.*' }] },
            { all: [{ id: 'a.0.b', maxAgeMs: 0 }] },
            { all: [{ id: 'a.0.b', min: '5' }] },
            { all: [{ id: 'a.0.b', equals: {} }] },
            { all: [{ id: 'a.0.b' }], stableMs: -1 },
            { all: [{ id: 'a.0.b' }], timeoutMs: '60' },
        ];
        for (const options of invalid) {
            assert.throws(() => normalizeReadyOptions(options), TypeError, JSON.stringify(options));
        }
        assert.deepEqual(normalizeReadyOptions({ all: [{ instance: 'system.adapter.modbus.0' }] }).all, [
            { instance: 'modbus.0', connected: true },
        ]);
    });

    it('names all missing conditions in the error', () => {
        const error = new ReadyTimeoutError(60_000, [
            { condition: { instance: 'modbus.0' }, reason: 'notConnected' },
            { condition: { id: SOC, maxAgeMs: 30_000 }, reason: 'tooOld' },
        ]);
        assert.equal(
            error.message,
            `Not ready after 60000 ms: modbus.0 is not connected; ${SOC} is older than 30000 ms`,
        );
        assert.equal(error.name, 'ReadyTimeoutError');
        assert.equal(error.missing.length, 2);
    });
});
