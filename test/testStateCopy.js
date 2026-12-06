'use strict';

/**
 * What getState() and the event of on() hand to a script is built by copyStateForScript() from the
 * cached state. It used to parse the JSON of an array or object state into the cached state itself:
 * a script that sorted getState(id).val sorted the cache, and every later getState() returned the
 * sorted array until the instance restarted (#1758). The cache also kept the parsed array, so
 * setStateChanged() compared the JSON it writes with an array and always wrote.
 *
 * Run: npx mocha test/testStateCopy.js --exit
 */
const assert = require('node:assert').strict;
const { copyStateForScript } = require('../build/lib/tools');

/** A state as the states DB and the cache hold it: arrays and objects as JSON */
const cached = (val, extra = {}) => ({ val, ack: true, ts: 1, lc: 1, from: 'system.adapter.test.0', q: 0, ...extra });

describe('copyStateForScript (#1758)', () => {
    it('parses the JSON of an array state and leaves the cached state as it is', () => {
        const state = cached('[9,5,1,7,0]');
        const copy = copyStateForScript(state, 'array');

        assert.deepEqual(copy.val, [9, 5, 1, 7, 0]);
        assert.notEqual(copy, state);
        assert.equal(state.val, '[9,5,1,7,0]', 'the cached state was changed');
    });

    it('gives every call an array of its own: sorting one does not sort the next', () => {
        const state = cached('[9,5,1,7,0]');

        // the script of the issue
        const first = copyStateForScript(state, 'array').val;
        first.sort();
        assert.deepEqual(first, [0, 1, 5, 7, 9]);

        assert.deepEqual(copyStateForScript(state, 'array').val, [9, 5, 1, 7, 0]);
    });

    it('parses an object state', () => {
        const state = cached('{"a":{"b":1}}');
        const copy = copyStateForScript(state, 'object');
        copy.val.a.b = 2;

        assert.deepEqual(copyStateForScript(state, 'object').val, { a: { b: 1 } });
    });

    // what setStateChanged() compares the JSON it is about to write with
    it('keeps the JSON in the cache, so it still equals the same value stringified', () => {
        const state = cached('[1,2]');
        copyStateForScript(state, 'array');
        assert.equal(state.val, JSON.stringify([1, 2]));
    });

    it('copies a state of a plain type, so setting .val does not change the cache', () => {
        const state = cached(5);
        const copy = copyStateForScript(state, 'number');
        copy.val = 6;
        copy.ack = false;

        assert.equal(state.val, 5);
        assert.equal(state.ack, true);
    });

    it('keeps every attribute of the state', () => {
        const state = cached('x', { c: 'script.js.a', user: 'system.user.admin', expire: 10 });
        assert.deepEqual(copyStateForScript(state, 'string'), state);
    });

    it('does not parse the text of a string state that looks like JSON', () => {
        assert.equal(copyStateForScript(cached('[1,2]'), 'string').val, '[1,2]');
        assert.equal(copyStateForScript(cached('[1,2]'), undefined).val, '[1,2]');
    });

    it('copies a value that is an object already, instead of sharing it', () => {
        const state = cached([3, 1, 2]);
        copyStateForScript(state, 'array').val.sort();
        assert.deepEqual(state.val, [3, 1, 2]);
    });

    it('reports JSON that does not parse and keeps the text', () => {
        const errors = [];
        const copy = copyStateForScript(cached('[1,'), 'array', err => errors.push(err));
        assert.equal(copy.val, '[1,');
        assert.equal(errors.length, 1);
        assert.ok(errors[0] instanceof SyntaxError);
    });

    it('passes null and undefined through', () => {
        assert.equal(copyStateForScript(null, 'array'), null);
        assert.equal(copyStateForScript(undefined, 'array'), undefined);
    });

    it('keeps null as value', () => {
        assert.equal(copyStateForScript(cached(null), 'array').val, null);
    });
});
