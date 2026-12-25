/**
 * A paused script as the editor sees it: what the adapter tells in `javascript.<n>.info.pausedScripts`.
 *
 * The pause itself is the work of the adapter, see `src/lib/scriptPauses.ts` there.
 */
import { describeMissing, type MissingCondition, type ReadyCondition, type Translate } from './startCondition';

export interface ScriptPause {
    revision: string;
    since: number;
    by?: string;
    reason?: string;
    endsAt?: number;
    until?: ReadyCondition[];
    timeoutAt?: number;
    timedOut?: boolean;
    missing?: MissingCondition[];
}

/** The options of the message `pauseScript` */
export interface PauseOptions {
    durationMs?: number;
    until?: ReadyCondition[];
    stableMs?: number;
    timeoutMs?: number;
    onTimeout?: 'stayPaused' | 'resume';
    reason?: string;
}

/**
 * The rest of a time in a form that needs no translation: `2 d 3 h`, `1 h 5 min`, `44 min` or `30 s`
 *
 * @param ms the time in milliseconds
 */
export function formatRemaining(ms: number): string {
    const seconds = Math.max(Math.ceil(ms / 1000), 0);
    if (seconds < 60) {
        return `${seconds} s`;
    }
    const minutes = Math.ceil(seconds / 60);
    const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60];
    const parts = [days ? `${days} d` : '', hours ? `${hours} h` : '', rest && !days ? `${rest} min` : ''];
    return parts.filter(Boolean).join(' ');
}

/** In one line: that the script is paused and for how long */
export function pauseTitle(pause: ScriptPause, now: number, translate: Translate): string {
    return pause.endsAt
        ? translate('pauseScript_pausedFor', formatRemaining(pause.endsAt - now))
        : translate('pauseScript_paused');
}

/** Everything about the pause, one line each: the rest of the time, the reason, who did it and what is missing */
export function describePause(pause: ScriptPause, now: number, translate: Translate): string {
    const lines = [pauseTitle(pause, now, translate)];
    if (pause.reason) {
        lines.push(pause.reason);
    }
    if (pause.by) {
        lines.push(translate('pauseScript_by', pause.by.replace(/^system\.(user|adapter)\./, '')));
    }
    const missing = describeMissing(pause.missing, translate);
    if (missing.length) {
        lines.push(translate('pauseScript_waitsFor'), ...missing);
    }
    return lines.join('\n');
}
