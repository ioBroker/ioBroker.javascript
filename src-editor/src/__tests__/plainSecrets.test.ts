import { describe, expect, it } from 'vitest';
import { plainSecretMarkers, plainSecretsInstance, plainSecretText, wrapText } from '../plainSecrets';

const files = import.meta.glob<Record<string, string>>('../i18n/*.json', { eager: true, import: 'default' });

const source = "const a = 1;\nconst password = 'Geheim1';\n";

/** Like `getPositionAt` of a Monaco model */
const positionAt = (offset: number): { lineNumber: number; column: number } => {
    const lines = source.substring(0, offset).split('\n');
    return { lineNumber: lines.length, column: lines[lines.length - 1].length + 1 };
};
const translate = (text: string, ...args: string[]): string => [text, ...args].join('|');

describe('markers for passwords in plain text', () => {
    const start = source.indexOf('Geheim1');

    it('marks exactly the password as a warning', () => {
        expect(plainSecretMarkers([{ start, end: start + 7 }], positionAt, translate)).toEqual([
            {
                severity: 4,
                message: 'plain_secret',
                startLineNumber: 2,
                startColumn: 19,
                endLineNumber: 2,
                endColumn: 26,
            },
        ]);
    });

    it('names the credentials with the same value', () => {
        const credentials = ['SECRETS.mail.password', 'SECRETS.nas.password'];
        const [marker] = plainSecretMarkers([{ start, end: start + 7, credentials }], positionAt, translate);
        expect(marker.message).toBe('plain_secret_stored|SECRETS.mail.password, SECRETS.nas.password');
    });

    it('says first that the text is hidden', () => {
        expect(plainSecretText({ hidden: true, credentials: ['SECRETS.mail.password'] }, translate)).toBe(
            'plain_secret_hidden',
        );
    });

    it('asks the instance of the script, or another one that runs', () => {
        const running = { 'system.adapter.javascript.0': true, 'system.adapter.javascript.1': true };
        expect(plainSecretsInstance('system.adapter.javascript.1', running)).toBe('javascript.1');
        expect(plainSecretsInstance('system.adapter.javascript.2', running)).toBe('javascript.0');
        expect(plainSecretsInstance('system.adapter.javascript.0', { 'system.adapter.javascript.0': false })).toBe('');
        expect(plainSecretsInstance()).toBe('');
    });

    it('breaks the texts for the bubble of a block and loses nothing', () => {
        for (const [file, texts] of Object.entries(files)) {
            const wrapped = wrapText(texts.plain_secret_hidden, 50);
            expect(wrapped.replace(/\s/g, ''), file).toBe(texts.plain_secret_hidden.replace(/\s/g, ''));
            expect(Math.max(...wrapped.split('\n').map(line => line.length)), file).toBeLessThanOrEqual(50);
        }
    });

    it('has the texts in all languages', () => {
        expect(Object.keys(files)).toHaveLength(11);
        for (const [file, texts] of Object.entries(files)) {
            expect(texts.plain_secret, file).toMatch(/SECRETS/);
            expect(texts.plain_secret_hidden, file).toBeTruthy();
            expect(texts.plain_secret_stored, file).toMatch(/%s$/);
        }
    });
});
