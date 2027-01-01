/**
 * Waits until the instances and states that a script needs can be used (#2568).
 *
 * One observer for both ways to wait: the start condition of a script (`common.startCondition`, checked by
 * `prepareScript()` before the first line of the script runs) and `waitForReady()` of the sandbox.
 *
 * Three things are kept apart: the instance runs (`system.adapter.<instance>.alive`), it is connected to its
 * device or service (`<instance>.info.connection`), and a state can be used (it has a value that is confirmed,
 * good, new and plausible - as far as it is asked for).
 *
 * An instance that is started by a schedule (`common.mode: 'schedule'`, e.g. `dwd.0`) runs only for some seconds and
 * is neither alive nor connected in between. Of such an instance only is asked whether it is enabled.
 *
 * The module knows nothing about the adapter: it gets the states and the clock from a {@link ReadinessHost}.
 */

/** The longest delay `setTimeout` can take; more would fire at once */
const MAX_TIMER = 0x7fffffff;

/** A state that could not be read, e.g. of an alias without its target, is read again after this time */
const READ_RETRY = 30_000;

/** An instance that must run and, if not switched off, be connected */
export interface InstanceCondition {
    /** e.g. `modbus.0` */
    instance: string;
    /** `false`: it is enough that the instance runs. Default: it must be connected, too */
    connected?: boolean;
}

/** A state that must have a usable value */
export interface StateCondition {
    /** Full ID of the state */
    id: string;
    /** The value must be confirmed (`true`) or a command (`false`) */
    ack?: boolean;
    /** The quality the value must have; 0 is good */
    q?: number;
    /** The last update (`ts`, not the last change) must not be older */
    maxAgeMs?: number;
    /** The value must be exactly this one */
    equals?: string | number | boolean;
    /** The smallest plausible value */
    min?: number;
    /** The greatest plausible value */
    max?: number;
}

export type ReadyCondition = InstanceCondition | StateCondition;

/** Why a condition is not met */
export type MissingReason =
    /** The state was not read yet */
    | 'reading'
    /** The state could not be read, e.g. no permission; `detail` is the error */
    | 'error'
    /** The instance does not run, or it is started by a schedule and is disabled */
    | 'notRunning'
    /** The instance runs, but it has no state `info.connection` that could tell whether it is connected */
    | 'noIndicator'
    | 'notConnected'
    /** The state does not exist or has no value */
    | 'noValue'
    | 'ack'
    | 'quality'
    | 'tooOld'
    /** Not the value asked for, or not in the range */
    | 'value';

export interface MissingCondition {
    condition: ReadyCondition;
    reason: MissingReason;
    detail?: string;
}

export interface ReadyOptions {
    all: ReadyCondition[];
    /** All conditions must be met without interruption for this time */
    stableMs: number;
    /** 0: no limit */
    timeoutMs: number;
}

/** What a script does when its start condition is not met in time */
export type StartConditionTimeout = 'wait' | 'fail';

/** `common.startCondition` of a script */
export interface StartCondition {
    all: ReadyCondition[];
    stableMs?: number;
    timeoutMs?: number;
    /** `wait` (default): warn once and wait on; `fail`: do not start the script */
    onTimeout?: StartConditionTimeout;
}

/** After this time a waiting script is reported if its start condition names no other time */
export const DEFAULT_START_TIMEOUT = 60_000;

/** What the object of an instance tells */
export interface InstanceInfo {
    enabled: boolean;
    /** The instance is started by a schedule and ends itself every time */
    scheduled: boolean;
}

export interface ReadinessHost {
    getState(id: string): Promise<ioBroker.State | null | undefined>;
    objectExists(id: string): Promise<boolean>;
    /** Calls back on every update of the state; returns the function that ends it */
    watch(id: string, callback: (state: ioBroker.State | null) => void): () => void;
    /** `undefined` if there is no such instance */
    getInstance(instance: string): InstanceInfo | undefined;
    /** Calls back on every change of the object of the instance; returns the function that ends it */
    watchInstance(instance: string, callback: () => void): () => void;
    /** Wall clock, comparable with the `ts` of a state */
    now(): number;
    /** Clock for durations. It must not jump when the time is set, as it is after the boot of a Raspberry Pi */
    monotonic(): number;
    setTimeout(callback: () => void, ms: number): unknown;
    clearTimeout(timer: unknown): void;
}

export function isInstanceCondition(condition: ReadyCondition): condition is InstanceCondition {
    return typeof (condition as InstanceCondition).instance === 'string';
}

function duration(value: unknown, name: string): number {
    if (value === undefined || value === null) {
        return 0;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
        throw new TypeError(`"${name}" must be a number of milliseconds, not ${JSON.stringify(value)}`);
    }
    return value;
}

function normalizeCondition(raw: unknown): ReadyCondition {
    const condition = raw as Record<string, unknown> | null;
    if (!condition || typeof condition !== 'object') {
        throw new TypeError(`Invalid condition ${JSON.stringify(raw)}`);
    }
    const { instance, id } = condition;
    if ((instance === undefined) === (id === undefined)) {
        throw new TypeError(`A condition needs either "instance" or "id": ${JSON.stringify(raw)}`);
    }
    if (instance !== undefined) {
        const name = typeof instance === 'string' ? instance.replace(/^system\.adapter\./, '') : '';
        if (!/^[^.\s*]+\.\d+$/.test(name)) {
            throw new TypeError(`Invalid instance ${JSON.stringify(instance)}, expected e.g. "modbus.0"`);
        }
        if (condition.connected !== undefined && typeof condition.connected !== 'boolean') {
            throw new TypeError(`"connected" of "${name}" must be true or false`);
        }
        return { instance: name, connected: condition.connected !== false };
    }

    if (typeof id !== 'string' || !id || id.includes('*')) {
        throw new TypeError(`Invalid state ID ${JSON.stringify(id)}`);
    }
    const result: StateCondition = { id };
    if (condition.ack !== undefined) {
        if (typeof condition.ack !== 'boolean') {
            throw new TypeError(`"ack" of "${id}" must be true or false`);
        }
        result.ack = condition.ack;
    }
    for (const name of ['q', 'min', 'max'] as const) {
        const value = condition[name];
        if (value !== undefined) {
            if (typeof value !== 'number' || !Number.isFinite(value)) {
                throw new TypeError(`"${name}" of "${id}" must be a number`);
            }
            result[name] = value;
        }
    }
    if (condition.maxAgeMs !== undefined) {
        result.maxAgeMs = duration(condition.maxAgeMs, 'maxAgeMs');
        if (!result.maxAgeMs) {
            throw new TypeError(`"maxAgeMs" of "${id}" must be greater than 0`);
        }
    }
    if (condition.equals !== undefined) {
        if (!['string', 'number', 'boolean'].includes(typeof condition.equals)) {
            throw new TypeError(`"equals" of "${id}" must be a string, a number or a boolean`);
        }
        result.equals = condition.equals as string | number | boolean;
    }
    return result;
}

/**
 * Checks the options of `waitForReady()` and of a start condition. A mistake there must not end in a script that
 * waits forever for something that cannot happen, so it is thrown.
 *
 * @param raw the options as the user gave them
 */
export function normalizeReadyOptions(raw: unknown): ReadyOptions {
    const options = raw as { all?: unknown; stableMs?: unknown; timeoutMs?: unknown } | null | undefined;
    if (!options || !Array.isArray(options.all) || !options.all.length) {
        throw new TypeError('No conditions given, expected { all: [{ instance: "modbus.0" }, { id: "..." }] }');
    }
    return {
        all: options.all.map(normalizeCondition),
        stableMs: duration(options.stableMs, 'stableMs'),
        timeoutMs: duration(options.timeoutMs, 'timeoutMs'),
    };
}

/** One missing condition in words, for the log and the error */
export function describeMissing(missing: MissingCondition): string {
    const { condition, reason, detail } = missing;
    if (isInstanceCondition(condition)) {
        const texts: Partial<Record<MissingReason, string>> = {
            reading: 'not known yet',
            notRunning: 'is not running',
            notConnected: 'is not connected',
            noIndicator: `has no state "${condition.instance}.info.connection", so it is unknown whether it is connected: use a state of the instance as condition instead`,
        };
        return `${condition.instance} ${texts[reason] || `cannot be read (${detail || reason})`}`;
    }
    const texts: Partial<Record<MissingReason, string>> = {
        reading: 'not known yet',
        noValue: 'has no value',
        ack: condition.ack ? 'is not confirmed (ack=false)' : 'is confirmed (ack=true)',
        quality: `has the quality ${detail}`,
        tooOld: `is older than ${condition.maxAgeMs} ms`,
        value: `has the value ${detail}`,
    };
    return `${condition.id} ${texts[reason] || `cannot be read (${detail || reason})`}`;
}

/** The error of `waitForReady()` when the time is over */
export class ReadyTimeoutError extends Error {
    readonly code = 'ERR_READY_TIMEOUT';
    readonly missing: MissingCondition[];

    constructor(timeoutMs: number, missing: MissingCondition[]) {
        super(
            missing.length
                ? `Not ready after ${timeoutMs} ms: ${missing.map(describeMissing).join('; ')}`
                : `Not stable after ${timeoutMs} ms`,
        );
        this.name = 'ReadyTimeoutError';
        this.missing = missing;
    }
}

/** A state as far as it is known: it may not be read yet, or reading it failed */
interface KnownState {
    state?: ioBroker.State | null;
    known: boolean;
    error?: string;
    /** Only for `info.connection`: there is no such object */
    noObject?: boolean;
}

/** `info.connection` is a boolean, or the list of the connected clients as text, or their number */
function isConnected(value: ioBroker.StateValue | undefined): boolean {
    return typeof value === 'string' ? !!value && value !== 'false' && value !== '0' : !!value;
}

/** `null` if the condition is met; `until` tells when the value gets too old */
function checkCondition(
    condition: ReadyCondition,
    states: ReadonlyMap<string, KnownState>,
    getInstance: ReadinessHost['getInstance'],
    now: number,
): { missing: Omit<MissingCondition, 'condition'> | null; until?: number } {
    if (isInstanceCondition(condition)) {
        const info = getInstance(condition.instance);
        if (info?.scheduled) {
            // "alive" and "info.connection" tell only whether it runs just now
            return { missing: info.enabled ? null : { reason: 'notRunning' } };
        }
        const alive = states.get(`system.adapter.${condition.instance}.alive`)!;
        if (!alive.known) {
            return { missing: alive.error ? { reason: 'error', detail: alive.error } : { reason: 'reading' } };
        }
        if (!alive.state?.val) {
            return { missing: { reason: 'notRunning' } };
        }
        if (condition.connected === false) {
            return { missing: null };
        }
        const connection = states.get(`${condition.instance}.info.connection`)!;
        if (!connection.known) {
            return {
                missing: connection.error ? { reason: 'error', detail: connection.error } : { reason: 'reading' },
            };
        }
        if (isConnected(connection.state?.val)) {
            return { missing: null };
        }
        return { missing: { reason: connection.noObject ? 'noIndicator' : 'notConnected' } };
    }

    const { known, error, state } = states.get(condition.id)!;
    if (!known) {
        return { missing: error ? { reason: 'error', detail: error } : { reason: 'reading' } };
    }
    // 0, false and "" are values
    if (!state || state.val === null || state.val === undefined) {
        return { missing: { reason: 'noValue' } };
    }
    if (condition.ack !== undefined && !!state.ack !== condition.ack) {
        return { missing: { reason: 'ack' } };
    }
    if (condition.q !== undefined && (state.q || 0) !== condition.q) {
        return { missing: { reason: 'quality', detail: `0x${(state.q || 0).toString(16)}` } };
    }
    if (
        (condition.equals !== undefined && state.val !== condition.equals) ||
        // written so that a text or NaN is outside of every range
        (condition.min !== undefined && !(typeof state.val === 'number' && state.val >= condition.min)) ||
        (condition.max !== undefined && !(typeof state.val === 'number' && state.val <= condition.max))
    ) {
        return { missing: { reason: 'value', detail: JSON.stringify(state.val) } };
    }
    if (condition.maxAgeMs !== undefined) {
        const until = (state.ts || 0) + condition.maxAgeMs;
        return now > until ? { missing: { reason: 'tooOld' } } : { missing: null, until };
    }
    return { missing: null };
}

export interface ReadinessCallbacks {
    /** All conditions were met long enough. Called once, nothing is called afterwards */
    onReady(): void;
    /** The time is over. Called once; the watcher goes on until it is canceled */
    onTimeout?(missing: MissingCondition[]): void;
    /** What is missing changed; also called with an empty list while the conditions must stay stable */
    onChange?(missing: MissingCondition[]): void;
}

/** Watches the conditions until all of them are met for long enough */
export class ReadinessWatcher {
    private readonly states = new Map<string, KnownState>();
    private readonly unwatch: (() => void)[] = [];
    private readonly startedAt: number;
    private stableSince: number | null = null;
    private timer: unknown = null;
    private readonly retries = new Map<string, unknown>();
    private timedOut = false;
    private done = false;
    private missing: MissingCondition[] = [];
    private lastReported = '';

    /**
     * Starts to watch. The callbacks are never called from the constructor
     *
     * @param options the normalized options
     * @param host the states and the clock
     * @param callbacks who wants to know
     */
    constructor(
        private readonly options: ReadyOptions,
        private readonly host: ReadinessHost,
        private readonly callbacks: ReadinessCallbacks,
    ) {
        this.startedAt = host.monotonic();
        for (const condition of options.all) {
            if (isInstanceCondition(condition)) {
                this.states.set(`system.adapter.${condition.instance}.alive`, { known: false });
                if (condition.connected !== false) {
                    this.states.set(`${condition.instance}.info.connection`, { known: false });
                }
            } else {
                this.states.set(condition.id, { known: false });
            }
        }
        this.missing = options.all.map(condition => ({ condition, reason: 'reading' }));

        // First subscribe, then read: nothing that happens in between is lost
        for (const id of this.states.keys()) {
            this.unwatch.push(host.watch(id, state => this.update(id, { known: true, state })));
        }
        for (const instance of new Set(options.all.filter(isInstanceCondition).map(({ instance }) => instance))) {
            this.unwatch.push(
                host.watchInstance(instance, () => {
                    if (!this.done) {
                        this.evaluate();
                    }
                }),
            );
        }
        for (const id of this.states.keys()) {
            void this.read(id);
        }
        this.schedule(Infinity);
    }

    /** What is missing now; empty while the conditions are met, but not yet for long enough */
    getMissing(): MissingCondition[] {
        return this.missing;
    }

    get timeoutMs(): number {
        return this.options.timeoutMs;
    }

    /** Ends the watching: no callback is called anymore */
    cancel(): void {
        this.done = true;
        for (const unwatch of this.unwatch.splice(0)) {
            unwatch();
        }
        if (this.timer !== null) {
            this.host.clearTimeout(this.timer);
            this.timer = null;
        }
        for (const retry of this.retries.values()) {
            this.host.clearTimeout(retry);
        }
        this.retries.clear();
    }

    private async read(id: string): Promise<void> {
        let result: KnownState;
        try {
            const state = await this.host.getState(id);
            result = { known: true, state };
            if (!state && id.endsWith('.info.connection')) {
                result.noObject = !(await this.host.objectExists(id));
            }
        } catch (err: unknown) {
            result = { known: false, error: err instanceof Error ? err.message : String(err) };
        }
        // An event that came meanwhile is newer than the answer
        if (this.done || this.states.get(id)!.known) {
            return;
        }
        if (!result.known) {
            this.retries.set(
                id,
                this.host.setTimeout(() => {
                    this.retries.delete(id);
                    if (!this.states.get(id)!.known) {
                        void this.read(id);
                    }
                }, READ_RETRY),
            );
        }
        this.update(id, result);
    }

    private update(id: string, state: KnownState): void {
        if (!this.done) {
            this.states.set(id, state);
            this.evaluate();
        }
    }

    private evaluate(): void {
        const wall = this.host.now();
        const now = this.host.monotonic();
        this.missing = [];
        /** How long the values are still new enough */
        let freshFor = Infinity;
        for (const condition of this.options.all) {
            const { missing, until } = checkCondition(
                condition,
                this.states,
                instance => this.host.getInstance(instance),
                wall,
            );
            if (missing) {
                this.missing.push({ condition, ...missing });
            } else if (until !== undefined) {
                freshFor = Math.min(freshFor, until - wall);
            }
        }

        if (this.missing.length) {
            this.stableSince = null;
        } else {
            this.stableSince ??= now;
            if (now - this.stableSince >= this.options.stableMs) {
                this.cancel();
                this.callbacks.onReady();
                return;
            }
        }

        if (!this.timedOut && this.options.timeoutMs && now - this.startedAt >= this.options.timeoutMs) {
            this.timedOut = true;
            this.callbacks.onTimeout?.(this.missing);
            // the callback may have canceled it
            if (this.done) {
                return;
            }
        }

        const report = JSON.stringify(this.missing);
        if (report !== this.lastReported) {
            this.lastReported = report;
            this.callbacks.onChange?.(this.missing);
            if (this.done) {
                return;
            }
        }
        // a value is too old only after its time is over, not at that moment
        this.schedule(freshFor + 1);
    }

    /** Looks again when the next deadline is reached, also if no state changes until then */
    private schedule(freshFor: number): void {
        const now = this.host.monotonic();
        let delay = Infinity;
        if (this.stableSince !== null) {
            delay = Math.min(this.stableSince + this.options.stableMs - now, freshFor);
        }
        if (!this.timedOut && this.options.timeoutMs) {
            delay = Math.min(delay, this.startedAt + this.options.timeoutMs - now);
        }
        // what is still valid of the other values does not matter while a condition is missing
        if (this.timer !== null) {
            this.host.clearTimeout(this.timer);
            this.timer = null;
        }
        if (delay !== Infinity) {
            this.timer = this.host.setTimeout(
                () => {
                    this.timer = null;
                    this.evaluate();
                },
                Math.min(Math.max(Math.ceil(delay), 0), MAX_TIMER),
            );
        }
    }
}
