const assert = require('node:assert').strict;
const { log } = require('node:console');
const setup = require('./lib/setup');

function assertHasNoKeys(obj, keys) {
    assert.ok(keys.every(key => !Object.prototype.hasOwnProperty.call(obj, key)));
}

function assertHasAllKeys(obj, keys) {
    assert.ok(keys.every(key => Object.prototype.hasOwnProperty.call(obj, key)));
}

let objects = null;
let states = null;

const stateChangedHandlers = new Set();
function onStateChanged(id, state) {
    stateChangedHandlers.forEach(handler => handler(id, state));
}
/**
 * Adds a state change handler for tests
 * @param {(id: string, state: any) => void} handler The handler callback for the state change
 */
function addStateChangedHandler(handler) {
    stateChangedHandlers.add(handler);
}
/**
 * Removes a state change handler from the list
 * @param {(id: string, state: any) => void} handler The handler callback to be removed
 */
function removeStateChangedHandler(handler) {
    stateChangedHandlers.delete(handler);
}
const objectChangedHandlers = new Set();
function onObjectChanged(id, obj) {
    objectChangedHandlers.forEach(handler => handler(id, obj));
}
/**
 * Adds an object change handler for tests
 * @param {(id: string, obj: any) => void} handler The handler callback for the state change
 */
function addObjectChangedHandler(handler) {
    objectChangedHandlers.add(handler);
}
/**
 * Removes an object change handler from the list
 * @param {(id: string, obj: any) => void} handler The handler callback to be removed
 */
function removeObjectChangedHandler(handler) {
    objectChangedHandlers.delete(handler);
}

function checkConnectionOfAdapter(cb, counter) {
    counter = counter || 0;
    if (counter > 20) {
        cb?.('Cannot check connection');
        return;
    }

    states.getState('system.adapter.javascript.0.alive', (err, state) => {
        if (err) console.error(err);
        if (state && state.val) {
            cb && cb(null);
        } else {
            setTimeout(function () {
                checkConnectionOfAdapter(cb, counter + 1);
            }, 1000);
        }
    });
}

function checkValueOfState(id, value, cb, counter) {
    counter = counter || 0;
    if (counter > 20) {
        cb && cb(`Cannot check value of state ${id}`);
        return;
    }

    states.getState(id, (err, state) => {
        if (err) console.error(err);
        if (value === null && !state) {
            cb && cb(null);
        } else if (state && (value === undefined || state.val === value)) {
            cb && cb(null);
        } else {
            setTimeout(function () {
                checkValueOfState(id, value, cb, counter + 1);
            }, 500);
        }
    });
}

describe('Test JS', function () {
    before('Test JS: Start js-controller', function (_done) {
        this.timeout(600000); // because of first installation from npm

        setup.setupController(async function () {
            const config = await setup.getAdapterConfig();
            // enable adapter
            config.common.enabled = true;
            config.common.loglevel = 'debug';

            config.native.longitude = 43.273709;
            config.native.latitude = 6.5798918;

            await setup.setAdapterConfig(config.common, config.native);

            setup.startController(
                false,
                (id, obj) => onObjectChanged && onObjectChanged(id, obj),
                (id, state) => onStateChanged && onStateChanged(id, state),
                (_objects, _states) => {
                    objects = _objects;
                    states = _states;
                    states.subscribe('*');

                    const script = {
                        _id: 'script.js.global.test_globalSetTestState',
                        type: 'script',
                        common: {
                            name: 'global function globalSetTestState',
                            enabled: true,
                            verbose: true,
                            engine: 'system.adapter.javascript.0',
                            engineType: 'Javascript/js',
                            source:
                                `function globalSetTestState(val) {\n` +
                                `    createState('test_global_setTestState', () => {\n` +
                                `        setState('test_global_setTestState', val);\n` +
                                `    });\n` +
                                `}`,
                        },
                        native: {},
                    };
                    objects.setObject(script._id, script, err => {
                        assert.equal(err, null);
                        setup.startAdapter(objects, states, () => _done());
                    });
                },
            );
        });
    });

    it('Test JS: Check if adapter started', function (done) {
        this.timeout(30000);
        checkConnectionOfAdapter(err => {
            assert.equal(err, null);
            done();
        });
    });

    it('Test JS: test compareTime between', function (done) {
        this.timeout(10000);
        // add a script
        const script = {
            _id: 'script.js.test_compareTime',
            type: 'script',
            common: {
                name: 'compareTime',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('testCompareTime', -1, () => {\n` +
                    `    let count = 0;\n` +
                    `    count += compareTime('23:00', '01:00', 'between', '22:30') ? 0 : 1;\n` +
                    `    count += compareTime('23:00', '01:00', 'between', '02:30') ? 0 : 1;\n` +
                    `    count += compareTime('10:00', '20:00', 'between', '15:00') ? 1 : 0;\n` +
                    `    count += compareTime('10:00', '20:00', 'between', '9:00') ? 0 : 1;\n` +
                    `    count += compareTime('10:00', null, '<', '9:00') ? 1 : 0;\n` +
                    `    const date1 = new Date();\n` +
                    `    date1.setHours(10);\n` +
                    `    date1.setMinutes(0);\n` +
                    `    count += compareTime(date1, null, '<', '9:00') ? 1 : 0;\n` +
                    `    count += compareTime(date1, '20:00', 'between', '15:00') ? 1 : 0;\n` +
                    `    count += compareTime('5:00', date1, 'between', '8:00') ? 1 : 0;\n` +
                    `    const date2 = new Date(new Date().getTime() + 24 * 60 * 60 * 1000);\n` +
                    `    date2.setHours(2);\n` +
                    `    date2.setMinutes(30);\n` +
                    `    count += compareTime('23:00', '01:00', 'between', date2) ? 0 : 1;\n` +
                    `    setState('testCompareTime', count, true);\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.testCompareTime') {
                if (state.val === 9) {
                    removeStateChangedHandler(onStateChanged);
                    states.getState('javascript.0.testCompareTime', (err, state) => {
                        assert.equal(err, null);
                        assert.equal(state.val, 9);
                        done();
                    });
                } else {
                    console.log(`State testCompareTime.val = ${state.val}`);
                }
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: function block diagram (FBD)', async function () {
        this.timeout(20000);
        const fb = require('../build/lib/fb');

        // temperature > 25 => fan
        const graph = fb.createGraph();
        const add = (type, x, params) => {
            const block = fb.createBlock(type, [x, 0], graph);
            block.params = { ...block.params, ...params };
            graph.blocks.push(block);
            return block;
        };
        const input = add('STATE_IN', 0, { oid: 'javascript.0.fbdTemperature', type: 'REAL' });
        const gt = add('GT', 200, { IN2: 25 });
        const output = add('STATE_OUT', 400, { oid: 'javascript.0.fbdFan', ack: true });
        graph.links.push(
            { id: 'l1', from: [input.id, 'Q'], to: [gt.id, 'IN1'] },
            { id: 'l2', from: [gt.id, 'OUT'], to: [output.id, 'IN'] },
        );

        const setObject = (id, obj) =>
            new Promise((resolve, reject) => objects.setObject(id, obj, err => (err ? reject(err) : resolve())));
        const setState = (id, state) =>
            new Promise((resolve, reject) => states.setState(id, state, err => (err ? reject(err) : resolve())));
        const fanIs = val =>
            new Promise(resolve => {
                const handler = (id, state) => {
                    if (id === 'javascript.0.fbdFan' && state?.val === val) {
                        removeStateChangedHandler(handler);
                        resolve(state);
                    }
                };
                addStateChangedHandler(handler);
            });

        for (const [id, type] of [
            ['javascript.0.fbdTemperature', 'number'],
            ['javascript.0.fbdFan', 'boolean'],
        ]) {
            await setObject(id, {
                type: 'state',
                common: { name: id, type, role: 'state', read: true, write: true },
                native: {},
            });
        }
        await setState('javascript.0.fbdTemperature', { val: 30, ack: true });
        await setState('javascript.0.fbdFan', { val: false, ack: true });

        // the first cycle reads the temperature it finds
        const on = fanIs(true);
        await setObject('script.js.test_fbd', {
            type: 'script',
            common: {
                name: 'test FBD',
                enabled: true,
                verbose: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'FBD',
                source: fb.generateSource(graph).source,
            },
            native: {},
        });
        const written = await on;
        assert.equal(written.ack, true);

        // a change of the input runs a cycle
        const off = fanIs(false);
        await setState('javascript.0.fbdTemperature', { val: 20, ack: true });
        await off;

        // the adapter reads its scripts at start through this view - a diagram must be in it
        const view = await new Promise((resolve, reject) =>
            objects.getObjectView(
                'script',
                'javascript',
                { startkey: 'script.js.', endkey: 'script.js.香' },
                (err, res) => (err ? reject(err) : resolve(res)),
            ),
        );
        assert.ok(view.rows.some(row => row.id === 'script.js.test_fbd'));
    });

    it('Test JS: test httpGet error', function (done) {
        this.timeout(10000);
        // add a script
        const script = {
            _id: 'script.js.test_httpGet_error',
            type: 'script',
            common: {
                name: 'test httpGet error',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_httpget_error', () => {\n` +
                    `    httpGet('http://google1456.com', (error, response) => {\n` +
                    `        if (error) {\n` +
                    `            console.error(error);\n` +
                    `            setState('test_httpget_error', true, true);\n` +
                    `        }\n` +
                    `   });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_httpget_error' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test creation of state', function (done) {
        this.timeout(3000);

        // add a script
        const script = {
            _id: 'script.js.test_creation_of_state',
            type: 'script',
            common: {
                name: 'test creation of state',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('test_creation_of_state', 5);`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_creation_of_state' && state.val === 5) {
                removeStateChangedHandler(onStateChanged);
                states.getState('javascript.0.test_creation_of_state', (err, state) => {
                    assert.equal(err, null);
                    assert.equal(state.val, 5);
                    objects.getObject('javascript.0.test_creation_of_state', (err, obj) => {
                        assert.equal(err, null);
                        assert.ok(obj);

                        done();
                    });
                });
            }
        };

        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test onObject with wildcard pattern', function (done) {
        this.timeout(5000);

        // add a script
        const script = {
            _id: 'script.js.test_on_object_wildcard',
            type: 'script',
            common: {
                name: 'test onObject with wildcard',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `onObject('0_userdata.0.wildcardTest.*', id => setState('test_on_object_wildcard', id, true));\n` +
                    `onObject('0_userdata.0.wildcardTest.b*', id => setState('test_on_object_wildcard', 'wrong: ' + id, true));\n` +
                    `createState('test_on_object_wildcard', '', () => setState('test_on_object_wildcard', 'ready', true));`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id !== 'javascript.0.test_on_object_wildcard' || !state) {
                return;
            }
            if (state.val === 'ready') {
                // the subscriptions are active now
                objects.setObject(
                    '0_userdata.0.wildcardTest.a',
                    {
                        type: 'state',
                        common: { name: 'a', type: 'boolean', role: 'indicator', read: true, write: true },
                        native: {},
                    },
                    err => err && done(err),
                );
            } else if (state.val === '0_userdata.0.wildcardTest.a') {
                removeStateChangedHandler(onStateChanged);
                done();
            } else if (state.val) {
                removeStateChangedHandler(onStateChanged);
                done(new Error(`Unexpected value: ${state.val}`));
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: a stopped script with onObject("*") does not cut off the instance from the objects', async function () {
        this.timeout(60000);

        const watchedId = '0_userdata.0.onObjectAll.watched';
        const resultId = 'javascript.0.test_on_object_all';

        const setObject = (id, obj) =>
            new Promise((resolve, reject) => objects.setObject(id, obj, err => (err ? reject(err) : resolve())));
        const setWatched = name =>
            setObject(watchedId, {
                type: 'state',
                common: { name, type: 'boolean', role: 'indicator', read: true, write: true },
                native: {},
            });
        const buildScript = (name, source, enabled) => ({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled,
                verbose: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source,
            },
            native: {},
        });
        const waitForValue = (id, value) =>
            new Promise((resolve, reject) =>
                checkValueOfState(id, value, err =>
                    err
                        ? states.getState(id, (_err, state) =>
                              reject(new Error(`${err}: expected "${value}", but it is "${state?.val}"`)),
                          )
                        : resolve(),
                ),
            );

        await setWatched('first');

        // this script stays: it reports what the instance knows about the object and how often it was called
        const watcher = buildScript(
            'test_on_object_all_watcher',
            `let calls = 0;\n` +
                `onObject('${watchedId}', () => {\n` +
                `    calls++;\n` +
                `    setTimeout(() => setState('test_on_object_all', getObject('${watchedId}').common.name + ' ' + calls, true), 300);\n` +
                `});\n` +
                `createState('test_on_object_all', '', () => setState('test_on_object_all', 'ready', true));`,
            true,
        );
        await setObject(watcher._id, watcher);
        await waitForValue(resultId, 'ready');

        // one call for one change
        await setWatched('second');
        await waitForValue(resultId, 'second 1');

        const all = buildScript(
            'test_on_object_all',
            `onObject('*', () => {});\n` +
                `onObject('${watchedId}', () => {});\n` +
                `createState('test_on_object_all_started', false, () => setState('test_on_object_all_started', true, true));`,
            true,
        );
        await setObject(all._id, all);
        await waitForValue('javascript.0.test_on_object_all_started', true);

        all.common.enabled = false;
        await setObject(all._id, all);
        await new Promise(resolve => setTimeout(resolve, 1000));

        await setWatched('third');
        await waitForValue(resultId, 'third 2');

        // the pattern "*" would count as a usage of every state in the tests of getStateUsages
        for (const id of [all._id, watcher._id]) {
            await new Promise((resolve, reject) => objects.delObject(id, err => (err ? reject(err) : resolve())));
        }
    });

    it('Test JS: test creation of state for other instance', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_creation_of_foreign_state',
            type: 'script',
            common: {
                name: 'test creation of foreign state',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('javascript.1.test_creation_of_foreign_state', 6);`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.1.test_creation_of_foreign_state' && state.val === 6) {
                removeStateChangedHandler(onStateChanged);
                states.getState('javascript.1.test_creation_of_foreign_state', (err, state) => {
                    assert.equal(err, null);
                    assert.ok(state);
                    assert.equal(state.val, 6);
                    objects.getObject('javascript.1.test_creation_of_foreign_state', (err, obj) => {
                        assert.equal(err, null);
                        assert.ok(obj);
                        done();
                    });
                });
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test deletion of state', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_deletion_of_state',
            type: 'script',
            common: {
                name: 'test deletion of state',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `deleteState('test_creation_of_state');`,
            },
            native: {},
        };

        objects.getObject('javascript.0.test_creation_of_state', (err, obj) => {
            assert.equal(err, null);
            assert.ok(obj);
            states.getState('javascript.0.test_creation_of_state', (err, state) => {
                assert.equal(err, null);
                assert.ok(state);
                assert.equal(state.val, 5);

                const onStateChanged = function (id, state) {
                    if (id === 'javascript.0.test_creation_of_state' && state === null) {
                        removeStateChangedHandler(onStateChanged);

                        states.getState('javascript.0.test_creation_of_state', (err, state) => {
                            assert.equal(err, null);
                            assert.ok(!state);

                            objects.getObject('javascript.0.test_creation_of_state', (err, obj) => {
                                assert.equal(err, undefined);
                                assert.ok(!obj);
                                done();
                            });
                        });
                    }
                };
                addStateChangedHandler(onStateChanged);

                objects.setObject(script._id, script, err => {
                    assert.equal(err, null);
                });
            });
        });
    });

    it('Test JS: test deletion of foreign state', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_deletion_of_foreign_state',
            type: 'script',
            common: {
                name: 'test deletion of foreign state',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `deleteState('javascript.1.test_creation_of_foreign_state');`,
            },
            native: {},
        };

        objects.getObject('javascript.1.test_creation_of_foreign_state', (err, obj) => {
            assert.equal(err, null);
            assert.ok(obj);
            states.getState('javascript.1.test_creation_of_foreign_state', (err, state) => {
                assert.equal(err, null);
                assert.ok(state);
                assert.equal(state.val, 6);

                // we cannot delete foreign object, even if we created it.
                setTimeout(function () {
                    objects.getObject('javascript.1.test_creation_of_foreign_state', (err, obj) => {
                        assert.equal(err, null);
                        assert.ok(obj);
                        states.getState('javascript.1.test_creation_of_foreign_state', (err, state) => {
                            assert.equal(err, null);
                            assert.ok(state);
                            assert.equal(state.val, 6);
                            done();
                        });
                    });
                }, 400);

                objects.setObject(script._id, script, err => {
                    assert.equal(err, null);
                });
            });
        });
    });

    it('Test JS: test createState', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_createState',
            type: 'script',
            common: {
                name: 'test createState',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `await createStateAsync('test_createState_init', 100);\n` +
                    `await createStateAsync('test_createState_common', { name: 'common', desc: 'test', type: 'array' });\n` +
                    `await createStateAsync('test_createState_initCommon', 101, { name: 'initCommon', desc: 'test', type: 'number' });\n` +
                    `await createStateAsync('test_createState_commonNative', { name: 'commonNative', desc: 'test', type: 'object' }, { customProperty: true });\n` +
                    `await createStateAsync('test_createState_initCommonNative', 102, { name: 'initCommonNative', desc: 'test', type: 'number' }, { customProperty: true });\n` +
                    `await createStateAsync('test_createState_initForce', true, true);\n` +
                    `await createStateAsync('test_createState_initForceCommon', false, true, { name: 'initFoceCommon', desc: 'test', type: 'boolean' });\n` +
                    `await createStateAsync('test_createState_initForceCommonNative', false, true, { name: 'initForceCommonNative', desc: 'test', type: 'boolean' }, { customProperty: true });\n`,
            },
            native: {},
        };
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            setTimeout(function () {
                objects.getObject('javascript.0.test_createState_init', (err, obj) => {
                    assert.equal(err, null);
                    assert.equal(obj.common.name, 'test_createState_init'); // = id
                    assert.equal(obj.common.type, 'mixed');
                    assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);

                    objects.getObject('javascript.0.test_createState_common', (err, obj) => {
                        assert.equal(err, null);
                        assert.equal(obj.common.name, 'common');
                        assert.equal(obj.common.desc, 'test');
                        assert.equal(obj.common.type, 'array');
                        assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);

                        objects.getObject('javascript.0.test_createState_initCommon', (err, obj) => {
                            assert.equal(err, null);
                            assert.equal(obj.common.name, 'initCommon');
                            assert.equal(obj.common.desc, 'test');
                            assert.equal(obj.common.type, 'number');
                            assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);

                            objects.getObject('javascript.0.test_createState_commonNative', (err, obj) => {
                                assert.equal(err, null);
                                assert.equal(obj.common.name, 'commonNative');
                                assert.equal(obj.common.desc, 'test');
                                assert.equal(obj.common.type, 'object');
                                assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);
                                assertHasAllKeys(obj.native, ['customProperty']);

                                objects.getObject('javascript.0.test_createState_initCommonNative', (err, obj) => {
                                    assert.equal(err, null);
                                    assert.equal(obj.common.name, 'initCommonNative');
                                    assert.equal(obj.common.desc, 'test');
                                    assert.equal(obj.common.type, 'number');
                                    assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);
                                    assertHasAllKeys(obj.native, ['customProperty']);

                                    objects.getObject('javascript.0.test_createState_initForce', (err, obj) => {
                                        assert.equal(err, null);
                                        assert.equal(obj.common.name, 'test_createState_initForce'); // = id
                                        assert.equal(obj.common.type, 'mixed');
                                        assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);

                                        objects.getObject(
                                            'javascript.0.test_createState_initForceCommon',
                                            (err, obj) => {
                                                assert.equal(err, null);
                                                assert.equal(obj.common.name, 'initFoceCommon');
                                                assert.equal(obj.common.desc, 'test');
                                                assert.equal(obj.common.type, 'boolean');
                                                assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);

                                                objects.getObject(
                                                    'javascript.0.test_createState_initForceCommonNative',
                                                    (err, obj) => {
                                                        assert.equal(err, null);
                                                        assert.equal(obj.common.name, 'initForceCommonNative');
                                                        assert.equal(obj.common.desc, 'test');
                                                        assert.equal(obj.common.type, 'boolean');
                                                        assertHasNoKeys(obj.native, ['name', 'desc', 'type', 'role']);
                                                        assertHasAllKeys(obj.native, ['customProperty']);

                                                        done();
                                                    },
                                                );
                                            },
                                        );
                                    });
                                });
                            });
                        });
                    });
                });
            }, 1000);
        });
    });

    it('Test JS: read objects.json file must not work', function (done) {
        this.timeout(20000);
        // add a script
        const script = {
            _id: 'script.js.test_read_objects_db',
            type: 'script',
            common: {
                name: 'test read objects db',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const fs = require('node:fs');\n` +
                    `try{\n` +
                    `    fs.readFileSync('${__dirname}/../tmp/${setup.appName}-data/objects.json');\n` +
                    `} catch (err) {\n` +
                    `    createState('test_read_objects_db', err.toString());\n` +
                    `}`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_read_objects_db' && state.val === 'Error: Permission denied') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: write objects.json file must not work', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_write_objects_db',
            type: 'script',
            common: {
                name: 'test write objects db',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const fs = require('node:fs');\n` +
                    `try{\n` +
                    `    fs.writeFileSync('${__dirname}/../tmp/${setup.appName}-data/objects.json');\n` +
                    `} catch (err) {\n` +
                    `    createState('test_write_objects_db', err.toString());\n` +
                    `}`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_write_objects_db' && state.val === 'Error: Permission denied') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: write directly into iobroker-data/files must not work', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_nodefs_write',
            type: 'script',
            common: {
                name: 'test node:fs write to files',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const fs = require('node:fs');\n` +
                    `try{\n` +
                    `    const filesPath = defaultDataDir + '/files/0_userdata.0/nodejswrite.txt';\n` +
                    `    log('Writing file to path: ' + filesPath);\n` +
                    `    fs.appendFileSync(filesPath, 'this is not allowed!');\n` +
                    `} catch (err) {\n` +
                    `    createState('test_nodefs_write', err.toString());\n` +
                    `}`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_nodefs_write' && state.val === 'Error: Permission denied') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: read directly from iobroker-data/files must work', function (done) {
        this.timeout(3000);
        // add a script
        const script = {
            _id: 'script.js.test_nodefs_read',
            type: 'script',
            common: {
                name: 'test node:fs read from files',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const fs = require('node:fs');\n` +
                    `createState('test_nodefs_read', 'no', () => {\n` +
                    `    writeFile('0_userdata.0', 'nodejsread.txt', 'is allowed', (err) => {\n` +
                    `        if (!err) {\n` +
                    `            const filesPath = defaultDataDir + '/files/0_userdata.0/nodejsread.txt';\n` +
                    `            log('Read file from path: ' + filesPath);\n` +
                    `            const data = fs.readFileSync(filesPath);\n` +
                    `            fs.readFile(filesPath, 'utf8', (err, dataUtf) => {\n` +
                    `               setState('test_nodefs_read', { val: data.toString() + dataUtf, ack: true });\n` +
                    `            });\n` +
                    `        }\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_nodefs_read' && state.val === 'is allowedis allowed') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: write objects.json not in data directory must work', function (done) {
        this.timeout(3000);
        const time = new Date().toString();
        const fs = require('node:fs');

        if (fs.existsSync(`${__dirname  }/../tmp/objects.json`)) fs.unlinkSync(`${__dirname  }/../tmp/objects.json`);

        // add a script
        const script = {
            _id: 'script.js.test_open_objects_other_path',
            type: 'script',
            common: {
                name: 'test open objects other path',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const fs = require('node:fs');\n` +
                    `try{\n` +
                    `    fs.writeFileSync('${__dirname.replace(/\\/g, '/')}/../tmp/objects.json', '${time}');\n` +
                    `} catch (err) {\n` +
                    `    createState('test_open_objects_other_path', err.toString());\n` +
                    `}`,
            },
            native: {},
        };

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            setTimeout(function () {
                if (!fs.existsSync(`${__dirname  }/../tmp/objects.json`)) {
                    setTimeout(function () {
                        assert.equal(fs.readFileSync(`${__dirname  }/../tmp/objects.json`).toString(), time);
                        fs.unlinkSync(`${__dirname  }/../tmp/objects.json`);
                        done();
                    }, 500);
                } else {
                    assert.equal(fs.readFileSync(`${__dirname  }/../tmp/objects.json`).toString(), time);
                    fs.unlinkSync(`${__dirname  }/../tmp/objects.json`);
                    done();
                }
            }, 500);
        });
    });

    it('Test JS: test createTempFile', function (done) {
        this.timeout(6000);
        const os = require('node:os');
        const fs = require('node:fs');

        // add a script
        const script = {
            _id: 'script.js.test_createTempFile',
            type: 'script',
            common: {
                name: 'test createTempFile',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_createTempFile', { type: 'string', read: true, write: false }, async () => {\n` +
                    `    const filePath = createTempFile('subdir/test.txt', 'CONTENT_OK');\n` +
                    `    await setStateAsync('test_createTempFile', { val: filePath, ack: true });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_createTempFile' && state.val !== '-') {
                const tempFilePath = state.val;

                assert.equal(typeof tempFilePath, 'string');
                assert.equal(tempFilePath.startsWith(os.tmpdir()), true);
                assert.equal(fs.existsSync(tempFilePath), true);

                // Check content
                const fileContent = fs.readFileSync(tempFilePath).toString();
                assert.equal(fileContent, 'CONTENT_OK');

                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test getAstroDate', function (done) {
        this.timeout(6000);
        const types = [
            'sunrise',
            'sunriseEnd',
            'goldenHourEnd',
            'solarNoon',
            'goldenHour',
            'sunsetStart',
            'sunset',
            'dusk',
            'nauticalDusk',
            'night',
            'nightEnd',
            'nauticalDawn',
            'dawn',
            'nadir',
        ];
        // add a script
        const script = {
            _id: 'script.js.test_getAstroDate',
            type: 'script',
            common: {
                name: 'test getAstroDate',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: '',
            },
            native: {},
        };
        for (let t = 0; t < types.length; t++) {
            script.common.source += `createState('test_getAstroDate_${types[t]}', getAstroDate('${types[t]}') ? getAstroDate('${types[t]}').toString() : '');\n`;
        }

        const typesChanged = {};
        const onStateChanged = function (id, state) {
            if (types.includes(id.substring('javascript.0.test_getAstroDate_'.length))) {
                typesChanged[id] = true;
                console.log(
                    `State change ${ 
                        id 
                        } / ${ 
                        Object.keys(typesChanged).length 
                        }-${ 
                        types.length 
                        } = ${ 
                        JSON.stringify(state)}`,
                );
                if (Object.keys(typesChanged).length === types.length) {
                    removeStateChangedHandler(onStateChanged);

                    let count = types.length;
                    for (let t = 0; t < types.length; t++) {
                        states.getState(`javascript.0.test_getAstroDate_${types[t]}`, (err, state) => {
                            assert.equal(err, null);
                            assert.ok(state);
                            assert.ok(state.val);

                            if (state) console.log(`${types[types.length - count]  }: ${  state.val}`);
                            else console.log(`${types[types.length - count]  } ERROR: ${  state}`);
                            if (!--count) done();
                        });
                    }
                }
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test setStateDelayed simple', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_setStateDelayed_simple',
            type: 'script',
            common: {
                name: 'test setStateDelayed simple',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_setStateDelayed_simple', 4, () => {\n` +
                    `    setStateDelayed('test_setStateDelayed_simple', 5, 1000);\n` +
                    `});`,
            },
            native: {},
        };

        let start = 0;
        const onStateChanged = function (id, state) {
            if (id !== 'javascript.0.test_setStateDelayed_simple' || !state.val) return;
            if (state.val === 4) {
                start = state.ts;
            } else if (state.val === 5) {
                assert.notEqual(start, 0);
                assert.ok(state.ts - start >= 950);

                removeStateChangedHandler(onStateChanged);
                setTimeout(done, 100);
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    it('Test JS: test setStateDelayed stateObject', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_setStateDelayed_stateObject',
            type: 'script',
            common: {
                name: 'test setStateDelayed stateObject',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_setStateDelayed_stateObject', false, { type: 'boolean', read: true, write: false }, async () => {\n` +
                    `    setStateDelayed('test_setStateDelayed_stateObject', { val: true, ack: true }, false, false);\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_setStateDelayed_stateObject') {
                assert.equal(state.val, true);
                assert.equal(state.ack, true);

                removeStateChangedHandler(onStateChanged);
                setTimeout(done, 100);
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    it('Test JS: test setStateDelayed nested', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_setStateDelayed_nested',
            type: 'script',
            common: {
                name: 'test setStateDelayed nested',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_setStateDelayed_nested', { type: 'number', read: true, write: false }, () => {\n` +
                    `    setStateDelayed('test_setStateDelayed_nested', 6, 500);\n` +
                    `    setStateDelayed('test_setStateDelayed_nested', 7, 1500, false);` +
                    `});`,
            },
            native: {},
        };

        let start = 0;
        const onStateChanged = function (id, state) {
            if (id !== 'javascript.0.test_setStateDelayed_nested' || !state.val) return;
            if (state.val === 6) {
                start = state.ts;
            } else if (state.val === 7) {
                assert.notEqual(start, 0);
                assert.ok(state.ts - start >= 900);

                removeStateChangedHandler(onStateChanged);
                setTimeout(done, 100);
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    it('Test JS: test setStateDelayed overwrite', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_setStateDelayed_overwrite',
            type: 'script',
            common: {
                name: 'test setStateDelayed overwrite',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_setStateDelayed_overwrite', { type: 'number', read: true, write: false }, () => {\n` +
                    `    setStateDelayed('test_setStateDelayed_overwrite', 8, 500);\n` +
                    `    setStateDelayed('test_setStateDelayed_overwrite', 9, 1500);` +
                    `});`,
            },
            native: {},
        };

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            checkValueOfState(
                'javascript.0.test_setStateDelayed_overwrite',
                8,
                err => {
                    assert.ok(err);

                    states.getState('javascript.0.test_setStateDelayed_overwrite', (err, stateStart) => {
                        assert.equal(err, null);
                        assert.notEqual(stateStart.val, 8);

                        checkValueOfState('javascript.0.test_setStateDelayed_overwrite', 9, err => {
                            assert.equal(err, null);
                            states.getState('javascript.0.test_setStateDelayed_overwrite', err => {
                                assert.equal(err, null);
                                done();
                            });
                        });
                    });
                },
                18,
            );
        });
    });

    it('Test JS: test clearStateDelayed', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_clearStateDelayed',
            type: 'script',
            common: {
                name: 'test clearStateDelayed',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_clearStateDelayed', { type: 'number', read: true, write: false }, () => {\n` +
                    `    setStateDelayed('test_clearStateDelayed', 10, 500);\n` +
                    `    clearStateDelayed('test_clearStateDelayed');` +
                    `});`,
            },
            native: {},
        };

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);

            checkValueOfState(
                'javascript.0.test_clearStateDelayed',
                10,
                err => {
                    assert.ok(err);

                    states.getState('javascript.0.test_clearStateDelayed', (err, stateStart) => {
                        assert.equal(err, null);
                        assert.notEqual(stateStart.val, 10);
                        done();
                    });
                },
                18,
            );
        });
    });

    it('Test JS: test getStateDelayed single', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_getStateDelayed_single',
            type: 'script',
            common: {
                name: 'test getStateDelayed single',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_getStateDelayed_single', { type: 'number', read: true, write: false }, () => {\n` +
                    `    createState('test_getStateDelayed_single_result', '', () => {\n` +
                    `        setStateDelayed('test_getStateDelayed_single', 10, 1500);\n` +
                    `        setState('test_getStateDelayed_single_result', JSON.stringify(getStateDelayed('test_getStateDelayed_single')));\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);

            setTimeout(() => {
                states.getState('javascript.0.test_getStateDelayed_single_result', (err, delayedResult) => {
                    assert.equal(err, null);
                    console.log(`delayedResult: ${  delayedResult.val}`);
                    const result = JSON.parse(delayedResult.val);
                    assert.ok(result[0]);
                    assert.ok(result[0].timerId);
                    assert.ok(result[0].left);
                    assert.equal(result[0].delay, 1500);
                    done();
                });
            }, 500);
        });
    });

    it('Test JS: test getStateDelayed all', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_getStateDelayed_all',
            type: 'script',
            common: {
                name: 'test getStateDelayed all',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_getStateDelayed_all', { type: 'number', read: true, write: false }, () => {\n` +
                    `    createState('test_getStateDelayed_all_result', '{}', () => {\n` +
                    `        setStateDelayed('test_getStateDelayed_all', 11, 2500);\n` +
                    `        setState('test_getStateDelayed_all_result', JSON.stringify(getStateDelayed()));\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);

            setTimeout(() => {
                states.getState('javascript.0.test_getStateDelayed_all_result', (err, delayedResult) => {
                    console.log(`delayedResult!: ${  delayedResult.val}`);
                    assert.equal(err, null);
                    const result = JSON.parse(delayedResult.val);
                    assert.ok(result['javascript.0.test_getStateDelayed_all'][0]);
                    assert.ok(result['javascript.0.test_getStateDelayed_all'][0].timerId);
                    assert.ok(result['javascript.0.test_getStateDelayed_all'][0].left);
                    assert.equal(result['javascript.0.test_getStateDelayed_all'][0].delay, 2500);
                    done();
                });
            }, 500);
        });
    });

    it('Test JS: test setStateChanged', function (done) {
        this.timeout(5000);
        // add a script
        const script = {
            _id: 'script.js.test_setStateChanged',
            type: 'script',
            common: {
                name: 'test setStateChanged',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_setStateChanged', 4, () => {\n` +
                    `    setTimeout(() => { setStateChanged('test_setStateChanged', 4, true); }, 500);\n` +
                    `    setTimeout(() => { setStateChanged('test_setStateChanged', 5, true); }, 1000);\n` +
                    `    setTimeout(() => { setState('test_setStateChanged', 5, true); }, 1500);\n` +
                    `});`,
            },
            native: {},
        };

        let start = 0,
            count = 0;

        const onStateChanged = function (id, state) {
            if (id !== 'javascript.0.test_setStateChanged') return;
            if (state.val === 4) {
                // has to be called once - on state creation
                if (start !== 0) {
                    // on state change by setStateChanged('changed', 4, true) - should not be run, as it not change the state, including `state.ts`
                    count++;
                }
                assert.equal(start, 0);
                if (start === 0) {
                    // on state creation
                    start = state.ts;
                }
            } else if (state.val === 5) {
                // has to be called twice - on state change by setStateChanged('changed', 5, true) and setState('changed', 5, true)
                if (count === 0) {
                    // on state change by setStateChanged('changed', 5, true)
                    count++;
                    assert.ok(state.ts - start >= 950);
                    assert.ok(state.ts - start < 1450);
                    // a real change: lc is the time of the write, as with setState (#2503)
                    assert.equal(state.lc, state.ts);
                } else if (count === 1) {
                    // on state change by setState('changed', 5, true)
                    count++;
                    assert.ok(state.ts - start >= 1450);
                    removeStateChangedHandler(onStateChanged);
                    setTimeout(done, 100);
                }
                if (count === 2) {
                    // exit in any case
                    removeStateChangedHandler(onStateChanged);
                }
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    // getState() handed out the cached state itself: sorting its array sorted the cache (#1758)
    it('Test JS: sorting the array of getState() does not change the next getState()', function (done) {
        this.timeout(10000);
        const script = {
            _id: 'script.js.test_getStateCopy',
            type: 'script',
            common: {
                name: 'test getState copy',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `await createStateAsync('test_getStateCopy', { type: 'array', read: true, write: true });\n` +
                    `await createStateAsync('test_getStateCopy_result', '');\n` +
                    `await setStateAsync('test_getStateCopy', [9, 5, 1, 7, 0], true);\n` +
                    `const results = [];\n` +
                    `// the value setState() keeps until the states DB reports it back\n` +
                    `getState('test_getStateCopy').val.sort();\n` +
                    `results.push(JSON.stringify(getState('test_getStateCopy').val));\n` +
                    `// and the value from the states DB in the cache\n` +
                    `await wait(1000);\n` +
                    `const val = getState('test_getStateCopy').val;\n` +
                    `val.sort();\n` +
                    `results.push(JSON.stringify(val));\n` +
                    `results.push(JSON.stringify(getState('test_getStateCopy').val));\n` +
                    `// the short ID gets the array as well, not its JSON\n` +
                    `results.push(Array.isArray(getState('javascript.0.test_getStateCopy').val) && Array.isArray(getState('test_getStateCopy').val));\n` +
                    `setState('test_getStateCopy_result', results.join('|'), true);\n`,
            },
            native: {},
        };

        // the result state starts empty: wait until the script wrote it
        const waitForResult = (tries = 0) =>
            states.getState('javascript.0.test_getStateCopy_result', (err, state) => {
                assert.equal(err, null);
                if (state?.val) {
                    assert.equal(state.val, '[9,5,1,7,0]|[0,1,5,7,9]|[9,5,1,7,0]|true');
                    done();
                } else if (tries < 30) {
                    setTimeout(() => waitForResult(tries + 1), 250);
                } else {
                    done(new Error('The script did not write its result'));
                }
            });

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            waitForResult();
        });
    });

    it('Test JS: a callback that still runs when its script stops leaves no timer running (#1756)', function (done) {
        this.timeout(15000);
        const script = {
            _id: 'script.js.test_stoppedScript',
            type: 'script',
            common: {
                name: 'test stopped script',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `// a wait that is no timer of the script, like a slow request\n` +
                    `const { setTimeout: slow } = require('node:timers/promises');\n` +
                    `await createStateAsync('test_stoppedScript_ticks', 0);\n` +
                    `await setStateAsync('test_stoppedScript_ticks', 0, true);\n` +
                    `await createStateAsync('test_stoppedScript_done', false);\n` +
                    `await setStateAsync('test_stoppedScript_done', false, true);\n` +
                    `let ticks = 0;\n` +
                    `const tick = () => setState('test_stoppedScript_ticks', ++ticks, true);\n` +
                    `// the stop takes two seconds\n` +
                    `onStop(cb => setTimeout(cb, 2000), 3000);\n` +
                    `setTimeout(async () => {\n` +
                    `    await slow(500);\n` +
                    `    // the script is stopping, onStop() runs: released after onStop()\n` +
                    `    setInterval(tick, 100);\n` +
                    `    await slow(2500);\n` +
                    `    // the script is stopped: refused\n` +
                    `    setInterval(tick, 100);\n` +
                    `    schedule('* * * * * *', tick);\n` +
                    `    setState('test_stoppedScript_done', true, true);\n` +
                    `}, 0);\n` +
                    `stopScript();\n`,
            },
            native: {},
        };

        const getValue = (id, cb) =>
            states.getState(`javascript.0.${id}`, (err, state) => {
                assert.equal(err, null);
                cb(state?.val);
            });

        // the stopped script says when it tried to start the last timers: then it is over
        const waitForDone = (tries = 0) =>
            getValue('test_stoppedScript_done', isDone => {
                if (isDone) {
                    getValue('test_stoppedScript_ticks', ticks => {
                        // the interval started while onStop() ran did tick, until the stop was over
                        assert.ok(ticks > 0, `the interval did not tick while onStop() ran: ${ticks}`);
                        setTimeout(
                            () =>
                                getValue('test_stoppedScript_ticks', later => {
                                    assert.equal(later, ticks, 'a timer of the stopped script is still running');
                                    done();
                                }),
                            1000,
                        );
                    });
                } else if (tries < 40) {
                    setTimeout(() => waitForDone(tries + 1), 250);
                } else {
                    done(new Error('The stopped script did not report back'));
                }
            });

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            waitForDone();
        });
    });

    describe('No older execution of a script keeps running (#2618)', () => {
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
        const setObject = (id, obj) =>
            new Promise((resolve, reject) => objects.setObject(id, obj, err => (err ? reject(err) : resolve())));
        const getValue = id =>
            new Promise((resolve, reject) =>
                states.getState(`javascript.0.${id}`, (err, state) => (err ? reject(err) : resolve(state?.val))),
            );

        const save = (name, enabled, source) =>
            setObject(`script.js.${name}`, {
                _id: `script.js.${name}`,
                type: 'script',
                common: {
                    name,
                    enabled,
                    verbose: false,
                    engine: 'system.adapter.javascript.0',
                    engineType: 'Javascript/js',
                    source,
                },
                native: {},
            });

        /** Every execution writes its version once a second */
        const ticking = (name, version) =>
            `schedule('*/1 * * * * *', () => setState('${name}_tick', '${version}', true));\n`;

        /** Creates the state the script writes to and collects all versions written to it */
        async function watchTicks(name) {
            const id = `javascript.0.${name}_tick`;
            await setObject(id, {
                type: 'state',
                common: { name: id, type: 'string', role: 'state', read: true, write: true },
                native: {},
            });
            const ticks = [];
            const handler = (_id, state) => {
                if (_id === id && state?.ack) {
                    ticks.push(state.val);
                }
            };
            addStateChangedHandler(handler);
            return { ticks, end: () => removeStateChangedHandler(handler) };
        }

        async function waitForTick(ticks, version) {
            for (let i = 0; i < 100; i++) {
                if (ticks.includes(version)) {
                    return;
                }
                await sleep(100);
            }
            throw new Error(`"${version}" does not run, written: ${ticks.join(', ')}`);
        }

        it('Test JS: a script saved several times and then disabled does not run anymore', async function () {
            this.timeout(60000);
            const name = 'test_quickSaves';
            const { ticks, end } = await watchTicks(name);
            try {
                // the start waits for several answers of the databases: disable the script at different moments of it
                for (const delay of [0, 2, 5, 10, 20, 50]) {
                    const round = `round ${delay}`;
                    await save(name, true, ticking(name, `${round}, first`));
                    await waitForTick(ticks, `${round}, first`);

                    await save(name, true, ticking(name, `${round}, second`));
                    await save(name, true, `${ticking(name, `${round}, broken`)}const = ;`);
                    await save(name, true, ticking(name, `${round}, third`));
                    await sleep(delay);
                    await save(name, false, ticking(name, `${round}, third`));

                    await sleep(1000);
                    ticks.length = 0;
                    await sleep(2200);
                    assert.deepEqual(ticks, [], `the disabled script still runs (${round})`);
                    assert.equal(await getValue(`scriptEnabled.${name}`), false);
                }
            } finally {
                end();
            }
        });

        it('Test JS: only the last version of a script saved several times runs', async function () {
            this.timeout(60000);
            const name = 'test_lastSave';
            const { ticks, end } = await watchTicks(name);
            try {
                for (const delay of [0, 2, 5, 10, 20]) {
                    const last = `delay ${delay}, last`;
                    // a script that does not compile is not running: the next start has nothing to stop
                    await save(name, true, `${ticking(name, `delay ${delay}, broken`)}const = ;`);
                    await sleep(500);
                    await save(name, true, ticking(name, `delay ${delay}, older`));
                    await sleep(delay);
                    await save(name, true, ticking(name, last));

                    await waitForTick(ticks, last);
                    ticks.length = 0;
                    await sleep(2200);
                    assert.ok(ticks.length > 0);
                    assert.deepEqual([...new Set(ticks)], [last]);
                }
                await save(name, false, '');
            } finally {
                end();
            }
        });

        it('Test JS: a script that failed after schedule() is stopped completely', async function () {
            this.timeout(30000);
            const name = 'test_failedStart';
            const { ticks, end } = await watchTicks(name);
            try {
                await save(name, true, `${ticking(name, 'failed')}throw new Error('failed after schedule()');`);
                await waitForTick(ticks, 'failed');

                await save(name, true, ticking(name, 'repaired'));
                await waitForTick(ticks, 'repaired');
                ticks.length = 0;
                await sleep(2200);
                assert.deepEqual([...new Set(ticks)], ['repaired']);

                await save(name, true, `${ticking(name, 'failed again')}throw new Error('failed after schedule()');`);
                await waitForTick(ticks, 'failed again');
                await save(name, false, '');
                await sleep(1000);
                ticks.length = 0;
                await sleep(2200);
                assert.deepEqual(ticks, []);
            } finally {
                end();
            }
        });
    });

    it('Test JS: test $().toArray()', async function () {
        this.timeout(30000);
        // add a script
        const script = {
            _id: 'script.js.test_selector_toArray',
            type: 'script',
            common: {
                name: 'test selector toArray',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('selector.test_1.state', true, () => {\n` +
                    `    createState('selector.test_2.state', false, () => {\n` +
                    `        createState('selector.test_3.state', true, () => {\n` +
                    `            createState('selector.test_4.id', true, () => {\n` +
                    `                const states = $('state[id=javascript.0.selector.test_*.state]')` +
                    `                    .toArray().filter((id) => getState(id)?.val === true);\n` +
                    `                if (Array.isArray(states)) {\n` +
                    `                    createState('test_selector_toArray', states.length, true);\n` +
                    `                }\n` +
                    `            });\n` +
                    `        });\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        // Script installation and its nested createState calls run asynchronously. Wait for the result,
        // rather than requiring the controller to finish within one second.
        await new Promise((resolve, reject) => {
            const cleanup = () => {
                clearTimeout(timer);
                removeStateChangedHandler(onStateChanged);
            };
            const onStateChanged = (id, state) => {
                if (id !== 'javascript.0.test_selector_toArray' || !state) return;
                cleanup();
                resolve(state.val);
            };
            const timer = setTimeout(() => {
                cleanup();
                reject(new Error('Selector script did not publish its result'));
            }, 20000);
            addStateChangedHandler(onStateChanged);
            objects.setObject(script._id, script, err => {
                if (err) {
                    cleanup();
                    reject(err);
                }
            });
        }).then(value => assert.equal(value, 2));
    });

    it('Test JS: test stopScript', async function () {
        this.timeout(30000);
        // add a script
        const script = {
            _id: 'script.js.stopScript',
            type: 'script',
            common: {
                name: 'stopScript',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `stopScript('stopScript');`,
            },
            native: {},
        };

        await new Promise((resolve, reject) => {
            objects.setObject(script._id, script, err => (err ? reject(err) : resolve()));
        });

        // The script must actually disable itself, not just have had one second to execute.
        // Read the current object until its enabled flag changes; fail with the last observed value.
        const deadline = Date.now() + 20000;
        let obj;
        do {
            obj = await new Promise((resolve, reject) => {
                objects.getObject(script._id, (err, value) => (err ? reject(err) : resolve(value)));
            });
            if (obj?.common?.enabled === false) break;
            await new Promise(resolve => setTimeout(resolve, 200));
        } while (Date.now() < deadline);
        assert.equal(obj?.common?.enabled, false, 'stopScript did not disable the script');
    });

    it('Test JS: test startScript', function (done) {
        // add a script
        const script = {
            _id: 'script.js.startScript',
            type: 'script',
            common: {
                name: 'startScript',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `startScript('stopScript');`,
            },
            native: {},
        };
        const stopScript = {
            _id: 'script.js.stopScript',
            type: 'script',
            common: {
                name: 'stopScript',
                enabled: false,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `console.log('started script');`,
            },
            native: {},
        };

        objects.setObject(stopScript._id, stopScript, err => {
            assert.equal(err, null);

            objects.getObject(stopScript._id, (err, obj) => {
                assert.equal(err, null);
                assert.equal(obj.common.enabled, false);

                objects.setObject(script._id, script, err => {
                    assert.equal(err, null);

                    setTimeout(() => {
                        objects.getObject(stopScript._id, (err, obj) => {
                            assert.equal(err, null);
                            assert.equal(obj.common.enabled, true);
                            done();
                        });
                    }, 1000);
                });
            });
        });
    }).timeout(5000);

    it('Test JS: setting scriptEnabled to true restarts an already running script', function (done) {
        this.timeout(10000);
        const script = {
            _id: 'script.js.restartOnEnabled',
            type: 'script',
            common: {
                name: 'restartOnEnabled',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('test_restartOnEnabled', 0, () => setState('test_restartOnEnabled', Date.now(), true));`,
            },
            native: {},
        };
        let starts = 0;
        let enabledAck = false;
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_restartOnEnabled' && state && state.val) {
                starts++;
                if (starts === 1) {
                    // script runs and is already enabled => trigger it once more
                    states.setState('javascript.0.scriptEnabled.restartOnEnabled', { val: true, ack: false });
                }
            } else if (id === 'javascript.0.scriptEnabled.restartOnEnabled' && starts >= 1 && state?.ack) {
                assert.equal(state.val, true);
                enabledAck = true;
            }
            if (starts === 2 && enabledAck) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    it('Test JS: the states of a script in a folder get folders, which go with the last script', async function () {
        this.timeout(15000);
        const setObject = (id, obj) =>
            new Promise((resolve, reject) => objects.setObject(id, obj, err => (err ? reject(err) : resolve())));
        const delObject = id =>
            new Promise((resolve, reject) => objects.delObject(id, err => (err ? reject(err) : resolve())));
        const getObject = id =>
            new Promise((resolve, reject) => objects.getObject(id, (err, obj) => (err ? reject(err) : resolve(obj))));
        const waitFor = async (id, exists) => {
            for (let i = 0; i < 50; i++) {
                const obj = await getObject(id);
                if (!!obj === exists) {
                    return obj;
                }
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            throw new Error(`${id} ${exists ? 'was not created' : 'was not deleted'}`);
        };

        await setObject('script.js.FolderTest', {
            type: 'channel',
            common: { name: 'Folder test' },
            native: {},
        });
        await setObject('script.js.FolderTest.Sub', { type: 'channel', common: { name: 'Sub' }, native: {} });
        const script = id => ({
            type: 'script',
            common: {
                name: id.split('.').pop(),
                enabled: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: '',
            },
            native: {},
        });
        await setObject('script.js.FolderTest.Sub.first', script('script.js.FolderTest.Sub.first'));
        await setObject('script.js.FolderTest.second', script('script.js.FolderTest.second'));
        await waitFor('javascript.0.scriptEnabled.FolderTest.Sub.first', true);
        await waitFor('javascript.0.scriptProblem.FolderTest.second', true);

        for (const root of ['scriptEnabled', 'scriptProblem']) {
            const rootObj = await getObject(`javascript.0.${root}`);
            assert.equal(rootObj?.type, 'folder', `javascript.0.${root} comes from io-package.json`);
            const folder = await waitFor(`javascript.0.${root}.FolderTest`, true);
            assert.equal(folder.type, 'folder');
            assert.equal(folder.common.name, 'Folder test', 'the name of the folder of the scripts');
            assert.equal((await waitFor(`javascript.0.${root}.FolderTest.Sub`, true)).type, 'folder');
        }

        // the folder without a script goes, the one with a script stays
        await delObject('script.js.FolderTest.Sub.first');
        await waitFor('javascript.0.scriptEnabled.FolderTest.Sub', false);
        await waitFor('javascript.0.scriptProblem.FolderTest.Sub', false);
        assert.ok(await getObject('javascript.0.scriptEnabled.FolderTest'), 'the folder still has a script');

        await delObject('script.js.FolderTest.second');
        await waitFor('javascript.0.scriptEnabled.FolderTest', false);
        await waitFor('javascript.0.scriptProblem.FolderTest', false);
        assert.ok(await getObject('javascript.0.scriptEnabled'), 'the root folder stays');
    });

    it('Test JS: the message restartScript restarts a running script', function (done) {
        this.timeout(10000);
        const target = {
            _id: 'script.js.restartByMessage',
            type: 'script',
            common: {
                name: 'restartByMessage',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('test_restartByMessage', 0, () => setState('test_restartByMessage', Date.now(), true));`,
            },
            native: {},
        };
        // what the restart button of the editor sends
        const sender = {
            _id: 'script.js.restartSender',
            type: 'script',
            common: {
                name: 'restartSender',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_restartAnswer', '', () => sendTo('javascript.0', 'restartScript', ` +
                    `{ script: 'script.js.restartByMessage' }, result => setState('test_restartAnswer', JSON.stringify(result), true)));`,
            },
            native: {},
        };
        let starts = 0;
        let answer = null;
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_restartByMessage' && state?.val) {
                starts++;
                if (starts === 1) {
                    objects.setObject(sender._id, sender);
                }
            } else if (id === 'javascript.0.test_restartAnswer' && state?.val) {
                answer = JSON.parse(state.val);
            }
            if (starts === 2 && answer) {
                removeStateChangedHandler(onStateChanged);
                assert.deepEqual(answer, { result: 'script' });
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(target._id, target);
    });

    it('Test JS: getStateUsages tells the states a script used with a computed ID', function (done) {
        this.timeout(20000);
        const answerId = 'javascript.0.test_runtimeUsageAnswer';
        const script = {
            _id: 'script.js.runtimeUsage',
            type: 'script',
            common: {
                name: 'runtime usage',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                // the source must not name the ID
                source:
                    `const id = 'javascript.0.' + ['test', 'runtimeUsage'].join('_');\n` +
                    `createState(id, 0, () => setState(id, 5, true, () => {\n` +
                    `    getState(id);\n` +
                    `    sendTo('javascript.0', 'getStateUsages', { ids: [id] }, answer =>\n` +
                    `        createState('test_runtimeUsageAnswer', JSON.stringify(answer)));\n` +
                    `}));`,
            },
            native: {},
        };

        const onAnswer = function (id, state) {
            if (id === answerId && state?.val) {
                removeStateChangedHandler(onAnswer);
                const { error, usages } = JSON.parse(state.val);
                assert.equal(error, undefined);
                assert.equal(usages.length, 1, state.val);
                assert.equal(usages[0].id, 'javascript.0.test_runtimeUsage');
                assert.equal(usages[0].objectId, script._id);
                assert.equal(usages[0].runtime, true);
                assert.deepEqual([...usages[0].access].sort(), ['read', 'write']);
                done();
            }
        };
        addStateChangedHandler(onAnswer);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    });

    it('Test JS: the message getHealth reports an enabled script that does not start', function (done) {
        this.timeout(10000);
        // what admin 8.4 asks during the deep check of its system health
        const broken = {
            _id: 'script.js.healthBroken',
            type: 'script',
            common: {
                name: 'healthBroken',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `log('the bracket is missing';`,
            },
            native: {},
        };
        const asker = {
            _id: 'script.js.healthAsker',
            type: 'script',
            common: {
                name: 'healthAsker',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_healthAnswer', '', () => sendTo('javascript.0', 'getHealth', { lang: 'en' }, ` +
                    `result => setState('test_healthAnswer', JSON.stringify(result), true)));`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_healthAnswer' && state?.val) {
                removeStateChangedHandler(onStateChanged);
                const findings = JSON.parse(state.val);
                const finding = findings.find(f => f.subject === broken._id);
                assert.ok(finding, state.val);
                assert.equal(finding.check, 'scriptNotRunning');
                assert.equal(finding.severity, 'error');
                assert.equal(finding.lens, 'running');
                assert.equal(finding.link, '#tab-javascript/script/script.js.healthBroken');
                assert.match(
                    finding.message.en,
                    /^The script "healthBroken" does not start because of a syntax error: script\.js\.healthBroken:1: SyntaxError: /,
                );
                assert.equal(Object.keys(finding.message).length, 11);
                // the script that asks runs
                assert.equal(findings.find(f => f.subject === asker._id), undefined);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(broken._id, broken, err => {
            assert.equal(err, null);
            setTimeout(() => objects.setObject(asker._id, asker), 500);
        });
    });

    it('Test JS: the message getHealth reports a JavaScript whose start broke off with an error', function (done) {
        this.timeout(10000);
        const script = (name, source) => ({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source,
            },
            native: {},
        });
        // JavaScript runs in an async function, so these errors are rejected promises
        const broken = script('healthStartBroken', `const nothing = undefined;\nnothing.toString();`);
        const brokenLater = script('healthStartBrokenLater', `await wait(50);\n\nthrow new Error('after the await');`);
        // ended its start, only a callback fails
        const callback = script('healthCallbackBroken', `setTimeout(() => { throw new Error('in a callback'); }, 50);`);
        const asker = script(
            'healthStartAsker',
            `createState('test_healthStart', '', () => sendTo('javascript.0', 'getHealth', { lang: 'en' }, ` +
                `result => setState('test_healthStart', JSON.stringify(result), true)));`,
        );
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_healthStart' && state?.val) {
                removeStateChangedHandler(onStateChanged);
                const findings = JSON.parse(state.val);
                const messageOf = obj => findings.find(f => f.subject === obj._id)?.message.en;
                assert.match(
                    messageOf(broken) || state.val,
                    /^The script "healthStartBroken" broke off at its start with an error: script\.js\.healthStartBroken:2:\d+: TypeError: /,
                );
                assert.match(
                    messageOf(brokenLater) || state.val,
                    /^The script "healthStartBrokenLater" broke off at its start with an error: script\.js\.healthStartBrokenLater:3:\d+: after the await$/,
                );
                assert.equal(messageOf(callback), undefined);
                assert.equal(messageOf(asker), undefined);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        for (const obj of [broken, brokenLater, callback]) {
            objects.setObject(obj._id, obj);
        }
        setTimeout(() => objects.setObject(asker._id, asker), 1000);
    });

    it('Test JS: the message getHealth reports scripts with a password in plain text, also switched off', function (done) {
        this.timeout(10000);
        const script = (name, source, common, native) => ({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled: false,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source,
                ...common,
            },
            native: native || {},
        });
        const source = `log('x');\nconst password = 'Geheim1';`;
        const found = script('healthPassword', source);
        const others = [
            script('healthPasswordOther', source, { engine: 'system.adapter.javascript.1' }),
            // its source is encrypted
            script('healthPasswordProtected', source, {}, { protected: true }),
            script('healthPasswordSecrets', `const password = SECRETS.Mail.password;`),
        ];
        const asker = script(
            'healthPasswordAsker',
            `createState('test_healthPassword', '', () => sendTo('javascript.0', 'getHealth', { lang: 'en' }, ` +
                `result => setState('test_healthPassword', JSON.stringify(result), true)));`,
            { enabled: true },
        );
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_healthPassword' && state?.val) {
                removeStateChangedHandler(onStateChanged);
                const findings = JSON.parse(state.val).filter(f => f.check === 'plainSecret');
                const finding = findings.find(f => f.subject === found._id);
                assert.ok(finding, state.val);
                assert.equal(finding.severity, 'info');
                assert.equal(finding.lens, 'security');
                assert.match(finding.message.en, /^The script "healthPassword" seems .* Lines: 2$/);
                assert.ok(!state.val.includes('Geheim1'), state.val);
                for (const other of [...others, asker]) {
                    assert.equal(
                        findings.find(f => f.subject === other._id),
                        undefined,
                        other._id,
                    );
                }
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        for (const obj of [found, ...others]) {
            objects.setObject(obj._id, obj);
        }
        setTimeout(() => objects.setObject(asker._id, asker), 1000);
    });

    it('Test JS: the message findPlainSecrets tells the editor where a password is and which credential has it', function (done) {
        this.timeout(10000);
        const credential = {
            _id: 'system.credentials.editorTest',
            type: 'config',
            common: { name: 'editorTest' },
            native: { type: 'custom', version: 1, encryptedFields: [], login: 'admin', password: 'Geheim1' },
        };
        const source = `const password = "Geheim1";\nconst token = "abc123def";`;
        const asker = {
            _id: 'script.js.plainSecretsAsker',
            type: 'script',
            common: {
                name: 'plainSecretsAsker',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const ask = (options, cb) => sendTo('javascript.0', 'findPlainSecrets', ` +
                    `{ source: ${JSON.stringify(source)} }, options, cb);\n` +
                    `createState('test_plainSecrets', '', () => ask({ user: 'system.user.admin' }, admin => ask({}, unknown => ` +
                    `setState('test_plainSecrets', JSON.stringify({ admin, unknown }), true))));`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_plainSecrets' && state?.val) {
                removeStateChangedHandler(onStateChanged);
                const { admin, unknown } = JSON.parse(state.val);
                assert.deepEqual(admin, {
                    secrets: [
                        { start: 18, end: 25, credentials: ['SECRETS.editorTest.password'] },
                        { start: 43, end: 52 },
                    ],
                });
                // a match would confirm a guessed password to somebody who may not read it
                assert.deepEqual(unknown, {
                    secrets: [
                        { start: 18, end: 25 },
                        { start: 43, end: 52 },
                    ],
                });
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(credential._id, credential);
        setTimeout(() => objects.setObject(asker._id, asker), 1000);
    });

    it('Test JS: stopScript(undefined) stops the own script and resets scriptEnabled', function (done) {
        this.timeout(10000);
        const script = {
            _id: 'script.js.stopSelf',
            type: 'script',
            common: {
                name: 'stopSelf',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('test_stopSelf', 0, () => { setInterval(() => setState('test_stopSelf', Date.now(), true), 100); setTimeout(() => stopScript(undefined), 300); });`,
            },
            native: {},
        };
        let ticks = 0;
        let stopped = false;
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_stopSelf' && state?.val) {
                ticks++;
            } else if (id === 'javascript.0.scriptEnabled.stopSelf' && state?.ack && state.val === false && !stopped) {
                stopped = true;
                // let a tick that was already on its way arrive, then the interval must not run anymore
                setTimeout(() => {
                    const ticksAfterStop = ticks;
                    setTimeout(() => {
                        removeStateChangedHandler(onStateChanged);
                        assert.ok(ticksAfterStop > 0);
                        assert.equal(ticks, ticksAfterStop);
                        done();
                    }, 500);
                }, 200);
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(script._id, script);
    });

    it('Test JS: test global function globalSetTestState', done => {
        // add a script
        const script = {
            _id: 'script.js.test_globalSetTestState',
            type: 'script',
            common: {
                name: 'test global function globalSetTestState',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `globalSetTestState(16);`,
            },
            native: {},
        };
        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
            checkValueOfState(
                'javascript.0.test_global_setTestState',
                16,
                err => {
                    assert.equal(err, null);

                    states.getState('javascript.0.test_global_setTestState', (err, state) => {
                        assert.equal(err, null);
                        assert.ok(state);
                        assert.equal(state.val, 16);
                        done();
                    });
                },
                18,
            );
        });
    }).timeout(5000);

    it('Test JS: errors and warnings in the log name the line of the script', function (done) {
        this.timeout(10000);
        // the global script of this test stands in front of every script
        const errors = [
            `const nothing = undefined;`, // 1
            `setTimeout(() => {`,
            `    nothing.inCallback();`, // 3
            `}, 10);`,
            `setState('test_logLinesMissing', 1);`, // 5: a warning
            ``,
            `nothing.atStart();`, // 7
        ].join('\n');
        const asker = {
            _id: 'script.js.logLinesAsker',
            type: 'script',
            common: {
                name: 'logLinesAsker',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `const execute = source => sendToAsync('javascript.0', 'execute', { source, timeout: 500 });\n` +
                    `const errors = await execute(${JSON.stringify(errors)});\n` +
                    `createState('test_logLines', '', () =>\n` +
                    `    setState('test_logLines', JSON.stringify(errors.logs), true));`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_logLines' && state?.val) {
                removeStateChangedHandler(onStateChanged);
                const logs = JSON.parse(state.val);
                /** The place in the script that the log names in the line after the one with the text */
                const lineAfter = text => {
                    const pos = logs.findIndex(entry => entry.message.includes(text));
                    return /script\.js\.__execute_\d+:(\d+):\d+/.exec(logs[pos + 1]?.message)?.[1];
                };
                assert.equal(lineAfter("(reading 'inCallback')"), '3', state.val);
                assert.equal(lineAfter("(reading 'atStart')"), '7', state.val);
                // execute returns only the lines with the name of the script, so not the text of the warning
                const warning = logs.find(entry => entry.severity === 'warn');
                assert.match(warning?.message || '', /script\.js\.__execute_\d+:5:\d+/, state.val);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);
        objects.setObject(asker._id, asker);
    });

    it('Test JS: test ON default', function (done) {
        // add a script
        const script = {
            _id: 'script.js.test_ON_default',
            type: 'script',
            common: {
                name: 'test ON default',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('testResponse', false);\n` +
                    `createState('testVar', 0, () => {\n` +
                    `    on('testVar', (obj) => {\n` +
                    `        setState('testResponse', obj.state.val, true);\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.testVar' && state.val === 0) {
                setTimeout(function () {
                    states.setState('javascript.0.testVar', 6, err => {
                        assert.equal(err, null);
                    });
                }, 1000);
            }
            if (id === 'javascript.0.testResponse' && state.val === 6) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    }).timeout(5000);

    it('Test JS: test ON any', function (done) {
        // add a script
        const script = {
            _id: 'script.js.test_ON_any',
            type: 'script',
            common: {
                name: 'test ON any',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `createState('testResponse1', false); createState('testVar1', 1, () => { on({ id:'testVar1', change:'any' }, (obj) => { setState('testResponse1', obj.state.val, true); }); });`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.testVar1' && state.val === 1) {
                setTimeout(function () {
                    states.setState('javascript.0.testVar1', 1, err => {
                        assert.equal(err, null);
                    });
                }, 1000);
            }
            if (id === 'javascript.0.testResponse1' && state.val === 1) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    }).timeout(5000);

    it('Test JS: test ON misc', function (done) {
        ////////////////////////////////////////////////////////////////////////////////////////////////////////////////

        function scriptFunction(param) {
            let results = '';
            const TEST_VAR = 'javascript.0.device.channel.testVar';
            const TEST_RESULTS = 'javascript.0.testResults';

            const recs = [
                // request Options                                  // on options or iD                                                  // states to set
                [
                    { no: 1, cnt: 2, val: true },
                    { id: /\.testVar$/, val: true },
                    [true, false, { val: true, ack: true }],
                ],
                [{ no: 2, cnt: 2, val: true }, { id: 0, val: true }, [true, false, { val: true, ack: true }]],
                [
                    { no: 3, cnt: 2, val: false, tio: 2 },
                    { id: 0, val: false },
                    [true, false, { val: true, ack: true }, { val: false, ack: true }],
                ],
                [
                    { no: 4, cnt: 1, val: { val: true, ack: true } },
                    { id: 0, val: true, ack: true },
                    [true, false, { val: true, ack: true }, { val: false, ack: true }],
                ],
                [
                    { no: 5, cnt: 1, val: { val: false, ack: true } },
                    { id: 0, val: false, ack: true },
                    [true, false, { val: true, ack: true }, { val: false, ack: true }],
                ],
                [{ no: 6, cnt: 1, val: true }, { id: 0, change: 'ne' }, [false, true, true]],
                [{ no: 7, cnt: 2, val: true }, { id: 0, change: 'any' }, [true, true]],
                [{ no: 8, cnt: 1, val: true }, { id: 0, change: 'gt' }, [false, true, true]],
                [{ no: 9, cnt: 2, val: true }, { id: 0, change: 'eq' }, [true, true, true, false]],
                [{ no: 10, cnt: 1, val: 'World' }, { name: 'Hello', change: 'gt' }, ['Change', 'World', 'World']],
                [{ no: 11, cnt: 0, val: 'World' }, { name: 'hello', change: 'gt' }, ['Change', 'World', 'World']],
                [{ no: 12, cnt: 1, val: 'World' }, { name: /^[h|H]ello/, change: 'any' }, ['World']],

                [{ no: 13, cnt: 1, val: 'B' }, { id: 0, valGt: 'A' }, ['B', 'A']],
                [{ no: 14, cnt: 2, val: 'B' }, { id: 0, valGe: 'A' }, ['B', 'B']],
                [{ no: 15, cnt: 1, val: 'B' }, { id: 0, valGe: 'B' }, ['B', 'A']],
                [{ no: 16, cnt: 1, val: 'A' }, { id: 0, valLt: 'B' }, ['A', 'C']],
                [{ no: 17, cnt: 1, val: 'A' }, { id: 0, valLe: 'A' }, ['A', 'B']],
                [{ no: 18, cnt: 1, val: 'B' }, { id: 0, valNe: 'A' }, ['B', 'A']],
                [{ no: 19, cnt: 1, val: 'onChannel' }, { channelId: 'javascript.0.device.channel' }, ['onChannel']],
                [
                    { no: 20, cnt: 1, val: 'onChannel' },
                    { channelId: 'javascript.0.device.channel', val: 'onChannel' },
                    ['onChannel', 'xyz'],
                ],
                [{ no: 21, cnt: 1, val: 'onChannel' }, { channelName: 'Channel' }, ['onChannel']],
                [
                    { no: 22, cnt: 1, val: 'onChannel' },
                    { channelName: 'Channel', val: 'onChannel' },
                    ['onChannel', 'xyz'],
                ],
                [{ no: 23, cnt: 1, val: 'onDevice' }, { deviceId: 'javascript.0.device' }, ['onDevice']],
                [
                    { no: 24, cnt: 1, val: 'onDevice' },
                    { deviceId: 'javascript.0.device', val: 'onDevice' },
                    ['onDevice', 'xyz'],
                ],
                [{ no: 25, cnt: 1, val: 'onDevice' }, { deviceName: 'Device' }, ['onDevice']],
                [{ no: 26, cnt: 1, val: 'onDevice' }, { deviceName: 'Device', val: 'onDevice' }, ['onDevice', 'xyz']],

                [{ no: 27, cnt: 1, val: 1, before: false }, { id: 0, oldVal: false }, [1, 1]],
                [{ no: 28, cnt: 1, val: 1, before: 2 }, { id: 0, oldValGt: 1 }, [1, 1]],
                [{ no: 29, cnt: 2, val: 1, before: 2, tio: 2 }, { id: 0, oldValGe: 1 }, [1, 1]],
                [{ no: 30, cnt: 1, before: 2 }, { id: 0, oldValNe: 1 }, [1, 0]],
                [{ no: 31, cnt: 1, before: 0 }, { id: 0, oldValLt: 1 }, [1, 0]],
                [{ no: 32, cnt: 2, before: 0 }, { id: 0, oldValLe: 1 }, [1, 2, 0]],

                [{ no: 33, cnt: 1, val: 1 }, { id: 0, tsGt: 1 }, [1]],
                [{ no: 34, cnt: 0 }, { id: 0, tsGt: 0xfffffffffff }, [1]],
                [{ no: 35, cnt: 1, val: 1 }, { id: 0, tsLt: 0xfffffffffff }, [1]],
                [{ no: 36, cnt: 0 }, { id: 0, tsLt: 1 }, [1]],
                [{ no: 37, cnt: 1, val: 1 }, { id: 0, oldTsGt: 1 }, [1]],
                [{ no: 38, cnt: 0 }, { id: 0, oldTsGt: 0xfffffffffff }, [1]],
                [{ no: 39, cnt: 1, val: 1 }, { id: 0, oldTsLt: 0xfffffffffff }, [1]],
                [{ no: 40, cnt: 0 }, { id: 0, oldTsLt: 1 }, [1]],
                [{ no: 41, cnt: 1, val: 1 }, { id: 0, lcGt: 1 }, [1]],
                [{ no: 42, cnt: 1, val: 1 }, { id: 0, lcLt: 0xfffffffffff }, [1]],
                [{ no: 43, cnt: 0 }, { id: 0, lcLt: 1 }, [1]],
                [{ no: 44, cnt: 1, val: 1 }, { id: 0, oldLcGt: 1 }, [1]],
                [{ no: 45, cnt: 0 }, { id: 0, oldLcGt: 0xfffffffffff }, [1]],
                [{ no: 46, cnt: 1, val: 1 }, { id: 0, oldLcLt: 0xfffffffffff }, [1]],
                [{ no: 47, cnt: 0 }, { id: 0, oldLcLt: 1 }, [1]],

                [{ no: 48, cnt: 1, val: 1 }, { id: 0, from: 'system.adapter.javascript.0' }, [1]],
                [{ no: 49, cnt: 0 }, { id: 0, from: 'system.adapter.javascript.1' }, [1]],
                [{ no: 50, cnt: 1, val: 1 }, { id: 0, oldFrom: 'system.adapter.javascript.0' }, [1]],
                [{ no: 51, cnt: 0 }, { id: 0, oldFrom: 'system.adapter.javascript.1' }, [1]],

                // not ok with the old patternMatching function
                [{ no: 52, cnt: 1, val: 'onChannel' }, { channelId: /^javascript.0.device.channel$/ }, ['onChannel']],
                [
                    { no: 53, cnt: 1, val: 'onChannel' },
                    { channelId: /^javascript.0.device.channel$/, val: 'onChannel' },
                    ['onChannel', 'xyz'],
                ],
                [{ no: 54, cnt: 1, val: 'onChannel' }, { channelName: /^Channel$/ }, ['onChannel']],
                [
                    { no: 55, cnt: 1, val: 'onChannel' },
                    { channelName: /^Channel$/, val: 'onChannel' },
                    ['onChannel', 'xyz'],
                ],
                [{ no: 56, cnt: 1, val: 'onDevice' }, { deviceId: /^javascript.0.device$/ }, ['onDevice']],
                [
                    { no: 57, cnt: 1, val: 'onDevice' },
                    { deviceId: /^javascript.0.device$/, val: 'onDevice' },
                    ['onDevice', 'xyz'],
                ],
                [{ no: 58, cnt: 1, val: 'onDevice' }, { deviceName: /^Device$/ }, ['onDevice']],
                [{ no: 59, cnt: 1, val: 'onDevice' }, { deviceName: /^Device$/, val: 'onDevice' }, ['onDevice', 'xyz']],
            ];

            switch (param) {
                case 'recs':
                    return recs;

                case 'TEST_VAR':
                    return TEST_VAR;

                case 'TEST_RESULTS':
                    return TEST_RESULTS;
            }

            createState(TEST_RESULTS, '', true, { name: 'Testresults', type: 'string' });

            function addResult(name, val) {
                results += `${name + (val !== undefined ? `=${  val}` : '')  };\r\n`;
            }

            function handler(result, req, obj) {
                log(
                    `handler: result=${ 
                        JSON.stringify(result) 
                        } / req=${ 
                        JSON.stringify(req) 
                        } / obj=${ 
                        JSON.stringify(obj)}`,
                );
                if (
                    obj.state.ts <= result.initTs &&
                    ((obj.state.val === result.before && obj.state.ack === result.ack) ||
                        (obj.state.val === '___' && obj.state.ack === true)) // createState event
                ) {
                    // we got the value subscribe for the "start" or "createState" value too, ignore it
                    log('IGNORED');
                    return;
                }
                if (typeof result.val === 'object') {
                    Object.keys(result.val).forEach(n => {
                        addResult(`obj.state.${  n  }=${  obj.state[n]  } val.${  n  }=${  result.val[n]}`);
                        result.nok = result.nok || result.val[n] !== obj.state[n];
                    });
                } else if (result.val !== undefined) {
                    addResult(`obj.state.val=${  obj.state.val  } val=${  result.val}`);
                    result.nok = result.nok || result.val !== obj.state.val;
                }
                result.callCount += 1;
            }

            function createTest(req, obj, ar, callback) {
                results = '';
                if (obj.id === 0) {
                    obj.id = TEST_VAR;
                }
                if (req.before === undefined) {
                    req.before = false;
                }
                if (req.ack === undefined) {
                    req.ack = true;
                }
                if (req.tio === undefined) {
                    req.tio = 1000;
                } else {
                    req.tio *= 1000;
                }

                setState(TEST_VAR, req.before, req.ack, (_err, _obj) => {
                    req.nok = false;
                    req.callCount = 0;

                    if (req.cnt === undefined) {
                        req.cnt = 1;
                    }
                    req.initTs = Date.now();

                    const sub = on(obj, handler.bind(1, req, obj));
                    if (!ar) {
                        return doIt();
                    }
                    let no = 0;

                    (function doIt() {
                        if (no >= ar.length) {
                            setTimeout(() => {
                                unsubscribe(sub);
                                results =
                                    `${req.callCount === req.cnt && req.nok === false ? 'OK;' : 'NOK;' 
                                    }no=${ 
                                    req.no 
                                    };${ 
                                    results 
                                    }callCount=${ 
                                    req.callCount 
                                    };cnt=${ 
                                    req.cnt}`;
                                setState(TEST_RESULTS, results, true, callback);
                            }, req.tio);

                            return;
                        }

                        let o = ar[no++];

                        if (typeof o !== 'object') {
                            o = { val: o };
                        }

                        setState(TEST_VAR, o.val, o.ack, doIt);
                    })();
                });
            }

            function runTests(id) {
                createState(id, '___', true, { name: 'Hello', type: 'mixed' }, (err, obj) => {
                    let cnt = 0;
                    (function doIt() {
                        if (cnt >= recs.length) {
                            return;
                        }
                        const rec = recs[cnt++];

                        // sometimes the state init event from createState will be received too, so wait a little
                        setTimeout(() => createTest(rec[0], rec[1], rec[2], () => setTimeout(doIt, 1000)), 200);
                    })();
                });
            }
            runTests(TEST_VAR);
        }

        ////////////////////////////////////////////////////////////////////////////////////////////////////////////////

        const script = {
            _id: 'script.js.test_ON',
            type: 'script',
            common: {
                name: 'test ON any',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `${scriptFunction.toString()}\nscriptFunction();\n`,
            },
            native: {},
        };

        const recs = scriptFunction('recs');
        const TEST_VAR = scriptFunction('TEST_VAR');
        const TEST_RESULTS = scriptFunction('TEST_RESULTS');
        this.timeout(20000 + 2200 * recs.length);

        function createObjects(callback) {
            const channel = TEST_VAR.replace(/\.[^.]+$/, '');
            const device = channel.replace(/\.[^.]+$/, '');

            // create device
            objects.setObject(device, { common: { name: 'Device' }, type: 'device' }, (err, obj) => {
                assert.equal(err, null);
                // create channel
                objects.setObject(channel, { common: { name: 'Channel' }, type: 'channel' }, callback);
            });
        }

        createObjects((err, _obj) => {
            assert.equal(err, null);
            // objects.getObject('system.adapter.javascript.0', function(err, obj) {
            //     obj.native.enableSetObject = true;
            //     objects.setObject('system.adapter.javascript.0', function(err, obj) {
            let cnt = 0;

            const onStateChanged = function (id, state) {
                if (id === TEST_RESULTS && state.val) {
                    cnt += 1;
                    const ar = /^(OK;no=[\d]+)/.exec(state.val) || ['', state.val];
                    assert.ok(ar);
                    assert.equal(ar[1], `OK;no=${  cnt}`);

                    if (cnt >= recs.length) {
                        removeStateChangedHandler(onStateChanged);
                        done();
                    }
                }
            };

            addStateChangedHandler(onStateChanged);

            // write script into Objects => start script
            objects.setObject(script._id, script, err => assert.equal(err, null));
        });
    });

    it('Test JS: test schedule seconds', function (done) {
        const d = new Date();

        console.log(`Must wait 2 seconds[${  (d.getSeconds() + 2) % 60  } * * * * *]${  d.toISOString()}`);
        // add a script
        const script = {
            _id: 'script.js.test_schedule_seconds',
            type: 'script',
            common: {
                name: 'test schedule seconds',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_schedule_seconds', false);\n` +
                    `schedule('${(d.getSeconds() + 2) % 60} * * * * *', () => {\n` +
                    `    setState('test_schedule_seconds', true, true);\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_schedule_seconds' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    }).timeout(4000);

    it('Test JS: test schedule minutes', function (done) {
        const d = new Date();
        console.log(
            `Must wait ${ 
                60 - d.getSeconds() 
                } seconds[${ 
                (d.getMinutes() + 1) % 60 
                } * * * *] ${ 
                d.toISOString()}`,
        );
        this.timeout((64 - d.getSeconds()) * 1000);

        // add a script
        const script = {
            _id: 'script.js.test_schedule_minutes',
            type: 'script',
            common: {
                name: 'test schedule minutes',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_schedule_minutes', false);\n` +
                    `schedule('${(d.getMinutes() + 1) % 60} * * * *', () => {\n` +
                    `    setState('test_schedule_minutes', true, true);\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_schedule_minutes' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test scheduleById', function (done) {
        const d = new Date();
        d.setSeconds(d.getSeconds() + 5);
        this.timeout(d.getTime() - Date.now() + 10000);

        // add a script
        const script = {
            _id: 'script.js.test_scheduleById',
            type: 'script',
            common: {
                name: 'test scheduleById',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_scheduleById', '00:00', { type: 'string', role: 'value.time', read: true, write: true }, () => {\n` +
                    `    createState('test_scheduleById_result', false, () => {\n` +
                    `        scheduleById('test_scheduleById', () => {\n` +
                    `            setState('test_scheduleById_result', { val: true, ack: true });\n` +
                    `        });\n` +
                    `        setTimeout(() => {\n` +
                    `            setState('test_scheduleById', '${d.getHours()}:${d.getMinutes()}:${d.getSeconds()}', true);\n` +
                    `        }, 500);\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_scheduleById_result' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    });

    it('Test JS: test writeFile to "0_userdata.0"', function (done) {
        // add a script
        const script = {
            _id: 'script.js.test_write_userdata',
            type: 'script',
            common: {
                name: 'test file write',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_write_userdata', false, () => {\n` +
                    `    writeFile('0_userdata.0', 'test.txt', 'it works', (err) => {\n` +
                    `        if (!err) {\n` +
                    `            setState('test_write_userdata', true, true);\n` +
                    `        }\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_write_userdata' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    }).timeout(5000);

    it('Test JS: test readFile from "0_userdata.0"', function (done) {
        // add a script
        const script = {
            _id: 'script.js.test_read_userdata',
            type: 'script',
            common: {
                name: 'test file read',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_read_userdata', '', () => {\n` +
                    `    readFile('0_userdata.0', 'test.txt', (err, data) => {\n` +
                    `        if (!err) {\n` +
                    `            setState('test_read_userdata', { val: data, ack: true });\n` +
                    `        }\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_read_userdata' && state.val === 'it works') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => {
            assert.equal(err, null);
        });
    }).timeout(5000);

    /*
    Vis is not installed
    it('Test JS: test write file  to "vis.0"', function (done) {
        // add a script
        const script = {
            _id:                'script.js.test_write1',
            type:               'script',
            common: {
                name:           'test write',
                enabled:        true,
                verbose:        true,
                engine:         'system.adapter.javascript.0',
                engineType:     'Javascript/js',
                source:         `createState('testScheduleResponse2', false, () => { writeFile('vis.0', '/test1.txt', 'test', () => { setState('testScheduleResponse2', true, true); }); });`,
            },
            native: {}
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.testScheduleResponse2' && state.val === true) {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    }).timeout(5000);

    it('Test JS: test read file from "vis.0"',  done => {
        // add a script
        const script = {
            _id:                'script.js.test_read1',
            type:               'script',
            common: {
                name:           'test read',
                enabled:        true,
                verbose:        true,
                engine:         'system.adapter.javascript.0',
                engineType:     'Javascript/js',
                source:         `readFile('vis.0', '/test1.txt', (err, data) => { setState('testScheduleResponse2', data, true); });`,
            },
            native: {}
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.testScheduleResponse2' && state.val === 'test') {
                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    }).timeout(5000);
    */

    it('Test JS: messaging between scripts', done => {
        // add a script
        const script = {
            _id: 'script.js.test_messaging',
            type: 'script',
            common: {
                name: 'test messaging',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('onMessage', false, () => {\n` +
                    `    createState('messageTo', false, () => {\n` +
                    `        createState('messageDeleted', false, () => {\n` +
                    `            let id = onMessage('messageName', (data, callback) => {\n` +
                    `                setState('javascript.0.onMessage', data, true);\n` +
                    `                callback(5);\n` +
                    `            });\n` +
                    `            messageTo('messageName', 6, result => {\n` +
                    `                setState('javascript.0.messageTo', result, true);\n` +
                    `                setState('javascript.0.messageDeleted', onMessageUnregister(id), true);\n` +
                    `            });\n` +
                    `        });\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        let count = 3;
        const onStateChanged = function (id, state) {
            console.log(`ON CHANGE. ${id} ${JSON.stringify(state)}`);
            if (
                (id === 'javascript.0.messageTo' && state.val === 5 && state.ack === true) ||
                (id === 'javascript.0.messageDeleted' && state.val === true && state.ack === true) ||
                (id === 'javascript.0.onMessage' && state.val === 6 && state.ack === true)
            ) {
                if (!--count) {
                    removeStateChangedHandler(onStateChanged);
                    done();
                }
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    }).timeout(5000);

    it('Test JS: subscribe on file', done => {
        // add a script
        const script = {
            _id: 'script.js.test_read1',
            type: 'script',
            common: {
                name: 'test onFile',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('file', false, () => {\n` +
                    `    onFile('vis.0', 'main/*', true, (id, fileName, size, fileData, mimeType) => {\n` +
                    `        setState('javascript.0.file', fileData.toString(), true);\n` +
                    `        offFile('vis.0', 'main/*');\n` +
                    `    });\n` +
                    `});`,
            },
            native: {},
        };

        let fileReceived = false;
        const onStateChanged = function (id, state) {
            console.log(`ON CHANGE. ${id} ${JSON.stringify(state)}`);
            if (id === 'javascript.0.file' && state.val === 'abcdef') {
                if (!fileReceived) {
                    fileReceived = true;
                    objects.writeFile('vis.0', 'main/data.txt', '12345', err => assert.equal(err, undefined));

                    setTimeout(() => {
                        removeStateChangedHandler(onStateChanged);
                        done();
                    }, 3000);
                } else {
                    // after offFile we may not receive any updates
                    assert.equal(state.val, false);
                }
            }
        };

        addStateChangedHandler(onStateChanged);

        objects.setObject('vis.0', { type: 'meta', common: {} }, () => {
            objects.setObject(script._id, script, err => {
                assert.equal(err, null);

                // let the script be started
                setTimeout(() => {
                    objects.writeFile('vis.0', 'main/data.txt', 'abcdef', err => assert.equal(err, undefined));
                }, 4000);
            });
        });
    }).timeout(15000);

    it('Test JS: test formatTimeDiff', function (done) {
        this.timeout(10000);
        // add a script
        const script = {
            _id: 'script.js.test_formatTimeDiff',
            type: 'script',
            common: {
                name: 'test formatTimeDiff',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_formatTimeDiff', { type: 'string', role: 'json', read: true, write: false }, () => {\n` +
                    `    const diff1 = formatTimeDiff(172800000 + 10800000 + 540000 + 15000, 'hh:mm:ss');\n` +
                    `    const diff2 = formatTimeDiff((172800000 + 10800000 + 540000 + 15000) * -1, 'mm:ss');\n` +
                    `    const diff3 = formatTimeDiff(374501000, 'DD \\\\Day\\\\s, h \\\\hour\\\\s, m \\\\minute, ss \\\\second\\\\s');\n` +
                    `    setState('test_formatTimeDiff', { val: JSON.stringify({ diff1, diff2, diff3 }), ack: true });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_formatTimeDiff' && state.val) {
                const obj = JSON.parse(state.val);

                assert.equal(typeof obj.diff1, 'string');
                assert.equal(obj.diff1, '51:09:15');

                assert.equal(typeof obj.diff2, 'string');
                assert.equal(obj.diff2, '-3069:15');

                assert.equal(typeof obj.diff3, 'string');
                assert.equal(obj.diff3, '04 Days, 8 hours, 1 minute, 41 seconds');

                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    });

    it('Test JS: test getDateObject', function (done) {
        this.timeout(10000);
        // add a script
        const script = {
            _id: 'script.js.test_getDateObject',
            type: 'script',
            common: {
                name: 'test getDateObject',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_getDateObject', { type: 'string', role: 'json', read: true, write: false }, () => {\n` +
                    `    const now = Date.now();\n` +
                    `    const justHour = getDateObject('14').toISOString();\n` +
                    `    const timeToday = getDateObject('20:15').toISOString();\n` +
                    `    const byTimestamp = getDateObject(1716056595000).toISOString();\n` + // 2024-05-18T18:23:15.000Z
                    `    setState('test_getDateObject', { val: JSON.stringify({ now, justHour, timeToday, byTimestamp }), ack: true });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_getDateObject' && state.val) {
                const obj = JSON.parse(state.val);

                assert.equal(typeof obj.now, 'number');
                const d = new Date(obj.now);

                assert.equal(typeof obj.justHour, 'string');
                const justHour = new Date(obj.justHour);
                assert.equal(justHour.getHours(), 14);
                assert.equal(justHour.getMinutes(), 0);
                assert.equal(justHour.getFullYear(), d.getFullYear());
                assert.equal(justHour.getMonth(), d.getMonth());

                assert.equal(typeof obj.timeToday, 'string');
                const timeToday = new Date(obj.timeToday);
                assert.equal(timeToday.getHours(), 20);
                assert.equal(timeToday.getMinutes(), 15);
                assert.equal(timeToday.getFullYear(), d.getFullYear());
                assert.equal(timeToday.getMonth(), d.getMonth());

                assert.equal(typeof obj.byTimestamp, 'string');
                const byTimestamp = new Date(obj.byTimestamp);
                assert.equal(byTimestamp.getUTCHours(), 18);
                assert.equal(byTimestamp.getUTCDate(), 18);
                assert.equal(byTimestamp.getUTCMonth() + 1, 5);
                assert.equal(byTimestamp.getUTCFullYear(), 2024);

                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    });

    it('Test JS: test getAttr', function (done) {
        this.timeout(10000);
        // add a script
        const script = {
            _id: 'script.js.test_getAttr',
            type: 'script',
            common: {
                name: 'test getAttr',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_getAttr', { type: 'string', role: 'json', read: true, write: false }, () => {\n` +
                    `    const attr1 = getAttr('{"level1":{"level2":"myVal"}}', 'level1.level2');\n` +
                    `    const attr2 = getAttr({ level1: { level2: { level3: 15 } } }, 'level1.level2.level3');\n` +
                    `    const attr3 = getAttr({ obj: { 'with-hyphen': { val: true } } }, 'obj.with-hyphen.val');\n` +
                    `    const attr4 = getAttr({ obj: { 'colon:0': { val: 'yes' } } }, 'obj.colon:0.val');\n` +
                    `    const attr5 = getAttr({ obj: { arr: ['one', 'two', 'three', 'four'] } }, 'obj.arr.2');\n` +
                    `    const attr6 = getAttr({ obj: { arr: [{ val: 1 }, { val: 2 }, { val: 3 }, { val: 4 }] } }, 'obj.arr.1.val');\n` +
                    `    setState('test_getAttr', { val: JSON.stringify({ attr1, attr2, attr3, attr4, attr5, attr6 }), ack: true });\n` +
                    `});`,
            },
            native: {},
        };
        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_getAttr' && state.val) {
                const obj = JSON.parse(state.val);

                assert.equal(typeof obj.attr1, 'string');
                assert.equal(obj.attr1, 'myVal');

                assert.equal(typeof obj.attr2, 'number');
                assert.equal(obj.attr2, 15);

                assert.equal(typeof obj.attr3, 'boolean');
                assert.equal(obj.attr3, true);

                assert.equal(typeof obj.attr4, 'string');
                assert.equal(obj.attr4, 'yes');

                assert.equal(typeof obj.attr5, 'string');
                assert.equal(obj.attr5, 'three');

                assert.equal(typeof obj.attr6, 'number');
                assert.equal(obj.attr6, 2);

                removeStateChangedHandler(onStateChanged);
                done();
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    });

    it('Test JS: an unhandled rejection of an asynchronous function must not terminate the adapter', function (done) {
        this.timeout(10000);
        // Both errors are created later, in a setImmediate or in a callback of the database, so they have no
        // frame of the script. The adapter took them for its own errors and was terminated by js-controller.
        // If it is still running, the script sets the state afterward - stopping the adapter clears its timers.
        const script = {
            _id: 'script.js.test_unhandledRejection',
            type: 'script',
            common: {
                name: 'test unhandled rejection',
                enabled: true,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source:
                    `createState('test_unhandledRejection', false, () => {\n` +
                    `    setStateAsync('javascript.0.test_unhandledRejection_missing', 1);\n` +
                    `    readFileAsync('0_userdata.0', 'test_unhandledRejection_missing.txt');\n` +
                    `    setTimeout(() => setState('test_unhandledRejection', { val: true, ack: true }), 2000);\n` +
                    `});`,
            },
            native: {},
        };

        const onStateChanged = function (id, state) {
            if (id === 'javascript.0.test_unhandledRejection' && state?.val === true) {
                removeStateChangedHandler(onStateChanged);
                states.getState('system.adapter.javascript.0.alive', (err, alive) => {
                    assert.equal(err, null);
                    assert.equal(alive?.val, true);
                    done();
                });
            }
        };
        addStateChangedHandler(onStateChanged);

        objects.setObject(script._id, script, err => assert.equal(err, null));
    });

    describe('Waiting for instances and states (#2568)', () => {
        const setObject = (id, obj) =>
            new Promise((resolve, reject) => objects.setObject(id, obj, err => (err ? reject(err) : resolve())));
        const setState = (id, state) =>
            new Promise((resolve, reject) => states.setState(id, state, err => (err ? reject(err) : resolve())));
        const getState = id =>
            new Promise((resolve, reject) => states.getState(id, (err, state) => (err ? reject(err) : resolve(state))));
        const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

        async function until(what, check) {
            for (let i = 0; i < 100; i++) {
                if (await check()) {
                    return;
                }
                await sleep(100);
            }
            assert.fail(`timeout: ${what}`);
        }
        const waitingScripts = async () => JSON.parse((await getState('javascript.0.info.waitingScripts'))?.val || '{}');

        /** A script that counts in the state `<name>` how often it was started */
        const countingScript = (name, startCondition, step = 1) => ({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled: true,
                verbose: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source: `setState('${name}', { val: (getState('${name}').val || 0) + ${step}, ack: true });`,
                startCondition,
            },
            native: {},
        });
        const createCounter = name =>
            setObject(`javascript.0.${name}`, {
                type: 'state',
                common: { name, type: 'number', role: 'value', read: true, write: true },
                native: {},
            }).then(() => setState(`javascript.0.${name}`, { val: 0, ack: true }));

        it('Test JS: a script starts once, when its start condition is met', async function () {
            this.timeout(30000);
            const name = 'test_startCondition';
            const id = `script.js.${name}`;
            await createCounter(name);
            await setState('system.adapter.waitfor.0.alive', { val: true, ack: true });
            await setObject(
                id,
                countingScript(name, {
                    all: [{ instance: 'waitfor.0' }, { id: 'waitfor.0.soc', ack: true, q: 0, maxAgeMs: 20000 }],
                    stableMs: 500,
                }),
            );
            await until('listed as waiting', async () => (await waitingScripts())[id]?.missing.length === 2);
            assert.deepEqual(
                (await waitingScripts())[id].missing.map(m => m.reason),
                ['noIndicator', 'noValue'],
            );
            assert.equal((await getState(`javascript.0.scriptEnabled.${name}`)).val, true);

            await setState('waitfor.0.info.connection', { val: true, ack: true });
            await setState('waitfor.0.soc', { val: 50, ack: true, ts: Date.now() - 60000 });
            await until('too old', async () => (await waitingScripts())[id]?.missing[0]?.reason === 'tooOld');
            assert.equal((await getState(`javascript.0.${name}`)).val, 0);

            await setState('waitfor.0.soc', { val: 0, ack: true });
            await until('started', async () => (await getState(`javascript.0.${name}`)).val === 1);
            await until('not listed anymore', async () => !(await waitingScripts())[id]);

            // a lost connection does not start it again
            await setState('waitfor.0.info.connection', { val: false, ack: true });
            await setState('waitfor.0.info.connection', { val: true, ack: true });
            await sleep(1000);
            assert.equal((await getState(`javascript.0.${name}`)).val, 1);
        });

        it('Test JS: an instance that is started by a schedule must only be enabled', async function () {
            this.timeout(30000);
            const name = 'test_startConditionScheduled';
            const id = `script.js.${name}`;
            await createCounter(name);
            // as dwd: it ends itself after every run and has no info.connection
            const instance = enabled => ({
                type: 'instance',
                common: { name: 'waitforcron', enabled, mode: 'schedule', schedule: '0 0 1 1 *' },
                native: {},
            });
            await setObject('system.adapter.waitforcron.0', instance(false));
            await setState('system.adapter.waitforcron.0.alive', { val: false, ack: true });
            await setObject(id, countingScript(name, { all: [{ instance: 'waitforcron.0' }] }));
            await until(
                'waiting',
                async () => (await waitingScripts())[id]?.missing[0]?.reason === 'notRunning',
            );
            assert.equal((await getState(`javascript.0.${name}`)).val, 0);

            await setObject('system.adapter.waitforcron.0', instance(true));
            await until('started', async () => (await getState(`javascript.0.${name}`)).val === 1);
            await until('not listed anymore', async () => !(await waitingScripts())[id]);
        });

        it('Test JS: a script that is stopped while it waits does not start', async function () {
            this.timeout(30000);
            const name = 'test_startConditionStopped';
            const id = `script.js.${name}`;
            await createCounter(name);
            const script = countingScript(name, { all: [{ id: 'waitfor.0.stopped' }] });
            await setObject(id, script);
            await until('waiting', async () => !!(await waitingScripts())[id]);

            await setObject(id, { ...script, common: { ...script.common, enabled: false } });
            await until('stopped', async () => (await getState(`javascript.0.scriptEnabled.${name}`)).val === false);
            await until('not listed anymore', async () => !(await waitingScripts())[id]);
            await setState('waitfor.0.stopped', { val: true, ack: true });
            await sleep(1000);
            assert.equal((await getState(`javascript.0.${name}`)).val, 0);
        });

        it('Test JS: a script that is changed while it waits starts once with its last source', async function () {
            this.timeout(30000);
            const name = 'test_startConditionChanged';
            const id = `script.js.${name}`;
            await createCounter(name);
            const startCondition = { all: [{ id: 'waitfor.0.changed' }] };
            for (const step of [1, 10, 100]) {
                await setObject(id, countingScript(name, startCondition, step));
            }
            await until('waiting', async () => !!(await waitingScripts())[id]);
            await sleep(500);
            await setState('waitfor.0.changed', { val: true, ack: true });
            await until('started', async () => (await getState(`javascript.0.${name}`)).val > 0);
            await sleep(500);
            assert.equal((await getState(`javascript.0.${name}`)).val, 100);
        });

        it('Test JS: a script can end instead of waiting on, and an invalid condition is a problem', async function () {
            this.timeout(30000);
            for (const [name, startCondition] of [
                ['test_startConditionFail', { all: [{ id: 'waitfor.0.fail' }], timeoutMs: 300, onTimeout: 'fail' }],
                ['test_startConditionInvalid', { all: [] }],
            ]) {
                await createCounter(name);
                await setObject(`script.js.${name}`, countingScript(name, startCondition));
                await until(
                    `problem of ${name}`,
                    async () => (await getState(`javascript.0.scriptProblem.${name}`))?.val === true,
                );
                // the list is written with a short delay
                await until(`${name} waits no longer`, async () => !(await waitingScripts())[`script.js.${name}`]);
                await setState('waitfor.0.fail', { val: true, ack: true });
                await sleep(500);
                assert.equal((await getState(`javascript.0.${name}`)).val, 0);
            }
        });

        it('Test JS: waitForReady() names what is missing and returns when it is there', async function () {
            this.timeout(30000);
            const name = 'test_waitForReady';
            await setObject(`javascript.0.${name}`, {
                type: 'state',
                common: { name, type: 'string', role: 'json', read: true, write: true },
                native: {},
            });
            const script = countingScript(name);
            delete script.common.startCondition;
            script.common.source = `
                const result = [];
                try {
                    await waitForReady({ all: [{ id: 'waitfor.0.ready' }], timeoutMs: 200 });
                } catch (e) {
                    result.push(e.name, e.missing[0].reason);
                }
                try {
                    await waitForReady({ all: [] });
                } catch (e) {
                    result.push(e.name);
                }
                setTimeout(() => setState('waitfor.0.ready', false, true), 300);
                await waitForReady({ all: [{ id: 'waitfor.0.ready', equals: false }], stableMs: 100 });
                result.push('ready');
                setState('${name}', JSON.stringify(result), true);`;
            await setObject('waitfor.0.ready', {
                type: 'state',
                common: { name: 'ready', type: 'boolean', role: 'indicator', read: true, write: true },
                native: {},
            });
            await setObject(script._id, script);
            await until('finished', async () => !!(await getState(`javascript.0.${name}`))?.val);
            assert.deepEqual(JSON.parse((await getState(`javascript.0.${name}`)).val), [
                'ReadyTimeoutError',
                'noValue',
                'TypeError',
                'ready',
            ]);
        });

        describe('Pausing a script (#2569)', () => {
            const value = async name => (await getState(`javascript.0.${name}`))?.val;
            const paused = async name =>
                JSON.parse((await getState('javascript.0.info.pausedScripts'))?.val || '{}')[`script.js.${name}`];
            let calls = 0;

            /** Runs an expression in another script and returns its result, or the error as text */
            async function call(expression) {
                const name = `test_pauseCall${++calls}`;
                await setObject(`javascript.0.${name}`, {
                    type: 'state',
                    common: { name, type: 'string', role: 'json', read: true, write: true },
                    native: {},
                });
                const script = countingScript(name);
                delete script.common.startCondition;
                script.common.source = `
                    let result;
                    try {
                        result = await ${expression};
                    } catch (e) {
                        result = e.toString();
                    }
                    setState('${name}', JSON.stringify({ result }), true);`;
                await setObject(script._id, script);
                await until(expression, async () => !!(await value(name)));
                return JSON.parse(await value(name)).result;
            }

            async function startCounting(name) {
                await createCounter(name);
                await setObject(`script.js.${name}`, countingScript(name));
                await until(`${name} started`, async () => (await value(name)) === 1);
            }

            it('Test JS: a script is paused for a time and starts once afterwards', async function () {
                this.timeout(30000);
                const name = 'test_pauseTime';
                await startCounting(name);
                assert.deepEqual(await call(`pauseScript('${name}', { durationMs: 2500, reason: 'Party' })`), {
                    paused: true,
                });
                const pause = await paused(name);
                assert.equal(pause.reason, 'Party');
                assert.match(pause.by, /^script\.js\.test_pauseCall/);
                // paused is not disabled
                assert.equal(await value(`scriptEnabled.${name}`), true);
                await sleep(1000);
                assert.equal(await value(name), 1);
                await until('started again', async () => (await value(name)) === 2);
                await sleep(1000);
                assert.equal(await value(name), 2);
                assert.equal(await paused(name), undefined);
                assert.equal(await value(`scriptEnabled.${name}`), true);
            });

            it('Test JS: a paused script that is saved starts only when it is resumed', async function () {
                this.timeout(30000);
                const name = 'test_pauseSaved';
                await startCounting(name);
                assert.match(await call(`pauseScript('${name}', {})`), /TypeError/);
                assert.match(await call("pauseScript('test_doesNotExist', { durationMs: 1000 })"), /not found/);
                await call(`pauseScript('${name}', { durationMs: 600000 })`);
                await setObject(`script.js.${name}`, countingScript(name, undefined, 10));
                await sleep(1000);
                assert.equal(await value(name), 1);
                assert.equal(await call(`resumeScript('${name}')`), true);
                await until('resumed with the new source', async () => (await value(name)) === 11);
                assert.equal(await call(`resumeScript('${name}')`), false);
            });

            it('Test JS: a paused script that is disabled does not start anymore', async function () {
                this.timeout(30000);
                const name = 'test_pauseDisabled';
                await startCounting(name);
                await call(`pauseScript('${name}', { durationMs: 1500 })`);
                await call(`stopScriptAsync('${name}')`);
                await until('forgotten', async () => !(await paused(name)));
                assert.equal(await value(`scriptEnabled.${name}`), false);
                await sleep(2000);
                assert.equal(await value(name), 1);
            });

            it('Test JS: a script waits for its start condition when it is resumed', async function () {
                this.timeout(30000);
                const name = 'test_pauseStartCondition';
                await createCounter(name);
                await setState('waitfor.0.resumed', { val: true, ack: true });
                await setObject(
                    `script.js.${name}`,
                    countingScript(name, { all: [{ id: 'waitfor.0.resumed', equals: true }] }),
                );
                await until('started', async () => (await value(name)) === 1);
                await setState('waitfor.0.resumed', { val: false, ack: true });
                await call(`pauseScript('${name}', { durationMs: 500 })`);
                await until('waiting', async () => !!(await waitingScripts())[`script.js.${name}`]);
                assert.equal(await value(name), 1);
                await setState('waitfor.0.resumed', { val: true, ack: true });
                await until('started again', async () => (await value(name)) === 2);
            });

            it('Test JS: a pause survives a restart of the instance and ends with its condition', async function () {
                this.timeout(60000);
                const name = 'test_pauseRestart';
                await startCounting(name);
                const door = "{ id: 'waitfor.0.door', equals: false, ack: true, q: 0 }";
                await setState('waitfor.0.door', { val: false, ack: true });
                assert.deepEqual(await call(`pauseScript('${name}', { until: ${door} })`), {
                    paused: false,
                    alreadyMet: true,
                });
                assert.equal(await value(name), 1);

                await setState('waitfor.0.door', { val: true, ack: true });
                assert.deepEqual(await call(`pauseScript('${name}', { until: ${door}, stableMs: 300 })`), {
                    paused: true,
                });
                await new Promise(resolve => setup.stopAdapter(resolve));
                const stoppedAt = Date.now();
                await setState('system.adapter.javascript.0.alive', { val: false, ack: true });
                setup.startAdapter(objects, states);
                await until(
                    'the instance runs again',
                    async () => (await getState('javascript.0.info.pausedScripts')).ts > stoppedAt,
                );
                await until(
                    'the other scripts run',
                    async () => (await value('test_pauseSaved')) > 11,
                );
                assert.equal(await value(name), 1);
                assert.ok(await paused(name));

                await setState('waitfor.0.door', { val: false, ack: true });
                await until('resumed', async () => (await value(name)) === 2);
                await sleep(1000);
                assert.equal(await value(name), 2);
                assert.equal(await paused(name), undefined);
            });
        });
    });

    it('Test JS: scripts read a forecast and calculate with it', async function () {
        this.timeout(60000);
        const HOUR = 3600000;
        const start = Math.ceil(Date.now() / HOUR) * HOUR;
        const setObject = obj =>
            new Promise((resolve, reject) => objects.setObject(obj._id, obj, err => (err ? reject(err) : resolve())));
        const setState = (id, state) =>
            new Promise((resolve, reject) => states.setState(id, state, err => (err ? reject(err) : resolve())));
        const getState = id =>
            new Promise((resolve, reject) => states.getState(id, (err, state) => (err ? reject(err) : resolve(state))));

        // the adapter that makes the forecast does not run
        await setObject({
            _id: 'pvtest.0.forecast.power',
            type: 'state',
            common: { name: 'power', type: 'string', role: 'json.forecast', read: true, write: false },
            native: {},
        });
        const forecast = {
            version: 1,
            issuedAt: start - HOUR,
            expiresAt: start + 24 * HOUR,
            unit: 'W',
            points: [500, 1500, 2500, 500].map((value, i) => ({
                start: start + i * HOUR,
                end: start + (i + 1) * HOUR,
                value,
            })),
        };
        await setState('pvtest.0.forecast.power', { val: JSON.stringify(forecast), ack: true });

        const source = `
            // in a function: in a TypeScript, "const x = await ..." is not possible at the top level
            (async () => {
                const window = { start: new Date(${start}), end: ${start + 4 * HOUR} };
                const forecast = await getForecast('pvtest.0.forecast.power', window);
                const result = {
                    status: forecast.status,
                    energy: getForecastEnergy(forecast, window),
                    best: findForecastWindow(forecast, { duration: ${2 * HOUR}, find: 'max' }),
                };
                try {
                    await getForecast('pvtest.0.forecast.missing');
                } catch (e) {
                    Object.assign(result, { code: e.code });
                }
                // nobody handles this one, the instance must go on
                void getForecast('pvtest.0.forecast.missing');
                setTimeout(() => setState(scriptName.split('.').pop() + '.result', JSON.stringify(result), true), 500);
            })();`;

        for (const [name, engineType] of [
            ['test_forecastJs', 'Javascript/js'],
            ['test_forecastTs', 'TypeScript/ts'],
        ]) {
            await setObject({
                _id: `javascript.0.${name}.result`,
                type: 'state',
                common: { name, type: 'string', role: 'json', read: true, write: true },
                native: {},
            });
            await setObject({
                _id: `script.js.${name}`,
                type: 'script',
                common: {
                    name,
                    enabled: true,
                    verbose: false,
                    engine: 'system.adapter.javascript.0',
                    engineType,
                    source,
                },
                native: {},
            });
        }
        for (const name of ['test_forecastJs', 'test_forecastTs']) {
            let state;
            for (let i = 0; i < 250 && !state?.val; i++) {
                await new Promise(resolve => setTimeout(resolve, 100));
                state = await getState(`javascript.0.${name}.result`);
            }
            assert.deepEqual(JSON.parse(state?.val || '{}'), {
                status: 'ok',
                energy: { value: 5000, unit: 'Wh' },
                best: { start: start + HOUR, end: start + 3 * HOUR, value: 2000 },
                code: 'notFound',
            });
        }
        assert.equal((await getState('system.adapter.javascript.0.alive'))?.val, true);
    });

    it('Test JS: a TypeScript can use the result of an await at the top level', async function () {
        this.timeout(60000);
        const setObject = obj =>
            new Promise((resolve, reject) => objects.setObject(obj._id, obj, err => (err ? reject(err) : resolve())));
        const getState = id =>
            new Promise((resolve, reject) => states.getState(id, (err, state) => (err ? reject(err) : resolve(state))));
        const name = 'test_topLevelAwaitTs';
        await setObject({
            _id: `javascript.0.${name}`,
            type: 'state',
            common: { name, type: 'number', role: 'value', read: true, write: true },
            native: {},
        });
        await setObject({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled: true,
                verbose: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'TypeScript/ts',
                source:
                    `const delay = async (ms: number): Promise<number> => { await wait(ms); return ms; };\n` +
                    `const first: number = await delay(20);\n` +
                    `let sum = first;\n` +
                    `for (const ms of [30, 40]) {\n    sum += await delay(ms);\n}\n` +
                    `setState('${name}', sum, true);`,
            },
            native: {},
        });
        let state;
        for (let i = 0; i < 300 && !state?.val; i++) {
            await new Promise(resolve => setTimeout(resolve, 100));
            state = await getState(`javascript.0.${name}`);
        }
        assert.equal(state?.val, 90);
    });

    it('Test JS: a script started while the instance loads its scripts runs once (#2561)', async function () {
        this.timeout(120000);
        const since = Date.now();
        const setObject = obj =>
            new Promise((resolve, reject) => objects.setObject(obj._id, obj, err => (err ? reject(err) : resolve())));
        // the method with a callback is gone in newer js-controllers
        const extendObject = (id, obj) => objects.extendObjectAsync(id, obj);
        const getState = id =>
            new Promise((resolve, reject) => states.getState(id, (err, state) => (err ? reject(err) : resolve(state))));
        const script = (id, enabled, source) => ({
            _id: id,
            type: 'script',
            common: {
                name: id,
                enabled,
                verbose: true,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source,
            },
            native: {},
        });

        const expected = (since % 1000) + 1;
        const globalSource = `function bootGlobalValue() {\n    return ${expected};\n}`;

        // the instance would restart itself on a new global script: stop it before
        await new Promise(resolve => setup.stopAdapter(() => resolve()));
        // on Windows the process is killed without a shutdown: then the next start would find it still "alive"
        await new Promise((resolve, reject) =>
            states.setState('system.adapter.javascript.0.alive', { val: false, ack: true }, err =>
                err ? reject(err) : resolve(),
            ),
        );

        // a new global script: its declarations are generated on the start, which keeps the instance loading a while
        await setObject(script('script.js.global.test_bootGlobal', true, globalSource));
        // writes the time of every start and a value from the global script
        await setObject(
            script(
                'script.js.test_bootStart',
                true,
                `createState('test_bootStart_runs', 0, () => {\n` +
                    `    setState('test_bootStart_runs', Date.now(), true);\n` +
                    `    createState('test_bootStart_value', 0, () => setState('test_bootStart_value', bootGlobalValue(), true));\n` +
                    `});`,
            ),
        );
        await setObject(script('script.js.test_bootDisable', true, `log('running');`));

        let runs = 0;
        let value;
        const onStateChanged = (id, state) => {
            if (id === 'javascript.0.test_bootStart_runs' && state?.ack && state.val >= since) {
                runs++;
            } else if (id === 'javascript.0.test_bootStart_value' && state?.ack && state.val) {
                value = state.val;
            }
        };
        addStateChangedHandler(onStateChanged);

        try {
            const alive = new Promise(resolve => {
                const handler = (id, state) => {
                    if (id === 'system.adapter.javascript.0.alive' && state?.val) {
                        removeStateChangedHandler(handler);
                        resolve();
                    }
                };
                addStateChangedHandler(handler);
            });
            setup.startAdapter(objects, states);
            await alive;

            // what startScript() of a script on another instance does, and a disable, while the scripts are loaded
            await extendObject('script.js.test_bootStart', { common: { enabled: false } });
            await extendObject('script.js.test_bootStart', { common: { enabled: true } });
            await extendObject('script.js.test_bootDisable', { common: { enabled: false } });

            // wait until the instance has loaded everything; what is missing after that is reported by the checks below
            const deadline = Date.now() + 60000;
            while (
                Date.now() < deadline &&
                (value !== expected ||
                    (await getState('javascript.0.scriptEnabled.test_bootStart'))?.val !== true ||
                    (await getState('javascript.0.scriptEnabled.test_bootDisable'))?.val !== false)
            ) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
            // a second start would come only now
            await new Promise(resolve => setTimeout(resolve, 5000));
        } finally {
            removeStateChangedHandler(onStateChanged);
        }

        assert.equal(runs, 1, 'the script must be started exactly once');
        assert.equal(value, expected, 'the script must see the function of the global script');
        assert.equal((await getState('javascript.0.scriptEnabled.test_bootStart'))?.val, true);
        assert.equal((await getState('javascript.0.scriptEnabled.test_bootDisable'))?.val, false);
    });

    it('Test JS: getRunStatistics counts the triggers of a script, not its start and its own writes (#2570)', async function () {
        this.timeout(30000);
        const setObject = obj =>
            new Promise((resolve, reject) => objects.setObject(obj._id, obj, err => (err ? reject(err) : resolve())));
        const getState = id =>
            new Promise((resolve, reject) => states.getState(id, (err, state) => (err ? reject(err) : resolve(state))));
        const setState = (id, state) =>
            new Promise((resolve, reject) => states.setState(id, state, err => (err ? reject(err) : resolve())));
        const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
        const script = (name, source) => ({
            _id: `script.js.${name}`,
            type: 'script',
            common: {
                name,
                enabled: true,
                verbose: false,
                engine: 'system.adapter.javascript.0',
                engineType: 'Javascript/js',
                source,
            },
            native: {},
        });
        await setObject(
            script(
                'test_statRuns',
                `await createStateAsync('test_statIn', 0);\n` +
                    `await createStateAsync('test_statTime', '23:59');\n` +
                    `await createStateAsync('test_statOut', 0);\n` +
                    // runs: 5 events, one throws, one rejects
                    `on({ id: 'javascript.0.test_statIn', change: 'any' }, async obj => {\n` +
                    `    if (obj.state.val === 2) throw new Error('rejected');\n` +
                    `    await wait(50);\n` +
                    `    setState('test_statOut', obj.state.val, true);\n` +
                    `});\n` +
                    `on({ id: 'javascript.0.test_statIn', change: 'any' }, obj => {\n` +
                    `    if (obj.state.val === 1) throw new Error('thrown');\n` +
                    `});\n` +
                    // no runs: the function listens itself for a changed time, and a timer is no trigger
                    `scheduleById('javascript.0.test_statTime', () => log('never'));\n` +
                    `setInterval(() => {}, 100);\n` +
                    // one run
                    `onMessage('statPing', (data, callback) => callback(data));\n` +
                    `await createStateAsync('test_statReady', true);\n` +
                    `setState('test_statReady', true, true);`,
            ),
        );
        await setObject(
            script(
                'test_statSchedule',
                `let n = 0;\nconst s = schedule('* * * * * *', () => { if (++n === 2) { clearSchedule(s); setState('test_statDone', true, true); } });\n` +
                    `createState('test_statDone', false);`,
            ),
        );
        const until = async (what, check) => {
            for (let i = 0; i < 80; i++) {
                if (await check()) {
                    return;
                }
                await pause(100);
            }
            throw new Error(`Timeout: ${what}`);
        };
        await until('ready', async () => (await getState('javascript.0.test_statReady'))?.ack);
        for (const val of [1, 2]) {
            await setState('javascript.0.test_statIn', { val, ack: true });
        }
        await setState('javascript.0.test_statTime', { val: '23:58', ack: true });
        await until('schedule', async () => (await getState('javascript.0.test_statDone'))?.val);
        await setObject(
            script(
                'test_statAsker',
                `await createStateAsync('test_statAnswer', '');\n` +
                    `await messageToAsync({ instance: 0, script: 'script.js.test_statRuns', message: 'statPing' }, 1);\n` +
                    // one-off code that fails with an unhandled error is not a script
                    `const source = 'setTimeout(async () => { throw new Error("one-off") }, 10)';\n` +
                    `const oneOff = await sendToAsync('javascript.0', 'execute', { source, timeout: 500 });\n` +
                    `const answer = await sendToAsync('javascript.0', 'getRunStatistics', { days: 7 });\n` +
                    `answer.oneOff = oneOff.output;\n` +
                    `setState('test_statAnswer', JSON.stringify(answer), true);`,
            ),
        );
        await until('answer', async () => (await getState('javascript.0.test_statAnswer'))?.val);
        const answer = JSON.parse((await getState('javascript.0.test_statAnswer')).val);
        const total = name =>
            Object.values(answer.scripts[`script.js.${name}`] || {}).reduce(
                (sum, counts) => sum.map((value, i) => value + counts[i]),
                [0, 0, 0, 0, 0],
            );
        assert.equal(answer.enabled, true);
        assert.equal(answer.recorded.length, 168);
        assert.ok(answer.recorded.some(Boolean));
        // two states * two triggers + one message; one call was thrown, one rejected
        const [events, schedules, errors, finished] = total('test_statRuns');
        assert.deepEqual([events, schedules, errors, finished], [5, 0, 2, 3], JSON.stringify(answer.scripts));
        assert.deepEqual(total('test_statSchedule').slice(0, 4), [0, 2, 0, 2]);
        assert.equal(answer.scripts['script.js.test_statAsker'], undefined);
        assert.match(answer.oneOff, /one-off/);
        assert.deepEqual(
            Object.keys(answer.scripts).filter(id => id.includes('__execute_')),
            [],
        );
    });

    after('Test JS: Stop js-controller', function (done) {
        this.timeout(6000);

        setup.stopController(normalTerminated => {
            console.log(`Adapter normal terminated: ${normalTerminated}`);
            done();
        });
    });
});
