const assert = require('node:assert').strict;
const {
    ACCESS_READ,
    ACCESS_WRITE,
    analyzeSource,
    collectStateUsages,
    MAX_RUNTIME_READS,
    patternToRegExp,
    RuntimeAccessStore,
    ScriptUsageCache,
    StateAccessRecorder,
} = require('../build/lib/stateUsages');
const { sandBox } = require('../build/lib/sandbox');

const OBJECTS = new Set([
    'hm-rpc.0.ABC.STATE',
    'hm-rpc.0.DEF.STATE',
    '0_userdata.0.mode',
    '0_userdata.0.listed',
    'javascript.0.counter',
    'alias.0.light',
]);

function script(id, source, extra) {
    return {
        id,
        path: ['common'],
        name: id.split('.').pop(),
        engineType: 'Javascript/js',
        source,
        enabled: true,
        ...extra,
    };
}

function collect(scripts, options) {
    return collectStateUsages({
        scripts,
        subscriptions: [],
        cache: new ScriptUsageCache(),
        namespace: 'javascript.0',
        exists: id => OBJECTS.has(id),
        lang: 'en',
        ...options,
    });
}

/** The API of a script that reports to a recorder, over the states of `OBJECTS` */
function makeSandbox(config, stateAccess = new StateAccessRecorder()) {
    const log = { silly: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {} };
    const objects = {};
    const states = {};
    for (const id of OBJECTS) {
        objects[id] = { _id: id, type: 'state', common: { name: id, type: 'mixed' }, native: {} };
        states[id] = { val: 1, ack: true };
    }
    const getState = (id, callback) => {
        callback?.(null, states[id] || null);
        return Promise.resolve(states[id] || null);
    };
    const setState = (_id, _state, callback) => callback?.(null);
    const context = {
        mods: {},
        objects,
        states,
        stateIds: [...OBJECTS].sort(),
        interimStateValues: {},
        errorLogFunction: log,
        cacheObjectEnums: {},
        timers: {},
        timersByScript: new Map(),
        enums: new Set(),
        names: {},
        scripts: {},
        channels: null,
        devices: null,
        timerId: 0,
        language: 'en',
        logWithLineInfo: () => {},
        convertBackStringifiedValues: (_id, state) => state,
        prepareStateObject: (_id, state) => ({ ...state }),
        getAbsoluteDefaultDataDir: () => __dirname,
        secrets: {},
        adapter: {
            namespace: 'javascript.0',
            instance: 0,
            log,
            config: { subscribe: false, ...config },
            getState: (id, callback) => getState(`javascript.0.${id}`, callback),
            getStateAsync: id => getState(`javascript.0.${id}`),
            getForeignState: getState,
            getForeignStateAsync: id => getState(id),
            setForeignState: setState,
            setForeignStateChanged: setState,
        },
    };
    const script = {
        script: {},
        intervals: new Set(),
        timeouts: new Set(),
        schedules: [],
        wizards: [],
        name: 'script.js.common.Run',
        engineType: 'Javascript/js',
        _id: 1,
        subscribes: {},
        subscribesFile: {},
        setStatePerMinuteCounter: 0,
        setStatePerMinuteProblemCounter: 0,
        ...(stateAccess ? { stateAccess } : {}),
    };
    return { api: sandBox(script, script.name, false, false, context), recorder: stateAccess };
}

describe('Test state usages', function () {
    describe('analyzeSource', function () {
        it('finds the IDs of the known functions with their access and line', function () {
            const usages = analyzeSource(
                [
                    "const v = getState('hm-rpc.0.ABC.STATE').val;",
                    "setState('0_userdata.0.mode', 1);",
                    "await getObjectAsync('alias.0.light');",
                    "on({ id: 'hm-rpc.0.DEF.STATE', change: 'ne' }, () => {});",
                ].join('\n'),
            );
            assert.deepEqual(usages, [
                { id: 'hm-rpc.0.ABC.STATE', expectedTypes: ['state'], access: 'read', line: 1 },
                { id: '0_userdata.0.mode', expectedTypes: ['state'], access: 'write', line: 2 },
                { id: 'alias.0.light', access: 'read', line: 3 },
                { id: 'hm-rpc.0.DEF.STATE', expectedTypes: ['state'], access: 'trigger', line: 4 },
            ]);
        });

        it('only declares expected state targets for actual state-specific calls', function () {
            const usages = analyzeSource(
                [
                    "getState('radar2.0.phone');",
                    "setState('radar2.0.phone', true);",
                    "getObject('radar2.0.phone');",
                    "setObject('radar2.0.phone', {});",
                    "existsState('radar2.0.phone');",
                    "createState('radar2.0.phone');",
                    "getState('radar2.0.*');",
                    'on(/^radar2/, cb);',
                ].join('\n'),
            );
            assert.deepEqual(
                usages.map(u => u.expectedTypes),
                [['state'], ['state'], undefined, undefined, undefined, undefined, undefined, undefined],
            );
            assert.equal(analyzeSource("function getState(id) {} getState('a.0.b');")[0].expectedTypes, undefined);
        });

        it('knows lists, regular expressions, patterns and templates', function () {
            const usages = analyzeSource(
                [
                    "on(['a.0.x', 'a.0.y'], cb);",
                    'subscribe(/^hm-rpc\\.0\\..+\\.STATE$/, cb);',
                    "on({ id: 'hm-rpc.0.*.STATE' }, cb);",
                    'setState(`hm-rpc.0.${dev}.STATE`, true);',
                    'setState(`${base}.STATE`, true);',
                ].join('\n'),
            );
            assert.deepEqual(usages, [
                { id: 'a.0.x', expectedTypes: ['state'], access: 'trigger', line: 1 },
                { id: 'a.0.y', expectedTypes: ['state'], access: 'trigger', line: 1 },
                { id: '/^hm-rpc\\.0\\..+\\.STATE$/', pattern: true, access: 'trigger', line: 2 },
                { id: 'hm-rpc.0.*.STATE', pattern: true, access: 'trigger', line: 3 },
                { id: 'hm-rpc.0.*.STATE', pattern: true, access: 'write', line: 4 },
            ]);
        });

        it('recognizes the literal trigger IDs in Blockly concat chains', function () {
            const usages = analyzeSource(
                [
                    "on({ id: [].concat(['a.0.x']).concat(['a.0.y', 'a.0.*']).concat('local'), change: 'ne' }, cb);",
                    "on({ id: ['a.0.start'].concat(dynamicIds).concat(['a.0.end']), change: 'ne' }, cb);",
                ].join('\n'),
                'Blockly',
            );
            assert.deepEqual(usages, [
                { id: 'a.0.x', expectedTypes: ['state'], access: 'trigger', line: 1 },
                { id: 'a.0.y', expectedTypes: ['state'], access: 'trigger', line: 1 },
                { id: 'a.0.*', pattern: true, access: 'trigger', line: 1 },
                { id: 'local', expectedTypes: ['state'], access: 'trigger', line: 1 },
                { id: 'a.0.start', expectedTypes: ['state'], access: 'trigger', line: 2 },
                { id: 'a.0.end', expectedTypes: ['state'], access: 'trigger', line: 2 },
            ]);
        });

        it('does not classify IDs in arbitrary or computed calls as fixed trigger IDs', function () {
            const usages = analyzeSource(
                [
                    "on({ id: dynamicIds.concat(['a.0.unknown']) }, cb);",
                    "on({ id: [].concat(compute('a.0.input')).concat(['a.0.fixed']) }, cb);",
                    "on({ id: ['a.0.mapped'].map(transform) }, cb);",
                ].join('\n'),
            );
            assert.deepEqual(usages, [
                { id: 'a.0.unknown', line: 1 },
                { id: 'a.0.fixed', expectedTypes: ['state'], access: 'trigger', line: 2 },
                { id: 'a.0.input', line: 2 },
                { id: 'a.0.mapped', line: 3 },
            ]);
        });

        it('takes no cron rule for an ID', function () {
            assert.deepEqual(analyzeSource("on('*/5 * * * *', cb); schedule('0 7 * * *', cb);"), []);
        });

        it('knows both IDs of createAlias', function () {
            assert.deepEqual(analyzeSource("createAlias('light', { read: 'a.0.r', write: 'a.0.w' });"), [
                { id: 'light', access: 'write', line: 1 },
                { id: 'a.0.r', expectedTypes: ['state'], access: 'read', line: 1 },
                { id: 'a.0.w', expectedTypes: ['state'], access: 'write', line: 1 },
            ]);
        });

        it('notes the other strings that look like IDs, but not the calls of other objects', function () {
            const usages = analyzeSource(
                [
                    "const ID = '0_userdata.0.listed';",
                    "const text = 'Hello world.';",
                    "adapter.setState('x.0.y', 1);",
                ].join('\n'),
            );
            assert.deepEqual(usages, [
                { id: '0_userdata.0.listed', line: 1 },
                { id: 'x.0.y', line: 3 },
            ]);
        });

        it('reads TypeScript', function () {
            const usages = analyzeSource("const v = (await getStateAsync('a.0.b'))?.val as number;", 'TypeScript/ts');
            assert.deepEqual(usages, [{ id: 'a.0.b', expectedTypes: ['state'], access: 'read', line: 1 }]);
        });

        it('survives broken code', function () {
            assert.deepEqual(analyzeSource("setState('a.0.b', 1"), [
                { id: 'a.0.b', expectedTypes: ['state'], access: 'write', line: 1 },
            ]);
            assert.deepEqual(analyzeSource(''), []);
        });
    });

    describe('patternToRegExp', function () {
        it('converts patterns with * and regular expressions', function () {
            assert.ok(patternToRegExp('hm-rpc.0.*.STATE').test('hm-rpc.0.ABC.STATE'));
            assert.ok(!patternToRegExp('hm-rpc.0.*.STATE').test('hm-rpc.0.ABC.LEVEL'));
            assert.ok(patternToRegExp('/abc/i').test('xABCx'));
            assert.equal(patternToRegExp('/(/'), null);
        });
    });

    describe('collectStateUsages', function () {
        it('makes one usage per ID and script with all accesses and lines', function () {
            const usages = collect([
                script(
                    'script.js.common.Light',
                    [
                        "on('hm-rpc.0.ABC.STATE', () => {",
                        "    setState('hm-rpc.0.ABC.STATE', !getState('hm-rpc.0.ABC.STATE').val);",
                        '});',
                    ].join('\n'),
                ),
            ]);
            assert.deepEqual(usages, [
                {
                    id: 'hm-rpc.0.ABC.STATE',
                    access: ['trigger', 'write', 'read'],
                    expectedTypes: ['state'],
                    where: ['common', 'Light', 'Lines 1, 2'],
                    objectId: 'script.js.common.Light',
                    link: '#tab-javascript/script/script.js.common.Light/1',
                },
            ]);
        });

        it('preserves the static expectation and navigates to the state access in mixed object/state usages', function () {
            const usages = collect([
                script('script.js.common.Phone', "getObject('radar2.0.phone');\ngetState('radar2.0.phone');"),
                script('script.js.common.Other', "getObject('radar2.0.phone');"),
                script('script.js.common.Disabled', "getState('radar2.0.phone');", { enabled: false }),
            ]);
            assert.deepEqual(usages[0].expectedTypes, ['state']);
            assert.equal(usages[0].link, '#tab-javascript/script/script.js.common.Phone/2');
            assert.equal(usages[1].expectedTypes, undefined);
            assert.equal(usages[2].active, false);
            assert.deepEqual(usages[2].expectedTypes, ['state']);
        });

        it('retains a Blockly trigger as a static reference after its object is deleted', function () {
            const id = '0_userdata.0.mode';
            const scriptId = 'script.js.common.Block';
            const scripts = [
                script(scriptId, "on({ id: [].concat(['0_userdata.0.mode']), change: 'lt' }, cb);", {
                    engineType: 'Blockly',
                }),
            ];
            const cache = new ScriptUsageCache();
            const subscriptions = [{ scriptId, id }];
            const before = collect(scripts, { cache, subscriptions });
            const after = collect(scripts, { cache, subscriptions, exists: () => false });
            assert.deepEqual(after, before);
            assert.deepEqual(after, [
                {
                    id,
                    access: ['trigger'],
                    expectedTypes: ['state'],
                    where: ['common', 'Block'],
                    objectId: scriptId,
                    link: '#tab-javascript/script/script.js.common.Block',
                },
            ]);
            // A stopped subscription must not hide a missing reference from Health either.
            assert.deepEqual(collect(scripts, { cache, exists: () => false }), after);
        });

        it('makes relative IDs ones of the instance and keeps only the strings of existing objects', function () {
            const usages = collect([
                script(
                    'script.js.common.Count',
                    [
                        "setState('counter', 1);",
                        "createState('newOne', 0);",
                        "const a = '0_userdata.0.listed';",
                        "const b = 'some.thing';",
                    ].join('\n'),
                ),
            ]);
            assert.deepEqual(
                usages.map(u => [u.id, u.access]),
                [
                    ['javascript.0.counter', ['write']],
                    ['javascript.0.newOne', ['write']],
                    ['0_userdata.0.listed', undefined],
                ],
            );
        });

        it('filters by ids, also with patterns', function () {
            const scripts = [
                script('script.js.common.A', "on('hm-rpc.0.*.STATE', cb); getState('0_userdata.0.mode');"),
                script('script.js.common.B', "getState('alias.0.light');"),
            ];
            const usages = collect(scripts, { ids: ['hm-rpc.0.DEF.STATE'] });
            assert.deepEqual(
                usages.map(u => [u.objectId, u.id, u.pattern]),
                [['script.js.common.A', 'hm-rpc.0.*.STATE', true]],
            );
        });

        it('tells the generated and the protected scripts without lines and marks disabled ones', function () {
            const usages = collect([
                script('script.js.common.Block', "setState('0_userdata.0.mode', 1);", {
                    engineType: 'Blockly',
                    enabled: false,
                }),
                script('script.js.common.Secret', "setState('0_userdata.0.mode', 1);", { protected: true }),
            ]);
            assert.deepEqual(
                usages.map(u => [u.where, u.link, u.active]),
                [
                    [['common', 'Block'], '#tab-javascript/script/script.js.common.Block', false],
                    [['common', 'Secret'], '#tab-javascript/script/script.js.common.Secret', undefined],
                ],
            );
        });

        it('adds the states of the start condition, also of a script that does not name them (#2568)', function () {
            const usages = collect([
                script('script.js.common.Waiting', "log('started');", { startCondition: ['alias.0.light'] }),
            ]);
            assert.deepEqual(
                usages.map(u => u.id),
                ['alias.0.light'],
            );
        });

        it('adds what the running script subscribed and is not in its source', function () {
            const usages = collect([script('script.js.common.Loop', "on('hm-rpc.0.ABC.STATE', cb);")], {
                subscriptions: [
                    { scriptId: 'script.js.common.Loop', id: 'hm-rpc.0.ABC.STATE' },
                    { scriptId: 'script.js.common.Loop', id: 'hm-rpc.0.DEF.STATE' },
                    { scriptId: 'script.js.common.Loop', id: 'hm-rpc.0.DEF.STATE' },
                    { scriptId: 'script.js.common.Other', id: 'alias.0.light' },
                ],
            });
            assert.deepEqual(
                usages.map(u => [u.id, u.access, u.runtime]),
                [
                    ['hm-rpc.0.ABC.STATE', ['trigger'], undefined],
                    ['hm-rpc.0.DEF.STATE', ['trigger'], true],
                ],
            );
        });

        it('adds what the script read and wrote with computed IDs, marked as seen at runtime', function () {
            const usages = collect([
                script('script.js.common.Loop', "getState(base + '.STATE'); setState(base + '.STATE', 1);", {
                    accesses: new Map([
                        ['hm-rpc.0.ABC.STATE', ACCESS_READ | ACCESS_WRITE],
                        ['0_userdata.0.mode', ACCESS_READ],
                        ['0_userdata.0.deleted', ACCESS_WRITE],
                    ]),
                }),
            ]);
            assert.deepEqual(usages, [
                {
                    id: 'hm-rpc.0.ABC.STATE',
                    access: ['read', 'write'],
                    where: ['common', 'Loop'],
                    objectId: 'script.js.common.Loop',
                    link: '#tab-javascript/script/script.js.common.Loop',
                    runtime: true,
                },
                {
                    id: '0_userdata.0.mode',
                    access: ['read'],
                    where: ['common', 'Loop'],
                    objectId: 'script.js.common.Loop',
                    link: '#tab-javascript/script/script.js.common.Loop',
                    runtime: true,
                },
            ]);
        });

        it('only completes the access of an ID that the source names', function () {
            const usages = collect(
                [
                    script('script.js.common.Var', "const id = '0_userdata.0.listed';\nsetState(id, 1);\non(id, cb);", {
                        accesses: new Map([['0_userdata.0.listed', ACCESS_WRITE]]),
                    }),
                ],
                { subscriptions: [{ scriptId: 'script.js.common.Var', id: '0_userdata.0.listed' }] },
            );
            assert.deepEqual(usages, [
                {
                    id: '0_userdata.0.listed',
                    access: ['trigger', 'write'],
                    where: ['common', 'Var', 'Line 1'],
                    objectId: 'script.js.common.Var',
                    link: '#tab-javascript/script/script.js.common.Var/1',
                },
            ]);
        });

        it('makes one usage of a computed ID that is subscribed and read', function () {
            const usages = collect(
                [
                    script('script.js.common.Both', 'on(ids, () => getState(ids[0]));', {
                        accesses: new Map([['hm-rpc.0.ABC.STATE', ACCESS_READ]]),
                    }),
                ],
                { subscriptions: [{ scriptId: 'script.js.common.Both', id: 'hm-rpc.0.ABC.STATE' }] },
            );
            assert.deepEqual(
                usages.map(u => [u.id, u.access, u.runtime]),
                [['hm-rpc.0.ABC.STATE', ['trigger', 'read'], true]],
            );
        });

        it('filters what was seen at runtime by ids and marks it for a disabled script', function () {
            const accesses = new Map([
                ['hm-rpc.0.ABC.STATE', ACCESS_READ],
                ['hm-rpc.0.DEF.STATE', ACCESS_READ],
            ]);
            const usages = collect([script('script.js.common.Off', '', { accesses, enabled: false })], {
                ids: ['hm-rpc.0.DEF.STATE'],
            });
            assert.deepEqual(
                usages.map(u => [u.id, u.runtime, u.active]),
                [['hm-rpc.0.DEF.STATE', true, false]],
            );
        });

        it('translates the lines', function () {
            const usages = collect([script('script.js.common.L', "getState('0_userdata.0.mode');")], { lang: 'de' });
            assert.deepEqual(usages[0].where, ['common', 'L', 'Zeile 1']);
        });
    });

    describe('StateAccessRecorder', function () {
        it('keeps every ID once with all accesses', function () {
            const recorder = new StateAccessRecorder();
            recorder.read('a.0.x');
            recorder.read('a.0.x');
            recorder.write('a.0.x');
            recorder.write('a.0.y');
            recorder.read('a.0.y');
            assert.deepEqual(
                [...recorder.ids],
                [
                    ['a.0.x', ACCESS_READ | ACCESS_WRITE],
                    ['a.0.y', ACCESS_READ | ACCESS_WRITE],
                ],
            );
        });

        it('limits the states that are only read, but not the written ones', function () {
            const recorder = new StateAccessRecorder();
            for (let i = 0; i < MAX_RUNTIME_READS; i++) {
                recorder.read(`a.0.${i}`);
            }
            assert.equal(recorder.limited, false);
            recorder.read('a.0.0');
            assert.equal(recorder.limited, false, 'a known ID needs no place');
            recorder.read('b.0.read');
            recorder.write('b.0.written');
            recorder.read('b.0.written');
            assert.equal(recorder.limited, true);
            assert.equal(recorder.ids.size, MAX_RUNTIME_READS + 1);
            assert.equal(recorder.ids.has('b.0.read'), false);
            assert.equal(recorder.ids.get('b.0.written'), ACCESS_READ | ACCESS_WRITE);
        });
    });

    describe('RuntimeAccessStore', function () {
        it('survives a restart of the script, but not a change of its source', function () {
            const store = new RuntimeAccessStore();
            const first = store.start('script.js.a', 'v1');
            assert.equal(store.start('script.js.a', 'v1'), first);
            assert.equal(store.get('script.js.a', 'v1'), first);
            // changed, but not started yet
            assert.equal(store.get('script.js.a', 'v2'), undefined);
            const second = store.start('script.js.a', 'v2');
            assert.notEqual(second, first);
            // code of the old source that still runs does not report to the new one
            first.write('a.0.x');
            assert.equal(store.get('script.js.a', 'v2').ids.size, 0);
        });

        it('forgets deleted scripts', function () {
            const store = new RuntimeAccessStore();
            store.start('script.js.a', 'v1');
            store.start('script.js.b', 'v1');
            store.keepOnly(new Set(['script.js.b']));
            assert.equal(store.get('script.js.a', 'v1'), undefined);
            assert.ok(store.get('script.js.b', 'v1'));
        });
    });

    describe('what the functions of a script note', function () {
        const noted = recorder => Object.fromEntries(recorder.ids);

        it('getState and getStateAsync', async function () {
            const { api, recorder } = makeSandbox();
            api.getState('hm-rpc.0.ABC.STATE');
            await new Promise(resolve => api.getState('hm-rpc.0.DEF.STATE', resolve));
            await api.getStateAsync('0_userdata.0.mode');
            api.getState('counter');
            assert.deepEqual(noted(recorder), {
                'hm-rpc.0.ABC.STATE': ACCESS_READ,
                'hm-rpc.0.DEF.STATE': ACCESS_READ,
                '0_userdata.0.mode': ACCESS_READ,
                'javascript.0.counter': ACCESS_READ,
            });
        });

        it('setState, setStateAsync, setStateChanged and setStateDelayed', async function () {
            const { api, recorder } = makeSandbox();
            api.setState('hm-rpc.0.ABC.STATE', 1);
            await api.setStateAsync('counter', 2);
            api.setStateChanged('0_userdata.0.mode', 3);
            await new Promise(resolve => api.setStateDelayed('alias.0.light', 4, false, 1, false, resolve));
            assert.deepEqual(noted(recorder), {
                'hm-rpc.0.ABC.STATE': ACCESS_WRITE,
                'javascript.0.counter': ACCESS_WRITE,
                '0_userdata.0.mode': ACCESS_WRITE,
                'alias.0.light': ACCESS_WRITE,
            });
        });

        it('the selector', async function () {
            const { api, recorder } = makeSandbox();
            api.$('state[id=hm-rpc.0.ABC.*]').getState();
            await api.$('state[id=0_userdata.0.mode]').getStateAsync();
            await api.$('state[id=hm-rpc.0.*.STATE]').setStateAsync(true);
            api.$('state[id=nothing.0.*]').getState();
            assert.deepEqual(noted(recorder), {
                'hm-rpc.0.ABC.STATE': ACCESS_READ | ACCESS_WRITE,
                '0_userdata.0.mode': ACCESS_READ,
                'hm-rpc.0.DEF.STATE': ACCESS_WRITE,
            });
        });

        it('reads also if the instance does not subscribe to all states', async function () {
            const { api, recorder } = makeSandbox({ subscribe: true });
            await new Promise(resolve => api.getState('hm-rpc.0.ABC.STATE', resolve));
            await new Promise(resolve => api.$('state[id=hm-rpc.0.DEF.STATE]').getState(resolve));
            assert.deepEqual(noted(recorder), {
                'hm-rpc.0.ABC.STATE': ACCESS_READ,
                'hm-rpc.0.DEF.STATE': ACCESS_READ,
            });
        });

        it('no IDs that do not exist, and nothing if only looked for', function () {
            const { api, recorder } = makeSandbox();
            api.getState('0_userdata.0.missing');
            api.setState('0_userdata.0.missing', 1);
            api.existsState('0_userdata.0.mode');
            api.getObject('0_userdata.0.mode');
            assert.deepEqual(noted(recorder), {});
        });

        it('works without a recorder (message "execute")', function () {
            const { api } = makeSandbox({}, null);
            assert.equal(api.getState('hm-rpc.0.ABC.STATE').val, 1);
            api.setState('hm-rpc.0.ABC.STATE', 2);
        });
    });

    describe('ScriptUsageCache', function () {
        it('analyzes a source only once and forgets deleted scripts', function () {
            const cache = new ScriptUsageCache();
            const first = cache.get('script.js.a', "getState('a.0.b');", 'Javascript/js');
            assert.equal(cache.get('script.js.a', "getState('a.0.b');", 'Javascript/js'), first);
            assert.notEqual(cache.get('script.js.a', "getState('a.0.c');", 'Javascript/js'), first);
            cache.keepOnly(new Set());
            assert.notEqual(cache.get('script.js.a', "getState('a.0.c');", 'Javascript/js'), first);
        });
    });
});
