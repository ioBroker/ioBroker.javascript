const tsc = require('virtual-tsc');
const fs = require('node:fs');
const path = require('node:path');
const { createContext, Script } = require('node:vm');
const { tsCompilerOptions } = require('../build/lib/typescriptSettings');

const assert = require('node:assert').strict;
const {
    scriptIdToTSFilename,
    transformScriptBeforeCompilation,
    transformGlobalDeclarations,
    wrapCompiledGlobalScriptInCommonJsScope,
    wrapCompiledScriptInCommonJsScope,
} = require('../build/lib/typescriptTools');

describe('TypeScript tools', () => {
    describe('transformScriptBeforeCompilation', () => {
        it('wraps the top level in an async function', () => {
            const source = `await wait(100)`;
            const expected = `(async () => { await wait(100); })();`;
            const transformed = transformScriptBeforeCompilation(source, false);
            assert.ok(transformed.includes(expected));
        });

        it('...but only if it is really necessary', () => {
            const source = `log("test")`;
            const expected = `log("test");\nexport {};\n`;
            const transformed = transformScriptBeforeCompilation(source, false);
            assert.equal(transformed, expected);
        });

        it('forces non-global scripts to be treated as modules (part 1)', () => {
            const source = `const foo = 1;`;
            const expected = /^export \{};$/m;
            const transformed = transformScriptBeforeCompilation(source, false);
            assert.match(transformed, expected);
        });

        it('forces non-global scripts to be treated as modules (part 2)', () => {
            const source = `import fs from "fs";
const foo = 1;`;
            const expected = /^export \{};$/m;
            const transformed = transformScriptBeforeCompilation(source, false);
            // There is an import, we don't need an empty export now
            assert.doesNotMatch(transformed, expected);
        });

        it('exports every exportable thing in global scripts', () => {
            // simplified reproduction for #694 (Part 1)
            const source = `
import * as fs from "fs";
class Foo {
    do() { }
}`.trim();
            const expected = `
import * as fs from "fs";
export class Foo {
    do() { }
}`
                .trim();
            const transformed = transformScriptBeforeCompilation(source, true);
            assert.equal(transformed.trim(), expected);
        });

        it('wraps global augmentations in `declare global`', () => {
            // simplified reproduction for #698
            const source = `
interface Date {
    getWeekYear(): number;
}`.trim();
            const expected = `
declare global {
    interface Date {
        getWeekYear(): number;
    }
}
export {};`
                .trim();
            const transformed = transformScriptBeforeCompilation(source, true);
            assert.equal(transformed.trim(), expected);
        });

        it('puts `export` before the other modifiers in global scripts', () => {
            for (const [source, expected] of [
                ['async function load() { }', 'export async function load() { }'],
                ['abstract class Device {\n}', 'export abstract class Device {\n}'],
                ['const enum Level {\n    Low\n}', 'export const enum Level {\n    Low\n}'],
                ['declare const fromScript: number;', 'export declare const fromScript: number;'],
                ['@log\nclass Device {\n}', '@log\nexport class Device {\n}'],
                ['export async function load() { }', 'export async function load() { }'],
            ]) {
                const transformed = transformScriptBeforeCompilation(source, true);
                assert.equal(transformed.replace(/\nexport \{};\n$/, ''), expected);
            }
        });

        it('wraps the top level wherever it awaits', () => {
            for (const source of [
                'const a = await getStateAsync("a");',
                'let a;\na = await getStateAsync("a");',
                'log((await getStateAsync("a")).val);',
                'if (await existsStateAsync("a")) {\n    log("a");\n}',
                'try {\n    await wait(1);\n}\ncatch (e) {\n    log(e);\n}',
                'for (const id of ["a"]) {\n    await wait(1);\n}',
                'for await (const id of ["a"]) {\n    log(id);\n}',
                'const a = `${await getStateAsync("a")}`;',
                'class A extends (await wait(1) as any) {\n}',
            ]) {
                const transformed = transformScriptBeforeCompilation(source, false);
                assert.ok(transformed.startsWith('(async () => {'), `not wrapped: ${source}`);
            }
        });

        it('does not wrap the top level because of an await in a function', () => {
            for (const source of [
                'async function a() {\n    await wait(1);\n}',
                'const a = async () => await wait(1);',
                'on("a", async () => {\n    await wait(1);\n});',
                'class A {\n    async a() {\n        await wait(1);\n    }\n}',
                'const a = {\n    async a() {\n        await wait(1);\n    }\n};',
                '(async () => {\n    for await (const a of [1]) {\n    }\n})();',
            ]) {
                const transformed = transformScriptBeforeCompilation(source, false);
                assert.equal(transformed.replace(/\nexport \{};\n$/, ''), source);
            }
        });
    });

    describe('transformGlobalDeclarations', () => {
        it('wraps export declare statements in `declare global`', () => {
            // simplified reproduction for #694 (Part 2)
            const source = `
import * as fs from "fs";
export declare class Foo {
    do(): void;
}`.trim();
            const expected = `
import * as fs from "fs";
declare global {
    export class Foo {
        do(): void;
    }
}`
                .trim();
            const transformed = transformGlobalDeclarations(source);
            assert.equal(transformed.trim(), expected);
        });

        it('If there is no import statement, `export {};` must be added', () => {
            const source = `
export declare class Foo {
    do(): void;
}`.trim();
            const expected = `
declare global {
    export class Foo {
        do(): void;
    }
}
export {};
`
                .trim();
            const transformed = transformGlobalDeclarations(source);
            assert.equal(transformed.trim(), expected);
        });

        it('should preserve already-existing declare global { ... } blocks', () => {
            const source = `
declare global {
    interface Date {
        getWeekYear(): number;
    }
}`.trim();
            const expected = `
declare global {
    interface Date {
        getWeekYear(): number;
    }
}
export {};`
                .trim();
            const transformed = transformGlobalDeclarations(source);
            assert.equal(transformed.trim(), expected);
        });
    });

    describe('scriptIdToTSFilename', () => {
        it('generates a valid filename from a script ID', () => {
            assert.equal(scriptIdToTSFilename('script.js.foo.bar.baz'), 'foo/bar/baz.ts');
        });
    });
});

/**
 * Regression tests for https://github.com/ioBroker/ioBroker.javascript/issues/2341
 *
 * The global scripts and the script itself run as one `vm.Script`. TypeScript emits the same binding
 * (`const fixturelib_1 = require("fixturelib")`) for every script that imports the same module, so
 * without a scope per script the second one fails with "Identifier has already been declared".
 */
describe('Scope isolation of compiled TypeScript scripts', () => {
    const tsServer = new tsc.Server({ ...tsCompilerOptions, strict: true }, undefined);
    tsServer.provideAmbientDeclarations({
        'fixturelib.d.ts': `declare module "fixturelib" {
    export class Observable<T> {
        constructor(subscribe: (observer: { next(value: T): void }) => void);
    }
}`,
    });

    const IMPORT = `import { Observable } from "fixturelib";
new Observable<string>(observer => observer.next("ok"));`;

    function compile(filename, source, isGlobal) {
        const compiled = tsServer.compile(filename, transformScriptBeforeCompilation(source, isGlobal));
        assert.equal(compiled.success, true, compiled.diagnostics.map(d => d.description).join('\n'));
        return compiled.result;
    }

    function run(code) {
        const context = {
            exports: {},
            require: () => ({
                Observable: class {
                    constructor(subscribe) {
                        subscribe({ next: () => undefined });
                    }
                },
            }),
        };
        new Script(code).runInNewContext(context);
        return context;
    }

    it('fails without isolation (reproduces the issue)', () => {
        const globalCompiled = compile('global.ts', IMPORT, true);
        const localCompiled = compile('local.ts', IMPORT, false);
        assert.throws(() => new Script(`${globalCompiled}\n${localCompiled}`), /already been declared/);
    }).timeout(20000);

    it('lets a global and a normal script import the same module', () => {
        const globalCompiled = compile('global.ts', `${IMPORT}\nfunction fromGlobal() { return "global"; }`, true);
        const localCompiled = compile('local.ts', `${IMPORT}\ndeclare function fromGlobal(): string;\ndeclare let result: string;\nresult = fromGlobal();`, false);

        const context = run(
            `var result;\n${wrapCompiledGlobalScriptInCommonJsScope(globalCompiled)}\n${wrapCompiledScriptInCommonJsScope(localCompiled)}`,
        );
        assert.equal(context.result, 'global');
    }).timeout(20000);

    it('lets two global scripts import the same module and publishes their exports', () => {
        const first = compile('first.ts', `${IMPORT}\nfunction first() { return "one"; }\nlet counter = 1;`, true);
        const second = compile('second.ts', `${IMPORT}\nfunction second() { return "two"; }`, true);

        const context = run(`${wrapCompiledGlobalScriptInCommonJsScope(first)}
${wrapCompiledGlobalScriptInCommonJsScope(second)}
${wrapCompiledScriptInCommonJsScope('counter++; globalThis.result = `${first()}-${second()}-${counter}`;')}`);
        assert.equal(context.result, 'one-two-2');
    }).timeout(20000);

    it('keeps the compiled source on the first line of the wrapper', () => {
        assert.equal(wrapCompiledScriptInCommonJsScope('a;\nb;').split('\n')[0], '(function () {a;');
    });

    it('keeps the line numbers of the combined global scripts', () => {
        // without the wrapper every global script takes its own lines plus the empty line after it
        const source = 'a;\nb;\n';
        const wrapped = wrapCompiledGlobalScriptInCommonJsScope(source);
        assert.equal(`${wrapped}\n`.split('\n').length, `${source}\n`.split('\n').length);
        assert.equal(wrapped.split('\n')[1], 'b;');
    });
});

describe('TypeScript compilation regression tests (non-global scripts)', () => {
    const tsServer = new tsc.Server(tsCompilerOptions, undefined);
    const tsAmbient = {
        'javascript.d.ts': fs.readFileSync(path.join(__dirname, '../src/lib/javascript.d.ts'), 'utf8'),
        'fs.d.ts': `declare module "fs" { }`,
    };
    tsServer.provideAmbientDeclarations(tsAmbient);

    const tests = [
        // Regression test for top-level await in TypeScript #672, 669
        `
import * as fs from "fs";
await wait(100);
`,
        // any statement with `declare` must be hoisted
        // as well as export statements
        // and type/interface/namespace/enum declarations
        `
declare function test(): any;
declare class Test {};
declare interface Foo {};
export const bla = 1;
export { test };
type Foo2 = 1;
interface Foo3 {
    member: any;
}
namespace whatever {}
enum Bar {
    baz = 1,
}
        `,
        // Simplified repro from #677
        `
class Foo {
    private prop: boolean;
    private method() {
        this.prop = true;
    }
}
`,
        // Repro for https://github.com/ioBroker/ioBroker.javascript/pull/663#issuecomment-721645705
        `
const result = $('system.adapter.*.alive');
const arr = [...result];
`,
        // Repro from #705
        `
const foo = 42;

async function bar():Promise<void> {
    return new Promise<void>(() => log(foo.toString()));
}

await bar();
`,
        // the result of a top-level await in a variable
        `
import * as fs from "fs";
interface Limits { max: number }
const limits: Limits = { max: 5 };
const state = await getStateAsync('javascript.0.a');
let sum = 0;
for (const id of ['a', 'b']) {
    sum += (await getStateAsync(id)).val;
}
if (sum > limits.max || state.val) {
    log(sum.toString());
}
`,
    ];

    for (let i = 0; i < tests.length; i++) {
        it(`Test #${i + 1}`, () => {
            const transformedSource = transformScriptBeforeCompilation(tests[i], false);
            const filename = scriptIdToTSFilename(`script.js.test_${i + 1}`);

            const tsCompiled = tsServer.compile(filename, transformedSource);

            assert.equal(tsCompiled.success, true);
        }).timeout(20000);
    }
});

describe('TypeScript compilation regression tests (global scripts)', () => {
    const tsServer = new tsc.Server(tsCompilerOptions, undefined);
    const tsAmbient = {
        'javascript.d.ts': fs.readFileSync(path.join(__dirname, '../src/lib/javascript.d.ts'), 'utf8'),
        'fs.d.ts': `declare module "fs" { }`,
        'otherglobal.d.ts': `
declare global {
    namespace iobJS {
        const what: 1;
    }
};
export {};
`,
    };
    tsServer.provideAmbientDeclarations(tsAmbient);

    const tests = [
        // Regression test for using predefined types in global scripts (https://github.com/ioBroker/ioBroker.javascript/issues/694#issuecomment-721607156)
        `
export type Foo = iobJS.Object & { foo: "bar" };
`,
        // Repro from #686
        `
/** 
* Get the ISO week date year number 
*/
declare global {
    interface Date {
        getWeekYear(): number;
    }
}
Date.prototype.getWeekYear = function () {
    // Create a new date object for the thursday of this week  
    let target: Date = new Date(this.valueOf());
    target.setDate(target.getDate() - ((this.getDay() + 6) % 7) + 3);

    return target.getFullYear();
};

const d = new Date();
d.getWeekYear()
`,
        // Repro from #1106
        `
function test(): void {
    log("test global");
}
`,
        // modifiers before which `export` must be placed
        `
async function loadLimits(): Promise<number> { return 1; }
abstract class Device { abstract name: string; }
const enum Level { Low, High }
declare const fromAnotherScript: number;
`,
    ];

    for (let i = 0; i < tests.length; i++) {
        // for (const i of [1]) {
        it(`Test #${i + 1}`, () => {
            const transformedSource = transformScriptBeforeCompilation(tests[i], true);
            const filename = scriptIdToTSFilename(`script.js.test_${i + 1}`);

            const tsCompiled = tsServer.compile(filename, transformedSource);

            assert.equal(tsCompiled.success, true);
        }).timeout(20000);
    }

    it('other scripts can use an async function, an abstract class and a const enum of a global script', () => {
        const server = new tsc.Server(tsCompilerOptions, undefined);
        server.provideAmbientDeclarations({ 'javascript.d.ts': tsAmbient['javascript.d.ts'] });
        const globalScript = server.compile(
            'global/lib.ts',
            transformScriptBeforeCompilation(
                `async function double(value: number): Promise<number> { return value * 2; }
abstract class Device { constructor(public name: string) {} abstract level(): Level; }
const enum Level { Low = 1, High }`,
                true,
            ),
        );
        assert.equal(globalScript.success, true);
        server.provideAmbientDeclarations({
            'global.d.ts': transformGlobalDeclarations(globalScript.declarations),
        });
        const script = server.compile(
            'common/user.ts',
            transformScriptBeforeCompilation(
                `class Lamp extends Device { level() { return Level.High; } }
const value: number = await double(21);
done([value, new Lamp('lamp').name, new Lamp('lamp').level()]);`,
                false,
            ),
        );
        assert.deepEqual(
            script.diagnostics.map(d => d.description).filter(d => !d.includes("'done'")),
            [],
        );
    }).timeout(20000);

    it('a script gets the values of a global script and awaits at the top level', async () => {
        const server = new tsc.Server(tsCompilerOptions, undefined);
        server.provideAmbientDeclarations({
            'javascript.d.ts': tsAmbient['javascript.d.ts'],
            'done.d.ts': 'declare function done(result: any): void;',
        });
        const globalScript = server.compile(
            'global/lib.ts',
            transformScriptBeforeCompilation(
                `async function double(value: number): Promise<number> { return value * 2; }`,
                true,
            ),
        );
        server.provideAmbientDeclarations({
            'global.d.ts': transformGlobalDeclarations(globalScript.declarations),
        });
        const script = server.compile(
            'common/user.ts',
            transformScriptBeforeCompilation(`const value: number = await double(21);\ndone(value);`, false),
        );
        assert.equal(script.success, true);
        const result = await new Promise((resolve, reject) => {
            const context = createContext({ done: resolve, exports: {} });
            try {
                new Script(
                    `${wrapCompiledGlobalScriptInCommonJsScope(globalScript.result)}\n${wrapCompiledScriptInCommonJsScope(script.result)}`,
                ).runInContext(context);
            } catch (e) {
                reject(e);
            }
        });
        assert.equal(result, 42);
    }).timeout(20000);
});
