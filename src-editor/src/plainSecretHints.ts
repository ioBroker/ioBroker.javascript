/**
 * Marks passwords, tokens and keys in plain text in the code editor (#2547). What counts as one is decided by the same
 * code as for the system health of admin (`src/lib/plainSecrets.ts`). If the central credential store has a credential
 * with the same value or a similar name, the hint names it, and a quick fix puts it in place of the text.
 *
 * The browser knows only the names of the credentials and of their fields. So it compares the names itself, and asks the
 * adapter for the ones with the same value.
 */
import type * as monacoEditor from 'monaco-editor';
import { I18n } from '@iobroker/gui-components';
import { findPlainSecretPlaces, type PlainSecretPlace, type PlainSecretRange } from '../../src/lib/plainSecrets';
import { PLAIN_SECRETS_DELAY, PLAIN_SECRETS_OWNER, plainSecretText } from './plainSecrets';

/** A credential of the central store, without its values */
export interface Credential {
    name: string;
    fields: string[];
}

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
 * @param findStored asks the adapter which secrets in a source are stored in the credentials already
 */
export function registerPlainSecretHints(
    editor: monacoEditor.editor.IStandaloneCodeEditor,
    monaco: typeof monacoEditor,
    getCredentials: () => Credential[],
    findStored?: (source: string) => Promise<PlainSecretRange[]>,
): PlainSecretHints {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let askTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    /** The last answer of the adapter: it counts only for the very source that was asked for */
    let stored: { source: string; credentials: Map<number, string[]> } | null = null;

    /** The credentials with the same value as a secret */
    const storedCredentials = (source: string, place: PlainSecretPlace): string[] =>
        (stored?.source === source && stored.credentials.get(place.start)) || [];

    const setMarkers = (model: monacoEditor.editor.ITextModel, source: string, places: PlainSecretPlace[]): void =>
        monaco.editor.setModelMarkers(
            model,
            PLAIN_SECRETS_OWNER,
            places.map(place => {
                const credentials = storedCredentials(source, place);
                const matching = credentials.length ? [] : matchingCredentials(source, place, getCredentials());
                return {
                    ...rangeOf(model, place),
                    severity: monaco.MarkerSeverity.Info,
                    source: 'ioBroker',
                    message:
                        plainSecretText({ credentials }, I18n.t) +
                        (matching.length ? `\n${I18n.t('plainSecret_matching', matching.join(', '))}` : ''),
                };
            }),
        );

    const ask = async (): Promise<void> => {
        const model = editor.getModel();
        const source = model?.getValue() || '';
        const places = findPlainSecretPlaces(source);
        if (!model || !places.length) {
            return;
        }
        const answer = await findStored!(source);
        // if the text was changed in the meantime, the next question is planned already
        if (!disposed && model === editor.getModel() && model.getValue() === source) {
            stored = { source, credentials: new Map(answer.map(secret => [secret.start, secret.credentials || []])) };
            setMarkers(model, source, places);
        }
    };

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
        setMarkers(model, source, findPlainSecretPlaces(source));

        if (askTimer) {
            clearTimeout(askTimer);
        }
        if (findStored) {
            askTimer = setTimeout(() => {
                askTimer = null;
                ask().catch((e: unknown) => console.error(`Cannot compare the credentials: ${e as Error}`));
            }, PLAIN_SECRETS_DELAY);
        }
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
                    .flatMap(secret => {
                        const credentials = storedCredentials(source, secret.place);
                        const expressions = credentials.length
                            ? credentials
                            : matchingCredentials(source, secret.place, getCredentials());
                        return expressions.map(expression => ({
                            title: I18n.t('plainSecret_replace', expression),
                            kind: 'quickfix',
                            diagnostics: monaco.editor
                                .getModelMarkers({ owner: PLAIN_SECRETS_OWNER, resource: model.uri })
                                .filter(marker => monaco.Range.equalsRange(marker, secret.range)),
                            edit: { edits: [textEditOf(model, { range: secret.range, text: expression })] },
                        }));
                    });
                return { actions, dispose: () => {} };
            },
        }),
    ];
    update();

    return {
        update,
        dispose: () => {
            disposed = true;
            if (timer) {
                clearTimeout(timer);
            }
            if (askTimer) {
                clearTimeout(askTimer);
            }
            disposables.forEach(disposable => disposable.dispose());
        },
    };
}
