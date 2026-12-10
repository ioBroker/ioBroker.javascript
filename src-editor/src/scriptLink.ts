/**
 * A link to a script, e.g. from the tab "Usage" of an object in admin: `#tab-javascript/script/<id>[/<line>]` in the
 * address of admin (the editor runs in its iframe), or `#script/<id>[/<line>]` in the address of the editor itself.
 */
export interface ScriptLink {
    /** ID of the script object */
    id: string;
    /** 1-based line to show */
    line?: number;
}

/** The window whose address holds the link: admin around the editor, or the editor itself */
function linkWindow(): Window {
    try {
        // the parent is admin of the same origin; reading its address throws if it is not
        if (window.parent && window.parent !== window && window.parent.location.hash !== undefined) {
            return window.parent;
        }
    } catch {
        // another origin
    }
    return window;
}

/** Reads the link from the address, null if there is none */
export function readScriptLink(): ScriptLink | null {
    const parts = linkWindow()
        .location.hash.replace(/^#/, '')
        .split('/')
        .map(part => {
            try {
                return decodeURIComponent(part);
            } catch {
                return part;
            }
        });
    // #tab-javascript/script/<id>/<line> or #script/<id>/<line>
    const start = parts[0] === 'script' ? 0 : parts[1] === 'script' ? 1 : -1;
    const id = start === -1 ? '' : parts[start + 1];
    if (!id?.startsWith('script.js.')) {
        return null;
    }
    const line = parseInt(parts[start + 2], 10);
    return line > 0 ? { id, line } : { id };
}

/** Removes the link from the address, so a reload does not open the script again */
export function clearScriptLink(): void {
    const win = linkWindow();
    try {
        const parts = win.location.hash.replace(/^#/, '').split('/');
        const hash = parts[0] === 'script' ? '' : `#${parts[0]}`;
        // replaceState fires no "hashchange": admin stays where it is
        win.history.replaceState(win.history.state, '', `${win.location.pathname}${win.location.search}${hash}`);
    } catch {
        // not allowed: the link stays
    }
}

/**
 * Calls the handler when the address gets a new link (admin keeps its tab, the user follows another link)
 *
 * @param handler called with the new link
 * @returns the function that stops listening
 */
export function onScriptLink(handler: (link: ScriptLink) => void): () => void {
    const win = linkWindow();
    const listener = (): void => {
        const link = readScriptLink();
        if (link) {
            handler(link);
        }
    };
    win.addEventListener('hashchange', listener);
    return () => win.removeEventListener('hashchange', listener);
}
