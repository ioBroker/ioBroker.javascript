import type { PlainSecretBlock, PlainSecretRange } from '../../src/lib/plainSecrets';

/** So long after the last change the adapter is asked for passwords in plain text, in ms */
export const PLAIN_SECRETS_DELAY = 1000;

/** Owner of the markers in Monaco and of the warnings on the blocks, to tell them from others */
export const PLAIN_SECRETS_OWNER = 'iobroker-plain-secrets';

type Translate = (text: string, ...args: string[]) => string;

/**
 * The instance to ask, without `system.adapter.`: the own one of the script first, because each one decides whether its
 * scripts may read the credentials. Empty if none runs.
 *
 * @param engine The instance of the script, e.g. `system.adapter.javascript.0`
 * @param runningInstances The javascript instances and whether they run
 */
export function plainSecretsInstance(engine?: string, runningInstances?: Record<string, boolean>): string {
    const instance =
        engine && runningInstances?.[engine]
            ? engine
            : Object.keys(runningInstances || {}).find(id => runningInstances?.[id]);
    return instance?.replace('system.adapter.', '') || '';
}

/** The part of the connection that is needed here */
interface Socket {
    sendTo: (instance: string, command: string, data: any) => Promise<any>;
}

/**
 * Asks the adapter for passwords, tokens and keys in plain text, because only it knows whether one of them is stored in
 * the credentials already. It answers with places and names, never with a value.
 *
 * @param socket The connection
 * @param request The source of a script, or the XML of the blocks
 * @param engine The instance of the script, e.g. `system.adapter.javascript.0`
 * @param runningInstances The javascript instances and whether they run
 * @returns null if no instance runs
 */
export async function askForPlainSecrets(
    socket: Socket,
    request: { source: string } | { xml: string },
    engine?: string,
    runningInstances?: Record<string, boolean>,
): Promise<{ secrets?: PlainSecretRange[]; blocks?: PlainSecretBlock[] } | null> {
    const instance = plainSecretsInstance(engine, runningInstances);
    return instance ? socket.sendTo(instance, 'findPlainSecrets', request) : null;
}

/** What to tell the user about a password, token or key in plain text */
export function plainSecretText(secret: { hidden?: boolean; credentials?: string[] }, translate: Translate): string {
    if (secret.hidden) {
        return translate('plainSecret_hidden');
    }
    return secret.credentials?.length
        ? translate('plainSecret_stored', secret.credentials.join(', '))
        : translate('plainSecret_hint');
}

/**
 * Breaks a text into lines, because the bubble of a Blockly warning does not do it
 *
 * @param text The text
 * @param width So many characters fit into a line
 */
export function wrapText(text: string, width = 50): string {
    const lines: string[] = [];
    let line = '';
    // Chinese has no spaces: there every character may be the last one of a line
    for (const word of text.match(/[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+\s*|\s+/g) || []) {
        if (line && (line + word).trimEnd().length > width) {
            lines.push(line.trimEnd());
            line = '';
        }
        line += word;
    }
    return [...lines, line.trimEnd()].join('\n');
}
