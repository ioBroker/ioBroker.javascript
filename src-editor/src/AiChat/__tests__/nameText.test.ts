import { describe, it, expect } from 'vitest';
import { getNameText } from '../nameText';

describe('getNameText', () => {
    it('returns a plain string as it is', () => {
        expect(getNameText('Lamp')).toBe('Lamp');
    });

    it('picks the requested language, then English, then German, then any', () => {
        const name = { en: 'Kitchen', de: 'Küche', ru: 'Кухня' };
        expect(getNameText(name, 'ru')).toBe('Кухня');
        expect(getNameText(name)).toBe('Kitchen');
        expect(getNameText({ de: 'Küche', fr: 'Cuisine' }, 'it')).toBe('Küche');
        expect(getNameText({ fr: 'Cuisine' })).toBe('Cuisine');
    });

    it('turns numbers and booleans into text', () => {
        expect(getNameText(123)).toBe('123');
        expect(getNameText(0)).toBe('0');
        expect(getNameText(false)).toBe('false');
        expect(getNameText({ en: 7 })).toBe('7');
    });

    it('always returns a string', () => {
        for (const value of [undefined, null, '', {}, [], { en: null }, { en: { de: 'x' } }, Symbol('x'), () => 1]) {
            expect(typeof getNameText(value)).toBe('string');
        }
        expect(getNameText(undefined)).toBe('');
        expect(getNameText({ en: { de: 'x' } })).toBe('');
    });
});
