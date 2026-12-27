"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScriptPauses = void 0;
exports.normalizePauseOptions = normalizePauseOptions;
const readiness_1 = require("./readiness");
/** The clock is looked at again after this time: it may be set while a timer runs, and a timer cannot run for months */
const MAX_WAIT = 60_000;
/** What is missing is written with this delay, as several changes may come at once */
const MISSING_DELAY = 1000;
function milliseconds(value, name) {
    if (value === undefined || value === null) {
        return undefined;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        throw new TypeError(`"${name}" must be a number of milliseconds greater than 0, not ${JSON.stringify(value)}`);
    }
    return value;
}
/**
 * Checks the options of `pauseScript()`. A mistake must not end in a script that never runs again, so it is thrown.
 *
 * @param raw the options as the user gave them
 */
function normalizePauseOptions(raw) {
    const options = (raw || {});
    const durationMs = milliseconds(options.durationMs, 'durationMs');
    const timeoutMs = milliseconds(options.timeoutMs, 'timeoutMs');
    const hasCondition = options.until !== undefined && options.until !== null;
    if (durationMs === undefined && !hasCondition) {
        throw new TypeError('A pause needs an end: "durationMs" or "until"');
    }
    if (timeoutMs !== undefined && !hasCondition) {
        throw new TypeError('"timeoutMs" is only for a pause with "until", use "durationMs"');
    }
    const { onTimeout, reason } = options;
    if (onTimeout !== undefined && onTimeout !== 'stayPaused' && onTimeout !== 'resume') {
        throw new TypeError(`"onTimeout" must be "stayPaused" or "resume", not ${JSON.stringify(onTimeout)}`);
    }
    if (reason !== undefined && reason !== null && typeof reason !== 'string') {
        throw new TypeError('"reason" must be a text');
    }
    const result = {};
    if (durationMs !== undefined) {
        result.durationMs = durationMs;
    }
    if (hasCondition) {
        const ready = (0, readiness_1.normalizeReadyOptions)({
            all: Array.isArray(options.until) ? options.until : [options.until],
            stableMs: options.stableMs,
        });
        result.until = ready.all;
        result.stableMs = ready.stableMs;
        if (timeoutMs !== undefined) {
            result.timeoutMs = timeoutMs;
            result.onTimeout = onTimeout || 'stayPaused';
        }
    }
    if (reason) {
        result.reason = reason;
    }
    return result;
}
/**
 * The paused scripts of this instance (#2569). A paused script stays enabled, but it does not run: whoever loads a
 * script asks `has()` first. The end of a pause starts it anew.
 */
class ScriptPauses {
    host;
    entries = new Map();
    /** Pausing and resuming one script takes several steps: one after the other */
    queues = new Map();
    counter = 0;
    missingTimer = null;
    closed = false;
    constructor(host) {
        this.host = host;
    }
    has(id) {
        return this.entries.has(id);
    }
    get(id) {
        return this.entries.get(id)?.pause;
    }
    /**
     * Pauses a script. A pause that it has already is replaced.
     *
     * @param id the ID of the script
     * @param rawOptions the options as the user gave them
     * @param by who pauses it
     */
    pause(id, rawOptions, by) {
        return this.exclusive(id, async () => {
            const options = normalizePauseOptions(rawOptions);
            this.check(id);
            if (options.until && (await this.isMet(options.until))) {
                // also the end of the pause that this one replaces
                await this.resumeNow(id, 'the condition of the new pause is met already');
                return { paused: false, alreadyMet: true };
            }
            // it may have been disabled meanwhile
            this.check(id);
            const now = this.host.now();
            const pause = { revision: `${now.toString(36)}-${++this.counter}`, since: now };
            if (by) {
                pause.by = by;
            }
            if (options.reason) {
                pause.reason = options.reason;
            }
            if (options.durationMs) {
                pause.endsAt = now + options.durationMs;
            }
            if (options.until) {
                pause.until = options.until;
                pause.stableMs = options.stableMs;
            }
            if (options.timeoutMs) {
                pause.timeoutAt = now + options.timeoutMs;
                pause.onTimeout = options.onTimeout;
            }
            const entry = this.add(id, pause);
            this.host.log.info(`${id}: paused${by ? ` by ${by}` : ''}${pause.reason ? ` (${pause.reason})` : ''}, local variables are lost`);
            // first stored, then stopped: if the instance ends in between, the script is still paused
            await this.save();
            await this.host.stop(id);
            this.arm(id, entry);
            return { paused: true };
        });
    }
    /**
     * Ends the pause of a script and starts it
     *
     * @param id the ID of the script
     * @returns false if it was not paused
     */
    resume(id) {
        return this.exclusive(id, () => this.resumeNow(id, 'resumed'));
    }
    /**
     * Forgets the pause without starting the script: it was disabled or deleted, or it is started in another way
     *
     * @param id the ID of the script
     * @returns false if it was not paused
     */
    drop(id) {
        if (!this.remove(id)) {
            return false;
        }
        this.host.log.info(`${id}: the pause has ended, because the script was disabled, deleted or restarted`);
        void this.save();
        return true;
    }
    /**
     * Takes over the stored pauses after a start of the instance. They count from now on, but none of them ends
     * before `start()` is called.
     *
     * @param json what was stored last
     */
    restore(json) {
        let stored = {};
        if (typeof json === 'string' && json) {
            try {
                stored = JSON.parse(json) || {};
            }
            catch {
                this.host.log.warn('Cannot read the paused scripts, all of them are started');
            }
        }
        for (const [id, raw] of Object.entries(stored)) {
            try {
                const { revision, since, by, reason, endsAt, until, stableMs, timeoutAt, onTimeout, timedOut } = raw;
                if (this.host.whyNot(id) || (!endsAt && !until)) {
                    continue;
                }
                if (endsAt && endsAt <= this.host.now()) {
                    this.host.log.info(`${id}: the pause has ended while the instance did not run`);
                    continue;
                }
                if (until) {
                    (0, readiness_1.normalizeReadyOptions)({ all: until, stableMs });
                }
                this.add(id, { revision, since, by, reason, endsAt, until, stableMs, timeoutAt, onTimeout, timedOut });
                this.host.log.info(`${id}: is still paused`);
            }
            catch (err) {
                this.host.log.warn(`${id}: the stored pause is invalid, the script is started: ${err}`);
            }
        }
        void this.save();
    }
    /** Lets the restored pauses end from now on */
    start() {
        for (const [id, entry] of [...this.entries]) {
            if (!entry.watcher && entry.timer === null) {
                this.arm(id, entry);
            }
        }
    }
    /** The instance stops. The pauses stay stored */
    close() {
        this.closed = true;
        for (const entry of this.entries.values()) {
            this.disarm(entry);
        }
        if (this.missingTimer !== null) {
            this.host.clearTimeout(this.missingTimer);
            this.missingTimer = null;
        }
    }
    exclusive(id, action) {
        const result = (this.queues.get(id) || Promise.resolve()).then(action);
        const settled = result
            .catch(() => { })
            .then(() => {
            if (this.queues.get(id) === settled) {
                this.queues.delete(id);
            }
        });
        this.queues.set(id, settled);
        return result;
    }
    check(id) {
        const problem = this.host.whyNot(id);
        if (problem) {
            throw new Error(`Cannot pause "${id}": ${problem}`);
        }
    }
    /** Whether the conditions are met now. What cannot be read is not met */
    isMet(until) {
        return new Promise(resolve => {
            const watcher = this.host.watch({ all: until }, {
                onReady: () => resolve(true),
                onChange: missing => {
                    if (!missing.some(({ reason }) => reason === 'reading')) {
                        watcher.cancel();
                        resolve(false);
                    }
                },
            });
        });
    }
    add(id, pause) {
        this.remove(id);
        const entry = { pause, timer: null, watcher: null, missing: [] };
        this.entries.set(id, entry);
        return entry;
    }
    remove(id) {
        const entry = this.entries.get(id);
        if (!entry) {
            return false;
        }
        this.disarm(entry);
        this.entries.delete(id);
        this.host.report(id, null);
        return true;
    }
    disarm(entry) {
        entry.watcher?.cancel();
        entry.watcher = null;
        if (entry.timer !== null) {
            this.host.clearTimeout(entry.timer);
            entry.timer = null;
        }
    }
    async resumeNow(id, cause) {
        if (!this.remove(id)) {
            return false;
        }
        this.host.log.info(`${id}: the pause has ended: ${cause}`);
        await this.save();
        // Paused or stopped again meanwhile? Whoever loads the script checks it
        if (!this.closed) {
            this.host.start(id);
        }
        return true;
    }
    /** Ends this pause, not one that replaced it: the timer and the condition may come at the same moment */
    finish(id, entry, cause) {
        if (this.entries.get(id) === entry) {
            void this.resumeNow(id, cause);
        }
    }
    arm(id, entry) {
        // dropped meanwhile
        if (this.closed || this.entries.get(id) !== entry) {
            return;
        }
        const { until, stableMs, timedOut } = entry.pause;
        if (until) {
            try {
                entry.watcher = this.host.watch({ all: until, stableMs }, {
                    onReady: () => this.finish(id, entry, 'the condition is met'),
                    onChange: missing => {
                        entry.missing = missing;
                        if (entry.pause.timedOut && missing.length) {
                            this.host.report(id, missing.map(readiness_1.describeMissing).join('; '));
                        }
                        this.saveMissing();
                    },
                });
            }
            catch (err) {
                this.finish(id, entry, `the condition is invalid: ${err}`);
                return;
            }
        }
        if (timedOut) {
            this.host.report(id, 'the condition is not met');
        }
        this.tick(id, entry);
    }
    tick(id, entry) {
        const { pause } = entry;
        const now = this.host.now();
        entry.timer = null;
        if (pause.endsAt && now >= pause.endsAt) {
            this.finish(id, entry, 'the time is over');
            return;
        }
        if (pause.timeoutAt && !pause.timedOut && now >= pause.timeoutAt) {
            const text = entry.missing.map(readiness_1.describeMissing).join('; ') || 'the condition is not met';
            if (pause.onTimeout === 'resume') {
                this.finish(id, entry, `the time limit is over: ${text}`);
                return;
            }
            pause.timedOut = true;
            this.host.log.warn(`${id}: is still paused, although the time limit is over: ${text}`);
            this.host.report(id, text);
            void this.save();
        }
        const next = Math.min(pause.endsAt || Infinity, (!pause.timedOut && pause.timeoutAt) || Infinity);
        if (next !== Infinity) {
            entry.timer = this.host.setTimeout(() => this.tick(id, entry), Math.min(next - now, MAX_WAIT));
        }
    }
    saveMissing() {
        if (this.missingTimer === null && !this.closed) {
            this.missingTimer = this.host.setTimeout(() => {
                this.missingTimer = null;
                void this.save();
            }, MISSING_DELAY);
        }
    }
    async save() {
        const pauses = {};
        for (const [id, { pause, missing }] of this.entries) {
            pauses[id] = pause.until ? { ...pause, missing } : pause;
        }
        try {
            await this.host.save(JSON.stringify(pauses));
        }
        catch (err) {
            this.host.log.warn(`Cannot store the paused scripts: ${err}`);
        }
    }
}
exports.ScriptPauses = ScriptPauses;
//# sourceMappingURL=scriptPauses.js.map