/**
 * Finds passwords, tokens and keys that stand in plain text in the source of a script, for the system health of admin
 * and for the script editor (#2547). It goes by names and patterns, so it misses some and takes some texts for one that
 * are none. The result tells only where they are, never what they are.
 */

/** Where a script has passwords, tokens or keys in plain text */
export interface PlainSecrets {
    /** The lines in the source, from 1 */
    lines: number[];
    /** Blockly: one is left in a block that is covered by another one, so it is neither visible nor in the code */
    hidden: boolean;
}

/** One password, token or key in plain text, for the script editor */
export interface PlainSecretRange {
    /** Where the text starts in the source, from 0 */
    start: number;
    /** Where it ends, exclusive */
    end: number;
    /** How a script reads the same value from the credentials, e.g. `SECRETS.mail.password` */
    credentials?: string[];
}

/** A block with a password, token or key in plain text, for the Blockly editor */
export interface PlainSecretBlock {
    /** ID of the block */
    id: string;
    /** The secret is left in a text that this block covers, so nobody sees it */
    hidden?: boolean;
    /** How a script reads the same value from the credentials, e.g. `SECRETS.mail.password` */
    credentials?: string[];
}

/** A block with a text that seems to be a secret */
interface BlockMatch {
    id: string;
    hidden: boolean;
    /** What the secret may be: as it is written, and decoded */
    values: string[];
}

/** A text in the source that seems to be a secret */
interface Match {
    /** Where the match starts, e.g. at the name of the variable */
    index: number;
    /** Where the secret itself starts */
    start: number;
    /** Where the secret ends, exclusive */
    end: number;
    /** What the secret may be: as it is written, and decoded */
    values: string[];
}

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
const ASSIGNED = new RegExp(
    String.raw`(${NAME})(?:['"\x60]?\])?['"\x60]?[ \t]{0,20}(?::[ \t]{0,20}string[ \t]{0,20})?[:=][ \t]{0,20}(['"\x60])((?:(?!\2)[^\\\r\n]|\\.){6,2000})\2`,
    'gi',
);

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
const PLACEHOLDER =
    /^(?:(.)\1+|undefined|changeme|(?:your|dein|ihr|mein|my)[_-].*|<.*>|\{.*\}|%.*%|(?:password|passwort|passwd|pass|pwd|pw|kennwort|secret|api[_-]?key|access[_-]?token|token|string):?)$/i;

/** The tags of the Blockly XML that matter here, each with the text behind it */
const XML_TAG = /<(\/?)(block|shadow|value|field|mutation|attribute|comment)\b([^<>]*)>([^<]*)/g;

const XML_ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' };

/**
 * Whether a text that is assigned to a secret may be one: no text for people, no ID, not
 * encrypted and nothing that is put together
 */
function mayBeSecret(text: string): boolean {
    return (
        text.length >= MIN_LENGTH &&
        !/\s/.test(text) &&
        !text.includes('${') &&
        !OBJECT_ID.test(text) &&
        !text.startsWith('$/aes-') &&
        !PLACEHOLDER.test(text)
    );
}

/** The passwords that `Basic <text>` may stand for, none if it is no login: `Basic authentication` */
function basicPasswords(text: string): string[] {
    const bytes = Buffer.from(text, 'base64');
    return [bytes.toString('utf8'), bytes.toString('latin1')]
        .filter(login => /^[\x20-\x7e\u00a0-\u024f]+:[\x20-\x7e\u00a0-\u024f]+$/.test(login))
        .map(login => login.substring(login.indexOf(':') + 1));
}

/** A part of an address as it is written and without the `%40` in it */
function urlValues(text: string): string[] {
    try {
        return [text, decodeURIComponent(text)];
    } catch {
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
function isOwnWord(text: string, start: number): boolean {
    return (
        !/^pass(?!w)/i.test(text.substring(start, start + 5)) ||
        !/[a-z]/i.test(text.charAt(start - 1)) ||
        /^[a-z]P/.test(text.substring(start - 1, start + 1))
    );
}

/** Whether a name stands for a secret, e.g. `mqttPassword`; Blockly allows spaces in the names of variables */
function isSecretName(name: string): boolean {
    const text = name.trim().replace(/\s+/g, '_');
    const match = SECRET_NAME.exec(text);
    return !!match && isOwnWord(text, match.index);
}

/** The secrets in a text, in no order */
function secretMatches(text: string): Match[] {
    const found: Match[] = [];
    const add = (index: number, start: number, length: number, values: string[]): void => {
        found.push({ index, start, end: start + length, values });
    };
    for (const match of text.matchAll(PRIVATE_KEY)) {
        add(match.index, match.index, match[0].length, []);
    }
    ASSIGNED.lastIndex = 0;
    for (let match = ASSIGNED.exec(text); match; match = ASSIGNED.exec(text)) {
        const value = match[3];
        if (mayBeSecret(value) && isOwnWord(text, match.index)) {
            // the value ends before the closing quote
            add(match.index, match.index + match[0].length - 1 - value.length, value.length, [
                value,
                value.replace(/\\(.)/g, '$1'),
            ]);
        } else {
            // `log('token: ' + x); password = '...'`: the quote was the end of a text, not the start of one
            ASSIGNED.lastIndex = match.index + match[1].length;
        }
    }
    for (const match of text.matchAll(IN_URL)) {
        if (!match[1].includes('${') && !PLACEHOLDER.test(match[1])) {
            // the password ends before the @
            const start = match.index + match[0].length - 1 - match[1].length;
            add(match.index, start, match[1].length, urlValues(match[1]));
        }
    }
    for (const match of text.matchAll(IN_QUERY)) {
        if (mayBeSecret(match[1])) {
            const start = match.index + match[0].length - match[1].length;
            add(match.index, start, match[1].length, urlValues(match[1]));
        }
    }
    for (const match of text.matchAll(HEADER)) {
        const start = match.index + match[0].length - match[2].length;
        const values = match[1] === 'Basic' ? basicPasswords(match[2]) : [match[2]];
        if (match[1] === 'Basic' ? values.length : match[2].length >= 16 && /\d/.test(match[2])) {
            add(match.index, start, match[2].length, values);
        }
    }
    return found;
}

/** The lines of the positions, each line once */
function linesOf(text: string, positions: number[]): number[] {
    const lines: number[] = [];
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
function blocklyXml(source: string): string {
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
        const xml = decodeURIComponent(Buffer.from(last.substring(2), 'base64').toString('latin1'));
        return xml.startsWith('<xml') ? xml : '';
    } catch {
        return '';
    }
}

function unescapeXml(text: string): string {
    return text.replace(/&(?:lt|gt|quot|apos|amp);/g, entity => XML_ENTITIES[entity]);
}

function attribute(attributes: string, name: string): string {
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
function blockSecrets(xml: string): BlockMatch[] {
    const found: BlockMatch[] = [];
    const addMatches = (id: string, text: string): void => {
        const matches = secretMatches(text);
        if (matches.length) {
            found.push({ id, hidden: false, values: matches.flatMap(match => match.values) });
        }
    };
    /** The open blocks, with what names their inputs: the variable or attribute that is set, or names for each input */
    const blocks: { id: string; type: string; shadow: boolean; variable: string; names: Record<string, string> }[] = [];
    /** The open inputs, with the texts in them and the block that covers the shadow block, if there is one */
    const inputs: {
        name: string;
        texts: { id: string; shadow: boolean; value: string }[];
        cover?: string;
        depth: number;
    }[] = [];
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
        } else if (tag === 'value') {
            if (!closing && !empty) {
                const id = attribute(attributes, 'name');
                // the texts that are joined belong to the input that gets the result
                const joined = block?.type === 'text_join' && input?.depth === blocks.length - 1 && input.name;
                const name = block?.names[id] || block?.variable || joined || id;
                inputs.push({ name, texts: [], depth: blocks.length });
            } else if (closing) {
                const closed = inputs.pop();
                for (const { id, shadow, value } of closed?.texts || []) {
                    const values =
                        isSecretName(closed!.name) && mayBeSecret(value)
                            ? [value]
                            : secretMatches(value).flatMap(match => [
                                  value.substring(match.start, match.end),
                                  ...match.values,
                              ]);
                    if (values.length) {
                        const hidden = shadow && closed!.cover !== undefined;
                        found.push({ id: hidden ? closed!.cover! : id, hidden, values });
                    }
                }
            }
        } else if (tag === 'mutation' && !closing && block) {
            // the parameters of `sendTo`
            for (const [i, name] of attribute(attributes, 'items').split(',').entries()) {
                block.names[`ARG${i}`] = name;
            }
        } else if (tag === 'attribute' && !closing && block) {
            // the attributes of a new object
            block.names[attribute(attributes, 'id')] = attribute(attributes, 'name');
        } else if (tag === 'field' && !closing && block) {
            const value = unescapeXml(text);
            const name = attribute(attributes, 'name');
            // the fields of other blocks are no texts, e.g. the name of the variable that is read
            const isText = block.shadow || (block.type.startsWith('text') && name === 'TEXT');
            if (isText && input?.depth === blocks.length - 1) {
                input.texts.push({ id: block.id, shadow: block.shadow, value });
            } else if (['VAR', 'ATTR'].includes(name)) {
                block.variable = value;
            } else {
                // the code of a JavaScript function is in base64
                addMatches(block.id, name === 'SCRIPT' ? Buffer.from(value, 'base64').toString('utf8') : value);
            }
        } else if (tag === 'comment' && !closing && block) {
            addMatches(block.id, unescapeXml(text));
        }
    }
    return found;
}

/**
 * Finds the passwords, tokens and keys in plain text in the source of a script
 *
 * @param source the source of the script
 * @param engineType the type of the script, e.g. `Blockly`
 */
export function findPlainSecrets(source: string, engineType?: string): PlainSecrets {
    return {
        lines: linesOf(
            source,
            secretMatches(source).map(match => match.index),
        ),
        hidden: engineType === 'Blockly' && blockSecrets(blocklyXml(source)).some(match => match.hidden),
    };
}

/**
 * Finds where exactly the passwords, tokens and keys in plain text stand in the source of a script
 *
 * @param source the source of the script
 * @param findCredentials finds how a script reads a value from the credentials, see `SecretsManager.findValue`
 */
export function findPlainSecretRanges(
    source: string,
    findCredentials?: (values: string[]) => string[],
): PlainSecretRange[] {
    const ranges: PlainSecretRange[] = [];
    // `password = 'http://user:...@host'` is found twice: the first one that starts stays, with the credentials of both
    for (const { start, end, values } of secretMatches(source).sort((a, b) => a.start - b.start || b.end - a.end)) {
        const credentials = findCredentials?.(values) || [];
        const last = ranges[ranges.length - 1];
        if (last && start < last.end) {
            if (credentials.length) {
                last.credentials = [...new Set([...(last.credentials || []), ...credentials])];
            }
        } else {
            ranges.push(credentials.length ? { start, end, credentials } : { start, end });
        }
    }
    return ranges;
}

/**
 * Finds the blocks of a Blockly script that have passwords, tokens or keys in plain text
 *
 * @param xml the XML of the Blockly editor
 * @param findCredentials finds how a script reads a value from the credentials, see `SecretsManager.findValue`
 */
export function findPlainSecretBlocks(
    xml: string,
    findCredentials?: (values: string[]) => string[],
): PlainSecretBlock[] {
    const blocks = new Map<string, PlainSecretBlock>();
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
