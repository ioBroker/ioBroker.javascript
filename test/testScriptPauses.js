'use strict';

/**
 * Pausing a script (#2569): when a pause ends, what survives a restart of the instance, and that a script is started
 * at most once. The clock is a fake one. How the adapter stops and starts the script is tested in testFunctions.js.
 *
 * Run: npx mocha test/testScriptPauses.js --exit
 */

const assert = require('node:assert').strict;
const { ReadinessWatcher, normalizeReadyOptions } = require('../build/lib/readiness');
const { ScriptPauses, normalizePauseOptions } = require('../build/lib/scriptPauses');
const { FakeHost, settle } = require('./lib/fakeReadinessHost');

const ID = 'script.js.Shading';
const DOOR = 'alias.0.terrace.open';
const MINUTE = 60_000;
const closed = { id: DOOR, equals: false, ack: true, q: 0 };

/** The adapter with one script, as far as the pauses need it */
class FakeAdapter {
    constructor(clock = new FakeHost()) {
        this.clock = clock;
        this.enabled = true;
        /** `stop`, `start` and `save` in their order */
        this.calls = [];
        this.reports = [];
        this.warnings = [];
        this.stored = '{}';
        this.connect();
    }

    connect() {
        const { clock } = this;
        this.pauses = new ScriptPauses({
            whyNot: id => (id !== ID ? 'there is no such script' : this.enabled ? null : 'it is disabled'),
            stop: () => {
                this.calls.push('stop');
                return this.stopping || Promise.resolve();
            },
            start: () => this.calls.push(this.pauses.has(ID) ? 'start while paused' : 'start'),
            save: json => {
                this.stored = json;
                this.calls.push('save');
                return Promise.resolve();
            },
            report: (_id, problem) => this.reports.push(problem),
            watch: (options, callbacks) => new ReadinessWatcher(normalizeReadyOptions(options), clock, callbacks),
            log: { info: () => {}, warn: text => this.warnings.push(text) },
            now: () => clock.now(),
            setTimeout: (callback, ms) => clock.setTimeout(callback, ms),
            clearTimeout: timer => clock.clearTimeout(timer),
        });
    }

    /** The instance ends and starts again after a time */
    async restart(ms) {
        this.pauses.close();
        assert.ok(this.clock.clean, 'nothing may be left of a stopped instance');
        await this.clock.advance(ms);
        this.calls = [];
        this.connect();
        this.pauses.restore(this.stored);
        const paused = this.pauses.has(ID);
        this.pauses.start();
        return paused;
    }

    get starts() {
        return this.calls.filter(call => call.startsWith('start'));
    }

    get pause() {
        return JSON.parse(this.stored)[ID];
    }
}

describe('Pausing a script (#2569)', () => {
    it('checks the options', () => {
        for (const options of [
            undefined,
            {},
            { reason: 'x' },
            { durationMs: 0 },
            { durationMs: '5' },
            { durationMs: NaN },
            { until: [] },
            { until: {} },
            { until: closed, stableMs: -1 },
            { until: closed, timeoutMs: 1000, onTimeout: 'other' },
            { durationMs: 1000, timeoutMs: 1000 },
            { durationMs: 1000, reason: 5 },
        ]) {
            assert.throws(() => normalizePauseOptions(options), TypeError, JSON.stringify(options));
        }
        assert.deepEqual(normalizePauseOptions({ until: closed, timeoutMs: 5 }), {
            until: [closed],
            stableMs: 0,
            timeoutMs: 5,
            onTimeout: 'stayPaused',
        });
    });

    it('ends after its time, is stored before the script is stopped, and starts the script once', async () => {
        const adapter = new FakeAdapter();
        const result = await adapter.pauses.pause(ID, { durationMs: 45 * MINUTE, reason: 'Party' }, 'script.js.Other');
        assert.deepEqual(result, { paused: true });
        assert.deepEqual(adapter.calls, ['save', 'stop']);
        assert.equal(adapter.pause.reason, 'Party');
        assert.equal(adapter.pause.by, 'script.js.Other');
        assert.equal(adapter.pause.endsAt - adapter.pause.since, 45 * MINUTE);

        await adapter.clock.advance(45 * MINUTE - 1);
        assert.deepEqual(adapter.starts, []);
        await adapter.clock.advance(1);
        assert.deepEqual(adapter.starts, ['start']);
        assert.equal(adapter.pause, undefined);
        await adapter.clock.advance(60 * MINUTE);
        assert.deepEqual(adapter.starts, ['start']);
        assert.ok(adapter.clock.clean);
    });

    it('does not touch the script if the condition is met already', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, false);
        assert.deepEqual(await adapter.pauses.pause(ID, { until: closed, stableMs: 3000 }), {
            paused: false,
            alreadyMet: true,
        });
        assert.deepEqual(adapter.calls, []);
        assert.ok(adapter.clock.clean);
    });

    it('waits until the contact does not bounce anymore', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, true);
        await adapter.pauses.pause(ID, { until: closed, stableMs: 3000 });
        for (let i = 0; i < 5; i++) {
            adapter.clock.set(DOOR, false);
            await adapter.clock.advance(1000);
            adapter.clock.set(DOOR, true);
            await adapter.clock.advance(100);
        }
        assert.deepEqual(adapter.starts, []);
        adapter.clock.set(DOOR, false);
        await adapter.clock.advance(2999);
        assert.deepEqual(adapter.starts, []);
        await adapter.clock.advance(1);
        assert.deepEqual(adapter.starts, ['start']);
        assert.ok(adapter.clock.clean);
    });

    it('stays paused while the state is unknown, and tells what is missing', async () => {
        const adapter = new FakeAdapter();
        assert.deepEqual(await adapter.pauses.pause(ID, { until: closed }), { paused: true });
        await adapter.clock.advance(24 * 60 * MINUTE);
        assert.deepEqual(adapter.starts, []);
        assert.equal(adapter.pause.missing[0].reason, 'noValue');
        adapter.clock.set(DOOR, false);
        await settle();
        assert.deepEqual(adapter.starts, ['start']);
    });

    it('reports a pause that takes too long, and still ends it with the condition', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, true);
        await adapter.pauses.pause(ID, { until: closed, timeoutMs: 5 * MINUTE });
        await adapter.clock.advance(5 * MINUTE);
        assert.equal(adapter.warnings.length, 1);
        assert.match(adapter.reports.at(-1), /alias\.0\.terrace\.open has the value true/);
        assert.equal(adapter.pause.timedOut, true);
        await adapter.clock.advance(60 * MINUTE);
        assert.equal(adapter.warnings.length, 1);
        assert.deepEqual(adapter.starts, []);
        adapter.clock.set(DOOR, false);
        await settle();
        assert.deepEqual(adapter.starts, ['start']);
        assert.equal(adapter.reports.at(-1), null);
    });

    it('starts the script after the time limit if that is wanted', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, true);
        await adapter.pauses.pause(ID, { until: closed, timeoutMs: 5 * MINUTE, onTimeout: 'resume' });
        await adapter.clock.advance(5 * MINUTE);
        assert.deepEqual(adapter.starts, ['start']);
        assert.ok(adapter.clock.clean);
    });

    it('starts the script once if the time and the condition come together', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, true);
        await adapter.pauses.pause(ID, { until: closed, stableMs: 1000, durationMs: 3000 });
        await adapter.clock.advance(2000);
        adapter.clock.set(DOOR, false);
        await adapter.clock.advance(1000);
        await adapter.clock.advance(MINUTE);
        assert.deepEqual(adapter.starts, ['start']);
    });

    it('replaces a pause: the end of the old one does not count anymore', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: MINUTE });
        const { revision } = adapter.pause;
        await adapter.pauses.pause(ID, { durationMs: 10 * MINUTE });
        assert.notEqual(adapter.pause.revision, revision);
        await adapter.clock.advance(5 * MINUTE);
        assert.deepEqual(adapter.starts, []);
        await adapter.clock.advance(5 * MINUTE);
        assert.deepEqual(adapter.starts, ['start']);
    });

    it('keeps the order of calls at the same moment', async () => {
        const adapter = new FakeAdapter();
        const results = await Promise.all([
            adapter.pauses.pause(ID, { durationMs: MINUTE }),
            adapter.pauses.resume(ID),
            adapter.pauses.pause(ID, { durationMs: 2 * MINUTE }),
        ]);
        assert.deepEqual(results, [{ paused: true }, true, { paused: true }]);
        assert.ok(adapter.pauses.has(ID));
        await adapter.clock.advance(2 * MINUTE);
        assert.deepEqual(adapter.starts, ['start', 'start']);
        assert.equal(await adapter.pauses.resume(ID), false);
    });

    it('does not start a script that was disabled', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: MINUTE });
        adapter.enabled = false;
        assert.equal(adapter.pauses.drop(ID), true);
        assert.equal(adapter.pauses.drop(ID), false);
        await adapter.clock.advance(5 * MINUTE);
        assert.deepEqual(adapter.starts, []);
        assert.ok(adapter.clock.clean);
        await assert.rejects(adapter.pauses.pause(ID, { durationMs: MINUTE }), /it is disabled/);
        await assert.rejects(adapter.pauses.pause('script.js.No', { durationMs: MINUTE }), /no such script/);
    });

    it('does not start a script that is disabled while it is still being stopped', async () => {
        const adapter = new FakeAdapter();
        let stopped;
        adapter.stopping = new Promise(resolve => (stopped = resolve));
        const pausing = adapter.pauses.pause(ID, { durationMs: 1000 });
        await settle();
        adapter.pauses.drop(ID);
        stopped();
        await pausing;
        await adapter.clock.advance(MINUTE);
        assert.deepEqual(adapter.starts, []);
        assert.ok(adapter.clock.clean);
    });

    it('goes on with the rest of the time after a restart of the instance', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: 45 * MINUTE });
        assert.equal(await adapter.restart(15 * MINUTE), true);
        await adapter.clock.advance(30 * MINUTE - 1);
        assert.deepEqual(adapter.starts, []);
        await adapter.clock.advance(1);
        assert.deepEqual(adapter.starts, ['start']);
    });

    it('leaves the start to the instance if the time ended while it did not run', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: MINUTE });
        assert.equal(await adapter.restart(MINUTE), false);
        await adapter.clock.advance(MINUTE);
        assert.deepEqual(adapter.starts, []);
        assert.equal(adapter.pause, undefined);
    });

    it('looks at the condition again after a restart of the instance', async () => {
        const adapter = new FakeAdapter();
        adapter.clock.set(DOOR, true);
        await adapter.pauses.pause(ID, { until: closed });
        adapter.clock.states[DOOR].val = false;
        assert.equal(await adapter.restart(MINUTE), true);
        await settle();
        assert.deepEqual(adapter.starts, ['start']);
    });

    it('forgets the pause of a script that was disabled while the instance did not run', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: MINUTE });
        adapter.enabled = false;
        assert.equal(await adapter.restart(1000), false);
        assert.equal(adapter.stored, '{}');
    });

    it('starts all scripts if the stored pauses cannot be read', () => {
        for (const stored of ['{', 'null', '[]', undefined, JSON.stringify({ [ID]: { until: [{}] }, x: null })]) {
            const adapter = new FakeAdapter();
            adapter.pauses.restore(stored);
            adapter.pauses.start();
            assert.equal(adapter.pauses.has(ID), false);
            assert.ok(adapter.clock.clean);
        }
    });

    it('follows the clock when the time is set', async () => {
        const adapter = new FakeAdapter();
        await adapter.pauses.pause(ID, { durationMs: 60 * MINUTE });
        adapter.clock.wall += 59 * MINUTE;
        await adapter.clock.advance(MINUTE);
        assert.deepEqual(adapter.starts, ['start']);
    });
});
