import {
    describeMissing,
    normalizeReadyOptions,
    type MissingCondition,
    type ReadinessCallbacks,
    type ReadinessWatcher,
    type ReadyCondition,
} from './readiness';

/** What happens if the condition of a pause is not met in time */
export type PauseTimeout = 'stayPaused' | 'resume';

/** The options of `pauseScript()` after the check */
export interface PauseOptions {
    /** The script goes on after this time */
    durationMs?: number;
    /** The script goes on when all of these conditions are met. With a duration: whatever comes first */
    until?: ReadyCondition[];
    /** The conditions must be met without interruption for this time */
    stableMs?: number;
    /** After this time without the conditions being met the pause is reported or ended, see `onTimeout` */
    timeoutMs?: number;
    onTimeout?: PauseTimeout;
    /** Shown in the editor */
    reason?: string;
}

/** A pause as it is stored: all times are absolute, so it survives a restart of the instance */
export interface ScriptPause {
    /** Every pause has another one */
    revision: string;
    since: number;
    /** Who paused the script: a script or a user */
    by?: string;
    reason?: string;
    endsAt?: number;
    until?: ReadyCondition[];
    stableMs?: number;
    timeoutAt?: number;
    onTimeout?: PauseTimeout;
    /** The time for the conditions is over, and that was reported */
    timedOut?: boolean;
}

export interface PauseResult {
    paused: boolean;
    /** The condition was met already, so there was nothing to wait for */
    alreadyMet?: boolean;
}

export interface ScriptPausesHost {
    /** Why the script cannot be paused; null if it can: it is enabled and belongs to this instance */
    whyNot(id: string): string | null;
    /** Ends the current run of the script. It stays enabled */
    stop(id: string): Promise<unknown>;
    /** Starts the script if it is still enabled */
    start(id: string): void;
    /** Stores the pauses permanently */
    save(json: string): Promise<unknown>;
    /** Reports that a pause takes longer than expected; null: not anymore */
    report(id: string, problem: string | null): void;
    watch(options: unknown, callbacks: ReadinessCallbacks): ReadinessWatcher;
    log: Pick<ioBroker.Logger, 'info' | 'warn'>;
    /** Wall clock */
    now(): number;
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(timer: unknown): void;
}

/** The clock is looked at again after this time: it may be set while a timer runs, and a timer cannot run for months */
const MAX_WAIT = 60_000;
/** What is missing is written with this delay, as several changes may come at once */
const MISSING_DELAY = 1000;

function milliseconds(value: unknown, name: string): number | undefined {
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
export function normalizePauseOptions(raw: unknown): PauseOptions {
    const options = (raw || {}) as Record<string, unknown>;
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
    const result: PauseOptions = {};
    if (durationMs !== undefined) {
        result.durationMs = durationMs;
    }
    if (hasCondition) {
        const ready = normalizeReadyOptions({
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

interface Entry {
    pause: ScriptPause;
    timer: unknown;
    watcher: ReadinessWatcher | null;
    missing: MissingCondition[];
}

/**
 * The paused scripts of this instance (#2569). A paused script stays enabled, but it does not run: whoever loads a
 * script asks `has()` first. The end of a pause starts it anew.
 */
export class ScriptPauses {
    private readonly entries = new Map<string, Entry>();
    /** Pausing and resuming one script takes several steps: one after the other */
    private readonly queues = new Map<string, Promise<unknown>>();
    private counter = 0;
    private missingTimer: unknown = null;
    private closed = false;

    constructor(private readonly host: ScriptPausesHost) {}

    has(id: string): boolean {
        return this.entries.has(id);
    }

    get(id: string): ScriptPause | undefined {
        return this.entries.get(id)?.pause;
    }

    /**
     * Pauses a script. A pause that it has already is replaced.
     *
     * @param id the ID of the script
     * @param rawOptions the options as the user gave them
     * @param by who pauses it
     */
    pause(id: string, rawOptions: unknown, by?: string): Promise<PauseResult> {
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
            const pause: ScriptPause = { revision: `${now.toString(36)}-${++this.counter}`, since: now };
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
            this.host.log.info(
                `${id}: paused${by ? ` by ${by}` : ''}${pause.reason ? ` (${pause.reason})` : ''}, local variables are lost`,
            );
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
    resume(id: string): Promise<boolean> {
        return this.exclusive(id, () => this.resumeNow(id, 'resumed'));
    }

    /**
     * Forgets the pause without starting the script: it was disabled or deleted, or it is started in another way
     *
     * @param id the ID of the script
     * @returns false if it was not paused
     */
    drop(id: string): boolean {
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
    restore(json: unknown): void {
        let stored: Record<string, ScriptPause> = {};
        if (typeof json === 'string' && json) {
            try {
                stored = JSON.parse(json) || {};
            } catch {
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
                    normalizeReadyOptions({ all: until, stableMs });
                }
                this.add(id, { revision, since, by, reason, endsAt, until, stableMs, timeoutAt, onTimeout, timedOut });
                this.host.log.info(`${id}: is still paused`);
            } catch (err: unknown) {
                this.host.log.warn(`${id}: the stored pause is invalid, the script is started: ${err as Error}`);
            }
        }
        void this.save();
    }

    /** Lets the restored pauses end from now on */
    start(): void {
        for (const [id, entry] of [...this.entries]) {
            if (!entry.watcher && entry.timer === null) {
                this.arm(id, entry);
            }
        }
    }

    /** The instance stops. The pauses stay stored */
    close(): void {
        this.closed = true;
        for (const entry of this.entries.values()) {
            this.disarm(entry);
        }
        if (this.missingTimer !== null) {
            this.host.clearTimeout(this.missingTimer);
            this.missingTimer = null;
        }
    }

    private exclusive<T>(id: string, action: () => Promise<T>): Promise<T> {
        const result = (this.queues.get(id) || Promise.resolve()).then(action);
        const settled = result
            .catch(() => {})
            .then(() => {
                if (this.queues.get(id) === settled) {
                    this.queues.delete(id);
                }
            });
        this.queues.set(id, settled);
        return result;
    }

    private check(id: string): void {
        const problem = this.host.whyNot(id);
        if (problem) {
            throw new Error(`Cannot pause "${id}": ${problem}`);
        }
    }

    /** Whether the conditions are met now. What cannot be read is not met */
    private isMet(until: ReadyCondition[]): Promise<boolean> {
        return new Promise(resolve => {
            const watcher = this.host.watch(
                { all: until },
                {
                    onReady: () => resolve(true),
                    onChange: missing => {
                        if (!missing.some(({ reason }) => reason === 'reading')) {
                            watcher.cancel();
                            resolve(false);
                        }
                    },
                },
            );
        });
    }

    private add(id: string, pause: ScriptPause): Entry {
        this.remove(id);
        const entry: Entry = { pause, timer: null, watcher: null, missing: [] };
        this.entries.set(id, entry);
        return entry;
    }

    private remove(id: string): boolean {
        const entry = this.entries.get(id);
        if (!entry) {
            return false;
        }
        this.disarm(entry);
        this.entries.delete(id);
        this.host.report(id, null);
        return true;
    }

    private disarm(entry: Entry): void {
        entry.watcher?.cancel();
        entry.watcher = null;
        if (entry.timer !== null) {
            this.host.clearTimeout(entry.timer);
            entry.timer = null;
        }
    }

    private async resumeNow(id: string, cause: string): Promise<boolean> {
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
    private finish(id: string, entry: Entry, cause: string): void {
        if (this.entries.get(id) === entry) {
            void this.resumeNow(id, cause);
        }
    }

    private arm(id: string, entry: Entry): void {
        // dropped meanwhile
        if (this.closed || this.entries.get(id) !== entry) {
            return;
        }
        const { until, stableMs, timedOut } = entry.pause;
        if (until) {
            try {
                entry.watcher = this.host.watch(
                    { all: until, stableMs },
                    {
                        onReady: () => this.finish(id, entry, 'the condition is met'),
                        onChange: missing => {
                            entry.missing = missing;
                            if (entry.pause.timedOut && missing.length) {
                                this.host.report(id, missing.map(describeMissing).join('; '));
                            }
                            this.saveMissing();
                        },
                    },
                );
            } catch (err: unknown) {
                this.finish(id, entry, `the condition is invalid: ${err as Error}`);
                return;
            }
        }
        if (timedOut) {
            this.host.report(id, 'the condition is not met');
        }
        this.tick(id, entry);
    }

    private tick(id: string, entry: Entry): void {
        const { pause } = entry;
        const now = this.host.now();
        entry.timer = null;
        if (pause.endsAt && now >= pause.endsAt) {
            this.finish(id, entry, 'the time is over');
            return;
        }
        if (pause.timeoutAt && !pause.timedOut && now >= pause.timeoutAt) {
            const text = entry.missing.map(describeMissing).join('; ') || 'the condition is not met';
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

    private saveMissing(): void {
        if (this.missingTimer === null && !this.closed) {
            this.missingTimer = this.host.setTimeout(() => {
                this.missingTimer = null;
                void this.save();
            }, MISSING_DELAY);
        }
    }

    private async save(): Promise<void> {
        const pauses: Record<string, ScriptPause & { missing?: MissingCondition[] }> = {};
        for (const [id, { pause, missing }] of this.entries) {
            pauses[id] = pause.until ? { ...pause, missing } : pause;
        }
        try {
            await this.host.save(JSON.stringify(pauses));
        } catch (err: unknown) {
            this.host.log.warn(`Cannot store the paused scripts: ${err as Error}`);
        }
    }
}
