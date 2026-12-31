import React, { Suspense } from 'react';

import {
    Toolbar,
    Button,
    IconButton,
    Tabs,
    Tab,
    Badge,
    Snackbar,
    Menu,
    MenuItem,
    Checkbox,
    Divider,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    LinearProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Tooltip,
    Paper,
    Box,
} from '@mui/material';

import { red, green } from '@mui/material/colors';

import {
    MdSave as IconSave,
    MdCompareArrows as IconDiff,
    MdHistory as IconHistory,
    MdHourglassEmpty as IconStartCondition,
    MdCancel as IconCancel,
    MdClose as IconClose,
    MdInput as IconDoEdit,
    MdGpsFixed as IconLocate,
    MdClearAll as IconCloseAll,
    MdBuild as IconDebugMenu,
    MdBugReport as IconDebug,
    MdPlaylistAddCheck as IconVerbose,
    MdBugReport as IconDebugMode,
    MdBrightness4 as IconAstro,
    MdCode as IconCode,
    MdAutoFixHigh as IconWizard,
    MdUndo as IconUndo,
    MdRedo as IconRedo,
    MdHelpOutline as IconHelp,
    MdMenuBook as IconRecipe,
} from 'react-icons/md';

import {
    FaClock as IconCron,
    FaClipboardList as IconSelectId,
    FaFileExport as IconExport,
    FaFileImport as IconImport,
    FaFlagCheckered as IconCheck,
} from 'react-icons/fa';

import ImgJS from './assets/js.svg';
import ImgBlockly from './assets/blockly.svg';
import ImgTypeScript from './assets/typescript.svg';
import ImgBlockly2Js from './assets/blockly2js.svg';
import ImgRules2Js from './assets/rules2js.svg';
import ImgRules from './assets/rules.svg';
import ImgFbd from './assets/fbd.svg';
import ImgFbd2Js from './assets/fbd2js.svg';

import ImgOidName from './assets/oid-name.svg';
import ImgOidNamePath from './assets/oid-name-path.svg';
import ImgOidId from './assets/oid-id.svg';
import ImgOidIdFull from './assets/oid-id-full.svg';

const OID_DISPLAY_MODE_ICONS = [ImgOidName, ImgOidNamePath, ImgOidId, ImgOidIdFull];

import {
    I18n,
    DialogCron,
    DialogConfirm,
    DialogSelectID,
    type IobTheme,
    type ThemeType,
    type AdminConnection,
    type ThemeName,
    IconPlayPause,
    IconRefresh,
    IconResult,
} from '@iobroker/gui-components';
import { GrowIn, growIn, shrinkOut } from './Components/Motion';

import steps, { STEPS } from './Components/RulesEditor/helpers/Tour';
import type { AstroTimes, ScriptType } from './types';
import Connecting from './Components/Connecting';
import { decryptText, encryptText } from './Components/crypto';
import { getStartCondition, type StartCondition } from './startCondition';
import ScriptPauseControl from './Components/ScriptPauseControl';
import { loadFbEditor } from './FbEditor/preload';
import { getScriptName } from './scriptNames';
import type { RecipeKind, ScriptRecipe } from './Recipes/types';

import type BlocklyEditorImport from './Components/BlocklyEditor';
import type { FbEditorApi } from './FbEditor';
import type ScriptEditorVanillaMonacoImport from './Components/ScriptEditorVanillaMonaco';

const BlocklyEditor = React.lazy(() => import('./Components/BlocklyEditor'));
type BlocklyEditorType = InstanceType<typeof BlocklyEditorImport>;
type ScriptEditorType = InstanceType<typeof ScriptEditorVanillaMonacoImport>;
const RulesEditor = React.lazy(() => import('./Components/RulesEditor'));
const Debugger = React.lazy(() => import('./Components/Debugger'));
const ScriptEditorComponent = React.lazy(() => import('./Components/ScriptEditorVanillaMonaco'));
const DialogScriptEditor = React.lazy(() => import('./Dialogs/ScriptEditor'));
const DialogDocumentation = React.lazy(() => import('./Dialogs/Documentation'));
const AiChatPanel = React.lazy(() => import('./AiChat/AiChatPanel'));
const AiDiffView = React.lazy(() => import('./AiChat/AiDiffView'));
const DialogDiff = React.lazy(() => import('./Dialogs/Diff'));
const DialogHistory = React.lazy(() => import('./Dialogs/History'));
const DialogStartCondition = React.lazy(() => import('./Dialogs/StartCondition'));
const RecipeDialog = React.lazy(() => import('./Recipes/RecipeDialog'));
const RecipeBanner = React.lazy(() => import('./Recipes/RecipeBanner'));
const RecipeExportDialog = React.lazy(() => import('./Recipes/ExportDialog'));
// the tour of the Rules editor
const Tour = React.lazy(() => import('reactour'));
const FbEditor = React.lazy(loadFbEditor);

import ReactSplit, { SplitDirection } from '@devbookhq/splitter';
import { SplitSizes } from './Components/splitSizes';
import { getAllScripts } from './AiChat/AiScriptAnalyzer';
import { findBestTarget } from './AiChat/findAiBlockTarget';
import type { ScriptInfo, EditorAiActionRequest, EditorApi } from './AiChat/AiChatTypes';
import { setAiHelpersEnabled } from './AiChat/aiHelpersEnabled';

declare global {
    interface Window {
        systemLang: ioBroker.Languages;
        main: {
            objects: Record<string, ioBroker.ScriptObject | ioBroker.InstanceObject | ioBroker.ChannelObject>;
            getObject: (id: string, cb: (err: Error | null | undefined, obj?: ioBroker.Object | null) => void) => void;
            getState: (id: string, cb: (err: Error | null | undefined, state?: ioBroker.State | null) => void) => void;
            instances: string[];
            /** Credentials of the central store: name and the fields each of them has - never a value */
            secrets: { name: string; fields: string[] }[];
            selectIdDialog: (
                initValue: string | null,
                type: ('state' | 'all' | 'meta' | 'script' | 'enum' | null) | ((selected: string) => void),
                cb?: (selected: string) => void,
            ) => void;
            cronDialog: (initValue: string | null, cb: (selected: string) => void) => void;
            showScriptDialog: (script: string, args: any[], isReturn: boolean, cb: (newScript: string) => void) => void;
        };
    }
}

const images: Record<ScriptType | 'def', string> = {
    Blockly: ImgBlockly,
    'Javascript/js': ImgJS,
    Rules: ImgRules,
    FBD: ImgFbd,
    def: ImgJS,
    'TypeScript/ts': ImgTypeScript,
};

/** A function block diagram - a script type that `@iobroker/types` does not know yet */
function isFbd(common: { engineType?: string } | null | undefined): boolean {
    return common?.engineType === 'FBD';
}

const MENU_ITEM_HEIGHT = 48;
const COLOR_DEBUG = '#02a102';
const COLOR_VERBOSE = '#70aae9';
const COLOR_RUN = green[400];
const COLOR_PAUSE = red[400];

const styles: Record<string, any> = {
    toolbar: (theme: IobTheme): React.CSSProperties => ({
        minHeight: 38, // Theme.toolbar.height,
        boxShadow:
            '0px 2px 4px -1px rgba(0, 0, 0, 0.2), 0px 4px 5px 0px rgba(0, 0, 0, 0.14), 0px 1px 10px 0px rgba(0, 0, 0, 0.12)',
        backgroundColor: theme.palette.mode === 'dark' ? '#1e1e1e' : '#E2E2E2',
    }),
    toolbarButtons: {
        padding: 4,
        marginLeft: 4,
    },
    toolbarButtonsDisabled: {
        filter: 'grayscale(100%)',
        opacity: 0.5,
    },
    /*
     * The editor area is the last of the three siblings this component renders into its pane - tabs,
     * toolbar, editor. Its height used to be guessed as `calc(100% - 96px)` from the height the tabs
     * and the toolbar are *expected* to have. Whenever they were taller, the editor hung over the
     * bottom edge of its pane and the horizontal scrollbar it draws there landed on the 8px gutter of
     * the splitter, which swallowed the mousedown - the log could not be resized anymore (#2351).
     * `styles.editorPane` of `App.tsx` is a flex column, so the editor now simply takes what is left.
     */
    editorDiv: {
        flex: '1 1 0',
        minHeight: 0,
        width: '100%',
        overflow: 'hidden',
        position: 'relative',
    },
    textButton: {
        marginRight: 10,
        minHeight: 24,
        padding: '6px 16px',
        height: 32,
    },
    saveButton: {
        background: '#ff9900',
    },
    textIcon: {
        marginLeft: 8,
    },
    tabIcon: {
        width: 24,
        height: 24,
        verticalAlign: 'middle',
        marginBottom: 2,
        marginRight: 2,
        borderRadius: 3,
    },
    hintIcon: {
        // fontSize: 32,
        padding: '0 8px 0 8px',
    },
    hintText: {
        // fontSize: 18
    },
    hintButton: {
        marginTop: 8,
        marginLeft: 20,
    },
    tabMenuButton: {
        position: 'absolute',
        top: 0,
        right: 0,
    },
    tabChanged: (theme: IobTheme): React.CSSProperties => ({
        color: theme.palette.secondary.main,
    }),
    tabText: {
        maxWidth: 130,
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        display: 'inline-block',
        verticalAlign: 'middle',
    },
    tabChangedIcon: {
        color: '#FF0000',
        fontSize: 16,
        marginLeft: 5,
    },
    closeButton: {
        marginLeft: 5,
    },
    notRunning: {
        color: '#ffbc00',
        marginRight: 8,
        marginLeft: 8,
    },
    /** The start/stop button fades into the color of the new state */
    colorFade: {
        transition: 'color 0.4s ease, background-color 150ms',
    },
    /** The check mark after saving */
    savedMark: {
        marginLeft: 4,
        marginRight: 4,
    },
    tabButton: {
        minHeight: 48,
    },
    menuIcon: {
        width: 18,
        height: 18,
        borderRadius: 2,
        marginRight: 5,
    },
};

interface EditorProps {
    socket: AdminConnection;
    objects: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>;
    searchText: string;
    selected: string;
    menuOpened: boolean;
    themeType: ThemeType;
    runningInstances: Record<string, boolean>;
    /** `native.aiEditorHelpers` per javascript instance. A missing entry means "not configured" => enabled */
    aiEditorHelpers: Record<string, boolean>;
    /** Stores the script. If it returns a promise, it tells whether the script was stored. */
    onChange: (id: string, common: ioBroker.ScriptCommon) => void | Promise<boolean>;
    onSelectedChange: (selected: string, editing: string[]) => void;
    /** Restarts the script. If it returns a promise, the restart button turns until it is resolved. */
    onRestart?: (id: string) => void | Promise<void>;
    /** Scripts that were started or stopped and are not confirmed by their instance yet: the wanted `enabled` */
    pendingScripts?: Record<string, boolean>;
    /** Opens another script, like the diagram of a block */
    onOpen?: (id: string) => void;
    debugMode: boolean;
    visible: boolean;
    onMenuOpened?: (opened: boolean) => void;
    onSearch?: (searchText: string) => void;
    onThemeChange?: (themeType: ThemeType) => void;
    debugInstance: { adapter?: string; instance?: string } | null;
    onLocate: (menuSelectId: string) => void;
    theme: IobTheme;
    themeName: ThemeName;
    onDebugModeChange: (debugMode: boolean) => void;
    adapterName: string;
    expertMode: boolean;
    isAnyRulesExists: number;
    /** A rule that was just created - its editor opens the wizard once */
    newRuleId: string;
    onNewRuleHandled: () => void;
    resizing: boolean;
    onChangedChanged: (changed: { [id: string]: boolean }) => void;
    /** The line to show as soon as this script is open (a link from admin) */
    gotoLine?: { id: string; line: number } | null;
    /** The line was shown, or the script did not open in time */
    onGotoLineDone?: () => void;
    password: string;
    scriptsHash: number;
}

interface EditorState {
    selected: string;
    editing: string[];
    changed: Record<string, boolean>;
    blockly: boolean | null;
    rules: boolean | null;
    /** A function block diagram */
    fbd: boolean | null;
    debugEnabled: boolean;
    verboseEnabled: boolean;
    showCompiledCode: boolean;
    showSelectId: boolean;
    showCron: boolean;
    /** Diff of the selected script against the version in the objects DB */
    showDiff: boolean;
    /** The list of saved versions of the selected script */
    showHistory: boolean;
    showStartCondition: boolean;
    /** The dialog to update the script to the newest version of its recipe */
    showRecipeUpdate: boolean;
    /** The script for "Export as recipe": its Blockly XML, or its code */
    recipeExport: { kind: RecipeKind; text: string } | null;
    showScript: boolean;
    showAstro: boolean;
    /** The API documentation is open; `word` is the identifier that was under the cursor */
    showDoc: { word: string | null } | null;
    astroEvents: null | AstroTimes;
    insert: string;
    searchText: string;
    themeType: ThemeType;
    visible: boolean;
    cmdToBlockly: '' | 'export' | 'import' | 'check';
    cmdToRules: '' | 'export' | 'import';
    menuOpened: boolean;
    menuTabsOpened: boolean;
    runningInstances: Record<string, boolean>;
    showDebugMenu: boolean;
    toast: string;
    instancesLoaded: boolean;
    isTourOpen: boolean;
    tourStep: number;
    showAdapterDebug: boolean;
    confirm: string;
    askAboutDebug: boolean;
    menuDebugAnchorEl: null | HTMLElement;
    menuOidDisplayAnchorEl: null | HTMLElement;
    oidDisplayMode: number;
    oidShowIcon: boolean;
    triggerPrettier: number;
    aiChatOpen: boolean;
    /** The AI chat uses the whole editor area instead of sharing it with the editor */
    aiChatMaximized: boolean;
    aiDiffView: { original: string; modified: string } | null;
    aiActionRequest: EditorAiActionRequest | null;
    inlineAskHandler: ((question: string, code: string) => Promise<string>) | null;
    aiCompletionsEnabled: boolean;
    scriptConflict: string;
    /** The script whose restart is not finished yet: its restart button turns */
    restarting: string;
    /** After saving, a check mark (or a cross if it failed) is drawn in the toolbar for a moment */
    savedMark: { id: string; ok: boolean; count: number } | null;
}

/** How long the check mark after saving stays in the toolbar */
const SAVED_MARK_MS = 2_500;

class Editor extends React.Component<EditorProps, EditorState> {
    private getSelect: (() => string | undefined) | null = null;
    private changedMirror: { [id: string]: boolean } = {};

    private cron: { initValue: string | null; callback: null | ((selected: string) => void); type?: string } = {
        initValue: null,
        callback: null,
    };

    private scriptDialog: {
        initValue: string | null;
        callback: null | ((selected: string) => void);
        args: null | any[];
        isReturn: boolean;
    } = {
        initValue: null,
        callback: null,
        args: null,
        isReturn: false,
    };

    private objects: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>;

    private readonly scripts: Record<string, ioBroker.ScriptCommon>;

    // required by selectIdDialog in Blockly
    private selectId: {
        initValue: string | null;
        callback: null | ((selected: string | string[] | undefined) => void);
        type?: 'state' | 'all' | 'meta' | 'script' | 'enum' | null;
    } = {
        initValue: null,
        callback: null,
    };

    private confirmCallback: null | ((result: boolean) => void) = null;

    private blocklyEditorRef = React.createRef<BlocklyEditorType>();
    private fbdEditorRef = React.createRef<FbEditorApi>();
    private scriptEditorRef = React.createRef<ScriptEditorType>();
    private gotoLineTimer: ReturnType<typeof setTimeout> | null = null;
    private gotoLineTries = 0;

    private lastKnownTs: Record<string, number> = {};

    /** The DOM elements of the tabs, to let them grow when they are opened and shrink when they are closed */
    private readonly tabElements: Record<string, HTMLElement> = {};

    /** Tabs that are shown already: only a newly opened tab grows */
    private readonly knownTabs = new Set<string>();

    /** Tabs that shrink right now, before they are closed */
    private readonly closingTabs = new Set<string>();

    private savedMarkTimer: ReturnType<typeof setTimeout> | null = null;

    private savedCount = 0;

    constructor(props: EditorProps) {
        super(props);

        let selected = window.localStorage.getItem('Editor.selected') || '';
        const editingStr = window.localStorage.getItem('Editor.editing') || '[]';
        let editing: string[];
        try {
            editing = JSON.parse(editingStr);
        } catch {
            editing = [];
        }
        if (selected && !editing.includes(selected)) {
            editing.push(selected);
        }

        if (selected && !this.props.password && this.props.objects[selected]?.native?.protected) {
            // get another tab
            selected = editing.find(id => !this.props.objects[id]?.native?.protected) || '';
        }
        if (!selected && editing.length) {
            if (this.props.password) {
                selected = editing[0];
            } else {
                selected = editing.find(id => !this.props.objects[id]?.native?.protected) || '';
            }
        }

        this.state = {
            askAboutDebug: false,
            astroEvents: null,
            blockly: null,
            changed: {}, // for every script
            cmdToBlockly: '',
            cmdToRules: '',
            confirm: '',
            debugEnabled: false,
            editing, // array of opened scripts
            insert: '',
            instancesLoaded: false,
            isTourOpen: window.localStorage.getItem('tour') !== 'true',
            menuDebugAnchorEl: null,
            menuOidDisplayAnchorEl: null,
            oidDisplayMode: parseInt(window.localStorage.getItem('Blockly.FieldOID.displayMode') || '0', 10) || 0,
            oidShowIcon: window.localStorage.getItem('Blockly.FieldOID.showIcon') === 'true',
            menuOpened: !!this.props.menuOpened,
            menuTabsOpened: false,
            aiChatOpen: window.localStorage.getItem('Editor.aiChatOpen') === 'true',
            aiChatMaximized: window.localStorage.getItem('Editor.aiChatMaximized') === 'true',
            aiDiffView: null,
            aiActionRequest: null,
            inlineAskHandler: null,
            aiCompletionsEnabled: window.localStorage.getItem('Editor.aiCompletions') !== 'false',
            triggerPrettier: 1,
            scriptConflict: '',
            restarting: '',
            savedMark: null,
            rules: null,
            fbd: null,
            runningInstances: this.props.runningInstances || {},
            searchText: '',
            selected,
            showAdapterDebug: false,
            showAstro: false,
            showDoc: null,
            showCompiledCode: false,
            showCron: false,
            showDiff: false,
            showHistory: false,
            showStartCondition: false,
            showRecipeUpdate: false,
            recipeExport: null,
            showDebugMenu: false,
            showScript: false,
            showSelectId: false,
            themeType: this.props.themeType,
            toast: '',
            tourStep: STEPS.selectTriggers,
            verboseEnabled: false,
            visible: props.visible,
        };

        // the tabs of the last session are there from the start and do not grow
        editing.forEach(id => this.knownTabs.add(id));

        this.setChangedInAdmin();

        window.systemLang = I18n.getLanguage();
        window.main = {
            objects: {},
            getObject: (id: string, cb: (err: null | Error | undefined, obj?: ioBroker.Object | null) => void) =>
                this.props.socket
                    .getObject(id)
                    .then(obj => cb?.(null, obj))
                    .catch(err => cb?.(err)),
            getState: (id: string, cb: (err: null | Error | undefined, state?: ioBroker.State | null) => void) =>
                this.props.socket
                    .getState(id)
                    .then(state => cb?.(null, state))
                    .catch(err => cb?.(err)),
            instances: [],
            secrets: [],
            selectIdDialog: (
                initValue: string | null,
                type: ('state' | 'all' | 'meta' | 'script' | 'enum' | null) | ((selected: string) => void),
                cb?: (selected: string) => void,
            ): void => {
                if (typeof type === 'function') {
                    cb = type;
                    type = null;
                }
                this.selectId.callback = cb as (selected: string | string[] | undefined) => void;
                this.selectId.initValue = initValue;
                this.selectId.type = type;
                this.setState({ showSelectId: true });
            },
            cronDialog: (initValue, cb) => {
                this.cron.callback = cb;
                this.cron.initValue = initValue;
                this.setState({ showCron: true });
            },
            showScriptDialog: (
                value: string,
                args: any[],
                isReturn: boolean,
                cb: (newScript: string) => void,
            ): void => {
                this.scriptDialog.callback = cb;
                this.scriptDialog.initValue = value;
                this.scriptDialog.args = args;
                this.scriptDialog.isReturn = isReturn || false;
                this.setState({ showScript: true });
            },
        };

        this.objects = props.objects;

        this.scripts = {};

        void this.getAllAdapterInstances().then(() => {
            // to enable logging
            if (this.props.onSelectedChange && this.state.selected) {
                setTimeout(() => this.props.onSelectedChange(this.state.selected, this.state.editing), 100);
            }
        });
    }

    async getAllAdapterInstances(): Promise<void> {
        const instanceObjects = await this.props.socket.getAdapterInstances(true);
        const objects: Record<string, ioBroker.InstanceObject> = {};
        const instances = instanceObjects.map(obj => {
            objects[obj._id] = obj;
            return obj._id;
        });
        window.main.objects = objects;
        window.main.instances = instances;
        this.setState({ instancesLoaded: true });
    }

    static onInstanceChanged(id: string, obj: ioBroker.Object | null | undefined): void {
        if (!id) {
            return;
        }

        if (!obj && window.main.instances.includes(id)) {
            delete window.main.objects[id];
            const pos = window.main.instances.indexOf(id);
            window.main.instances.splice(pos, 1);
        } else if (obj?.type === 'instance') {
            // update instances
            if (!window.main.instances.includes(id)) {
                window.main.instances.push(id);
                window.main.instances.sort();
            }
            window.main.objects[id] = obj;
        }
    }

    setChangedInAdmin(): void {
        const isChanged = Object.keys(this.state.changed).find(id => this.state.changed[id]);

        // Sync this.state.changed and this.changedMirror
        Object.keys(this.state.changed).forEach(id => {
            this.changedMirror[id] = this.state.changed[id];
        });
        Object.keys(this.changedMirror).forEach(id => {
            if (this.state.changed[id] === undefined) {
                delete this.changedMirror[id];
            }
        });

        this.props.onChangedChanged(this.changedMirror);

        if (typeof window.parent !== 'undefined' && window.parent) {
            // @ts-expect-error by design
            window.parent.configNotSaved = !!isChanged;
        }
    }

    componentDidMount(): void {
        window.addEventListener('beforeunload', this.onBrowserClose, false);
        void this.props.socket.subscribeObject('system.adapter.*', Editor.onInstanceChanged);
        void this.loadSecrets();
        setAiHelpersEnabled(this.isAiHelpersEnabled());
    }

    /**
     * Reads which credentials the central store holds, so the Blockly "secret" block can offer them.
     * Only the names and the field names are transferred - the decrypted values stay in the adapter.
     *
     * @param runningInstances The javascript instances that are alive; defaults to the known ones
     */
    async loadSecrets(runningInstances?: Record<string, boolean>): Promise<void> {
        runningInstances ||= this.state.runningInstances;
        const instance = Object.keys(runningInstances).find(id => runningInstances[id]);
        if (!instance) {
            return;
        }
        try {
            const result: { secrets?: { name: string; fields: string[] }[] } = await this.props.socket.sendTo(
                instance.replace('system.adapter.', ''),
                'getSecrets',
                null,
            );
            window.main.secrets = result?.secrets || [];
        } catch (e) {
            console.error(`Cannot read the credentials: ${e as Error}`);
        }
    }

    componentWillUnmount(): void {
        if (this.gotoLineTimer) {
            clearTimeout(this.gotoLineTimer);
            this.gotoLineTimer = null;
        }
        window.removeEventListener('beforeunload', this.onBrowserClose);
        void this.props.socket.unsubscribeObject('system.adapter.*', Editor.onInstanceChanged);
        if (this.savedMarkTimer) {
            clearTimeout(this.savedMarkTimer);
            this.savedMarkTimer = null;
        }
    }

    /** A tab was rendered (or removed): a newly opened tab grows to its width */
    onTabRef(id: string, element: HTMLElement | null): void {
        if (!element) {
            delete this.tabElements[id];
            return;
        }
        this.tabElements[id] = element;
        if (!this.knownTabs.has(id)) {
            this.knownTabs.add(id);
            growIn(element, 'x');
        }
    }

    /** Shows the check mark after saving (or the cross, if it failed) for a moment */
    showSavedMark(id: string, ok: boolean): void {
        if (this.savedMarkTimer) {
            clearTimeout(this.savedMarkTimer);
        }
        this.savedMarkTimer = setTimeout(() => {
            this.savedMarkTimer = null;
            this.setState({ savedMark: null });
        }, SAVED_MARK_MS);
        this.savedCount++;
        this.setState({ savedMark: { id, ok, count: this.savedCount } });
    }

    /** Stores the script; when it is stored, a check mark confirms it */
    storeScript(id: string, common: ioBroker.ScriptCommon): void {
        const result = this.props.onChange?.(id, common);
        if (result instanceof Promise) {
            void result.then(ok => this.showSavedMark(id, ok));
        }
    }

    /**
     * Shows the line of a link to a script, as soon as the script is open and its source is in the editor:
     * Monaco is loaded lazily and gets the source after it was mounted. Gives up after 5 seconds.
     */
    tryGotoLine(): void {
        const target = this.props.gotoLine;
        if (!target || this.gotoLineTimer) {
            return;
        }
        const ref = this.state.selected === target.id ? this.scriptEditorRef.current : null;
        const lines = (ref?.getEditorContent?.() || '').split('\n').length;
        const giveUp = this.gotoLineTries >= 25;
        if (ref?.goToLine && (lines >= target.line || giveUp)) {
            ref.goToLine(target.line);
        } else if (!giveUp) {
            this.gotoLineTries++;
            this.gotoLineTimer = setTimeout(() => {
                this.gotoLineTimer = null;
                this.tryGotoLine();
            }, 200);
            return;
        }
        this.gotoLineTries = 0;
        this.props.onGotoLineDone?.();
    }

    componentDidUpdate(prevProps: EditorProps): void {
        if (this.props.gotoLine && prevProps.gotoLine !== this.props.gotoLine) {
            this.gotoLineTries = 0;
            this.tryGotoLine();
        }
        // The instance settings or the selected script (and with it the engine) may have changed
        setAiHelpersEnabled(this.isAiHelpersEnabled());

        // a tab that was closed ("close all but current" too) grows again, when it is opened anew
        this.knownTabs.forEach(id => !this.state.editing.includes(id) && this.knownTabs.delete(id));

        if (prevProps.scriptsHash !== this.props.scriptsHash) {
            // Check if any currently editing script was modified externally
            for (const id of this.state.editing) {
                const obj = this.props.objects[id];
                if (!obj || obj.type !== 'script') {
                    continue;
                }
                const newTs = obj.ts || 0;
                const knownTs = this.lastKnownTs[id];

                // Only check scripts we've already loaded (have a known ts)
                if (knownTs !== undefined && newTs !== knownTs) {
                    if (this.state.changed[id]) {
                        // User has local unsaved changes - show conflict dialog
                        if (!this.state.scriptConflict) {
                            this.setState({ scriptConflict: id });
                        }
                    } else {
                        // No local changes - silently reload the script
                        this.scripts[id] = this.getScriptFromObject(id)!;
                        this.lastKnownTs[id] = newTs;
                    }
                }
            }
        }
    }

    onBrowserClose = (e: BeforeUnloadEvent): string | void => {
        const isChanged = Object.keys(this.scripts).find(
            id => JSON.stringify(this.scripts[id]) !== JSON.stringify(this.getScriptFromObject(id)),
        );

        if (isChanged) {
            console.log(`Script ${JSON.stringify(this.scripts[isChanged])}`);
            const message = I18n.t('Configuration not saved.');
            e = e || window.event;
            // For IE and Firefox
            if (e) {
                e.returnValue = message;
            }

            // For Safari
            return message;
        }
    };

    removeNonExistingScripts(nextProps: EditorProps | null, newState: Partial<EditorState>): boolean {
        nextProps = nextProps || this.props;
        newState = newState || {};

        let _changed = false;
        if (this.state.editing) {
            const isAnyNonExists = this.state.editing.find(id => nextProps && !nextProps.objects[id]);

            if (isAnyNonExists) {
                // remove non-existing scripts
                const editing: string[] = [...this.state.editing];
                for (let i = editing.length - 1; i >= 0; i--) {
                    if (!this.objects[editing[i]]) {
                        _changed = true;
                        editing.splice(i, 1);
                    }
                }
                if (_changed) {
                    newState.editing = editing;
                }
                if (this.state.selected && !this.objects[this.state.selected]) {
                    _changed = true;
                    newState.selected = editing[0] || '';
                    if (newState.selected && this.scripts[newState.selected]) {
                        if (this.state.blockly !== (this.scripts[newState.selected].engineType === 'Blockly')) {
                            newState.blockly = this.scripts[newState.selected].engineType === 'Blockly';
                            _changed = true;
                        }
                        if (this.state.rules !== (this.scripts[newState.selected].engineType === 'Rules')) {
                            newState.rules = this.scripts[newState.selected].engineType === 'Rules';
                            _changed = true;
                        }
                        if (this.state.fbd !== isFbd(this.scripts[newState.selected])) {
                            newState.fbd = isFbd(this.scripts[newState.selected]);
                            _changed = true;
                        }
                        if (this.state.verboseEnabled !== this.scripts[newState.selected].verbose) {
                            newState.verboseEnabled = this.scripts[newState.selected].verbose;
                            _changed = true;
                        }
                        if (this.state.debugEnabled !== this.scripts[newState.selected].debug) {
                            newState.debugEnabled = this.scripts[newState.selected].debug;
                            _changed = true;
                        }
                    }
                }
            }
        }
        return _changed;
    }

    UNSAFE_componentWillReceiveProps(nextProps: EditorProps): void {
        const newState: Partial<EditorState> = {};
        let _changed = false;

        if (JSON.stringify(nextProps.runningInstances) !== JSON.stringify(this.state.runningInstances)) {
            _changed = true;
            newState.runningInstances = nextProps.runningInstances;
            // A (re)started instance may know other credentials than the one we asked before
            void this.loadSecrets(nextProps.runningInstances);
        }

        if (this.state.menuOpened !== nextProps.menuOpened) {
            newState.menuOpened = nextProps.menuOpened;
            _changed = true;
        }

        if (this.state.themeType !== nextProps.themeType) {
            newState.themeType = nextProps.themeType;
            _changed = true;
        }

        // check if all opened files still exists
        if (this.removeNonExistingScripts(nextProps, newState)) {
            _changed = true;
        }

        // update search text
        if (this.state.searchText !== nextProps.searchText) {
            newState.searchText = nextProps.searchText;
            _changed = true;
        }

        // if objects read
        if (this.objects !== nextProps.objects) {
            this.objects = nextProps.objects;
            window.main.objects = nextProps.objects;

            // update all scripts, but keep source
            Object.keys(this.scripts).forEach(id => {
                const source = this.scripts[id].source;
                this.scripts[id] = JSON.parse(JSON.stringify(this.objects[id].common));
                this.scripts[id].source = source;
            });

            // if a script is blockly
            if (this.state.selected && this.objects[this.state.selected]) {
                this.scripts[this.state.selected] ||= JSON.parse(
                    JSON.stringify(this.objects[this.state.selected].common),
                ) as ioBroker.ScriptCommon;
                if (this.state.blockly !== (this.scripts[this.state.selected].engineType === 'Blockly')) {
                    newState.blockly = this.scripts[this.state.selected].engineType === 'Blockly';
                    _changed = true;
                }
                if (this.state.rules !== (this.scripts[this.state.selected].engineType === 'Rules')) {
                    newState.rules = this.scripts[this.state.selected].engineType === 'Rules';
                    _changed = true;
                }
                if (this.state.fbd !== isFbd(this.scripts[this.state.selected])) {
                    newState.fbd = isFbd(this.scripts[this.state.selected]);
                    _changed = true;
                }
                if (this.state.verboseEnabled !== this.scripts[this.state.selected].verbose) {
                    newState.verboseEnabled = this.scripts[this.state.selected].verbose;
                    _changed = true;
                }
                if (this.state.debugEnabled !== this.scripts[this.state.selected].debug) {
                    newState.debugEnabled = this.scripts[this.state.selected].debug;
                    _changed = true;
                }
            }

            // remove non-existing scripts
            const editing: string[] = [...this.state.editing];
            for (let i = editing.length - 1; i >= 0; i--) {
                // Read the id *before* the splice: afterwards `editing[i]` is its successor, and
                // the "changed" flag was cleared for the wrong script while the one that had just
                // disappeared kept its own - which left "Save all" offering a script that was not
                // there anymore, for the rest of the session
                const goneId = editing[i];
                if (!this.objects[goneId]) {
                    _changed = true;
                    editing.splice(i, 1);
                    if (this.state.changed[goneId] !== undefined) {
                        newState.changed ||= { ...this.state.changed };
                        delete newState.changed[goneId];
                    }
                }
            }
            if (this.state.selected && !this.objects[this.state.selected]) {
                newState.selected = editing[0] || '';
            }
            if (_changed) {
                newState.editing = editing;
            }
        } else {
            // update all scripts
            for (const id in this.scripts) {
                if (!Object.prototype.hasOwnProperty.call(this.scripts, id)) {
                    continue;
                }
                if (this.objects[id]?.common) {
                    if (this.objects[id].type === 'script') {
                        const oldSource: string | undefined = this.scripts[id].source;
                        const commonLocal: ioBroker.ScriptCommon = JSON.parse(
                            JSON.stringify(this.scripts[id]),
                        ) as ioBroker.ScriptCommon;

                        commonLocal.source = this.objects[id].common.source;

                        // if anything except the source was changed
                        if (JSON.stringify(commonLocal) !== JSON.stringify(this.objects[id].common)) {
                            this.scripts[id] = JSON.parse(JSON.stringify(this.objects[id].common));
                            this.scripts[id].source = oldSource;
                        }

                        if (oldSource !== this.objects[id].common.source) {
                            // take a new script if it not yet changed
                            if (!this.state.changed[id]) {
                                // just use new value
                                if (this.props.password && this.objects[id].native?.protected) {
                                    this.scripts[id].source = decryptText(
                                        this.props.password,
                                        this.objects[id].common.source,
                                    );
                                } else {
                                    this.scripts[id].source = this.objects[id].common.source;
                                }
                            } else {
                                if (this.objects[id].from?.startsWith('system.adapter.javascript.')) {
                                    this.objects[id].from = 'system.adapter.admin.0';
                                    // show that script was changed from outside
                                    this.setState({
                                        toast: I18n.t('Script %s was modified on disk.', id.split('.').pop()),
                                    });
                                }
                            }
                        } else {
                            if (this.state.changed[id]) {
                                newState.changed ||= { ...this.state.changed };
                                if (newState.changed) {
                                    newState.changed[id] = false;
                                }
                                _changed = true;
                            }
                        }
                    }
                } else if (this.scripts[id]) {
                    delete this.scripts[id];
                    if (this.state.selected === id) {
                        if (this.state.editing.indexOf(id) !== -1) {
                            const editing: string[] = [...this.state.editing];
                            const pos = editing.indexOf(id);
                            if (pos !== -1) {
                                editing.splice(pos, 1);
                                newState.editing = editing;
                                _changed = true;
                            }
                        }
                        newState.selected = this.state.editing[0] || '';
                        _changed = true;
                    }
                }
            }
        }

        if (nextProps.selected && this.state.selected !== nextProps.selected) {
            const nextCommon = this.getScriptFromObject(nextProps.selected);
            this.scripts[nextProps.selected] ||= nextCommon!;

            const changed =
                nextCommon && JSON.stringify(this.scripts[nextProps.selected]) !== JSON.stringify(nextCommon);

            const editing = [...this.state.editing];
            if (nextProps.selected && !editing.includes(nextProps.selected)) {
                editing.push(nextProps.selected);
                this.props.onSelectedChange(nextProps.selected, editing);
                window.localStorage.setItem('Editor.editing', JSON.stringify(editing));
            }

            _changed = true;
            newState.changed ||= { ...this.state.changed };
            newState.changed[nextProps.selected] = !!changed;
            newState.editing = editing;
            newState.selected = nextProps.selected;
            newState.blockly = this.scripts[nextProps.selected].engineType === 'Blockly';
            newState.rules = this.scripts[nextProps.selected].engineType === 'Rules';
            newState.fbd = isFbd(this.scripts[nextProps.selected]);
            newState.verboseEnabled = this.scripts[nextProps.selected].verbose;
            newState.debugEnabled = this.scripts[nextProps.selected].debug;
            newState.showCompiledCode = false;
        }

        if (this.state.visible !== nextProps.visible) {
            _changed = true;
            newState.visible = nextProps.visible;
        }

        if (_changed) {
            this.setState(newState as EditorState, () => this.setChangedInAdmin());
        }
    }

    onRestart(): void {
        const id = this.state.selected;
        const result = this.props.onRestart?.(id);
        if (result instanceof Promise) {
            this.setState({ restarting: id });
            void result.finally(() => this.state.restarting === id && this.setState({ restarting: '' }));
        }
    }

    onStartStop(): void {
        const common: ioBroker.ScriptCommon = JSON.parse(JSON.stringify(this.scripts[this.state.selected]));
        common.enabled = !common.enabled;
        if (this.props.password && this.props.objects[this.state.selected].native?.protected) {
            common.source = encryptText(this.props.password, common.source);
        }

        // the button shows a ring until the instance confirmed it, errors are shown by the App
        void this.props.onChange?.(this.state.selected, common);
    }

    onSave(): void {
        if (this.state.isTourOpen && this.state.tourStep === STEPS.saveTheScript) {
            this.setState({ isTourOpen: false });
            window.localStorage.setItem('tour', 'true');
        }

        if (this.state.changed[this.state.selected]) {
            const changed: Record<string, boolean> = { ...this.state.changed };
            changed[this.state.selected] = false;
            this.setState({ changed }, () => {
                this.setChangedInAdmin();
                const common: ioBroker.ScriptCommon = JSON.parse(JSON.stringify(this.scripts[this.state.selected]));
                if (this.props.password && this.props.objects[this.state.selected].native?.protected) {
                    common.source = encryptText(this.props.password, common.source);
                }
                this.storeScript(this.state.selected, common);
            });
        }
    }

    onSaveAll(): void {
        const changed: Record<string, boolean> = { ...this.state.changed };
        const results: Promise<boolean>[] = [];
        Object.keys(changed).forEach(id => {
            if (!this.scripts[id] || !this.props.objects[id]) {
                // The script is gone; its flag would otherwise keep "Save all" alive forever
                delete changed[id];
            } else if (changed[id]) {
                changed[id] = false;
                const common: ioBroker.ScriptCommon = JSON.parse(JSON.stringify(this.scripts[id]));
                if (this.props.password && this.props.objects[id].native?.protected) {
                    common.source = encryptText(this.props.password, common.source);
                }
                const result = this.props.onChange?.(id, common);
                if (result instanceof Promise) {
                    results.push(result);
                }
            }
        });

        this.setState({ changed }, () => this.setChangedInAdmin());
        if (results.length) {
            // one check mark for all, whichever script is open
            void Promise.all(results).then(oks => this.showSavedMark('*', !oks.includes(false)));
        }
    }

    onCancel(): void {
        this.scripts[this.state.selected] = this.getScriptFromObject(this.state.selected)!;
        this.lastKnownTs[this.state.selected] = this.props.objects[this.state.selected]?.ts || 0;

        const changed: { [id: string]: boolean } = { ...this.state.changed };
        changed[this.state.selected] = false;

        this.setState({ changed }, () => this.setChangedInAdmin());
    }

    onRegisterSelect(func: (() => string | undefined) | null): void {
        this.getSelect = func;
    }

    /**
     * Called from the Monaco editor when the user invokes an AI action
     *  (context menu, keyboard shortcut, code lens). Opens the chat panel
     *  if closed, then stashes the request so the panel can fire it off.
     */
    handleAiAction(request: EditorAiActionRequest): void {
        const patch: Partial<EditorState> = { aiActionRequest: request };
        if (!this.state.aiChatOpen) {
            window.localStorage.setItem('Editor.aiChatOpen', 'true');
            patch.aiChatOpen = true;
        }
        this.setState(patch as EditorState);
    }

    /**
     * Build an EditorApi bound to the currently mounted Monaco editor.
     *  Returned object is passed to the AI chat so agent tools can read/
     *  manipulate the live editor (selection, cursor, diagnostics, …).
     */
    getEditorApi(): EditorApi {
        const getRef = (): ScriptEditorType | null => this.scriptEditorRef.current;
        return {
            getSelection: () => getRef()?.getEditorSelection?.() ?? null,
            getContent: () => getRef()?.getEditorContent?.() || this.scripts[this.state.selected]?.source || '',
            getCursorPosition: () => getRef()?.getCursorPosition?.() ?? null,
            highlightText: (text: string) => getRef()?.highlightText?.(text) ?? 0,
            highlightLineRange: (startLine: number, endLine: number) =>
                getRef()?.highlightLineRange?.(startLine, endLine) ?? false,
            goToLine: (line: number, column?: number) => getRef()?.goToLine?.(line, column) ?? false,
            insertTextAtCursor: (text: string) => {
                const ref = getRef();
                if (!ref?.insertTextIntoEditor) {
                    return false;
                }
                ref.insertTextIntoEditor(text);
                return true;
            },
            replaceSelection: (text: string) => getRef()?.replaceSelection?.(text) ?? false,
            getDiagnostics: () => getRef()?.getDiagnostics?.() ?? [],
            getSymbols: async () => getRef()?.getDocumentSymbols?.() ?? [],
        };
    }

    /** The code of the open JS/TS script for the AI chat, read when a message is sent */
    getAiCurrentCode = (): string =>
        this.scriptEditorRef.current?.getEditorContent?.() || this.scripts[this.state.selected]?.source || '';

    /**
     * The open Blockly script for the AI chat: generated JavaScript and the workspace XML, separated by
     *  `%%BLOCKLY_XML%%`. Until the workspace is loaded, both come from the stored source, whose last
     *  line is the XML as a comment (see BlocklyEditor.blocklyCode2JSCode()).
     */
    getAiBlocklyCode = (): string => {
        const ref = this.blocklyEditorRef.current;
        let jsCode = '';
        let xml = '';
        try {
            jsCode = ref?.blocklyCode2JSCode(true) || '';
        } catch {
            /* ignore */
        }
        try {
            xml = ref?.getWorkspaceXml() || '';
        } catch {
            /* ignore */
        }
        if (!jsCode && !xml) {
            const lines = (this.scripts[this.state.selected]?.source || '').split(/\r\n|\r|\n/);
            let xmlLine = lines.length - 1;
            while (xmlLine >= 0 && !lines[xmlLine].startsWith('//')) {
                xmlLine--;
            }
            if (xmlLine >= 0) {
                const stored = lines[xmlLine].substring(2);
                try {
                    xml = stored.startsWith('<xml') ? stored : window.decodeURIComponent(window.atob(stored));
                } catch {
                    xml = '';
                }
                jsCode = lines.slice(0, xmlLine).join('\n').trim();
            }
        }
        return `${jsCode}\n%%BLOCKLY_XML%%\n${xml}`;
    };

    /** Blockly has no Monaco editor; the AI tool get_editor_content still has to see the open script */
    private blocklyAiEditorApi: EditorApi = { getContent: () => this.getAiBlocklyCode() };

    onConvertBlockly2JS(): void {
        this.showConfirmDialog(I18n.t('It will not be possible to revert this operation.'), result => {
            if (result) {
                this.scripts[this.state.selected].engineType = 'Javascript/js';
                const source: string = this.scripts[this.state.selected].source;
                const lines = source.split('\n');
                lines.pop();
                this.scripts[this.state.selected].source = lines.join('\n');
                const nowSelected = this.state.selected;

                const changed: { [id: string]: boolean } = { ...this.state.changed };
                changed[this.state.selected] = true;

                this.setState({ changed, blockly: false, selected: '' }, () => {
                    this.setChangedInAdmin();
                    // force update of the editor
                    setTimeout(() => this.setState({ selected: nowSelected }), 100);
                });
            }
        });
    }

    onChange(options: {
        script?: string;
        debug?: boolean;
        verbose?: boolean;
        startCondition?: StartCondition | null;
    }): void {
        if (options.script !== undefined) {
            if (options.script === this.scripts[this.state.selected].source) {
                return;
            }
            this.scripts[this.state.selected].source = options.script;
        }
        if (options.debug !== undefined) {
            this.scripts[this.state.selected].debug = options.debug;
        }
        if (options.verbose !== undefined) {
            this.scripts[this.state.selected].verbose = options.verbose;
        }
        if (options.startCondition !== undefined) {
            const common = this.scripts[this.state.selected] as { startCondition?: StartCondition | null };
            const saved = this.getScriptFromObject(this.state.selected) as typeof common | undefined;
            if (options.startCondition || saved?.startCondition !== undefined) {
                common.startCondition = options.startCondition;
            } else {
                // never saved: nothing to remove in the object
                delete common.startCondition;
            }
        }
        const _changed =
            JSON.stringify(this.scripts[this.state.selected]) !==
            JSON.stringify(this.getScriptFromObject(this.state.selected));

        if (_changed !== !!this.state.changed[this.state.selected]) {
            const changed: { [id: string]: boolean } = { ...this.state.changed };
            changed[this.state.selected] = _changed;
            this.objects[this.state.selected].from = 'system.adapter.admin.0';
            this.setState({ changed }, () => this.setChangedInAdmin());
        }
    }

    onTabChange(selected: string): void {
        if (this.props.debugMode) {
            return;
        }
        window.localStorage.setItem('Editor.selected', selected);
        const common = this.scripts[selected] || this.getScriptFromObject(selected);
        if (!this.scripts[selected]) {
            this.scripts[selected] = common;
        }
        if (this.lastKnownTs[selected] === undefined && this.props.objects[selected]) {
            this.lastKnownTs[selected] = this.props.objects[selected].ts || 0;
        }
        this.setState({
            selected,
            rules: common.engineType === 'Rules',
            fbd: isFbd(common),
            blockly: common.engineType === 'Blockly',
            showCompiledCode: false,
            verboseEnabled: common.verbose,
            debugEnabled: common.debug,
        });
        this.props.onSelectedChange?.(selected, this.state.editing);
    }

    isScriptChanged(id: string): boolean {
        return !!(
            this.scripts[id] &&
            this.props.objects[id] &&
            JSON.stringify(this.scripts[id]) !== JSON.stringify(this.getScriptFromObject(id))
        );
    }

    onTabClose(id: string, e?: React.MouseEvent<any>): void {
        e?.stopPropagation();

        if (this.state.editing.includes(id)) {
            if (this.isScriptChanged(id)) {
                this.showConfirmDialog(I18n.t('Discard changes for %s', this.props.objects[id].common.name), ok => {
                    if (ok) {
                        delete this.scripts[id];
                        delete this.lastKnownTs[id];
                        this.onTabClose(id);
                    }
                });
            } else if (!this.closingTabs.has(id)) {
                // the tab shrinks first, then it is removed
                this.closingTabs.add(id);
                shrinkOut([this.tabElements[id]], 'x', () => {
                    this.closingTabs.delete(id);
                    this.knownTabs.delete(id);
                    this.closeTab(id);
                });
            }
        }
    }

    /** Removes the tab of the script from the opened ones and selects a neighbor, if it was the selected one */
    closeTab(id: string): void {
        const pos = this.state.editing.indexOf(id);
        if (pos === -1) {
            return;
        }
        const editing = [...this.state.editing];
        editing.splice(pos, 1);
        const newState: Partial<EditorState> = { editing };
        if (id === this.state.selected) {
            if (editing.length) {
                if (pos === 0 || editing.length === 1) {
                    newState.selected = editing[0];
                } else {
                    newState.selected = editing[pos - 1];
                }
            } else {
                newState.selected = '';
            }
        } else if (this.state.selected && !editing.length) {
            newState.selected = '';
        }
        window.localStorage.setItem('Editor.editing', JSON.stringify(editing));
        if (newState.selected !== undefined) {
            newState.changed ||= { ...this.state.changed };
            newState.changed[newState.selected] = this.isScriptChanged(newState.selected);
            const common = newState.selected
                ? this.scripts[newState.selected] || this.getScriptFromObject(newState.selected)
                : undefined;

            newState.blockly = common?.engineType === 'Blockly';
            newState.rules = common?.engineType === 'Rules';
            newState.fbd = isFbd(common);
            newState.verboseEnabled = !!common?.verbose;
            newState.debugEnabled = !!common?.debug;
            newState.showCompiledCode = false;
        }

        this.setState(newState as EditorState, () => {
            this.setChangedInAdmin();

            if (newState.selected !== undefined) {
                this.props.onSelectedChange?.(newState.selected, this.state.editing);
                window.localStorage.setItem('Editor.selected', newState.selected);
            } else {
                this.props.onSelectedChange?.(this.state.selected, this.state.editing);
            }
        });
    }

    showConfirmDialog(question: string, cb: (result: boolean) => void): void {
        this.confirmCallback = cb;
        this.setState({ confirm: question });
    }

    sendCommandToBlockly(cmd: 'export' | 'import' | 'check'): void {
        this.setState({ cmdToBlockly: cmd }, () => setTimeout(() => this.setState({ cmdToBlockly: '' }), 200));
    }

    sendCommandToRules(cmd: 'export' | 'import'): void {
        this.setState({ cmdToRules: cmd }, () => setTimeout(() => this.setState({ cmdToRules: '' }), 200));
    }

    static getText(text: ioBroker.StringOrTranslated): string {
        if (typeof text === 'object') {
            return text[I18n.getLanguage()] || text.en;
        }
        return text;
    }

    getScriptFullName(id: string): string {
        const parts = id.split('.');
        parts.shift(); // remove "script."
        parts.shift(); // remove "js."
        const result = [];
        let _id = 'script.js';
        for (let i = 0; i < parts.length; i++) {
            _id += `.${parts[i]}`;
            if (this.props.objects[_id]?.common) {
                result.push(Editor.getText(this.props.objects[_id].common.name));
            } else {
                result.push(parts[i]);
            }
        }
        return `/ ${result.join(' / ')}`;
    }

    getTabs(): (React.JSX.Element | null)[] | React.JSX.Element {
        if (this.state.editing.length) {
            return [
                <Tabs
                    component="div"
                    key="tabs1"
                    value={this.props.debugInstance ? this.props.debugInstance.adapter : this.state.selected}
                    onChange={(_event: any, value: string) => this.onTabChange(value)}
                    indicatorColor="primary"
                    style={{
                        position: 'relative',
                        width: '100%',
                        display: 'inline-block',
                    }}
                    /*
                     * The tab row carries the 1px rule that separates it from the toolbar (`MuiTabs`
                     * root, see the ioBroker themes). That rule has to reach both edges of the pane,
                     * so the 10px the first tab is inset by and the lane the "close all but current"
                     * button needs on the right sit on the tab strip. They used to be a `margin-left`
                     * and a `calc(100% - 50px)` width on the tab row itself, which pulled the rule
                     * 10px clear of the left edge and 40px clear of the right one.
                     */
                    sx={{
                        '& .MuiTabs-list': {
                            paddingLeft: '10px',
                            paddingRight: this.state.editing.length > 1 ? '50px' : '10px',
                        },
                    }}
                    textColor="primary"
                    variant="scrollable"
                    scrollButtons="auto"
                    allowScrollButtonsMobile
                >
                    {this.state.editing.map(id => {
                        if (!this.props.objects[id]) {
                            const label = [
                                <Box
                                    key="text"
                                    sx={this.isScriptChanged(id) ? styles.tabChanged : undefined}
                                    style={styles.tabText}
                                >
                                    {id.split('.').pop()}
                                </Box>,
                                <IconButton
                                    onClick={e => this.onTabClose(id, e)}
                                    style={styles.closeButton}
                                    key="icon"
                                    size="small"
                                    component="span"
                                >
                                    <IconClose />
                                </IconButton>,
                            ];
                            return (
                                <Tab
                                    wrapped
                                    href={`#${id}`}
                                    key={id}
                                    ref={(el: HTMLElement | null) => this.onTabRef(id, el)}
                                    label={label}
                                    value={id}
                                />
                            );
                        }
                        if (!this.props.password && this.props.objects[id].native?.protected) {
                            return null;
                        }

                        let text = Editor.getText(this.props.objects[id].common.name) || '';
                        const title = this.getScriptFullName(id);
                        if (text.length > 18) {
                            text = `${text.substring(0, 15)}...`;
                        }
                        const source = this.getScriptFromObject(id)?.source;
                        const changed = this.scripts[id] && source !== this.scripts[id].source;

                        const label = [
                            <Box
                                key="text"
                                sx={this.isScriptChanged(id) ? styles.tabChanged : undefined}
                                style={styles.tabText}
                            >
                                {text}
                            </Box>,
                            changed ? (
                                <span
                                    key="changedSign"
                                    className="iob-js-pop"
                                    style={styles.tabChangedIcon}
                                >
                                    ▣
                                </span>
                            ) : null,
                            !this.props.debugInstance && (!this.props.debugMode || this.state.selected !== id) && (
                                <IconButton
                                    onClick={e => this.onTabClose(id, e)}
                                    style={styles.closeButton}
                                    key="icon"
                                    size="small"
                                    component="span"
                                >
                                    <IconClose />
                                </IconButton>
                            ),
                        ];

                        return (
                            <Tab
                                disabled={
                                    !!this.props.debugInstance || (this.state.selected !== id && this.props.debugMode)
                                }
                                wrapped
                                iconPosition="start"
                                icon={
                                    <img
                                        key="icon"
                                        alt=""
                                        src={
                                            (images as Record<string, string>)[
                                                (this.props.objects[id].common as ioBroker.ScriptCommon).engineType
                                            ] || images.def
                                        }
                                        style={styles.tabIcon}
                                    />
                                }
                                href={`#${id}`}
                                key={id}
                                ref={(el: HTMLElement | null) => this.onTabRef(id, el)}
                                label={label}
                                style={styles.tabButton}
                                value={id}
                                title={title}
                            />
                        );
                    })}
                    {this.props.debugInstance ? (
                        <Tab
                            disabled={false}
                            wrapped
                            href={`#${this.props.debugInstance.adapter}`}
                            key={this.props.debugInstance.adapter}
                            label={this.props.debugInstance.adapter}
                            style={styles.tabButton}
                            value={this.props.debugInstance.adapter}
                            title={this.props.debugInstance.adapter}
                        />
                    ) : (
                        ''
                    )}
                </Tabs>,
                this.state.editing.length > 1 ? (
                    <IconButton
                        key="menuButton"
                        href="#"
                        aria-label="Close all but current"
                        style={styles.tabMenuButton}
                        title={I18n.t('Close all but current')}
                        aria-haspopup="false"
                        onClick={_event => {
                            const editing = [this.state.selected];
                            // Do not close not saved tabs
                            Object.keys(this.scripts).forEach(
                                id =>
                                    id !== this.state.selected &&
                                    JSON.stringify(this.scripts[id]) !== JSON.stringify(this.getScriptFromObject(id)) &&
                                    editing.push(id),
                            );

                            window.localStorage.setItem('Editor.editing', JSON.stringify(editing));
                            this.setState({ menuTabsOpened: false, editing });
                        }}
                        size="medium"
                    >
                        <IconCloseAll />
                    </IconButton>
                ) : null,
            ];
        }
        return (
            <Box
                key="tabs2"
                sx={styles.toolbar}
            >
                <Button
                    color="grey"
                    key="select1"
                    disabled
                    style={styles.hintButton}
                    href=""
                >
                    <span key="select2">{I18n.t('Click on this icon')}</span>
                    <IconDoEdit
                        key="select3"
                        style={styles.hintIcon}
                    />
                    <span key="select4">{I18n.t('for edit or create script')}</span>
                </Button>
            </Box>
        );
    }

    getDebugMenu(): React.JSX.Element | null {
        if (!this.state.showDebugMenu) {
            return null;
        }

        return (
            <Menu
                key="menuDebug"
                id="menu-debug"
                anchorEl={this.state.menuDebugAnchorEl}
                open={this.state.showDebugMenu}
                onClose={() => this.setState({ showDebugMenu: false, menuDebugAnchorEl: null })}
                slotProps={{
                    root: {
                        style: {
                            maxHeight: MENU_ITEM_HEIGHT * 7.5,
                        },
                    },
                }}
            >
                <MenuItem
                    key="debugEnabled"
                    title={I18n.t('debug_help')}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.setState(
                            { showDebugMenu: false, menuDebugAnchorEl: null, debugEnabled: !this.state.debugEnabled },
                            () => this.onChange({ debug: this.state.debugEnabled }),
                        );
                    }}
                >
                    <Checkbox checked={this.state.debugEnabled} />
                    <IconDebug style={{ ...styles.menuIcon, color: COLOR_DEBUG }} />
                    {I18n.t('debug_label')}
                </MenuItem>
                <MenuItem
                    key="verboseEnabled"
                    title={I18n.t('verbose_help')}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.setState(
                            {
                                showDebugMenu: false,
                                menuDebugAnchorEl: null,
                                verboseEnabled: !this.state.verboseEnabled,
                            },
                            () => this.onChange({ verbose: this.state.verboseEnabled }),
                        );
                    }}
                >
                    <Checkbox checked={this.state.verboseEnabled} />
                    <IconVerbose style={{ ...styles.menuIcon, color: COLOR_VERBOSE }} />
                    {I18n.t('verbose_label')}
                </MenuItem>
            </Menu>
        );
    }

    getDebugBadge(): (React.JSX.Element | null)[] {
        return [
            this.state.debugEnabled && this.state.verboseEnabled ? (
                <IconDebug
                    key="DebugVerbose"
                    style={{ ...styles.menuIcon, color: COLOR_VERBOSE }}
                />
            ) : null,
            this.state.debugEnabled && !this.state.verboseEnabled ? (
                <IconDebug
                    key="DebugNoVerbose"
                    style={{ ...styles.menuIcon, color: COLOR_DEBUG }}
                />
            ) : null,
            !this.state.debugEnabled && this.state.verboseEnabled ? (
                <IconVerbose
                    key="noDebugVerbose"
                    style={{ ...styles.menuIcon, color: COLOR_VERBOSE }}
                />
            ) : null,
        ];
    }

    getAskAboutDebug(): React.JSX.Element | null {
        if (this.state.askAboutDebug) {
            return (
                <DialogConfirm
                    onClose={isYes => {
                        this.setState({ askAboutDebug: false }, () => {
                            if (isYes) {
                                this.props.onDebugModeChange(true);
                            }
                        });
                    }}
                    ok={I18n.t('Yes')}
                    cancel={I18n.t('Cancel')}
                    text={I18n.t(
                        'The script will be stopped and must be activated manually after debugging. Continue?',
                    )}
                />
            );
        }
        return null;
    }

    /**
     * The AI helpers (code lens above functions, object-ID and CRON tooltips, inline completions)
     *  can be switched off per javascript instance in its settings ("AI settings" tab).
     *  The engine of the currently selected script decides. If nothing is known about the instance,
     *  the helpers stay enabled, so the setting is a pure opt-out.
     */
    isAiHelpersEnabled(): boolean {
        const engine = this.state.selected ? this.scripts[this.state.selected]?.engine : undefined;
        if (engine && this.props.aiEditorHelpers[engine] !== undefined) {
            return this.props.aiEditorHelpers[engine];
        }
        // No engine assigned (yet): disable only if every known instance disabled it
        const known = Object.keys(this.props.aiEditorHelpers);
        return !known.length || known.some(id => this.props.aiEditorHelpers[id]);
    }

    getToolbar(): React.JSX.Element | null {
        const isInstanceRunning = !!(
            this.state.selected &&
            this.scripts[this.state.selected]?.engine &&
            this.state.runningInstances[this.scripts[this.state.selected].engine]
        );
        const isScriptRunning = !!(this.state.selected && this.scripts[this.state.selected]?.enabled);
        // started or stopped, but not confirmed by the instance yet: the button shows already the new state
        const pending = this.state.selected ? this.props.pendingScripts?.[this.state.selected] : undefined;
        const showRunning = pending ?? isScriptRunning;
        const savedMark =
            this.state.savedMark && (this.state.savedMark.id === '*' || this.state.savedMark.id === this.state.selected)
                ? this.state.savedMark
                : null;

        if (this.state.selected) {
            /*
             * Not simply the flags: one of them can be left behind - a script deleted elsewhere, a
             * change taken back by hand - and then "Save all" stands there although everything is
             * saved, and would hand `onSaveAll` a script that no longer exists. So this asks what
             * is really different from the stored object right now.
             */
            const changedIds = Object.keys(this.state.changed).filter(
                id => this.state.changed[id] && this.isScriptChanged(id),
            );
            const changedAll = changedIds.length;
            const changed = this.state.changed[this.state.selected];
            return (
                <Toolbar
                    variant="dense"
                    sx={styles.toolbar}
                    key="toolbar1"
                >
                    {!this.props.debugInstance && this.state.menuOpened && this.props.onLocate && (
                        <IconButton
                            style={styles.toolbarButtons}
                            key="locate"
                            title={I18n.t('Locate file')}
                            onClick={() => this.props.onLocate(this.state.selected)}
                            size="medium"
                        >
                            <IconLocate />
                        </IconButton>
                    )}
                    {!this.props.debugInstance && !changed && isInstanceRunning ? (
                        <IconButton
                            key="restart"
                            disabled={this.props.debugMode}
                            style={styles.toolbarButtons}
                            onClick={() => this.onRestart()}
                            title={I18n.t('Restart')}
                            size="medium"
                        >
                            <IconRefresh loading={this.state.restarting === this.state.selected} />
                        </IconButton>
                    ) : null}
                    {!this.props.debugInstance && !changed ? (
                        <IconButton
                            key="start-stop"
                            disabled={this.props.debugMode}
                            onClick={() => this.onStartStop()}
                            title={showRunning ? I18n.t('Pause script') : I18n.t('Run script')}
                            size="medium"
                            style={{
                                ...styles.toolbarButtons,
                                ...styles.colorFade,
                                color: showRunning ? COLOR_RUN : COLOR_PAUSE,
                            }}
                        >
                            <IconPlayPause
                                running={showRunning}
                                pending={pending !== undefined}
                            />
                        </IconButton>
                    ) : null}
                    {savedMark ? (
                        <GrowIn
                            key="saved"
                            style={styles.savedMark}
                        >
                            <IconResult
                                type={savedMark.ok ? 'success' : 'error'}
                                replay={savedMark.count}
                            />
                        </GrowIn>
                    ) : null}
                    {!this.props.debugInstance && !changed && !showRunning ? (
                        <GrowIn key="notRunning">
                            <span style={styles.notRunning}>{I18n.t('Script is not running')}</span>
                        </GrowIn>
                    ) : null}
                    {!this.props.debugInstance &&
                    showRunning &&
                    isInstanceRunning &&
                    this.state.selected &&
                    !this.state.selected.startsWith('script.js.global.') ? (
                        <ScriptPauseControl
                            key="pauseForAWhile"
                            id={this.state.selected}
                            instance={(this.scripts[this.state.selected]?.engine || '').replace('system.adapter.', '')}
                            socket={this.props.socket}
                            theme={this.props.theme}
                            themeName={this.props.themeName}
                            themeType={this.state.themeType}
                            buttonStyle={styles.toolbarButtons}
                            textStyle={styles.notRunning}
                        />
                    ) : null}
                    {!changed && showRunning && !isInstanceRunning ? (
                        <GrowIn key="instanceDisabled">
                            <span style={styles.notRunning}>{I18n.t('Instance is disabled')}</span>
                        </GrowIn>
                    ) : null}
                    {changed ? (
                        <GrowIn key="save">
                            <Button
                                color="grey"
                                variant="contained"
                                style={{ ...styles.textButton, ...styles.saveButton }}
                                className="button-save"
                                onClick={() => this.onSave()}
                                endIcon={<IconSave />}
                            >
                                {I18n.t('Save')}
                            </Button>
                        </GrowIn>
                    ) : null}
                    {/*
                     * Text scripts only. For Blockly, Rules and FBD the stored source is generated
                     * code with the model appended as one long comment line, so a textual diff says
                     * nothing about what the user actually changed in the editor.
                     */}
                    {changed && !this.state.blockly && !this.state.rules && !this.state.fbd ? (
                        <GrowIn
                            key="diff"
                            delay={40}
                        >
                            <Button
                                color="grey"
                                variant="contained"
                                style={styles.textButton}
                                title={I18n.t('Show the changes against the saved version')}
                                onClick={() => this.setState({ showDiff: true })}
                                endIcon={<IconDiff />}
                            >
                                {I18n.t('Diff')}
                            </Button>
                        </GrowIn>
                    ) : null}
                    {!this.state.blockly && !this.state.rules && !this.state.fbd && this.state.selected ? (
                        <IconButton
                            key="history"
                            title={I18n.t('Show the saved versions of this script')}
                            style={styles.toolbarButtons}
                            onClick={() => this.setState({ showHistory: true })}
                            size="medium"
                        >
                            <IconHistory />
                        </IconButton>
                    ) : null}
                    {changedAll > 1 || (changedAll === 1 && !changed) ? (
                        <GrowIn key="saveall">
                            <Button
                                color="grey"
                                variant="contained"
                                style={styles.textButton}
                                title={[
                                    I18n.t('These scripts are not saved:'),
                                    ...changedIds.map(id => id.replace(/^script\.js\./, '')),
                                ].join('\n')}
                                onClick={() => this.onSaveAll()}
                                endIcon={<IconSave />}
                            >
                                {I18n.t('Save all')}
                            </Button>
                        </GrowIn>
                    ) : null}
                    {changed ? (
                        <GrowIn
                            key="cancel"
                            delay={80}
                        >
                            <Button
                                color="grey"
                                variant="contained"
                                style={styles.textButton}
                                onClick={() => this.onCancel()}
                                endIcon={<IconCancel />}
                            >
                                {I18n.t('Cancel')}
                            </Button>
                        </GrowIn>
                    ) : null}
                    {!this.state.showCompiledCode && !this.state.rules ? (
                        <IconButton
                            key="undo"
                            title={I18n.t('Undo')}
                            style={styles.toolbarButtons}
                            onClick={() => {
                                if (this.state.fbd) {
                                    this.fbdEditorRef.current?.undo();
                                } else if (this.state.blockly) {
                                    const workspace = (this.blocklyEditorRef.current as any)?.blocklyWorkspace;
                                    workspace?.undo(false);
                                } else {
                                    this.scriptEditorRef.current?.undo();
                                }
                            }}
                            size="medium"
                        >
                            <IconUndo />
                        </IconButton>
                    ) : null}
                    {!this.state.showCompiledCode && !this.state.rules ? (
                        <IconButton
                            key="redo"
                            title={I18n.t('Redo')}
                            style={styles.toolbarButtons}
                            onClick={() => {
                                if (this.state.fbd) {
                                    this.fbdEditorRef.current?.redo();
                                } else if (this.state.blockly) {
                                    const workspace = (this.blocklyEditorRef.current as any)?.blocklyWorkspace;
                                    workspace?.undo(true);
                                } else {
                                    this.scriptEditorRef.current?.redo();
                                }
                            }}
                            size="medium"
                        >
                            <IconRedo />
                        </IconButton>
                    ) : null}
                    <div style={{ flex: 2 }} />

                    {this.state.blockly && !this.state.showCompiledCode && (
                        <IconButton
                            key="oid-display-mode"
                            aria-label="OID display mode"
                            title={I18n.t('OID display mode')}
                            style={styles.toolbarButtons}
                            onClick={e => this.setState({ menuOidDisplayAnchorEl: e.currentTarget })}
                            size="medium"
                        >
                            <img
                                src={OID_DISPLAY_MODE_ICONS[this.state.oidDisplayMode] || OID_DISPLAY_MODE_ICONS[0]}
                                alt="OID"
                                width={36}
                                height={22}
                            />
                        </IconButton>
                    )}
                    <Menu
                        key="menuOidDisplay"
                        anchorEl={this.state.menuOidDisplayAnchorEl}
                        open={!!this.state.menuOidDisplayAnchorEl}
                        onClose={() => this.setState({ menuOidDisplayAnchorEl: null })}
                    >
                        {OID_DISPLAY_MODE_ICONS.map((icon, index) => (
                            <MenuItem
                                key={`oid-mode-${index}`}
                                selected={this.state.oidDisplayMode === index}
                                onClick={() => {
                                    this.setState({ oidDisplayMode: index, menuOidDisplayAnchorEl: null });
                                    const workspace = window.scripts?.blocklyWorkspace;
                                    if (workspace && window.Blockly?.FieldOID?.setDisplayMode) {
                                        window.Blockly.FieldOID.setDisplayMode(index, workspace);
                                    }
                                }}
                            >
                                <img
                                    src={icon}
                                    alt=""
                                    width={48}
                                    height={28}
                                    style={{ marginRight: 8 }}
                                />
                                {(() => {
                                    const key = window.Blockly?.FieldOID?.DISPLAY_MODE_KEYS?.[index];
                                    const fallback = ['Show name', 'Show name path', 'Show ID', 'Show full ID'];
                                    if (!key) {
                                        return fallback[index];
                                    }
                                    return (
                                        window.Blockly?.Words?.[key]?.[I18n.getLanguage()] ||
                                        window.Blockly?.Words?.[key]?.en ||
                                        fallback[index]
                                    );
                                })()}
                            </MenuItem>
                        ))}
                        <Divider />
                        <MenuItem
                            key="oid-show-icon"
                            onClick={() => {
                                const newVal = !this.state.oidShowIcon;
                                this.setState({ oidShowIcon: newVal });
                                const workspace = window.scripts?.blocklyWorkspace;
                                if (workspace && window.Blockly?.FieldOID?.setShowIcon) {
                                    window.Blockly.FieldOID.setShowIcon(newVal, workspace);
                                }
                            }}
                        >
                            <Checkbox
                                checked={this.state.oidShowIcon}
                                style={{ padding: 0, marginRight: 8 }}
                            />
                            {(() => {
                                const key = 'oid_show_icon';
                                return (
                                    window.Blockly?.Words?.[key]?.[I18n.getLanguage()] ||
                                    window.Blockly?.Words?.[key]?.en ||
                                    'Show icon'
                                );
                            })()}
                        </MenuItem>
                    </Menu>

                    {!this.props.debugInstance && !this.state.showCompiledCode && !this.state.fbd && (
                        <IconButton
                            style={styles.toolbarButtons}
                            key="prettier"
                            title={I18n.t('Prettify the script')}
                            onClick={() => this.setState({ triggerPrettier: this.state.triggerPrettier + 1 })}
                            size="medium"
                        >
                            <IconCode />
                        </IconButton>
                    )}
                    {this.state.blockly && !this.state.showCompiledCode ? (
                        <IconButton
                            key="export"
                            aria-label="Export Blocks"
                            title={I18n.t('Export blocks')}
                            style={styles.toolbarButtons}
                            onClick={() => this.sendCommandToBlockly('export')}
                            size="medium"
                        >
                            <IconExport />
                        </IconButton>
                    ) : null}

                    {this.state.blockly && !this.state.showCompiledCode && (
                        <IconButton
                            key="import"
                            aria-label="Import Blocks"
                            title={I18n.t('Import blocks')}
                            style={styles.toolbarButtons}
                            onClick={() => this.sendCommandToBlockly('import')}
                            size="medium"
                        >
                            <IconImport />
                        </IconButton>
                    )}

                    {this.state.blockly && !this.state.showCompiledCode && (
                        <IconButton
                            key="recipeExport"
                            aria-label="Export as recipe"
                            title={I18n.t('recipe_export_button')}
                            style={styles.toolbarButtons}
                            onClick={() =>
                                this.setState({ recipeExport: { kind: 'blockly', text: this.getBlocklyXml() } })
                            }
                            size="medium"
                        >
                            <IconRecipe />
                        </IconButton>
                    )}

                    {this.state.blockly && !this.state.showCompiledCode && (
                        <IconButton
                            key="check"
                            aria-label="Check code"
                            title={I18n.t('Check blocks')}
                            style={styles.toolbarButtons}
                            onClick={() => this.sendCommandToBlockly('check')}
                            size="medium"
                        >
                            <IconCheck />
                        </IconButton>
                    )}

                    {!this.props.debugMode &&
                    !this.state.blockly &&
                    !this.state.rules &&
                    !this.state.fbd &&
                    !this.state.showCompiledCode ? (
                        <IconButton
                            key="select-cron"
                            aria-label="create CRON"
                            title={I18n.t('Create or edit CRON or time wizard')}
                            style={styles.toolbarButtons}
                            onClick={() => this.setState({ showCron: true })}
                            size="medium"
                        >
                            <IconCron />
                        </IconButton>
                    ) : null}
                    {!this.props.debugMode && this.isCodeScript() && !this.state.showCompiledCode ? (
                        <IconButton
                            key="recipeExportCode"
                            aria-label="Export as recipe"
                            title={I18n.t('recipe_export_button')}
                            style={styles.toolbarButtons}
                            onClick={() => {
                                const script = this.scripts[this.state.selected];
                                this.setState({
                                    recipeExport: {
                                        kind: script.engineType === 'TypeScript/ts' ? 'typescript' : 'javascript',
                                        text: script.source || '',
                                    },
                                });
                            }}
                            size="medium"
                        >
                            <IconRecipe />
                        </IconButton>
                    ) : null}
                    {this.scripts[this.state.selected] &&
                    this.scripts[this.state.selected].engineType !== 'Rules' &&
                    !isFbd(this.scripts[this.state.selected]) ? (
                        <>
                            <IconButton
                                key="ai"
                                aria-label="AI"
                                title={I18n.t('AI Chat')}
                                style={{
                                    ...styles.toolbarButtons,
                                    ...(this.state.aiChatOpen ? { color: '#4caf50' } : {}),
                                }}
                                size="medium"
                                onClick={() => {
                                    const newState = !this.state.aiChatOpen;
                                    window.localStorage.setItem('Editor.aiChatOpen', String(newState));
                                    this.setState({ aiChatOpen: newState });
                                }}
                            >
                                <IconWizard />
                            </IconButton>
                        </>
                    ) : null}
                    <IconButton
                        key="show-astro"
                        aria-label="Show astronomical events"
                        title={I18n.t('Show astronomical events')}
                        style={styles.toolbarButtons}
                        disabled={!isInstanceRunning}
                        onClick={() => {
                            this.setState({ showAstro: true, astroEvents: null });

                            void this.props.socket
                                .sendTo(
                                    this.scripts[this.state.selected].engine.replace('system.adapter.', ''),
                                    'calcAstroAll',
                                    {},
                                )
                                .then(astroEvents => this.setState({ astroEvents }));
                        }}
                        size="medium"
                    >
                        <IconAstro />
                    </IconButton>

                    {!this.props.debugMode &&
                        !this.state.blockly &&
                        !this.state.rules &&
                        !this.state.fbd &&
                        !this.state.showCompiledCode && (
                            <IconButton
                                key="select-id"
                                aria-label="select ID"
                                title={I18n.t('Insert object ID')}
                                style={styles.toolbarButtons}
                                onClick={() => this.setState({ showSelectId: true })}
                                size="medium"
                            >
                                <IconSelectId />
                            </IconButton>
                        )}

                    {this.state.blockly && !this.state.rules && this.state.showCompiledCode && (
                        <Button
                            color="grey"
                            key="convert2js"
                            aria-label="convert to javascript"
                            title={I18n.t('Convert blockly to javascript for ever.')}
                            onClick={() => this.onConvertBlockly2JS()}
                        >
                            Blockly=&gt;JS
                        </Button>
                    )}
                    {this.state.rules && !this.state.showCompiledCode && (
                        <IconButton
                            key="export"
                            aria-label="Export Blocks"
                            title={I18n.t('Export blocks')}
                            style={styles.toolbarButtons}
                            onClick={() => this.sendCommandToRules('export')}
                            size="medium"
                        >
                            <IconExport />
                        </IconButton>
                    )}
                    {this.state.rules && !this.state.showCompiledCode && (
                        <IconButton
                            key="import"
                            aria-label="Import Blocks"
                            title={I18n.t('Import blocks')}
                            style={styles.toolbarButtons}
                            onClick={() => this.sendCommandToRules('import')}
                            size="medium"
                        >
                            <IconImport />
                        </IconButton>
                    )}

                    {this.props.expertMode &&
                        !changed &&
                        (this.props.debugMode ||
                            (!this.state.blockly && !this.state.rules && !this.state.fbd) ||
                            ((this.state.blockly || this.state.rules || this.state.fbd) &&
                                this.state.showCompiledCode)) && (
                            <IconButton
                                style={styles.toolbarButtons}
                                color={this.props.debugMode ? 'primary' : 'default'}
                                title={I18n.t('Debug script')}
                                disabled={!this.props.debugMode && !isInstanceRunning}
                                onClick={() => {
                                    if (!this.props.debugMode && isScriptRunning) {
                                        this.setState({ askAboutDebug: true });
                                    } else {
                                        this.props.onDebugModeChange(!this.props.debugMode);
                                    }
                                }}
                                size="medium"
                            >
                                <IconDebugMode style={{ fontSize: 32 }} />
                            </IconButton>
                        )}

                    {(this.state.blockly || this.state.rules || this.state.fbd) && (
                        <Button
                            key="blockly-code"
                            aria-label="blockly"
                            title={I18n.t('Show javascript code')}
                            className="button-js-code"
                            color={this.state.showCompiledCode ? 'secondary' : 'inherit'}
                            disabled={this.props.debugMode}
                            style={{
                                ...styles.toolbarButtons,
                                ...(this.props.debugMode ? styles.toolbarButtonsDisabled : undefined),
                                padding: '0 5px',
                            }}
                            onClick={() => {
                                if (this.props.debugMode) {
                                    return;
                                }
                                this.setState({ showCompiledCode: !this.state.showCompiledCode });
                                this.state.isTourOpen &&
                                    this.state.tourStep === STEPS.showJavascript &&
                                    this.setState({ tourStep: STEPS.switchBackToRules });
                                this.state.isTourOpen &&
                                    this.state.tourStep === STEPS.switchBackToRules &&
                                    this.setState({ tourStep: STEPS.saveTheScript });
                            }}
                        >
                            <img
                                alt={this.state.blockly ? 'blockly2js' : this.state.fbd ? 'fbd2js' : 'rules2js'}
                                src={this.state.blockly ? ImgBlockly2Js : this.state.fbd ? ImgFbd2Js : ImgRules2Js}
                            />
                        </Button>
                    )}
                    {this.state.selected && !this.state.selected.startsWith('script.js.global.') ? (
                        <IconButton
                            key="startCondition"
                            disabled={this.props.debugMode}
                            aria-label="Start condition"
                            title={
                                getStartCondition(this.scripts[this.state.selected])
                                    ? I18n.t('startCondition_active')
                                    : I18n.t('Start condition')
                            }
                            color={getStartCondition(this.scripts[this.state.selected]) ? 'primary' : 'default'}
                            style={styles.toolbarButtons}
                            onClick={() => this.setState({ showStartCondition: true })}
                            size="medium"
                        >
                            <IconStartCondition />
                        </IconButton>
                    ) : null}
                    <IconButton
                        key="debug"
                        disabled={this.props.debugMode}
                        aria-label="Debug menu"
                        title={I18n.t('Debug options')}
                        style={styles.toolbarButtons}
                        onClick={e => this.setState({ showDebugMenu: true, menuDebugAnchorEl: e.currentTarget })}
                        size="medium"
                    >
                        <Badge
                            style={styles.badgeMargin}
                            badgeContent={this.getDebugBadge()}
                        >
                            <IconDebugMenu />
                        </Badge>
                    </IconButton>
                    {!this.state.blockly && !this.state.rules && !this.state.fbd ? (
                        <IconButton
                            key="documentation"
                            aria-label="Documentation"
                            title={I18n.t('Documentation')}
                            style={styles.toolbarButtons}
                            onClick={() =>
                                this.setState({
                                    showDoc: { word: this.scriptEditorRef.current?.getWordAtCursor() ?? null },
                                })
                            }
                            size="medium"
                        >
                            <IconHelp />
                        </IconButton>
                    ) : null}
                </Toolbar>
            );
        }
        return null;
    }

    private cachedScriptInfos: ScriptInfo[] | null = null;
    private lastObjectsHash = '';

    private getScriptInfos(): ScriptInfo[] {
        const hash = Object.keys(this.props.objects).join(',');
        if (this.cachedScriptInfos && this.lastObjectsHash === hash) {
            return this.cachedScriptInfos;
        }
        this.lastObjectsHash = hash;
        this.cachedScriptInfos = getAllScripts(this.props.objects);
        return this.cachedScriptInfos;
    }

    getScriptEditor(): React.JSX.Element | null {
        if (
            !this.props.debugMode &&
            this.state.selected &&
            this.props.objects[this.state.selected] &&
            this.state.blockly !== null &&
            (!this.state.blockly || this.state.showCompiledCode) &&
            (!this.state.rules || this.state.showCompiledCode) &&
            (!this.state.fbd || this.state.showCompiledCode)
        ) {
            this.scripts[this.state.selected] ||= this.getScriptFromObject(this.state.selected)!;

            const currentLanguage =
                this.scripts[this.state.selected].engineType === 'TypeScript/ts'
                    ? ('typescript' as const)
                    : ('javascript' as const);

            const editor = (
                <Suspense fallback={<Connecting />}>
                    <ScriptEditorComponent
                        ref={this.scriptEditorRef}
                        key="scriptEditor1"
                        name={this.state.selected}
                        adapterName={this.props.adapterName}
                        insert={this.state.insert}
                        onInserted={() => this.setState({ insert: '' })}
                        onForceSave={() => this.onSave()}
                        searchText={this.state.searchText}
                        onRegisterSelect={(func: (() => string | undefined) | null) => this.onRegisterSelect(func)}
                        readOnly={this.state.showCompiledCode}
                        changed={this.state.changed[this.state.selected]}
                        code={this.scripts[this.state.selected].source || ''}
                        isDark={this.state.themeType === 'dark'}
                        socket={this.props.socket}
                        runningInstances={this.state.runningInstances}
                        triggerPrettier={this.state.triggerPrettier}
                        onChange={newValue => this.onChange({ script: newValue })}
                        language={currentLanguage}
                        aiCompletionsEnabled={this.state.aiCompletionsEnabled}
                        engine={this.scripts[this.state.selected].engine}
                        markPlainSecrets={
                            // not in generated code, and a protected script is stored encrypted
                            !this.state.showCompiledCode && !this.props.objects[this.state.selected].native?.protected
                        }
                        onAiAction={req => this.handleAiAction(req)}
                        onInlineAsk={
                            this.state.inlineAskHandler
                                ? payload => this.state.inlineAskHandler!(payload.question, payload.selectedCode)
                                : undefined
                        }
                    />
                </Suspense>
            );

            // Show diff view if active
            if (this.state.aiDiffView) {
                return (
                    <Box
                        sx={styles.editorDiv}
                        key="scriptEditorDiv"
                    >
                        <Suspense fallback={<Connecting />}>
                            <AiDiffView
                                originalCode={this.state.aiDiffView.original}
                                modifiedCode={this.state.aiDiffView.modified}
                                language={currentLanguage}
                                themeType={this.state.themeType}
                                onAccept={code => {
                                    // Same as the history: the editor only takes a new `code`
                                    // property while the script is unchanged, so an accepted
                                    // suggestion has to be written into it
                                    this.scriptEditorRef.current?.setEditorContent(code);
                                    this.onChange({ script: code });
                                    this.setState({ aiDiffView: null });
                                }}
                                onReject={() => this.setState({ aiDiffView: null })}
                            />
                        </Suspense>
                    </Box>
                );
            }

            if (this.state.aiChatOpen) {
                const chat = (
                    <Suspense fallback={<Connecting />}>
                        <AiChatPanel
                            socket={this.props.socket}
                            runningInstances={this.state.runningInstances}
                            themeType={this.state.themeType}
                            currentCode={this.scripts[this.state.selected]?.source || ''}
                            getCurrentCode={this.getAiCurrentCode}
                            currentLanguage={currentLanguage}
                            selectedCode={this.getSelect?.() || ''}
                            allScripts={this.getScriptInfos()}
                            editorApi={this.getEditorApi()}
                            aiActionRequest={this.state.aiActionRequest}
                            onAiActionConsumed={() => this.setState({ aiActionRequest: null })}
                            onRegisterInlineAsk={handler => this.setState({ inlineAskHandler: handler })}
                            currentScriptId={this.state.selected}
                            onInsertCode={code => this.setState({ insert: code })}
                            onShowDiff={(modifiedCode, sourceRange) => {
                                const scriptId = this.state.selected;
                                const scriptSource = this.scripts[scriptId]?.source || '';
                                const editorRef = this.scriptEditorRef.current;

                                const showInline = (
                                    range: {
                                        startLine: number;
                                        startColumn: number;
                                        endLine: number;
                                        endColumn: number;
                                    },
                                    originalText: string,
                                ): void => {
                                    editorRef?.showInlineDiff({
                                        range,
                                        originalText,
                                        modifiedText: modifiedCode,
                                        onAccepted: () => {
                                            const newSrc = editorRef?.getEditorContent?.() || scriptSource;
                                            this.onChange({ script: newSrc });
                                        },
                                    });
                                };

                                // Path 1 — explicit range captured at question time (best case).
                                if (sourceRange && sourceRange.range && sourceRange.scriptId === scriptId) {
                                    showInline(sourceRange.range, sourceRange.originalText);
                                    return;
                                }

                                // Path 2 — VS-Code-style: scan the current script to locate
                                // where the AI block belongs (by function/class name, else
                                // by line-similarity). Covers legacy messages and free-form
                                // asks without selection.
                                try {
                                    const match = findBestTarget(modifiedCode, scriptSource);
                                    if (match) {
                                        const lines = scriptSource.split('\n');
                                        const originalText = lines
                                            .slice(match.range.startLine - 1, match.range.endLine)
                                            .join('\n');
                                        showInline(match.range, originalText);
                                        return;
                                    }
                                } catch {
                                    /* fall through to legacy modal */
                                }

                                // Path 3 — nothing fit: keep the old modal for insertions
                                // and genuinely new code blocks.
                                this.setState({
                                    aiDiffView: {
                                        original: scriptSource,
                                        modified: modifiedCode,
                                    },
                                });
                            }}
                            maximized={this.state.aiChatMaximized}
                            onToggleMaximized={this.toggleAiChatMaximized}
                            onClose={() => {
                                window.localStorage.setItem('Editor.aiChatOpen', 'false');
                                this.setState({ aiChatOpen: false });
                            }}
                        />
                    </Suspense>
                );

                return this.withCodeRecipeBanner(
                    this.renderWithAiChat(editor, chat, 'Editor.aiChatSizes', 'scriptEditorDiv'),
                );
            }

            return this.withCodeRecipeBanner(
                <Box
                    sx={styles.editorDiv}
                    key="scriptEditorDiv"
                >
                    {editor}
                </Box>,
            );
        }
        return null;
    }

    /** The banner of a recipe over a JavaScript or TypeScript script; not over the compiled code of Blockly or Rules */
    withCodeRecipeBanner(editor: React.JSX.Element): React.JSX.Element {
        return this.isCodeScript() && !this.state.showCompiledCode
            ? this.withRecipeBanner(editor, 'scriptWithRecipe')
            : editor;
    }

    getBlocklyEditor(): React.JSX.Element | null {
        if (
            !this.props.debugMode &&
            this.state.instancesLoaded &&
            this.state.selected &&
            this.props.objects[this.state.selected] &&
            this.state.blockly &&
            !this.state.showCompiledCode &&
            this.state.visible
        ) {
            this.scripts[this.state.selected] ||= this.getScriptFromObject(this.state.selected)!;

            const blocklyEditor = (
                <Suspense fallback={<Connecting />}>
                    <BlocklyEditor
                        ref={this.blocklyEditorRef}
                        socket={this.props.socket}
                        command={this.state.cmdToBlockly}
                        key="BlocklyEditor"
                        themeType={this.state.themeType}
                        theme={this.props.theme}
                        searchText={this.state.searchText}
                        code={this.scripts[this.state.selected].source || ''}
                        scriptId={this.state.selected}
                        onChange={newValue => this.onChange({ script: newValue })}
                        runningInstances={this.state.runningInstances}
                        engine={this.scripts[this.state.selected].engine}
                        // a protected script is stored encrypted
                        markPlainSecrets={!this.props.objects[this.state.selected].native?.protected}
                    />
                </Suspense>
            );

            if (this.state.aiChatOpen) {
                const chat = (
                    <Suspense fallback={<Connecting />}>
                        <AiChatPanel
                            socket={this.props.socket}
                            runningInstances={this.state.runningInstances}
                            themeType={this.state.themeType}
                            currentCode={this.getAiBlocklyCode()}
                            getCurrentCode={this.getAiBlocklyCode}
                            currentLanguage="blockly"
                            currentScriptId={this.state.selected}
                            editorApi={this.blocklyAiEditorApi}
                            allScripts={this.getScriptInfos()}
                            onInsertCode={xml => {
                                const ref = this.blocklyEditorRef.current;
                                if (ref) {
                                    ref.appendBlocksFromXml(xml);
                                }
                            }}
                            onApplyCode={xml => {
                                const ref = this.blocklyEditorRef.current;
                                if (ref) {
                                    ref.applyAiBlocks(xml);
                                }
                            }}
                            maximized={this.state.aiChatMaximized}
                            onToggleMaximized={this.toggleAiChatMaximized}
                            onClose={() => {
                                window.localStorage.setItem('Editor.aiChatOpen', 'false');
                                this.setState({ aiChatOpen: false });
                            }}
                        />
                    </Suspense>
                );

                return this.withRecipeBanner(
                    this.renderWithAiChat(blocklyEditor, chat, 'Editor.aiBlocklyChatSizes', 'blocklyEditorDiv'),
                );
            }

            return this.withRecipeBanner(
                <Box
                    sx={styles.editorDiv}
                    key="blocklyEditorDiv"
                >
                    {blocklyEditor}
                </Box>,
            );
        }
        return null;
    }

    /** The javascript instance to ask, like system.adapter.javascript.0: the one of the script, if it runs */
    getRecipeInstance(): string {
        const engine = this.scripts[this.state.selected]?.engine;
        if (engine && this.state.runningInstances[engine]) {
            return engine;
        }
        return Object.keys(this.state.runningInstances).find(i => this.state.runningInstances[i]) || '';
    }

    /** The Blockly XML of the open script, with the changes that are not saved yet */
    getBlocklyXml(): string {
        try {
            const xml = this.blocklyEditorRef.current?.getWorkspaceXml();
            if (xml) {
                return xml;
            }
        } catch {
            // from the source then
        }
        const marker = '\n%%BLOCKLY_XML%%\n';
        const code = this.getAiBlocklyCode();
        return code.slice(code.indexOf(marker) + marker.length);
    }

    /** The open script is a JavaScript or TypeScript script, shown in the code editor */
    isCodeScript(): boolean {
        const engineType = this.scripts[this.state.selected]?.engineType;
        return (
            (engineType === 'Javascript/js' || engineType === 'TypeScript/ts') &&
            !this.state.blockly &&
            !this.state.rules &&
            !this.state.fbd
        );
    }

    /** A script made from a recipe gets a line over the editor: which recipe, update, detach */
    withRecipeBanner(editor: React.JSX.Element, key = 'blocklyWithRecipe'): React.JSX.Element {
        const id = this.state.selected;
        const info = (this.props.objects[id]?.common as ioBroker.ScriptCommon & { recipe?: ScriptRecipe })?.recipe;
        const instanceId = this.getRecipeInstance();
        if (!info?.id || !instanceId) {
            return editor;
        }
        return (
            <React.Fragment key={key}>
                <Suspense fallback={null}>
                    <RecipeBanner
                        socket={this.props.socket}
                        instanceId={instanceId}
                        scriptId={id}
                        info={info}
                        changed={!!this.state.changed[id]}
                        onUpdate={() => this.setState({ showRecipeUpdate: true })}
                    />
                </Suspense>
                {editor}
            </React.Fragment>
        );
    }

    getRecipeDialogs(): React.JSX.Element | null {
        const id = this.state.selected;
        const instanceId = this.getRecipeInstance();
        if (this.state.recipeExport && instanceId) {
            return (
                <Suspense
                    key="recipeExport"
                    fallback={<Connecting />}
                >
                    <RecipeExportDialog
                        socket={this.props.socket}
                        instanceId={instanceId}
                        kind={this.state.recipeExport.kind}
                        text={this.state.recipeExport.text}
                        scriptName={getScriptName(id, this.props.objects[id], I18n.getLanguage())}
                        onClose={() => this.setState({ recipeExport: null })}
                    />
                </Suspense>
            );
        }
        const common = this.props.objects[id]?.common as
            (ioBroker.ScriptCommon & { recipe?: ScriptRecipe }) | undefined;
        if (!this.state.showRecipeUpdate || !instanceId || !common?.recipe) {
            return null;
        }
        return (
            <Suspense
                key="recipeUpdate"
                fallback={<Connecting />}
            >
                <RecipeDialog
                    socket={this.props.socket}
                    theme={this.props.theme}
                    themeType={this.state.themeType}
                    instanceId={instanceId}
                    existingIds={Object.keys(this.props.objects)}
                    update={{ id, common: common as ioBroker.ScriptCommon & { recipe: ScriptRecipe } }}
                    onClose={(updatedId, source) => {
                        if (updatedId && source !== undefined && this.scripts[updatedId]) {
                            // the editor keeps its own copy of the source: it gets the new one, unchanged
                            this.scripts[updatedId].source = source;
                        }
                        this.setState({ showRecipeUpdate: false });
                    }}
                />
            </Suspense>
        );
    }

    getFbdEditor(): React.JSX.Element | null {
        if (
            !this.props.debugMode &&
            this.state.instancesLoaded &&
            this.state.selected &&
            this.props.objects[this.state.selected] &&
            this.state.fbd &&
            !this.state.showCompiledCode &&
            this.state.visible
        ) {
            this.scripts[this.state.selected] ||= this.getScriptFromObject(this.state.selected)!;
            const script = this.scripts[this.state.selected];
            const running = !!script.enabled && !!this.state.runningInstances[script.engine];

            return (
                <Box
                    sx={styles.editorDiv}
                    key="fbdEditorDiv"
                >
                    <Suspense fallback={<LinearProgress />}>
                        <FbEditor
                            ref={this.fbdEditorRef}
                            // every diagram starts with its own view
                            key={this.state.selected}
                            code={script.source || ''}
                            scriptId={this.state.selected}
                            instance={(script.engine || '').replace(/^system\.adapter\./, '')}
                            running={running}
                            changed={!!this.state.changed[this.state.selected]}
                            scriptName={script.name}
                            scripts={this.props.objects}
                            scriptsHash={this.props.scriptsHash}
                            onOpenScript={this.props.onOpen}
                            socket={this.props.socket}
                            theme={this.props.theme}
                            themeName={this.props.themeName}
                            themeType={this.state.themeType}
                            onChange={newValue => this.onChange({ script: newValue })}
                        />
                    </Suspense>
                </Box>
            );
        }
        return null;
    }

    getRulesEditor(): React.JSX.Element | null {
        if (
            !this.props.debugMode &&
            this.state.instancesLoaded &&
            this.state.selected &&
            this.props.objects[this.state.selected] &&
            this.state.rules &&
            !this.state.showCompiledCode &&
            this.state.visible
        ) {
            this.scripts[this.state.selected] ||= this.getScriptFromObject(this.state.selected)!;
            const isInstanceRunning: boolean =
                !!this.state.selected &&
                !!this.scripts[this.state.selected]?.engine &&
                this.state.runningInstances[this.scripts[this.state.selected].engine];
            const isScriptRunning: boolean = !!this.state.selected && this.scripts[this.state.selected]?.enabled;

            return (
                <Box
                    sx={styles.editorDiv}
                    key="flowEditorDiv"
                >
                    <Suspense fallback={<Connecting />}>
                        <RulesEditor
                            scriptId={this.state.selected}
                            setTourStep={this.setTourStep}
                            tourStep={this.state.tourStep}
                            isTourOpen={this.state.isTourOpen}
                            changed={this.state.changed[this.state.selected]}
                            running={isInstanceRunning && isScriptRunning}
                            command={this.state.cmdToRules}
                            key="flowEditor"
                            themeType={this.state.themeType}
                            themeName={this.props.themeName}
                            theme={this.props.theme}
                            searchText={this.state.searchText}
                            resizing={this.props.resizing}
                            code={this.scripts[this.state.selected].source || ''}
                            newRuleId={this.props.newRuleId}
                            onNewRuleHandled={this.props.onNewRuleHandled}
                            onChange={newValue => this.onChange({ script: newValue })}
                        />
                    </Suspense>
                </Box>
            );
        }
        return null;
    }

    getScriptConflictDialog(): React.JSX.Element | null {
        if (!this.state.scriptConflict) {
            return null;
        }
        const id = this.state.scriptConflict;
        const scriptName = this.props.objects[id]?.common?.name || id;

        return (
            <Dialog
                key="dialogScriptConflict"
                open
                onClose={() => this.setState({ scriptConflict: '' })}
            >
                <DialogTitle>{I18n.t('Script was modified externally')}</DialogTitle>
                <DialogContent>
                    {I18n.t(
                        'The script "%s" has been modified by another user or in another window. Do you want to reload the script or keep your local changes?',
                        scriptName,
                    )}
                </DialogContent>
                <DialogActions>
                    <Button
                        variant="contained"
                        onClick={() => {
                            // Reload: discard local changes, load the new version
                            this.scripts[id] = this.getScriptFromObject(id)!;
                            this.lastKnownTs[id] = this.props.objects[id]?.ts || 0;
                            const changed: Record<string, boolean> = { ...this.state.changed };
                            changed[id] = false;
                            this.setState({ scriptConflict: '', changed }, () => this.setChangedInAdmin());
                        }}
                        color="primary"
                        autoFocus
                    >
                        {I18n.t('Reload')}
                    </Button>
                    <Button
                        variant="contained"
                        onClick={() => {
                            // Keep local changes, acknowledge the external modification
                            this.lastKnownTs[id] = this.props.objects[id]?.ts || 0;
                            this.setState({ scriptConflict: '' });
                        }}
                        color="secondary"
                    >
                        {I18n.t('Keep my changes')}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    }

    getConfirmDialog(): React.JSX.Element | null {
        if (this.state.confirm) {
            return (
                <DialogConfirm
                    key="dialogConfirm1"
                    text={this.state.confirm}
                    onClose={result => {
                        if (this.confirmCallback) {
                            const cb = this.confirmCallback;
                            this.confirmCallback = null;
                            cb(result);
                        }
                        this.setState({ confirm: '' });
                    }}
                />
            );
        }
        return null;
    }

    getSelectIdDialog(): React.JSX.Element | null {
        if (this.state.showSelectId) {
            const allObjectTypes: ioBroker.ObjectType[] = [
                'state',
                'channel',
                'device',
                'adapter',
                'instance',
                'enum',
                'host',
                //'meta',
                'config',
                'script',
                'user',
                'group',
                //'chart',
                //'folder',
                //'schedule',
                //'design',
            ];

            const expertModeTypes: ioBroker.ObjectType[] = [
                'adapter',
                'instance',
                'enum',
                'host',
                'config',
                'script',
                'user',
                'group',
                //'chart',
                //'folder',
                //'schedule',
                //'design',
            ];

            let selectedId: string = this.selectId.callback
                ? this.selectId.initValue || ''
                : this.getSelect
                  ? this.getSelect() || ''
                  : '';
            // it could be:
            // - 'id.xx'/* aksjdhsdf*/
            // - "id.xx"/* aksjdhsdf*/
            // - "id.xx"//
            let pos = selectedId.indexOf('/*');
            if (pos !== -1) {
                selectedId = selectedId.substring(0, pos);
            }
            pos = selectedId.indexOf('//');
            if (pos !== -1) {
                selectedId = selectedId.substring(0, pos);
            }
            let m = selectedId.match(/"([^"]+)"/);
            if (m) {
                selectedId = m[1];
            }
            m = selectedId.match(/'([^']+)'/);
            if (m) {
                selectedId = m[1];
            }

            return (
                <DialogSelectID
                    theme={this.props.theme}
                    key="dialogSelectID1"
                    imagePrefix="../.."
                    themeName={this.props.themeName}
                    themeType={this.state.themeType}
                    socket={this.props.socket}
                    selected={selectedId}
                    expertMode={
                        this.selectId.type &&
                        this.selectId.type !== 'all' &&
                        expertModeTypes.includes(this.selectId.type)
                            ? true
                            : undefined
                    }
                    // statesOnly={!this.selectId.type || this.selectId.type === 'state'}
                    types={this.selectId?.type === 'all' ? allObjectTypes : [this.selectId.type || 'state']}
                    onClose={() => {
                        this.setState({ showSelectId: false });
                        if (this.selectId.callback) {
                            this.selectId.callback = null;
                        }
                    }}
                    onOk={(selected, name) => {
                        this.selectId.initValue = null;
                        if (this.selectId.callback) {
                            this.selectId.callback(selected);
                            this.selectId.callback = null;
                        } else {
                            this.setState({ insert: `'${selected}'/*${name}*/` });
                        }
                    }}
                />
            );
        }
        return null;
    }

    getCronDialog(): React.JSX.Element | null {
        if (this.state.showCron) {
            return (
                <DialogCron
                    theme={this.props.theme}
                    key="dialogCron1"
                    cron={
                        this.cron.callback ? this.cron.initValue || '' : this.getSelect ? this.getSelect() : '* * * * *'
                    }
                    onClose={() => this.setState({ showCron: false })}
                    onOk={cron => {
                        this.cron.initValue = null;
                        if (this.cron.callback) {
                            this.cron.callback(cron);
                            this.cron.callback = null;
                        } else {
                            this.setState({ insert: `'${cron}'` });
                        }
                    }}
                />
            );
        }

        return null;
    }

    getAstroDialog(): React.JSX.Element | null {
        if (this.state.showAstro) {
            return (
                <Dialog
                    open={!0}
                    onClose={() => this.setState({ showAstro: false })}
                    key="dialogAstro"
                >
                    <DialogTitle>{I18n.t('Astronomical events today')}</DialogTitle>
                    <DialogContent>
                        {!this.state.astroEvents ? (
                            <LinearProgress />
                        ) : (
                            <TableContainer component={Paper}>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow>
                                            <TableCell>{I18n.t('Name')}</TableCell>
                                            <TableCell>{I18n.t('Server time')}</TableCell>
                                            <TableCell>{I18n.t('Description')}</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {Object.keys(this.state.astroEvents).map(id => (
                                            <TableRow key={id}>
                                                <TableCell
                                                    component="th"
                                                    scope="row"
                                                >
                                                    {id.startsWith('next') ? '' : id}
                                                </TableCell>
                                                <Tooltip
                                                    title={`${I18n.t('Local time')}: ${
                                                        this.state.astroEvents?.[id].isValidDate
                                                            ? new Date(
                                                                  this.state.astroEvents?.[id].date,
                                                              ).toLocaleTimeString()
                                                            : 'n/a'
                                                    }`}
                                                >
                                                    <TableCell align="right">
                                                        {this.state.astroEvents?.[id].isValidDate
                                                            ? this.state.astroEvents?.[id].serverTime
                                                            : 'n/a'}
                                                    </TableCell>
                                                </Tooltip>
                                                <TableCell>{I18n.t(id)}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        )}
                    </DialogContent>
                    <DialogActions>
                        <Button
                            variant="contained"
                            onClick={() => this.setState({ showAstro: false })}
                            color="primary"
                            startIcon={<IconClose />}
                        >
                            {I18n.t('Close')}
                        </Button>
                    </DialogActions>
                </Dialog>
            );
        }
        return null;
    }

    /** Switch the AI chat between sharing the area with the editor and using all of it */
    toggleAiChatMaximized = (): void => {
        const aiChatMaximized = !this.state.aiChatMaximized;
        window.localStorage.setItem('Editor.aiChatMaximized', String(aiChatMaximized));
        this.setState({ aiChatMaximized });
    };

    /** One per AI-chat splitter - see `SplitSizes` for why the sizes cannot simply be re-read */
    private readonly splitSizes: Record<string, SplitSizes> = {};

    /**
     * Put the editor and the AI chat side by side, or give the chat the whole area.
     *
     * Maximizing drops the splitter, which remounts the chat panel - harmless, because it restores
     * its conversation from the localStorage it writes to anyway, the same way it already does when
     * the panel is closed and opened again.
     *
     * @param editor the editor pane
     * @param chat the chat pane, built by the caller because its props differ per editor type
     * @param sizesKey localStorage key under which the splitter remembers the column widths
     * @param boxKey React key of the surrounding box
     */
    private renderWithAiChat(
        editor: React.JSX.Element,
        chat: React.JSX.Element,
        sizesKey: string,
        boxKey: string,
    ): React.JSX.Element {
        if (this.state.aiChatMaximized) {
            return (
                <Box
                    sx={styles.editorDiv}
                    key={boxKey}
                >
                    {chat}
                </Box>
            );
        }

        let saved = [70, 30];
        try {
            const stored = window.localStorage.getItem(sizesKey);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed) && parsed.length === 2 && parsed.every(n => typeof n === 'number')) {
                    saved = parsed;
                }
            }
        } catch {
            /* ignore corrupt localStorage */
        }
        const split = (this.splitSizes[sizesKey] ||= new SplitSizes(sizesKey.replace(/\W/g, '')));

        return (
            <Box
                sx={styles.editorDiv}
                key={boxKey}
            >
                <ReactSplit
                    direction={SplitDirection.Horizontal}
                    initialSizes={split.current(saved)}
                    minWidths={[200, 250]}
                    gutterClassName={split.gutterClassName(this.state.themeType)}
                    onResizeFinished={(_pairIdx: number, newSizes: number[]) => {
                        window.localStorage.setItem(sizesKey, JSON.stringify(newSizes));
                        split.update(newSizes);
                    }}
                >
                    {editor}
                    {chat}
                </ReactSplit>
            </Box>
        );
    }

    getDiffDialog(): React.JSX.Element | null {
        if (!this.state.showDiff || !this.state.selected) {
            return null;
        }
        const id = this.state.selected;
        const saved = this.getScriptFromObject(id);
        const current = this.scripts[id];
        // Nothing to compare against - the object vanished while the dialog was being opened
        if (!saved || !current) {
            return null;
        }
        return (
            <Suspense
                key="diff"
                fallback={<Connecting />}
            >
                <DialogDiff
                    savedCode={saved.source || ''}
                    currentCode={current.source || ''}
                    language={current.engineType === 'TypeScript/ts' ? 'typescript' : 'javascript'}
                    themeType={this.props.themeType}
                    name={id.replace(/^script\.js\./, '')}
                    onSave={() => this.onSave()}
                    onClose={() => this.setState({ showDiff: false })}
                />
            </Suspense>
        );
    }

    getHistoryDialog(): React.JSX.Element | null {
        if (!this.state.showHistory || !this.state.selected) {
            return null;
        }
        const id = this.state.selected;
        const current = this.scripts[id];
        const instanceId = Object.keys(this.state.runningInstances).find(i => this.state.runningInstances[i]);
        if (!current || !instanceId) {
            return null;
        }
        return (
            <Suspense
                key="history"
                fallback={<Connecting />}
            >
                <DialogHistory
                    socket={this.props.socket}
                    instanceId={instanceId}
                    scriptId={id}
                    currentCode={current.source || ''}
                    language={current.engineType === 'TypeScript/ts' ? 'typescript' : 'javascript'}
                    themeType={this.props.themeType}
                    onRestore={source => {
                        // Through the editor, because it refuses a new `code` property once the
                        // script counts as changed - and restoring makes it changed
                        this.scriptEditorRef.current?.setEditorContent(source);
                        this.onChange({ script: source });
                    }}
                    onClose={() => this.setState({ showHistory: false })}
                />
            </Suspense>
        );
    }

    getStartConditionDialog(): React.JSX.Element | null {
        if (!this.state.showStartCondition || !this.scripts[this.state.selected]) {
            return null;
        }
        return (
            <Suspense
                key="startCondition"
                fallback={<Connecting />}
            >
                <DialogStartCondition
                    socket={this.props.socket}
                    theme={this.props.theme}
                    themeName={this.props.themeName}
                    themeType={this.state.themeType}
                    startCondition={getStartCondition(this.scripts[this.state.selected])}
                    onChange={startCondition => this.onChange({ startCondition })}
                    onClose={() => this.setState({ showStartCondition: false })}
                />
            </Suspense>
        );
    }

    getDocumentationDialog(): React.JSX.Element | null {
        if (this.state.showDoc) {
            return (
                <Suspense
                    key="documentation"
                    fallback={<Connecting />}
                >
                    <DialogDocumentation
                        word={this.state.showDoc.word}
                        onClose={() => this.setState({ showDoc: null })}
                    />
                </Suspense>
            );
        }
        return null;
    }

    getEditorDialog(): React.JSX.Element | null {
        if (this.state.showScript) {
            return (
                <Suspense fallback={<Connecting />}>
                    <DialogScriptEditor
                        key="scriptEditorDialog"
                        adapterName={this.props.adapterName}
                        source={this.scriptDialog.initValue || ''}
                        args={this.scriptDialog.args ? this.scriptDialog.args.join(', ') : ''}
                        isReturn={this.scriptDialog.isReturn}
                        socket={this.props.socket}
                        runningInstances={this.state.runningInstances}
                        themeType={this.state.themeType}
                        onClose={result => {
                            this.scriptDialog.initValue = null;
                            if (this.scriptDialog.callback) {
                                result !== false && this.scriptDialog.callback(result || '');
                                this.scriptDialog.callback = null;
                            }
                            this.setState({ showScript: false });
                        }}
                    />
                </Suspense>
            );
        }
        return null;
    }

    getToast(): React.JSX.Element {
        return (
            <Snackbar
                key="toast"
                anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'left',
                }}
                open={!!this.state.toast}
                autoHideDuration={6000}
                onClose={() => this.setState({ toast: '' })}
                slotProps={{
                    content: {
                        'aria-describedby': 'message-id',
                    },
                }}
                message={<span id="message-id">{this.state.toast}</span>}
                action={[
                    <IconButton
                        key="close"
                        aria-label="close"
                        color="inherit"
                        style={styles.closeToast}
                        onClick={() => this.setState({ toast: '' })}
                        size="medium"
                    >
                        <IconClose />
                    </IconButton>,
                ]}
            />
        );
    }

    setTourStep = (tourStep: number): void => this.setState({ tourStep });

    getTour(): React.JSX.Element | null {
        if (
            this.state.instancesLoaded &&
            this.state.selected &&
            this.props.isAnyRulesExists === 1 &&
            this.props.objects[this.state.selected] &&
            this.state.rules &&
            this.state.visible
        ) {
            return (
                <Suspense
                    key="tour"
                    fallback={null}
                >
                    <Tour
                        steps={steps}
                        isOpen={this.state.isTourOpen}
                        onRequestClose={() => {
                            this.setState({ isTourOpen: false });
                            window.localStorage.setItem('tour', 'true');
                            void this.props.socket.setState('javascript.0.variables.rulesTour', {
                                val: true,
                                ack: true,
                            });
                        }}
                        // getCurrentStep={tourStep => this.setTourStep(tourStep)}
                        goToStep={this.state.tourStep}
                    />
                </Suspense>
            );
        }
        return null;
    }

    getDebug(): React.JSX.Element | null {
        if (this.props.debugMode) {
            const isInstanceRunning =
                this.state.selected &&
                this.scripts[this.state.selected] &&
                this.scripts[this.state.selected].engine &&
                this.state.runningInstances[this.scripts[this.state.selected].engine];
            if (isInstanceRunning) {
                return (
                    <Suspense fallback={<Connecting />}>
                        <Debugger
                            key="debugger"
                            runningInstances={this.state.runningInstances}
                            adapterName={this.props.adapterName}
                            socket={this.props.socket}
                            themeName={this.props.themeName}
                            themeType={this.props.themeType}
                            src={this.props.debugInstance ? this.props.debugInstance.adapter! : this.state.selected}
                            debugInstance={this.props.debugInstance}
                        />
                    </Suspense>
                );
            }
            setTimeout(() => this.props.onDebugModeChange(false));
            return null;
        }
        return null;
    }

    getScriptFromObject(id: string): ioBroker.ScriptCommon | undefined {
        if (!this.props.objects[id]?.common) {
            return undefined;
        }
        const result = JSON.parse(JSON.stringify(this.props.objects[id].common)) as ioBroker.ScriptCommon;
        if (this.props.objects[id].native?.protected && this.props.password) {
            result.source = decryptText(this.props.password, result.source);
        }
        return result;
    }

    render(): (React.JSX.Element | null | (React.JSX.Element | null)[])[] | React.JSX.Element {
        if (
            this.state.selected &&
            this.props.objects[this.state.selected] &&
            this.state.blockly === null &&
            this.state.rules === null
        ) {
            if (!this.scripts[this.state.selected]) {
                this.scripts[this.state.selected] = this.getScriptFromObject(this.state.selected)!;
                this.lastKnownTs[this.state.selected] = this.props.objects[this.state.selected]?.ts || 0;
            }

            setTimeout(() => {
                const newState = {
                    blockly: this.scripts[this.state.selected].engineType === 'Blockly',
                    rules: this.scripts[this.state.selected].engineType === 'Rules',
                    fbd: isFbd(this.scripts[this.state.selected]),
                    showCompiledCode: false,
                    debugEnabled: this.scripts[this.state.selected].debug,
                    verboseEnabled: this.scripts[this.state.selected].verbose,
                };

                // check if all opened files still exists
                this.removeNonExistingScripts(null, newState);
                this.setState(newState);
            }, 100);
        }

        // if expert mode disabled, but the active script is protected
        if (this.state.selected && !this.props.password && this.props.objects[this.state.selected]?.native?.protected) {
            setTimeout(() => {
                // get another tab
                const selected = this.state.editing.find(id => !this.props.objects[id]?.native?.protected) || '';
                // remove all protected scripts
                Object.keys(this.scripts).forEach(id => {
                    if (this.props.objects[id]?.native?.protected) {
                        delete this.scripts[id];
                    }
                });
                this.setState({ selected }, () => {
                    this.props.onSelectedChange?.(selected, this.state.editing);
                    if (this.state.selected) {
                        window.localStorage.setItem('Editor.selected', this.state.selected);
                    } else {
                        window.localStorage.removeItem('Editor.selected');
                    }
                });
            }, 50);
        }
        if (!this.state.selected && this.props.password && this.state.editing.length) {
            setTimeout(() => {
                const selected = this.state.editing[0];
                this.setState({ selected }, () => {
                    this.props.onSelectedChange?.(selected, this.state.editing);
                    window.localStorage.setItem('Editor.selected', this.state.selected);
                });
            }, 50);
        }

        return [
            this.getTabs(),
            this.getToolbar(),
            this.getScriptEditor(),
            this.getAskAboutDebug(),
            this.getBlocklyEditor(),
            this.getRulesEditor(),
            this.getFbdEditor(),
            this.getDebug(),
            this.getConfirmDialog(),
            this.getScriptConflictDialog(),
            this.getSelectIdDialog(),
            this.getCronDialog(),
            this.getEditorDialog(),
            this.getAstroDialog(),
            this.getDiffDialog(),
            this.getHistoryDialog(),
            this.getStartConditionDialog(),
            this.getRecipeDialogs(),
            this.getDocumentationDialog(),
            this.getDebugMenu(),
            this.getToast(),
            this.getTour(),
        ];
    }
}

export default Editor;
