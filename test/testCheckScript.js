const assert = require('node:assert').strict;
const tsc = require('virtual-tsc');
const { tsCompilerOptions } = require('../build/lib/typescriptSettings');
const { transformScriptBeforeCompilation } = require('../build/lib/typescriptTools');
const { checkJavaScript, placeInSource } = require('../build/lib/checkScript');

describe('checkScript', () => {
    describe('JavaScript', () => {
        it('accepts a valid script, also with await at the top level', () => {
            assert.deepEqual(checkJavaScript('const a = 1;\nawait wait(10);\nlog(a);'), []);
        });

        it('names the line and column of a syntax error in the source as given', () => {
            const problems = checkJavaScript(['const a = 1;', '', 'log(a +);', 'log(2);'].join('\n'));
            assert.equal(problems.length, 1);
            assert.equal(problems[0].severity, 'error');
            assert.equal(problems[0].line, 3);
            assert.equal(problems[0].column, 8);
            assert.equal(problems[0].sourceLine, 'log(a +);');
            assert.match(problems[0].message, /Unexpected token/);
        });

        it('puts an error at the end of the source at its last line', () => {
            const problems = checkJavaScript('function f() {\n    log(1);\n');
            assert.equal(problems.length, 1);
            assert.equal(problems[0].line, 3);
            assert.match(problems[0].message, /^Unexpected end of the script: a "\{", "\(", "\[" or string is not closed/);
        });

        it('does not run the code', () => {
            globalThis.__checkScriptRan = false;
            assert.deepEqual(checkJavaScript('globalThis.__checkScriptRan = true;'), []);
            assert.equal(globalThis.__checkScriptRan, false);
            delete globalThis.__checkScriptRan;
        });
    });

    describe('TypeScript', () => {
        const tsServer = new tsc.Server(tsCompilerOptions, undefined);
        tsServer.provideAmbientDeclarations({
            'global.d.ts': 'declare function log(text: any): void; declare function wait(ms: number): Promise<void>;',
        });

        /** Compile like the adapter does and give the places of the problems in the source */
        function check(source) {
            const transformed = transformScriptBeforeCompilation(source, false);
            const compiled = tsServer.compile('check.ts', transformed);
            return compiled.diagnostics
                .filter(diagnostic => diagnostic.type === 'error')
                .map(diagnostic => ({
                    ...placeInSource(source, transformed, diagnostic.lineNr, diagnostic.charNr),
                    message: diagnostic.description,
                }));
        }

        it('gives the line of the source although the adapter drops empty lines', () => {
            const source = ['// comment', '', 'const a: number = 1;', '', '', 'const b: string = a;', 'log(b);'].join(
                '\n',
            );
            const [problem, ...rest] = check(source);
            assert.deepEqual(rest, []);
            assert.equal(problem.line, 6);
            assert.equal(problem.column, 7);
            assert.equal(problem.sourceLine, 'const b: string = a;');
            assert.equal(problem.approximate, undefined);
            assert.match(problem.message, /not assignable/);
        });

        it('gives the line and column of the source when the adapter wraps the script for await', () => {
            const source = ['const a = 1;', '', 'await wait(10);', '', 'log(a + missing);'].join('\n');
            const [problem] = check(source);
            assert.equal(problem.line, 5);
            assert.equal(problem.column, 9);
            assert.equal(problem.sourceLine, 'log(a + missing);');
        });

        it('marks a line it cannot tell for sure as approximate', () => {
            const source = 'const a = 1;\n\nlog(a);';
            const place = placeInSource(source, 'something else\nlog(a);\n', 1, 3);
            assert.equal(place.approximate, true);
            assert.equal(place.column, 1);
        });
    });
});
