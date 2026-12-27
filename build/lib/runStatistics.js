"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunStatistics = exports.FLUSH_INTERVAL_MS = exports.MAX_STATISTICS_DAYS = exports.DEFAULT_STATISTICS_DAYS = void 0;
exports.resolveStatisticsDays = resolveStatisticsDays;
exports.cellOf = cellOf;
exports.onlyReadable = onlyReadable;
/**
 * Counts how often the scripts of this instance run and fail, for the heatmap in the script editor (#2570).
 *
 * One run is one entry into a registered trigger: an event (state, file, object, message, log) or a schedule. Only
 * numbers per UTC hour and script are kept, no values and no payloads.
 *
 * The numbers are collected in memory and appended to one file per UTC day every 15 minutes: only what is new since
 * the last time, one line per hour. So a crash of the process costs 15 minutes at most, and nothing is rewritten.
 */
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_perf_hooks_1 = require("node:perf_hooks");
exports.DEFAULT_STATISTICS_DAYS = 30;
exports.MAX_STATISTICS_DAYS = 90;
exports.FLUSH_INTERVAL_MS = 15 * 60_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Cells of the heatmap: seven days of 24 hours */
const CELLS = 7 * 24;
const FILE_NAME = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
/**
 * The setting `statisticsDays`: 0 switches the statistics off
 *
 * @param value the value of the setting
 */
function resolveStatisticsDays(value) {
    const days = value === '' || value === null || value === undefined ? NaN : Number(value);
    return Number.isFinite(days)
        ? Math.min(Math.max(Math.round(days), 0), exports.MAX_STATISTICS_DAYS)
        : exports.DEFAULT_STATISTICS_DAYS;
}
/**
 * The cell of the heatmap a UTC hour belongs to, in the time of this host. At the end of the daylight saving time two
 * hours belong to the same cell, at its start one cell gets none.
 *
 * @param hour hours since 1970
 */
function cellOf(hour) {
    const date = new Date(hour * HOUR);
    return date.getDay() * 24 + date.getHours();
}
/**
 * Leaves out the scripts the user may not read, so that they are not even in the totals
 *
 * @param result the statistics
 * @param user who asks; undefined if the controller does not tell it
 * @param canRead checks the right to read the script. False for a deleted one: nobody knows its rights anymore, so only
 * the administrator sees it
 */
async function onlyReadable(result, user, canRead) {
    if (!user || user === 'system.user.admin') {
        return result;
    }
    const ids = Object.keys(result.scripts);
    const readable = await Promise.all(ids.map(id => canRead(id).catch(() => false)));
    return {
        ...result,
        scripts: Object.fromEntries(ids.filter((_id, i) => readable[i]).map(id => [id, result.scripts[id]])),
    };
}
function addCounts(target, source) {
    for (let i = 0; i < target.length; i++) {
        target[i] += source[i];
    }
}
/** A promise of any context: the scripts have their own `Promise` */
function isPromise(value) {
    return typeof value === 'object' && Object.prototype.toString.call(value) === '[object Promise]';
}
const dayName = (hour) => new Date(hour * HOUR).toISOString().substring(0, 10);
function isHourLine(line) {
    const { h, r, s } = (line || {});
    return (Number.isInteger(h) &&
        Number.isFinite(r) &&
        !!s &&
        typeof s === 'object' &&
        Object.values(s).every(counts => Array.isArray(counts) && counts.length === 5 && counts.every(Number.isFinite)));
}
class RunStatistics {
    options;
    now;
    /** What is not in the files yet, by the UTC hour */
    hours = new Map();
    /** Until when the recorded time is counted */
    recordedUntil = 0;
    timer = null;
    /** File accesses run one after another */
    queue = Promise.resolve();
    /** Errors that are counted already and still arrive as an unhandled rejection */
    known = new WeakSet();
    writeFailed = false;
    constructor(options) {
        this.options = options;
        this.now = options.now || Date.now;
    }
    async start() {
        this.recordedUntil = this.now();
        this.schedule();
        await this.enqueue(() => this.deleteOldFiles());
    }
    /** Writes what is left */
    async stop() {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        await this.flush();
    }
    /**
     * Deletes everything that was recorded
     *
     * @param dir the folder of the files
     */
    static async clear(dir) {
        await (0, promises_1.rm)(dir, { recursive: true, force: true });
    }
    /**
     * Calls the callback of a trigger and counts it. An exception goes on to the caller, who reports it with `error()`;
     * the rejection of an async callback is counted here and stays unhandled, so it is logged as without the statistics.
     *
     * @param name ID of the script
     * @param kind what started the callback
     * @param call calls the callback and returns its result
     */
    run(name, kind, call) {
        this.counts(name)[kind === 'schedule' ? 1 : 0]++;
        const start = node_perf_hooks_1.performance.now();
        const result = call();
        if (isPromise(result)) {
            void Promise.prototype.then.call(result, () => this.finished(name, start), (err) => {
                this.error(name);
                this.ignore(err);
                throw err;
            });
        }
        else {
            this.finished(name, start);
        }
    }
    /**
     * Counts an error of a script
     *
     * @param name ID of the script
     */
    error(name) {
        this.counts(name)[2]++;
    }
    /**
     * Counts an error that arrived as an unhandled one, if it is not counted already
     *
     * @param name ID of the script
     * @param err the error
     */
    unhandledError(name, err) {
        if (!this.known.delete(err)) {
            this.error(name);
        }
    }
    /**
     * An error that must not be counted when it arrives as an unhandled one
     *
     * @param err the error
     */
    ignore(err) {
        if (typeof err === 'object' && err) {
            this.known.add(err);
        }
    }
    /** Appends what is new to the files */
    flush() {
        return this.enqueue(async () => {
            this.addRecordedTime();
            const hours = this.hours;
            this.hours = new Map();
            const files = new Map();
            for (const hour of [...hours.keys()].sort((a, b) => a - b)) {
                const name = dayName(hour);
                files.set(name, [...(files.get(name) || []), hour]);
            }
            for (const [name, ofDay] of files) {
                const lines = ofDay.map(hour => {
                    const { recordedMs, scripts } = hours.get(hour);
                    const s = {};
                    for (const [id, counts] of scripts) {
                        s[id] = [counts[0], counts[1], counts[2], counts[3], Math.round(counts[4] * 100) / 100];
                    }
                    return JSON.stringify({ h: hour, r: recordedMs, s });
                });
                try {
                    await (0, promises_1.mkdir)(this.options.dir, { recursive: true });
                    // It begins with a new line, too: the last one may be cut off after a crash
                    await (0, promises_1.appendFile)((0, node_path_1.join)(this.options.dir, `${name}.jsonl`), `\n${lines.join('\n')}\n`);
                    this.writeFailed = false;
                }
                catch (err) {
                    // keep it for the next time
                    ofDay.forEach(hour => this.addHour(hour, hours.get(hour)));
                    if (!this.writeFailed) {
                        this.writeFailed = true;
                        this.options.warn(`Cannot save the statistics of the scripts: ${err}`);
                    }
                }
            }
        });
    }
    /**
     * What was counted, by weekday and hour in the time of this host
     *
     * @param days how many days, up to now
     */
    query(days) {
        return this.enqueue(async () => {
            const last = Math.floor(this.now() / HOUR);
            const first = last - days * 24 + 1;
            const recorded = new Array(CELLS).fill(0);
            const scripts = new Map();
            const add = (hour, recordedMs, counts) => {
                if (hour < first || hour > last) {
                    return;
                }
                const cell = cellOf(hour);
                recorded[cell] += recordedMs;
                for (const [id, count] of counts) {
                    let cells = scripts.get(id);
                    if (!cells) {
                        cells = {};
                        scripts.set(id, cells);
                    }
                    cells[cell] ||= [0, 0, 0, 0, 0];
                    addCounts(cells[cell], count);
                }
            };
            for (let day = Math.floor(first / 24); day <= Math.floor(last / 24); day++) {
                for (const line of await this.readDay(dayName(day * 24))) {
                    add(line.h, line.r, Object.entries(line.s));
                }
            }
            this.addRecordedTime();
            for (const [hour, counts] of this.hours) {
                add(hour, counts.recordedMs, counts.scripts);
            }
            return { days, recorded, scripts: Object.fromEntries(scripts) };
        });
    }
    async readDay(name) {
        let text;
        try {
            text = await (0, promises_1.readFile)((0, node_path_1.join)(this.options.dir, `${name}.jsonl`), 'utf8');
        }
        catch {
            // nothing was recorded on this day
            return [];
        }
        const lines = [];
        for (const part of text.split('\n')) {
            if (part) {
                try {
                    const line = JSON.parse(part);
                    if (isHourLine(line)) {
                        lines.push(line);
                    }
                }
                catch {
                    // cut off by a crash
                }
            }
        }
        return lines;
    }
    async deleteOldFiles() {
        const oldest = new Date(this.now() - this.options.days * DAY).toISOString().substring(0, 10);
        let files;
        try {
            files = await (0, promises_1.readdir)(this.options.dir);
        }
        catch {
            return;
        }
        for (const file of files) {
            const day = FILE_NAME.exec(file)?.[1];
            if (day && day < oldest) {
                await (0, promises_1.rm)((0, node_path_1.join)(this.options.dir, file), { force: true });
            }
        }
    }
    enqueue(task) {
        const result = this.queue.then(task);
        this.queue = result.catch(() => undefined);
        return result;
    }
    /** At the full quarter of an hour, so a line does not contain two hours without need */
    schedule() {
        this.timer = setTimeout(() => {
            this.schedule();
            void this.flush()
                .then(() => this.enqueue(() => this.deleteOldFiles()))
                .catch((err) => this.options.warn(`Statistics of the scripts: ${err}`));
        }, exports.FLUSH_INTERVAL_MS - (this.now() % exports.FLUSH_INTERVAL_MS));
        // it must not keep the process alive
        this.timer.unref?.();
    }
    hour(hour) {
        let counts = this.hours.get(hour);
        if (!counts) {
            counts = { recordedMs: 0, scripts: new Map() };
            this.hours.set(hour, counts);
        }
        return counts;
    }
    counts(name) {
        const { scripts } = this.hour(Math.floor(this.now() / HOUR));
        let counts = scripts.get(name);
        if (!counts) {
            counts = [0, 0, 0, 0, 0];
            scripts.set(name, counts);
        }
        return counts;
    }
    finished(name, start) {
        const counts = this.counts(name);
        counts[3]++;
        counts[4] += node_perf_hooks_1.performance.now() - start;
    }
    addHour(hour, added) {
        const target = this.hour(hour);
        target.recordedMs += added.recordedMs;
        for (const [id, counts] of added.scripts) {
            const known = target.scripts.get(id);
            if (known) {
                addCounts(known, counts);
            }
            else {
                target.scripts.set(id, counts);
            }
        }
    }
    /** Adds the time since the last call to the hours it belongs to */
    addRecordedTime() {
        const now = this.now();
        // A longer gap is a sleeping computer or a changed clock: nothing was recorded then
        if (now - this.recordedUntil <= 2 * exports.FLUSH_INTERVAL_MS) {
            while (this.recordedUntil < now) {
                const hour = Math.floor(this.recordedUntil / HOUR);
                const until = Math.min(now, (hour + 1) * HOUR);
                this.hour(hour).recordedMs += until - this.recordedUntil;
                this.recordedUntil = until;
            }
        }
        this.recordedUntil = now;
    }
}
exports.RunStatistics = RunStatistics;
//# sourceMappingURL=runStatistics.js.map