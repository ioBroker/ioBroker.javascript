/**
 * "Export as recipe": the IDs a script uses become inputs, the rest stays as it is. In Blockly the IDs
 * are in the fields of the blocks, in JavaScript and TypeScript in string literals.
 */
import { deviceOfState, type ObjectMap } from './devices';
import type { I18nText, Recipe, RecipeInput, RecipeKind } from './types';

/** One ID the script uses, and what it would become */
export interface ExportItem {
    id: string;
    /** Make it an input; else the ID stays in the recipe as it is */
    use: boolean;
    /** The name of the input */
    input: string;
    kind: 'device' | 'state';
    /** If the type-detector knows the device of the state */
    device?: { id: string; name: string; type: string; state: string };
    /** Of the state object */
    role?: string;
    commonType?: ioBroker.CommonType;
    name: string;
}

const FIELD_RE = /<field\b[^>]*>([^<]*)<\/field>/g;

function unescapeXml(text: string): string {
    return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
}

/** A string literal in code: where it is, quotes included, and what it means */
export interface CodeString {
    start: number;
    end: number;
    text: string;
}

const STRING_ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' };

/** Words after which a "/" starts a regular expression, not a division */
const BEFORE_EXPRESSION = new Set([
    'return',
    'typeof',
    'case',
    'do',
    'else',
    'in',
    'of',
    'instanceof',
    'new',
    'delete',
    'void',
    'throw',
    'yield',
    'await',
]);

/**
 * The string literals in '...' and "..." of JavaScript or TypeScript, without those in comments,
 * template literals (their `${...}` parts are code again) and regular expressions. A light scanner,
 * no parser: good for finding IDs, not for every corner of the language.
 */
export function codeStrings(code: string): CodeString[] {
    const result: CodeString[] = [];
    const length = code.length;
    /** Open `{` of code and `${` of template literals */
    const stack: ('brace' | 'template')[] = [];
    let i = 0;
    let regexAllowed = true;

    // from inside a template literal to its end, or to the next `${`
    const scanTemplate = (): void => {
        while (i < length) {
            const char = code[i];
            if (char === '\\') {
                i += 2;
            } else if (char === '`') {
                i++;
                regexAllowed = false;
                return;
            } else if (char === '$' && code[i + 1] === '{') {
                i += 2;
                stack.push('template');
                regexAllowed = true;
                return;
            } else {
                i++;
            }
        }
    };

    while (i < length) {
        const char = code[i];
        const next = code[i + 1];
        if (/\s/.test(char)) {
            i++;
        } else if (char === '/' && next === '/') {
            const end = code.indexOf('\n', i);
            i = end < 0 ? length : end;
        } else if (char === '/' && next === '*') {
            const end = code.indexOf('*/', i + 2);
            i = end < 0 ? length : end + 2;
        } else if (char === '"' || char === "'") {
            let j = i + 1;
            let text = '';
            let closed = false;
            while (j < length && code[j] !== '\n') {
                const c = code[j];
                if (c === char) {
                    closed = true;
                    break;
                }
                if (c === '\\') {
                    const escaped = code[j + 1];
                    text += STRING_ESCAPES[escaped] ?? escaped;
                    j += 2;
                } else {
                    text += c;
                    j++;
                }
            }
            if (closed) {
                result.push({ start: i, end: j + 1, text });
            }
            i = j + 1;
            regexAllowed = false;
        } else if (char === '`') {
            i++;
            scanTemplate();
        } else if (char === '{') {
            stack.push('brace');
            i++;
            regexAllowed = true;
        } else if (char === '}') {
            i++;
            if (stack.pop() === 'template') {
                scanTemplate();
            } else {
                regexAllowed = true;
            }
        } else if (char === '/') {
            i++;
            if (regexAllowed) {
                let inClass = false;
                while (i < length && code[i] !== '\n') {
                    const c = code[i];
                    if (c === '\\') {
                        i += 2;
                        continue;
                    }
                    i++;
                    if (c === '[') {
                        inClass = true;
                    } else if (c === ']') {
                        inClass = false;
                    } else if (c === '/' && !inClass) {
                        break;
                    }
                }
                while (i < length && /[A-Za-z]/.test(code[i])) {
                    i++;
                }
                regexAllowed = false;
            } else {
                regexAllowed = true;
            }
        } else if (/[\w$]/.test(char)) {
            let j = i;
            while (j < length && /[\w$]/.test(code[j])) {
                j++;
            }
            regexAllowed = BEFORE_EXPRESSION.has(code.slice(i, j));
            i = j;
        } else {
            // `)` and `]` end an expression, after other punctuation one begins
            regexAllowed = char !== ')' && char !== ']';
            i++;
        }
    }
    return result;
}

/** The IDs of states the script names, in order of appearance: in the fields of the blocks, or in string literals */
export function usedIds(text: string, objects: ObjectMap, kind: RecipeKind = 'blockly'): string[] {
    const found =
        kind === 'blockly'
            ? [...text.matchAll(FIELD_RE)].map(match => unescapeXml(match[1]).trim())
            : codeStrings(text).map(item => item.text);
    const ids: string[] = [];
    for (const id of found) {
        if (id && objects[id]?.type === 'state' && !ids.includes(id)) {
            ids.push(id);
        }
    }
    return ids;
}

/** A name for an input, from the name of an object: "Lamp living room" becomes lampLivingRoom */
export function inputName(text: string, taken: string[]): string {
    const words = text
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/ß/g, 'ss')
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean);
    let name = words
        .map((word, i) => (i ? word[0].toUpperCase() + word.slice(1) : word[0].toLowerCase() + word.slice(1)))
        .join('');
    if (!/^[A-Za-z_]/.test(name)) {
        name = `input${name}`;
    }
    let unique = name;
    for (let i = 2; taken.includes(unique); i++) {
        unique = `${name}${i}`;
    }
    return unique;
}

function objectName(objects: ObjectMap, id: string, lang: ioBroker.Languages): string {
    const name = objects[id]?.common?.name as ioBroker.StringOrTranslated | undefined;
    const text = name && typeof name === 'object' ? name[lang] || name.en : name;
    return (text || id.split('.').pop() || id).toString();
}

/** What each used ID would become: states of one device share one device input */
export function suggestItems(
    text: string,
    objects: ObjectMap,
    lang: ioBroker.Languages,
    kind: RecipeKind = 'blockly',
): ExportItem[] {
    const items: ExportItem[] = [];
    const deviceInputs = new Map<string, string>();
    const taken: string[] = [];
    for (const id of usedIds(text, objects, kind)) {
        const common = objects[id].common as ioBroker.StateCommon;
        const found = deviceOfState(objects, id, lang);
        let input: string;
        if (found) {
            input = deviceInputs.get(found.device.id) || inputName(found.device.name, taken);
            deviceInputs.set(found.device.id, input);
        } else {
            input = inputName(objectName(objects, id, lang), taken);
        }
        if (!taken.includes(input)) {
            taken.push(input);
        }
        items.push({
            id,
            use: true,
            input,
            kind: found ? 'device' : 'state',
            device: found
                ? { id: found.device.id, name: found.device.name, type: found.device.type, state: found.state }
                : undefined,
            role: common.role,
            commonType: common.type,
            name: objectName(objects, id, lang),
        });
    }
    return items;
}

/** What is wrong with the chosen inputs; empty if nothing */
export function checkItems(items: ExportItem[]): string[] {
    const errors: string[] = [];
    const byInput = new Map<string, ExportItem[]>();
    for (const item of items.filter(i => i.use)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.input)) {
            errors.push(`"${item.input}": letters, digits and _ only, not starting with a digit`);
        }
        byInput.set(item.input, [...(byInput.get(item.input) || []), item]);
    }
    for (const [name, list] of byInput) {
        if (list.length < 2) {
            continue;
        }
        const devices = new Set(list.map(item => (item.kind === 'device' ? item.device?.id : `state:${item.id}`)));
        if (devices.size > 1) {
            errors.push(`"${name}" is used for different devices or states`);
        }
    }
    return errors;
}

export interface ExportMeta {
    id: string;
    title: { en: string; de: string };
    description: { en: string; de: string };
    author: string;
    minJavascript: string;
}

/** An exported recipe: the JSON, and the code of a JavaScript or TypeScript recipe for its own file */
export interface ExportedRecipe {
    recipe: Recipe & { $schema: string };
    /** recipes/<id>.js or recipes/<id>.ts; not for Blockly */
    code?: { file: string; text: string };
}

/**
 * The recipe: the chosen IDs replaced by placeholders, one input per device or state. In Blockly the
 * placeholder replaces the text of the field; in code the string literal with its quotes, as a
 * placeholder becomes a complete value.
 */
export function buildRecipe(
    text: string,
    items: ExportItem[],
    meta: ExportMeta,
    kind: RecipeKind = 'blockly',
): ExportedRecipe {
    const inputs: Record<string, RecipeInput> = {};
    const replace = new Map<string, string>();
    for (const item of items.filter(i => i.use)) {
        // a state the user chose instead of its device is named after the state
        const name = item.kind === 'device' && item.device ? item.device.name : item.name;
        const title: I18nText = { en: name, de: name };
        if (item.kind === 'device' && item.device) {
            const existing = inputs[item.input];
            if (!existing) {
                inputs[item.input] = { type: 'device', deviceType: item.device.type, title };
            }
            replace.set(item.id, `{{${item.input}.${item.device.state}}}`);
        } else {
            inputs[item.input] = {
                type: 'state',
                ...(item.role ? { role: item.role } : {}),
                ...(item.commonType ? { commonType: item.commonType } : {}),
                title,
            };
            replace.set(item.id, `{{${item.input}}}`);
        }
    }
    const recipe: Recipe & { $schema: string } = {
        $schema: 'https://iobroker.github.io/ioBroker.recipes/schema/recipe.schema.json',
        id: meta.id,
        version: '1.0.0',
        title: meta.title,
        description: meta.description,
        author: meta.author,
        minJavascript: meta.minJavascript,
        inputs,
    };
    if (kind === 'blockly') {
        recipe.blockly = text.replace(FIELD_RE, (field, inner: string) => {
            const placeholder = replace.get(unescapeXml(inner).trim());
            return placeholder ? field.replace(`>${inner}<`, `>${placeholder}<`) : field;
        });
        return { recipe };
    }
    let code = text;
    // from the end, so that the places before stay where they are
    for (const literal of codeStrings(text).reverse()) {
        const placeholder = replace.get(literal.text);
        if (placeholder) {
            code = `${code.slice(0, literal.start)}${placeholder}${code.slice(literal.end)}`;
        }
    }
    return { recipe, code: { file: `${meta.id}${kind === 'typescript' ? '.ts' : '.js'}`, text: code } };
}

/** A recipe ID from a title: "Light on motion" becomes light-on-motion */
export function recipeId(title: string): string {
    return (
        title
            .normalize('NFD')
            .replace(/[̀-ͯ]/g, '')
            .replace(/ß/g, 'ss')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'my-recipe'
    );
}

/** The XML uses {{ itself, which a recipe cannot have */
export function hasBraces(xml: string): boolean {
    return xml.includes('{{');
}
