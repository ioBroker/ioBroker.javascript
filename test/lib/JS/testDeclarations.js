/* eslint-disable no-unused-vars */
/* eslint-disable no-undef */

/*
	This file is used to test the embedded declarations in JS.
	It is NOT run in strict mode in order to test most users'
	coding style
*/

// All these method invocations should be valid
getState('id');
getState('id').ack;
getState('id').val;
getState('id').ts;

setState('id', 1);
setState('id', 1, true);
setState('id', 1, (error, id) => {
    id?.toLowerCase();
});

const selected = $('selector');
const test1 = selected.getState();
test1 && test1.val.toFixed();

schedule({ astro: 'night' }, () => {});

// TODO: Add more tests

// ===========================
// Regression tests:

// Repro from https://forum.iobroker.net/viewtopic.php?t=19990

const state1 = getState('rollo_wz_sued');
if (state1.ack) {
    let test2 = state1.val * 100;
    test2 += 100;
}

// Repro from #539
$('*').setState(1);

// Repro from #636
$('*').each(async () => {});

// Central credential store
const cameraPassword = SECRETS.CameraPassword.key;

// Repro from #1760: the instance as a number
messageTo({ instance: 0, script: 'script.js.test', message: 'topic' }, { payload: true });

// #2567: a handler may return a value, nobody uses it
on({ id: ['a', 'b'], change: 'ne' }, () => ['a']);
on('a', async () => 1);
schedule('* * * * *', () => 1);
