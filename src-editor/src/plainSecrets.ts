import type { editor, IPosition } from 'monaco-editor';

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
    translate: (text: string, ...args: string[]) => string,
): editor.IMarkerData[] {
    return secrets.map(({ start, end, credentials }) => {
        const from = positionAt(start);
        const to = positionAt(end);
        return {
            severity: WARNING,
            message: credentials?.length
                ? translate('plain_secret_stored', credentials.join(', '))
                : translate('plain_secret'),
            startLineNumber: from.lineNumber,
            startColumn: from.column,
            endLineNumber: to.lineNumber,
            endColumn: to.column,
        };
    });
}
