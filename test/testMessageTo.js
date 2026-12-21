/**
 * Which instance messageTo() sends a message to.
 *
 * Run: npx mocha test/testMessageTo.js --exit
 */
const assert = require('node:assert').strict;
const { sandBox } = require('../build/lib/sandbox');

describe('messageTo: the instance of the target', () => {
    /** The instances that got the message */
    function send(target) {
        const sentTo = [];
        const log = { debug: () => {}, info: () => {}, warn: () => {}, error: () => {}, silly: () => {} };
        const adapter = {
            namespace: 'javascript.0',
            instance: 0,
            log,
            config: { subscribe: false },
            sendTo: (instance, command, message) => {
                assert.equal(command, 'jsMessageBus');
                assert.deepEqual(message, { message: 'topic', script: 'script.js.B', data: 5 });
                sentTo.push(instance);
            },
            getObjectView: (_design, _search, _params, _options, callback) =>
                callback(null, {
                    rows: ['system.adapter.javascript.0', 'system.adapter.javascript.1'].map(id => ({ id })),
                }),
        };
        const context = {
            adapter,
            mods: {},
            objects: {},
            states: {},
            stateIds: [],
            errorLogFunction: log,
            scripts: {},
            messageBusHandlers: {},
            timers: {},
            timersByScript: new Map(),
            getAbsoluteDefaultDataDir: () => __dirname,
        };
        const script = { name: 'script.js.A', timeouts: new Set(), intervals: new Set(), schedules: [] };
        const sandbox = sandBox(script, script.name, false, false, context);
        sandbox.messageTo({ script: 'script.js.B', message: 'topic', ...target }, 5);
        return sentTo;
    }

    for (const instance of [1, '1', 'javascript.1', 'system.adapter.javascript.1']) {
        it(`${JSON.stringify(instance)} is javascript.1 (#1760)`, () => {
            assert.deepEqual(send({ instance }), ['javascript.1']);
        });
    }

    for (const instance of [0, '0']) {
        it(`${JSON.stringify(instance)} is javascript.0 and not "no instance"`, () => {
            assert.deepEqual(send({ instance }), ['javascript.0']);
        });
    }

    for (const instance of [undefined, null, '']) {
        it(`${JSON.stringify(instance)} is every instance`, () => {
            assert.deepEqual(send({ instance }), ['javascript.0', 'javascript.1']);
        });
    }
});
