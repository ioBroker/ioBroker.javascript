/**
 * The numbers of the heatmap "Runs of the scripts" (#2570). They are counted by the instances, see
 * `src/lib/runStatistics.ts`; here the answers of all instances are filtered and added.
 */

/** [events, schedules, errors, finished calls, their elapsed time in ms] */
export type RunCounts = [events: number, schedules: number, errors: number, finished: number, elapsedMs: number];

/** What an instance answers to `getRunStatistics`. A cell is `weekday * 24 + hour`, weekday 0 is Sunday */
export interface RunStatisticsAnswer {
    enabled: boolean;
    /** The setting: how many days are kept */
    keepDays: number;
    days?: number;
    /** Recorded time in ms per cell; 0: not recorded */
    recorded?: number[];
    scripts?: Record<string, Record<string, RunCounts>>;
}

export type RunMetric = 'runs' | 'errors';

export interface RunCell {
    /** Recorded time in ms; 0: not recorded, which is not the same as no runs */
    recordedMs: number;
    runs: number;
    errors: number;
}

export interface ScriptRow {
    id: string;
    events: number;
    schedules: number;
    runs: number;
    errors: number;
    /** Average elapsed time of a call in ms, null if none is finished */
    averageMs: number | null;
}

export const CELLS = 7 * 24;
/** Monday first */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
/** Number of the colors for values above 0 */
export const HEAT_STEPS = 6;

const EMPTY: RunCounts = [0, 0, 0, 0, 0];

const add = (a: RunCounts, b: RunCounts): RunCounts => a.map((value, i) => value + b[i]) as RunCounts;

/**
 * Adds the answers of the instances
 *
 * @param answers the answers of the instances that are shown
 * @param filter only scripts whose ID contains this text
 */
export function mergeRuns(
    answers: RunStatisticsAnswer[],
    filter: string,
): { cells: RunCell[]; scripts: Map<string, Map<number, RunCounts>> } {
    const text = filter.trim().toLowerCase();
    const cells: RunCell[] = Array.from({ length: CELLS }, () => ({ recordedMs: 0, runs: 0, errors: 0 }));
    const scripts = new Map<string, Map<number, RunCounts>>();
    for (const { recorded, scripts: ofInstance } of answers) {
        recorded?.forEach((ms, cell) => {
            // the instances record at the same time
            cells[cell].recordedMs = Math.max(cells[cell].recordedMs, ms);
        });
        for (const [id, byCell] of Object.entries(ofInstance || {})) {
            if (!text || id.toLowerCase().includes(text)) {
                // a script that was moved to another instance has numbers in both
                const known = scripts.get(id) || new Map<number, RunCounts>();
                scripts.set(id, known);
                for (const [key, counts] of Object.entries(byCell)) {
                    const cell = Number(key);
                    known.set(cell, add(known.get(cell) || EMPTY, counts));
                    cells[cell].runs += counts[0] + counts[1];
                    cells[cell].errors += counts[2];
                }
            }
        }
    }
    return { cells, scripts };
}

/**
 * The scripts of one cell or of all
 *
 * @param scripts the scripts from `mergeRuns`
 * @param cell the cell, null for the whole period
 * @param metric what is shown: the scripts with the most come first, the ones without any are left out for errors
 */
export function scriptRows(
    scripts: Map<string, Map<number, RunCounts>>,
    cell: number | null,
    metric: RunMetric,
): ScriptRow[] {
    const rows: ScriptRow[] = [];
    for (const [id, byCell] of scripts) {
        const [events, schedules, errors, finished, elapsedMs] =
            cell === null ? [...byCell.values()].reduce(add, EMPTY) : byCell.get(cell) || EMPTY;
        const row: ScriptRow = {
            id,
            events,
            schedules,
            runs: events + schedules,
            errors,
            averageMs: finished ? elapsedMs / finished : null,
        };
        if (metric === 'errors' ? errors : row.runs || errors) {
            rows.push(row);
        }
    }
    return rows.sort((a, b) => b[metric] - a[metric] || b.runs - a.runs || a.id.localeCompare(b.id));
}

/**
 * The color of a value: 0 for none, else 1 to `HEAT_STEPS`. The steps grow with the square, so that one busy hour does
 * not make all others look the same.
 *
 * @param value the value of the cell
 * @param max the highest value of all cells
 */
export function heatStep(value: number, max: number): number {
    return value > 0 ? Math.min(HEAT_STEPS, Math.ceil(Math.sqrt(value / max) * HEAT_STEPS - 1e-9)) : 0;
}

/**
 * The highest value of each color, for the legend. Steps that contain no whole number are left out.
 *
 * @param max the highest value of all cells
 */
export function heatLegend(max: number): { step: number; from: number; to: number }[] {
    const legend: { step: number; from: number; to: number }[] = [];
    let from = 1;
    for (let step = 1; step <= HEAT_STEPS; step++) {
        const to = step === HEAT_STEPS ? max : Math.floor((max * step * step) / (HEAT_STEPS * HEAT_STEPS) + 1e-9);
        if (to >= from) {
            legend.push({ step, from, to });
            from = to + 1;
        }
    }
    return legend;
}

/**
 * A duration for the table: "0.4 ms", "12 ms", "3.5 s", "2 min"
 *
 * @param ms the duration
 * @param language for the decimal separator
 */
export function formatElapsed(ms: number, language: string): string {
    const text = (value: number, unit: string): string =>
        `${value.toLocaleString(language, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`;
    if (ms < 1000) {
        return text(ms, 'ms');
    }
    return ms < 60_000 ? text(ms / 1000, 's') : text(ms / 60_000, 'min');
}
