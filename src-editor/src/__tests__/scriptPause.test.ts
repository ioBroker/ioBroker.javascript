import { describe, expect, it } from 'vitest';
import { describePause, formatRemaining } from '../scriptPause';
import en from '../i18n/en.json';

const translate = (text: string, ...args: (string | number)[]): string =>
    args.reduce<string>(
        (result, arg) => result.replace('%s', String(arg)),
        (en as Record<string, string>)[text] || `missing: ${text}`,
    );

describe('paused script', () => {
    it('formats the rest of the time and never shows less than there is', () => {
        const minute = 60_000;
        expect(formatRemaining(-5)).toBe('0 s');
        expect(formatRemaining(1)).toBe('1 s');
        expect(formatRemaining(59_000)).toBe('59 s');
        expect(formatRemaining(minute)).toBe('1 min');
        expect(formatRemaining(44 * minute + 1)).toBe('45 min');
        expect(formatRemaining(60 * minute)).toBe('1 h');
        expect(formatRemaining(65 * minute)).toBe('1 h 5 min');
        expect(formatRemaining(51 * 60 * minute + 5 * minute)).toBe('2 d 3 h');
    });

    it('tells the rest of the time, the reason, who paused it and what is missing', () => {
        expect(
            describePause(
                {
                    revision: 'a-1',
                    since: 0,
                    endsAt: 60_000,
                    reason: 'Party',
                    by: 'system.user.admin',
                    missing: [{ condition: { id: 'alias.0.door' }, reason: 'value', detail: 'true' }],
                },
                0,
                translate,
            ),
        ).toBe(
            'Paused for another 1 min\nParty\nby user.admin\nWaits for:\nalias.0.door: has the value true'.replace(
                'user.',
                '',
            ),
        );
        expect(describePause({ revision: 'a-2', since: 0 }, 0, translate)).toBe('Paused');
    });
});
