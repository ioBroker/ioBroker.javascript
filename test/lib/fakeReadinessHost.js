'use strict';

const assert = require('node:assert').strict;

/** States, objects and a clock that only moves with `advance()` */
class FakeHost {
    constructor() {
        this.wall = 1_800_000_000_000;
        this.mono = 0;
        this.states = {};
        this.objects = new Set();
        this.listeners = new Map();
        this.instances = {};
        this.instanceListeners = new Map();
        this.timers = new Map();
        this.nextTimer = 1;
        this.reads = [];
        /** ID -> function that answers a read instead of the states */
        this.answers = {};
    }

    getState(id) {
        this.reads.push(id);
        return this.answers[id] ? this.answers[id]() : Promise.resolve(this.states[id]);
    }

    objectExists(id) {
        return Promise.resolve(this.objects.has(id));
    }

    watch(id, callback) {
        if (!this.listeners.has(id)) {
            this.listeners.set(id, new Set());
        }
        this.listeners.get(id).add(callback);
        return () => {
            this.listeners.get(id).delete(callback);
            if (!this.listeners.get(id).size) {
                this.listeners.delete(id);
            }
        };
    }

    getInstance(instance) {
        return this.instances[instance];
    }

    watchInstance(instance, callback) {
        if (!this.instanceListeners.has(instance)) {
            this.instanceListeners.set(instance, new Set());
        }
        this.instanceListeners.get(instance).add(callback);
        return () => {
            this.instanceListeners.get(instance).delete(callback);
            if (!this.instanceListeners.get(instance).size) {
                this.instanceListeners.delete(instance);
            }
        };
    }

    /** Changes the object of an instance as admin does */
    setInstance(instance, info) {
        this.instances[instance] = info;
        for (const callback of [...(this.instanceListeners.get(instance) || [])]) {
            callback();
        }
    }

    now() {
        return this.wall;
    }

    monotonic() {
        return this.mono;
    }

    setTimeout(callback, ms) {
        assert.ok(ms >= 0 && ms <= 0x7fffffff, `invalid delay ${ms}`);
        const id = this.nextTimer++;
        this.timers.set(id, { at: this.mono + ms, callback });
        return id;
    }

    clearTimeout(id) {
        this.timers.delete(id);
    }

    /** Writes a state as an adapter does; `age`: how long ago */
    set(id, val, { ack = true, q = 0, age = 0 } = {}) {
        this.states[id] = { val, ack, q, ts: this.wall - age, lc: 1 };
        this.objects.add(id);
        this.emit(id, this.states[id]);
    }

    emit(id, state) {
        for (const callback of [...(this.listeners.get(id) || [])]) {
            callback(state);
        }
    }

    async advance(ms) {
        const end = this.mono + ms;
        for (;;) {
            await settle();
            const next = [...this.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) {
                break;
            }
            this.timers.delete(next[0]);
            this.wall += next[1].at - this.mono;
            this.mono = next[1].at;
            next[1].callback();
        }
        this.wall += end - this.mono;
        this.mono = end;
        await settle();
    }

    get clean() {
        return !this.listeners.size && !this.instanceListeners.size && !this.timers.size;
    }
}

/** Lets the pending promises run */
async function settle() {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
    }
}

module.exports = { FakeHost, settle };
