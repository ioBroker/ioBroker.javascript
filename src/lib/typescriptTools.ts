'use strict';

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import {
    type Statement,
    isImportDeclaration,
    isImportEqualsDeclaration,
    isExportDeclaration,
    isExportAssignment,
    isTypeAliasDeclaration,
    isInterfaceDeclaration,
    isModuleDeclaration,
    isEnumDeclaration,
    isClassDeclaration,
    isFunctionDeclaration,
    isVariableStatement,
    isAwaitExpression,
    isClassStaticBlockDeclaration,
    isDecorator,
    isForOfStatement,
    isFunctionLike,
    isPropertyDeclaration,
    forEachChild,
    type Node,
    createSourceFile,
    createPrinter,
    transform,
    ScriptTarget,
    factory,
    SyntaxKind,
    type Modifier,
    NodeFlags,
    NewLineKind,
    type ModuleDeclaration,
    visitNode,
    visitNodes,
    isSourceFile,
    EmitHint,
    type NodeArray,
    type TransformerFactory,
    type SourceFile,
    type TransformationContext,
    type Transformer,
} from 'typescript';
import { matchAll } from './tools';
import type { TsTarget } from '../types';

/**
 * The transformed sources are stored in the ioBroker database and mirrored to disk, so they must
 * not depend on the platform or on a TypeScript default. TypeScript 5 printed CRLF here and
 * TypeScript 6 prints LF - pinning it keeps a compiler update from silently rewriting every script.
 */
const PRINTER_OPTIONS = { newLine: NewLineKind.LineFeed };

/**
 * Resolves all TypeScript lib files for the editor
 *
 * @param targetLib The lib to target (e.g., es2017)
 */
export function resolveTypescriptLibs(targetLib: TsTarget): Record<string, string> {
    const typescriptLibRoot = dirname(require.resolve(`typescript/lib/lib.d.ts`));
    const ret: Record<string, string> = {};

    const libReferenceRegex = /\/\/\/ <reference lib=["']([^"']+)["'] \/>/g;
    const matchAllLibs = (str: string): string[] => matchAll(libReferenceRegex, str).map(groups => groups[0]);

    const libQueue: string[] = [targetLib];
    while (libQueue.length > 0) {
        const libName = libQueue.shift();
        const filename = `lib.${libName}.d.ts`;
        // Read the file and remember it in the return dictionary
        const fileContent = readFileSync(join(typescriptLibRoot, filename), 'utf8');
        ret[filename] = fileContent;
        // If this file references another lib file, we need to load that too.
        // A reference looks like this: /// <reference lib="es2015.core" />
        // Find all libs we have not loaded yet
        matchAllLibs(fileContent)
            .filter(lib => !(`lib.${lib}.d.ts` in ret))
            .forEach(lib => libQueue.push(lib));
    }

    return ret;
}

function normalizeDTSImport(filename: string): string {
    // An import is either...
    // a normal import
    if (filename.endsWith('.d.ts')) {
        return filename;
    }
    // an extensionless import
    if (existsSync(`${filename}.d.ts`)) {
        return `${filename}.d.ts`;
    }
    // or a directory import
    return join(filename, 'index.d.ts');
}

/**
 * Wraps a package's root declarations in `declare module "<pkg>"` if - and only if - they are not a
 * module themselves.
 *
 * This used to be applied to every package. That broke all of them that ship real typings: inside an
 * ambient module declaration TypeScript does not resolve the relative paths a barrel file re-exports
 * from, so every name the package exported became `any` - which is why type inference never worked
 * for e.g. rxjs (https://github.com/ioBroker/ioBroker.javascript/issues/2341). Such a file is now
 * left alone and found through ordinary module resolution.
 *
 * A declaration file without any top-level `import`/`export` is a script, not a module, and
 * `import ... from "<pkg>"` would not accept it. Those still need the wrapper - and having no
 * imports, they cannot suffer from the problem above.
 *
 * A file that only points at other files (`@types/node` is nothing but `/// <reference path>` lines)
 * is left alone as well: the wrapper would cut those references off from the global scope they are
 * meant to populate.
 *
 * @param pkg The package the declarations belong to
 * @param content The content of the root declaration file
 */
function wrapRootTypingsIfNeeded(pkg: string, content: string): string {
    const isModule = /^\s*(?:import|export)\b/m.test(content);
    const isAmbientDeclaration = /^\s*declare module/m.test(content);
    const referencesOtherFiles = /\/\/\/\s*<reference path=/.test(content);

    return isModule || isAmbientDeclaration || referencesOtherFiles
        ? content
        : `declare module "${pkg}" { ${content} }`;
}

/**
 * Finds the package.json of a package on disk.
 *
 * `require.resolve("<pkg>/package.json")` goes through Node's module resolution, and a package with
 * an `exports` map that does not list `./package.json` makes that throw - which is common enough
 * among modern packages to matter. The directories Node would have searched are then looked at
 * directly, which no `exports` map can hide.
 *
 * @param pkg The package to look for
 */
function findPackageJson(pkg: string): string | undefined {
    try {
        return require.resolve(`${pkg}/package.json`);
    } catch {
        // the package may be there but refuse to hand out its manifest
    }

    return (require.resolve.paths(pkg) || [])
        .map(dir => join(dir, pkg, 'package.json'))
        .find(candidate => existsSync(candidate));
}

/**
 * Finds the declaration entry point of a package.
 *
 * A package that ships an `exports` map often keeps the legacy `types` field only as a stub - rxjs 7
 * declares `"types": "index.d.ts"` although no such file exists and the real declarations sit in
 * `./dist/types/`. A candidate therefore only counts if the file is really there
 * (https://github.com/ioBroker/ioBroker.javascript/issues/928).
 *
 * @param packageJson The parsed package.json
 * @param packageRoot The directory that package.json lives in
 */
function findRootTypings(packageJson: Record<string, any>, packageRoot: string): string | undefined {
    const mainExport: unknown = packageJson.exports?.['.'];
    const fromExports =
        mainExport && typeof mainExport === 'object'
            ? ((mainExport as Record<string, any>).types ??
              (mainExport as Record<string, any>).require?.types ??
              (mainExport as Record<string, any>).import?.types ??
              (mainExport as Record<string, any>).default?.types)
            : undefined;

    // the legacy fields come first: they are what a package without an `exports` map has, and where
    // both exist they agree
    return [packageJson.types, packageJson.typings, fromExports].find(
        candidate => typeof candidate === 'string' && existsSync(normalizeDTSImport(join(packageRoot, candidate))),
    );
}

/**
 * Resolves the type declarations of a 3rd party package for the editor and the compiler
 *
 * The declarations are handed to TypeScript as a virtual file system. They are placed under the name
 * the *scripts* import - `node_modules/rxjs/...` - not under the name the package has on disk: the
 * js-controller installs script libraries under an adapter-scoped alias, and TypeScript has to
 * resolve `import ... from "rxjs"` against these files.
 *
 * @param pkg The package whose typings we're interested in
 * @param adapterScopedPackageName the package name on the system
 * @returns The found declarations or undefined if none were found
 */
export function resolveTypings(pkg: string, adapterScopedPackageName: string): Record<string, string> | undefined {
    let packageJsonPath: string | undefined;
    let packageJson: Record<string, any> | undefined;
    let rootTypings: string | undefined;
    let pkgIncludesTypings = true;

    function tryToLoadPackage(name: string): void {
        const found = findPackageJson(name);
        if (!found) {
            return;
        }
        try {
            packageJsonPath = found;
            packageJson = require(found);
            rootTypings = findRootTypings(packageJson as Record<string, any>, dirname(found));
        } catch {
            /* ignore */
        }
    }

    // First, try to resolve the package itself in case it brings its own typings
    tryToLoadPackage(adapterScopedPackageName);

    if (!rootTypings) {
        tryToLoadPackage(pkg);
    }
    // If that didn't work, try again with the @types version of the package
    if (!rootTypings) {
        tryToLoadPackage(`@types/${pkg}`);
        pkgIncludesTypings = false;
    }

    // TODO: If that didn't work, download @types/<packagename> and retry the previous step

    // Nothing to do here since we found no packages
    if (!rootTypings) {
        return undefined;
    }

    if (!packageJsonPath) {
        return undefined;
    }

    const packageRoot: string = dirname(packageJsonPath);
    /**
     * The directory the declarations get in the virtual file system. It has to be the one the
     * `package.json` below is written to, otherwise TypeScript reads that file, follows its `types`
     * entry and finds nothing - which used to leave every import from the package typed as `any`.
     */
    const virtualPackageDir = `node_modules/${pkgIncludesTypings ? '' : '@types/'}${pkg}`;

    // We need to look at everything that names another file of the package: `import ... from "./x"`,
    // `export ... from "./x"`, the side effect import `import "./x"`, `import x = require("./x")`,
    // and `/// <reference path='...' />`.
    //
    // The `m` flag is what makes `^` match every line instead of only the start of the file. Without
    // it, exactly one import per file was followed - and only if it happened to be the first thing in
    // it. For rxjs 6 that collected 6 of its ~800 declaration files.
    //
    // Everything between the keyword and the path is skipped, so the shape of the import does not
    // matter and it may span several lines. `[^;]` stops that at the statement's semicolon, so a
    // match can never run into the next statement.
    const importDtsRegex = /^\s*(?:import|export)\s[^;]*?["'](\.+\/[^"']+)["']/gm;
    const pathReferenceRegex = /\/\/\/ <reference path=["']([^"']+)["'] \/>/g;
    const matchAllImports = (str: string): string[] =>
        [...matchAll(importDtsRegex, str), ...matchAll(pathReferenceRegex, str)].map(groups => groups[0]);

    // the paths are relative to the package.json - we need an absolute path to read the files
    rootTypings = join(packageRoot, rootTypings);
    // some @types packages specify `index` as their typings file instead of `index.d.ts`
    rootTypings = normalizeDTSImport(rootTypings);

    // recursively load all typings, keyed by their location on disk
    const collected = new Map<string, string>();
    const definitionQueue = [rootTypings];
    while (definitionQueue.length > 0) {
        const filename: string = definitionQueue.shift() as string;
        if (collected.has(filename)) {
            continue;
        }
        let fileContent: string;
        try {
            fileContent = readFileSync(filename, 'utf8');
        } catch (e: any) {
            // Without the entry point there is nothing to hand to TypeScript
            if (filename === rootTypings) {
                console.error(`Failed to load definitions for ${pkg}: ${e.toString()}`);
                return undefined;
            }
            // A referenced file was there a moment ago but cannot be read now. Dropping every
            // declaration of the package over one unreadable file would be out of proportion.
            console.warn(`Skipped a definition file of ${pkg}: ${e.toString()}`);
            continue;
        }
        collected.set(filename, fileContent);
        // If this file references another .d.ts file, we need to load that too
        matchAllImports(fileContent)
            // resolve the file relative to the current directory
            .map(file => join(dirname(filename), file))
            // find out the correct path of the file we want to import
            .map(normalizeDTSImport)
            // A package may import something it does not ship declarations for, and the matcher
            // above may pick up a string that only looks like a path
            .filter(file => existsSync(file))
            // Find all libs we have not loaded yet
            .filter(file => !collected.has(file))
            .forEach(file => definitionQueue.push(file));
    }

    // Preserve the on-disk layout relative to each manifest. If the root and a subpath
    // reference the same declaration, both must give it the same virtual path.
    const toVirtualPath = (filename: string): string =>
        normalize(`${virtualPackageDir}/${relative(packageRoot, filename)}`).replace(/\\/g, '/');

    const ret: Record<string, string> = {};
    for (const [filename, fileContent] of collected) {
        ret[toVirtualPath(filename)] =
            filename === rootTypings ? wrapRootTypingsIfNeeded(pkg, fileContent) : fileContent;
    }

    // Give node10 resolution a direct path to the selected declaration entry point. The original
    // manifest may only identify that file through its exports map.
    ret[`${virtualPackageDir}/package.json`] = JSON.stringify({
        name: pkg,
        version: packageJson?.version,
        types: `./${relative(packageRoot, rootTypings).replace(/\\/g, '/')}`,
    });

    // Avoid returning empty declarations
    if (!collected.size) {
        return undefined;
    }
    return ret;
}

/**
 * @param s Statement to check whether it must be hoisted to the top of the file
 * @param isGlobal Whether this is a global script or a normal one
 */
function mustBeHoisted(s: Statement & { modifiers?: Modifier[] }, isGlobal?: boolean): boolean {
    return !!(
        // Import/export statements must be moved to the top
        isImportDeclaration(s) ||
        isImportEqualsDeclaration(s) ||
        isExportDeclaration(s) ||
        isExportAssignment(s) ||
        // as well as many declarations
        isTypeAliasDeclaration(s) ||
        isInterfaceDeclaration(s) ||
        isModuleDeclaration(s) ||
        isEnumDeclaration(s) ||
        (isGlobal &&
            // in global scripts we don't wrap classes and functions, so they can be accessed from non-global scripts
            (isClassDeclaration(s) || isFunctionDeclaration(s))) ||
        // and declare ... / export ... statements
        s.modifiers?.some(s => s.kind === SyntaxKind.DeclareKeyword || s.kind === SyntaxKind.ExportKeyword)
    );
}

/**
 * Checks if a node awaits something at the top level of the script, no matter how deep: `const a = await b()`,
 * `if (await a()) {}`, `for await (...) {}`. An `await` in a function does not count.
 *
 * @param node The node to check
 */
function hasTopLevelAwait(node: Node): boolean {
    if (isAwaitExpression(node) || (isForOfStatement(node) && node.awaitModifier)) {
        return true;
    }
    // These have their own scope. An `await` there is either allowed or an error, wrapping the script changes nothing
    if (
        isFunctionLike(node) ||
        isPropertyDeclaration(node) ||
        isClassStaticBlockDeclaration(node) ||
        isModuleDeclaration(node)
    ) {
        return false;
    }
    return !!forEachChild(node, hasTopLevelAwait);
}

function canBeExported(s: Statement): boolean {
    return (
        // const, let, var
        isVariableStatement(s) ||
        // type, interface, enum, class, function
        isTypeAliasDeclaration(s) ||
        isInterfaceDeclaration(s) ||
        isEnumDeclaration(s) ||
        isClassDeclaration(s) ||
        isFunctionDeclaration(s)
    );
}

function addExportModifier(s: Statement & { modifiers?: Modifier[] }): Statement {
    let modifiers: Modifier[] | undefined;
    // Add export modifiers
    if (!s.modifiers) {
        modifiers = [factory.createModifier(SyntaxKind.ExportKeyword)];
    } else if (!s.modifiers.some(m => m.kind === SyntaxKind.ExportKeyword)) {
        // `export` must be in front of all other modifiers (async, abstract, const, declare), but may follow decorators
        const index = s.modifiers.filter(m => isDecorator(m)).length;
        modifiers = [
            ...s.modifiers.slice(0, index),
            factory.createModifier(SyntaxKind.ExportKeyword),
            ...s.modifiers.slice(index),
        ];
    } else {
        return s;
    }

    if (isVariableStatement(s)) {
        return factory.updateVariableStatement(s, modifiers, s.declarationList);
    }
    if (isTypeAliasDeclaration(s)) {
        return factory.updateTypeAliasDeclaration(s, modifiers, s.name, s.typeParameters, s.type);
    }
    if (isInterfaceDeclaration(s)) {
        return factory.updateInterfaceDeclaration(s, modifiers, s.name, s.typeParameters, s.heritageClauses, s.members);
    }
    if (isEnumDeclaration(s)) {
        return factory.updateEnumDeclaration(s, modifiers, s.name, s.members);
    }
    if (isClassDeclaration(s)) {
        return factory.updateClassDeclaration(s, modifiers, s.name, s.typeParameters, s.heritageClauses, s.members);
    }
    if (isFunctionDeclaration(s)) {
        return factory.updateFunctionDeclaration(
            s,
            modifiers,
            s.asteriskToken,
            s.name,
            s.typeParameters,
            s.parameters,
            s.type,
            s.body,
        );
    }
    return s;
}

function removeDeclareModifier(s: Statement & { modifiers?: Modifier[] }): Statement {
    let modifiers: Modifier[] | undefined;
    // Remove declare modifiers
    if (s.modifiers) {
        modifiers = s.modifiers.filter(m => m.kind !== SyntaxKind.DeclareKeyword);
    } else {
        return s;
    }

    if (isVariableStatement(s)) {
        return factory.updateVariableStatement(s, modifiers, s.declarationList);
    }
    if (isTypeAliasDeclaration(s)) {
        return factory.updateTypeAliasDeclaration(s, modifiers, s.name, s.typeParameters, s.type);
    }
    if (isInterfaceDeclaration(s)) {
        return factory.updateInterfaceDeclaration(s, modifiers, s.name, s.typeParameters, s.heritageClauses, s.members);
    }
    if (isEnumDeclaration(s)) {
        return factory.updateEnumDeclaration(s, modifiers, s.name, s.members);
    }
    if (isClassDeclaration(s)) {
        return factory.updateClassDeclaration(s, modifiers, s.name, s.typeParameters, s.heritageClauses, s.members);
    }
    if (isFunctionDeclaration(s)) {
        return factory.updateFunctionDeclaration(
            s,
            modifiers,
            s.asteriskToken,
            s.name,
            s.typeParameters,
            s.parameters,
            s.type,
            s.body,
        );
    }

    return s;
}

// taken from node_modules\@types\node\globals.d.ts
// the globally available things must be wrapped in `declare global` if the user wants to augment them
const NodeJSGlobals = [
    'Array',
    'ArrayBuffer',
    'Boolean',
    'Buffer',
    'DataView',
    'Date',
    'Error',
    'EvalError',
    'Float32Array',
    'Float64Array',
    'Function',
    'GLOBAL',
    'Infinity',
    'Int16Array',
    'Int32Array',
    'Int8Array',
    'Intl',
    'JSON',
    'Map',
    'Math',
    'NaN',
    'Number',
    'Object',
    'Promise',
    'RangeError',
    'ReferenceError',
    'RegExp',
    'Set',
    'String',
    'Symbol',
    'SyntaxError',
    'TypeError',
    'URIError',
    'Uint16Array',
    'Uint32Array',
    'Uint8Array',
    'Uint8ClampedArray',
    'WeakMap',
    'WeakSet',
    'clearImmediate',
    'clearInterval',
    'clearTimeout',
    'console',
    'decodeURI',
    'decodeURIComponent',
    'encodeURI',
    'encodeURIComponent',
    'escape',
    'eval',
    'global',
    'isFinite',
    'isNaN',
    'parseFloat',
    'parseInt',
    'process',
    'root',
    'setImmediate',
    'setInterval',
    'setTimeout',
    'queueMicrotask',
    'undefined',
    'unescape',
    'gc',
    'v8debug',
];

function isGlobalAugmentation(s: Statement): boolean {
    return !!(
        (isInterfaceDeclaration(s) || isClassDeclaration(s) || isFunctionDeclaration(s)) &&
        s.name &&
        NodeJSGlobals.includes(s.name.text)
    );
}

function wrapInDeclareGlobal(statements: Statement[]): ModuleDeclaration {
    return factory.createModuleDeclaration(
        [factory.createModifier(SyntaxKind.DeclareKeyword)],
        factory.createIdentifier('global'),
        factory.createModuleBlock(statements),
        NodeFlags.GlobalAugmentation,
    );
}

/**
 * Takes a TypeScript script and does the necessary transformations, so it can be compiled properly
 *
 * @param source The original TypeScript source
 * @param isGlobal Whether the transformed script is a global script or not
 */
export function transformScriptBeforeCompilation(source: string, isGlobal?: boolean): string {
    const transformer: TransformerFactory<SourceFile> = (_context: TransformationContext): Transformer<SourceFile> => {
        return (sourceFile: SourceFile) =>
            visitNode(sourceFile, (node: SourceFile): any => {
                if (isSourceFile(node)) {
                    // Wrap all declarations that augment global interfaces in `declare global`
                    const augmentations = node.statements.filter(s => isGlobalAugmentation(s));
                    const nonAugmentations = node.statements.filter(s => !isGlobalAugmentation(s));

                    // If there is no top level await, don't move all the statements around
                    const hasTLA = node.statements.some(s => hasTopLevelAwait(s));
                    // Move all statements to the top of the file that cannot appear in a function body
                    let hoistedStatements = hasTLA
                        ? factory.createNodeArray(nonAugmentations.filter(s => mustBeHoisted(s, isGlobal)))
                        : factory.createNodeArray(nonAugmentations);

                    // The rest gets wrapped
                    const wrappedStatements = hasTLA ? nonAugmentations.filter(s => !mustBeHoisted(s, isGlobal)) : [];

                    // When transforming global scripts, we need to do a couple of things
                    if (isGlobal) {
                        // 1. We need to add an export modifier to everything at the top level that can be exported
                        hoistedStatements = visitNodes(
                            hoistedStatements,
                            // @ts-expect-error s is definitely a Statement
                            s => (canBeExported(s) ? addExportModifier(s) : s),
                        ) as NodeArray<Statement>;
                        // 3. We need to transform the generated declarations to use `declare global` (this will happen in transformGlobalDeclarations)
                    }
                    const needsEmptyExport =
                        // An empty export is necessary when there is no import declaration
                        !node.statements.some(s => isImportDeclaration(s) || isImportEqualsDeclaration(s)) &&
                        // And there is no statement in a global script which had an export modifier added
                        (!(
                            isGlobal &&
                            hoistedStatements.some(
                                // @ts-expect-error s should have modifiers
                                s => s.modifiers?.some(m => m.kind === SyntaxKind.ExportKeyword),
                            )
                        ) ||
                            // Or if there is a `declare global` statement
                            !!augmentations);

                    return factory.updateSourceFile(node, [
                        // Put the hoisted statements at the top (or all of them if there's no top level await)
                        ...hoistedStatements,
                        // Then add everything that augments the global scope
                        ...(augmentations && augmentations.length ? [wrapInDeclareGlobal(augmentations)] : []),
                        ...(hasTLA
                            ? // If there is a top-level await, wrap all non-hoisted statements in (async () => { ... })();
                              [
                                  factory.createExpressionStatement(
                                      factory.createCallExpression(
                                          factory.createArrowFunction(
                                              [factory.createModifier(SyntaxKind.AsyncKeyword)],
                                              undefined,
                                              [],
                                              undefined,
                                              undefined,
                                              factory.createBlock(wrappedStatements),
                                          ),
                                          undefined,
                                          undefined,
                                      ),
                                  ),
                              ]
                            : []),
                        ...(needsEmptyExport
                            ? [
                                  // Put an empty export {}; at the bottom to force TypeScript to treat the script as a module
                                  factory.createExportDeclaration(
                                      undefined, // ModifierLike[] | undefined
                                      false, // isTypeOnly
                                      factory.createNamedExports([]), // NamedExportBindings | undefined
                                      undefined, // moduleSpecifier
                                      undefined, // attributes
                                  ),
                              ]
                            : []),
                    ]);
                }
                return node;
            });
    };

    const sourceFile = createSourceFile('index.ts', source, ScriptTarget.ESNext, /* setParentNodes */ true);

    const result = transform(sourceFile, [transformer]);
    return createPrinter(PRINTER_OPTIONS).printNode(EmitHint.Unspecified, result.transformed[0], sourceFile);
}

/**
 * Takes the global declarations for a TypeScript and wraps export statements in `declare global`
 *
 * @param decl The untransformed global declarations
 */
export function transformGlobalDeclarations(decl: string): string {
    const transformer: TransformerFactory<SourceFile> = (_context: TransformationContext): any => {
        return (sourceFile: SourceFile) =>
            visitNode(sourceFile, (node: SourceFile): SourceFile => {
                if (isSourceFile(node)) {
                    // All non-export-statements stay at the root level, the rest is wrapped in `declare global`
                    const exportStatements = node.statements.filter(
                        // @ts-expect-error s should have modifiers
                        s => s.modifiers?.some(m => m.kind === SyntaxKind.ExportKeyword),
                    );
                    const otherStatements = node.statements.filter(s => !exportStatements.includes(s));

                    const hasExportStatements = exportStatements.length > 0;
                    const hasImport = otherStatements.some(s => isImportDeclaration(s) || isImportEqualsDeclaration(s));

                    return factory.updateSourceFile(node, [
                        ...otherStatements,
                        ...(hasExportStatements
                            ? [wrapInDeclareGlobal(exportStatements.map(s => removeDeclareModifier(s)))]
                            : []),
                        ...(hasImport
                            ? [] // If there is an import, the script is already treated as a module
                            : [
                                  // Otherwise, put an empty export {}; at the bottom to force TypeScript to treat the script as a module
                                  factory.createExportDeclaration(
                                      undefined,
                                      false,
                                      factory.createNamedExports([]),
                                      undefined,
                                      undefined,
                                  ),
                              ]),
                    ]);
                }

                return node;
            });
    };

    const sourceFile = createSourceFile('index.d.ts', decl, ScriptTarget.ESNext, /* setParentNodes */ true);

    const result = transform(sourceFile, [transformer]);
    return createPrinter(PRINTER_OPTIONS).printNode(EmitHint.Unspecified, result.transformed[0], sourceFile);
}

/**
 * Isolates the module-local bindings emitted by TypeScript while retaining access to globals
 * provided by ioBroker's shared scripts. Calling the wrapper with `exports` also matches the
 * top-level `this` value a CommonJS module normally receives.
 *
 * The compiled source starts on the wrapper's first line so existing line-number correction
 * remains valid.
 *
 * @param source The JavaScript emitted for a non-global TypeScript script
 */
export function wrapCompiledScriptInCommonJsScope(source: string): string {
    return `(function () {${source}\n}).call(exports);`;
}

/**
 * Isolates one compiled global TypeScript script from all other compiled scripts and publishes
 * its transformed exports as ioBroker globals. Accessors preserve updates to exported variables.
 *
 * The wrapper only occupies the first line of the source and the line after it - the one that is
 * empty without the wrapper -, so the line numbers in the combined global scripts stay the same.
 *
 * @param source The JavaScript emitted for a global TypeScript script
 */
export function wrapCompiledGlobalScriptInCommonJsScope(source: string): string {
    // TypeScript ends its output with a new line; without one, a trailing line comment would swallow the wrapper
    const body = source.endsWith('\n') ? source : `${source}\n`;
    return (
        `(function () { const scriptExports = {}; (function (exports) {${body}` +
        '}).call(globalThis, scriptExports); for (const key of Object.keys(scriptExports)) { if (key === "__esModule") continue; ' +
        'Object.defineProperty(globalThis, key, { configurable: true, enumerable: true, get: () => scriptExports[key], set: value => { scriptExports[key] = value; } }); } }).call(globalThis);'
    );
}

/**
 * Translates a script ID to a filename for the compiler
 *
 * @param scriptID The ID of the script
 */
export function scriptIdToTSFilename(scriptID: string): string {
    return `${scriptID.replace(/^script.js./, '').replace(/\./g, '/')}.ts`;
}
