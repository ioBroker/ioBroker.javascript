'use strict';

/**
 * A callback of a script may still run when the script is stopped or restarted, e.g. it waits in an
 * `await` for a slow request. What it started after the stop (timers, intervals, schedules,
 * subscriptions) was registered in the script that was already released and ran until the instance
 * restarted (#1756). stopScript() marks the script as stopped (`script.stopped`), and the sandbox then
 * refuses to start anything new.
 *
 * The second release in stopScript() (main.ts) is tested in testFunctions.js.
 *
 * Run: npx mocha test/testStoppedScript.js --exit
 */

const assert = require('node:assert').strict;
const suncalc = require('suncalc2');
const nodeSchedule = require('node-schedule');
const { sandBox } = require('../build/lib/sandbox');
const { Scheduler } = require('../build/lib/scheduler');

const LAT = 49.0068705;
const LON = 8.4034195;

function makeLog() {
    const log = { warnings: [], debug: () => {}, info: () => {}, error: () => {}, silly: () => {} };
    log.warn = text => log.warnings.push(text);
    return log;
}

function makeScript(name) {
    return {
        script: {},
        onStopTimeout: 1000,
        onStopCb: null,
        intervals: new Set(),
        timeouts: new Set(),
        schedules: [],
        wizards: [],
        name,
        engineType: 'Javascript/js',
        _id: Math.floor(Math.random() * 0xffffffff),
        subscribes: {},
        subscribesFile: {},
        setStatePerMinuteCounter: 0,
        setStatePerMinuteProblemCounter: 0,
    };
}

function makeContext(log) {
    const context = {
        mods: { nodeSchedule, suncalc },
        objects: {},
        states: {},
        stateIds: [],
        errorLogFunction: log,
        subscriptions: [],
        subscriptionsMap: new Map(),
        subscriptionsWildcard: [],
        subscriptionsFile: [],
        subscriptionsObject: [],
        subscriptionsObjectMap: new Map(),
        subscriptionsObjectWildcard: [],
        sendToInstanceCache: new Map(),
        subscribedPatterns: {},
        subscribedPatternsFile: {},
        adapterSubs: {},
        cacheObjectEnums: {},
        timers: {},
        timersByScript: new Map(),
        enums: new Set(),
        names: {},
        scripts: {},
        messageBusHandlers: {},
        logSubscriptions: {},
        tempDirectories: {},
        folderCreationVerifiedObjects: {},
        isEnums: false,
        channels: null,
        devices: null,
        logWithLineInfo: () => {},
        scheduler: new Scheduler(log, Date, suncalc, LAT, LON),
        timerId: 0,
        rulesOpened: null,
        language: 'en',
        updateLogSubscriptions: () => {},
        convertBackStringifiedValues: (_id, state) => state,
        updateObjectContext: () => {},
        prepareStateObject: (id, state) => state,
        debugMode: false,
        getAbsoluteDefaultDataDir: () => __dirname,
        logError: () => {},
        allowSelfSignedCerts: false,
        secrets: {},
    };

    context.adapter = {
        namespace: 'javascript.0',
        instance: 0,
        log,
        config: { maxTriggersPerScript: 100, latitude: LAT, longitude: LON, subscribe: false },
        setState: () => Promise.resolve(),
        getForeignState: () => Promise.resolve(null),
    };

    return context;
}

/** A script that was stopped: stopScript() released it and set `stopped` */
function stoppedScript() {
    const log = makeLog();
    const context = makeContext(log);
    const script = makeScript('script.js.A');
    context.scripts[script.name] = script;
    const sandbox = sandBox(script, script.name, false, false, context);
    script.stopped = true;
    return { log, context, script, sandbox };
}

const WIZARD = '{"time":{"start":"00:00","end":"23:59","mode":"minutes","interval":1},"period":{"days":1}}';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

describe('A stopped script starts nothing new (#1756)', function () {
    it('still starts timers while it runs', function () {
        const log = makeLog();
        const context = makeContext(log);
        const script = makeScript('script.js.A');
        const sandbox = sandBox(script, script.name, false, false, context);

        const timer = sandbox.setTimeout(() => {}, 1000);
        assert.ok(timer);
        assert.equal(script.timeouts.size, 1);
        sandbox.clearTimeout(timer);
        assert.deepEqual(log.warnings, []);
    });

    it('refuses setTimeout() and setInterval()', async function () {
        const { script, sandbox } = stoppedScript();
        let called = 0;

        assert.equal(
            sandbox.setTimeout(() => called++, 10),
            null,
        );
        assert.equal(
            sandbox.setInterval(() => called++, 10),
            null,
        );
        await sleep(60);

        assert.equal(called, 0);
        assert.equal(script.timeouts.size, 0);
        assert.equal(script.intervals.size, 0);
    });

    it('lets wait() never resolve, so the code after it does not run', async function () {
        const { sandbox } = stoppedScript();

        const result = await Promise.race([sandbox.wait(10).then(() => 'resolved'), sleep(100).then(() => 'pending')]);
        assert.equal(result, 'pending');
    });

    it('refuses cron, wizard and astro schedules', function () {
        const { script, sandbox } = stoppedScript();

        assert.equal(
            sandbox.schedule('* * * * * *', () => {}),
            null,
        );
        assert.equal(
            sandbox.schedule(WIZARD, () => {}),
            null,
        );
        assert.equal(
            sandbox.schedule({ astro: 'sunset' }, () => {}),
            null,
        );
        assert.deepEqual(script.schedules, []);
        assert.deepEqual(script.wizards, []);
        assert.deepEqual(sandbox.getSchedules(), []);
    });

    it('refuses subscriptions of states, files and objects', function () {
        const { context, script, sandbox } = stoppedScript();

        assert.equal(
            sandbox.on('javascript.0.test', () => {}),
            null,
        );
        assert.equal(
            sandbox.once('javascript.0.test', () => {}),
            null,
        );
        assert.equal(
            sandbox.onFile('vis.0', '*.json', () => {}),
            undefined,
        );
        assert.equal(
            sandbox.onObject('javascript.0.test', () => {}),
            null,
        );
        assert.deepEqual(context.subscriptions, []);
        assert.deepEqual(context.subscriptionsFile, []);
        assert.deepEqual(context.subscriptionsObject, []);
        assert.deepEqual(script.subscribes, {});
    });

    it('refuses setStateDelayed(), onLog() and onMessage()', function () {
        const { context, sandbox } = stoppedScript();

        assert.equal(sandbox.setStateDelayed('javascript.0.test', 1, 1000), null);
        assert.equal(
            sandbox.onLog('info', () => {}),
            0,
        );
        assert.equal(
            sandbox.onMessage('test', () => {}),
            null,
        );
        assert.deepEqual(context.timers, {});
        assert.equal(context.timersByScript.size, 0);
        assert.deepEqual(context.logSubscriptions, {});
        assert.deepEqual(context.messageBusHandlers, {});
    });

    it('does not call the callbacks of schedules and timers that are still active (#2618)', async function () {
        this.timeout(5000);
        const context = makeContext(makeLog());
        const script = makeScript('script.js.A');
        const sandbox = sandBox(script, script.name, false, false, context);
        const called = { schedule: 0, interval: 0, timeout: 0 };

        const job = sandbox.schedule('* * * * * *', () => called.schedule++);
        const interval = sandbox.setInterval(() => called.interval++, 20);
        try {
            await sleep(1200);
            assert.ok(called.schedule > 0);
            assert.ok(called.interval > 0);

            // stopped, but not released
            sandbox.setTimeout(() => called.timeout++, 20);
            script.stopped = true;
            const before = { ...called };
            await sleep(1200);
            assert.deepEqual(called, before);
        } finally {
            nodeSchedule.cancelJob(job);
            clearInterval(interval);
        }
    });

    it('warns once, at the first refusal', function () {
        const { log, sandbox } = stoppedScript();

        sandbox.setTimeout(() => {}, 10);
        sandbox.schedule('* * * * * *', () => {});
        sandbox.on('javascript.0.test', () => {});

        assert.equal(log.warnings.length, 1);
        assert.match(log.warnings[0], /^script\.js\.A: setTimeout\(\) ignored: the script was stopped/);
    });
});
