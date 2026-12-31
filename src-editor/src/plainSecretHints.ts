/**
 * Marks passwords, tokens and keys in plain text in the code editor (#2547). What counts as one is decided by the same
 * code as for the system health of admin (`src/lib/plainSecrets.ts`). If the central credential store has a credential
 * with a similar name, the hint names it, and a quick fix puts it in place of the text.
 *
 * The browser knows only the names of the credentials and of their fields, so they are compared by name, never by value.
 */
import type * as monacoEditor from 'monaco-editor';
import { I18n } from '@iobroker/gui-components';
import { findPlainSecretPlaces, type PlainSecretPlace } from '../../src/lib/plainSecrets';

/** A credential of the central store, without its values */
export interface Credential {
    name: string;
    fields: string[];
}

const MARKER_OWNER = 'iobroker-plain-secrets';

/** The markers are renewed so long after the last key, in ms */
const DELAY = 300;

/** So many characters before and after the secret are searched for the name of a credential */
const CONTEXT = 200;

/** Words that say nothing about what a password is for */
const COMMON_WORDS = new Set(
    (
        'password passwort passwd pass pwd secret secrets api key apikey access token credential credentials ' +
        'user username usr login name account const let var string http https www com net org local localhost ' +
        'get post set url uri host port address config cfg options opts settings params data headers header ' +
        'authorization basic bearer the for and new log'
    ).split(' '),
);

/** The words of a name or a text that tell what it is about: `mqttPassword` => `mqtt` */
function words(text: string): string[] {
    return text
        .replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2')
        .toLowerCase()
        .split(/[^\p{L}\d]+/u)
        .filter(word => word.length > 2 && !/^\d+$/.test(word) && !COMMON_WORDS.has(word));
}

/** Whether two texts have a word in common, also a short form of it: `cam` and `Camera` */
function haveCommonWord(a: string[], b: string[]): boolean {
    return a.some(x => b.some(y => x.startsWith(y) || y.startsWith(x)));
}

function normalized(name: string): string {
    return name.toLowerCase().replace(/[^\p{L}\d]/gu, '');
}

/** The expression that reads the secret of a credential, empty if none of its fields is one */
function expressionOf(credential: Credential): string {
    const field = ['password', 'key'].find(name => credential.fields.includes(name));
    if (!field) {
        return '';
    }
    return /^[A-Za-z_$][\w$]*$/.test(credential.name)
        ? `SECRETS.${credential.name}.${field}`
        : `SECRETS['${credential.name.replace(/[\\']/g, '\\$&')}'].${field}`;
}

/**
 * The credentials that a secret may belong to, as expressions like `SECRETS.Mail.password`. The name of the variable
 * counts more than what else stands in the line, and only the best ones are returned.
 *
 * @param source the source of the script
 * @param place where the secret is
 * @param credentials the credentials of the central store
 */
export function matchingCredentials(source: string, place: PlainSecretPlace, credentials: Credential[]): string[] {
    const before = source.substring(Math.max(0, place.start - CONTEXT), place.start);
    const after = source.substring(place.end, place.end + CONTEXT);
    const nameWords = words(place.name);
    const lineWords = words(`${before.substring(before.lastIndexOf('\n') + 1)} ${after.split(/[\r\n]/, 1)[0]}`);

    const rated = credentials.map(credential => {
        const own = words(credential.name);
        let rate = 0;
        if (place.name && normalized(place.name) === normalized(credential.name)) {
            rate = 3;
        } else if (haveCommonWord(nameWords, own)) {
            rate = 2;
        } else if (haveCommonWord(lineWords, own)) {
            rate = 1;
        }
        return { rate, expression: expressionOf(credential) };
    });
    const best = Math.max(0, ...rated.filter(({ expression }) => expression).map(({ rate }) => rate));
    return best ? rated.filter(({ rate, expression }) => expression && rate === best).map(r => r.expression) : [];
}

/** The range of a secret; for a whole text with its quotes */
function rangeOf(model: monacoEditor.editor.ITextModel, place: PlainSecretPlace): monacoEditor.IRange {
    const quote = place.whole ? 1 : 0;
    const start = model.getPositionAt(place.start - quote);
    const end = model.getPositionAt(place.end + quote);
    return {
        startLineNumber: start.lineNumber,
        startColumn: start.column,
        endLineNumber: end.lineNumber,
        endColumn: end.column,
    };
}

/**
 * Whether the text in quotes at a position is one of the code: not in a comment, and not in another text, like the
 * token in `'{"token": "..."}'`
 */
function isTextOfCode(
    monaco: typeof monacoEditor,
    model: monacoEditor.editor.ITextModel,
    range: monacoEditor.IRange,
): boolean {
    const code = model.getValueInRange({ ...range, startLineNumber: 1, startColumn: 1 });
    const line = monaco.editor.tokenize(code, model.getLanguageId())[range.startLineNumber - 1];
    return !!line?.some(token => token.offset === range.startColumn - 1 && token.type.startsWith('string'));
}

/**
 * A change of the text for a code action. The Monaco in `public/vs` (0.33) is older than its types and has other names
 * for the same: `edit` and `modelVersionId`. Both are set, so that it works with a new one too.
 */
function textEditOf(
    model: monacoEditor.editor.ITextModel,
    textEdit: monacoEditor.languages.TextEdit,
): monacoEditor.languages.IWorkspaceTextEdit {
    const versionId = model.getVersionId();
    const edit = { resource: model.uri, textEdit, versionId, edit: textEdit, modelVersionId: versionId };
    return edit;
}

/** What {@link registerPlainSecretHints} returns */
export interface PlainSecretHints extends monacoEditor.IDisposable {
    /** Renews the markers, e.g. because the credentials are known now */
    update: () => void;
}

/**
 * Marks the secrets in plain text in an editor as long as it exists, and offers to replace them
 *
 * @param editor the editor
 * @param monaco Monaco
 * @param getCredentials returns the credentials that are known at the moment
 */
export function registerPlainSecretHints(
    editor: monacoEditor.editor.IStandaloneCodeEditor,
    monaco: typeof monacoEditor,
    getCredentials: () => Credential[],
): PlainSecretHints {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const update = (): void => {
        if (timer) {
            clearTimeout(timer);
            timer = null;
        }
        const model = editor.getModel();
        if (!model) {
            return;
        }
        const source = model.getValue();
        const markers = findPlainSecretPlaces(source).map(place => {
            const matching = matchingCredentials(source, place, getCredentials());
            return {
                ...rangeOf(model, place),
                severity: monaco.MarkerSeverity.Info,
                source: 'ioBroker',
                message:
                    I18n.t('plainSecret_hint') +
                    (matching.length ? `\n${I18n.t('plainSecret_matching', matching.join(', '))}` : ''),
            };
        });
        monaco.editor.setModelMarkers(model, MARKER_OWNER, markers);
    };

    const disposables = [
        editor.onDidChangeModel(update),
        editor.onDidChangeModelContent(() => {
            if (timer) {
                clearTimeout(timer);
            }
            timer = setTimeout(update, DELAY);
        }),
        monaco.languages.registerCodeActionProvider(['javascript', 'typescript'], {
            provideCodeActions: (model, range) => {
                // The provider is asked for every editor of the page
                if (model !== editor.getModel() || editor.getOption(monaco.editor.EditorOption.readOnly)) {
                    return { actions: [], dispose: () => {} };
                }
                const source = model.getValue();
                const actions = findPlainSecretPlaces(source)
                    .filter(place => place.whole)
                    .map(place => ({ place, range: rangeOf(model, place) }))
                    .filter(
                        secret =>
                            monaco.Range.areIntersectingOrTouching(secret.range, range) &&
                            isTextOfCode(monaco, model, secret.range),
                    )
                    .flatMap(secret =>
                        matchingCredentials(source, secret.place, getCredentials()).map(expression => ({
                            title: I18n.t('plainSecret_replace', expression),
                            kind: 'quickfix',
                            diagnostics: monaco.editor
                                .getModelMarkers({ owner: MARKER_OWNER, resource: model.uri })
                                .filter(marker => monaco.Range.equalsRange(marker, secret.range)),
                            edit: { edits: [textEditOf(model, { range: secret.range, text: expression })] },
                        })),
                    );
                return { actions, dispose: () => {} };
            },
        }),
    ];
    update();

    return {
        update,
        dispose: () => {
            if (timer) {
                clearTimeout(timer);
            }
            disposables.forEach(disposable => disposable.dispose());
        },
    };
}
