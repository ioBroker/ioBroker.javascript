/**
 * The start condition of a script (`common.startCondition`) as the editor sees it: what the user types in the
 * dialog, and what the adapter tells about the scripts that wait (`javascript.<n>.info.waitingScripts`).
 *
 * The conditions are checked by the adapter, see `src/lib/readiness.ts` there.
 *
 * The module has no imports on purpose, so a unit test can run it as it is.
 */

export interface InstanceCondition {
    instance: string;
    connected?: boolean;
}

export interface StateCondition {
    id: string;
    ack?: boolean;
    q?: number;
    maxAgeMs?: number;
    equals?: string | number | boolean;
    min?: number;
    max?: number;
}

export type ReadyCondition = InstanceCondition | StateCondition;

export interface StartCondition {
    all: ReadyCondition[];
    stableMs?: number;
    timeoutMs?: number;
    onTimeout?: 'wait' | 'fail';
}

/** What the adapter reports if the start condition names no other time, see `DEFAULT_START_TIMEOUT` there */
export const DEFAULT_TIMEOUT_MS = 60_000;

export interface MissingCondition {
    condition: ReadyCondition;
    reason: string;
    detail?: string;
}

/** One script in `info.waitingScripts` */
export interface WaitingScript {
    since: number;
    timedOut: boolean;
    missing: MissingCondition[];
}

export function isInstanceCondition(condition: ReadyCondition): condition is InstanceCondition {
    return typeof (condition as InstanceCondition).instance === 'string';
}

/**
 * The instances that are started by a schedule: they do not run in between, so the adapter only asks whether they
 * are enabled
 *
 * @param instances the objects of the instances
 */
export function getScheduledInstances(instances: { _id: string; common?: { mode?: string } }[]): string[] {
    return instances
        .filter(obj => obj.common?.mode === 'schedule')
        .map(obj => obj._id.replace(/^system\.adapter\./, ''));
}

/** The start condition of a script, or null if it starts at once */
export function getStartCondition(common: unknown): StartCondition | null {
    const condition = (common as { startCondition?: Partial<StartCondition> | null } | null | undefined)
        ?.startCondition;
    return condition && Array.isArray(condition.all) && condition.all.length ? (condition as StartCondition) : null;
}

/**
 * Reads the state `info.waitingScripts` or `info.pausedScripts` of an instance
 *
 * @param value the JSON
 */
export function parseScripts<T = WaitingScript>(value: unknown): Record<string, T> {
    if (typeof value === 'string' && value) {
        try {
            const scripts = JSON.parse(value) as unknown;
            if (scripts && typeof scripts === 'object' && !Array.isArray(scripts)) {
                return scripts as Record<string, T>;
            }
        } catch {
            // of a broken state nothing is shown
        }
    }
    return {};
}

export type Translate = (text: string, ...args: (string | number)[]) => string;

/**
 * The conditions that are not met, one line for each
 *
 * @param missing what the adapter tells
 * @param translate the translation of a text with `%s`
 */
export function describeMissing(missing: MissingCondition[] | undefined, translate: Translate): string[] {
    return (missing || []).map(({ condition, reason, detail }) => {
        const name = isInstanceCondition(condition) ? condition.instance : condition.id;
        const seconds = ((condition as StateCondition).maxAgeMs || 0) / 1000;
        const texts: Record<string, string> = {
            reading: translate('startCondition_reading'),
            notRunning: translate('startCondition_notRunning'),
            notConnected: translate('startCondition_notConnected'),
            noIndicator: translate('startCondition_noIndicator'),
            noValue: translate('startCondition_noValue'),
            ack: translate(
                (condition as StateCondition).ack === false
                    ? 'startCondition_confirmed'
                    : 'startCondition_notConfirmed',
            ),
            quality: translate('startCondition_quality', detail || ''),
            tooOld: translate('startCondition_tooOld', seconds),
            value: translate('startCondition_value', detail || ''),
        };
        return `${name}: ${texts[reason] || detail || reason}`;
    });
}

/**
 * What a waiting script waits for, one line per condition
 *
 * @param script the script as the adapter tells it
 * @param translate the translation of a text with `%s`
 */
export function describeWaiting(script: WaitingScript, translate: Translate): string {
    const lines = describeMissing(script.missing, translate);
    return [
        translate('startCondition_waits'),
        ...(lines.length ? lines : [translate('startCondition_stabilizing')]),
    ].join('\n');
}

/** A number the user typed, with point or comma; undefined if the field is empty or no number */
export function parseNumber(text: string): number | undefined {
    const trimmed = text.trim().replace(',', '.');
    const value = trimmed ? Number(trimmed) : NaN;
    return Number.isFinite(value) ? value : undefined;
}

/**
 * The value a state must have, as the user typed it: `true`, `false` and numbers are no texts. A text that looks
 * like one of them is written in quotes.
 */
export function parseValue(text: string): string | number | boolean | undefined {
    const trimmed = text.trim();
    if (!trimmed) {
        return undefined;
    }
    if (trimmed === 'true' || trimmed === 'false') {
        return trimmed === 'true';
    }
    if (trimmed.length > 1 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
        return trimmed.slice(1, -1);
    }
    return parseNumber(trimmed) ?? trimmed;
}

/** The opposite of {@link parseValue} */
export function formatValue(value: string | number | boolean | undefined): string {
    if (typeof value === 'string') {
        return parseValue(value) === value ? value : `"${value}"`;
    }
    return value === undefined ? '' : String(value);
}
