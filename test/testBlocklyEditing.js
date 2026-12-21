/**
 * What the user does with blocks in the editor: adding blocks from XML, creating the call of a function out of its
 * context menu and plugging blocks into each other.
 *
 * Run: mocha test/testBlocklyEditing.js --exit
 */
const assert = require('node:assert').strict;
const { join } = require('node:path');
const { createBlocklyEnvironment, runInEnvironment } = require('./blockly/env');

describe('Blockly: working with blocks in the editor', function () {
    // Loading Blockly plus the block definitions into jsdom is not instant
    this.timeout(120000);

    let env;
    let Blockly;
    let workspace;
    let addBlocksToWorkspace;

    before(() => {
        env = createBlocklyEnvironment();
        Blockly = env.Blockly;
        runInEnvironment(
            env,
            `import { addBlocksToWorkspace } from './blocklyImport';
             window.__addBlocksToWorkspace = addBlocksToWorkspace;\n`,
            join(__dirname, '..', 'src-editor', 'src', 'Components'),
        );
        addBlocksToWorkspace = env.window.__addBlocksToWorkspace;

        const container = env.window.document.createElement('div');
        env.window.document.body.appendChild(container);
        workspace = Blockly.inject(container, {
            renderer: 'thrasos',
            theme: 'classic',
            sounds: false,
            // as in the editor: without scrollbars Blockly moves all blocks back into the visible part
            move: { scrollbars: { horizontal: true, vertical: true }, drag: true, wheel: true },
        });
        env.window.scripts = { blocklyWorkspace: workspace };
    });

    beforeEach(async () => {
        workspace.clear();
        await settle();
    });

    after(() => workspace?.dispose());

    /** Waits for the renders and for the events, which Blockly fires after them */
    async function settle() {
        await Blockly.renderManagement.finishQueuedRenders();
        await new Promise(resolve => env.window.requestAnimationFrame(() => env.window.setTimeout(resolve, 0)));
    }

    function newBlock(type) {
        const block = workspace.newBlock(type);
        block.initSvg();
        block.render();
        return block;
    }

    describe('adding blocks from XML (#1933)', () => {
        // an array of jsdom is not deepEqual to one of Node.js
        const add = (blocks, keepPlace = true) =>
            Array.from(
                addBlocksToWorkspace(
                    Blockly,
                    workspace,
                    Blockly.utils.xml.textToDom(
                        `<xml xmlns="https://developers.google.com/blockly/xml">${blocks}</xml>`,
                    ),
                    keepPlace,
                ),
            );
        const debug = (x, y) => `<block type="debug" x="${x}" y="${y}"></block>`;
        const placeOf = block => {
            const { x, y } = block.getRelativeToSurfaceXY();
            return [Math.round(x), Math.round(y)];
        };

        it('puts a block to the place it names', async () => {
            newBlock('debug').moveBy(-762, 5000);
            await settle();
            assert.deepEqual(add(debug(10, 10)).map(placeOf), [[10, 10]]);
        });

        it('keeps the layout of several blocks', async () => {
            newBlock('debug').moveBy(500, 500);
            await settle();
            assert.deepEqual(add(debug(10, 10) + debug(300, 40) + debug(-50, 700)).map(placeOf), [
                [10, 10],
                [300, 40],
                [-50, 700],
            ]);
        });

        it('does not hide the blocks they were exported from', () => {
            const originals = add(debug(10, 10) + debug(300, 40));
            assert.deepEqual(add(debug(10, 10) + debug(300, 40)).map(placeOf), [
                [35, 35],
                [325, 65],
            ]);
            // and once more
            assert.deepEqual(add(debug(10, 10) + debug(300, 40)).map(placeOf), [
                [60, 60],
                [350, 90],
            ]);
            assert.deepEqual(originals.map(placeOf), [
                [10, 10],
                [300, 40],
            ]);
        });

        /** Every block is below the one before */
        function assertStacked(blocks, count) {
            assert.equal(blocks.length, count);
            for (let i = 1; i < blocks.length; i++) {
                assert.ok(placeOf(blocks[i])[1] > placeOf(blocks[i - 1])[1], JSON.stringify(blocks.map(placeOf)));
            }
        }

        it('stacks blocks without a place below the others, e.g. a single exported block', async () => {
            const existing = newBlock('debug');
            existing.moveBy(40, 300);
            await settle();
            const blocks = add('<block type="debug"></block><block type="debug"></block>');
            assertStacked([existing, ...blocks], 3);
        });

        it('stacks blocks that are all at the same place, as an AI writes them', async () => {
            const existing = newBlock('debug');
            await settle();
            assertStacked([existing, ...add(debug(0, 0) + debug(0, 0) + debug(0, 0))], 4);
        });

        it('stacks the blocks of the AI chat, whatever place they name', async () => {
            const existing = newBlock('debug');
            existing.moveBy(10, 10);
            await settle();
            assertStacked([existing, ...add(debug(10, 10), false)], 2);
        });

        it('adds nothing for an empty XML', () => {
            assert.deepEqual(add(''), []);
        });
    });

    describe('"Create call" in the context menu of a function (#1635)', () => {
        const calls = {
            procedures_defreturn: 'procedures_callreturn',
            procedures_defnoreturn: 'procedures_callnoreturn',
            procedures_defcustomreturn: 'procedures_callcustomreturn',
            procedures_defcustomnoreturn: 'procedures_callcustomnoreturn',
        };

        for (const [definition, call] of Object.entries(calls)) {
            it(`${definition} creates ${call} with the name and the parameters`, async () => {
                const [block] = addBlocksToWorkspace(
                    Blockly,
                    workspace,
                    Blockly.utils.xml.textToDom(
                        `<xml xmlns="https://developers.google.com/blockly/xml"><block type="${definition}" x="0" y="0">` +
                            '<mutation><arg name="first"></arg><arg name="second"></arg></mutation>' +
                            '<field name="NAME">myFunction</field></block></xml>',
                    ),
                    true,
                );
                await settle();

                const options = [];
                block.customContextMenu(options);
                const option = options.find(o => o.text.includes('myFunction'));
                assert.ok(option, JSON.stringify(options.map(o => o.text)));
                option.callback();
                await settle();

                const created = workspace.getAllBlocks().filter(b => b.type === call);
                assert.equal(created.length, 1);
                assert.equal(created[0].getProcedureCall(), 'myFunction');
                assert.ok(created[0].getInput('ARG0') && created[0].getInput('ARG1'), 'an input per parameter');

                // and it survives saving and loading
                const xml = Blockly.Xml.domToText(Blockly.Xml.workspaceToDom(workspace));
                workspace.clear();
                Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), workspace);
                const loaded = workspace.getAllBlocks().filter(b => b.type === call);
                assert.equal(loaded.length, 1);
                assert.equal(loaded[0].getProcedureCall(), 'myFunction');
            });
        }

        it('copies a call with its name and parameters', async () => {
            const [block] = addBlocksToWorkspace(
                Blockly,
                workspace,
                Blockly.utils.xml.textToDom(
                    '<xml xmlns="https://developers.google.com/blockly/xml">' +
                        '<block type="procedures_defcustomreturn" x="0" y="0"><mutation><arg name="first"></arg></mutation>' +
                        '<field name="NAME">myFunction</field></block>' +
                        '<block type="procedures_callcustomreturn" x="0" y="200"><mutation name="myFunction">' +
                        '<arg name="first"></arg></mutation></block></xml>',
                ),
                true,
            ).slice(-1);
            await settle();
            const copy = Blockly.clipboard.paste(block.toCopyData(), workspace);
            await settle();
            assert.equal(copy.type, 'procedures_callcustomreturn');
            assert.equal(copy.getProcedureCall(), 'myFunction');
            assert.ok(copy.getInput('ARG0'));
        });
    });

    it('"convert to date/time" fits into a math block, as it gives a number (#1957)', () => {
        const date = newBlock('convert_to_date');
        const math = newBlock('math_arithmetic');
        const input = math.getInput('A').connection;
        assert.ok(workspace.connectionChecker.canConnect(date.outputConnection, input, false));
        input.connect(date.outputConnection);
        assert.equal(date.getParent(), math);
    });
});
