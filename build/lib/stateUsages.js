"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScriptUsageCache = void 0;
exports.analyzeSource = analyzeSource;
exports.patternToRegExp = patternToRegExp;
exports.collectStateUsages = collectStateUsages;
/**
 * Where the scripts use states and objects - the answer to the message `getStateUsages` that admin sends to every
 * instance with `common.supportedMessages.stateUsages` (see `StateUsagesRequest` / `StateUsagesAnswer` of
 * `@iobroker/types`). admin shows it in the object browser and warns with it before an object is deleted.
 *
 * The IDs come from the sources (calls like `setState('id')`, `on({id: ...})`, and strings that are the ID of an
 * existing object) and from the subscriptions of the running scripts, which also hold IDs that a script only
 * computes at runtime. The analysis of a source is kept until the source changes: admin asks whenever its object
 * browser opens.
 */
const typescript_1 = require("typescript");
/**
 * The functions of the sandbox that get an ID, and what they do with the ID of each argument.
 * `trigger` functions also take a pattern object (`{id: ...}`), a list or a regular expression.
 */
const FUNCTIONS = {
    getState: ['read'],
    getStateAsync: ['read'],
    getStateDelayed: ['read'],
    existsState: ['read'],
    existsStateAsync: ['read'],
    getObject: ['read'],
    getObjectAsync: ['read'],
    existsObject: ['read'],
    existsObjectAsync: ['read'],
    setState: ['write'],
    setStateAsync: ['write'],
    setStateChanged: ['write'],
    setStateChangedAsync: ['write'],
    setStateDelayed: ['write'],
    createState: ['write'],
    createStateAsync: ['write'],
    deleteState: ['write'],
    deleteStateAsync: ['write'],
    setObject: ['write'],
    setObjectAsync: ['write'],
    extendObject: ['write'],
    extendObjectAsync: ['write'],
    deleteObject: ['write'],
    deleteObjectAsync: ['write'],
    // createAlias(aliasId, sourceId | {read, write})
    createAlias: ['write', 'read'],
    createAliasAsync: ['write', 'read'],
    on: ['trigger'],
    once: ['trigger'],
    subscribe: ['trigger'],
    onObject: ['trigger'],
    subscribeObject: ['trigger'],
};
/** A string that may be an ID: no blanks, at least one dot, not too long */
const ID_LIKE = /^[^\s'"`]+\.[^\s'"`]+$/;
/** The fixed start of a template string that is turned into a pattern: `adapter.instance.` at least */
const TEMPLATE_HEAD = /^[\w-]+\.\d+\./;
/** A cron rule (`on('*\/5 * * * *')`) is no ID */
const CRON_LIKE = /\s/;
/** The generated code of these editors has no lines that would help the user */
const GENERATED = { Blockly: true, Rules: true, FBD: true };
/**
 * Lists the IDs a script source names.
 *
 * @param source the source of the script
 * @param engineType `common.engineType` of the script
 */
function analyzeSource(source, engineType) {
    if (!source || typeof source !== 'string') {
        return [];
    }
    const isTs = (engineType || '').toLowerCase().startsWith('typescript');
    let file;
    try {
        file = (0, typescript_1.createSourceFile)('script.ts', source, typescript_1.ScriptTarget.Latest, false, isTs ? typescript_1.ScriptKind.TS : typescript_1.ScriptKind.JS);
    }
    catch {
        return [];
    }
    const result = [];
    /** The string nodes that are the ID argument of a known function, so they are not counted again as mentions */
    const consumed = new Set();
    const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
    const addId = (expr, access, trigger, keys) => {
        if ((0, typescript_1.isStringLiteral)(expr) || (0, typescript_1.isNoSubstitutionTemplateLiteral)(expr)) {
            consumed.add(expr);
            const id = expr.text.trim();
            if (!id || (trigger && CRON_LIKE.test(id))) {
                return;
            }
            result.push({ id, ...(id.includes('*') ? { pattern: true } : {}), access, line: lineOf(expr) });
        }
        else if ((0, typescript_1.isRegularExpressionLiteral)(expr)) {
            result.push({ id: expr.text, pattern: true, access, line: lineOf(expr) });
        }
        else if ((0, typescript_1.isTemplateExpression)(expr)) {
            // `hm-rpc.0.${device}.STATE` => hm-rpc.0.*.STATE, if at least the adapter and the instance are fixed
            if (!TEMPLATE_HEAD.test(expr.head.text)) {
                return;
            }
            const id = expr.head.text + expr.templateSpans.map(span => `*${span.literal.text}`).join('');
            if (!/\s/.test(id)) {
                result.push({ id, pattern: true, access, line: lineOf(expr) });
            }
        }
        else if ((0, typescript_1.isArrayLiteralExpression)(expr)) {
            for (const element of expr.elements) {
                addId(element, access, trigger, keys);
            }
        }
        else if ((0, typescript_1.isObjectLiteralExpression)(expr) && keys) {
            for (const prop of expr.properties) {
                if ((0, typescript_1.isPropertyAssignment)(prop) && ((0, typescript_1.isIdentifier)(prop.name) || (0, typescript_1.isStringLiteral)(prop.name))) {
                    const key = prop.name.text;
                    if (keys.includes(key)) {
                        // createAlias(id, {read, write}): the access follows the key
                        const keyAccess = key === 'read' || key === 'write' ? key : access;
                        addId(prop.initializer, keyAccess, trigger);
                    }
                }
            }
        }
    };
    const visit = (node) => {
        if ((0, typescript_1.isCallExpression)(node) && (0, typescript_1.isIdentifier)(node.expression)) {
            const accesses = FUNCTIONS[node.expression.text];
            if (accesses) {
                const isAlias = node.expression.text.startsWith('createAlias');
                accesses.forEach((access, i) => {
                    const arg = node.arguments[i];
                    if (arg) {
                        const keys = access === 'trigger' ? ['id'] : isAlias && i === 1 ? ['read', 'write'] : undefined;
                        addId(arg, access, access === 'trigger', keys);
                    }
                });
            }
        }
        else if (((0, typescript_1.isStringLiteral)(node) || (0, typescript_1.isNoSubstitutionTemplateLiteral)(node)) && !consumed.has(node)) {
            const text = node.text.trim();
            if (text.length < 256 && ID_LIKE.test(text) && !text.includes('*')) {
                result.push({ id: text, line: lineOf(node) });
            }
        }
        // the arguments are visited after the call, so their strings are already consumed
        (0, typescript_1.forEachChild)(node, visit);
    };
    visit(file);
    return result;
}
/** The analysis of each script, kept until its source changes */
class ScriptUsageCache {
    cache = new Map();
    /**
     * The IDs a script names; analyzes the source only if it changed
     *
     * @param scriptId the ID of the script object
     * @param source its source
     * @param engineType its engine type
     */
    get(scriptId, source, engineType) {
        const cached = this.cache.get(scriptId);
        if (cached && cached.source === source && cached.engineType === engineType) {
            return cached.usages;
        }
        const usages = analyzeSource(source, engineType);
        this.cache.set(scriptId, { source, engineType, usages });
        return usages;
    }
    /**
     * Forgets the scripts that are gone
     *
     * @param scriptIds the IDs of the scripts that still exist
     */
    keepOnly(scriptIds) {
        for (const id of this.cache.keys()) {
            if (!scriptIds.has(id)) {
                this.cache.delete(id);
            }
        }
    }
}
exports.ScriptUsageCache = ScriptUsageCache;
/**
 * Converts a pattern (`*` or `/regex/flags`) into a regular expression; null if it is broken.
 *
 * @param pattern the pattern
 */
function patternToRegExp(pattern) {
    try {
        const m = pattern.match(/^\/(.+)\/([a-z]*)$/);
        if (m) {
            return new RegExp(m[1], m[2].replace(/[gy]/g, ''));
        }
        return new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    }
    catch {
        return null;
    }
}
const WORDS = {
    'Line %s': {
        en: 'Line %s',
        de: 'Zeile %s',
        ru: 'Строка %s',
        pt: 'Linha %s',
        nl: 'Regel %s',
        fr: 'Ligne %s',
        it: 'Riga %s',
        es: 'Línea %s',
        pl: 'Wiersz %s',
        uk: 'Рядок %s',
        'zh-cn': '第 %s 行',
    },
    'Lines %s': {
        en: 'Lines %s',
        de: 'Zeilen %s',
        ru: 'Строки %s',
        pt: 'Linhas %s',
        nl: 'Regels %s',
        fr: 'Lignes %s',
        it: 'Righe %s',
        es: 'Líneas %s',
        pl: 'Wiersze %s',
        uk: 'Рядки %s',
        'zh-cn': '第 %s 行',
    },
};
function translate(word, lang, arg) {
    const text = WORDS[word][lang || 'en'] || WORDS[word].en;
    return text.replace('%s', arg);
}
/** Formats the lines: "Line 3" or "Lines 3, 12, 40, …" */
function linesText(lines, lang) {
    if (lines.length === 1) {
        return translate('Line %s', lang, String(lines[0]));
    }
    const shown = lines.slice(0, 5).join(', ');
    return translate('Lines %s', lang, lines.length > 5 ? `${shown}, …` : shown);
}
/**
 * Collects the usages of all scripts of this instance.
 *
 * @param options the scripts, the subscriptions and the request
 */
function collectStateUsages(options) {
    const { scripts, subscriptions, cache, namespace, exists, ids, lang } = options;
    const tab = options.tab || 'tab-javascript';
    const wanted = ids?.length ? new Set(ids) : null;
    const regExps = new Map();
    const matches = (id, pattern) => {
        if (!wanted) {
            return true;
        }
        if (!pattern) {
            return wanted.has(id);
        }
        let re = regExps.get(id);
        if (re === undefined) {
            re = patternToRegExp(id);
            regExps.set(id, re);
        }
        if (!re) {
            return false;
        }
        for (const one of wanted) {
            if (re.test(one)) {
                return true;
            }
        }
        return false;
    };
    const runtimeByScript = new Map();
    for (const sub of subscriptions) {
        const list = runtimeByScript.get(sub.scriptId);
        if (list) {
            list.push(sub);
        }
        else {
            runtimeByScript.set(sub.scriptId, [sub]);
        }
    }
    const result = [];
    for (const script of scripts) {
        const generated = !!GENERATED[script.engineType];
        const withLines = !generated && !script.protected;
        // one usage per ID in a script, with all accesses and lines
        const byId = new Map();
        const add = (id, pattern, access, line) => {
            const key = `${pattern ? '*' : ''}${id}`;
            let entry = byId.get(key);
            if (!entry) {
                entry = { id, ...(pattern ? { pattern } : {}), access: new Set(), lines: new Set() };
                byId.set(key, entry);
            }
            if (access) {
                entry.access.add(access);
            }
            if (line) {
                entry.lines.add(line);
            }
        };
        for (const usage of cache.get(script.id, script.source, script.engineType)) {
            if (usage.pattern) {
                add(usage.id, true, usage.access, usage.line);
            }
            else if (!usage.access) {
                // a string that is not passed to a known function counts only if it is the ID of an object
                if (exists(usage.id)) {
                    add(usage.id, false, undefined, usage.line);
                }
            }
            else if (usage.access === 'trigger') {
                // like the sandbox: an ID without a dot is one of this instance
                add(usage.id.includes('.') ? usage.id : `${namespace}.${usage.id}`, false, usage.access, usage.line);
            }
            else {
                // like the sandbox: a relative ID is one of this instance, if that exists (or is created there)
                const full = `${namespace}.${usage.id}`;
                const id = !exists(usage.id) && (exists(full) || !usage.id.includes('.')) ? full : usage.id;
                add(id, false, usage.access, usage.line);
            }
        }
        const where = [...script.path, script.name];
        const link = `#${tab}/script/${encodeURIComponent(script.id)}`;
        for (const entry of byId.values()) {
            if (!matches(entry.id, entry.pattern)) {
                continue;
            }
            const lines = [...entry.lines].sort((a, b) => a - b);
            const usage = {
                id: entry.id,
                ...(entry.pattern ? { pattern: true } : {}),
                ...(entry.access.size ? { access: [...entry.access] } : {}),
                where: withLines && lines.length ? [...where, linesText(lines, lang)] : where,
                objectId: script.id,
                link: withLines && lines.length ? `${link}/${lines[0]}` : link,
            };
            if (!script.enabled) {
                usage.active = false;
            }
            result.push(usage);
        }
        // what the running script subscribed and is not in its source (e.g. computed IDs)
        for (const sub of runtimeByScript.get(script.id) || []) {
            const key = `${sub.pattern ? '*' : ''}${sub.id}`;
            if (byId.has(key) || !matches(sub.id, sub.pattern)) {
                continue;
            }
            // the same ID twice (e.g. two on() in a loop) is one usage
            byId.set(key, { id: sub.id, access: new Set(), lines: new Set() });
            result.push({
                id: sub.id,
                ...(sub.pattern ? { pattern: true } : {}),
                access: ['trigger'],
                where,
                objectId: script.id,
                link,
                runtime: true,
            });
        }
    }
    return result;
}
//# sourceMappingURL=stateUsages.js.map