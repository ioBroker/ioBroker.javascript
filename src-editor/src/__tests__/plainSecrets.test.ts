import { describe, expect, it, vi } from 'vitest';
import { askForPlainSecrets, plainSecretsInstance, plainSecretText, wrapText } from '../plainSecrets';

const files = import.meta.glob<Record<string, string>>('../i18n/*.json', { eager: true, import: 'default' });

const translate = (text: string, ...args: string[]): string => [text, ...args].join('|');

describe('hints on passwords in plain text', () => {
    it('names the credentials with the same value', () => {
        expect(plainSecretText({}, translate)).toBe('plainSecret_hint');
        expect(plainSecretText({ credentials: ['SECRETS.mail.password', 'SECRETS.nas.password'] }, translate)).toBe(
            'plainSecret_stored|SECRETS.mail.password, SECRETS.nas.password',
        );
    });

    it('says first that the text is hidden', () => {
        expect(plainSecretText({ hidden: true, credentials: ['SECRETS.mail.password'] }, translate)).toBe(
            'plainSecret_hidden',
        );
    });

    it('asks the instance of the script, or another one that runs', () => {
        const running = { 'system.adapter.javascript.0': true, 'system.adapter.javascript.1': true };
        expect(plainSecretsInstance('system.adapter.javascript.1', running)).toBe('javascript.1');
        expect(plainSecretsInstance('system.adapter.javascript.2', running)).toBe('javascript.0');
        expect(plainSecretsInstance('system.adapter.javascript.0', { 'system.adapter.javascript.0': false })).toBe('');
        expect(plainSecretsInstance()).toBe('');
    });

    it('asks nobody if no instance runs', async () => {
        const sendTo = vi.fn(() => Promise.resolve({ blocks: [] }));
        expect(await askForPlainSecrets({ sendTo }, { xml: '<xml/>' }, 'system.adapter.javascript.0', {})).toBe(null);
        expect(sendTo).not.toHaveBeenCalled();
        await askForPlainSecrets({ sendTo }, { xml: '<xml/>' }, undefined, { 'system.adapter.javascript.0': true });
        expect(sendTo).toHaveBeenCalledWith('javascript.0', 'findPlainSecrets', { xml: '<xml/>' });
    });

    it('breaks the texts for the bubble of a block and loses nothing', () => {
        for (const [file, texts] of Object.entries(files)) {
            const wrapped = wrapText(texts.plainSecret_hidden, 50);
            expect(wrapped.replace(/\s/g, ''), file).toBe(texts.plainSecret_hidden.replace(/\s/g, ''));
            expect(Math.max(...wrapped.split('\n').map(line => line.length)), file).toBeLessThanOrEqual(50);
        }
    });

    it('has the texts in all languages', () => {
        expect(Object.keys(files)).toHaveLength(11);
        for (const [file, texts] of Object.entries(files)) {
            expect(texts.plainSecret_hint, file).toMatch(/SECRETS/);
            expect(texts.plainSecret_hidden, file).toBeTruthy();
            expect(texts.plainSecret_stored, file).toMatch(/%s$/);
        }
    });
});
