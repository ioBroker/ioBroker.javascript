/**
 * Regression net for the Blockly code generation.
 *
 * Every registered block is turned into JavaScript and compared against a committed snapshot. The
 * point is not to assert that the generated code is *good* - it is to notice when it *changes*.
 * That is what makes the migration to blockly@13 / TypeScript verifiable: each step must leave
 * these files untouched, and any diff is the precise list of blocks whose output moved.
 *
 * Regenerate deliberately with `npm run test:blockly:update` and review the diff.
 */
const assert = require('node:assert').strict;
const { join } = require('node:path');
const { existsSync, readdirSync } = require('node:fs');
const { pathToFileURL } = require('node:url');
const {
    createBlocklyEnvironment,
    installMultilineField,
    BLOCKLY_DIR,
    MODULES_DIR,
    BLOCK_ORDER,
} = require('./blockly/env');
const { buildSnapshots, readSnapshots, PLUGIN_BLOCKS } = require('./blockly/snapshot');
const { buildCorpus } = require('./blockly/corpus');

/**
 * One snapshot per block source file, plus the hand-written fixtures. Listed explicitly so that a
 * new source file has to be added here consciously - the "covers every group" test enforces it.
 */
const EXPECTED_GROUPS = [
    'action',
    'convert',
    'core',
    'fixtures',
    'logic',
    'number',
    'object',
    'procedures',
    'sendto',
    'switch',
    'system',
    'text',
    'time',
    'timeout',
    'trigger',
    'unknown',
];

describe('Blockly code generation', function () {
    // Loading Blockly plus ~9900 lines of block definitions into jsdom is not instant
    this.timeout(120000);

    let env;
    let generated;
    let stored;

    before(() => {
        env = createBlocklyEnvironment();
        installMultilineField(env);
        generated = buildSnapshots(env);
        stored = readSnapshots();
    });

    it('loads Blockly and all ioBroker blocks', () => {
        assert.ok(env.Blockly.VERSION, 'Blockly did not expose a version');
        assert.ok(
            Object.keys(env.Blockly.Blocks).length > 150,
            `only ${Object.keys(env.Blockly.Blocks).length} blocks registered`,
        );
        assert.deepEqual(
            // Array.from: the value comes from the jsdom realm, so its prototype is not our Array
            Array.from(env.Blockly.CustomBlocks),
            ['System', 'Action', 'Sendto', 'Time', 'Convert', 'Trigger', 'Timeouts', 'Object'],
            'the ioBroker toolbox categories changed',
        );
    });

    it('has every block source where order.json says it is', () => {
        // A file converted to TypeScript must be removed from public/ and flipped to "module" in
        // the same step. Getting that half right would silently drop or double-register its blocks.
        const problems = [];
        for (const entry of BLOCK_ORDER) {
            const legacy = join(BLOCKLY_DIR, 'own', `${entry.id}.js`);
            const converted = join(MODULES_DIR, `${entry.id}.ts`);
            const expected = entry.source === 'module' ? converted : legacy;
            const forbidden = entry.source === 'module' ? legacy : converted;

            if (!existsSync(expected)) {
                problems.push(`${entry.id}: marked "${entry.source}" but ${expected} is missing`);
            }
            if (existsSync(forbidden)) {
                problems.push(`${entry.id}: marked "${entry.source}" but ${forbidden} still exists`);
            }
        }

        const listed = new Set(BLOCK_ORDER.map(entry => entry.id));
        for (const file of readdirSync(join(BLOCKLY_DIR, 'own')).filter(name => name.endsWith('.js'))) {
            if (!listed.has(file.replace(/\.js$/, ''))) {
                problems.push(`${file} is not listed in order.json and would never be loaded`);
            }
        }

        assert.deepEqual(problems, []);
    });

    it('still offers the API the editor uses', () => {
        // The snapshots only cover code generation. These are the entry points `BlocklyEditor.tsx`
        // and `blockly-plugins/index.ts` call at runtime - a Blockly upgrade that drops one of them
        // would break the editor without moving a single snapshot.
        const required = [
            'INPUT_VALUE',
            'OUTPUT_VALUE',
            'Events.CREATE',
            'Events.UI',
            'Events.VIEWPORT_CHANGE',
            'Themes.Classic',
            'Xml.appendDomToWorkspace',
            'Xml.blockToDom',
            'Xml.deleteNext',
            'Xml.domToPrettyText',
            'Xml.domToText',
            'Xml.domToWorkspace',
            'Xml.workspaceToDom',
            'utils.xml.textToDom',
            'dialog.setPrompt',
            'getSelected',
            'inject',
            'svgResize',
            'thrasos',
            'common.createBlockDefinitionsFromJsonArray',
            'fieldRegistry.register',
            'serialization',
            'JavaScript.workspaceToCode',
            'JavaScript.forBlock',
            // added by the ioBroker blocks, not by Blockly
            'Procedures.flyoutCategoryNew',
            'FieldOID',
            'FieldCRON',
            'FieldScript',
        ];

        const missing = required.filter(
            path => path.split('.').reduce((obj, key) => (obj == null ? obj : obj[key]), env.Blockly) === undefined,
        );
        assert.deepEqual(missing, [], 'the editor uses these, but Blockly no longer provides them');
    });

    it('builds the same global from the ES modules as from the UMD build', async () => {
        // The editor imports the ES modules and copies the namespace onto `window.Blockly`
        // (blockly-plugins/bridge.ts), while this harness loads the UMD build into jsdom. If the
        // two ever produced a different surface, every test above would still pass while the real
        // editor broke - so compare them directly.
        const packageDir = pathToFileURL(join(__dirname, '..', 'src-editor', 'node_modules', 'blockly')).href;
        const core = await import(`${packageDir}/blockly.mjs`);
        const { javascriptGenerator } = await import(`${packageDir}/javascript.mjs`);

        assert.equal(
            Object.isExtensible(core),
            false,
            'the module namespace became extensible - bridge.ts could then assign directly instead of copying',
        );

        const fromModules = { ...core, JavaScript: javascriptGenerator };

        const missing = env.coreKeys.filter(
            key =>
                !(key in fromModules) &&
                // internal to the UMD wrapper, and the block library, which nothing reads off the
                // global - in ESM it is imported for its side effect instead
                !['__namespace__', 'libraryBlocks'].includes(key),
        );
        assert.deepEqual(missing, [], 'the UMD global has members the ES module copy does not');
    });

    it('generates code for every block without errors', () => {
        assert.deepEqual(generated.failures, [], 'blocks failed to generate');
    });

    it('saves and reloads every block without errors', () => {
        // The code generation snapshots cannot see a broken save: the editor saves with
        // `workspaceToCode` PLUS `Xml.workspaceToDom` (the workspace XML travels as a base64
        // comment behind the code), and a block whose serialization throws suppresses the save
        // button without any visible error. The timer blocks' pseudo variable models broke
        // exactly there under Blockly 13 (#2349). So: save every block the way the editor does,
        // load the saved XML again, and insist on the same code.
        const failures = [];
        for (const entry of buildCorpus(env)) {
            if (
                entry.group !== 'fixtures' &&
                (PLUGIN_BLOCKS.has(entry.type) || !env.Blockly.JavaScript.forBlock[entry.type])
            ) {
                continue; // not loaded by this harness, or mutator/UI-only - see snapshot.js
            }
            try {
                const saved = env.save(entry.xml);
                const reloaded = env.save(saved.xml);
                if (reloaded.code !== saved.code) {
                    failures.push(`${entry.type}: reloading its saved XML changed the code`);
                }
            } catch (e) {
                failures.push(`${entry.type}: ${e.message}`);
            }
        }
        assert.deepEqual(failures, [], 'blocks failed to save the way the editor does');
    });

    it('has golden files committed', () => {
        assert.ok(
            Object.keys(stored).length > 0,
            'no golden files found - run "npm run test:blockly:update" once and commit test/blockly/golden/',
        );
    });

    it('produces the same code twice', () => {
        // Catches generator state leaking between workspaces, which would make the snapshots
        // depend on the order the blocks happen to be generated in.
        const second = buildSnapshots(env);
        assert.deepEqual(second.snapshots, generated.snapshots, 'generating twice gave different results');
    });

    it('covers every group', () => {
        assert.deepEqual(
            Object.keys(generated.snapshots).sort(),
            Object.keys(stored).sort(),
            'a block source file was added or removed - run "npm run test:blockly:update"',
        );
        assert.deepEqual(
            Object.keys(generated.snapshots).sort(),
            EXPECTED_GROUPS.slice().sort(),
            'a group is not listed in EXPECTED_GROUPS, so its snapshot would never be compared',
        );
    });

    describe('inline comment value block', () => {
        function generatedValue(comment, value = '42') {
            const workspace = new env.Blockly.Workspace();
            const wrapper = workspace.newBlock('comment_inline');
            const child = workspace.newBlock('math_number');
            wrapper.setFieldValue(comment, 'COMMENT');
            child.setFieldValue(value, 'NUM');
            wrapper.getInput('VALUE').connection.connect(child.outputConnection);

            try {
                const result = env.Blockly.JavaScript.blockToCode(wrapper);
                return Array.isArray(result) ? result[0] : result;
            } finally {
                workspace.dispose();
            }
        }

        it('uses a multiline comment field', () => {
            const workspace = new env.Blockly.Workspace();
            try {
                const wrapper = workspace.newBlock('comment_inline');
                assert.ok(wrapper.getField('COMMENT') instanceof env.Blockly.FieldMultilineInput);
            } finally {
                workspace.dispose();
            }
        });

        it('preserves trigger warnings through inline comment wrappers', () => {
            for (const type of ['get_value', 'get_value_var', 'get_object']) {
                const workspace = new env.Blockly.Workspace();
                try {
                    const trigger = workspace.newBlock('on_ext');
                    trigger.updateShape_();
                    const wrapper = workspace.newBlock('comment_inline');
                    const value = workspace.newBlock(type);
                    const warnings = [];
                    value.setWarningText = text => warnings.push(text);
                    wrapper.getInput('VALUE').connection.connect(value.outputConnection);
                    trigger.getInput('OID0').connection.connect(wrapper.outputConnection);
                    value.onchange();
                    assert.ok(warnings.at(-1), `${type} should warn when wrapped under a trigger`);
                } finally {
                    workspace.dispose();
                }
            }
        });

        it('passes through the connected value', () => {
            const code = generatedValue('example');
            assert.equal(new Function(`return ${code};`)(), 42);
        });

        it('keeps comment delimiters and newlines from breaking generated JavaScript', () => {
            const code = generatedValue('first */ second\nnext\r\nlast');
            assert.equal(code, '(/* first * / second\nnext\r\nlast */ 42)');
            assert.equal(new Function(`return ${code};`)(), 42);
        });
    });

    describe('statement comment wrapper', () => {
        it('emits its comment before the wrapped statement sequence and preserves execution', () => {
            const workspace = new env.Blockly.Workspace();
            const before = workspace.newBlock('debug');
            const wrapper = workspace.newBlock('comment_statement');
            const first = workspace.newBlock('debug');
            const second = workspace.newBlock('debug');
            const after = workspace.newBlock('debug');
            const statements = [before, first, second, after];
            const values = statements.map(() => workspace.newBlock('math_number'));
            wrapper.setFieldValue('first line\nsecond line', 'COMMENT');
            statements.forEach((statement, index) => {
                statement.setFieldValue('info', 'Severity');
                values[index].setFieldValue(String(index), 'NUM');
                statement.getInput('TEXT').connection.connect(values[index].outputConnection);
            });
            before.nextConnection.connect(wrapper.previousConnection);
            wrapper.getInput('STACK').connection.connect(first.previousConnection);
            first.nextConnection.connect(second.previousConnection);
            wrapper.nextConnection.connect(after.previousConnection);
            env.window.scripts = { blocklyWorkspace: workspace };

            try {
                const code = env.Blockly.JavaScript.workspaceToCode(workspace);
                assert.ok(code.indexOf('// first line') < code.indexOf('console.info(1)'));
                assert.ok(
                    code.includes('// second line\nconsole.info(1);'),
                    'wrapped statements should not be indented',
                );
                assert.equal((code.match(/console\.info/g) || []).length, 4);

                const calls = [];
                new Function('console', code)({ info: value => calls.push(value) });
                assert.deepEqual(calls, [0, 1, 2, 3]);
            } finally {
                workspace.dispose();
            }
        });
    });

    describe('custom function parameters', () => {
        /**
         * Builds a custom "JavaScript function" and adds parameters through the mutator, the way a
         * user does it - not by loading finished XML.
         *
         * @param {string} defType the definition block to build
         * @param {string[]} argNames the parameter names
         * @param {boolean} rename whether the parameter field is edited (which is what creates the
         *   variable); leaving it alone is what a dragged-in parameter with its default name does
         */
        function composeWithParams(defType, argNames, rename) {
            const Blockly = env.Blockly;
            const ws = new Blockly.Workspace();
            env.window.scripts = { blocklyWorkspace: ws };
            const def = ws.newBlock(defType);
            def.setFieldValue('myFunc', 'NAME');

            const miniOptions = new Blockly.Options({});
            miniOptions.parentWorkspace = ws;
            const mini = new Blockly.Workspace(miniOptions);
            const container = mini.newBlock('procedures_mutatorcontainer');
            let connection = container.getInput('STACK').connection;
            for (const name of argNames) {
                const arg = mini.newBlock('procedures_mutatorarg');
                if (rename) {
                    arg.setFieldValue(name, 'NAME');
                }
                connection.connect(arg.previousConnection);
                connection = arg.nextConnection;
            }
            def.compose(container);
            return { ws, mini, def };
        }

        for (const defType of ['procedures_defcustomnoreturn', 'procedures_defcustomreturn']) {
            it(`${defType}: every parameter gets a variable, named or not`, () => {
                // A parameter left at its default name has no variable yet - the validator of the
                // mutator argument skips creating one while the block sits in the mutator's flyout.
                // A null model used to reach `argumentVarModels_` and then threw in `updateParams_`,
                // in the `onchange` of every call block and in `mutationToDom`, which is what makes
                // a script unsavable.
                const { ws, mini, def } = composeWithParams(defType, ['x', 'y'], false);
                try {
                    assert.deepEqual([...def.arguments_], ['x', 'x'], 'both parameters keep the default name');
                    assert.ok(
                        [...def.getVarModels()].every(model => model),
                        'a parameter without a variable left a null model behind',
                    );
                    assert.deepEqual(
                        [...def.getVarModels()].map(model => model.getName()),
                        [...def.arguments_],
                        'the variable models must match the argument names, or Blockly builds a second definition',
                    );
                    // This is the call that used to kill saving
                    assert.ok(def.mutationToDom(), 'the block must be serializable');
                } finally {
                    ws.dispose();
                    mini.dispose();
                }
            });

            it(`${defType}: a named parameter keeps its variable`, () => {
                const { ws, mini, def } = composeWithParams(defType, ['first', 'second'], true);
                try {
                    assert.deepEqual([...def.arguments_], ['first', 'second']);
                    assert.deepEqual(
                        [...def.getVarModels()].map(model => model.getName()),
                        ['first', 'second'],
                    );
                } finally {
                    ws.dispose();
                    mini.dispose();
                }
            });
        }
    });

    describe('matches the committed snapshot', () => {
        // One test per source file, so a failure names the file that has to be looked at
        for (const group of EXPECTED_GROUPS) {
            it(group, () => {
                assert.equal(
                    generated.snapshots[group],
                    stored[group],
                    `generated code for "${group}" changed - review the diff and run "npm run test:blockly:update" if intended`,
                );
            });
        }
    });
});
