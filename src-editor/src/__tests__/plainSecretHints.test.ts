import { describe, expect, it, vi } from 'vitest';
import { findPlainSecretPlaces } from '../../../src/lib/plainSecrets';

vi.mock('@iobroker/gui-components', () => ({ I18n: { t: (key: string) => key } }));

import { matchingCredentials, type Credential } from '../plainSecretHints';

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
