import { describe, expect, it } from 'vitest';
import {
    CELLS,
    formatElapsed,
    HEAT_STEPS,
    heatLegend,
    heatStep,
    mergeRuns,
    scriptRows,
    type RunCounts,
    type RunStatisticsAnswer,
} from '../runStatistics';

const HOUR = 3_600_000;

function answer(scripts: Record<string, Record<string, RunCounts>>, recordedCells: number[]): RunStatisticsAnswer {
    const recorded = new Array<number>(CELLS).fill(0);
    recordedCells.forEach(cell => (recorded[cell] = HOUR));
    return { enabled: true, keepDays: 30, days: 7, recorded, scripts };
}

describe('numbers of the heatmap', () => {
    const first = answer(
        {
            'script.js.a': { 3: [50, 100, 3, 147, 294] },
            'script.js.folder.b': { 3: [1, 0, 0, 1, 5], 4: [0, 2, 2, 0, 0] },
        },
        [3, 4, 5],
    );
    // the script was moved to this instance
    const second = answer({ 'script.js.a': { 3: [10, 0, 0, 10, 20], 9: [1, 0, 0, 1, 1] } }, [3, 9]);

    it('adds the instances, also for a script that was moved', () => {
        const { cells, scripts } = mergeRuns([first, second], '');
        expect(cells[3]).toEqual({ recordedMs: HOUR, runs: 161, errors: 3 });
        expect(cells[4]).toEqual({ recordedMs: HOUR, runs: 2, errors: 2 });
        expect(scriptRows(scripts, null, 'runs').map(row => [row.id, row.runs, row.errors])).toEqual([
            ['script.js.a', 161, 3],
            ['script.js.folder.b', 3, 2],
        ]);
    });

    it('keeps "no runs" and "not recorded" apart', () => {
        const { cells } = mergeRuns([first], '');
        expect(cells[5]).toEqual({ recordedMs: HOUR, runs: 0, errors: 0 });
        expect(cells[6]).toEqual({ recordedMs: 0, runs: 0, errors: 0 });
    });

    it('filters by the name, but still knows what was recorded', () => {
        const { cells, scripts } = mergeRuns([first, second], ' FOLDER ');
        expect([...scripts.keys()]).toEqual(['script.js.folder.b']);
        expect(cells[3].runs).toBe(1);
        expect(cells[9]).toEqual({ recordedMs: HOUR, runs: 0, errors: 0 });
    });

    it('lists the scripts of a cell, sorted by what is shown', () => {
        const { scripts } = mergeRuns([first, second], '');
        expect(scriptRows(scripts, 4, 'runs').map(row => row.id)).toEqual(['script.js.folder.b']);
        expect(scriptRows(scripts, 3, 'errors').map(row => row.id)).toEqual(['script.js.a']);
        expect(scriptRows(scripts, 3, 'runs')[0].averageMs).toBe(2);
        expect(scriptRows(scripts, 4, 'runs')[0].averageMs).toBe(null);
        expect(scriptRows(scripts, 5, 'runs')).toEqual([]);
    });

    it('takes answers of a switched off instance', () => {
        expect(mergeRuns([{ enabled: false, keepDays: 0 }], '').cells[0].recordedMs).toBe(0);
    });

    it('gives each value the color the legend says', () => {
        for (const max of [1, 2, 3, 7, 36, 150, 12345]) {
            const legend = heatLegend(max);
            expect(legend[0].from).toBe(1);
            expect(legend[legend.length - 1]).toMatchObject({ step: HEAT_STEPS, to: max });
            for (const { step, from, to } of legend) {
                expect([max, from, heatStep(from, max)]).toEqual([max, from, step]);
                expect([max, to, heatStep(to, max)]).toEqual([max, to, step]);
            }
        }
        expect(heatStep(0, 10)).toBe(0);
        expect(heatStep(0, 0)).toBe(0);
        expect(heatLegend(0)).toEqual([]);
    });

    it('formats durations', () => {
        expect(formatElapsed(0.42, 'en')).toBe('0.4 ms');
        expect(formatElapsed(12.4, 'en')).toBe('12 ms');
        expect(formatElapsed(3500, 'de')).toBe('3,5 s');
        expect(formatElapsed(120_000, 'en')).toBe('2 min');
    });
});
