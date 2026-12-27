const assert = require('node:assert').strict;
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { healthFindings, scriptLink, MAX_HEALTH_FINDINGS } = require('../build/lib/health');
const { Mirror } = require('../build/lib/mirror');

/**
 * What the instance answers to `getHealth` of admin 8.4 (common.supportedMessages.health): what is wrong now. The
 * answer is built from what the instance knows; here the building is tested, main.ts only collects the input.
 */
describe('Findings for the system health of admin', () => {
    const script = (name, extra) => ({ id: `script.js.common.${name}`, name, running: false, ...extra });
    const checks = findings => findings.map(f => [f.check, f.severity, f.lens, f.subject]);

    it('reports nothing while all is well', () => {
        assert.deepEqual(healthFindings({ scripts: [] }), []);
        assert.deepEqual(healthFindings({ scripts: [script('Fine', { running: true })], mirror: null }), []);
        // a script stopped by the setState limit that was started again
        const restarted = script('Again', { running: true, problem: { kind: 'limit', limit: 1000 } });
        assert.deepEqual(healthFindings({ scripts: [restarted] }), []);
    });

    it('reports a script that still waits for its start condition as a warning (#2568)', () => {
        const findings = healthFindings({
            scripts: [script('Heating', { problem: { kind: 'waiting', detail: 'modbus.0 is not connected' } })],
        });
        assert.deepEqual(checks(findings), [['scriptNotRunning', 'warning', 'running', 'script.js.common.Heating']]);
        for (const text of Object.values(findings[0].message)) {
            assert.ok(text.includes('modbus.0 is not connected'), text);
            assert.ok(!text.includes('%s'), text);
        }
    });

    it('reports a pause whose condition was not met in time as a warning (#2569)', () => {
        const findings = healthFindings({
            scripts: [script('Garage', { problem: { kind: 'paused', detail: 'alias.0.door has the value true' } })],
        });
        assert.deepEqual(checks(findings), [['scriptNotRunning', 'warning', 'running', 'script.js.common.Garage']]);
        assert.equal(Object.keys(findings[0].message).length, 11);
        for (const text of Object.values(findings[0].message)) {
            assert.ok(text.includes('alias.0.door has the value true'), text);
            assert.ok(!text.includes('%s'), text);
        }
    });

    it('reports enabled scripts that do not run, with the reason, and links to them', () => {
        const findings = healthFindings({
            scripts: [
                script('Limit', { problem: { kind: 'limit', limit: 1000 } }),
                script('Syntax', {
                    problem: { kind: 'syntax', detail: "script.js.common.Syntax:3: SyntaxError: Unexpected token ';'" },
                }),
                script('Ts', { problem: { kind: 'compile', detail: "Cannot find name 'foo'. (foo(1);)" } }),
                // the start failed, but the script is loaded
                script('Start', {
                    running: true,
                    problem: { kind: 'start', detail: 'TypeError: x is not a function' },
                }),
                script('Engine', { problem: { kind: 'other', detail: 'Unknown engine type: Python' } }),
            ],
        });
        assert.deepEqual(
            checks(findings),
            ['Limit', 'Syntax', 'Ts', 'Start', 'Engine'].map(name => [
                'scriptNotRunning',
                'error',
                'running',
                `script.js.common.${name}`,
            ]),
        );
        const [limit, syntax, ts, start, engine] = findings;
        assert.equal(
            limit.message.en,
            'The script "Limit" was stopped because it called setState more than 1000 times a minute',
        );
        assert.equal(
            limit.message.de,
            'Das Skript "Limit" wurde gestoppt, weil es setState mehr als 1000-mal pro Minute aufgerufen hat',
        );
        assert.equal(
            syntax.message.en,
            `The script "Syntax" does not start because of a syntax error: script.js.common.Syntax:3: SyntaxError: Unexpected token ';'`,
        );
        assert.ok(
            syntax.message.fr.endsWith(" : script.js.common.Syntax:3: SyntaxError: Unexpected token ';'"),
            syntax.message.fr,
        );
        assert.ok(
            ts.message.en.endsWith("TypeScript cannot be compiled: Cannot find name 'foo'. (foo(1);)"),
            ts.message.en,
        );
        assert.ok(start.message.en.startsWith('The script "Start" broke off at its start'), start.message.en);
        assert.ok(engine.message.en.endsWith('does not run: Unknown engine type: Python'), engine.message.en);
        assert.equal(limit.link, '#tab-javascript/script/script.js.common.Limit');
        assert.equal(scriptLink('script.js.a b', 'tab-javascript-1'), '#tab-javascript-1/script/script.js.a%20b');
    });

    it('reports a global script that breaks every script instead of every script', () => {
        const findings = healthFindings({
            scripts: [
                script('A', { problem: { kind: 'syntax', detail: 'SyntaxError: Unexpected end of input' } }),
                script('B', { problem: { kind: 'compile', detail: 'Cannot find name "x"' } }),
            ],
            globalScripts: [
                {
                    id: 'script.js.global.Helpers',
                    name: 'Helpers',
                    kind: 'syntax',
                    detail: 'SyntaxError: Unexpected end of input',
                },
            ],
        });
        assert.deepEqual(checks(findings), [
            ['globalScriptError', 'error', 'running', 'script.js.global.Helpers'],
            // not a consequence of the global script
            ['scriptNotRunning', 'error', 'running', 'script.js.common.B'],
        ]);
        assert.ok(
            findings[0].message.en.startsWith('The global script "Helpers" has a syntax error, so no script can start'),
        );
        assert.equal(findings[0].link, '#tab-javascript/script/script.js.global.Helpers');

        const [compile] = healthFindings({
            scripts: [],
            globalScripts: [{ id: 'script.js.global.Ts', name: 'Ts', kind: 'compile' }],
        });
        assert.equal(
            compile.message.en,
            'The global script "Ts" cannot be compiled and is left out, so scripts that use it fail',
        );
    });

    it('reports npm modules that failed and a mirror directory that does not work, before the single scripts', () => {
        const findings = healthFindings({
            scripts: [script('Late', { problem: { kind: 'syntax' } })],
            libraries: [{ name: 'axios@99', detail: 'Error: No matching version\n    at npm' }, { name: 'left-pad' }],
            mirror: { kind: 'forbidden', path: '/opt/iobroker/iobroker-data' },
        });
        assert.deepEqual(checks(findings), [
            ['libraryInstallFailed', 'error', 'config', 'axios@99'],
            ['libraryInstallFailed', 'error', 'config', 'left-pad'],
            ['mirrorProblem', 'warning', 'config', '/opt/iobroker/iobroker-data'],
            ['scriptNotRunning', 'error', 'running', 'script.js.common.Late'],
        ]);
        // the settings of the instance: admin links there when there is no link
        assert.equal(findings[0].link, undefined);
        assert.equal(findings[2].link, undefined);
        // in one line
        assert.ok(
            findings[0].message.en.endsWith('scripts that require it fail: Error: No matching version at npm'),
            findings[0].message.en,
        );
        assert.equal(
            findings[1].message.en,
            'The npm module "left-pad" from the instance settings could not be installed, so scripts that require it fail',
        );
        assert.equal(
            findings[2].message.de,
            'Die Skripte werden nicht nach "/opt/iobroker/iobroker-data" gespiegelt, weil es ein Verzeichnis von ioBroker selbst ist',
        );
    });

    it('warns about Blockly scripts that wait NaN ms and tells about outdated functions of running scripts', () => {
        const findings = healthFindings({
            scripts: [
                script('Blockly', { running: true, nanDelay: true }),
                script('Old', { running: true, deprecated: ['request', 'email'] }),
                // what a script called is known only while it runs
                script('Stopped', { deprecated: ['pushover'] }),
            ],
        });
        assert.deepEqual(checks(findings), [
            ['blocklyNaNDelay', 'warning', 'config', 'script.js.common.Blockly'],
            ['deprecatedApi', 'info', 'tidy', 'script.js.common.Old'],
        ]);
        assert.ok(findings[0].message.en.endsWith('Open the script in the editor and save it again'));
        assert.equal(
            findings[1].message.en,
            "The script \"Old\" uses outdated functions: require('request') → httpGet() / httpPost(), email() → sendTo('email', ...)",
        );
    });

    it('gives every text in every language, cuts long errors and takes names as they are', () => {
        const findings = healthFindings({
            scripts: [
                script('50%n $& 100%s', { problem: { kind: 'limit', limit: 7 } }),
                script('Long', { problem: { kind: 'start', detail: 'x'.repeat(1000) } }),
                script('Blockly', { running: true, nanDelay: true }),
                script('Old', { running: true, deprecated: ['request'] }),
            ],
            globalScripts: [{ id: 'script.js.global.G', name: 'G', kind: 'compile' }],
            libraries: [{ name: 'lib' }],
            mirror: { kind: 'access', path: '/mnt/share' },
        });
        assert.equal(findings.length, 7);
        for (const finding of findings) {
            for (const texts of [finding.title, finding.message]) {
                assert.equal(Object.keys(texts).length, 11);
                for (const text of Object.values(texts)) {
                    assert.ok(text && !/%[sn]/.test(text.replace('50%n $& 100%s', '')), text);
                }
            }
        }
        const limit = findings.find(f => f.subject === 'script.js.common.50%n $& 100%s');
        assert.equal(
            limit.message.en,
            'The script "50%n $& 100%s" was stopped because it called setState more than 7 times a minute',
        );
        const long = findings.find(f => f.subject === 'script.js.common.Long');
        assert.ok(long.message.en.length < 300, long.message.en);
        assert.ok(long.message.en.endsWith('…'));
    });

    it(`answers with at most ${MAX_HEALTH_FINDINGS} findings, those about all scripts first`, () => {
        const scripts = [];
        for (let i = 0; i < 30; i++) {
            scripts.push(script(`S${i}`, { problem: { kind: 'compile' } }));
        }
        const findings = healthFindings({ scripts, libraries: [{ name: 'lib' }] });
        assert.equal(findings.length, MAX_HEALTH_FINDINGS);
        assert.equal(findings[0].check, 'libraryInstallFailed');
    });
});

describe('What keeps the mirror directory from working', () => {
    let root = null;

    /** A mirror without watchers and without the database: only what getProblem() looks at */
    function mirrorOf(diskRoot) {
        const mirror = Object.create(Mirror.prototype);
        mirror.diskRoot = diskRoot.replace(/\\/g, '/');
        mirror.createError = null;
        mirror.watchErrors = {};
        return mirror;
    }

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'mirror-health-'));
    });

    afterEach(() => {
        fs.rmSync(root, { recursive: true, force: true });
    });

    it('is nothing while the directory is there', async () => {
        assert.equal(await mirrorOf(root).getProblem(), null);
    });

    it('is a directory that cannot be reached, e.g. an unmounted share', async () => {
        const missing = path.join(root, 'unmounted');
        assert.deepEqual(await mirrorOf(missing).getProblem(), { kind: 'access', path: missing.replace(/\\/g, '/') });
    });

    it('is a directory that could not be created or a folder that cannot be watched', async () => {
        const mirror = mirrorOf(root);
        fs.mkdirSync(path.join(root, 'common'));
        // a folder that was deleted again does not count
        mirror.watchErrors[`${root}/gone/`] = 'Error: ENOENT';
        mirror.watchErrors[`${root}/common/`] = 'Error: EMFILE';
        assert.deepEqual(await mirror.getProblem(), {
            kind: 'watch',
            path: `${root}/common/`,
            detail: 'Error: EMFILE',
        });
        assert.deepEqual(Object.keys(mirror.watchErrors), [`${root}/common/`]);
        mirror.createError = 'Error: EACCES';
        assert.equal((await mirror.getProblem()).kind, 'create');
    });
});
