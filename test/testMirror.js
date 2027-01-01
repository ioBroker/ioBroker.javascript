const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert').strict;
const Mirror = require('../build/lib/mirror');

/**
 * Creating a symlink on Windows needs elevated rights or developer mode. Where that is missing the
 * symlink tests are skipped instead of failing - on CI, where the rights exist, they still run.
 */
const canCreateSymlinks = (() => {
    const probe = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-symlink-probe-'));
    try {
        fs.symlinkSync(path.join(probe, 'target'), path.join(probe, 'link'));
        return true;
    } catch {
        return false;
    } finally {
        fs.rmSync(probe, { recursive: true, force: true });
    }
})();

const itWithSymlinks = canCreateSymlinks ? it : it.skip;

/** Resolves once a changed file was taken over - see `FILE_CHANGE_DEBOUNCE_MS` */
const afterDebounce = () => new Promise(resolve => setTimeout(resolve, Mirror.FILE_CHANGE_DEBOUNCE_MS + 100));

/** How long a test waits for the change it is about before it gives up */
const WAIT_FOR_CHANGE = 6000;
/** How often the change is repeated while waiting - see `expectChangeTo` */
const REPEAT_CHANGE_EVERY = 250;

/**
 * Builds an `onFileChange` handler that waits for a change to one specific path.
 *
 * Two properties of `fs.watch` make the obvious version of these tests unreliable, both observed on
 * macOS in CI:
 *
 * It reports more than the change a test is about. There it works at directory granularity, so a
 * write that reaches the watched directory through a symlink arrives as an event for the *directory*
 * - Node then reports the directory's own name as the file name. Such an event is not wrong, it is
 * simply not the subject of the test, so everything but the expected path is ignored and `done` is
 * called once.
 *
 * And a watch takes a moment to arm, with no way to be told when it is ready. A change made straight
 * after `watchFolders` can therefore be missed entirely - the same commit produced a green and a red
 * macOS job over exactly that. The change is repeated while waiting instead of being made once.
 *
 * Waiting rather than asserting on the first event loses the "got this instead" message, so the paths
 * that did arrive are collected and reported if the expected one never does.
 *
 * @param done mocha's callback
 * @param expected the path the change is expected for
 * @param change makes the change; called repeatedly until it is noticed
 */
function expectChangeTo(done, expected, change) {
    // a set, because the change is repeated and would otherwise be listed once per attempt
    const seen = new Set();
    let finished = false;

    const finish = err => {
        if (finished) {
            return;
        }
        finished = true;
        clearInterval(repeat);
        clearTimeout(timer);
        done(err);
    };

    // the first call happens after one interval, which is safely after `watchFolders` returned
    const repeat = setInterval(change, REPEAT_CHANGE_EVERY);

    const timer = setTimeout(
        () =>
            finish(
                new Error(
                    `No change was reported for ${expected}. Reported instead: ${seen.size ? [...seen].join(', ') : '(nothing at all)'}`,
                ),
            ),
        WAIT_FOR_CHANGE,
    );

    return (_event, file) => {
        const reported = path.normalize(file);
        seen.add(reported);
        if (reported === path.normalize(expected)) {
            finish();
        }
    };
}

describe('Mirror', () => {
    describe('File system watcher', () => {
        let mirror = null;
        let watched = null;

        beforeEach(() => {
            watched = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-watched-'));

            const noop = () => {};

            mirror = new (Mirror.Mirror || Mirror)({
                diskRoot: watched,
                adapter: {
                    namespace: 'javascript.0',
                    getForeignObject: noop,
                },
            });
        });

        describe('watchFolders', () => {
            it('notifies about changes to normal files', done => {
                const script = path.join(watched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                mirror.onFileChange = expectChangeTo(done, script, () => fs.appendFileSync(script, 'some code'));

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);

            it('ignores folders like ".git" that come or change while it watches (#1685)', done => {
                const script = path.join(watched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                const reported = [];
                let count = 0;
                const onChange = expectChangeTo(
                    // the change of the script is reported after the one of the folder
                    err =>
                        setTimeout(() => {
                            if (!err) {
                                try {
                                    const hidden = reported.filter(file => path.basename(file).startsWith('.'));
                                    assert.deepEqual(hidden, [], 'reported');
                                    const folders = Object.keys(mirror.watchedFolder);
                                    assert.equal(folders.length, 1, `watched: ${folders.join(', ')}`);
                                } catch (e) {
                                    err = e;
                                }
                            }
                            done(err);
                        }, 100),
                    script,
                    () => {
                        const folder = path.join(watched, `.git${count++}`);
                        fs.mkdirSync(folder);
                        fs.writeFileSync(path.join(folder, 'index'), '');
                        fs.appendFileSync(script, 'some code');
                    },
                );
                mirror.onFileChange = (event, file) => {
                    reported.push(file);
                    onChange(event, file);
                };

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);

            itWithSymlinks('notifies about changes to symlinked files', done => {
                // Script is located in an unwatched directory...
                const unwatched = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-unwatched-'));

                const script = path.join(unwatched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                // ...but symlinked as a file from a watched directory.
                const symlink = path.join(watched, 'symlinked-script.js');
                fs.symlinkSync(script, symlink);

                mirror.onFileChange = expectChangeTo(done, symlink, () => fs.appendFileSync(script, 'some code'));

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);

            itWithSymlinks('notifies about changes to symlinked directories', done => {
                // Script is located in an unwatched directory...
                const unwatched = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-unwatched-'));

                const script = path.join(unwatched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                // ...but symlinked as a directory from a watched directory.
                const symlink = path.join(watched, 'symlinked-directory');
                fs.symlinkSync(unwatched, symlink, 'dir');

                mirror.onFileChange = expectChangeTo(done, path.join(symlink, path.basename(script)), () =>
                    fs.appendFileSync(script, 'some code'),
                );

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);

            itWithSymlinks('notifies about changes to relatively symlinked files', done => {
                // Script is located in an unwatched directory...
                const unwatched = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-unwatched-'));

                const script = path.join(unwatched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                // ...but symlinked as a file from a watched directory.
                const symlink = path.join(watched, 'symlinked-script.js');
                const relativeDirectory = path.relative(path.dirname(symlink), path.dirname(script));

                fs.symlinkSync(path.join(relativeDirectory, path.basename(script)), symlink);

                mirror.onFileChange = expectChangeTo(done, symlink, () => fs.appendFileSync(script, 'some code'));

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);

            itWithSymlinks('notifies about changes to relatively symlinked directories', done => {
                // Script is located in an unwatched directory...
                const unwatched = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-unwatched-'));

                const script = path.join(unwatched, 'script.js');
                fs.closeSync(fs.openSync(script, 'w'));

                // ...but symlinked as a directory from a watched directory.
                const symlink = path.join(watched, 'symlinked-directory');
                const relativeSymlink = path.relative(watched, unwatched);

                fs.symlinkSync(relativeSymlink, symlink, 'dir');

                mirror.onFileChange = expectChangeTo(done, path.join(symlink, path.basename(script)), () =>
                    fs.appendFileSync(script, 'some code'),
                );

                mirror.watchFolders(watched);
            }).timeout(WAIT_FOR_CHANGE + 4000);
        });
    });

    /**
     * Script folders are named by the user, and `sync()` turns those names into regular expressions
     * to find the direct children of a folder. A name like `Lampen (Flur` used to be pasted into the
     * pattern unescaped, so `new RegExp()` threw a `SyntaxError` in the middle of the recursive sync
     * and everything after the folder stayed unsynchronized. Names that stayed valid - `a|b`,
     * `[ab]` - silently matched the wrong scripts instead (#2239).
     */
    describe('A changed file keeps enabled and engine (#2396)', () => {
        /** Mirror logs its progress at every level - without this the run is unreadable */
        const silentLog = () => ({
            log: () => {},
            silly: () => {},
            debug: () => {},
            info: () => {},
            warn: () => {},
            error: () => {},
        });

        /**
         * A script as it is in the database.
         *
         * @param id full id of the script
         * @param source its source
         * @param extra the fields the file says nothing about
         */
        const script = (id, source, extra = {}) => ({
            _id: id,
            type: 'script',
            common: {
                name: id.split('.').pop(),
                source,
                engineType: 'Javascript/js',
                engine: 'system.adapter.javascript.0',
                enabled: false,
                ...extra,
            },
            native: {},
        });

        /** Everything a `Mirror` touches here, plus what it wrote */
        function adapterStub() {
            const written = {};
            const extended = {};
            return {
                written,
                extended,
                namespace: 'javascript.0',
                getObjectView: (design, _search, _params, cb) =>
                    cb(null, { rows: [] }),
                getForeignObject: (_id, cb) => cb(null, null),
                getForeignState: (_id, cb) => cb(null, { val: 0 }),
                setForeignObject: (id, obj, cb) => {
                    written[id] = obj;
                    cb && cb(null);
                },
                extendForeignObject: (id, obj, cb) => {
                    extended[id] = obj;
                    cb && cb(null);
                },
                setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
            };
        }

        let root = null;
        let mirrors = [];

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-2396-'));
            mirrors = [];
        });

        afterEach(() => {
            for (const mirror of mirrors) {
                mirror.destroy();
            }
            fs.rmSync(root, { recursive: true, force: true });
        });

        function createMirror() {
            const adapter = adapterStub();
            const mirror = new (Mirror.Mirror || Mirror)({ diskRoot: root, adapter, log: silentLog() });
            // The events are fed in by the test only. The real watchers add their own ones, at a time of their
            // choosing - on macOS the creation of the file arrived only after the test's own event.
            mirror.destroy();
            mirrors.push(mirror);
            return { mirror, adapter };
        }

        const ID = 'script.js.common.Test';

        it('keeps the cache in step when only enabled or engine changed', () => {
            const { mirror } = createMirror();
            mirror.ready = true;
            mirror.dbList = { [ID]: script(ID, 'log(1);') };
            mirror.diskList = {};

            // The admin enables the script and moves it to another instance - the source is untouched
            mirror.onObjectChange(
                ID,
                script(ID, 'log(1);', { enabled: true, engine: 'system.adapter.javascript.2' }),
            );

            assert.equal(mirror.dbList[ID].common.enabled, true, 'the cache must follow "enabled"');
            assert.equal(
                mirror.dbList[ID].common.engine,
                'system.adapter.javascript.2',
                'the cache must follow "engine"',
            );
        });

        it('writes only the source back when the file changed', async () => {
            const { mirror, adapter } = createMirror();
            mirror.ready = true;
            mirror.dbList = { [ID]: script(ID, 'log(1);', { enabled: true, engine: 'system.adapter.javascript.2' }) };
            mirror.diskList = {};

            const file = path.join(root, 'common', 'Test.js');
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, 'log(2);');

            mirror.onFileChange('change', file);
            await afterDebounce();

            assert.ok(!adapter.written[ID], 'the whole object must not be written back');
            assert.deepEqual(
                adapter.extended[ID],
                { common: { source: 'log(2);' } },
                'only the source belongs in that write',
            );
        });

        it('a stale cache can no longer disable a script or move it back', async () => {
            const { mirror, adapter } = createMirror();
            mirror.ready = true;
            // what the mirror read at start: disabled, on instance 0
            mirror.dbList = { [ID]: script(ID, 'log(1);') };
            mirror.diskList = {};

            // the admin enables it and moves it, without touching the source
            mirror.onObjectChange(
                ID,
                script(ID, 'log(1);', { enabled: true, engine: 'system.adapter.javascript.2' }),
            );

            // now the file changes, as a "git pull" into the mirror directory does it
            const file = path.join(root, 'common', 'Test.js');
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(file, '// a comment\nlog(1);');
            mirror.onFileChange('change', file);
            await afterDebounce();

            // Neither through the write itself ...
            assert.ok(!adapter.written[ID], 'no full object write');
            // ... nor in the cache the next write would use
            assert.equal(mirror.dbList[ID].common.enabled, true);
            assert.equal(mirror.dbList[ID].common.engine, 'system.adapter.javascript.2');
        });
    });

    /**
     * Editors save a file in several steps, so one save fires several watcher events. Each of them used
     * to update the script in the DB and so restart it (#2467).
     */
    describe('Only the generated code of a visual script was changed in its file (#1959)', () => {
        const ID = 'script.js.common.Visual';
        const blockly = (codeId, blocksId) =>
            `on({ id: '${codeId}' }, () => {});\n//${Buffer.from(
                encodeURIComponent(`<xml><field name="OID">${blocksId}</field></xml>`),
            ).toString('base64')}`;
        const rules = (codeId, blocksId) => `on({ id: '${codeId}' }, () => {});\n//{"triggers":[{"oid":"${blocksId}"}]}`;
        const fbd = (codeId, blocksId) => `on({ id: '${codeId}' }, () => {});\n//#fbd:{"nodes":[{"oid":"${blocksId}"}]}`;

        for (const [type, source] of [
            ['Blockly', blockly],
            ['Rules', rules],
            ['FBD', fbd],
        ]) {
            it(`is noticed in a ${type} script`, () => {
                const old = source('a.0.old', 'a.0.old');
                const check = text => Mirror.isOnlyGeneratedCodeChanged(type, old, text);
                assert.equal(check(source('a.0.new', 'a.0.old')), true, 'only the code');
                assert.equal(check(`${source('a.0.new', 'a.0.old')}\n`), true, 'with a line break at the end');
                assert.equal(check(source('a.0.new', 'a.0.new')), false, 'code and blocks');
                assert.equal(check(old), false, 'nothing');
                assert.equal(check(`${old.replace(/\n/g, '\r\n')}\r\n`), false, 'only the line breaks');
                assert.equal(check('log("text")'), false, 'no blocks any more');
            });
        }

        it('does not matter in a JavaScript', () => {
            assert.equal(Mirror.isOnlyGeneratedCodeChanged('Javascript/js', 'a();\n// end', 'b();\n// end'), false);
            assert.equal(Mirror.isOnlyGeneratedCodeChanged(undefined, 'a();\n// end', 'b();\n// end'), false);
        });

        describe('the log', () => {
            let root;
            let mirror;
            let warnings;
            let written;

            beforeEach(() => {
                root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-1959-'));
                fs.mkdirSync(path.join(root, 'common'));
                warnings = [];
                written = {};
            });

            afterEach(() => {
                mirror?.destroy();
                fs.rmSync(root, { recursive: true, force: true });
            });

            const file = () => path.join(root, 'common', 'Visual.js').replace(/\\/g, '/');

            /** Starts a mirror whose database has the script with the given source, changed long ago */
            function start(source) {
                const ts = Date.now() - 100000;
                const rows = [
                    { _id: 'script.js.common', type: 'channel', common: { name: 'common' }, native: {}, ts },
                    {
                        _id: ID,
                        type: 'script',
                        common: { name: 'Visual', source, engineType: 'Blockly', enabled: true },
                        native: {},
                        ts,
                    },
                ];
                const noop = () => {};
                mirror = new Mirror.Mirror({
                    diskRoot: root,
                    log: { log: noop, silly: noop, debug: noop, info: noop, error: noop, warn: t => warnings.push(t) },
                    adapter: {
                        namespace: 'javascript.0',
                        getObjectView: (_design, search, _params, cb) =>
                            cb(null, {
                                rows: rows.filter(r => (r.type === 'channel') === (search === 'channel')).map(value => ({ id: value._id, value })),
                            }),
                        getForeignObject: (_id, cb) => cb(null, {}),
                        getForeignState: (_id, cb) => cb(null, { val: 1 }),
                        setForeignObject: (id, obj, cb) => {
                            written[id] = obj.common.source;
                            cb?.(null);
                        },
                        extendForeignObject: (id, obj) => (written[id] = obj.common.source),
                        setForeignState: (_id, _val, _ack, cb) => cb?.(null),
                    },
                });
            }

            it('has one warning for a change at the start, and the code is taken over', () => {
                const changed = blockly('a.0.new', 'a.0.old');
                fs.writeFileSync(file(), changed);
                start(blockly('a.0.old', 'a.0.old'));
                assert.equal(written[ID], changed);
                assert.equal(warnings.length, 1, warnings.join());
                assert.ok(warnings[0].includes(ID));
            });

            it('has one warning for a change while the mirror runs, and none if the blocks changed too', async () => {
                const old = blockly('a.0.old', 'a.0.old');
                fs.writeFileSync(file(), old);
                start(old);
                mirror.destroy(); // only the events of the test
                mirror.ready = true;

                const changed = blockly('a.0.new', 'a.0.old');
                fs.writeFileSync(file(), changed);
                mirror.onFileChange('change', file());
                await afterDebounce();
                assert.equal(written[ID], changed);
                assert.equal(warnings.length, 1, warnings.join());

                const all = blockly('a.0.new', 'a.0.new');
                fs.writeFileSync(file(), all);
                mirror.onFileChange('change', file());
                await afterDebounce();
                assert.equal(written[ID], all);
                assert.equal(warnings.length, 1, warnings.join());
            });
        });
    });

    describe('One save leads to one update (#2467)', () => {
        let root = null;
        let mirror = null;
        let extended = [];
        let deleted = [];

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-2467-'));
            extended = [];
            deleted = [];
            mirror = new (Mirror.Mirror || Mirror)({
                diskRoot: root,
                adapter: {
                    namespace: 'javascript.0',
                    getObjectView: (_design, _search, _params, cb) => cb(null, { rows: [] }),
                    getForeignObject: (_id, cb) => cb(null, null),
                    getForeignState: (_id, cb) => cb(null, { val: 0 }),
                    setForeignObject: (_id, _obj, cb) => cb && cb(null),
                    extendForeignObject: (id, obj, cb) => {
                        extended.push({ id, obj });
                        cb && cb(null);
                    },
                    delForeignObject: (id, cb) => {
                        deleted.push(id);
                        cb && cb(null);
                    },
                    setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
                },
                log: { log: () => {}, silly: () => {}, debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
            });
            // the events are fed in by the test only - the real watchers would add their own ones
            mirror.destroy();
            mirror.ready = true;
            mirror.dbList = {
                'script.js.Test': {
                    _id: 'script.js.Test',
                    type: 'script',
                    common: { name: 'Test', source: 'log(1);', engineType: 'Javascript/js' },
                    native: {},
                },
            };
            mirror.diskList = {};
        });

        afterEach(() => {
            mirror.destroy();
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('takes over only the final content of several changes in a row', async () => {
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');

            // truncate + write, as many editors save
            fs.writeFileSync(file, '');
            mirror.onFileChange('change', file);
            fs.writeFileSync(file, 'log(');
            mirror.onFileChange('change', file);
            fs.writeFileSync(file, 'log(2);');
            mirror.onFileChange('change', file);

            assert.equal(extended.length, 0, 'nothing is written before the file is quiet');
            await afterDebounce();

            assert.deepEqual(extended, [{ id: 'script.js.Test', obj: { common: { source: 'log(2);' } } }]);
        });

        it('does not update an unchanged source', async () => {
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');
            fs.writeFileSync(file, 'log(1);');
            mirror.onFileChange('change', file);
            mirror.onFileChange('change', file);
            await afterDebounce();

            assert.equal(extended.length, 0);
        });

        it('deletes the script, not a pending change, when the file is gone', async () => {
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');
            fs.writeFileSync(file, 'log(2);');
            mirror.onFileChange('change', file);
            fs.unlinkSync(file);
            mirror.onFileChange('rename', file);
            await afterDebounce();

            assert.equal(extended.length, 0);
            assert.deepEqual(deleted, ['script.js.Test']);
            assert.ok(!mirror.dbList['script.js.Test']);
            assert.deepEqual(mirror.changeTimers, {});
        });

        it('takes a "rename" of a file that is still there for a change', async () => {
            // an editor that saves through a temporary file renames it over the old one
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');
            fs.writeFileSync(file, 'log(2);');
            mirror.onFileChange('rename', file);
            await afterDebounce();

            assert.deepEqual(deleted, []);
            assert.deepEqual(extended, [{ id: 'script.js.Test', obj: { common: { source: 'log(2);' } } }]);
        });

        it('keeps the script when its file is gone only for a moment', async () => {
            // an editor that moves the old version away first and writes the new one then
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');
            fs.writeFileSync(file, 'log(1);');
            fs.renameSync(file, `${file}~`);
            mirror.onFileChange('rename', file);
            fs.writeFileSync(file, 'log(2);');
            mirror.onFileChange('rename', file);
            await afterDebounce();

            assert.deepEqual(deleted, []);
            assert.deepEqual(extended, [{ id: 'script.js.Test', obj: { common: { source: 'log(2);' } } }]);
        });

        it('keeps the script when the whole mirror directory is gone', async () => {
            // an unmounted share says nothing about the scripts in it
            const file = path.join(root, 'Test.js').replace(/\\/g, '/');
            fs.rmSync(root, { recursive: true, force: true });
            mirror.onFileChange('rename', file);
            await afterDebounce();

            assert.deepEqual(deleted, []);
            assert.ok(mirror.dbList['script.js.Test']);
        });
    });

    /**
     * A file that is still being copied via SMB can already have its final size while its content is null
     * characters. The mirror used to take them over as the source of the script.
     */
    describe('Files with null characters are not taken over (#2620)', () => {
        const ID = 'script.js.Test';
        const NULLS = '\0'.repeat(50);
        let root = null;
        let mirror = null;
        let written = {};
        let extended = [];
        let deleted = [];
        let warnings = [];

        const script = (id, source, ts) => ({
            _id: id,
            type: 'script',
            common: { name: id.split('.').pop(), source, engineType: 'Javascript/js' },
            native: {},
            ts,
        });
        const fileOf = name => path.join(root, name).replace(/\\/g, '/');
        const closeWatchers = () => Object.values(mirror.watchedFolder).forEach(watcher => watcher.close());

        /** Waits until the condition is met; the assertions after it tell what is missing if it never is */
        const waitFor = async condition => {
            const end = Date.now() + WAIT_FOR_CHANGE;
            while (!condition() && Date.now() < end) {
                await new Promise(resolve => setTimeout(resolve, 50));
            }
        };

        /** @param scripts the scripts that are in the DB at the start */
        function createMirror(scripts = []) {
            mirror = new Mirror.Mirror({
                diskRoot: root,
                adapter: {
                    namespace: 'javascript.0',
                    getObjectView: (design, _search, _params, cb) =>
                        cb(null, { rows: design === 'script' ? scripts.map(value => ({ id: value._id, value })) : [] }),
                    getForeignObject: (_id, cb) => cb(null, null),
                    getForeignState: (_id, cb) => cb(null, { val: 0 }),
                    setForeignObject: (id, obj, cb) => {
                        written[id] = obj;
                        cb && cb(null);
                    },
                    extendForeignObject: (id, obj, cb) => {
                        extended.push({ id, obj });
                        cb && cb(null);
                    },
                    delForeignObject: (id, cb) => {
                        deleted.push(id);
                        cb && cb(null);
                    },
                    setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
                },
                log: {
                    log: () => {},
                    silly: () => {},
                    debug: () => {},
                    info: () => {},
                    warn: text => warnings.push(text),
                    error: () => {},
                },
            });
            // the events are fed in by the test only - the real watchers would add their own ones
            closeWatchers();
        }

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-2620-'));
            written = {};
            extended = [];
            deleted = [];
            warnings = [];
        });

        afterEach(() => {
            mirror.destroy();
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('creates the script of a new file only when its content is there', async () => {
            createMirror();
            const file = fileOf('Test.js');
            fs.writeFileSync(file, NULLS);
            mirror.onFileChange('rename', file);
            await afterDebounce();

            assert.ok(!written[ID], 'null characters must not get into the DB');
            assert.ok(!mirror.dbList[ID]);
            assert.ok(!mirror.diskList[ID]);

            // the content arrives without a further event
            fs.writeFileSync(file, 'log(1);');
            await waitFor(() => written[ID]);

            assert.ok(written[ID], 'the script must be created');
            assert.equal(written[ID].type, 'script');
            assert.equal(written[ID].common.name, 'Test');
            assert.equal(written[ID].common.engineType, 'Javascript/js');
            assert.equal(written[ID].common.source, 'log(1);');
            assert.deepEqual(mirror.nullRetries, {});
            assert.deepEqual(warnings, []);
        }).timeout(WAIT_FOR_CHANGE + 4000);

        it('keeps the source of an existing script until the new content is there', async () => {
            createMirror();
            mirror.dbList = { [ID]: script(ID, 'log(1);') };
            const file = fileOf('Test.js');
            fs.writeFileSync(file, NULLS);
            mirror.onFileChange('change', file);
            await afterDebounce();

            assert.deepEqual(extended, []);
            assert.equal(mirror.dbList[ID].common.source, 'log(1);');

            fs.writeFileSync(file, 'log(2);');
            await waitFor(() => extended.length);

            assert.deepEqual(extended, [{ id: ID, obj: { common: { source: 'log(2);' } } }]);
            assert.deepEqual(deleted, []);
        }).timeout(WAIT_FOR_CHANGE + 4000);

        it('gives up with one warning when the null characters stay', async () => {
            createMirror();
            const file = fileOf('Test.js');
            fs.writeFileSync(file, NULLS);
            mirror.onFileChange('change', file);
            await afterDebounce();

            // run the retries without waiting for them
            let retries = 0;
            while (mirror.changeTimers[file] && retries <= Mirror.NULL_RETRY_COUNT) {
                assert.deepEqual(warnings, [], 'no warning during the retries');
                clearTimeout(mirror.changeTimers[file]);
                delete mirror.changeTimers[file];
                mirror._processFileChange(file, ID);
                retries++;
            }

            assert.equal(retries, Mirror.NULL_RETRY_COUNT);
            assert.deepEqual(mirror.changeTimers, {});
            assert.equal(warnings.length, 1);
            assert.ok(warnings[0].includes(file), warnings[0]);
            assert.ok(!written[ID]);

            // a later event starts the check again
            mirror.onFileChange('change', file);
            await afterDebounce();
            assert.ok(mirror.changeTimers[file], 'the file must be read again');
            assert.equal(warnings.length, 1);
        }).timeout(WAIT_FOR_CHANGE);

        it('overwrites neither the DB nor the file at the start', async () => {
            const files = ['InDbNewer', 'InDbOlder', 'NotInDb'];
            files.forEach(name => fs.writeFileSync(fileOf(`${name}.js`), NULLS));
            createMirror([
                script('script.js.InDbNewer', 'log("db");', Date.now() + 60000),
                script('script.js.InDbOlder', 'log("db");', Date.now() - 60000),
            ]);

            for (const name of files) {
                assert.ok(!written[`script.js.${name}`], `${name} must not be written into the DB`);
                assert.equal(fs.readFileSync(fileOf(`${name}.js`)).toString(), NULLS, `${name}.js was overwritten`);
            }
            assert.equal(mirror.dbList['script.js.InDbOlder'].common.source, 'log("db");');

            // read again without an event
            files.forEach(name => fs.writeFileSync(fileOf(`${name}.js`), 'log("disk");'));
            await waitFor(() => extended.length === 2 && written['script.js.NotInDb']);

            assert.deepEqual(extended.map(({ id }) => id).sort(), ['script.js.InDbNewer', 'script.js.InDbOlder']);
            extended.forEach(({ obj }) => assert.deepEqual(obj, { common: { source: 'log("disk");' } }));
            assert.equal(written['script.js.NotInDb']?.common.source, 'log("disk");');
            assert.deepEqual(deleted, []);
        }).timeout(WAIT_FOR_CHANGE + 4000);

        it('restores a script with null characters from its intact file at the start', () => {
            const file = fileOf('Test.js');
            fs.writeFileSync(file, 'log("disk");');
            // copied files keep their time, so the file is older than the script that was made from it
            const old = new Date(Date.now() - 3600000);
            fs.utimesSync(file, old, old);
            const corrupted = script(ID, NULLS, Date.now());
            corrupted.common.enabled = true;
            createMirror([corrupted]);

            assert.equal(fs.readFileSync(file).toString(), 'log("disk");', 'the intact file was overwritten');
            assert.equal(written[ID]?.common.source, 'log("disk");');
            assert.equal(written[ID].common.enabled, true);
            assert.deepEqual(deleted, []);
            assert.deepEqual(warnings, []);
        });

        it('creates all scripts of a folder with many new files', async () => {
            createMirror();
            const names = Array.from({ length: 30 }, (_, i) => `Script${i}`);
            const sourceOf = name => `log("${name}");`;
            const folder = fileOf('folder');
            fs.mkdirSync(folder);
            // the content of every third file is not there yet
            names.forEach((name, i) =>
                fs.writeFileSync(path.join(folder, `${name}.js`), i % 3 ? sourceOf(name) : NULLS),
            );
            mirror.onFileChange('rename', folder);
            await afterDebounce();

            names
                .filter((_, i) => !(i % 3))
                .forEach(name => {
                    assert.ok(!written[`script.js.folder.${name}`], `${name} was taken over with null characters`);
                    fs.writeFileSync(path.join(folder, `${name}.js`), sourceOf(name));
                });
            await waitFor(() => names.every(name => written[`script.js.folder.${name}`]));

            assert.equal(written['script.js.folder']?.type, 'channel');
            for (const name of names) {
                const obj = written[`script.js.folder.${name}`];
                assert.ok(obj, `${name} was not created`);
                assert.equal(obj.type, 'script');
                assert.equal(obj.common.name, name);
                assert.equal(obj.common.engineType, 'Javascript/js');
                assert.equal(obj.common.source, sourceOf(name));
            }
            assert.deepEqual(deleted, []);
            assert.deepEqual(warnings, []);
        }).timeout(WAIT_FOR_CHANGE + 4000);
    });

    /**
     * One entry that could not be read ended the scan of its folder. The files after it were taken for missing and
     * overwritten with the scripts of the DB, so changes made while the adapter was stopped were lost.
     */
    describe('An entry that cannot be read does not affect the other files', () => {
        const HOUR = 3600000;
        const ID = 'script.js.folder.Script';
        let root = null;
        let mirror = null;
        let written = {};
        let errors = [];
        const fileOf = name => path.join(root, 'folder', name).replace(/\\/g, '/');
        // a junction needs no special rights on Windows; the type is ignored on the other systems
        const brokenLink = name => fs.symlinkSync(path.join(root, 'missing'), fileOf(name), 'junction');
        const script = (id, source) => ({
            _id: id,
            type: 'script',
            common: { name: id.split('.').pop(), source, engineType: 'Javascript/js', enabled: false },
            native: {},
            ts: Date.now() - HOUR,
        });

        function createMirror(scripts) {
            const channel = { _id: 'script.js.folder', type: 'channel', common: { name: 'folder' }, native: {} };
            const rows = list => ({ rows: list.map(value => ({ id: value._id, value })) });
            mirror = new Mirror.Mirror({
                diskRoot: root,
                adapter: {
                    namespace: 'javascript.0',
                    getObjectView: (design, _search, _params, cb) =>
                        cb(null, rows(design === 'script' ? scripts : [channel])),
                    getForeignObject: (_id, cb) => cb(null, {}),
                    getForeignState: (_id, cb) => cb(null, { val: Date.now() - HOUR }),
                    setForeignObject: (id, obj, cb) => {
                        written[id] = obj;
                        cb && cb(null);
                    },
                    setForeignState: () => {},
                },
                log: {
                    log: () => {},
                    silly: () => {},
                    debug: () => {},
                    info: () => {},
                    warn: () => {},
                    error: text => errors.push(text),
                },
            });
        }

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-unreadable-'));
            fs.mkdirSync(path.join(root, 'folder'));
            written = {};
            errors = [];
        });

        afterEach(() => {
            mirror.destroy();
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('takes over the changed file next to a broken link and watches the folder', () => {
            brokenLink('A_link');
            fs.writeFileSync(fileOf('Script.js'), 'log("disk");');
            createMirror([script(ID, 'log("db");')]);

            assert.equal(fs.readFileSync(fileOf('Script.js')).toString(), 'log("disk");', 'the file was overwritten');
            assert.equal(written[ID]?.common.source, 'log("disk");');
            assert.ok(mirror.watchedFolder[`${fileOf('')}/`], 'the folder is not watched');
            assert.equal(errors.length, 1);
            assert.ok(errors[0].includes('A_link'), errors[0]);
        });

        it('writes nothing through the link of a script that leads nowhere, until its source changes', () => {
            brokenLink('Script.js');
            const obj = script(ID, 'log("db");');
            createMirror([obj]);
            assert.ok(!fs.existsSync(path.join(root, 'missing')), 'written at the start');

            const calls = [];
            mirror._writeFile = id => calls.push(id);
            mirror.onObjectChange(ID, { ...obj, common: { ...obj.common, enabled: true } });
            assert.deepEqual(calls, [], 'written because the script was enabled');
            mirror.onObjectChange(ID, { ...obj, common: { ...obj.common, source: 'log("new");' } });
            assert.deepEqual(calls, [ID]);
        });

        it('leaves the files of a folder alone that cannot be listed', () => {
            fs.writeFileSync(fileOf('Script.js'), 'log("disk");');
            const readdirSync = fs.readdirSync;
            fs.readdirSync = (dir, ...args) => {
                if (path.basename(dir.toString()) === 'folder') {
                    throw new Error('EACCES: permission denied');
                }
                return readdirSync(dir, ...args);
            };
            try {
                createMirror([script(ID, 'log("db");'), script('script.js.folderOther', 'log("other");')]);
            } finally {
                fs.readdirSync = readdirSync;
            }
            assert.equal(fs.readFileSync(fileOf('Script.js')).toString(), 'log("disk");', 'the file was overwritten');
            assert.equal(fs.readFileSync(path.join(root, 'folderOther.js')).toString(), 'log("other");');
        });

        it('still creates the files that are missing', () => {
            brokenLink('A_link');
            createMirror([script(ID, 'log("db");')]);
            assert.equal(fs.readFileSync(fileOf('Script.js')).toString(), 'log("db");');
        });
    });

    describe('A newer file with the same source is not written to the database (#2638)', () => {
        const HOUR = 3600000;
        const ID = 'script.js.Script';
        let root = null;
        let mirror = null;

        function start(source) {
            const script = {
                _id: ID,
                type: 'script',
                common: { name: 'Script', source, engineType: 'Javascript/js', enabled: true },
                native: {},
                ts: Date.now() - HOUR,
            };
            const written = [];
            mirror = new Mirror.Mirror({
                diskRoot: root,
                adapter: {
                    namespace: 'javascript.0',
                    getObjectView: (design, _search, _params, cb) =>
                        cb(null, { rows: design === 'script' ? [{ id: ID, value: script }] : [] }),
                    getForeignObject: (_id, cb) => cb(null, {}),
                    getForeignState: (_id, cb) => cb(null, { val: Date.now() - HOUR }),
                    setForeignObject: (id, obj, cb) => {
                        if (id === ID) {
                            written.push(obj.common.source);
                        }
                        cb && cb(null);
                    },
                    setForeignState: () => {},
                },
                log: { log() {}, silly() {}, debug() {}, info() {}, warn() {}, error() {} },
            });
            return written;
        }

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-same-'));
            fs.writeFileSync(path.join(root, 'Script.js'), 'log("disk");');
        });

        afterEach(() => {
            mirror.destroy();
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('leaves the script alone if only the time differs', () => {
            assert.deepEqual(start('log("disk");'), []);
        });

        it('still takes over a changed source', () => {
            assert.deepEqual(start('log("db");'), ['log("disk");']);
        });
    });

    /**
     * A deleted script came as `null`, without its type, so the mirror looked for `<name>.js`: the `.ts` file
     * of a TypeScript script stayed on disk, also when the script was only renamed or moved.
     */
    describe('The file of a TypeScript script', () => {
        const ID = 'script.js.common.Test';
        let root = null;
        let mirror = null;
        let deleted = [];

        const script = (id, engineType, source = 'log(1);') => ({
            _id: id,
            type: 'script',
            common: { name: id.split('.').pop(), source, engineType, engine: 'system.adapter.javascript.0' },
            native: {},
        });
        const fileOf = (id, ext) => `${path.join(root, ...id.split('.').slice(2)).replace(/\\/g, '/')}.${ext}`;

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-ts-')).replace(/\\/g, '/');
            deleted = [];
            mirror = new (Mirror.Mirror || Mirror)({
                diskRoot: root,
                adapter: {
                    namespace: 'javascript.0',
                    getObjectView: (_design, _search, _params, cb) => cb(null, { rows: [] }),
                    getForeignObject: (_id, cb) => cb(null, null),
                    getForeignState: (_id, cb) => cb(null, { val: 0 }),
                    setForeignObject: (_id, _obj, cb) => cb && cb(null),
                    extendForeignObject: (_id, _obj, cb) => cb && cb(null),
                    delForeignObject: (id, cb) => {
                        deleted.push(id);
                        cb && cb(null);
                    },
                    setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
                },
                log: {
                    log: () => {},
                    silly: () => {},
                    debug: () => {},
                    info: () => {},
                    warn: () => {},
                    error: () => {},
                },
            });
            // the events are fed in by the test only - the real watchers would add their own ones
            mirror.destroy();
            mirror.ready = true;
            mirror.dbList = {};
            mirror.diskList = {};
        });

        afterEach(() => {
            mirror.destroy();
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('is deleted with its script', () => {
            mirror.onObjectChange(ID, script(ID, 'TypeScript/ts'));
            assert.ok(fs.existsSync(fileOf(ID, 'ts')), 'the script was written as .ts');

            mirror.onObjectChange(ID, null);

            assert.ok(!fs.existsSync(fileOf(ID, 'ts')), 'the .ts file must be gone');
        });

        it('is deleted with its script also when the mirror only knows the script', () => {
            // as after a start: the file is there, the scan of the disk did not list it
            fs.mkdirSync(path.dirname(fileOf(ID, 'ts')), { recursive: true });
            fs.writeFileSync(fileOf(ID, 'ts'), 'log(1);');
            mirror.dbList = { [ID]: script(ID, 'TypeScript/ts') };

            mirror.onObjectChange(ID, null);

            assert.ok(!fs.existsSync(fileOf(ID, 'ts')));
        });

        it('moves with its script', () => {
            const NEW_ID = 'script.js.other.Test';
            mirror.onObjectChange(ID, script(ID, 'TypeScript/ts'));

            // the editor moves a script by deleting it and creating it anew
            mirror.onObjectChange(ID, null);
            mirror.onObjectChange(NEW_ID, script(NEW_ID, 'TypeScript/ts'));

            assert.ok(!fs.existsSync(fileOf(ID, 'ts')), 'nothing may stay at the old place');
            assert.ok(fs.existsSync(fileOf(NEW_ID, 'ts')));
        });

        it('becomes a .ts file when the script becomes TypeScript', async () => {
            mirror.onObjectChange(ID, script(ID, 'Javascript/js'));
            assert.ok(fs.existsSync(fileOf(ID, 'js')));

            // e.g. a ZIP import puts a TypeScript script with the same ID and source in its place
            mirror.onObjectChange(ID, script(ID, 'TypeScript/ts'));

            assert.ok(fs.existsSync(fileOf(ID, 'ts')), 'the script must be in a .ts file');
            assert.ok(!fs.existsSync(fileOf(ID, 'js')), 'the .js file must be gone');

            // the watcher then reports the .js file as gone: that is not the deletion of the script
            mirror.onFileChange('rename', fileOf(ID, 'js'));
            await afterDebounce();

            assert.deepEqual(deleted, []);
            assert.ok(mirror.dbList[ID]);
        });

        it('becomes a .js file when the script becomes JavaScript', () => {
            mirror.onObjectChange(ID, script(ID, 'TypeScript/ts'));
            mirror.onObjectChange(ID, script(ID, 'Javascript/js'));

            assert.ok(fs.existsSync(fileOf(ID, 'js')));
            assert.ok(!fs.existsSync(fileOf(ID, 'ts')));
        });
    });

    describe('Folder names with RegExp metacharacters', () => {
        /**
         * Every metacharacter, including the ones Windows does not allow in a file name. These are
         * checked against the pattern itself, not against a directory on disk.
         */
        const METACHARACTERS = ['(', ')', '[ab]', '{1}', 'a|b', 'a*b', 'a+b', 'a?b', '^a', 'a$', 'a.b', 'a-b'];

        /** The subset that can be a directory on every platform the adapter is tested on */
        const LEGAL_ON_DISK = ['(', ')', '[ab]', '{1}', 'a+b', '^a', 'a$', 'a-b', 'Lampen (Flur', 'Skript [Test]'];

        /** Mirror logs its progress at every level - without this the run is unreadable */
        const silentLog = () => ({
            log: () => {},
            silly: () => {},
            debug: () => {},
            info: () => {},
            warn: () => {},
            error: () => {},
        });

        /** A DB channel - the object a script folder is represented by */
        const folder = id => ({ _id: id, type: 'channel', common: { name: id.split('.').pop() }, native: {} });

        /** A DB script */
        const script = (id, source) => ({
            _id: id,
            type: 'script',
            common: {
                name: id.split('.').pop(),
                source,
                engineType: 'Javascript/js',
                engine: 'system.adapter.javascript.0',
            },
            native: {},
        });

        /** Everything a `Mirror` calls on its adapter while it is constructed */
        function adapterStub(dbObjects) {
            const written = {};

            return {
                written,
                namespace: 'javascript.0',
                getObjectView: (design, _search, _params, cb) => {
                    const wanted = design === 'system' ? 'channel' : 'script';
                    cb(null, {
                        rows: Object.values(dbObjects)
                            .filter(obj => obj.type === wanted)
                            .map(obj => ({ id: obj._id, value: obj })),
                    });
                },
                getForeignObject: (_id, cb) => cb(null, null),
                getForeignState: (_id, cb) => cb(null, { val: 0 }),
                setForeignObject: (id, obj, cb) => {
                    written[id] = obj;
                    cb && cb(null);
                },
                setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
            };
        }

        let root = null;
        let mirrors = [];

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-regexp-'));
            mirrors = [];
        });

        afterEach(() => {
            // the constructor arms fs.watch on the temp directory - closing first keeps the removal
            // below from being reported as a change
            for (const mirror of mirrors) {
                Object.values(mirror.watchedFolder || {}).forEach(watcher => watcher.close());
            }
            fs.rmSync(root, { recursive: true, force: true });
        });

        /**
         * @param dbObjects the objects `scanDB()` finds
         */
        function createMirror(dbObjects) {
            const adapter = adapterStub(dbObjects);
            const mirror = new (Mirror.Mirror || Mirror)({ diskRoot: root, adapter, log: silentLog() });
            mirrors.push(mirror);
            return { mirror, written: adapter.written };
        }

        for (const name of METACHARACTERS) {
            it(`finds the children of the DB folder "${name}"`, () => {
                const folderId = `script.js.${name}`;
                const { mirror } = createMirror({ [folderId]: folder(folderId) });

                mirror.dbList = {
                    [folderId]: folder(folderId),
                    [`${folderId}.mine`]: script(`${folderId}.mine`, 'log("mine");'),
                    // a sibling whose ID an unescaped name may match by accident
                    'script.js.a': folder('script.js.a'),
                    'script.js.a.foreign': script('script.js.a.foreign', 'log("foreign");'),
                };

                const children = mirror._getObjectsInPath(folderId);

                if (children.length !== 1 || children[0] !== 'mine') {
                    throw new Error(`"${name}" selected [${children.join(', ')}] instead of [mine]`);
                }
            });
        }

        for (const name of LEGAL_ON_DISK) {
            it(`syncs the folder "${name}" from disk into the DB`, () => {
                fs.mkdirSync(path.join(root, name));
                fs.writeFileSync(path.join(root, name, 'inside.js'), 'log("inside");');

                const folderId = `script.js.${name}`;
                const { written } = createMirror({ [folderId]: folder(folderId) });

                // if the pattern threw, sync() never got as far as the file below the folder
                const scriptId = `${folderId}.inside`;
                if (!written[scriptId]) {
                    throw new Error(
                        `${scriptId} was not created in the DB. Written instead: ${Object.keys(written).join(', ') || '(nothing)'}`,
                    );
                }
                if (written[scriptId].common.source !== 'log("inside");') {
                    throw new Error(`Wrong source for ${scriptId}: ${written[scriptId].common.source}`);
                }
            });
        }

        it('does not claim the scripts of a folder it only matches by accident', () => {
            // "[ab]" as a pattern matches a single "a", so the sync of "[ab]" used to believe that
            // the script inside "a" is one of its own children
            fs.mkdirSync(path.join(root, '[ab]'));
            fs.mkdirSync(path.join(root, 'a'));
            fs.writeFileSync(path.join(root, 'a', 'other.js'), 'log("other");');

            const { written } = createMirror({
                'script.js.[ab]': folder('script.js.[ab]'),
                'script.js.a': folder('script.js.a'),
                'script.js.a.other': script('script.js.a.other', 'log("other");'),
            });

            const wrong = Object.keys(written).filter(id => id.startsWith('script.js.[ab].'));
            if (wrong.length) {
                throw new Error(`The sync of "[ab]" claimed foreign scripts: ${wrong.join(', ')}`);
            }

            // and the script of "a" is still where it was
            if (!fs.existsSync(path.join(root, 'a', 'other.js'))) {
                throw new Error('The script of the folder "a" disappeared');
            }
        });
    });

    describe('The instance that mirrors (#902)', () => {
        /**
         * The setting "Instance, that do mirroring" is an instance selector, which stores
         * "javascript.1". It was read with parseInt(), which gives NaN for that, so every choice
         * became instance 0 - and the mirror itself refused every instance but javascript.0.
         */
        describe('mirrorInstanceNumber', () => {
            const cases = [
                ['javascript.1', 1],
                ['javascript.0', 0],
                ['javascript.12', 12],
                ['system.adapter.javascript.2', 2],
                ['3', 3],
                [' javascript.1 ', 1],
                [1, 1],
                [0, 0],
                ['', 0],
                [undefined, 0],
                [null, 0],
                [-1, 0],
                [1.5, 0],
                ['javascript', 0],
            ];
            for (const [value, expected] of cases) {
                it(`reads ${JSON.stringify(value)} as ${expected}`, () => {
                    assert.equal(Mirror.mirrorInstanceNumber(value), expected);
                });
            }
        });

        let root = null;
        let mirror = null;

        beforeEach(() => {
            root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-test-instance-'));
        });

        afterEach(() => {
            Object.values(mirror?.watchedFolder || {}).forEach(watcher => watcher.close());
            mirror = null;
            fs.rmSync(root, { recursive: true, force: true });
        });

        it('lets javascript.1 sync a file into the DB', () => {
            fs.writeFileSync(path.join(root, 'fromDisk.js'), 'log("disk");');
            const written = {};
            const adapter = {
                namespace: 'javascript.1',
                getObjectView: (_design, _search, _params, cb) => cb(null, { rows: [] }),
                getForeignObject: (_id, cb) => cb(null, null),
                getForeignState: (_id, cb) => cb(null, { val: 0 }),
                setForeignObject: (id, obj, cb) => {
                    written[id] = obj;
                    cb && cb(null);
                },
                setForeignState: (_id, _val, _ack, cb) => cb && cb(null),
            };
            const silent = () => {};
            mirror = new Mirror.Mirror({
                diskRoot: root,
                adapter,
                log: { log: silent, silly: silent, debug: silent, info: silent, warn: silent, error: silent },
            });

            const script = written['script.js.fromDisk'];
            assert.ok(script, `nothing was synced, written: ${Object.keys(written).join(', ') || '(nothing)'}`);
            assert.equal(script.common.source, 'log("disk");');
            // the script runs in the instance that created it from the file
            assert.equal(script.common.engine, 'system.adapter.javascript.1');
            // and the time of the last sync is kept per instance
            assert.ok(written['system.adapter.javascript.1.lastSync'], 'no lastSync object of javascript.1');
        });
    });
});
