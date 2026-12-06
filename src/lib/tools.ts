// import { readdirSync, statSync } from 'node:fs';
// import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { Agent } from 'node:https';
import type { AxiosRequestConfig, ResponseType } from 'axios';

/**
 * Tests whether the given variable is a real object and not an Array
 *
 * @param it The variable to test
 */
export function isObject(it: any): boolean {
    // This is necessary because:
    // typeof null === 'object'
    // typeof [] === 'object'
    // [] instanceof Object === true
    return Object.prototype.toString.call(it) === '[object Object]';
}

/**
 * Tests whether the given variable is really an Array
 *
 * @param it The variable to test
 */
export function isArray(it: any): boolean {
    return Array.isArray(it);
}

/**
 * Finds all matches of a regular expression and returns the matched groups
 *
 * @param regex The regular expression to match against the string
 * @param string The string to test
 */
export function matchAll(regex: RegExp, string: string): string[][] {
    const ret: string[][] = [];
    let match: RegExpExecArray | null;
    do {
        match = regex.exec(string);
        if (match) {
            ret.push(match.slice(1));
        }
    } while (match);

    return ret;
}

/**
 * Enumerates all files matching a given predicate
 *
 * @param rootDir The directory to start in
 * @param predicate A function that takes a filename and returns true if the file should be included
 */
/*export function enumFilesRecursiveSync(rootDir: string, predicate: (filename: string) => boolean): string[] {
    const ret: string[] = [];
    try {
        const filesAndDirs = readdirSync(rootDir);
        for (const f of filesAndDirs) {
            const fullPath = join(rootDir, f);

            if (statSync(fullPath).isDirectory()) {
                Array.prototype.push.apply(ret, enumFilesRecursiveSync(fullPath, predicate));
            } else if (typeof predicate === 'function' && predicate(fullPath)) {
                ret.push(fullPath);
            }
        }
    } catch (err: unknown) {
        console.error(`Cannot read directory: "${rootDir}": ${err as Error}`);
    }

    return ret;
}*/

/**
 * Promisifies a callback-style function with parameters (err, result)
 *
 * @param  fn The callback-style function to promisify
 * @param context The value of `this` in the function
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export function promisify(fn: Function, context?: any): (...args: any[]) => Promise<any> {
    return function (...args) {
        // @ts-expect-error We want this behavior
        context = context || this;
        return new Promise((resolve, reject) => {
            try {
                fn.apply(context, [
                    ...args,
                    (error: Error | string | null, result: null) => {
                        if (error) {
                            if (typeof error === 'string') {
                                return reject(new Error(error));
                            }
                            return reject(error);
                        }
                        return resolve(result);
                    },
                ]);
            } catch (error: unknown) {
                reject(error instanceof Error ? error : new Error(String(error)));
            }
        });
    };
}

/**
 * Promisifies a callback-style function without an error parameter
 *
 * @param fn The callback-style function to promisify
 * @param context The value of `this` in the function
 */
/*
// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
export function promisifyNoError(fn: Function, context: any): (...args: any[]) => Promise<any> {
    return function (...args) {
        // @ts-expect-error We want this behavior
        context = context || this;
        return new Promise(resolve => {
            try {
                fn.apply(context, [...args, (result: any) => resolve(result)]);
            } catch {
                resolve(null); // what to do in this case??
            }
        });
    };
}*/

/**
 * Creates an MD5 hash of a script source which can be used to check whether the source of a compiled language changed
 *
 * @param source The source code to hash
 */
export function hashSource(source: string | Buffer): string {
    return createHash('md5').update(source).digest('hex');
}

/**
 * Escapes every RegExp metacharacter, so the text can be interpolated into a pattern as a literal.
 *
 * Script IDs and file names are built from names the user chooses freely. A name like `Lampe (Flur)`
 * is perfectly valid, but pasted into a pattern unescaped it either throws a `SyntaxError` or
 * silently changes what the pattern matches.
 *
 * @param text The text to use literally inside a regular expression
 */
export function escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&');
}

/**
 * The state as a script gets it: a copy, with the value of an array or object state parsed from its JSON.
 *
 * `state` is usually a cached one, so it is never changed and never handed out itself. The parsed value used to
 * be written into the cache: an array a script sorted stayed sorted for every later `getState()`, until the
 * instance restarted (#1758), and `setStateChanged()` compared the JSON it writes with that array, so it always
 * wrote.
 *
 * @param state the state, e.g. from the cache
 * @param commonType `common.type` of the object of the state
 * @param onParseError called if the value of an array or object state is no valid JSON; the copy keeps the text
 * @returns a copy of the state, or `state` if it is null or undefined
 */
export function copyStateForScript<S extends ioBroker.State | null | undefined>(
    state: S,
    commonType: string | undefined,
    onParseError?: (err: Error) => void,
): S {
    if (!state) {
        return state;
    }
    const copy: ioBroker.State = { ...state };
    if (copy.val !== null && typeof copy.val === 'object') {
        // a value that was never stringified (setState() of a script stringifies arrays and objects):
        // the copy must not share it either
        try {
            copy.val = structuredClone(copy.val);
        } catch {
            // e.g. a function in it: as it is
        }
    } else if (typeof copy.val === 'string' && (commonType === 'array' || commonType === 'object')) {
        try {
            copy.val = JSON.parse(copy.val);
        } catch (err: unknown) {
            onParseError?.(err as Error);
        }
    }
    return copy as S;
}

/**
 * Whether the code of a Blockly script waits `NaN` ms: in a "pause", "execute in" or "interval" block.
 *
 * The editor since 10.1.0 generated that for the name of a variable typed into the time field (#2471). The
 * stored code is only generated anew when the script is saved in the editor again, so such a script has to be
 * found - the block itself is fine.
 *
 * @param source the generated code of a Blockly script
 */
export function hasNaNDelay(source: string): boolean {
    return /\bawait wait\(NaN\);|\}, NaN\);/.test(source);
}

export function getHttpRequestConfig(
    url: string,
    options?: {
        timeout?: number;
        responseType?: ResponseType;
        headers?: Record<string, string>;
        basicAuth?: { user: string; password: string } | null;
        bearerAuth?: string;
        validateCertificate?: boolean;
    },
    allowSelfSignedCerts?: boolean,
): AxiosRequestConfig {
    options = options || {};
    const timeoutMs = options && !isNaN(options.timeout as number) ? options.timeout : 2000;

    const config: AxiosRequestConfig = {
        method: 'get',
        url,
        validateStatus: (status: number): boolean => status >= 200,
        responseType: options && options.responseType ? options.responseType : 'text',
        responseEncoding: 'utf8',
        timeout: timeoutMs,
        //signal: AbortSignal.timeout(timeoutMs), // connection related timeouts
    };

    options.headers = options.headers || {};

    if (options && options.basicAuth) {
        config.auth = {
            username: options.basicAuth.user,
            password: options.basicAuth.password,
        };
    } else if (options.bearerAuth) {
        options.headers.Authorization = `Bearer ${options.bearerAuth}`;
    } else {
        const uri = new URL(url);
        if (uri.username && uri.password) {
            const username = decodeURIComponent(uri.username);
            const password = decodeURIComponent(uri.password);

            config.url = (config.url || '').replace(`${uri.protocol}//${username}:${password}@`, `${uri.protocol}//`);
            config.auth = {
                username,
                password,
            };
        }
    }

    // Set default headers
    config.headers = {
        'User-Agent': 'Mozilla/5.0 (X11; Linux i686; rv:109.0) Gecko/20100101 Firefox/121.0',
        ...options.headers,
    };

    // Certificate validation: per-request option takes priority, then adapter-level setting
    if (options && typeof options?.validateCertificate !== 'undefined') {
        config.httpsAgent = new Agent({
            rejectUnauthorized: options.validateCertificate,
        });
    } else if (allowSelfSignedCerts) {
        config.httpsAgent = new Agent({
            rejectUnauthorized: false,
        });
    }

    return config;
}
