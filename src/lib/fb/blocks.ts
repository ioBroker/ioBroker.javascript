/**
 * The blocks of the library that remember something, and the conversions of the generated code.
 *
 * Pure code without Node or the DOM: fb-runtime hands them to the generated code, and the editor
 * runs the same classes for the preview of a block - so the two never tell different stories.
 */

import { parseTime } from './time';

// ---- conversions

export function toBool(value: unknown): boolean {
    if (typeof value === 'string') {
        const text = value.trim().toLowerCase();
        return text === 'true' || text === 'on' || text === '1' || text === 'yes';
    }
    return !!value;
}

export function toNum(value: unknown): number {
    if (typeof value === 'boolean') {
        return value ? 1 : 0;
    }
    const number = typeof value === 'number' ? value : parseFloat(String(value));
    return Number.isFinite(number) ? number : NaN;
}

/** A division that gives 0 instead of Infinity or NaN for a divisor of 0 */
export function div(a: number, b: number): number {
    return b ? a / b : 0;
}

/** AVG: the arithmetic mean of the values that are numbers, 0 without one */
export function avg(...values: unknown[]): number {
    const numbers = values.map(toNum).filter(Number.isFinite);
    return numbers.length ? numbers.reduce((sum, value) => sum + value, 0) / numbers.length : 0;
}

/**
 * PLAUS: minimum, maximum and mean of the plausible values - those that are less than `delta` away
 * from at least one other value. Without a plausible value all of them count and `err` is true.
 * A `delta` of 0 or below takes all values. Values that are no numbers are left out.
 */
export function plaus(delta: unknown, values: unknown[]): { min: number; max: number; avg: number; err: boolean } {
    const numbers = values.map(toNum).filter(Number.isFinite);
    const limit = toNum(delta);
    let valid = numbers;
    let err = false;
    if (limit > 0) {
        valid = numbers.filter((a, i) => numbers.some((b, j) => i !== j && Math.abs(a - b) < limit));
        if (!valid.length) {
            valid = numbers;
            err = true;
        }
    }
    if (!valid.length) {
        return { min: 0, max: 0, avg: 0, err: true };
    }
    return { min: Math.min(...valid), max: Math.max(...valid), avg: avg(...valid), err };
}

/** MUX: the value number `k` of `values`, counted from 0 - the first one below 0, the last one beyond */
export function mux(k: number, ...values: unknown[]): unknown {
    const index = Math.round(toNum(k));
    return values[Number.isFinite(index) ? Math.max(0, Math.min(values.length - 1, index)) : 0];
}

/**
 * The points of CHARCURVE that are numbers, in the order of X. Two points with the same X keep the
 * order they were given in - they make a step.
 */
export function curvePoints(xs: unknown[], ys: unknown[]): { x: number; y: number }[] {
    const points: { x: number; y: number }[] = [];
    for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
        const x = toNum(xs[i]);
        const y = toNum(ys[i]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
            points.push({ x, y });
        }
    }
    // a stable sort, so a step stays as it was entered
    return points.sort((a, b) => a.x - b.x);
}

/**
 * CHARCURVE: the value of the characteristic curve through the points `xs[i]`/`ys[i]` at `input` -
 * on the straight line between the two points around it. Before the first point and beyond the last
 * one it stays at their Y, so the outer points set the limits. The order of the points does not
 * matter. Without a valid point, or for an input that is no number, it gives 0.
 */
export function charCurve(input: unknown, xs: unknown[], ys: unknown[]): number {
    const x = toNum(input);
    const points = curvePoints(xs, ys);
    if (!points.length || !Number.isFinite(x)) {
        return 0;
    }
    if (x <= points[0].x) {
        return points[0].y;
    }
    const last = points[points.length - 1];
    if (x >= last.x) {
        return last.y;
    }
    for (let i = 1; i < points.length; i++) {
        const b = points[i];
        // the point before is at or left of x, so b.x - a.x is never 0 here
        if (x < b.x) {
            const a = points[i - 1];
            return a.y + ((x - a.x) * (b.y - a.y)) / (b.x - a.x);
        }
    }
    return last.y;
}

/** A number of TO_REAL: a decimal comma counts as a point, what is no number gives 0 */
export function toReal(value: unknown): number {
    const number = toNum(typeof value === 'string' ? value.replace(',', '.') : value);
    return Number.isNaN(number) ? 0 : number;
}

/** A whole number of TO_INT: rounded, as REAL_TO_INT of IEC does */
export function toInt(value: unknown): number {
    return Math.round(toReal(value));
}

/** A time of TO_TIME: a number is ms, a text may be `2s` or `08:30` as well; what is no time gives 0 */
export function toTime(value: unknown): number {
    if (typeof value === 'string') {
        return parseTime(value) ?? parseTime(toReal(value)) ?? 0;
    }
    return parseTime(toReal(value)) ?? 0;
}

/** A value as text: numbers and booleans as with String(), objects as JSON */
export function toStr(value: unknown): string {
    switch (typeof value) {
        case 'string':
            return value;
        case 'number':
        case 'boolean':
            return value.toString();
        case 'undefined':
            return '';
        default:
            return value === null ? '' : JSON.stringify(value);
    }
}

/** All inputs of CONCAT as one text */
export function concat(...values: unknown[]): string {
    return values.map(toStr).join('');
}

/**
 * Rounded to `digits` decimals, 0 to 10. Through the exponent of the text, so `1.005` gives `1.01`
 * and not `1` as `Math.round(1.005 * 100) / 100` would.
 */
export function round(value: number, digits: number): number {
    const places = Math.max(0, Math.min(10, Math.round(digits) || 0));
    if (!Number.isFinite(value)) {
        return 0;
    }
    const rounded = Number(`${Math.round(Number(`${value}e${places}`))}e-${places}`);
    // a number that is written with an exponent already, like 1e-7, does not take one more
    return Number.isFinite(rounded) ? rounded : Math.round(value * 10 ** places) / 10 ** places;
}

// ---- time of day

/** The time of day in ms since the local midnight */
export function timeOfDay(now = Date.now()): number {
    const date = new Date(now);
    return ((date.getHours() * 60 + date.getMinutes()) * 60 + date.getSeconds()) * 1000 + date.getMilliseconds();
}

/**
 * Whether a time of day lies in the window from `start` to `end` - including the start, not the
 * end. A window with `start` after `end` goes over midnight; `start` equal to `end` is empty.
 */
export function inWindow(time: number, start: number, end: number): boolean {
    return start <= end ? time >= start && time < end : time >= start || time < end;
}

/** Days of TIMEWINDOW */
const DAYS: Record<string, (day: number) => boolean> = {
    all: () => true,
    // getDay(): 0 is Sunday
    weekdays: day => day >= 1 && day <= 5,
    weekend: day => day === 0 || day === 6,
};

/**
 * TIMEWINDOW: whether now is between `start` and `end` on the days `days` (`all`, `weekdays`,
 * `weekend`). A window over midnight belongs to the day it starts on: Friday 22:00 to 06:00 lasts
 * until Saturday 06:00, and Monday 00:00 to 06:00 belongs to Sunday.
 */
export function timeWindow(start: number, end: number, days: string, now = Date.now()): boolean {
    const time = timeOfDay(now);
    if (!inWindow(time, start, end)) {
        return false;
    }
    const day = new Date(now).getDay();
    const isDay = DAYS[days] || DAYS.all;
    // after midnight in a window that started the day before
    return isDay(start > end && time < end ? (day + 6) % 7 : day);
}

/** The local time, split up. WDAY counts from 1 for Monday to 7 for Sunday, as ISO 8601 does */
export class ClockBlock {
    TOD = 0;
    HOUR = 0;
    MIN = 0;
    WDAY = 1;
    DAY = 1;
    MONTH = 1;
    YEAR = 1970;
    run(now = Date.now()): void {
        const date = new Date(now);
        this.TOD = timeOfDay(now);
        this.HOUR = date.getHours();
        this.MIN = date.getMinutes();
        this.WDAY = date.getDay() || 7;
        this.DAY = date.getDate();
        this.MONTH = date.getMonth() + 1;
        this.YEAR = date.getFullYear();
    }
}

/**
 * SCHEDULE: Q is true for one cycle when the time of its cron pattern comes. The runtime watches the
 * time (`rt.cron()`) and counts the times that came; a cycle takes them.
 */
export class ScheduleBlock {
    Q = false;
    /** Times that came since the last cycle */
    pending = 0;
    run(): void {
        this.Q = this.pending > 0;
        this.pending = 0;
    }
}

// ---- blocks with a state

/** Set/reset flip-flop, reset dominant */
export class RsBlock {
    Q1 = false;
    run(S: boolean, R1: boolean): void {
        this.Q1 = !R1 && (S || this.Q1);
    }
}

/** Set/reset flip-flop, set dominant */
export class SrBlock {
    Q1 = false;
    run(S1: boolean, R: boolean): void {
        this.Q1 = S1 || (!R && this.Q1);
    }
}

/**
 * Rising edge. In the first cycle an input that is already true is not an edge - it was true
 * before the script started.
 */
export class RTrigBlock {
    Q = false;
    private last = false;
    run(CLK: boolean, firstScan: boolean): void {
        this.Q = !firstScan && CLK && !this.last;
        this.last = CLK;
    }
}

/** Falling edge */
export class FTrigBlock {
    Q = false;
    private last = false;
    run(CLK: boolean, firstScan: boolean): void {
        this.Q = !firstScan && !CLK && this.last;
        this.last = CLK;
    }
}

/*
 * The timers count from the cycle that sees the edge, not from the one before: `dt` of that cycle
 * is mostly time in which IN still had its old value. A cycle that runs early because an input
 * changed would otherwise let the timer expire early - the time is never shorter than PT, at most
 * one cycle longer, as in any SPS.
 */

/** On delay: Q follows IN once IN was true for PT ms */
export class TonBlock {
    Q = false;
    ET = 0;
    private last = false;
    run(IN: boolean, PT: number, dt: number): void {
        if (IN) {
            if (this.last) {
                this.ET = Math.min(this.ET + dt, PT);
            }
            this.Q = this.ET >= PT;
        } else {
            this.ET = 0;
            this.Q = false;
        }
        this.last = IN;
    }
}

/** Off delay: Q stays true for PT ms after IN went false */
export class TofBlock {
    Q = false;
    ET = 0;
    private last = false;
    run(IN: boolean, PT: number, dt: number): void {
        if (IN) {
            this.ET = 0;
            this.Q = true;
        } else if (this.Q) {
            if (!this.last) {
                this.ET = Math.min(this.ET + dt, PT);
            }
            this.Q = this.ET < PT;
        }
        this.last = IN;
    }
}

/** Pulse: a rising edge of IN gives a pulse of PT ms, which cannot be retriggered */
export class TpBlock {
    Q = false;
    ET = 0;
    private last = false;
    run(IN: boolean, PT: number, dt: number): void {
        if (this.Q) {
            this.ET = Math.min(this.ET + dt, PT);
            if (this.ET >= PT) {
                this.Q = false;
            }
        } else if (IN && !this.last) {
            this.Q = true;
            this.ET = 0;
        } else if (!IN && this.ET >= PT) {
            this.ET = 0;
        }
        this.last = IN;
    }
}

// ---- control

/** Two-point switch: Q goes on when IN rises above HIGH and off when it falls below LOW */
export class HystBlock {
    Q = false;
    run(IN: number, HIGH: number, LOW: number): void {
        if (IN > HIGH) {
            this.Q = true;
        } else if (IN < LOW) {
            this.Q = false;
        }
    }
}

/**
 * OUT follows IN, but changes by at most UP per second upwards and DOWN per second downwards. A rate
 * of 0 or less does not limit. It starts at IN, not at 0.
 */
export class RampBlock {
    OUT = 0;
    run(IN: number, UP: number, DOWN: number, dt: number, firstScan: boolean): void {
        if (firstScan) {
            this.OUT = IN;
        } else if (IN > this.OUT) {
            this.OUT = UP > 0 ? Math.min(IN, this.OUT + (UP * dt) / 1000) : IN;
        } else if (IN < this.OUT) {
            this.OUT = DOWN > 0 ? Math.max(IN, this.OUT - (DOWN * dt) / 1000) : IN;
        }
    }
}

/**
 * Low pass of the first order (PT1) with the time constant T in ms. Computed with the exponential, so
 * the result does not depend on how the time is cut into cycles. It starts at IN.
 */
export class Pt1Block {
    OUT = 0;
    run(IN: number, T: number, dt: number, firstScan: boolean): void {
        if (firstScan || T <= 0) {
            this.OUT = IN;
        } else {
            this.OUT += (IN - this.OUT) * (1 - Math.exp(-dt / T));
        }
    }
}

/**
 * PID controller in the form Y = KP * (e + 1/TN * ∫e dt + TV * de/dt), with e = SP - PV and TN, TV in
 * ms; TN or TV of 0 leaves that part out.
 *
 * - The derivative is taken from PV and not from e, so a new set point gives no kick. It is smoothed
 *   with a tenth of TV - a cycle that comes early because an input changed has a small `dt`, which
 *   would make it jump.
 * - Anti-windup: the integral part is limited in every cycle so that P + I + D stays within YMIN..YMAX.
 *   Y leaves a limit at once when the error turns.
 * - RST resets the controller: Y is 0 - or the limit nearest to it, when 0 is not between YMIN and
 *   YMAX - and the integral part starts from 0 again when RST is gone. At the start and after RST the
 *   controller begins at the limit (e.g. YMIN > 0), not at an internal value of 0 below it.
 * - INV turns the direction round: e = PV - SP, for cooling, as a negative KP would.
 * - Y stays as it is while HOLD is true, and while PV is no further than DB from SP (dead band). MAN
 *   puts out YMAN instead. Meanwhile the integral part follows, so Y goes on from there without a
 *   jump when the controller takes over again - without an integral part (TN 0) it jumps to the P part.
 *
 * - RUN is true while the controller works, that is, none of MAN, RST and HOLD is true - also in the
 *   dead band, where Y stays. It came with runtime 1.8; code of older versions does not read it.
 * - QMIN is true while Y is at the lower limit, QMAX while it is at the upper one - in every mode, so
 *   also with MAN or RST; RUN tells whether the controller put it there. They came with runtime 1.10.
 * - With START_Y0, Y begins at Y0 (within YMIN..YMAX) when the script starts, e.g. at the last value of
 *   the output read with STATE_IN, instead of at 0 or YMIN: the integral part takes the rest, and the
 *   controller goes on from there. Without an integral part (TN 0) Y is the P part, as before. Also
 *   with HOLD or in the dead band, Y begins at Y0 and stays there. MAN and RST go first. Y0 and
 *   START_Y0 came with runtime 1.12.
 *
 * Priority: MAN, then RST, then HOLD, then the dead band. The arguments after `firstScan` came with
 * runtime 1.6; code of older versions leaves them out.
 */
export class PidBlock {
    Y = 0;
    RUN = false;
    QMIN = false;
    QMAX = false;
    private integral = 0;
    private derivative = 0;
    private lastPV = 0;
    run(
        SP: number,
        PV: number,
        KP: number,
        TN: number,
        TV: number,
        YMIN: number,
        YMAX: number,
        RST: boolean,
        dt: number,
        firstScan: boolean,
        HOLD = false,
        MAN = false,
        YMAN = 0,
        DB = 0,
        INV = false,
        Y0 = 0,
        START_Y0 = false,
    ): void {
        const low = Math.min(YMIN, YMAX);
        const high = Math.max(YMIN, YMAX);
        const error = INV ? PV - SP : SP - PV;
        const proportional = KP * error;
        this.RUN = !MAN && !RST && !HOLD;

        if (MAN || (!RST && (HOLD || (DB > 0 && Math.abs(SP - PV) <= DB)))) {
            // Y is given or held; the integral part follows it for a smooth take-over. Held at the start,
            // Y is Y0 with START_Y0 - also without an integral part, as Y is only held
            let held = this.Y;
            if (MAN) {
                held = YMAN;
            } else if (firstScan && START_Y0 && Number.isFinite(Y0)) {
                held = Y0;
            }
            this.Y = Math.min(high, Math.max(low, held));
            this.integral = TN > 0 ? this.Y - proportional : 0;
            this.derivative = 0;
            this.lastPV = PV;
            this.limits(low, high);
            return;
        }

        if (RST) {
            this.integral = 0;
            this.derivative = 0;
            this.lastPV = PV;
            this.Y = Math.min(high, Math.max(low, 0));
            this.limits(low, high);
            return;
        }

        // Y0 when Y begins there - P + I would be off by a rounding error
        let start: number | undefined;
        if (firstScan) {
            this.derivative = 0;
            this.integral = 0;
            if (START_Y0 && TN > 0 && Number.isFinite(Y0)) {
                // Y begins at Y0: the integral part takes what the P part leaves
                start = Math.min(high, Math.max(low, Y0));
                this.integral = start - proportional;
            }
        } else if (dt > 0) {
            if (TV > 0) {
                const raw = (-KP * TV * (INV ? this.lastPV - PV : PV - this.lastPV)) / dt;
                this.derivative += (raw - this.derivative) * (1 - Math.exp(-dt / (TV / 10)));
            } else {
                this.derivative = 0;
            }
            this.integral = TN > 0 ? this.integral + (KP * error * dt) / TN : 0;
        }
        let y = start ?? proportional + this.integral + this.derivative;
        if (TN > 0) {
            // anti-windup: the integral part goes no further than where Y reaches a limit, also at the
            // start and after RST, so Y begins at the limit and leaves it at once when the error turns.
            // Y is then the limit itself: P + I + D would be off by a rounding error, e.g. 32.599999999999994
            const rest = proportional + this.derivative;
            if (this.integral >= high - rest) {
                this.integral = high - rest;
                y = high;
            } else if (this.integral <= low - rest) {
                this.integral = low - rest;
                y = low;
            }
        }
        this.lastPV = PV;
        this.Y = Math.min(high, Math.max(low, y));
        this.limits(low, high);
    }

    private limits(low: number, high: number): void {
        this.QMIN = this.Y <= low;
        this.QMAX = this.Y >= high;
    }
}

// ---- counters

/*
 * The counters count rising edges. In the first cycle an input that is already true is no edge, as
 * with R_TRIG - it was true before the script started.
 */

/** Counts up on CU; R sets CV back to 0. Q: CV reached PV */
export class CtuBlock {
    Q = false;
    CV = 0;
    private last = false;
    run(CU: boolean, R: boolean, PV: number, firstScan: boolean): void {
        if (R) {
            this.CV = 0;
        } else if (CU && !this.last && !firstScan) {
            this.CV++;
        }
        this.last = CU;
        this.Q = this.CV >= PV;
    }
}

/** Counts down on CD; LD loads PV. Q: CV reached 0 */
export class CtdBlock {
    Q = true;
    CV = 0;
    private last = false;
    run(CD: boolean, LD: boolean, PV: number, firstScan: boolean): void {
        if (LD) {
            this.CV = PV;
        } else if (CD && !this.last && !firstScan) {
            this.CV--;
        }
        this.last = CD;
        this.Q = this.CV <= 0;
    }
}

/** Counts up on CU and down on CD; R sets 0 and goes before LD, which loads PV */
export class CtudBlock {
    QU = false;
    QD = true;
    CV = 0;
    private lastUp = false;
    private lastDown = false;
    run(CU: boolean, CD: boolean, R: boolean, LD: boolean, PV: number, firstScan: boolean): void {
        if (R) {
            this.CV = 0;
        } else if (LD) {
            this.CV = PV;
        } else if (!firstScan) {
            const up = CU && !this.lastUp;
            const down = CD && !this.lastDown;
            // both at once cancel each other out
            if (up && !down) {
                this.CV++;
            } else if (down && !up) {
                this.CV--;
            }
        }
        this.lastUp = CU;
        this.lastDown = CD;
        this.QU = this.CV >= PV;
        this.QD = this.CV <= 0;
    }
}

/**
 * Blinker: while EN is true, Q is true for TH ms and false for TL ms, beginning with true. A cycle
 * longer than both together skips the periods it missed - Q is where it would be.
 */
export class BlinkBlock {
    Q = false;
    /** Time in the current phase */
    private elapsed = 0;
    private running = false;
    run(EN: boolean, TH: number, TL: number, dt: number): void {
        if (!EN) {
            this.Q = false;
            this.running = false;
            return;
        }
        if (!this.running) {
            this.running = true;
            this.Q = true;
            this.elapsed = 0;
            return;
        }
        this.elapsed += dt;
        const period = TH + TL;
        if (period > 0 && this.elapsed >= period) {
            this.elapsed %= period;
        }
        // with the rest of a period left, at most one phase ends; with a period of 0, Q turns every cycle
        const phase = this.Q ? TH : TL;
        if (this.elapsed >= phase) {
            this.elapsed -= phase;
            this.Q = !this.Q;
        }
    }
}

// ---- messages

/** Lines a LOG block writes at most within a minute */
export const LOG_LIMIT = 20;
/** Messages a NOTIFY or SENDTO block sends at most within a minute - they reach people */
export const MESSAGE_LIMIT = 5;
const MESSAGE_WINDOW_MS = 60000;

/**
 * A line for the log or a message: on a rising edge of TRIG (`when` = `edge`), or whenever IN changes
 * (`change`). `%s` in the text is the value of IN. Not in the first cycle - neither an edge nor a
 * change is known then.
 *
 * At most `limit` within a minute: a diagram that runs every 200 ms would flood the log or a phone
 * otherwise. The last one that may go says so. The minute counts the time of the cycles.
 */
export class MessageBlock {
    /** The text of this cycle; valid when `run()` gave true */
    text = '';
    /** The text is the last one of this minute */
    last = false;
    private lastTrig = false;
    private lastValue: unknown = undefined;
    private window = 0;
    private count = 0;

    constructor(
        readonly limit: number,
        /** What it makes, for the note: `lines` or `messages` */
        private readonly noun = 'lines',
    ) {}

    /** The text for the log, with the note when it is the last one of the minute */
    get line(): string {
        return this.last ? `${this.text} (${this.note()})` : this.text;
    }

    /** Why nothing comes for the rest of the minute */
    note(): string {
        return `${this.limit} ${this.noun} a minute at most - more are left out until the minute is over`;
    }

    run(TRIG: boolean, IN: unknown, text: string, when: string, dt: number, firstScan: boolean): boolean {
        this.window += dt;
        if (this.window >= MESSAGE_WINDOW_MS) {
            this.window = 0;
            this.count = 0;
        }
        const fire = !firstScan && (when === 'change' ? !Object.is(IN, this.lastValue) : TRIG && !this.lastTrig);
        this.lastTrig = TRIG;
        this.lastValue = IN;
        if (!fire || this.count >= this.limit) {
            return false;
        }
        this.count++;
        this.text = text.includes('%s')
            ? text.split('%s').join(IN === undefined || IN === null ? String(IN) : toStr(IN))
            : text;
        this.last = this.count === this.limit;
        return true;
    }
}

// ---- expert

/** The function of a JS block: its inputs, then `dt`, `firstScan` and `state` */
export type JsFunction = (...args: unknown[]) => unknown;

/**
 * A block with code of the user. The function gets the inputs, `dt`, `firstScan` and `state` - an
 * object that is kept from one cycle to the next. It returns the value of OUT1, or an array with the
 * values of OUT1, OUT2, ... Where it gives `undefined`, an output keeps its value.
 */
export class JsBlock {
    /** The outputs, OUT1 at 0 - they start at 0, as the signals do */
    readonly out: unknown[];
    readonly state: Record<string, unknown> = {};

    constructor(
        private readonly fn: JsFunction,
        outputs = 1,
    ) {
        this.out = new Array(outputs).fill(0);
    }

    run(inputs: unknown[], dt: number, firstScan: boolean): void {
        const result = this.fn(...inputs, dt, firstScan, this.state);
        const values = Array.isArray(result) ? result : [result];
        values.forEach((value, i) => {
            if (value !== undefined) {
                // more values than outputs are left out
                if (i < this.out.length) {
                    this.out[i] = value;
                }
            }
        });
    }
}

export const RS = (): RsBlock => new RsBlock();
export const SR = (): SrBlock => new SrBlock();
export const R_TRIG = (): RTrigBlock => new RTrigBlock();
export const F_TRIG = (): FTrigBlock => new FTrigBlock();
export const TON = (): TonBlock => new TonBlock();
export const TOF = (): TofBlock => new TofBlock();
export const TP = (): TpBlock => new TpBlock();
export const HYST = (): HystBlock => new HystBlock();
export const RAMP = (): RampBlock => new RampBlock();
export const PT1 = (): Pt1Block => new Pt1Block();
export const PID = (): PidBlock => new PidBlock();
export const LOG = (): MessageBlock => new MessageBlock(LOG_LIMIT);
export const NOTIFY = (): MessageBlock => new MessageBlock(MESSAGE_LIMIT, 'messages');
export const SENDTO = (): MessageBlock => new MessageBlock(MESSAGE_LIMIT, 'messages');
export const CLOCK = (): ClockBlock => new ClockBlock();
export const SCHEDULE = (): ScheduleBlock => new ScheduleBlock();
export const CTU = (): CtuBlock => new CtuBlock();
export const CTD = (): CtdBlock => new CtdBlock();
export const CTUD = (): CtudBlock => new CtudBlock();
export const BLINK = (): BlinkBlock => new BlinkBlock();
export const JS = (fn: JsFunction, outputs?: number): JsBlock => new JsBlock(fn, outputs);
