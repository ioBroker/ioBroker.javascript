import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findPlainSecretPlaces } from '../../../src/lib/plainSecrets';

vi.mock('@iobroker/gui-components', () => ({
    I18n: { t: (key: string, ...args: string[]) => [key, ...args].join('|') },
}));

import { matchingCredentials, registerPlainSecretHints, type Credential } from '../plainSecretHints';

const pair = (name: string): Credential => ({ name, fields: ['login', 'password'] });
const key = (name: string): Credential => ({ name, fields: ['key'] });

/** The credentials offered for the first secret of a source */
function offered(source: string, ...credentials: Credential[]): string[] {
    const places = findPlainSecretPlaces(source);
    expect(places.length).toBeGreaterThan(0);
    return matchingCredentials(source, places[0], credentials);
}

describe('places of secrets in plain text', () => {
    const texts = (source: string): string[] =>
        findPlainSecretPlaces(source).map(place => source.substring(place.start, place.end));

    it('covers only the secret itself', () => {
        expect(texts("const a = 1;\nconst mqttPassword: string = 'Geheim1';")).toEqual(['Geheim1']);
        expect(texts("httpGet('http://admin:Geheim1@camera.local/');")).toEqual(['Geheim1']);
        expect(texts("httpGet('http://camera.local/?usr=admin&pwd=Geheim1&x=1');")).toEqual(['Geheim1']);
        expect(texts(`h = { Authorization: 'Basic ${btoa('admin:Geheim1')}' }`)).toEqual([btoa('admin:Geheim1')]);
    });

    it('returns them in order and each once', () => {
        expect(texts("f('http://u:Geheim2@x/'); token = 'http://u:Geheim1@x/';")).toEqual([
            'Geheim2',
            'http://u:Geheim1@x/',
        ]);
    });

    it('knows the whole name and whether the whole text is the secret', () => {
        expect(findPlainSecretPlaces("cfg.mqttPassword = 'Geheim1'")[0]).toMatchObject({
            name: 'mqttPassword',
            whole: true,
        });
        expect(findPlainSecretPlaces("headers: { 'X-Api-Key': 'abc123def' }")[0].name).toBe('X-Api-Key');
        expect(findPlainSecretPlaces("f('http://u:Geheim1@x/')")[0]).toMatchObject({ name: '', whole: false });
    });
});

describe('matching credentials', () => {
    it('goes by the name of the variable', () => {
        expect(offered("const mqttPassword = 'Geheim1';", pair('Mail'), pair('Mqtt'))).toEqual([
            'SECRETS.Mqtt.password',
        ]);
        expect(offered("const camPwd = 'Geheim1';", key('CameraPassword'))).toEqual(['SECRETS.CameraPassword.key']);
        expect(offered("const apiKey = 'Geheim1';", key('ApiKey'), key('Other'))).toEqual(['SECRETS.ApiKey.key']);
    });

    it('goes by the rest of the line if the name says nothing', () => {
        expect(offered("mail({ user: 'x', password: 'Geheim1' });", pair('MyMailAccount'), key('Cam'))).toEqual([
            'SECRETS.MyMailAccount.password',
        ]);
        expect(offered("httpGet('http://admin:Geheim1@camera.local/');", key('Camera'))).toEqual([
            'SECRETS.Camera.key',
        ]);
        expect(offered("mail();\npassword = 'Geheim1';\nmail();", pair('Mail'))).toEqual([]);
    });

    it('prefers the name to the rest of the line', () => {
        expect(offered("mail.mqttPassword = 'Geheim1';", pair('Mail'), pair('Mqtt'))).toEqual([
            'SECRETS.Mqtt.password',
        ]);
    });

    it('does not go by words that say nothing, nor by the secret itself', () => {
        expect(offered("const password = 'Geheim1';", pair('User password'), key('Api'))).toEqual([]);
        expect(offered("const password = 'camera12';", key('Camera'))).toEqual([]);
    });

    it('offers several if they match equally well', () => {
        expect(offered("const mailPassword = 'Geheim1';", pair('Mail1'), pair('Mail2'))).toEqual([
            'SECRETS.Mail1.password',
            'SECRETS.Mail2.password',
        ]);
    });

    it('writes names that are no identifiers in brackets', () => {
        expect(offered("const cameraPwd = 'Geheim1';", key("Bob's camera"))).toEqual(["SECRETS['Bob\\'s camera'].key"]);
    });

    it('leaves out a credential without a secret field', () => {
        expect(offered("const mailPwd = 'Geheim1';", { name: 'Mail', fields: ['login'] })).toEqual([]);
    });
});

describe('credentials with the same value', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    /** An editor with one line, as much of it as the hints need */
    function open(source: string, findStored: (source: string) => Promise<any[]>): any {
        let text = source;
        let changed = (): void => {};
        let markers: { message: string }[] = [];
        let provider: any;
        const disposable = { dispose: () => {} };
        const model = {
            uri: 'x',
            getValue: () => text,
            getVersionId: () => 1,
            getLanguageId: () => 'javascript',
            getValueInRange: () => text,
            getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
        };
        const editor = {
            getModel: () => model,
            getOption: () => false,
            onDidChangeModel: () => disposable,
            onDidChangeModelContent: (cb: () => void) => {
                changed = cb;
                return disposable;
            },
        };
        const monaco = {
            MarkerSeverity: { Info: 2 },
            Range: { areIntersectingOrTouching: () => true, equalsRange: () => true },
            editor: {
                EditorOption: { readOnly: 1 },
                setModelMarkers: (_model: unknown, _owner: string, all: any[]) => (markers = all),
                getModelMarkers: () => markers,
                tokenize: () => [[{ offset: text.indexOf("'"), type: 'string.js' }]],
            },
            languages: {
                registerCodeActionProvider: (_languages: string[], own: unknown) => {
                    provider = own;
                    return disposable;
                },
            },
        };
        const hints = registerPlainSecretHints(editor as any, monaco as any, () => [pair('Mqtt')], findStored);
        return {
            hints,
            messages: () => markers.map(marker => marker.message),
            fixes: () => provider.provideCodeActions(model, {}).actions.map((action: any) => action.title),
            type: (value: string) => {
                text = value;
                changed();
            },
        };
    }
    const source = "const mqttPassword = 'Geheim1';";
    const byName = ['plainSecret_hint\nplainSecret_matching|SECRETS.Mqtt.password'];
    const answer = [{ start: 22, end: 29, credentials: ['SECRETS.Other.key'] }];

    it('are named and offered instead of the ones with a similar name', async () => {
        const editor = open(source, () => Promise.resolve(answer));
        expect(editor.messages()).toEqual(byName);
        expect(editor.fixes()).toEqual(['plainSecret_replace|SECRETS.Mqtt.password']);
        await vi.advanceTimersByTimeAsync(1000);
        expect(editor.messages()).toEqual(['plainSecret_stored|SECRETS.Other.key']);
        expect(editor.fixes()).toEqual(['plainSecret_replace|SECRETS.Other.key']);
        editor.type("const mqttPassword = 'Geheim2';");
        expect(editor.fixes()).toEqual(['plainSecret_replace|SECRETS.Mqtt.password']);
    });

    it('do not count if the text was changed before the answer', async () => {
        let resolve: (value: any[]) => void = () => {};
        const editor = open(source, () => new Promise(r => (resolve = r)));
        await vi.advanceTimersByTimeAsync(1000);
        editor.type("const mqttPassword = 'Geheim2';");
        resolve(answer);
        await vi.advanceTimersByTimeAsync(300);
        expect(editor.messages()).toEqual(byName);
    });

    it('are asked for only if there is a secret, and not after the editor was closed', async () => {
        const ask = vi.fn(() => Promise.resolve([]));
        open("log('x');", ask);
        open(source, ask).hints.dispose();
        await vi.advanceTimersByTimeAsync(5000);
        expect(ask).not.toHaveBeenCalled();
    });
});
