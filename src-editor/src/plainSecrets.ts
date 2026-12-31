import type { editor, IPosition } from 'monaco-editor';

/** So long after the last change passwords in plain text are searched */
export const PLAIN_SECRETS_DELAY = 1000;

/** Owner of the markers in Monaco, to tell them from the ones of TypeScript */
export const PLAIN_SECRETS_OWNER = 'plainSecrets';

/** A password, token or key in plain text, as the adapter answers to `findPlainSecrets`. It never sends the value. */
export interface PlainSecret {
    /** Where the text starts in the source, from 0 */
    start: number;
    /** Where it ends, exclusive */
    end: number;
    /** How a script reads the same value from the credentials, e.g. `SECRETS.mail.password` */
    credentials?: string[];
}

/** A block with a password, token or key in plain text, as the adapter answers to `findPlainSecrets` for Blockly */
export interface PlainSecretBlock {
    /** ID of the block */
    id: string;
    /** The secret is left in a text that this block covers */
    hidden?: boolean;
    /** How a script reads the same value from the credentials, e.g. `SECRETS.mail.password` */
    credentials?: string[];
}

type Translate = (text: string, ...args: string[]) => string;

/**
 * The instance to ask, without `system.adapter.`: the own one of the script first, because each one decides whether its
 * scripts may read the credentials. Empty if none runs.
 *
 * @param engine The instance of the script, e.g. `system.adapter.javascript.0`
 * @param runningInstances The javascript instances and whether they run
 */
export function plainSecretsInstance(engine?: string, runningInstances?: Record<string, boolean>): string {
    const instance =
        engine && runningInstances?.[engine]
            ? engine
            : Object.keys(runningInstances || {}).find(id => runningInstances?.[id]);
    return instance?.replace('system.adapter.', '') || '';
}

/** What to tell the user about a password, token or key in plain text */
export function plainSecretText(secret: { hidden?: boolean; credentials?: string[] }, translate: Translate): string {
    if (secret.hidden) {
        return translate('plain_secret_hidden');
    }
    return secret.credentials?.length
        ? translate('plain_secret_stored', secret.credentials.join(', '))
        : translate('plain_secret');
}

/**
 * Breaks a text into lines, because the bubble of a Blockly warning does not do it
 *
 * @param text The text
 * @param width So many characters fit into a line
 */
export function wrapText(text: string, width = 50): string {
    const lines: string[] = [];
    let line = '';
    // Chinese has no spaces: there every character may be the last one of a line
    for (const word of text.match(/[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+\s*|\s+/g) || []) {
        if (line && (line + word).trimEnd().length > width) {
            lines.push(line.trimEnd());
            line = '';
        }
        line += word;
    }
    return [...lines, line.trimEnd()].join('\n');
}

/** `MarkerSeverity.Warning` of Monaco, which is loaded only when it is needed */
const WARNING = 4;

/**
 * The yellow markers for the passwords, tokens and keys in plain text
 *
 * @param secrets The answer of the adapter
 * @param positionAt Converts an offset in the source to a line and column
 * @param translate Translates a text and fills in the arguments
 */
export function plainSecretMarkers(
    secrets: PlainSecret[],
    positionAt: (offset: number) => IPosition,
    translate: Translate,
): editor.IMarkerData[] {
    return secrets.map(secret => {
        const from = positionAt(secret.start);
        const to = positionAt(secret.end);
        return {
            severity: WARNING,
            message: plainSecretText(secret, translate),
            startLineNumber: from.lineNumber,
            startColumn: from.column,
            endLineNumber: to.lineNumber,
            endColumn: to.column,
        };
    });
}
