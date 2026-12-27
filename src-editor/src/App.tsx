import React, { Suspense } from 'react';
import { createPortal } from 'react-dom';
import ReactSplit, { SplitDirection } from '@devbookhq/splitter';
import { SplitSizes } from './Components/splitSizes';
import { ThemeProvider, StyledEngineProvider } from '@mui/material/styles';
import { Box, CssBaseline } from '@mui/material';

import {
    I18n,
    Utils,
    AdminConnection,
    Loader,
    GenericApp,
    Message as DialogMessage,
    Confirm as DialogConfirm,
    ScrollbarStyles,
    type IobTheme,
    type GenericAppProps,
    type GenericAppState,
    IconMenuArrow,
} from '@iobroker/gui-components';

import { MdVisibility as IconShowLog } from 'react-icons/md';

import SideMenu from './SideMenu';
import Log from './Log';
import { reveal } from './Components/Motion';
import Editor from './Editor';
import type { StartCondition } from './startCondition';
import DialogError from './Dialogs/Error';
import DialogImportFile from './Dialogs/ImportFile';
import { ContextWrapper } from './Components/RulesEditor/components/ContextWrapper';

import enLang from './i18n/en.json';
import deLang from './i18n/de.json';
import esLang from './i18n/es.json';
import frLang from './i18n/fr.json';
import itLang from './i18n/it.json';
import nlLang from './i18n/nl.json';
import plLang from './i18n/pl.json';
import ptLang from './i18n/pt.json';
import ruLang from './i18n/ru.json';
import ukLang from './i18n/uk.json';
import zhCnLang from './i18n/zh-cn.json';
import JSZip from 'jszip';
import { getScriptName, nameToFileName, scriptIdToZipFolder, zipPathToScript } from '@/scriptNames';
import type { ScriptType } from '@/types';
import PasswordDialog from '@/Dialogs/Password';
import { preloadFbEditor } from '@/FbEditor/preload';
import { blocksNeedReload } from '@/Components/blocklyAdapters';
import { clearScriptLink, onScriptLink, readScriptLink, type ScriptLink } from '@/scriptLink';

/** The recipes come in their own chunk, with Blockly */
const RecipeDialog = React.lazy(() => import('@/Recipes/RecipeDialog'));

/** The node, in which the editor lives; it fills the place of the editor in the layout like that place did */
function createEditorHost(): HTMLDivElement {
    const host = window.document.createElement('div');
    Object.assign(host.style, {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    });
    return host;
}

const styles: Record<string, any> = {
    root: {
        flexGrow: 1,
        display: 'flex',
        width: '100%',
        height: '100%',
    },
    menuDiv: {
        overflow: 'hidden',
    },
    splitterDivs: (theme: IobTheme): any => ({
        '&>div': {
            overflow: 'hidden',
            width: '100%',
            height: '100%',
        },
        '& .layout-splitter': {
            background: theme.palette.mode === 'dark' ? '#595858' : '#ccc;',
        },
    }),
    mainDiv: {
        width: '100%',
        height: '100%',
        overflow: 'hidden',
    },
    logPane: {
        width: '100%',
        height: '100%',
    },
    /*
    appBarWithMenu: {
        width: `calc(100% - ${Theme.menu.width}px)`,
        marginLeft: Theme.menu.width,
    },
    appBarWithoutMenu: {
        width: `100%`,
        marginLeft: 0,
    },
    */
    content: (theme: IobTheme): React.CSSProperties => ({
        width: '100%',
        height: '100%',
        backgroundColor: theme.palette.background && theme.palette.background.default,
        position: 'relative',
    }),
    /*
     * `Editor` renders tabs, toolbar and the editor area as three siblings, so somebody has to divide
     * the height between them. As a flex column the first two keep their own height and the editor
     * takes the rest - no element can be taller than the pane anymore and hang over the gutter of the
     * splitter below it, where it used to swallow the mousedown that starts the resize (#2351).
     * No `position` on purpose: the "close all but current" button is positioned absolutely and has
     * always been placed against `content`.
     */
    editorPane: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
    },
    splitterDivWithMenu: {
        width: `calc(100% - 300px)`,
        height: '100%',
    },
    menuDivWithoutMenu: {
        '&>div:first-child': {
            display: 'none',
        },
        '&>.layout-splitter': {
            display: 'none',
        },
    },
    progress: {
        margin: 100,
    },
    /*
     * The icon used to be placed with `pt`/`pl`, which does not centre it: the inline SVG also sits
     * on the text baseline, so it ended up low and off to one side. A flex box with a definite font
     * size centres it in both directions - `react-icons` renders at `1em`.
     */
    menuOpenCloseButton: (theme: IobTheme): any => ({
        position: 'absolute',
        left: 0,
        borderRadius: '0 5px 5px 0',
        top: 6,
        cursor: 'pointer',
        zIndex: 1,
        height: 25,
        width: 20,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '16px',
        background: theme.palette.secondary.main,
        color: theme.palette.primary.main,
        '&:hover': {
            color: 'white',
        },
    }),
    showLogButton: (theme: IobTheme): any => ({
        position: 'absolute',
        right: 3,
        borderRadius: '5px 5px 0 0',
        bottom: 0,
        cursor: 'pointer',
        zIndex: 10,
        height: 20,
        width: 25,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: '16px',
        background: theme.palette.secondary.main,
        color: theme.palette.primary.main,
        '&:hover': {
            color: 'white',
        },
    }),
};

interface AppProps extends GenericAppProps {
    version: string;
}

interface AppState extends GenericAppState {
    ready: boolean;
    scriptsHash: number;
    instances: number[];
    instanceHosts: Record<number, string>;
    updating: boolean;
    resizing: boolean;
    selected: string | null;
    logMessage: Record<string, any>;
    editing: string[];
    menuOpened: boolean;
    menuSelectId: string;
    /** The line the editor shows as soon as the script of a link is open */
    gotoLine: { id: string; line: number } | null;
    /** A rule that was just created, so its editor can offer the wizard once. Cleared when it did */
    newRuleId: string;
    expertMode: boolean;
    logHorzLayout: boolean;
    runningInstances: Record<string, boolean>;
    /** `native.aiEditorHelpers` of every javascript instance, keyed by `system.adapter.javascript.N`. Missing entry means "not configured" => enabled */
    aiEditorHelpers: Record<string, boolean>;
    confirm: string;
    importFile: boolean;
    /** The dialog to create a script from a recipe */
    showRecipes: boolean;
    message: string;
    searchText: string;
    hideLog: boolean;
    debugMode: boolean;
    debugInstance: { adapter?: string; instance?: string } | null;
    splitSizes: [number, number];
    logSizes: [number, number];
    showPasswordDialog: boolean;
    password: string;
    /**
     * Scripts that were started or stopped, but their instance did not confirm it yet: the `enabled` they
     * should get. Their start/stop buttons show a turning ring meanwhile.
     */
    pendingScripts: Record<string, boolean>;
}

/** How long the start/stop button of a script waits at most for its instance to confirm the change */
const PENDING_TIMEOUT_MS = 10_000;

/**
 * How often the editor tells the adapter that it is open. Has to be clearly below the 30 seconds
 * after which the adapter considers the editor gone, so a single lost ping changes nothing.
 */
const EDITOR_PING_INTERVAL_MS = 10_000;

/** How long the restart button waits for the instance to answer `restartScript` */
const RESTART_ANSWER_TIMEOUT_MS = 3_000;

export default class App extends GenericApp<AppProps, AppState> {
    private hosts: string[] = [];
    /**
     * Tells the adapter that this editor is open. As long as the pings arrive, the adapter keeps the
     * TypeScript type definitions and the compiler in memory, so saving a script does not have to wait
     * for them to be read and built again. About 100 MB, which the adapter gives back a little after
     * the last ping (https://github.com/ioBroker/ioBroker.javascript/issues/2373).
     */
    private editorPingInterval: ReturnType<typeof setInterval> | null = null;
    /** Stops listening for links to scripts in the address */
    private stopScriptLink: (() => void) | null = null;
    /** Only ever one ping at a time - an adapter that does not know the command never answers */
    private editorPingPending = false;
    private importFile: string | null = null;
    private importFileName: string | null = null;
    private scripts: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject> = {};
    private confirmCallback: null | ((result: boolean) => void) = null;
    private changedScripts: { [id: string]: boolean } = {};
    private javascriptPassword: string = '';
    /** Editor against log - see `SplitSizes` for why the sizes are kept outside the state */
    private readonly logSplit = new SplitSizes('log');
    /** Script tree against editor */
    private readonly menuSplit = new SplitSizes('menu');
    /** Per pending script (see `pendingScripts`): the subscribed `scriptEnabled` state and the time limit */
    private readonly pending: Record<
        string,
        {
            stateId: string;
            handler: (id: string, state: ioBroker.State | null | undefined) => void;
            timer: ReturnType<typeof setTimeout>;
        }
    > = {};
    /** The side menu, which slides in when it is opened */
    private readonly menuRef = React.createRef<HTMLDivElement>();
    /** The log, which slides in when it is shown again */
    private readonly logRef = React.createRef<HTMLDivElement>();
    /**
     * The DOM node of the editor. The layout changes its structure, when the side menu or the log is shown or
     * hidden, or when the debug mode starts or ends: React would create the editor anew there and throw away
     * the unsaved changes of all open scripts (#1739). So the editor is rendered once into this node (a portal),
     * and only the node moves to the place, which the current layout has for it.
     */
    private readonly editorHost: HTMLDivElement = createEditorHost();

    constructor(props: AppProps) {
        super(props, {
            // @ts-expect-error fix later
            Connection: AdminConnection,
            translations: {
                en: enLang,
                de: deLang,
                es: esLang,
                fr: frLang,
                it: itLang,
                nl: nlLang,
                pl: plLang,
                pt: ptLang,
                ru: ruLang,
                uk: ukLang,
                'zh-cn': zhCnLang,
            },
            bottomButtons: false,
            socket: {
                autoSubscribeLog: true,
            },
            sentryDSN: window.sentryDSN,
        });

        // this.logIndex = 0;
        const logSizesStr = window.localStorage.getItem('JS.logSizes');
        let logSizes: [number, number] = [80, 20];
        if (logSizesStr) {
            try {
                logSizes = JSON.parse(logSizesStr);
            } catch {
                // ignore
            }
        }

        const splitSizesStr = window.localStorage.getItem('JS.splitSizes');
        let splitSizes: [number, number] = [20, 80];
        if (splitSizesStr) {
            try {
                splitSizes = JSON.parse(splitSizesStr);
            } catch {
                // ignore
            }
        }
        this.state = {
            ...this.state,
            splitSizes,
            logSizes,
            pendingScripts: {},
        };

        window.alert = (message: string): void => {
            console.error(message);
            this.showJsError(message.toString());
        };
    }

    onScriptsChanged = (id: string, obj: ioBroker.Object | null | undefined): void => {
        if (!id) {
            return;
        }
        let changed = false;
        const newState: Partial<AppState> = {};
        if (id.startsWith('script.js.')) {
            if (obj) {
                if (JSON.stringify(this.scripts[id]) !== JSON.stringify(obj)) {
                    this.scripts[id] = obj as ioBroker.ScriptObject;
                    changed = true;
                    newState.scriptsHash = this.state.scriptsHash + 1;
                }
            } else if (this.scripts[id]) {
                delete this.scripts[id];
                changed = true;
                newState.scriptsHash = this.state.scriptsHash + 1;
            }
        }

        changed && this.setState(newState as AppState);
    };

    onInstanceChanged = (id: string, obj: ioBroker.Object | null | undefined): void => {
        if (!id) {
            return;
        }
        let changed = false;
        const newState: Partial<AppState> = {};

        if (id.startsWith('system.adapter.')) {
            // update instances
            if (id.startsWith(`system.adapter.${this.adapterName}.`)) {
                const idNum = parseInt(id.split('.').pop() || '0', 10) || 0;
                if (obj?.type === 'instance') {
                    if (!this.state.instances.includes(idNum)) {
                        newState.instances = [...this.state.instances];
                        newState.instances.push(idNum);
                        newState.instances.sort();
                        changed = true;
                        // request alive
                        void this.socket.subscribeState(`${obj._id}.alive`, this.onInstanceAliveChange);
                    }
                    // remember/update on which host this instance runs
                    if (obj.common?.host && this.state.instanceHosts[idNum] !== obj.common.host) {
                        newState.instanceHosts = { ...this.state.instanceHosts, [idNum]: obj.common.host };
                        changed = true;
                    }
                    // the user may switch the AI helpers off in the instance settings while the editor is open
                    const aiHelpers = (obj.native as { aiEditorHelpers?: boolean })?.aiEditorHelpers !== false;
                    if (this.state.aiEditorHelpers[id] !== aiHelpers) {
                        newState.aiEditorHelpers = { ...this.state.aiEditorHelpers, [id]: aiHelpers };
                        changed = true;
                    }
                } else if (!obj && this.state.instances.includes(idNum)) {
                    this.socket.unsubscribeState(`${id}.alive`, this.onInstanceAliveChange);
                    newState.instances = [...this.state.instances];
                    const pos = newState.instances.indexOf(idNum);
                    newState.instances.splice(pos, 1);
                    newState.instanceHosts = { ...this.state.instanceHosts };
                    delete newState.instanceHosts[idNum];
                    newState.aiEditorHelpers = { ...this.state.aiEditorHelpers };
                    delete newState.aiEditorHelpers[id];
                    changed = true;
                }
            }

            // only a new or updated adapter brings other blocks - not an instance that is started or stopped (#2469)
            if (blocksNeedReload(obj)) {
                this.confirmCallback = result => result && window.location.reload();
                newState.confirm = I18n.t('Some blocks were updated. Reload admin?');
                changed = true;
            }
        }

        if (changed) {
            this.setState(newState as AppState);
        }
    };

    onHostChanged = (id: string, obj: ioBroker.Object | null | undefined): void => {
        if (!id) {
            return;
        }
        if (id.startsWith('system.host.')) {
            if (obj?.type === 'host') {
                if (!this.hosts.includes(id)) {
                    this.hosts.push(id);
                    this.hosts.sort();
                }
            } else if (!obj && this.hosts.includes(id)) {
                const pos = this.hosts.indexOf(id);
                this.hosts.splice(pos, 1);
            }
        }
    };

    onConnectionReady(): void {
        window.systemLang = this.socket.systemLang;
        Object.keys(this.pending).forEach(id => this.clearPending(id));
        // the log lines are collected, even if the log is hidden (#2462)
        Log.attach(this.socket);
        this.setState(
            {
                ready: false,
                scriptsHash: 0,
                instances: [],
                instanceHosts: {},
                updating: false,
                resizing: false,
                selected: null,
                logMessage: {},
                editing: [],
                menuOpened: window.localStorage.getItem('App.menuOpened') !== 'false',
                menuSelectId: '',
                gotoLine: null,
                newRuleId: '',
                expertMode: window.localStorage.getItem('App.expertMode') === 'true',
                logHorzLayout: window.localStorage.getItem('App.logHorzLayout') === 'true',
                runningInstances: {},
                aiEditorHelpers: {},
                confirm: '',
                importFile: false,
                showRecipes: false,
                message: '',
                searchText: '',
                hideLog: window.localStorage.getItem('App.hideLog') === 'true',
                debugMode: false,
                debugInstance: null,
                splitSizes: [20, 80],
                password: '',
                pendingScripts: {},
            },
            async (): Promise<void> => {
                const newState: Partial<AppState> = {};

                // load instances & scripts
                // Read all instances
                const instancesResult = await this.subscribeOnInstances();
                newState.instances = instancesResult.instances;
                newState.runningInstances = instancesResult.runningInstances;
                newState.instanceHosts = instancesResult.instanceHosts;
                newState.aiEditorHelpers = instancesResult.aiEditorHelpers;

                this.javascriptPassword = this.socket.systemConfig?.native.javascriptPassword || '';

                const hosts = await this.socket.getHosts();
                this.hosts = hosts.map(obj => obj._id);
                // load all scripts
                const scripts = await this.readAllScripts();
                if (
                    window.localStorage.getItem('App.expertMode') !== 'true' &&
                    window.localStorage.getItem('App.expertMode') !== 'false' &&
                    !this.javascriptPassword
                ) {
                    // detect if some global scripts exists
                    if (
                        Object.keys(scripts).find(
                            id => id.startsWith('script.js.global.') && scripts[id].type === 'script',
                        )
                    ) {
                        newState.expertMode = true;
                    }
                } else if (this.javascriptPassword) {
                    newState.expertMode = false;
                }
                this.scripts = scripts;
                // a diagram is likely to be opened - fetch its editor ahead
                if (
                    Object.values(scripts).some(
                        obj => obj.type === 'script' && (obj.common.engineType as ScriptType) === 'FBD',
                    )
                ) {
                    preloadFbEditor();
                }

                let scriptsHash = this.state.scriptsHash;
                if (this.compareScripts(scripts)) {
                    scriptsHash++;
                }
                newState.scriptsHash = scriptsHash;
                newState.ready = true;

                this.setState(newState as AppState, () => this.openScriptLink(readScriptLink()));
                this.stopScriptLink ||= onScriptLink(link => this.openScriptLink(link));

                await this.socket.subscribeObject('script.*', this.onScriptsChanged);
                await this.socket.subscribeObject('system.adapter.*', this.onInstanceChanged);
                await this.socket.subscribeObject('system.host.*', this.onHostChanged);

                this.startEditorPing();
            },
        );
    }

    /**
     * Signs of life for the adapter. Only sent while the tab is actually visible: a forgotten
     * background tab should not keep 100 MB alive in the adapter for days.
     */
    sendEditorPing = (): void => {
        if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
            return;
        }
        if (this.editorPingPending) {
            // The previous ping was never answered - an adapter that is too old to know the
            // command stays silent, and then there is no point in sending more
            return;
        }
        const instance = Object.keys(this.state.runningInstances).find(id => this.state.runningInstances[id]);
        if (!instance) {
            return;
        }
        this.editorPingPending = true;
        const done = (): void => {
            this.editorPingPending = false;
        };
        this.socket.sendTo(instance.replace('system.adapter.', ''), 'editorPing', null).then(done, done);
    };

    onVisibilityChange = (): void => {
        // Back in the foreground: say so at once instead of waiting for the next interval
        if (document.visibilityState === 'visible') {
            this.sendEditorPing();
        }
    };

    startEditorPing(): void {
        if (this.editorPingInterval) {
            return;
        }
        this.sendEditorPing();
        this.editorPingInterval = setInterval(this.sendEditorPing, EDITOR_PING_INTERVAL_MS);
        document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    /**
     * Opens the script of a link (e.g. from the tab "Usage" of an object in admin) and shows its line
     *
     * @param link the script and the line
     */
    openScriptLink(link: ScriptLink | null): void {
        if (!link) {
            return;
        }
        clearScriptLink();
        if (this.scripts[link.id]?.type !== 'script') {
            return;
        }
        this.onSelect(link.id);
        this.setState({ gotoLine: link.line ? { id: link.id, line: link.line } : null });
    }

    componentWillUnmount(): void {
        this.stopScriptLink?.();
        this.stopScriptLink = null;
        if (this.editorPingInterval) {
            clearInterval(this.editorPingInterval);
            this.editorPingInterval = null;
        }
        document.removeEventListener('visibilitychange', this.onVisibilityChange);
        Object.keys(this.pending).forEach(id => this.clearPending(id));
        super.componentWillUnmount();
    }

    componentDidUpdate(_prevProps: AppProps, prevState: AppState): void {
        // the side menu and the log slide in, when the user opens them again
        if (!prevState.menuOpened && this.state.menuOpened) {
            reveal(this.menuRef.current, 'left');
        }
        if (prevState.hideLog && !this.state.hideLog) {
            reveal(this.logRef.current, this.state.logHorzLayout ? 'right' : 'bottom');
        }
        // the log collects the lines of the edited scripts even while it is hidden
        if (prevState.editing !== this.state.editing) {
            Log.setEditing(this.state.editing);
        }
    }

    /**
     * The script was started or stopped: its start/stop buttons show a ring, until the instance confirms
     * it with the state `scriptEnabled.<name>` (or at most `PENDING_TIMEOUT_MS`). A stopped instance
     * confirms nothing, so then there is no ring.
     */
    setPending(id: string, enabled: boolean): void {
        const common = (this.scripts[id] as ioBroker.ScriptObject | undefined)?.common;
        if (!common?.engine?.startsWith('system.adapter.') || !this.state.runningInstances[common.engine]) {
            return;
        }
        this.clearPending(id);
        const stateId = `${common.engine.replace('system.adapter.', '')}.scriptEnabled.${id.replace(/^script\.js\./, '')}`;
        const handler = (_id: string, state: ioBroker.State | null | undefined): void => {
            if (state?.ack && !!state.val === enabled) {
                this.clearPending(id);
            }
        };
        this.pending[id] = {
            stateId,
            handler,
            timer: setTimeout(() => this.clearPending(id), PENDING_TIMEOUT_MS),
        };
        this.setState(
            prevState => ({ pendingScripts: { ...prevState.pendingScripts, [id]: enabled } }),
            () => void this.socket.subscribeState(stateId, handler),
        );
    }

    clearPending(id: string): void {
        const pending = this.pending[id];
        if (!pending) {
            return;
        }
        delete this.pending[id];
        clearTimeout(pending.timer);
        this.socket.unsubscribeState(pending.stateId, pending.handler);
        this.setState(prevState => {
            const pendingScripts = { ...prevState.pendingScripts };
            delete pendingScripts[id];
            return { pendingScripts };
        });
    }

    async subscribeOnInstances(): Promise<{
        instances: number[];
        runningInstances: Record<string, boolean>;
        instanceHosts: Record<number, string>;
        aiEditorHelpers: Record<string, boolean>;
    }> {
        const instancesArray = await this.socket.getAdapterInstances(this.adapterName);
        const instances: number[] = instancesArray.map(obj => parseInt(obj._id.split('.').pop() || '0')).sort();
        const runningInstances: Record<string, boolean> = {};
        instances.forEach(id => (runningInstances[`system.adapter.${this.adapterName}.${id}`] = false));

        // remember on which host every instance runs
        const instanceHosts: Record<number, string> = {};
        // remember which instance allows the AI helpers in the editor
        const aiEditorHelpers: Record<string, boolean> = {};
        instancesArray.forEach(obj => {
            const idNum = parseInt(obj._id.split('.').pop() || '0', 10) || 0;
            if (obj?.common?.host) {
                instanceHosts[idNum] = obj.common.host;
            }
            aiEditorHelpers[obj._id] = (obj.native as { aiEditorHelpers?: boolean })?.aiEditorHelpers !== false;
        });

        // subscribe on instances
        for (let i = 0; i < instances.length; i++) {
            const instanceId = `system.adapter.${this.adapterName}.${instances[i]}`;
            const id = `${instanceId}.alive`;
            const state = await this.socket.getState(id);
            runningInstances[instanceId] = state ? !!state.val : false;
            await this.socket.subscribeState(id, this.onInstanceAliveChange);
        }

        return { instances, runningInstances, instanceHosts, aiEditorHelpers };
    }

    async readAllScripts(): Promise<Record<string, ioBroker.ChannelObject | ioBroker.ScriptObject>> {
        const folders: Record<string, ioBroker.ChannelObject | ioBroker.ScriptObject> =
            await this.socket.getObjectViewSystem('channel', 'script.js.', 'script.js.\u9999');
        const scripts = await this.socket.getObjectViewSystem('script', 'script.js.', 'script.js.\u9999');
        Object.keys(scripts).forEach(id => (folders[id] = scripts[id]));
        return folders;
    }

    onInstanceAliveChange = (id: string, state: ioBroker.State | null | undefined): void => {
        if (id) {
            id = id ? id.substring(0, id.length - 6) : ''; // - .alive

            if (this.state.runningInstances[id] !== (state ? state.val : false)) {
                const runningInstances: Record<string, boolean> = JSON.parse(
                    JSON.stringify(this.state.runningInstances),
                );
                runningInstances[id] = state ? !!state.val : false;
                this.setState({ runningInstances });
            }
        }
    };

    compareScripts(newScripts: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>): boolean {
        const oldIds = Object.keys(this.scripts);
        const newIds = Object.keys(newScripts);
        if (oldIds.length !== newIds.length) {
            this.scripts = newScripts;
            return true;
        }
        if (JSON.stringify(oldIds) !== JSON.stringify(newIds)) {
            this.scripts = newScripts;
            return true;
        }
        for (let i = 0; i < oldIds.length; i++) {
            const oldScript = this.scripts[oldIds[i]].common;
            const newScript = newScripts[oldIds[i]].common;

            const oldScriptNative: { protected: boolean } | undefined = this.scripts[oldIds[i]].native as {
                protected: boolean;
            };
            const newScriptNative: { protected: boolean } | undefined = newScripts[oldIds[i]].native as {
                protected: boolean;
            };

            if (oldScript.name !== newScript.name) {
                this.scripts = newScripts;
                return true;
            }
            if ((oldScript as ioBroker.ScriptCommon).source !== (newScript as ioBroker.ScriptCommon).source) {
                this.scripts = newScripts;
                return true;
            }
            if ((oldScript as ioBroker.ScriptCommon).engine !== (newScript as ioBroker.ScriptCommon).engine) {
                this.scripts = newScripts;
                return true;
            }
            if ((oldScript as ioBroker.ScriptCommon).engineType !== (newScript as ioBroker.ScriptCommon).engineType) {
                this.scripts = newScripts;
                return true;
            }
            if ((oldScript as ioBroker.ScriptCommon).enabled !== (newScript as ioBroker.ScriptCommon).enabled) {
                this.scripts = newScripts;
                return true;
            }
            if (!!oldScriptNative?.protected !== !!newScriptNative?.protected) {
                this.scripts = newScripts;
                return true;
            }
        }
        return false;
    }

    async onRename(oldId: string, newId: string, newName?: string, newInstance?: number): Promise<void> {
        if (newId.trim().endsWith('.')) {
            newId = newId.replace(/\.\s*$/, '_');
        }
        console.log(`Rename ${oldId} => ${newId}`);
        this.setState({ updating: true });

        // Rename script.js.common.Skript_1 => script.js.common.New folder.Skript_1

        try {
            if (this.scripts[oldId]?.type === 'script') {
                const common: ioBroker.ScriptCommon = JSON.parse(JSON.stringify(this.scripts[oldId].common));
                common.name = newName || common.name;
                if (newInstance !== undefined) {
                    common.engine = `system.adapter.javascript.${newInstance}`;
                }
                // Check if the script is not a children of other script
                const parts = newId.split('.');
                parts.pop();
                const parentID = parts.join('.');

                if (this.scripts[parentID] && this.scripts[parentID].type === 'script') {
                    parts.pop();
                    newId = `${parts.join('.')}.${newId.split('.').pop()}`;
                }

                await this.updateScript(oldId, newId, common);
            } else {
                await this.renameGroup(oldId, newId, newName);
            }
        } catch (err) {
            if (!(err as Error).toString().includes('canceled')) {
                this.showJsError(err as Error);
            }
        }

        this.setState({ updating: false });
    }

    async renameGroup(id: string, newId: string, newName?: string, _list?: string[]): Promise<void> {
        if (!_list) {
            _list = [];

            // collect all elements to rename
            // find all elements
            _list = Object.keys(this.scripts).filter(_id => _id.startsWith(`${id}.`));

            let obj = await this.socket.getObject(id);
            obj = obj || ({ common: {}, type: 'channel' } as ioBroker.ChannelObject);
            obj.common.name = newName || obj.common.name || id.split('.').pop() || '';
            obj._id = newId;

            // Delete root object/folder
            try {
                await this.socket.delObject(id);
            } catch {
                // ignore
            }

            // recreate same object with new name
            try {
                await this.socket.setObject(newId, obj);
                await this.renameGroup(id, newId, newName, _list);
            } catch (err) {
                console.log(err);
                const obj: ioBroker.ChannelObject = {
                    _id: newId,
                    type: 'channel',
                    common: {
                        name: newName || id.split('.').pop() || '',
                        expert: true,
                    },
                    native: {},
                };
                // may be it is virtual folder
                await this.socket.setObject(newId, obj);
                await this.renameGroup(id, newId, newName, _list);
            }
        } else if (_list.length) {
            let nId = _list.pop();

            if (nId) {
                const obj = await this.socket.getObject(nId);
                if (obj) {
                    try {
                        await this.socket.delObject(nId);
                    } catch {
                        // ignore
                    }
                    nId = newId + nId.substring(id.length);
                    obj._id = nId;
                    obj.common = obj.common || {};
                    obj.common.expert = true;
                    await this.socket.setObject(nId, obj);
                    await this.renameGroup(id, newId, newName, _list);
                }
            }
        }
    }

    /** @returns true if the script was stored */
    async onUpdateScript(id: string, common: ioBroker.ScriptCommon): Promise<boolean> {
        if (this.scripts[id]?.type === 'script') {
            if (common.enabled !== undefined && !!common.enabled !== !!this.scripts[id].common.enabled) {
                this.setPending(id, !!common.enabled);
            }
            try {
                await this.updateScript(id, id, common);
                return true;
            } catch (err) {
                this.clearPending(id);
                if (!(err as Error).toString().includes('canceled')) {
                    this.showJsError(err as Error);
                }
            }
        }
        return false;
    }

    onSelect(selected: string): void {
        if (this.scripts[selected] && this.scripts[selected].common && this.scripts[selected].type === 'script') {
            this.setState({ selected, menuSelectId: selected }, () =>
                setTimeout(() => this.setState({ menuSelectId: '' }), 300),
            );
        }
    }

    renderPasswordDialog(): React.JSX.Element | null {
        if (!this.state.showPasswordDialog) {
            return null;
        }
        return (
            <PasswordDialog
                key="passwordDialog"
                socket={this.socket}
                systemConfig={this.socket.systemConfig!}
                onEntered={(password: string | null): void => {
                    if (password === null) {
                        this.setState({ showPasswordDialog: false, expertMode: false, password: '' });
                    } else if (password) {
                        this.setState({ expertMode: true, showPasswordDialog: false, password });
                    } else {
                        this.setState({
                            showPasswordDialog: false,
                            expertMode: false,
                            message: I18n.t('Wrong password'),
                            password: '',
                        });
                    }
                }}
            />
        );
    }

    onExpertModeChange(expertMode: boolean): void {
        if (this.state.expertMode !== expertMode) {
            if (expertMode && this.javascriptPassword) {
                this.setState({ showPasswordDialog: true });
            } else {
                let selected = this.state.selected;
                if (selected && !expertMode && this.scripts[selected].native?.protected) {
                    // select another unprotected script
                    selected =
                        this.state.editing.find(id => this.scripts[id] && !this.scripts[id].native?.protected) || null;
                }

                window.localStorage.setItem('App.expertMode', expertMode ? 'true' : 'false');
                this.setState({ expertMode, password: '', selected });
            }
        }
    }

    /**
     * The restart button. `enabled: true` changes nothing in a script that runs already, so the
     * instance is asked to restart it (#2423). An instance from before this message does not answer -
     * it gets the object write that restarted the script up to 10.4.6. A script that does not run is
     * started by that write.
     *
     * Resolves when the script was restarted (or the object was written), so the button can turn until then.
     */
    onRestart = (id: string): Promise<void> =>
        new Promise<void>(resolve => {
            const common = (this.scripts[id] as ioBroker.ScriptObject | undefined)?.common;
            const writeEnabled = (): void => {
                this.socket.extendObject(id, { common: { enabled: true } }).then(
                    () => resolve(),
                    () => resolve(),
                );
            };
            if (!common?.enabled || !common.engine?.startsWith('system.adapter.')) {
                if (!common?.enabled) {
                    this.setPending(id, true);
                }
                writeEnabled();
                return;
            }
            const timer = setTimeout(writeEnabled, RESTART_ANSWER_TIMEOUT_MS);
            this.socket.sendTo(common.engine.replace('system.adapter.', ''), 'restartScript', { script: id }).then(
                (result?: { error?: string }) => {
                    clearTimeout(timer);
                    if (result?.error) {
                        this.showJsError(result.error);
                    }
                    resolve();
                },
                () => {
                    clearTimeout(timer);
                    writeEnabled();
                },
            );
        });

    showJsError(err: Error | string): void {
        this.setState({ errorText: err ? err.toString() : '' });
    }

    showMessage(message: string): void {
        this.setState({ message: message ? message.toString() : '' });
    }

    onDelete(id: string): void {
        this.socket.delObject(id).catch(err => this.showJsError(err));
    }

    onEdit(id: string): void {
        if (this.state.selected !== id) {
            this.setState({ selected: id });
        }
    }

    onAddNew(
        id: string,
        name: string,
        isFolder: boolean,
        instance?: number,
        type?: ScriptType | 'folder',
        source?: string,
        startCondition?: StartCondition | null,
    ): void {
        const reg = new RegExp(`^${id}\\.`);

        if (Object.keys(this.scripts).find(_id => id === _id || reg.test(id))) {
            return this.showJsError(I18n.t('Yet exists!'));
        }

        if (isFolder) {
            this.socket
                .setObject(id, {
                    _id: id,
                    type: 'channel',
                    common: {
                        name,
                        expert: true,
                    },
                    native: {},
                })
                .then(() =>
                    setTimeout(
                        () =>
                            this.setState({ menuSelectId: id }, () =>
                                setTimeout(() => this.setState({ menuSelectId: '' }), 300),
                            ),
                        1000,
                    ),
                )
                .catch(err => this.showJsError(err));
        } else {
            if (type === 'Blockly' && !source) {
                // Default Blockly XML for new scripts
                source = `\n//${btoa(encodeURIComponent('<xml xmlns="https://developers.google.com/blockly/xml"></xml>'))}`;
            }

            this.socket
                .setObject(id, {
                    _id: id,
                    type: 'script',
                    common: {
                        name,
                        expert: true,
                        // FBD is not known to @iobroker/types yet
                        engineType: ((type as ScriptType) || 'Javascript/js') as ioBroker.ScriptCommon['engineType'],
                        enabled: false,
                        engine: `system.adapter.javascript.${instance || 0}`,
                        source: source || '',
                        debug: false,
                        verbose: false,
                        ...(startCondition ? { startCondition } : undefined),
                    },
                    native: {},
                })
                .then(() =>
                    setTimeout(() => {
                        // A rule starts out empty, and dragging blocks out of the palette is not
                        // obvious. The editor opens the wizard once for the rule named here.
                        // Not when a rule is duplicated - `source` is the copy, which is not empty.
                        if (type === 'Rules' && !source) {
                            this.setState({ newRuleId: id });
                        }
                        this.onSelect(id);
                    }, 1000),
                )
                .catch(err => this.showJsError(err));
        }
    }

    async updateScript(oldId: string, newId: string, newCommon: ioBroker.ScriptCommon): Promise<void> {
        let _obj = await this.socket.getObject(oldId);
        const obj: ioBroker.ScriptObject = { common: {} } as ioBroker.ScriptObject;

        if (newCommon.engine !== undefined) {
            obj.common.engine = newCommon.engine;
        }
        if (newCommon.enabled !== undefined) {
            obj.common.enabled = newCommon.enabled;
        }
        if (newCommon.source !== undefined) {
            obj.common.source = newCommon.source;
        }
        if (newCommon.debug !== undefined) {
            obj.common.debug = newCommon.debug;
        }
        if (newCommon.verbose !== undefined) {
            obj.common.verbose = newCommon.verbose;
        }

        // `null` removes it; without the key the caller knows nothing about it
        const { startCondition } = newCommon as { startCondition?: StartCondition | null };
        const oldStartCondition = (_obj?.common as { startCondition?: StartCondition | null } | undefined)
            ?.startCondition;
        const startConditionChanged =
            startCondition !== undefined &&
            JSON.stringify(startCondition) !== JSON.stringify(oldStartCondition ?? null);

        obj.from = 'system.adapter.admin.0'; // we must distinguish between GUI(admin.0) and disk(javascript.0)

        if (oldId === newId && _obj?.common && newCommon.name === _obj.common.name) {
            if (!newCommon.engineType || newCommon.engineType !== _obj.common.engineType) {
                if (newCommon.engineType !== undefined) {
                    obj.common.engineType = newCommon.engineType || 'Javascript/js';
                }
            }
            obj.type = 'script';
            if (startConditionChanged) {
                // extendObject() merges the lists of conditions, so that no condition could be deleted
                Object.assign(_obj.common, obj.common, { startCondition });
                _obj.from = obj.from;
                await this.socket.setObject(oldId, _obj);
                return;
            }
            await this.socket.extendObject(oldId, obj);
            return;
        }

        // name changed or id changed
        if (_obj?.common) {
            _obj.common.engineType = newCommon.engineType || _obj.common.engineType || 'Javascript/js';
            await this.socket.delObject(oldId);
            if (obj.common.engine !== undefined) {
                _obj.common.engine = obj.common.engine;
            }
            if (obj.common.enabled !== undefined) {
                _obj.common.enabled = obj.common.enabled;
            }
            if (obj.common.source !== undefined) {
                _obj.common.source = obj.common.source;
            }
            if (obj.common.name !== undefined) {
                _obj.common.name = obj.common.name;
            }
            if (obj.common.debug !== undefined) {
                _obj.common.debug = obj.common.debug;
            }
            if (obj.common.verbose !== undefined) {
                _obj.common.verbose = obj.common.verbose;
            }

            if (startConditionChanged) {
                Object.assign(_obj.common, { startCondition });
            }

            // @ts-expect-error deprecated
            if (_obj._rev !== undefined) {
                // @ts-expect-error deprecated
                delete _obj._rev;
            }

            // Name must always exist
            _obj.common.name = newCommon.name;
            _obj.common.expert = true;
            _obj.type = 'script';

            _obj._id = newId; // prefix + newCommon.name.replace(/[\s"']/g, '_');

            await this.socket.setObject(newId, _obj);
            return;
        }
        _obj = obj;
        if (startCondition) {
            Object.assign(_obj.common, { startCondition });
        }

        // Name must always exist
        _obj.common.name = newCommon.name;
        _obj.common.expert = true;
        _obj.type = 'script';
        _obj._id = newId; // prefix + newCommon.name.replace(/[\s"']/g, '_');

        await this.socket.setObject(newId, _obj);
    }

    onEnableDisable(id: string, enabled: boolean): void {
        if (this.scripts[id]?.type === 'script') {
            const common: ioBroker.ScriptCommon = this.scripts[id].common;
            if (!!common.enabled !== enabled) {
                this.setPending(id, enabled);
            }
            common.enabled = enabled;
            common.expert = true;
            this.updateScript(id, id, common).catch(err => err !== 'canceled' && this.showJsError(err));
        }
    }

    async getLiveHost(): Promise<string | undefined> {
        for (let h = 0; h < this.hosts.length; h++) {
            const id = this.hosts[h];
            const state = await this.socket.getState(`${id}.alive`);
            if (state && state?.val) {
                return id;
            }
        }
        return undefined;
    }

    async onExport(isJsonOrText: boolean): Promise<void> {
        const d = new Date();
        let date = d.getFullYear().toString();
        let m: number | string = d.getMonth() + 1;
        if (m < 10) {
            m = `0${m}`;
        }
        date += `-${m}`;
        m = d.getDate();
        if (m < 10) {
            m = `0${m}`;
        }
        date += `-${m}-`;

        if (isJsonOrText) {
            // Export as JSON
            const host = await this.getLiveHost();
            if (!host) {
                this.showJsError(I18n.t('No active host found'));
                return;
            }
            this.socket.getRawSocket().emit(
                'sendToHost',
                host,
                'readObjectsAsZip',
                {
                    adapter: 'javascript',
                    id: 'script.js',
                    link: `${date}scripts.zip`, // request link to file and not the data itself
                    fileStorageNamespace: `admin.${this.instance}`, // new controller 5.x understands this and saves ZIP in the file store
                },
                (data: string | { data?: string; error?: string }) => {
                    if (typeof data === 'string') {
                        // it is a link to the created file
                        const a = document.createElement('a');
                        // actual position is http://IP:8081/adapter/javascript/index.html
                        // we need http://IP:8081/files/admin.0/zip/2023-06-20-scripts.zip
                        a.href = `../../files/${data}`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                    } else {
                        data.error && this.showJsError(data.error);
                        if (data.data) {
                            const a = document.createElement('a');
                            a.href = `data: application/zip;base64,${data.data}`;
                            a.download = `${date}scripts.zip`;
                            document.body.appendChild(a);
                            a.click();
                            a.remove();
                        }
                    }
                },
            );
        } else {
            // Export as ZIP with same structure of scripts but in plain text
            const zip = new JSZip();
            const usedPaths = new Set<string>();
            for (const [id, obj] of Object.entries(this.scripts)) {
                if (obj.type === 'script') {
                    const scriptObj = obj;
                    const ext =
                        scriptObj.common.engineType === 'TypeScript/ts'
                            ? 'ts'
                            : scriptObj.common.engineType === 'Blockly'
                              ? 'blockly'
                              : scriptObj.common.engineType === 'Rules'
                                ? 'rules'
                                : (scriptObj.common.engineType as ScriptType) === 'FBD'
                                  ? 'fbd'
                                  : 'js';
                    let text = `/******* (ext=${ext}/engine=${scriptObj.common.engine}/debug=${scriptObj.common.debug}/verbose=${scriptObj.common.verbose}/enabled=${scriptObj.common.enabled}) *******/\n`;
                    text += scriptObj.common.source || '';

                    // The dots of the ID are the folder structure, but the file is named after the
                    // script and not after the last level of the ID: an ID cannot hold a dot, so a
                    // script called "v0.1" is stored there as "v0_1" - naming the file after it
                    // silently renamed the script on the way out (#2364)
                    const folder = scriptIdToZipFolder(id);
                    let fileName = nameToFileName(getScriptName(id, scriptObj, I18n.getLanguage()));

                    // Two scripts of one folder may carry the same name, their IDs cannot
                    const key = `${folder}/${fileName}.${ext}`.toLowerCase();
                    if (usedPaths.has(key)) {
                        fileName = `${fileName}_${id.split('.').pop()}`;
                    }
                    usedPaths.add(key);

                    zip.file(`${folder ? `${folder}/` : ''}${fileName}.${ext}`, text);
                }
            }
            void zip.generateAsync({ type: 'blob' }).then(blob => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = `${date}scripts_plain.zip`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(a.href);
            });
        }
    }

    onImport(data: string | undefined, name?: string): void {
        this.importFile = data || null;
        this.importFileName = name || null;
        if (data) {
            this.confirmCallback = this.onImportConfirmed.bind(this);
            this.setState({ importFile: false, confirm: I18n.t('Existing scripts will be overwritten.') });
        } else {
            this.setState({ importFile: false });
        }
    }

    async onImportConfirmed(ok: boolean): Promise<void> {
        let data = this.importFile;
        const fileName = this.importFileName;
        this.importFile = null;
        this.importFileName = null;
        if (ok && data) {
            // Check if the file name indicates a plain text export (e.g., "2026-03-21-scripts_plain.zip")
            const isPlain = fileName && /_(plain|text)\.zip$/i.test(fileName);

            if (isPlain) {
                // Import plain text ZIP in browser: parse each file's first line for metadata
                data = data.split(',')[1];
                try {
                    const zip = await JSZip.loadAsync(data, { base64: true });
                    const promises: Promise<void>[] = [];

                    zip.forEach((relativePath, zipEntry) => {
                        if (zipEntry.dir) {
                            return;
                        }
                        promises.push(
                            zipEntry.async('string').then(async content => {
                                const lines = content.split('\n');
                                const firstLine = lines[0] || '';
                                const source = lines.slice(1).join('\n');

                                // Parse first line: /******* (ext=js/engine=system.adapter.javascript.0/debug=false/verbose=false/enabled=true) *******/
                                const match = firstLine.match(
                                    /\/\*{7}\s*\(ext=(\w+)\/engine=([^/]+)\/debug=(\w+)\/verbose=(\w+)\/enabled=(\w+)\)\s*\*{7}\//,
                                );

                                let engineType: ScriptType = 'Javascript/js';
                                let engine = 'system.adapter.javascript.0';
                                let debug = false;
                                let verbose = false;
                                let enabled = false;

                                if (match) {
                                    const ext = match[1];
                                    engine = match[2];
                                    debug = match[3] === 'true';
                                    verbose = match[4] === 'true';
                                    enabled = match[5] === 'true';

                                    if (ext === 'ts') {
                                        engineType = 'TypeScript/ts';
                                    } else if (ext === 'blockly') {
                                        engineType = 'Blockly';
                                    } else if (ext === 'rules') {
                                        engineType = 'Rules';
                                    } else if (ext === 'fbd') {
                                        engineType = 'FBD';
                                    }
                                }

                                // common/myFolder/myScript.js → script.js.common.myFolder.myScript
                                const { id, name, parts: pathParts } = zipPathToScript(relativePath);

                                // Ensure parent folders exist
                                const parts = id.split('.');
                                for (let i = 3; i < parts.length; i++) {
                                    const folderId = parts.slice(0, i).join('.');
                                    if (!this.scripts[folderId]) {
                                        try {
                                            await this.socket.setObject(folderId, {
                                                _id: folderId,
                                                type: 'channel',
                                                common: {
                                                    // the unsanitized path part - a folder may carry
                                                    // a dot in its name too
                                                    name: pathParts[i - 3] || parts[i - 1],
                                                    expert: true,
                                                },
                                                native: {},
                                            });
                                        } catch {
                                            // folder may already exist
                                        }
                                    }
                                }

                                await this.socket.setObject(id, {
                                    _id: id,
                                    type: 'script',
                                    common: {
                                        name,
                                        expert: true,
                                        // FBD is not known to @iobroker/types yet
                                        engineType: engineType as ioBroker.ScriptCommon['engineType'],
                                        engine,
                                        enabled,
                                        source,
                                        debug,
                                        verbose,
                                    },
                                    native: {},
                                });
                            }),
                        );
                    });

                    await Promise.all(promises);
                    this.showMessage(I18n.t('Done'));
                } catch (err) {
                    this.showJsError(err as Error);
                }
            } else {
                // Standard JSON ZIP import via host
                data = data.split(',')[1];
                const host = await this.getLiveHost();
                if (!host) {
                    this.showJsError(I18n.t('No active host found'));
                    return;
                }
                this.socket.getRawSocket().emit(
                    'sendToHost',
                    host,
                    'writeObjectsAsZip',
                    {
                        data: data,
                        adapter: 'javascript',
                        id: 'script.js',
                    },
                    (data: string | { error?: string }) => {
                        if (data === 'permissionError') {
                            this.showJsError(I18n.t(data));
                        } else if (!data || (data as { error?: string }).error) {
                            this.showJsError(
                                data ? I18n.t((data as { error?: string }).error || '') : I18n.t('Unknown error'),
                            );
                        } else {
                            this.showMessage(I18n.t('Done'));
                        }
                    },
                );
            }
        }
    }

    toggleLogLayout(): void {
        window.localStorage.setItem('App.logHorzLayout', this.state.logHorzLayout ? 'false' : 'true');
        this.setState({ logHorzLayout: !this.state.logHorzLayout });
    }

    /** The place of the editor in the current layout: the editor (its DOM node) moves in here */
    renderEditorPlace(): React.JSX.Element {
        return (
            <Box
                sx={styles.editorPane}
                key="editorPane"
                ref={this.placeEditor}
            />
        );
    }

    private readonly placeEditor = (place: HTMLDivElement | null): void => {
        if (place && this.editorHost.parentElement !== place) {
            place.appendChild(this.editorHost);
        }
    };

    /** The editor itself, always at the same place in the tree of React, so that it is never created anew */
    renderEditor(): React.ReactPortal {
        const isAnyRulesExists = Object.keys(this.scripts).reduce(
            (sum, id) => sum + ((this.scripts[id].common as ioBroker.ScriptCommon).engineType === 'Rules' ? 1 : 0),
            0,
        );

        return createPortal(
            <Editor
                key="editor"
                scriptsHash={this.state.scriptsHash}
                debugMode={this.state.debugMode}
                onDebugModeChange={value => {
                    if (!value) {
                        this.setState({ debugMode: false, debugInstance: null });
                    } else {
                        this.setState({ debugMode: true });
                    }
                }}
                visible={!this.state.resizing}
                socket={this.socket}
                adapterName={this.adapterName}
                onLocate={menuSelectId => this.setState({ menuSelectId })}
                password={this.state.password}
                runningInstances={this.state.runningInstances}
                aiEditorHelpers={this.state.aiEditorHelpers}
                menuOpened={this.state.menuOpened}
                searchText={this.state.searchText}
                themeType={this.state.themeType}
                themeName={this.state.themeName}
                theme={this.state.theme}
                expertMode={this.state.expertMode}
                onChange={(id, common) => this.onUpdateScript(id, common)}
                newRuleId={this.state.newRuleId}
                onNewRuleHandled={() => this.setState({ newRuleId: '' })}
                isAnyRulesExists={isAnyRulesExists}
                debugInstance={this.state.debugInstance}
                onSelectedChange={(id, editing) => {
                    const newState: Partial<AppState> = {};
                    let changed = false;
                    if (id !== this.state.selected) {
                        changed = true;
                        newState.selected = id;
                    }
                    if (JSON.stringify(editing) !== JSON.stringify(this.state.editing)) {
                        changed = true;
                        newState.editing = [...editing];
                    }
                    if (changed) {
                        this.setState(newState as AppState);
                    }
                }}
                onRestart={this.onRestart}
                pendingScripts={this.state.pendingScripts}
                onOpen={id => this.onSelect(id)}
                gotoLine={this.state.gotoLine}
                onGotoLineDone={() => this.setState({ gotoLine: null })}
                selected={
                    this.state.selected && this.scripts[this.state.selected]?.type === 'script'
                        ? this.state.selected
                        : ''
                }
                objects={this.scripts}
                resizing={this.state.resizing}
                onChangedChanged={changed => (this.changedScripts = changed)}
            />,
            this.editorHost,
        );
    }

    showLogButton(): React.JSX.Element {
        return (
            <Box
                key="showLog"
                title={I18n.t('Show logs')}
                sx={styles.showLogButton}
                onClick={() => {
                    window.localStorage.setItem('App.hideLog', 'false');
                    this.setState({ hideLog: false, resizing: true });
                    setTimeout(() => this.setState({ resizing: false }), 300);
                }}
            >
                <IconShowLog />
            </Box>
        );
    }

    renderErrorDialog(): React.JSX.Element | null {
        return this.state.errorText ? (
            <DialogError
                key="dialogError"
                onClose={() => this.setState({ errorText: '' })}
                text={this.state.errorText}
            />
        ) : null;
    }

    renderRecipeDialog(): React.JSX.Element | null {
        if (!this.state.showRecipes) {
            return null;
        }
        // the instance the new script runs in: a running one, the catalog comes from it
        const instanceId = Object.keys(this.state.runningInstances).find(id => this.state.runningInstances[id]) || '';
        return (
            <Suspense
                key="recipes"
                fallback={null}
            >
                <RecipeDialog
                    socket={this.socket}
                    theme={this.state.theme}
                    themeType={this.state.themeType}
                    instanceId={instanceId}
                    existingIds={Object.keys(this.scripts)}
                    onClose={id => {
                        this.setState({ showRecipes: false });
                        if (id) {
                            // as after "Add new script": the list knows the script a moment later
                            setTimeout(() => this.onSelect(id), 1000);
                        }
                    }}
                />
            </Suspense>
        );
    }

    renderMain(): React.JSX.Element {
        let content;
        if (this.state.debugMode || this.state.hideLog) {
            content = (
                <>
                    {!this.state.debugMode && this.state.hideLog ? this.showLogButton() : undefined}
                    {this.renderEditorPlace()}
                </>
            );
        } else {
            content = (
                <ReactSplit
                    direction={this.state.logHorzLayout ? SplitDirection.Horizontal : SplitDirection.Vertical}
                    initialSizes={this.logSplit.current(this.state.logSizes)}
                    minWidths={[500, 100]}
                    minHeights={[150, 50]}
                    onResizeStarted={() => this.setState({ resizing: true })}
                    onResizeFinished={(_gutterIdx, logSizes) => {
                        this.logSplit.update(logSizes);
                        this.setState({ logSizes: logSizes as [number, number], resizing: false });
                        window.localStorage.setItem('JS.logSizes', JSON.stringify(logSizes));
                    }}
                    gutterClassName={this.logSplit.gutterClassName(this.state.themeType)}
                >
                    {this.renderEditorPlace()}
                    <div
                        key="log"
                        ref={this.logRef}
                        style={styles.logPane}
                    >
                        <Log
                            verticalLayout={!this.state.logHorzLayout}
                            onLayoutChange={() => this.toggleLogLayout()}
                            editing={this.state.editing}
                            socket={this.socket}
                            selected={this.state.selected}
                            onHideLog={() => {
                                window.localStorage.setItem('App.hideLog', 'true');
                                this.setState({ hideLog: true, resizing: true });
                                setTimeout(() => this.setState({ resizing: false }), 300);
                            }}
                        />
                    </div>
                </ReactSplit>
            );
        }

        return (
            <Box
                sx={styles.content}
                className="iobVerticalSplitter"
                key="main"
            >
                <Box
                    key="closeMenu"
                    sx={styles.menuOpenCloseButton}
                    onClick={() => {
                        window.localStorage.setItem('App.menuOpened', this.state.menuOpened ? 'false' : 'true');
                        this.setState({ menuOpened: !this.state.menuOpened, resizing: true });
                        setTimeout(() => this.setState({ resizing: false }), 300);
                    }}
                >
                    <IconMenuArrow
                        open={this.state.menuOpened}
                        fontSize="inherit"
                    />
                </Box>
                {this.state.message ? (
                    <DialogMessage
                        key="dialogMessage"
                        onClose={() => this.setState({ message: '' })}
                        text={this.state.message}
                    />
                ) : null}
                {this.renderErrorDialog()}
                {this.renderRecipeDialog()}
                {this.state.importFile ? (
                    <DialogImportFile
                        key="dialogImportFile"
                        onClose={(data, name) => this.onImport(data, name)}
                    />
                ) : null}
                {this.state.confirm ? (
                    <DialogConfirm
                        key="dialogConfirm"
                        onClose={result => {
                            this.state.confirm && this.setState({ confirm: '' });
                            this.confirmCallback && this.confirmCallback(result);
                            this.confirmCallback = null;
                        }}
                        text={this.state.confirm}
                    />
                ) : null}
                {this.renderPasswordDialog()}
                {content}
            </Box>
        );
    }

    render(): React.JSX.Element {
        if (!this.state.ready) {
            // return (<CircularProgress style={styles.progress} size={50} />);
            return (
                <StyledEngineProvider injectFirst>
                    <ThemeProvider theme={this.state.theme}>
                        <CssBaseline />
                        <Loader themeType={this.state.themeType} />
                    </ThemeProvider>
                </StyledEngineProvider>
            );
        }

        let context;
        if (this.state.menuOpened) {
            context = (
                <ReactSplit
                    direction={SplitDirection.Horizontal}
                    initialSizes={this.menuSplit.current(this.state.splitSizes)}
                    minWidths={[270, 400]}
                    onResizeFinished={(_gutterIdx, splitSizes): void => {
                        this.menuSplit.update(splitSizes);
                        this.setState({ splitSizes: splitSizes as [number, number] });
                        window.localStorage.setItem('JS.splitSizes', JSON.stringify(splitSizes));
                    }}
                    gutterClassName={this.menuSplit.gutterClassName(this.state.themeType)}
                >
                    <div
                        style={styles.mainDiv}
                        key="menu"
                        ref={this.menuRef}
                    >
                        <SideMenu
                            password={this.state.password}
                            debugMode={this.state.debugMode}
                            onDebugInstance={data => this.setState({ debugInstance: data, debugMode: !!data })}
                            key="sidemenu"
                            scripts={this.scripts}
                            scriptsHash={this.state.scriptsHash}
                            instances={this.state.instances}
                            instanceHosts={this.state.instanceHosts}
                            onRename={this.onRename.bind(this)}
                            socket={this.socket}
                            selectId={this.state.menuSelectId}
                            onEdit={this.onEdit.bind(this)}
                            expertMode={this.state.expertMode}
                            themeName={this.state.themeName}
                            onThemeChange={themeName => {
                                Utils.setThemeName(themeName);
                                const themeType = Utils.getThemeType(themeName);
                                this.setState({ themeName, themeType }, () => this.toggleTheme(themeName));
                            }}
                            runningInstances={this.state.runningInstances}
                            pendingScripts={this.state.pendingScripts}
                            onExpertModeChange={(expertMode: boolean): void => this.onExpertModeChange(expertMode)}
                            onDelete={this.onDelete.bind(this)}
                            onAddNew={this.onAddNew.bind(this)}
                            onRecipes={() => this.setState({ showRecipes: true })}
                            onEnableDisable={this.onEnableDisable.bind(this)}
                            onExport={this.onExport.bind(this)}
                            width={500} // TODO: https://github.com/ioBroker/ioBroker.javascript/issues/1643
                            onImport={() => this.setState({ importFile: true })}
                            onSearch={searchText => this.setState({ searchText })}
                            version={this.props.version}
                            changedScripts={this.changedScripts}
                        />
                    </div>
                    {this.renderMain()}
                </ReactSplit>
            );
        } else {
            context = this.renderMain();
        }

        return (
            <StyledEngineProvider injectFirst>
                <ThemeProvider theme={this.state.theme}>
                    <CssBaseline />
                    <ScrollbarStyles theme={this.state.theme} />
                    <div style={styles.root}>
                        <ContextWrapper socket={this.socket}>
                            {context}
                            {this.renderEditor()}
                        </ContextWrapper>
                    </div>
                </ThemeProvider>
            </StyledEngineProvider>
        );
    }
}
