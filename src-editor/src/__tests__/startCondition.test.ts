import { describe, expect, it } from 'vitest';
import {
    describeWaiting,
    formatValue,
    getScheduledInstances,
    getStartCondition,
    parseNumber,
    parseValue,
    parseScripts,
} from '../startCondition';
import en from '../i18n/en.json';

const translate = (text: string, ...args: (string | number)[]): string =>
    args.reduce<string>(
        (result, arg) => result.replace('%s', String(arg)),
        (en as Record<string, string>)[text] || `missing: ${text}`,
    );

describe('start condition of a script', () => {
    it('is only there with at least one condition', () => {
        expect(getStartCondition(undefined)).toBeNull();
        expect(getStartCondition({ startCondition: null })).toBeNull();
        expect(getStartCondition({ startCondition: { all: [] } })).toBeNull();
        const startCondition = { all: [{ instance: 'modbus.0' }] };
        expect(getStartCondition({ startCondition })).toBe(startCondition);
    });

    it('knows the instances that are started by a schedule', () => {
        expect(
            getScheduledInstances([
                { _id: 'system.adapter.dwd.0', common: { mode: 'schedule' } },
                { _id: 'system.adapter.modbus.0', common: { mode: 'daemon' } },
                { _id: 'system.adapter.broken.0' },
            ]),
        ).toEqual(['dwd.0']);
    });

    it('reads what the adapter tells about the waiting scripts, and nothing from a broken state', () => {
        const script = { since: 1, timedOut: false, missing: [] };
        expect(parseScripts(JSON.stringify({ 'script.js.A': script }))).toEqual({ 'script.js.A': script });
        for (const value of [undefined, null, '', '{', '[]', 'null', 5]) {
            expect(parseScripts(value)).toEqual({});
        }
    });

    it('names every missing condition with a translated reason', () => {
        const reasons = ['reading', 'notRunning', 'notConnected', 'noIndicator', 'noValue', 'ack', 'quality', 'tooOld'];
        for (const reason of [...reasons, 'value']) {
            const text = describeWaiting(
                { since: 1, timedOut: false, missing: [{ condition: { id: 'a.0.b', maxAgeMs: 30000 }, reason }] },
                translate,
            );
            expect(text).toMatch(/^Waits for its start condition:\na\.0\.b: /);
            expect(text).not.toContain('missing:');
            expect(text).not.toContain('%s');
        }
        expect(
            describeWaiting(
                {
                    since: 1,
                    timedOut: true,
                    missing: [
                        { condition: { instance: 'modbus.0' }, reason: 'notConnected' },
                        { condition: { id: 'a.0.b', maxAgeMs: 1500 }, reason: 'tooOld' },
                        { condition: { id: 'a.0.c' }, reason: 'error', detail: 'permissionError' },
                    ],
                },
                translate,
            ),
        ).toBe(
            'Waits for its start condition:\nmodbus.0: is not connected\na.0.b: is older than 1.5 seconds\na.0.c: permissionError',
        );
        expect(describeWaiting({ since: 1, timedOut: false, missing: [] }, translate)).toContain('not for long enough');
    });

    it('keeps the type of the value a state must have', () => {
        for (const value of [true, false, 0, -1.5, 'open', 'true', '5', '"x"']) {
            expect(parseValue(formatValue(value))).toBe(value);
        }
        expect(parseValue(' ')).toBeUndefined();
        expect(formatValue(undefined)).toBe('');
        expect(parseNumber('0,5')).toBe(0.5);
        expect(parseNumber('5 s')).toBeUndefined();
    });
});
