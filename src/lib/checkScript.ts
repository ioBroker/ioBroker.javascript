/**
 * Check a script without running it (message `checkScript`): the syntax of a JavaScript, the diagnostics of the
 * TypeScript compiler for a TypeScript. The places are given in the source as written, not in the form the adapter
 * compiles.
 */
import { Script } from 'node:vm';

/** A problem the check found, at its place in the given source (lines and columns from 1) */
export interface ScriptProblem {
    severity: 'error' | 'warning';
    line: number;
    column: number;
    message: string;
    /** The line of the source */
    sourceLine: string;
    /** The line could not be found in the source exactly: it is the nearest line found */
    approximate?: true;
}

/** File name of the checked code in the syntax errors of `node:vm` */
const CHECK_FILENAME = 'check.js';

/**
 * Check the syntax of a JavaScript the way the adapter compiles it: wrapped into an async function, so that
 * `await` is allowed at the top level (see `createVM`). Nothing is run.
 *
 * @param source the source of the script
 * @returns the syntax error, if any
 */
export function checkJavaScript(source: string): ScriptProblem[] {
    try {
        new Script(`(async () => {\n${source}\n})();`, { filename: CHECK_FILENAME });
        return [];
    } catch (err: unknown) {
        return [syntaxErrorProblem(err, source)];
    }
}

/**
 * The place of a syntax error of `node:vm`, which names it in the first lines of the stack: `check.js:<line>`, the
 * line and a `^` under the column.
 *
 * @param err the error thrown by `new Script`
 * @param source the source without the wrapper, which adds one line before it
 */
function syntaxErrorProblem(err: unknown, source: string): ScriptProblem {
    const sourceLines = source.split('\n');
    const stack = String((err as Error)?.stack || '').split('\n');
    const found = stack[0]?.match(new RegExp(`^${CHECK_FILENAME.replace('.', '\\.')}:(\\d+)$`));
    const caret = stack[2]?.indexOf('^') ?? -1;
    let line = found ? parseInt(found[1], 10) - 1 : 1;
    let column = caret >= 0 ? caret + 1 : 1;
    let message = (err as Error)?.message || String(err);
    if (line < 1) {
        line = 1;
        column = 1;
    } else if (line > sourceLines.length) {
        // In the closing line of the wrapper: the script ends inside a block, call or string
        line = sourceLines.length;
        column = sourceLines[line - 1].length + 1;
        message = `Unexpected end of the script: a "{", "(", "[" or string is not closed (${message})`;
    }
    return {
        severity: 'error',
        line,
        column,
        message,
        sourceLine: sourceLines[line - 1] ?? '',
    };
}

/**
 * For each line of the compiled form of a TypeScript, the line of the source it comes from (from 0), found by its
 * text. The adapter prints the script again before it compiles it (see `transformScriptBeforeCompilation`): empty
 * lines are dropped, statements are indented or moved to the top when the script awaits at the top level.
 *
 * @param source the source as written
 * @param compiled the source as compiled
 */
function lineMap(source: string, compiled: string): (number | undefined)[] {
    const sourceLines = source.split('\n').map(line => line.trim());
    const map: (number | undefined)[] = [];
    let next = 0;
    compiled.split('\n').forEach((line, index) => {
        const text = line.trim();
        if (!text) {
            return;
        }
        let found = sourceLines.indexOf(text, next);
        if (found !== -1) {
            next = found + 1;
        } else {
            // Moved: only a line that appears once can be told
            found = sourceLines.indexOf(text);
            if (found !== -1 && sourceLines.indexOf(text, found + 1) !== -1) {
                found = -1;
            }
        }
        if (found !== -1) {
            map[index] = found;
        }
    });
    return map;
}

/**
 * The place in the source of a place in the compiled form of a TypeScript.
 *
 * @param source the source as written
 * @param compiled the source as compiled
 * @param lineNr line in the compiled form (from 1)
 * @param charNr column in the compiled form (from 1)
 */
export function placeInSource(
    source: string,
    compiled: string,
    lineNr: number,
    charNr: number,
): { line: number; column: number; sourceLine: string; approximate?: true } {
    const sourceLines = source.split('\n');
    const compiledLines = compiled.split('\n');
    const map = lineMap(source, compiled);
    const index = Math.max(0, lineNr - 1);
    const mapped = map[index];
    if (mapped !== undefined) {
        // The indentation may differ
        const indent = (text: string): number => text.length - text.trimStart().length;
        const column = charNr - indent(compiledLines[index] || '') + indent(sourceLines[mapped]);
        return { line: mapped + 1, column: Math.max(1, column), sourceLine: sourceLines[mapped] };
    }
    // The nearest line above that was found, and as many lines further as in the compiled form
    let above = index - 1;
    while (above >= 0 && map[above] === undefined) {
        above--;
    }
    const line = Math.min(sourceLines.length, above >= 0 ? map[above]! + 1 + (index - above) : lineNr);
    return {
        line: Math.max(1, line),
        column: 1,
        sourceLine: sourceLines[Math.max(1, line) - 1] ?? '',
        approximate: true,
    };
}
