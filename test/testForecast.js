'use strict';

/**
 * Tests of the forecast functions of the scripts: getForecast, getForecastEnergy and findForecastWindow.
 *
 * The format and the calculations are tested in adapter-core, here is what the sandbox adds.
 *
 * Run: npx mocha test/testForecast.js --exit
 */
const assert = require('node:assert').strict;
const vm = require('node:vm');
const { sandBox } = require('../build/lib/sandbox');
const { analyzeSource, StateAccessRecorder } = require('../build/lib/stateUsages');

const HOUR = 3_600_000;
const SCRIPT_NAME = 'script.js.common.test_forecast';
const ID = 'pv.0.forecast.power';
/** The start of the current hour, so the first interval has already begun */
const T0 = Math.floor(Date.now() / HOUR) * HOUR;

/** Hourly values from the current hour on; `null` is a gap */
function forecast(values, options) {
    return {
        version: 1,
        issuedAt: T0 - HOUR,
        expiresAt: T0 + 48 * HOUR,
        unit: 'W',
        points: values
            .map((value, i) => ({ start: T0 + i * HOUR, end: T0 + (i + 1) * HOUR, value }))
            .filter(point => point.value !== null),
        ...options,
    };
}

/** Runs the code like a script of the user, with its own global objects (so with another class `Date`) */
function createRunner(vals, { verbose = false } = {}) {
    const logs = [];
    const add = severity => text => logs.push([severity, text]);
    const log = { silly: add('silly'), debug: add('debug'), info: add('info'), warn: add('warn'), error: add('error') };
    const objects = {};
    const states = {};
    for (const [id, val] of Object.entries(vals)) {
        objects[id] = { _id: id, type: 'state', common: { name: id, type: 'string' }, native: {} };
        states[id] = val === undefined ? null : { val: typeof val === 'string' ? val : JSON.stringify(val), ack: true };
    }
    const requested = [];
    const context = {
        mods: {},
        objects,
        states,
        stateIds: Object.keys(objects).sort(),
        interimStateValues: {},
        errorLogFunction: log,
        cacheObjectEnums: {},
        timers: {},
        timersByScript: new Map(),
        enums: new Set(),
        names: {},
        scripts: {},
        language: 'en',
        logWithLineInfo: () => {},
        convertBackStringifiedValues: (_id, state) => state,
        getAbsoluteDefaultDataDir: () => __dirname,
        secrets: {},
        adapter: {
            namespace: 'javascript.0',
            instance: 0,
            log,
            config: { subscribe: false },
            getForeignStateAsync: id => {
                requested.push(id);
                return new Promise((resolve, reject) =>
                    setImmediate(() =>
                        id === 'secret.0.forecast' ? reject(new Error('permissionError')) : resolve(states[id] || null),
                    ),
                );
            },
        },
    };
    const recorder = new StateAccessRecorder();
    const script = {
        script: {},
        intervals: new Set(),
        timeouts: new Set(),
        schedules: [],
        wizards: [],
        name: SCRIPT_NAME,
        engineType: 'Javascript/js',
        _id: 1,
        subscribes: {},
        subscribesFile: {},
        setStatePerMinuteCounter: 0,
        setStatePerMinuteProblemCounter: 0,
        stateAccess: recorder,
    };
    const api = sandBox(script, script.name, verbose, false, context);
    vm.createContext(api);
    return {
        run: code => new vm.Script(`(async () => {${code}\n})()`, { filename: SCRIPT_NAME }).runInContext(api),
        logs,
        requested,
        recorder,
    };
}

/** The result comes from the other context, so its prototypes differ */
const plain = value => JSON.parse(JSON.stringify(value));

describe('Forecasts in scripts', () => {
    it('getForecast returns everything from now to the end by default', async () => {
        const { run } = createRunner({ [ID]: forecast([100, 200, 300]) });
        const before = Date.now();
        const result = plain(await run(`return getForecast('${ID}');`));
        assert.ok(result.start >= before && result.start <= Date.now());
        assert.equal(result.end, T0 + 3 * HOUR);
        assert.equal(result.status, 'ok');
        assert.equal(result.expired, false);
        assert.equal(result.unit, 'W');
        assert.equal(result.issuedAt, T0 - HOUR);
        assert.deepEqual(
            result.points.map(p => p.value),
            [100, 200, 300],
        );
    });

    it('getForecast takes the window as Date of the script or in ms', async () => {
        const { run } = createRunner({ [ID]: forecast([100, 200, 300, 400]) });
        for (const [start, end] of [
            [`new Date(${T0 + HOUR})`, `new Date(${T0 + 3 * HOUR})`],
            [`${T0 + HOUR}`, `${T0 + 3 * HOUR}`],
            [`new Date(${T0 + HOUR})`, `${T0 + 3 * HOUR}`],
        ]) {
            const result = plain(await run(`return getForecast('${ID}', { start: ${start}, end: ${end} });`));
            assert.equal(result.start, T0 + HOUR);
            assert.equal(result.end, T0 + 3 * HOUR);
            assert.deepEqual(
                result.points.map(p => p.value),
                [200, 300],
            );
        }
    });

    it('getForecast reads a state of the own instance without the prefix', async () => {
        const { run, requested } = createRunner({ 'javascript.0.forecast': forecast([1]) });
        assert.equal((await run(`return getForecast('forecast');`)).points.length, 1);
        assert.deepEqual(requested, ['javascript.0.forecast']);
    });

    it('getForecast rejects with a code that tells the reason', async () => {
        const { run } = createRunner({
            [ID]: forecast([1]),
            'pv.0.empty': undefined,
            'pv.0.json': '{"a":1}',
            'pv.0.text': 'cloudy',
            'pv.0.newer': forecast([1], { version: 2 }),
        });
        const code = call => run(`try { await ${call}; return 'ok'; } catch (e) { return e.code || e.name; }`);
        assert.equal(await code(`getForecast('${ID}')`), 'ok');
        assert.equal(await code(`getForecast('pv.0.missing')`), 'notFound');
        assert.equal(await code(`getForecast('pv.0.empty')`), 'notFound');
        assert.equal(await code(`getForecast('pv.0.json')`), 'noForecast');
        assert.equal(await code(`getForecast('pv.0.text')`), 'noForecast');
        assert.equal(await code(`getForecast('pv.0.newer')`), 'unsupportedVersion');
        assert.equal(await code(`getForecast('secret.0.forecast')`), 'noPermission');
        assert.equal(await code(`getForecast('${ID}', { start: ${T0 + HOUR}, end: ${T0} })`), 'invalid');
        assert.equal(await code(`getForecast('${ID}', { start: new Date('nonsense') })`), 'invalid');
        assert.equal(await code(`getForecast()`), 'TypeError');
        assert.equal(await code(`getForecast({ id: '${ID}' })`), 'TypeError');
    });

    it('the stack of a rejection names the script', async () => {
        // otherwise an unhandled one terminates the adapter, see withCallerStack
        const { run } = createRunner({});
        await assert.rejects(run(`await getForecast('pv.0.missing');`), e => e.stack.includes(SCRIPT_NAME));
    });

    it('getForecastEnergy calculates with parts of intervals and never fills a gap', async () => {
        const { run } = createRunner({ [ID]: forecast([1000, 2000, null, 4000]) });
        const energy = (start, end) =>
            run(`
                const forecast = await getForecast('${ID}', { start: ${T0} });
                return getForecastEnergy(forecast, { start: new Date(${start}), end: ${end} });
            `);
        assert.deepEqual(plain(await energy(T0, T0 + 2 * HOUR)), { value: 3000, unit: 'Wh' });
        assert.deepEqual(plain(await energy(T0 + HOUR / 2, T0 + 1.5 * HOUR)), { value: 1500, unit: 'Wh' });
        assert.equal(await energy(T0, T0 + 4 * HOUR), null);
    });

    it('findForecastWindow finds the best window between the limits', async () => {
        const { run } = createRunner({ [ID]: forecast([0, 1, 5, 6, 1, 9], { unit: 'EUR/kWh' }) });
        const find = options =>
            run(`
                const forecast = await getForecast('${ID}', { start: ${T0} });
                return findForecastWindow(forecast, { duration: ${2 * HOUR}, ${options} });
            `);
        assert.deepEqual(plain(await find(`find: 'max'`)), {
            start: T0 + 2 * HOUR,
            end: T0 + 4 * HOUR,
            value: 5.5,
        });
        assert.deepEqual(
            plain(await find(`find: 'min', start: new Date(${T0 + HOUR}), end: new Date(${T0 + 5 * HOUR})`)),
            {
                start: T0 + HOUR,
                end: T0 + 3 * HOUR,
                value: 3,
            },
        );
        assert.equal(await find(`find: 'max', end: ${T0 + HOUR}`), null);
    });

    it('an expired forecast is only used on request', async () => {
        const { run } = createRunner({ [ID]: forecast([1000, 1000], { expiresAt: T0 - 1 }) });
        const [expired, energy, best, energyAnyway, bestAnyway] = plain(
            await run(`
                const forecast = await getForecast('${ID}', { start: ${T0} });
                const window = { start: ${T0}, end: ${T0 + HOUR} };
                const search = { duration: ${HOUR}, find: 'max', start: ${T0} };
                return [
                    forecast.expired,
                    getForecastEnergy(forecast, window),
                    findForecastWindow(forecast, search),
                    getForecastEnergy(forecast, window, { allowExpired: true }),
                    findForecastWindow(forecast, { ...search, allowExpired: true }),
                ];
            `),
        );
        assert.equal(expired, true);
        assert.equal(energy, null);
        assert.equal(best, null);
        assert.deepEqual(energyAnyway, { value: 1000, unit: 'Wh' });
        assert.deepEqual(bestAnyway, { start: T0, end: T0 + HOUR, value: 1000 });
    });

    it('a missing await is explained', async () => {
        const { run } = createRunner({ [ID]: forecast([1]) });
        for (const call of [
            `getForecastEnergy(getForecast('${ID}'), { start: ${T0}, end: ${T0 + HOUR} })`,
            `findForecastWindow(getForecast('${ID}'), { duration: ${HOUR}, find: 'max' })`,
            `findForecastWindow(null, { duration: ${HOUR}, find: 'max' })`,
        ]) {
            await assert.rejects(run(`return ${call};`), { name: 'TypeError', message: /await/ });
        }
    });

    it('a script may still have own functions with these names', async () => {
        const { run } = createRunner({});
        assert.equal(await run(`function getForecast() { return 'mine'; } return getForecast();`), 'mine');
        assert.equal(await run(`const getForecastEnergy = () => 'mine'; return getForecastEnergy();`), 'mine');
    });

    it('verbose mode logs the call', async () => {
        const { run, logs } = createRunner({ [ID]: forecast([1, 2]) }, { verbose: true });
        await run(`await getForecast('${ID}');`);
        assert.ok(
            logs.some(([severity, text]) => severity === 'info' && /getForecast\(id=pv\.0.* ok, 2 inter/.test(text)),
        );
    });

    it('getForecast counts as reading the state', async () => {
        assert.deepEqual(analyzeSource(`const f = await getForecast('${ID}');`), [{ id: ID, access: 'read', line: 1 }]);
        const { run, recorder } = createRunner({ [ID]: forecast([1]) });
        const read = [];
        recorder.read = id => read.push(id);
        await run(`await getForecast('${ID}');`);
        assert.deepEqual(read, [ID]);
    });
});
