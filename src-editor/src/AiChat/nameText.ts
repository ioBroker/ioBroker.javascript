/**
 * Text of `common.name` (or any other translatable field) of an ioBroker object.
 *
 * The field is typed as `StringOrTranslated`, but adapters write what they like into it: numbers,
 * booleans, objects whose languages hold numbers. The AI chat calls `toLowerCase()` on the result
 * while it searches all objects, so one such object anywhere in the installation stopped every
 * search with "toLowerCase is not a function". The result here is always a string.
 *
 * @param value The field as it is stored
 * @param lang Language to prefer in a translated text; then English, German and any other one
 */
export function getNameText(value: unknown, lang?: string): string {
    if (value === undefined || value === null || value === '') {
        return '';
    }
    if (typeof value === 'string') {
        return value;
    }
    if (typeof value === 'object') {
        const texts = value as Record<string, unknown>;
        const candidates = [lang ? texts[lang] : undefined, texts.en, texts.de, ...Object.values(texts)];
        for (const candidate of candidates) {
            if (typeof candidate === 'string' && candidate) {
                return candidate;
            }
            if (typeof candidate === 'number' || typeof candidate === 'boolean') {
                return String(candidate);
            }
        }
        return '';
    }
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
        return String(value);
    }
    return '';
}
