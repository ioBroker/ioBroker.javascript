/**
 * The Blockly texts and the two lookup helpers.
 *
 * The texts live in `../i18n/<lang>/translations.json`, one flat key -> text file per language, so
 * Weblate can edit them. The English file defines the keys; a text that is missing or empty in
 * another language gets the English text. The documentation anchors of the blocks are not
 * translated and live in `help.json`.
 *
 * Everything here has to stay reachable from the global, because it is the base every other block
 * file builds on:
 *
 * - `Blockly.Words` — key -> `{ en, de, … }`. `blocks_time` adds 17 `.format` properties to entries
 *   defined here, and adapter block files add entries of their own. The table is therefore built
 *   fresh on every `install()`.
 * - `Blockly.Translate` — used by every block file and by adapter block files.
 * - `getHelp` — adapter block files call it as a global, so it is published on `window`.
 */
import en from '../i18n/en/translations.json';
import de from '../i18n/de/translations.json';
import ru from '../i18n/ru/translations.json';
import pt from '../i18n/pt/translations.json';
import nl from '../i18n/nl/translations.json';
import fr from '../i18n/fr/translations.json';
import it from '../i18n/it/translations.json';
import es from '../i18n/es/translations.json';
import pl from '../i18n/pl/translations.json';
import uk from '../i18n/uk/translations.json';
import zhCn from '../i18n/zh-cn/translations.json';
import help from './help.json';

/** A translation entry: one string per language, plus the date pattern `blocks_time` adds */
export type WordEntry = Record<ioBroker.Languages, string> & { format?: string };

/**
 * Looks a word up in `Blockly.Words`.
 *
 * @param word The translation key
 * @param lang Language, defaults to the one the editor runs in
 */
export function translate(word: string, lang?: ioBroker.Languages): string {
    const table = window.Blockly.Words;
    const language = lang || window.systemLang;

    if (table?.[word]) {
        return table[word]?.[language] || table[word]?.en || word;
    }

    return word;
}

const anchors: Record<string, string> = help;
const english: Record<string, string> = en;

/**
 * Builds the documentation link of a block.
 *
 * The anchor comes from `help.json`; a key it does not know (e.g. of an adapter block file) is
 * looked up in the English text of `Blockly.Words`, then used as anchor itself. An absolute URL is
 * returned unchanged.
 *
 * @param word The key of the block's help anchor
 */
export function getHelp(word: string): string {
    const anchor = anchors[word] || window.Blockly.Words?.[word]?.en || word;

    if (/^https?:\/\//.test(anchor)) {
        return anchor;
    }

    return `https://github.com/ioBroker/ioBroker.javascript/blob/master/docs/en/javascript.md#${anchor}`;
}

/** Builds the entry of one key from the per-language files; a missing or empty text gets the English one */
function entryOf(key: string): WordEntry {
    const text = (table: Record<string, string>): string => table[key] || english[key];

    return {
        en: english[key],
        de: text(de),
        ru: text(ru),
        pt: text(pt),
        nl: text(nl),
        fr: text(fr),
        it: text(it),
        es: text(es),
        pl: text(pl),
        uk: text(uk),
        'zh-cn': text(zhCn),
    };
}

export function install(): void {
    window.Blockly.Words = Object.fromEntries(Object.keys(english).map(key => [key, entryOf(key)]));

    window.Blockly.Translate = translate;
    window.getHelp = getHelp;
}
