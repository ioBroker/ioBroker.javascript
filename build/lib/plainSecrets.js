"use strict";
/**
 * Finds passwords, tokens and keys that stand in plain text in the source of a script, for the system health of admin
 * and for the script editor (#2547). It goes by names and patterns, so it misses some and takes some texts for one that
 * are none. The result tells only where they are, never what they are.
 *
 * The editor uses this file as well: no Node here, only what the browser has too.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.findPlainSecretPlaces = findPlainSecretPlaces;
exports.findPlainSecrets = findPlainSecrets;
exports.findPlainSecretRanges = findPlainSecretRanges;
exports.findPlainSecretBlocks = findPlainSecretBlocks;
/** The shortest text that counts as a password */
const MIN_LENGTH = 6;
/** The end of a name that stands for a secret, e.g. `mqttPassword` or `api_key` */
const NAME = '(?:password|passwort|passwd|pass|pwd|secret|api[_-]?key|access[_-]?token|token)';
const SECRET_NAME = new RegExp(`${NAME}$`, 'i');
/**
 * A text that is assigned to a variable or attribute named like a secret: `password = '...'`, `"token": "..."`,
 * `x['apiKey'] = '...'`. It starts at the name and not at the beginning of the word, so that long words (the XML of
 * Blockly is a comment in base64) are read only once.
 */
const ASSIGNED = new RegExp(String.raw `(${NAME})(?:['"\x60]?\])?['"\x60]?[ \t]{0,20}(?::[ \t]{0,20}string[ \t]{0,20})?[:=][ \t]{0,20}(['"\x60])((?:(?!\2)[^\\\r\n]|\\.){6,2000})\2`, 'gi');
/** `user:password@` in an address */
const IN_URL = /:\/\/[^\s/:@'"`<>]{1,100}:([^\s/@'"`<>]{1,200})@/g;
/** A secret as a parameter of an address: `?user=x&pwd=...` */
const IN_QUERY = /[?&](?:password|passwd|pwd|api[_-]?key|access[_-]?token|token)=([^\s&#'"`<>$]{6,2000})/gi;
/** The value of an `Authorization` header */
const HEADER = /\b(Basic|Bearer) ([A-Za-z0-9+/._~-]{8,2000}={0,2})/g;
const PRIVATE_KEY = /-----BEGIN (?:(?:RSA|EC|DSA|OPENSSH) )?PRIVATE KEY-----/g;
/** An ID of an object or a state: `hue.0.token`, `0_userdata.0.mail.password`, `system.credentials.mail` */
const OBJECT_ID = /^(?:[a-z0-9_-]+\.\d+\.|(?:system|enum|script|alias)\.)/i;
/** Texts that only stand for a secret */
const PLACEHOLDER = /^(?:(.)\1+|undefined|changeme|(?:your|dein|ihr|mein|my)[_-].*|<.*>|\{.*\}|%.*%|(?:password|passwort|passwd|pass|pwd|pw|kennwort|secret|api[_-]?key|access[_-]?token|token|string):?)$/i;
/** The tags of the Blockly XML that matter here, each with the text behind it */
const XML_TAG = /<(\/?)(block|shadow|value|field|mutation|attribute|comment)\b([^<>]*)>([^<]*)/g;
const XML_ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' };
/**
 * Whether a text that is assigned to a secret may be one: no text for people, no ID, not
 * encrypted and nothing that is put together
 */
function mayBeSecret(text) {
    return (text.length >= MIN_LENGTH &&
        !/\s/.test(text) &&
        !text.includes('${') &&
        !OBJECT_ID.test(text) &&
        !text.startsWith('$/aes-') &&
        !PLACEHOLDER.test(text));
}
/** Decodes base64 to one character per byte. Skips what does not belong there, `atob` alone would throw */
function fromBase64(text) {
    const code = text
        .replace(/=.*/s, '')
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .replace(/[^A-Za-z0-9+/]/g, '');
    return atob(code.length % 4 === 1 ? code.slice(0, -1) : code);
}
/** Reads the bytes of {@link fromBase64} as UTF-8 */
function fromUtf8(bytes) {
    return new TextDecoder().decode(Uint8Array.from(bytes, char => char.charCodeAt(0)));
}
/** The passwords that `Basic <text>` may stand for, none if it is no login: `Basic authentication` */
function basicPasswords(text) {
    const latin1 = fromBase64(text);
    return [fromUtf8(latin1), latin1]
        .filter(login => /^[\x20-\x7e\u00a0-\u024f]+:[\x20-\x7e\u00a0-\u024f]+$/.test(login))
        .map(login => login.substring(login.indexOf(':') + 1));
}
/** A part of an address as it is written and without the `%40` in it */
function urlValues(text) {
    try {
        return [text, decodeURIComponent(text)];
    }
    catch {
        return [text];
    }
}
/**
 * Whether a name ends with a secret word, not only with the same letters: `pass` is one in `pass`, `db_pass` and
 * `mqttPass`, but not in `bypass`
 *
 * @param text the text with the name
 * @param start where the word starts in it
 */
function isOwnWord(text, start) {
    return (!/^pass(?!w)/i.test(text.substring(start, start + 5)) ||
        !/[a-z]/i.test(text.charAt(start - 1)) ||
        /^[a-z]P/.test(text.substring(start - 1, start + 1)));
}
/** Whether a name stands for a secret, e.g. `mqttPassword`; Blockly allows spaces in the names of variables */
function isSecretName(name) {
    const text = name.trim().replace(/\s+/g, '_');
    const match = SECRET_NAME.exec(text);
    return !!match && isOwnWord(text, match.index);
}
/** The whole name of which the end is found: `mqttPassword`, if `Password` starts at `start` */
function wholeName(text, start, end) {
    return /[\w$-]*$/.exec(text.substring(Math.max(0, start - 50), start))[0] + end;
}
/** The secrets in a text, in no order */
function secretPlaces(text) {
    const found = [];
    /** Adds a secret that stands at the end of a match, before `after` more characters */
    const add = (match, secret, values, after = 0, name = '', whole = false) => {
        const end = match.index + match[0].length - after;
        found.push({ start: end - secret.length, end, name, whole, values });
    };
    for (const match of text.matchAll(PRIVATE_KEY)) {
        add(match, match[0], []);
    }
    ASSIGNED.lastIndex = 0;
    for (let match = ASSIGNED.exec(text); match; match = ASSIGNED.exec(text)) {
        if (mayBeSecret(match[3]) && isOwnWord(text, match.index)) {
            const values = [match[3], match[3].replace(/\\(.)/g, '$1')];
            add(match, match[3], values, 1, wholeName(text, match.index, match[1]), true);
        }
        else {
            // `log('token: ' + x); password = '...'`: the quote was the end of a text, not the start of one
            ASSIGNED.lastIndex = match.index + match[1].length;
        }
    }
    for (const match of text.matchAll(IN_URL)) {
        if (!match[1].includes('${') && !PLACEHOLDER.test(match[1])) {
            add(match, match[1], urlValues(match[1]), 1);
        }
    }
    for (const match of text.matchAll(IN_QUERY)) {
        if (mayBeSecret(match[1])) {
            add(match, match[1], urlValues(match[1]));
        }
    }
    for (const match of text.matchAll(HEADER)) {
        const values = match[1] === 'Basic' ? basicPasswords(match[2]) : [match[2]];
        if (match[1] === 'Basic' ? values.length : match[2].length >= 16 && /\d/.test(match[2])) {
            add(match, match[2], values);
        }
    }
    return found;
}
/** The lines of the positions, each line once */
function linesOf(text, positions) {
    const lines = [];
    let line = 1;
    let next = text.indexOf('\n');
    for (const position of positions.sort((a, b) => a - b)) {
        while (next !== -1 && next < position) {
            line++;
            next = text.indexOf('\n', next + 1);
        }
        if (lines[lines.length - 1] !== line) {
            lines.push(line);
        }
    }
    return lines;
}
/** The XML that the Blockly editor appends to the code as a comment in base64, empty if there is none */
function blocklyXml(source) {
    const code = source.trimEnd();
    const last = code.substring(code.lastIndexOf('\n') + 1);
    if (!last.startsWith('//')) {
        return '';
    }
    // as old versions of the editor saved it
    if (last.startsWith('//<xml')) {
        return last.substring(2);
    }
    try {
        const xml = decodeURIComponent(fromBase64(last.substring(2)));
        return xml.startsWith('<xml') ? xml : '';
    }
    catch {
        return '';
    }
}
function unescapeXml(text) {
    return text.replace(/&(?:lt|gt|quot|apos|amp);/g, entity => XML_ENTITIES[entity]);
}
function attribute(attributes, name) {
    return new RegExp(`\\b${name}="([^"]*)"`).exec(attributes)?.[1] || '';
}
/**
 * Finds the secrets in the blocks of a Blockly script. A text gets its name from the block around it, e.g. the one that
 * sets a variable.
 *
 * The secret may also be left in a shadow block: the text that stood in an input stays in the XML when another block,
 * e.g. the one that reads the credential, is plugged in there.
 *
 * @param xml the XML of the Blockly editor
 */
function blockSecrets(xml) {
    const found = [];
    const addSecrets = (id, text) => {
        const places = secretPlaces(text);
        if (places.length) {
            found.push({ id, hidden: false, values: places.flatMap(place => place.values) });
        }
    };
    /** The open blocks, with what names their inputs: the variable or attribute that is set, or names for each input */
    const blocks = [];
    /** The open inputs, with the texts in them and the block that covers the shadow block, if there is one */
    const inputs = [];
    for (const [, closing, tag, attributes, text] of xml.matchAll(XML_TAG)) {
        const empty = attributes.endsWith('/');
        const block = blocks[blocks.length - 1];
        const input = inputs[inputs.length - 1];
        if (tag === 'block' || tag === 'shadow') {
            if (closing) {
                blocks.pop();
                continue;
            }
            const id = unescapeXml(attribute(attributes, 'id'));
            if (tag === 'block' && input?.depth === blocks.length) {
                input.cover = id;
            }
            if (!empty) {
                const type = attribute(attributes, 'type');
                blocks.push({ id, type, shadow: tag === 'shadow', variable: '', names: {} });
            }
        }
        else if (tag === 'value') {
            if (!closing && !empty) {
                const id = attribute(attributes, 'name');
                // the texts that are joined belong to the input that gets the result
                const joined = block?.type === 'text_join' && input?.depth === blocks.length - 1 && input.name;
                const name = block?.names[id] || block?.variable || joined || id;
                inputs.push({ name, texts: [], depth: blocks.length });
            }
            else if (closing) {
                const closed = inputs.pop();
                for (const { id, shadow, value } of closed?.texts || []) {
                    const values = isSecretName(closed.name) && mayBeSecret(value)
                        ? [value]
                        : secretPlaces(value).flatMap(place => [
                            value.substring(place.start, place.end),
                            ...place.values,
                        ]);
                    if (values.length) {
                        const hidden = shadow && closed.cover !== undefined;
                        found.push({ id: hidden ? closed.cover : id, hidden, values });
                    }
                }
            }
        }
        else if (tag === 'mutation' && !closing && block) {
            // the parameters of `sendTo`
            for (const [i, name] of attribute(attributes, 'items').split(',').entries()) {
                block.names[`ARG${i}`] = name;
            }
        }
        else if (tag === 'attribute' && !closing && block) {
            // the attributes of a new object
            block.names[attribute(attributes, 'id')] = attribute(attributes, 'name');
        }
        else if (tag === 'field' && !closing && block) {
            const value = unescapeXml(text);
            const name = attribute(attributes, 'name');
            // the fields of other blocks are no texts, e.g. the name of the variable that is read
            const isText = block.shadow || (block.type.startsWith('text') && name === 'TEXT');
            if (isText && input?.depth === blocks.length - 1) {
                input.texts.push({ id: block.id, shadow: block.shadow, value });
            }
            else if (['VAR', 'ATTR'].includes(name)) {
                block.variable = value;
            }
            else {
                // the code of a JavaScript function is in base64
                addSecrets(block.id, name === 'SCRIPT' ? fromUtf8(fromBase64(value)) : value);
            }
        }
        else if (tag === 'comment' && !closing && block) {
            addSecrets(block.id, unescapeXml(text));
        }
    }
    return found;
}
/**
 * Finds the passwords, tokens and keys in plain text in the source of a script, with their places in it: in their order,
 * and each once, also if it is found in two ways (`token = 'Bearer ...'`)
 *
 * @param source the source of the script
 */
function findPlainSecretPlaces(source) {
    const places = [];
    for (const place of secretPlaces(source).sort((a, b) => a.start - b.start || b.end - a.end)) {
        if (!places.length || place.start >= places[places.length - 1].end) {
            places.push(place);
        }
    }
    return places;
}
/**
 * Finds the passwords, tokens and keys in plain text in the source of a script
 *
 * @param source the source of the script
 * @param engineType the type of the script, e.g. `Blockly`
 */
function findPlainSecrets(source, engineType) {
    return {
        lines: linesOf(source, secretPlaces(source).map(place => place.start)),
        hidden: engineType === 'Blockly' && blockSecrets(blocklyXml(source)).some(match => match.hidden),
    };
}
/**
 * Finds where exactly the passwords, tokens and keys in plain text stand in the source of a script, and the credentials
 * with the same value
 *
 * @param source the source of the script
 * @param findCredentials finds how a script reads a value from the credentials, see `SecretsManager.findValue`
 */
function findPlainSecretRanges(source, findCredentials) {
    return findPlainSecretPlaces(source).map(({ start, end, values }) => {
        const credentials = findCredentials?.(values) || [];
        return credentials.length ? { start, end, credentials } : { start, end };
    });
}
/**
 * Finds the blocks of a Blockly script that have passwords, tokens or keys in plain text
 *
 * @param xml the XML of the Blockly editor
 * @param findCredentials finds how a script reads a value from the credentials, see `SecretsManager.findValue`
 */
function findPlainSecretBlocks(xml, findCredentials) {
    const blocks = new Map();
    // a block that has a secret itself and covers another one: the visible one goes first
    const matches = blockSecrets(xml).sort((a, b) => Number(a.hidden) - Number(b.hidden));
    for (const { id, hidden, values } of matches) {
        const block = blocks.get(id) || (hidden ? { id, hidden } : { id });
        if (hidden && !block.hidden) {
            continue;
        }
        const credentials = findCredentials?.(values) || [];
        if (credentials.length) {
            block.credentials = [...new Set([...(block.credentials || []), ...credentials])];
        }
        blocks.set(id, block);
    }
    return [...blocks.values()];
}
//# sourceMappingURL=plainSecrets.js.map