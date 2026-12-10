const assert = require('node:assert').strict;
const { analyzeSource, collectStateUsages, patternToRegExp, ScriptUsageCache } = require('../build/lib/stateUsages');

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
                { id: 'hm-rpc.0.ABC.STATE', access: 'read', line: 1 },
                { id: '0_userdata.0.mode', access: 'write', line: 2 },
                { id: 'alias.0.light', access: 'read', line: 3 },
                { id: 'hm-rpc.0.DEF.STATE', access: 'trigger', line: 4 },
            ]);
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
                { id: 'a.0.x', access: 'trigger', line: 1 },
                { id: 'a.0.y', access: 'trigger', line: 1 },
                { id: '/^hm-rpc\\.0\\..+\\.STATE$/', pattern: true, access: 'trigger', line: 2 },
                { id: 'hm-rpc.0.*.STATE', pattern: true, access: 'trigger', line: 3 },
                { id: 'hm-rpc.0.*.STATE', pattern: true, access: 'write', line: 4 },
            ]);
        });

        it('takes no cron rule for an ID', function () {
            assert.deepEqual(analyzeSource("on('*/5 * * * *', cb); schedule('0 7 * * *', cb);"), []);
        });

        it('knows both IDs of createAlias', function () {
            assert.deepEqual(analyzeSource("createAlias('light', { read: 'a.0.r', write: 'a.0.w' });"), [
                { id: 'light', access: 'write', line: 1 },
                { id: 'a.0.r', access: 'read', line: 1 },
                { id: 'a.0.w', access: 'write', line: 1 },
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
            assert.deepEqual(usages, [{ id: 'a.0.b', access: 'read', line: 1 }]);
        });

        it('survives broken code', function () {
            assert.deepEqual(analyzeSource("setState('a.0.b', 1"), [{ id: 'a.0.b', access: 'write', line: 1 }]);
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
                    where: ['common', 'Light', 'Lines 1, 2'],
                    objectId: 'script.js.common.Light',
                    link: '#tab-javascript/script/script.js.common.Light/1',
                },
            ]);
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

        it('translates the lines', function () {
            const usages = collect([script('script.js.common.L', "getState('0_userdata.0.mode');")], { lang: 'de' });
            assert.deepEqual(usages[0].where, ['common', 'L', 'Zeile 1']);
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
