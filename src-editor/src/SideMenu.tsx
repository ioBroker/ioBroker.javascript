import React from 'react';
import { useDrag, useDrop, DndProvider as DragDropContext } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';

import {
    Drawer,
    Divider,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    IconButton,
    Menu,
    MenuItem,
    Input,
    Box,
    Dialog,
    DialogTitle,
    DialogActions,
    Button,
} from '@mui/material';

import {
    MoreVert as IconMore,
    ContentCopy as IconCopy,
    Input as IconDoEdit,
    Close as IconClear,
    FormatClear as IconClose,
    PlayArrow as IconPlay,
    Add as IconAdd,
    CreateNewFolder as IconAddFolder,
    Pause as IconPause,
    SwapVert as IconReorder,
    Edit as IconEdit,
    Search as IconFind,
    Palette as IconDark,
    UnfoldMore as IconExpandAll,
    UnfoldLess as IconCollapseAll,
    BugReport as IconDebug,
    Lock as IconProtected,
    HourglassEmpty as IconWaiting,
    Snooze as IconPaused,
    CalendarViewMonth as IconStatistics,
} from '@mui/icons-material';

import { FaFileExport as IconExport, FaFileImport as IconImport } from 'react-icons/fa';

import { red, green, yellow } from '@mui/material/colors';

import {
    type AdminConnection,
    I18n,
    type IobTheme,
    type ThemeName,
    Utils,
    IconExpertMode,
    IconFolder,
    IconPlayPause,
    IconTrash,
} from '@iobroker/gui-components';

import ImgJS from './assets/js.svg';
import ImgBlockly from './assets/blockly.svg';
import ImgTypeScript from './assets/typescript.svg';
import ImgRules from './assets/rules.svg';
import ImgFbd from './assets/fbd.svg';

import DialogRename from './Dialogs/Rename';
import DialogDelete from './Dialogs/Delete';
import DialogAddNewScript from './Dialogs/AddNewScript';
import DialogNew from './Dialogs/New';
import DialogError from './Dialogs/Error';
import DialogAdapterDebug from './Dialogs/AdapterDebug';
import DialogRunStatistics from './Dialogs/RunStatistics';
import type { ScriptType } from '@/types';
import { decryptText, encryptText } from './Components/crypto';
import { flash, growAllIn, shrinkOut } from './Components/Motion';
import {
    describeWaiting,
    getStartCondition,
    parseScripts,
    type StartCondition,
    type WaitingScript,
} from './startCondition';
import { describePause, type ScriptPause } from './scriptPause';

const MENU_ITEM_HEIGHT = 48;
const COLOR_RUN = green[400];
const COLOR_PROBLEM = yellow[400];
const COLOR_PAUSE = red[400];
const ROOT_ID = 'script.js';
const COMMON_ID = `${ROOT_ID}.common`;
const GLOBAL_ID = `${ROOT_ID}.global`;
const NARROW_WIDTH = 350;
const LEVEL_PADDING = 16;
/** More rows than this appear and disappear at once: a long animation of hundreds of rows is no help */
const MAX_ANIMATED_ROWS = 150;
/** A new script or folder lights up in this color */
const COLOR_FRESH = 'rgba(76, 175, 80, 0.45)';
/** A script, which got a problem, lights up in this color */
const COLOR_PROBLEM_FLASH = 'rgba(255, 193, 7, 0.55)';

/** Width of an `IconButton size="medium"` at the end of a row: 24px icon plus 2 * 8px padding */
const BUTTON_WIDTH = 40;
/** The start/stop button is smaller - see `styles.iconButtons` */
const SMALL_BUTTON_WIDTH = 32;
/** `ListItemSecondaryAction` of MUI is positioned with `right: 16px` */
const SECONDARY_ACTION_OFFSET = 16;
/** Gap between the name and the first button */
const TEXT_GAP = 8;

const styles: Record<string, any> = {
    drawerPaper: {
        position: 'relative',
        width: '100%', //Theme.menu.width,
        height: '100%',
        overflow: 'hidden',
    },
    toolbar: (theme: IobTheme): React.CSSProperties => ({
        height: theme.toolbar.height,
    }),
    toolbarButtons: (theme: IobTheme): React.CSSProperties => ({
        color: theme.palette.mode === 'dark' ? 'white !important' : 'black !important',
    }),
    iconButtonsDisabled: {
        filter: 'grayscale(100%)',
        opacity: 0.5,
    },
    /** The start/stop button fades into the color of the new state */
    colorFade: {
        transition: 'color 0.4s ease, background-color 150ms',
    },
    toolbarSearch: {
        width: 'calc(100% - 105px)',
        lineHeight: '34px',
        marginLeft: 5,
    },
    iconButtons: {
        width: 32,
        height: 32,
        padding: 2,
    },
    /** A margin and not a padding: the animated icons of gui-components fill their padding too and would grow */
    iconDropdownMenu: {
        width: 24,
        height: 24,
        marginRight: 12,
        flexShrink: 0,
    },
    /** Font Awesome icons have no free space around the symbol like the material icons (2 of 24px) */
    iconDropdownMenuFa: {
        width: 24,
        height: 24,
        padding: 2,
        boxSizing: 'border-box',
        marginRight: 12,
        flexShrink: 0,
    },
    iconOnTheRight: {
        position: 'absolute',
        right: 10,
        top: 'calc(50% - 8px)',
    },
    menu: {
        width: '100%',
        height: '100%',
    },
    innerMenu: {
        width: '100%',
        height: 'calc(100% - 76px)',
        overflowX: 'hidden',
        overflowY: 'auto',
    },
    listItemIcon: {
        minWidth: 32,
    },
    filterIcon: {
        width: 18,
        height: 18,
        borderRadius: 2,
        marginRight: 5,
    },
    scriptIcon: {
        width: 18,
        height: 18,
        borderRadius: 2,
        marginTop: 4,
        marginBottom: 4,
        marginLeft: 8,
        marginRight: 4,
    },
    folder: {
        //background: theme.palette.mode === 'dark' ? '#6a6a6a' : '#e2e2e2',
        cursor: 'pointer',
        padding: 0,
        userSelect: 'none',
    },
    folderReorder: {
        opacity: 0.3,
        transitionDuration: '0.5s',
        transitionProperty: 'opacity',
    },
    /*
     * The spacing is a margin and not a padding on purpose. `CssBaseline` - added with the migration
     * to `@iobroker/gui-components` - sets `box-sizing: border-box` for everything, and a padding is
     * then subtracted from the 20px instead of being added to them: the folder icon was left with
     * 8x12px of drawing area and appeared half the size of the script icons next to it (#2360).
     * The script icons keep their size because they space themselves with margins - see `scriptIcon`.
     */
    folderIcon: {
        width: 20,
        height: 20,
        marginTop: 4,
        marginBottom: 4,
        marginLeft: 8,
        marginRight: 4,
    },
    /** Only outside the reorder mode does a click on the folder icon open and close it */
    folderIconNoReorder: {
        cursor: 'pointer',
    },
    script: {
        cursor: 'pointer',
        padding: 0,
        userSelect: 'none',
    },
    scriptReorder: {
        opacity: 1,
        transitionDuration: '0.5s',
        transitionProperty: 'opacity',
    },
    reorder: {
        //padding: '9px 16px 9px 9px',
    },
    expandButton: {
        width: 37,
        height: 37,
    },
    selected: window.vendorPrefix
        ? (theme: IobTheme): any => ({
              backgroundColor: theme.palette.primary.main,
              color: theme.palette.text.primary,
          })
        : {
              backgroundColor: '#164477',
              color: 'white',
          },
    instances: {
        fontSize: 'smaller',
        fontWeight: 'bold',
        marginRight: 4,
    },
    childrenCount: {
        fontSize: 10,
        opacity: 0.4,
    },
    footer: {
        height: 24,
        display: 'flex',
    },
    footerButtons: (theme: IobTheme): any => ({
        '& img': {
            color: theme.palette.mode === 'dark' ? '#ffffff' : '#111111',
            cursor: 'pointer',
            mt: '1px',
            mr: '2px',
            height: 22,
            width: 22,
            '&:hover': {
                backgroundColor: '#dbdbdb',
            },
        },
        '& svg': {
            color: theme.palette.mode === 'dark' ? '#ffffff' : '#111111',
            cursor: 'pointer',
            mt: '1px',
            mr: '2px',
            height: 22,
            width: 22,
            '&:hover': {
                backgroundColor: '#dbdbdb',
            },
        },
    }),
    footerButtonsRight: {
        float: 'right',
    },
};

const images: Record<ScriptType | 'def', string> = {
    Blockly: ImgBlockly,
    'Javascript/js': ImgJS,
    def: ImgJS,
    Rules: ImgRules,
    FBD: ImgFbd,
    'TypeScript/ts': ImgTypeScript,
};

function getObjectName(id: string, obj: ioBroker.Object, lang?: ioBroker.Languages): string {
    lang = lang || I18n.getLanguage();
    if (obj?.common?.name) {
        if (typeof obj.common.name === 'object') {
            return (obj.common.name[lang] || obj.common.name.en || id.replace(/^script\.js./, '')).toString();
        }

        return obj.common.name.toString();
    }

    return id.replace(/^script\.js./, '');
}

type ListElementFolder = {
    id: string;
    depth: number;
    index: number;
    parent: string | null;
    parentIndex: number | null;
    title: string;
    type: 'folder';
    filteredPartly?: boolean;
    filtered?: boolean;
};

type ListElementScript = {
    id: string;
    depth: number;
    index: number;
    parent: string | null;
    title: string;
    enabled: boolean;
    type: ScriptType;
    instance: number | null;
    parentIndex: number;
    filteredPartly?: boolean;
    filtered?: boolean;
};

type ListElement = ListElementFolder | ListElementScript;

function prepareList(data: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>): ListElement[] {
    const result: ListElement[] = [
        {
            id: ROOT_ID,
            depth: 0,
            index: 0,
            parent: null,
            title: 'root',
            type: 'folder',
            parentIndex: null,
        },
    ];
    const ids: string[] = Object.keys(data);

    /*ids.sort((a, b) => {
        if ((a === 'script.js.common' || a === 'script.js.global') && (b === 'script.js.common' || b === 'script.js.global')) {
            return a > b ? 1 : -1;
        } else if (a === 'script.js.common' || a === 'script.js.global' || b === 'script.js.common' || b === 'script.js.global') {
            return 1;
        } else {
            return a > b ? 1 : -1;
        }
    });*/

    for (let i = 0; i < ids.length; i++) {
        const obj = data[ids[i]];
        const parts = ids[i].split('.');
        parts.pop();
        if (obj.type === 'script') {
            result.push({
                id: ids[i],
                title: getObjectName(ids[i], obj),
                enabled: !!obj?.common?.enabled,
                depth: parts.length - 1,
                type: obj.common.engineType as ScriptType,
                parent: parts.length > 1 ? parts.join('.') : null,
                instance: obj.common.engine ? parseInt(obj.common.engine.split('.').pop() as string, 10) || 0 : null,
                index: 0, // Temporary. It will be filled below
                parentIndex: 0, // Temporary. It will be filled below
            });
        } else {
            result.push({
                id: ids[i],
                title: getObjectName(ids[i], obj),
                depth: parts.length - 1,
                type: 'folder',
                parent: parts.length > 1 ? parts.join('.') : null,
                index: 0, // Temporary. It will be filled below
                parentIndex: null, // Temporary. It will be filled below
            });
        }
    }

    // Place all folder-less scripts at start
    /*result.sort((a, b) => {
        // without folders => always at start
        if (!a.parent && a.type !== 'folder' && !b.parent && b.type !== 'folder') {
            if (a.id === b.id) {
                return 0;
            } else {
                return a.id > b.id ? 1 : -1;
            }
        } else if (!a.parent && a.type !== 'folder') {
            return -1;
        } else if (!b.parent && b.type !== 'folder') {
            return 1;
        } else {
            // common and global are always at the end
            if ((a.id.startsWith('script.js.common') || a.id.startsWith('script.js.global')) &&
                (b.id.startsWith('script.js.common') || b.id.startsWith('script.js.global'))) {
                if (a.id === b.id) {
                    return 0;
                } else {
                    return a.id > b.id ? 1 : -1;
                }
            } else if (a.id.startsWith('script.js.common') || a.id.startsWith('script.js.global')) {
                return 1;
            } else if (b.id.startsWith('script.js.common') || b.id.startsWith('script.js.global')) {
                return -1;
            } else {
                if (a.id === b.id) {
                    return 0;
                } else {
                    return a.id > b.id ? 1 : -1;
                }
            }
        }
    });*/

    let modified;
    do {
        modified = false;
        // check if all parents exist
        result.forEach(item => {
            if (item.parent) {
                const parent = result.find(it => it.id === item.parent);
                if (!parent) {
                    const parts = item.parent.split('.');
                    parts.pop();
                    result.push({
                        id: item.parent,
                        title: item.parent.split('.').pop() || '',
                        depth: parts.length - 1,
                        type: 'folder',
                        parent: parts.length > 1 ? parts.join('.') : null,
                        index: 0, // Temporary. It will be filled below
                        parentIndex: null, // Temporary. It will be filled below
                    });
                    modified = true;
                }
            }
        });
    } while (modified);

    // Folders first
    result.sort((a, b) => {
        const idA = a.id.toLowerCase();
        const idB = b.id.toLowerCase();
        if (a.type === 'folder' && b.type !== 'folder') {
            return -1;
        }
        if (b.type === 'folder' && a.type !== 'folder') {
            return 1;
        }

        if (idA > idB) {
            return 1;
        }
        if (idA < idB) {
            return -1;
        }
        return 0;
    });

    // Fill all indexes
    result.forEach((item, i) => (item.index = i));

    // Fill all parentIndex
    result.forEach(item => {
        if (item.parent) {
            const parent = result.find(it => it.id === item.parent);
            if (parent) {
                item.parentIndex = parent.index;
            }
        }
    });

    return result;
}

export function Droppable(props: {
    children: (React.JSX.Element | null)[];
    onDrop: (obj: { name: string }) => void;
    folderName: string;
}): React.JSX.Element {
    const { onDrop } = props;

    const [{ isOver, isOverAny }, drop] = useDrop({
        accept: 'script',
        drop: (item: { name: string }): undefined | void => (isOver ? onDrop(item) : undefined),
        collect: monitor => ({
            isOver: monitor.isOver({ shallow: true }),
            isOverAny: monitor.isOver(),
        }),
    });

    return (
        <div
            key={props.folderName}
            // Wrapped in a block body: react-dnd connectors return the node, which React 19
            // would treat as a ref cleanup function
            ref={el => {
                drop(el);
            }}
            style={{
                background: isOver ? '#40adff' : undefined,
                opacity: isOverAny ? 0.7 : undefined,
            }}
        >
            {props.children}
        </div>
    );
}

interface DraggableProps {
    name: string;
    children: React.JSX.Element | (React.JSX.Element | React.JSX.Element[] | null)[] | null;
}

export function Draggable(props: DraggableProps): React.JSX.Element {
    const { name } = props;
    const [{ opacity }, drag] = useDrag({
        type: 'script',
        item: () => ({ name }),
        collect: monitor => ({ opacity: monitor.isDragging() ? 0.3 : 1 }),
    });
    // About transform: https://github.com/react-dnd/react-dnd/issues/832#issuecomment-442071628
    return (
        <div
            key={name}
            ref={el => {
                drag(el);
            }}
            style={{ opacity, transform: 'translate3d(0, 0, 0)' }}
        >
            {props.children}
        </div>
    );
}

interface SideDrawerProps {
    socket: AdminConnection;
    onEdit: (id: string) => void;
    onEnableDisable: (id: string, enabled: boolean) => void;
    onDelete: (id: string) => void;
    onExport?: (isJsonOrText: boolean) => void;
    onImport?: () => void;
    onRename: (oldId: string, newId: string, newName?: string, newInstance?: number) => void;
    instances: number[];
    instanceHosts: Record<number, string>;
    scripts: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>;
    runningInstances: Record<string, boolean>;
    /** Scripts that were started or stopped and are not confirmed by their instance yet: the wanted `enabled` */
    pendingScripts?: Record<string, boolean>;
    expertMode: boolean;
    themeName: ThemeName;
    width: number;
    debugMode: boolean;
    password: string;
    version: string;
    selectId: string;
    scriptsHash: number;
    onExpertModeChange?: (expertMode: boolean) => void;
    onThemeChange?: (theme: ThemeName) => void;
    onSearch?: (searchText: string) => void;
    onAddNew?: (
        id: string,
        name: string,
        isFolder: boolean,
        instance?: number,
        type?: ScriptType | 'folder',
        source?: string,
        startCondition?: StartCondition | null,
    ) => void;
    onDebugInstance: (data: { instance: string; adapter: string }) => void;
    changedScripts: { [id: string]: boolean };
    /** Opens the recipes, from "Add new script" */
    onRecipes?: () => void;
}

interface SideDrawerState {
    listItems: ListElement[];
    expanded: string[];
    problems: string[];
    /** The scripts that wait for their start condition, by the instance they run in */
    waiting: Record<string, Record<string, WaitingScript>>;
    /** The paused scripts, in the same way */
    paused: Record<string, Record<string, ScriptPause>>;
    reorder: boolean;
    themeName: ThemeName;
    selected: string | null;
    creatingScript: null | ScriptType;
    creatingFolder: boolean;
    copingScript: string;
    renaming: string | null;
    deleting: string | null;
    choosingType: boolean;
    errorText: string;
    instances: number[];
    menuOpened: boolean;
    menuAnchorEl: null | HTMLElement;
    menuAnchorFilterEl: null | HTMLElement;
    searchMode: boolean;
    expertMode: boolean;
    searchText: string;
    width: number;
    typeFilter: string;
    statusFilter: string;
    runningInstances: Record<string, boolean>;
    scriptsHash: number;
    showAdapterDebug: boolean;
    isAllZeroInstances: boolean;
    showExportDialog: boolean;
    showRunStatistics: boolean;
}

export default class SideDrawer extends React.Component<SideDrawerProps, SideDrawerState> {
    private readonly inputRef: React.RefObject<HTMLInputElement | null>;
    private filterTimer: ReturnType<typeof setTimeout> | null;
    private problems: string[] | null;
    private problemsTimer: ReturnType<typeof setTimeout> | null;
    private readonly onProblemUpdatedBound: (id: string, state: ioBroker.State | null | undefined) => void;
    private parent: string | null = null;
    /** The list of the scripts: its rows grow when they appear and shrink when a folder is closed */
    private readonly listRef = React.createRef<HTMLUListElement>();
    /** The IDs of the rows after the last render; rows that are new grow to their height */
    private renderedRows: Set<string> | null = null;
    /** Folders whose rows shrink right now, before the folder is closed */
    private readonly folding = new Set<string>();

    constructor(props: SideDrawerProps) {
        super(props);

        const expandedStr = window.localStorage ? window.localStorage.getItem('SideMenu.expanded') : '[]';
        let expanded: string[];
        try {
            expanded = JSON.parse(expandedStr || '[]') || [];
        } catch {
            expanded = [];
        }

        this.inputRef = React.createRef<HTMLInputElement>();

        this.state = {
            listItems: prepareList(props.scripts || {}),
            expanded,
            problems: [],
            waiting: {},
            paused: {},
            reorder: false,
            themeName: this.props.themeName,
            selected: window.localStorage ? window.localStorage.getItem('SideMenu.selected') || null : null,
            creatingScript: null,
            creatingFolder: false,
            copingScript: '',
            renaming: null,
            deleting: null,
            choosingType: false,
            errorText: '',
            instances: props.instances || [],
            menuOpened: false,
            menuAnchorEl: null,
            menuAnchorFilterEl: null,
            searchMode: false,
            expertMode: this.props.expertMode,
            searchText: '',
            width: this.props.width || 300,
            typeFilter: window.localStorage ? window.localStorage.getItem('SideMenu.typeFilter') || '' : '', // blockly, js, ts
            statusFilter: window.localStorage ? window.localStorage.getItem('SideMenu.statusFilter') || '' : '',
            runningInstances: this.props.runningInstances || {},
            scriptsHash: props.scriptsHash,
            showAdapterDebug: false,
            isAllZeroInstances: false,
            showExportDialog: false,
            showRunStatistics: false,
        };

        const newExp = this.ensureSelectedIsVisible();
        if (newExp) {
            Object.assign(this.state, { expanded: newExp });
        }

        // debounce search process
        this.filterTimer = null;

        Object.assign(this.state, { isAllZeroInstances: this.getIsAllZeroInstances() });

        this.problems = null; //cache
        this.problemsTimer = null;
        this.onProblemUpdatedBound = this.onProblemUpdated.bind(this);
    }

    readProblems(cb: () => void, tasks?: string[]): void {
        if (!tasks) {
            tasks = Object.keys(this.props.scripts);
        }
        if (!tasks || !tasks.length) {
            cb && cb();
        } else {
            const id: string = tasks.shift() as string;
            const scriptObj: ioBroker.ScriptObject = this.props.scripts[id] as ioBroker.ScriptObject;
            if (
                this.props.scripts?.[id].type === 'script' &&
                scriptObj.common?.enabled &&
                !id.match(/^script\.js\.global\./) // GLOBAL_ID
            ) {
                const instance = scriptObj.common.engine.split('.').pop();
                const that = this; // sometimes lambda does not work
                const _id = `javascript.${instance}.scriptProblem.${id.substring(ROOT_ID.length + 1)}`;

                void this.props.socket.getState(_id).then((state: ioBroker.State | null | undefined): void => {
                    that.onProblemUpdated(_id, state);
                    setTimeout(() => that.readProblems(cb, tasks), 0);
                });
            } else {
                setTimeout(() => this.readProblems(cb, tasks), 0);
            }
        }
    }

    /** The rendered rows of the list; `prefix` selects the rows of the scripts and folders in a folder */
    getRows(prefix?: string): HTMLElement[] {
        const rows = this.listRef.current
            ? Array.from(this.listRef.current.querySelectorAll<HTMLElement>('[data-id]'))
            : [];
        return prefix ? rows.filter(row => row.dataset.id!.startsWith(prefix)) : rows;
    }

    componentDidUpdate(_prevProps: SideDrawerProps, prevState: SideDrawerState): void {
        const rows = this.getRows();
        const previous = this.renderedRows;
        this.renderedRows = new Set(rows.map(row => row.dataset.id!));
        // In the reorder mode, the rows are wrapped for drag and drop and are new each time
        if (!previous || this.state.reorder || prevState.reorder) {
            return;
        }

        // rows that appeared - of an opened folder, a new script, after the search - grow to their height
        const appeared = rows.filter(row => !previous.has(row.dataset.id!));
        if (appeared.length && appeared.length <= MAX_ANIMATED_ROWS) {
            growAllIn(appeared, 'y');
        }

        // a new script or folder lights up
        if (prevState.listItems !== this.state.listItems && prevState.listItems.length > 1) {
            const known = new Set(prevState.listItems.map(item => item.id));
            appeared.filter(row => !known.has(row.dataset.id!)).forEach(row => flash(row, COLOR_FRESH, 1600));
        }

        // a script that got a problem lights up
        if (prevState.problems !== this.state.problems) {
            this.state.problems
                .filter(id => !prevState.problems.includes(id))
                .forEach(id =>
                    flash(
                        rows.find(row => row.dataset.id === id),
                        COLOR_PROBLEM_FLASH,
                        1600,
                    ),
                );
        }
    }

    /** `javascript.<n>.info.waitingScripts` tells which scripts wait for their start condition and what is missing */
    onWaitingUpdated = (id: string, state: ioBroker.State | null | undefined): void =>
        this.setState(({ waiting }) => ({ waiting: { ...waiting, [id]: parseScripts(state?.val) } }));

    onPausedUpdated = (id: string, state: ioBroker.State | null | undefined): void =>
        this.setState(({ paused }) => ({ paused: { ...paused, [id]: parseScripts<ScriptPause>(state?.val) } }));

    getPause(item: ListElement): ScriptPause | undefined {
        if (item.type === 'folder' || !item.enabled) {
            return undefined;
        }
        return this.state.paused[`javascript.${item.instance}.info.pausedScripts`]?.[item.id];
    }

    getWaitingScript(item: ListElement): WaitingScript | undefined {
        if (item.type === 'folder' || !item.enabled) {
            return undefined;
        }
        return this.state.waiting[`javascript.${item.instance}.info.waitingScripts`]?.[item.id];
    }

    componentDidMount(): void {
        this.props.instances.forEach(instance => {
            void this.props.socket.subscribeState(`javascript.${instance}.info.waitingScripts`, this.onWaitingUpdated);
            void this.props.socket.subscribeState(`javascript.${instance}.info.pausedScripts`, this.onPausedUpdated);
        });
        this.renderedRows = new Set(this.getRows().map(row => row.dataset.id!));
        this.readProblems(() => {
            this.props.instances.forEach(instance => {
                void this.props.socket.subscribeState(
                    `javascript.${instance}.scriptProblem.*`,
                    this.onProblemUpdatedBound,
                );
            });
        });
    }

    componentWillUnmount(): void {
        this.props.instances.forEach(instance => {
            this.props.socket.unsubscribeState(`javascript.${instance}.scriptProblem.*`, this.onProblemUpdatedBound);
            this.props.socket.unsubscribeState(`javascript.${instance}.info.waitingScripts`, this.onWaitingUpdated);
            this.props.socket.unsubscribeState(`javascript.${instance}.info.pausedScripts`, this.onPausedUpdated);
        });
        if (this.filterTimer) {
            clearTimeout(this.filterTimer);
            this.filterTimer = null;
        }
        if (this.problemsTimer) {
            clearTimeout(this.problemsTimer);
            this.problemsTimer = null;
        }
    }

    onProblemUpdated(id: string, state: ioBroker.State | null | undefined): void {
        if (!state || !id) {
            return;
        }
        id = `${ROOT_ID}.${id.replace(/^javascript\.\d+\.scriptProblem\./, '')}`;

        if (!this.problems) {
            this.problems = JSON.parse(JSON.stringify(this.state.problems)) || [];
        }
        let changed = false;

        if (state.val) {
            if (!(this.problems as string[]).includes(id)) {
                (this.problems as string[]).push(id);
                changed = true;
            }
        } else {
            const pos = (this.problems as string[]).indexOf(id);
            if (pos !== -1) {
                (this.problems as string[]).splice(pos, 1);
                changed = true;
            }
        }

        if (changed && !this.problemsTimer) {
            this.problemsTimer = setTimeout(() => {
                this.problemsTimer = null;
                this.setState({ problems: this.problems as string[] });
                this.problems = null;
            }, 300);
        }
    }

    static filterListStatic(
        isSearchEnabled: boolean,
        listItems: ListElement[],
        searchMode: boolean,
        searchText: string,
        objects: Record<string, ioBroker.ScriptObject | ioBroker.ChannelObject>,
    ): Partial<SideDrawerState> | null {
        listItems = JSON.parse(JSON.stringify(listItems));
        let changed = false;
        const newState: Partial<SideDrawerState> = { listItems };
        if (isSearchEnabled && searchMode && searchText) {
            const text = searchText.toLowerCase();
            listItems.forEach(item => {
                const id = item.title.toLowerCase();
                item.filteredPartly = false;
                let found = id.includes(text);
                const common: ioBroker.ScriptCommon | undefined = objects?.[item.id]?.common as ioBroker.ScriptCommon;
                if (!found && common?.source) {
                    if (common.engineType === 'Blockly') {
                        const pos = common.source.lastIndexOf('//');
                        found = common.source.substring(0, pos).toLowerCase().includes(text);
                    } else {
                        found = common.source.toLowerCase().includes(text);
                    }
                }
                if (found) {
                    if (item.filtered) {
                        item.filtered = false;
                        changed = true;
                    }
                } else if (!item.filtered) {
                    item.filtered = true;
                    changed = true;
                }
            });

            if (changed) {
                // check that all parents of every non-filtered item are visible
                for (let i = listItems.length - 1; i >= 0; i--) {
                    const item: ListElement = listItems[i];
                    if (!item.filtered || item.filteredPartly) {
                        let it: ListElement | null = item;
                        do {
                            if (it?.parent && listItems[it.parentIndex as number]) {
                                changed = true;
                                listItems[it.parentIndex as number].filteredPartly = true;
                            }
                            it =
                                it?.parent && listItems[it.parentIndex as number]
                                    ? listItems[it.parentIndex as number]
                                    : null;
                        } while (it);
                    }
                }
            }
        } else {
            listItems.forEach(item => {
                if (item.filtered || item.filteredPartly) {
                    item.filtered = false;
                    item.filteredPartly = false;
                    changed = true;
                }
            });
            if (!isSearchEnabled) {
                newState.searchText = '';
                newState.searchMode = false;
                changed = true;
            }
        }

        return changed ? newState : null;
    }

    filterList(isSearchEnabled: boolean, cb?: () => void): void {
        const newState = SideDrawer.filterListStatic(
            isSearchEnabled,
            this.state.listItems,
            this.state.searchMode,
            this.state.searchText,
            this.props.scripts,
        );

        if (newState) {
            this.setState(newState as SideDrawerState, () => cb && cb());
        } else if (cb) {
            cb();
        }
    }

    static ensureSelectedIsVisibleStatic(
        selected: string | ListElement | null,
        expanded: string[],
        listItems: ListElement[],
    ): string[] | null {
        expanded = JSON.parse(JSON.stringify(expanded));
        let changed = false;

        // ensure that the item is visible
        let el: ListElement | undefined | null =
            typeof selected === 'object' ? selected : listItems.find(it => it.id === selected);
        do {
            if (el?.parent) {
                const parent: string = el.parent;
                el = listItems.find(it => it.id === parent);
            } else {
                el = undefined;
            }
            if (el) {
                if (!expanded.includes(el.id)) {
                    expanded.push(el.id);
                    changed = true;
                }
            }
        } while (el);

        return changed ? expanded : null;
    }

    ensureSelectedIsVisible(selected?: string | ListElement, expanded?: string[]): string[] | null {
        return SideDrawer.ensureSelectedIsVisibleStatic(
            selected || this.state.selected,
            expanded || this.state.expanded,
            this.state.listItems,
        );
    }

    static getDerivedStateFromProps(props: SideDrawerProps, state: SideDrawerState): Partial<SideDrawerState> | null {
        const newState: Partial<SideDrawerState> = {};
        let changed = false;
        if (state.expertMode !== props.expertMode) {
            changed = true;
            newState.expertMode = props.expertMode;
        }
        if (state.scriptsHash !== props.scriptsHash && props.scripts) {
            const listItems = prepareList(props.scripts || {});

            newState.listItems = listItems;

            if (state.searchText) {
                const nState = SideDrawer.filterListStatic(
                    true,
                    listItems,
                    state.searchMode,
                    state.searchText,
                    props.scripts,
                );
                nState && Object.assign(newState, nState);
            }

            const isAllZeroInstances = SideDrawer.getIsAllZeroInstancesStatic(listItems, props.instances || []);

            const newExp = SideDrawer.ensureSelectedIsVisibleStatic(state.selected, state.expanded, state.listItems);

            newState.isAllZeroInstances = isAllZeroInstances;
            if (newExp) {
                newState.expanded = newExp;
            }
            changed = true;
        }

        if (state.width !== props.width) {
            changed = true;
            newState.width = props.width;
        }
        if (state.themeName !== props.themeName) {
            changed = true;
            newState.themeName = props.themeName;
        }

        if (props.selectId && state.selected !== props.selectId) {
            const item = state.listItems.find(item => item.id === props.selectId);

            if (!state.reorder && item) {
                const expanded = SideDrawer.ensureSelectedIsVisibleStatic(item, state.expanded, state.listItems);
                newState.selected = item.id;
                if (expanded) {
                    newState.expanded = expanded;
                }
                changed = true;
                window.localStorage && window.localStorage.setItem('SideMenu.selected', item.id);
            }
        }

        if (changed) {
            return newState;
        }
        return null;
    }

    static getIsAllZeroInstancesStatic(listItems: ListElement[], instances: number[]): boolean {
        let isAllZeroInstances = !instances[0] && instances.length <= 1;

        if (isAllZeroInstances) {
            listItems.forEach(item => {
                if (item.type !== 'folder' && item.instance !== 0) {
                    isAllZeroInstances = false;
                }
            });
        }
        return isAllZeroInstances;
    }

    getIsAllZeroInstances(listItems?: ListElement[], instances?: number[]): boolean {
        listItems = listItems || this.state.listItems;
        instances = instances || this.state.instances;
        return SideDrawer.getIsAllZeroInstancesStatic(
            listItems || this.state.listItems,
            instances || this.state.instances,
        );
    }

    saveExpanded(expanded?: string[]): void {
        window.localStorage.setItem('SideMenu.expanded', JSON.stringify(expanded || this.state.expanded));
    }

    showError(errorText: string): void {
        this.setState({ errorText });
    }

    onToggle(id: string, e?: React.MouseEvent<any>): void {
        e?.stopPropagation();
        if (id === ROOT_ID) {
            return;
        }
        if (this.folding.has(id)) {
            return;
        }
        const pos = this.state.expanded.indexOf(id);
        if (pos !== -1 && !this.state.reorder) {
            // the rows of the folder shrink first, then the folder is closed
            this.collapse([id], this.getRows(`${id}.`));
            return;
        }
        const expanded = [...this.state.expanded];
        if (pos !== -1) {
            expanded.splice(pos, 1);
        } else {
            expanded.push(id);
            expanded.sort();
        }
        this.setState({ expanded });
        this.saveExpanded(expanded);
    }

    /**
     * Closes the folders. Their rows shrink to nothing first (if not too many), then they are removed.
     *
     * @param ids The folders to close
     * @param rows The rows that disappear with them
     */
    collapse(ids: string[], rows: HTMLElement[]): void {
        ids.forEach(id => this.folding.add(id));
        const animations = shrinkOut(rows.length <= MAX_ANIMATED_ROWS ? rows : [], 'y', () => {
            ids.forEach(id => this.folding.delete(id));
            const expanded = this.state.expanded.filter(id => !ids.includes(id));
            this.setState({ expanded }, () => animations.forEach(animation => animation.cancel()));
            this.saveExpanded(expanded);
        });
    }

    renderItemButtonsOnEnd(
        item: ListElement,
        children: ListElement[],
    ): (React.JSX.Element | null)[] | React.JSX.Element | null {
        if (this.state.reorder) {
            return null;
        }
        if (item.type !== 'folder') {
            // started or stopped, but not confirmed by the instance yet: the button shows already the new state
            const pending = this.props.pendingScripts?.[item.id];
            const running = pending ?? item.enabled;
            let color: string = running ? COLOR_RUN : COLOR_PAUSE;
            if (running && this.state.problems.includes(item.id)) {
                color = COLOR_PROBLEM;
            }

            return [
                <IconButton
                    onClick={e => {
                        e.stopPropagation();
                        this.props.onEnableDisable && this.props.onEnableDisable(item.id, !item.enabled);
                    }}
                    title={running ? I18n.t('Pause script') : I18n.t('Run script')}
                    disabled={this.props.debugMode}
                    key="startStop"
                    style={{
                        ...styles.iconButtons,
                        ...styles.colorFade,
                        ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                        color,
                    }}
                    size="medium"
                >
                    <IconPlayPause
                        running={running}
                        pending={pending !== undefined}
                    />
                </IconButton>,
                this.state.width > NARROW_WIDTH ? (
                    <IconButton
                        key="delete"
                        style={this.props.debugMode ? styles.iconButtonsDisabled : undefined}
                        title={I18n.t('Delete script')}
                        disabled={item.id === GLOBAL_ID || item.id === COMMON_ID || this.props.debugMode}
                        onClick={e => this.onDelete(item, e)}
                        size="medium"
                    >
                        <IconTrash open={this.state.deleting === item.id} />
                    </IconButton>
                ) : null,
                <IconButton
                    style={this.props.debugMode ? styles.iconButtonsDisabled : undefined}
                    disabled={this.props.debugMode}
                    key="openInEdit"
                    title={I18n.t('Edit script or just double click')}
                    onClick={e => this.onEdit(item, e)}
                    size="medium"
                >
                    <IconDoEdit />
                </IconButton>,
            ];
        }
        if (this.isFolderDeletable(item, children)) {
            return (
                <IconButton
                    style={this.props.debugMode ? styles.iconButtonsDisabled : undefined}
                    key="delete"
                    title={I18n.t('Delete folder')}
                    disabled={item.id === GLOBAL_ID || item.id === COMMON_ID || this.props.debugMode}
                    onClick={e => this.onDelete(item, e)}
                    size="medium"
                >
                    <IconTrash open={this.state.deleting === item.id} />
                </IconButton>
            );
        }
        return null;
    }

    /** Whether a folder row offers the delete button - only an empty folder of the user can be deleted */
    isFolderDeletable(item: ListElement, children: ListElement[]): boolean {
        return (
            this.state.width > NARROW_WIDTH &&
            item.id !== ROOT_ID &&
            item.id !== COMMON_ID &&
            item.id !== GLOBAL_ID &&
            !children?.length
        );
    }

    /**
     * How much room the buttons at the end of a row occupy.
     *
     * They are rendered as MUI's `secondaryAction`, which is positioned absolutely and therefore
     * takes no part in the layout of the row - whatever else is in the row has to leave the space
     * for it. The row reserves it as its own right padding, so the name may use everything that is
     * left. It used to be a fixed 185px subtracted from the name instead, which was more than the
     * buttons need and ignored the icon column, so a name was cut off although there was still
     * free space next to it.
     *
     * @param item The row
     * @param children Rows below it, which decide whether a folder may be deleted
     */
    getSecondaryActionWidth(item: ListElement, children: ListElement[]): number {
        if (this.state.reorder) {
            return 0;
        }

        let buttons: number;
        if (item.type === 'folder') {
            buttons = this.isFolderDeletable(item, children) ? BUTTON_WIDTH : 0;
        } else {
            // start/stop and edit, plus delete where the drawer is wide enough for it
            buttons = SMALL_BUTTON_WIDTH + BUTTON_WIDTH + (this.state.width > NARROW_WIDTH ? BUTTON_WIDTH : 0);
        }

        return buttons ? buttons + SECONDARY_ACTION_OFFSET : 0;
    }

    onDelete(item: string | ListElement | null, e?: React.MouseEvent): Promise<void> {
        e?.stopPropagation();
        return new Promise(resolve => {
            if (!item) {
                resolve();
                return;
            }
            if (typeof item !== 'object') {
                this.setState({ deleting: item }, () => resolve());
            } else {
                this.setState({ deleting: item.id }, () => resolve());
            }
        });
    }

    onEdit(item: ListElement, e?: React.MouseEvent): void {
        this.onClick(item, e);
        this.props.onEdit && this.props.onEdit(item.id);
    }

    // eslint-disable-next-line class-methods-use-this
    getTextStyle(): React.CSSProperties {
        return {
            // The row keeps the buttons free with its own right padding - see
            // `getSecondaryActionWidth()` - so the name may take everything that is left of it.
            // `minWidth` is what lets a flex item shrink below its content and turn into an ellipsis.
            flex: '1 1 auto',
            minWidth: 0,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            padding: `0 ${TEXT_GAP}px 0 0`,
        };
    }

    onClick(item: ListElement, e?: React.MouseEvent): void {
        e?.stopPropagation();
        if (!this.state.reorder && item) {
            const expanded = this.ensureSelectedIsVisible(item);
            const newState: Partial<SideDrawerState> = { selected: item.id };
            if (expanded) {
                newState.expanded = expanded;
            }
            this.setState(newState as SideDrawerState);
            window.localStorage && window.localStorage.setItem('SideMenu.selected', item.id);
        }
    }

    onDblClick(item: ListElement, e?: React.MouseEvent): void {
        e?.stopPropagation();
        if (this.state.reorder) {
            return;
        }
        if (item.type === 'folder') {
            this.onToggle(item.id);
        } else {
            this.onEdit(item);
        }
    }

    isFilteredOut(item: ListElement): boolean {
        if (item.filtered && !item.filteredPartly) {
            return true;
        }

        if (
            this.state.typeFilter &&
            item.type !== 'folder' &&
            item.type.toLowerCase() !== this.state.typeFilter.toLowerCase()
        ) {
            return true;
        }

        if (!this.state.expertMode && this.props.scripts[item.id]?.native?.protected) {
            return true;
        }

        if (
            this.state.statusFilter &&
            item.type !== 'folder' &&
            ((this.state.statusFilter === 'running' && !item.enabled) ||
                (this.state.statusFilter === 'paused' && item.enabled) ||
                (this.state.statusFilter === 'problems' && (!item.enabled || !this.state.problems.includes(item.id))))
        ) {
            return true;
        }

        return item.id === GLOBAL_ID && !this.state.expertMode;
    }

    /**
     * Returns true if an item would actually be rendered under the current filters.
     * For scripts: checks isFilteredOut directly.
     * For folders: checks recursively that at least one child has visible content.
     */
    hasVisibleContent(item: ListElement, items: ListElement[]): boolean {
        if (item.type !== 'folder') {
            return !this.isFilteredOut(item);
        }
        // A folder is visible only when at least one of its children is visible
        return items.some(i => i.parent === item.id && this.hasVisibleContent(i, items));
    }

    countDescendantScripts(item: ListElement, items: ListElement[]): number {
        let count = 0;
        const directChildren = items.filter(i => i.parent === item.id);
        for (const child of directChildren) {
            if (child.type === 'folder') {
                count += this.countDescendantScripts(child, items);
            } else {
                count++;
            }
        }
        return count;
    }

    countVisibleDescendantScripts(item: ListElement, items: ListElement[]): number {
        let count = 0;
        const directChildren = items.filter(i => i.parent === item.id);
        for (const child of directChildren) {
            if (child.type === 'folder') {
                count += this.countVisibleDescendantScripts(child, items);
            } else if (!this.isFilteredOut(child)) {
                count++;
            }
        }
        return count;
    }

    renderListItem(
        item: ListElement,
        children: ListElement[],
        childrenFiltered: ListElement[],
        totalDescendants: number = 0,
        visibleDescendants: number = 0,
    ): React.JSX.Element | null {
        if (item.id === ROOT_ID && !this.state.reorder) {
            return null;
        }

        const depthPx = (this.state.reorder ? item.depth : item.depth - 1) * LEVEL_PADDING;

        let title: string | React.JSX.Element[] = item.title;

        if (this.state.searchText) {
            const pos = title.toLowerCase().indexOf(this.state.searchText.toLowerCase());
            if (pos !== -1) {
                title = [
                    <span key="first">{title.substring(0, pos)}</span>,
                    <span
                        key="second"
                        style={{ color: 'orange' }}
                    >
                        {title.substring(pos, pos + this.state.searchText.length)}
                    </span>,
                    <span key="third">{title.substring(pos + this.state.searchText.length)}</span>,
                ];
            }
        }

        if (!this.state.isAllZeroInstances && item.type !== 'folder') {
            const instanceRunning = this.state.runningInstances[`system.adapter.javascript.${item.instance}`];
            title = [
                <span
                    key="instance"
                    title={`${I18n.t('Instance')} ${item.instance}${instanceRunning ? '' : ` (${I18n.t('not running')})`}`}
                    style={{
                        ...styles.instances,
                        color: instanceRunning ? COLOR_RUN : COLOR_PAUSE,
                    }}
                >
                    [{item.instance}]
                </span>,
                <span key="title">{title}</span>,
            ];
        }
        const reorder = this.state.reorder && !this.props.debugMode;

        const style: React.CSSProperties = {
            marginLeft: depthPx,
            cursor: item.type === 'folder' && reorder ? 'default' : 'inherit',
            width: `calc(100% - ${depthPx}px)`,
            // `styles.script` and `styles.folder` set "padding: 0", so this has to come after them -
            // it keeps the room the absolutely positioned buttons need
            paddingRight: this.getSecondaryActionWidth(item, children),
        };

        if (!reorder) {
            style.opacity = item.filteredPartly ? 0.5 : 1;
        }

        if (item.id === GLOBAL_ID && item.id !== this.state.selected) {
            style.color = '#00a200';
        }

        let isExpanded = item.id === ROOT_ID;
        if (!isExpanded && children) {
            isExpanded = this.state.expanded.includes(item.id);
        }

        let iconStyle;
        if (item.type === 'folder') {
            iconStyle = {
                ...styles.folderIcon,
                ...(reorder ? undefined : styles.folderIconNoReorder),
            };
        } else {
            iconStyle = { ...styles.scriptIcon };
        }
        if (item.id === GLOBAL_ID) {
            iconStyle.color = '#356956';
        } else if (item.id === COMMON_ID) {
            iconStyle.color = '#4899e1';
        }

        let childrenCount = null;
        if (item.type === 'folder' && totalDescendants > 0) {
            const isFiltered = !!(this.state.statusFilter || this.state.typeFilter);
            childrenCount = (
                <span style={styles.childrenCount}>
                    {isFiltered && visibleDescendants !== totalDescendants
                        ? `${visibleDescendants}(${totalDescendants})`
                        : totalDescendants}
                </span>
            );
        }

        const waiting = this.getWaitingScript(item);
        const pause = this.getPause(item);

        const combinedStyle = {
            ...(item.type === 'folder' ? styles.folder : styles.script),
            ...(reorder ? styles.reorder : undefined),
            ...(reorder && item.type !== 'folder' ? styles.scriptReorder : undefined),
            ...(reorder && item.type === 'folder' ? styles.folderReorder : undefined),
            ...style,
        };

        return (
            <ListItem
                key={item.id}
                data-id={item.id}
                style={combinedStyle}
                sx={item.id === this.state.selected && !reorder ? styles.selected : undefined}
                className={Utils.clsx(
                    reorder && item.type === 'folder' && 'folder-reorder',
                    reorder && item.type !== 'folder' && 'script-reorder',
                )}
                onClick={e => this.onClick(item, e)}
                onDoubleClick={e => this.onDblClick(item, e)}
                secondaryAction={this.renderItemButtonsOnEnd(item, children)}
            >
                {this.props.scripts[item.id]?.native?.protected ? (
                    <IconProtected style={{ color: 'orange', position: 'absolute', right: 5, width: 10, height: 10 }} />
                ) : null}
                <ListItemIcon style={styles.listItemIcon}>
                    {item.type === 'folder' ? (
                        <IconFolder
                            open={reorder || isExpanded}
                            fontSize={20}
                            style={iconStyle}
                            onClick={e => !reorder && this.onToggle(item.id, e)}
                        />
                    ) : (
                        <img
                            style={iconStyle}
                            alt={item.type}
                            src={images[item.type] || images.def}
                        />
                    )}
                </ListItemIcon>
                <ListItemText
                    sx={{
                        '& .MuiListItemText-primary':
                            item.id === this.state.selected && !reorder ? styles.selected : undefined,
                    }}
                    style={this.getTextStyle()}
                    primary={
                        <span style={{ display: 'flex', alignItems: 'center' }}>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</span>
                            {childrenCount}
                            {pause ? (
                                <span
                                    title={describePause(pause, Date.now(), (text, ...args) => I18n.t(text, ...args))}
                                    style={{ display: 'flex' }}
                                >
                                    <IconPaused
                                        style={{
                                            width: 16,
                                            height: 16,
                                            color: pause.timedOut ? COLOR_PROBLEM : undefined,
                                        }}
                                    />
                                </span>
                            ) : null}
                            {waiting ? (
                                <span
                                    title={describeWaiting(waiting, (text, ...args) => I18n.t(text, ...args))}
                                    style={{ display: 'flex' }}
                                >
                                    <IconWaiting
                                        style={{
                                            width: 16,
                                            height: 16,
                                            color: waiting.timedOut ? COLOR_PROBLEM : undefined,
                                        }}
                                    />
                                </span>
                            ) : null}
                        </span>
                    }
                />
            </ListItem>
        );
    }

    onDragFinish(oldId: string, target: string): undefined {
        let newId = `${target}.${oldId.split('.').pop()}`;
        if (newId !== oldId) {
            // If target yet exists => add Copy to
            if (this.state.listItems.find(item => item.id === newId)) {
                newId += `_${I18n.t('copy')}`;
            }

            this.props.onRename && this.props.onRename(oldId, newId);
        }
        return undefined;
    }

    renderOneItem(items: ListElement[], item: ListElement /* , dragging */): (React.JSX.Element | null)[] | null {
        const childrenFiltered: ListElement[] =
            this.state.statusFilter || this.state.typeFilter
                ? items.filter(i => i.parent === item.id && this.hasVisibleContent(i, items))
                : [];

        const children: ListElement[] = items.filter(i => i.parent === item.id);

        if (this.isFilteredOut(item)) {
            return null;
        }

        if (item.type === 'folder' && (this.state.statusFilter || this.state.typeFilter) && !childrenFiltered.length) {
            return null;
        }
        const reorder = this.state.reorder && !this.props.debugMode;

        const totalDescendants = item.type === 'folder' ? this.countDescendantScripts(item, items) : 0;
        const visibleDescendants =
            item.type === 'folder' && (this.state.statusFilter || this.state.typeFilter)
                ? this.countVisibleDescendantScripts(item, items)
                : totalDescendants;

        const element = this.renderListItem(item, children, childrenFiltered, totalDescendants, visibleDescendants);
        const result: (React.JSX.Element | null)[] = [];
        let reactChildren: React.JSX.Element[] | undefined;
        if (children && (reorder || this.state.expanded.includes(item.id) || item.id === ROOT_ID)) {
            // Flatten the recursively returned arrays into a single list of keyed elements,
            // so React doesn't warn about missing "key" props on the nested arrays.
            reactChildren = children
                .map(it => this.renderOneItem(items, it))
                .reduce<React.JSX.Element[]>(
                    (acc, cur) => (cur ? acc.concat(cur.filter((e): e is React.JSX.Element => !!e)) : acc),
                    [],
                );
        }

        if (reorder) {
            if (item.type === 'folder') {
                result.push(
                    <Droppable
                        key={`droppable_${item.id}`}
                        onDrop={e => this.onDragFinish(e.name, item.id)}
                        folderName={item.id}
                    >
                        <Draggable
                            key={`draggable_${item.id}`}
                            name={item.id}
                        >
                            {element}
                        </Draggable>
                        <div>{reactChildren || null}</div>
                    </Droppable>,
                );
            } else {
                result.push(
                    <Draggable
                        key={`draggable_${item.id}`}
                        name={item.id}
                    >
                        {element}
                        {reactChildren || null}
                    </Draggable>,
                );
            }
        } else {
            result.push(element);
            reactChildren?.forEach(e => result.push(e));
        }

        return result;
    }

    renderAllItems(items: ListElement[]): React.JSX.Element {
        const result = items
            .filter(item => !item.parent)
            .map(item => this.renderOneItem(items, item))
            .reduce<React.JSX.Element[]>(
                (acc, cur) => (cur ? acc.concat(cur.filter((e): e is React.JSX.Element => !!e)) : acc),
                [],
            );

        return (
            <List
                dense
                disablePadding
                sx={styles.mainList}
                ref={this.listRef}
            >
                {result}
            </List>
        );
    }

    onAddNew(e?: React.MouseEvent<any>): void {
        e?.stopPropagation();
        let item = this.state.listItems.find(i => i.id === this.state.selected);
        let parent = ROOT_ID;
        while (item && item.type !== 'folder') {
            item = this.state.listItems[item.parentIndex];
        }
        if (item) {
            parent = item.id;
        }

        this.parent = parent;
        this.setState({ choosingType: true });
    }

    onCopy(e: React.MouseEvent<any>, id: string | null): void {
        e?.stopPropagation();
        let item = this.state.listItems.find(i => i.id === id);
        let parent = ROOT_ID;
        while (item && item.type !== 'folder') {
            item = this.state.listItems[item.parentIndex];
        }
        if (item) {
            parent = item.id;
        }

        this.parent = parent;
        this.setState({ copingScript: id || '' });
    }

    onAddNewFolder(e?: React.MouseEvent<any>): void {
        e?.stopPropagation();
        let item = this.state.listItems.find(i => i.id === this.state.selected);
        let parent = ROOT_ID;
        while (item && item.type !== 'folder') {
            item = this.state.listItems[item.parentIndex];
        }
        if (item) {
            parent = item.id;
        }

        this.parent = parent;
        this.setState({ creatingFolder: true });
    }

    onRename(e: React.MouseEvent): void {
        e?.stopPropagation();
        this.setState({ renaming: this.state.selected });
    }

    getUniqueName(copyId?: string): string {
        let i = 1;
        let word = `${I18n.t('Script')} `;
        if (copyId) {
            const name = getObjectName(copyId, this.props.scripts[copyId]);
            const m = name.match(/\d+$/);
            if (m) {
                word = name.replace(/\d+$/, '');
                i = parseInt(m[0], 10) + 1;
            } else {
                word = name;
            }
        }

        while (this.state.listItems.find(it => it.id === `${this.parent}.${word.replace(/\.\s/g, '_')}${i}`)) {
            i++;
        }

        return word + i;
    }

    getUniqueFolderName(): string {
        let i = 1;
        while (this.state.listItems.find(it => it.id === `${this.parent}.${I18n.t('Folder')}_${i}`)) {
            i++;
        }
        return `${I18n.t('Folder')} ${i}`;
    }

    onCloseMenu(cb: () => void): void {
        this.setState({ menuOpened: false, menuAnchorEl: null, menuAnchorFilterEl: null }, cb);
    }

    /*
    getFilterBadge() {
        return [
            this.state.statusFilter === true && <IconPlay style={{ ...styles.filterIcon, color: COLOR_RUN }} />,
            this.state.statusFilter === false && <IconPause style={{ ...styles.filterIcon, color: COLOR_PAUSE }} />,
            this.state.typeFilter === 'Blockly' && 'Bl',
            this.state.typeFilter === 'Javascript/js' && 'JS',
            this.state.typeFilter === 'TypeScript/ts' && 'TS',
        ];
    }
    */

    getMainMenu(children: ListElement[] | undefined, selectedItem: ListElement | undefined): React.JSX.Element {
        // any protected is not saved
        const disableExpertModeNotActive =
            this.state.expertMode &&
            !!Object.keys(this.props.changedScripts).find(
                id => this.props.changedScripts[id] && this.props.scripts[id]?.native?.protected,
            );

        return (
            <Menu
                key="menu"
                id="long-menu"
                anchorEl={this.state.menuAnchorEl}
                open={this.state.menuOpened}
                onClose={() => this.setState({ menuOpened: false, menuAnchorEl: null })}
                slotProps={{
                    paper: {
                        style: {
                            maxHeight: MENU_ITEM_HEIGHT * 7.5,
                            // width: 200,
                        },
                    },
                }}
            >
                {this.state.width <= NARROW_WIDTH ? (
                    <MenuItem
                        key="delete"
                        disabled={
                            this.props.debugMode ||
                            !this.state.selected ||
                            this.state.selected === GLOBAL_ID ||
                            this.state.selected === COMMON_ID ||
                            !!children?.length
                        }
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            if (this.state.listItems.find(item => item.parent === this.state.selected)) {
                                this.showError(I18n.t('Cannot delete non empty item!'));
                                return;
                            }

                            this.setState({ menuOpened: false, menuAnchorEl: null }, () =>
                                this.onDelete(this.state.selected).then(() => {}),
                            );
                        }}
                    >
                        <IconTrash style={{ ...styles.iconDropdownMenu, color: 'red' }} />
                        {I18n.t('Delete')}
                    </MenuItem>
                ) : null}
                <MenuItem
                    key="expertMode"
                    disabled={this.props.debugMode || disableExpertModeNotActive}
                    selected={this.state.expertMode}
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.onCloseMenu(
                            () =>
                                this.props.onExpertModeChange && this.props.onExpertModeChange(!this.state.expertMode),
                        );
                    }}
                >
                    <IconExpertMode
                        active={this.state.expertMode}
                        style={{
                            ...styles.iconDropdownMenu,
                            ...styles.colorFade,
                            color: this.state.expertMode ? 'orange' : 'inherit',
                        }}
                    />
                    {I18n.t('Expert mode')}
                </MenuItem>
                <MenuItem
                    key="runStatistics"
                    onClick={event => {
                        event.stopPropagation();
                        event.preventDefault();
                        this.onCloseMenu(() => this.setState({ showRunStatistics: true }));
                    }}
                >
                    <IconStatistics style={styles.iconDropdownMenu} />
                    {I18n.t('stat_title')}
                </MenuItem>
                {this.props.onExport && (
                    <MenuItem
                        key="exportAll"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.onCloseMenu(() => this.setState({ showExportDialog: true }));
                        }}
                    >
                        <IconExport style={styles.iconDropdownMenuFa} />
                        {I18n.t('Export all scripts')}
                    </MenuItem>
                )}
                {this.props.onImport && (
                    <MenuItem
                        disabled={this.props.debugMode}
                        key="import"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.onCloseMenu(() => this.props.onImport!());
                        }}
                    >
                        <IconImport style={styles.iconDropdownMenuFa} />
                        {I18n.t('Import scripts')}
                    </MenuItem>
                )}
                {this.props.onThemeChange && (
                    <MenuItem
                        key="dark"
                        onClick={() =>
                            this.onCloseMenu(() => {
                                if (this.props.onThemeChange) {
                                    this.props.onThemeChange(Utils.toggleTheme(this.state.themeName));
                                }
                            })
                        }
                    >
                        <IconDark style={styles.iconDropdownMenu} />
                        {I18n.t('Change theme (actual "%s")', this.state.themeName)}
                    </MenuItem>
                )}
                {this.props.onAddNew && (
                    <MenuItem
                        key="copy"
                        disabled={!this.state.selected || !selectedItem || selectedItem.type === 'folder'}
                        onClick={event => {
                            const selected = this.state.selected;
                            this.onCloseMenu(() => this.onCopy(event, selected));
                        }}
                    >
                        <IconCopy style={styles.iconDropdownMenu} />
                        {I18n.t('Copy script')}
                    </MenuItem>
                )}
                {this.state.expertMode && (
                    <MenuItem
                        disabled={this.props.debugMode}
                        key="debugInstance"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.onCloseMenu(() => this.setState({ showAdapterDebug: true }));
                        }}
                    >
                        <IconDebug style={styles.iconDropdownMenu} />
                        {I18n.t('Debug instance')}
                    </MenuItem>
                )}
                {this.state.selected &&
                this.props.password &&
                this.props.scripts[this.state.selected].type === 'script' ? (
                    <MenuItem
                        disabled={this.props.debugMode || this.props.changedScripts[this.state.selected]}
                        key="encrypt"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.onCloseMenu(async (): Promise<void> => {
                                const obj = await this.props.socket.getObject(this.state.selected!);
                                if (obj) {
                                    if (obj.native?.protected) {
                                        // unprotect
                                        delete obj.native.protected;
                                        obj.common.source = decryptText(this.props.password, obj.common.source || '');
                                    } else {
                                        // protect
                                        obj.native ||= {};
                                        obj.native.protected = true;
                                        obj.common.source = encryptText(this.props.password, obj.common.source || '');
                                    }
                                    await this.props.socket.setObject(obj._id, obj);
                                }
                            });
                        }}
                    >
                        <IconProtected
                            style={{
                                ...styles.iconDropdownMenu,
                                color: 'orange',
                            }}
                        />
                        {!this.props.scripts[this.state.selected]?.native?.protected ? (
                            I18n.t('Protect script')
                        ) : (
                            <span
                                style={{
                                    color: this.props.scripts[this.state.selected]?.native?.protected
                                        ? 'orange'
                                        : undefined,
                                }}
                            >
                                {I18n.t('Unprotect script')}
                            </span>
                        )}
                    </MenuItem>
                ) : null}
            </Menu>
        );
    }

    // render menu and toolbar
    getToolbarButtons(): React.JSX.Element[] {
        const result: React.JSX.Element[] = [];
        const reorder = this.state.reorder && !this.props.debugMode;
        if (this.state.searchMode && !this.props.debugMode) {
            result.push(
                <Input
                    key="searchInput"
                    value={this.state.searchText}
                    style={styles.toolbarSearch}
                    ref={this.inputRef}
                    autoFocus
                    placeholder={I18n.t('Search...')}
                    onChange={e => {
                        this.setState({ searchText: e.target.value });
                        this.filterTimer && clearTimeout(this.filterTimer);
                        this.filterTimer = setTimeout(() => {
                            this.filterTimer = null;
                            this.filterList(true);
                            this.props.onSearch && this.props.onSearch(this.state.searchText);
                        }, 400);
                    }}
                />,
            );

            result.push(
                <IconButton
                    key="disableSearch"
                    sx={styles.toolbarButtons}
                    style={{ float: 'right' }}
                    title={I18n.t('End search mode')}
                    onClick={e => {
                        e.stopPropagation();
                        this.filterList(false, () => this.props.onSearch && this.props.onSearch(this.state.searchText));
                    }}
                    size="medium"
                >
                    <IconClose />
                </IconButton>,
            );

            this.state.searchText &&
                result.push(
                    <IconButton
                        key="cleanSearch"
                        title={I18n.t('Clear search input')}
                        sx={styles.toolbarButtons}
                        style={{ marginTop: 7, float: 'right' }}
                        onClick={e => {
                            e.stopPropagation();
                            this.setState({ searchText: '' }, () => {
                                this.filterList(true);
                                this.props.onSearch && this.props.onSearch(this.state.searchText);
                            });
                        }}
                        size="medium"
                    >
                        <IconClear fontSize="small" />
                    </IconButton>,
                );
        } else {
            if (!reorder) {
                // Open Menu
                result.push(
                    <IconButton
                        key="menuButton"
                        aria-label="More"
                        aria-owns={this.state.menuOpened ? 'long-menu' : undefined}
                        title={I18n.t('Menu')}
                        aria-haspopup="true"
                        onClick={event => {
                            event.stopPropagation();
                            event.preventDefault();
                            this.setState({ menuOpened: true, menuAnchorEl: event.currentTarget });
                        }}
                        size="medium"
                    >
                        {/*<Badge style={styles.margin} badgeContent={this.getFilterBadge()}>*/}
                        <IconMore />
                        {/*</Badge>*/}
                    </IconButton>,
                );

                const selectedItem: ListElement | undefined = this.state.listItems.find(
                    it => it.id === this.state.selected,
                );
                let children: ListElement[] | undefined;
                if (selectedItem && this.state.width <= NARROW_WIDTH && selectedItem.type === 'folder') {
                    children = this.state.listItems.filter(i => i.parent === this.state.selected);
                }

                // Menu
                result.push(this.getMainMenu(children, selectedItem));

                // New Script
                result.push(
                    <IconButton
                        disabled={this.props.debugMode}
                        key="new-script"
                        title={I18n.t('Create new script')}
                        sx={{
                            ...styles.toolbarButtons,
                            ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                        }}
                        style={{ color: reorder ? 'red' : 'inherit' }}
                        onClick={e => this.onAddNew(e)}
                        size="medium"
                    >
                        <IconAdd />
                    </IconButton>,
                );

                // New Folder
                result.push(
                    <IconButton
                        disabled={this.props.debugMode}
                        key="new-folder"
                        title={I18n.t('Create new folder')}
                        sx={{
                            ...styles.toolbarButtons,
                            ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                        }}
                        style={{ color: reorder ? 'red' : 'inherit' }}
                        onClick={e => this.onAddNewFolder(e)}
                        size="medium"
                    >
                        <IconAddFolder />
                    </IconButton>,
                );
            }

            // Search
            result.push(
                <IconButton
                    key="search"
                    disabled={reorder || this.props.debugMode}
                    sx={{
                        ...styles.toolbarButtons,
                        ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                    }}
                    title={I18n.t('Search in scripts')}
                    style={{ float: 'right', opacity: this.props.debugMode ? 0.5 : reorder ? 0 : 1 }}
                    onClick={e => {
                        e.stopPropagation();
                        this.setState({ searchMode: true });
                    }}
                    size="medium"
                >
                    <IconFind />
                </IconButton>,
            );

            // Reorder button
            result.push(
                <IconButton
                    disabled={this.props.debugMode}
                    key="reorder"
                    title={I18n.t('Reorder scripts in folders')}
                    sx={{
                        ...styles.toolbarButtons,
                        ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                    }}
                    style={{ color: reorder ? 'red' : 'inherit', float: 'right' }}
                    onClick={e => {
                        e.stopPropagation();
                        this.setState({ reorder: !this.state.reorder });
                    }}
                    size="medium"
                >
                    <IconReorder />
                </IconButton>,
            );

            if (
                !reorder &&
                this.state.selected &&
                this.state.selected !== GLOBAL_ID &&
                this.state.selected !== COMMON_ID
            ) {
                // Rename
                result.push(
                    <IconButton
                        sx={{
                            ...styles.toolbarButtons,
                            ...(this.props.debugMode ? styles.iconButtonsDisabled : undefined),
                        }}
                        disabled={this.props.debugMode}
                        title={I18n.t('Rename')}
                        key="rename"
                        onClick={e => this.onRename(e)}
                        size="medium"
                    >
                        <IconEdit />
                    </IconButton>,
                );

                // const selectedItem = this.state.listItems.find(i => i.id === this.state.selected);
                // if (selectedItem && selectedItem.type !== 'folder') {
                //     // Restart
                //     result.push((<IconButton sx={styles.toolbarButtons}
                //          key="restart"
                //          onClick={e => {
                //              e.stopPropagation();
                //              this.props.onEnableDisable && this.props.onEnableDisable();
                //          }}
                //     ><IconRestart/></IconButton>));
                // }
            }
            result.push(
                <span
                    key="version"
                    style={{ opacity: 0.5, fontSize: 10 }}
                >
                    v{this.props.version}
                </span>,
            );
        }
        return result;
    }

    getFolders(): { id: string; name: string }[] {
        const folders: { id: string; name: string }[] = [{ id: ROOT_ID, name: I18n.t('Root folder') }];
        this.state.listItems.forEach(item => {
            if (item.type === 'folder' && item.id !== ROOT_ID) {
                // root has been added above
                if (!item.id.startsWith(GLOBAL_ID) || this.state.expertMode) {
                    folders.push({ id: item.id, name: item.title });
                }
            }
        });
        return folders;
    }

    onCollapseAll(): void {
        // all rows below the first level disappear
        const nested = new Set(this.state.listItems.filter(item => item.parent !== ROOT_ID).map(item => item.id));
        this.collapse(
            [...this.state.expanded],
            this.state.reorder ? [] : this.getRows().filter(row => nested.has(row.dataset.id!)),
        );
    }

    onExpandAll(): void {
        const expanded: string[] = [];
        this.state.listItems.forEach(
            item => this.state.listItems.find(it => it.parent === item.id) && expanded.push(item.id),
        );
        this.setState({ expanded });
        this.saveExpanded(expanded);
    }

    getBottomButtons(): React.JSX.Element[] | null {
        if (this.state.reorder || this.props.debugMode) {
            return null;
        }
        return [
            <Box
                key="filterByRunning"
                sx={styles.footerButtons}
                title={I18n.t('Show only running scripts')}
                onClick={event => {
                    event.stopPropagation();
                    event.preventDefault();
                    const statusFilter = this.state.statusFilter === 'running' ? '' : 'running';
                    window.localStorage && window.localStorage.setItem('SideMenu.statusFilter', statusFilter);
                    this.setState({ statusFilter });
                }}
            >
                <IconPause
                    style={{
                        color: COLOR_RUN,
                        opacity: this.state.statusFilter === 'running' ? 1 : 0.3,
                        background: this.state.statusFilter === 'running' ? 'gray' : 'inherit',
                    }}
                />
            </Box>,
            <Box
                key="filterByPaused"
                sx={styles.footerButtons}
                title={I18n.t('Show only paused scripts')}
                onClick={() => {
                    const statusFilter = this.state.statusFilter === 'paused' ? '' : 'paused';
                    window.localStorage && window.localStorage.setItem('SideMenu.statusFilter', statusFilter);
                    this.setState({ statusFilter });
                }}
            >
                <IconPlay
                    style={{
                        color: COLOR_PAUSE,
                        opacity: this.state.statusFilter === 'paused' ? 1 : 0.3,
                        background: this.state.statusFilter === 'paused' ? 'gray' : 'inherit',
                    }}
                />
            </Box>,
            <Box
                sx={styles.footerButtons}
                style={{ marginRight: 16 }}
                key="filterByProblem"
                title={I18n.t('Show only scripts with problems')}
                onClick={() => {
                    const statusFilter = this.state.statusFilter === 'problems' ? '' : 'problems';
                    window.localStorage && window.localStorage.setItem('SideMenu.statusFilter', statusFilter);
                    this.setState({ statusFilter });
                }}
            >
                <IconPause
                    style={{
                        color: COLOR_PROBLEM,
                        opacity: this.state.statusFilter === 'problems' ? 1 : 0.3,
                        background: this.state.statusFilter === 'problems' ? 'gray' : 'inherit',
                    }}
                />
            </Box>,
            <Box
                sx={styles.footerButtons}
                key="filterBlockly"
            >
                <img
                    alt="Blockly"
                    style={{
                        opacity: this.state.typeFilter === 'Blockly' ? 1 : 0.3,
                        background: this.state.typeFilter === 'Blockly' ? 'gray' : 'inherit',
                    }}
                    src={images.Blockly || images.def}
                    onClick={() => {
                        const typeFilter = this.state.typeFilter === 'Blockly' ? '' : 'Blockly';
                        window.localStorage && window.localStorage.setItem('SideMenu.typeFilter', typeFilter);
                        this.setState({ typeFilter });
                    }}
                />
            </Box>,
            <Box
                key="filterJS"
                sx={styles.footerButtons}
            >
                <img
                    alt="Javascript"
                    style={{
                        opacity: this.state.typeFilter === 'Javascript/js' ? 1 : 0.3,
                        background: this.state.typeFilter === 'Javascript/js' ? 'gray' : 'inherit',
                    }}
                    src={images['Javascript/js'] || images.def}
                    onClick={() => {
                        const typeFilter = this.state.typeFilter === 'Javascript/js' ? '' : 'Javascript/js';
                        window.localStorage && window.localStorage.setItem('SideMenu.typeFilter', typeFilter);
                        this.setState({ typeFilter });
                    }}
                />
            </Box>,
            <Box
                key="filterTS"
                sx={styles.footerButtons}
            >
                <img
                    alt="TypeScript"
                    style={{
                        opacity: this.state.typeFilter === 'TypeScript/ts' ? 1 : 0.3,
                        background: this.state.typeFilter === 'TypeScript/ts' ? 'gray' : 'inherit',
                    }}
                    src={images['TypeScript/ts'] || images.def}
                    onClick={() => {
                        const typeFilter = this.state.typeFilter === 'TypeScript/ts' ? '' : 'TypeScript/ts';
                        window.localStorage && window.localStorage.setItem('SideMenu.typeFilter', typeFilter);
                        this.setState({ typeFilter });
                    }}
                />
            </Box>,
            <Box
                key="filterRules"
                sx={styles.footerButtons}
            >
                <img
                    alt="Rules"
                    style={{
                        opacity: this.state.typeFilter === 'Rules' ? 1 : 0.3,
                        background: this.state.typeFilter === 'Rules' ? 'gray' : 'inherit',
                    }}
                    src={images.Rules || images.def}
                    onClick={() => {
                        const typeFilter = this.state.typeFilter === 'Rules' ? '' : 'Rules';
                        window.localStorage && window.localStorage.setItem('SideMenu.typeFilter', typeFilter);
                        this.setState({ typeFilter });
                    }}
                />
            </Box>,
            <Box
                key="filterFbd"
                sx={styles.footerButtons}
            >
                <img
                    alt="FBD"
                    style={{
                        opacity: this.state.typeFilter === 'FBD' ? 1 : 0.3,
                        background: this.state.typeFilter === 'FBD' ? 'gray' : 'inherit',
                    }}
                    src={images.FBD}
                    onClick={() => {
                        const typeFilter = this.state.typeFilter === 'FBD' ? '' : 'FBD';
                        window.localStorage && window.localStorage.setItem('SideMenu.typeFilter', typeFilter);
                        this.setState({ typeFilter });
                    }}
                />
            </Box>,
            <div
                key="padding"
                style={{ flexGrow: 1 }}
            />,
            <Box
                key="expandAll"
                sx={styles.footerButtons}
                onClick={() => this.onExpandAll()}
                title={I18n.t('Expand all')}
            >
                <IconExpandAll style={styles.footerButtonsRight} />
            </Box>,
            this.state.expanded.length ? (
                <Box
                    key="collapseAll"
                    sx={styles.footerButtons}
                    onClick={() => this.onCollapseAll()}
                    title={I18n.t('Collapse all')}
                >
                    <IconCollapseAll style={styles.footerButtonsRight} />
                </Box>
            ) : (
                <div style={{ height: 22, width: 24 }} />
            ),
        ];
    }

    getAdapterDebugDialog(): React.JSX.Element | null {
        if (this.state.showAdapterDebug) {
            return (
                <DialogAdapterDebug
                    key="debug"
                    socket={this.props.socket}
                    onClose={() => this.setState({ showAdapterDebug: false })}
                    onDebug={(instance, adapter) =>
                        this.setState({ showAdapterDebug: false }, () =>
                            this.props.onDebugInstance({ instance, adapter }),
                        )
                    }
                />
            );
        }
        return null;
    }

    render(): (React.JSX.Element | null)[] {
        const renamingItem: ListElement | undefined = this.state.renaming
            ? this.state.listItems.find(i => i.id === this.state.renaming)
            : undefined;
        const copingItem: ioBroker.ScriptObject | undefined =
            this.state.copingScript && this.props.scripts[this.state.copingScript].type === 'script'
                ? (this.props.scripts[this.state.copingScript] as ioBroker.ScriptObject)
                : undefined;

        return [
            <Drawer
                key="drawer"
                variant="permanent"
                style={styles.menu}
                sx={{ '& .MuiDrawer-paper': styles.drawerPaper }}
                anchor="left"
                onClick={() => this.onClick({ id: '' } as ListElement)}
            >
                <Box sx={styles.toolbar}>{this.getToolbarButtons()}</Box>

                <Divider />

                <DragDropContext backend={HTML5Backend}>
                    <div style={styles.innerMenu}>{this.renderAllItems(this.state.listItems)}</div>
                </DragDropContext>

                <Divider />

                <div style={styles.footer}>{this.getBottomButtons()}</div>
            </Drawer>,

            renamingItem ? (
                <DialogRename
                    key="dialog-rename"
                    name={renamingItem.title}
                    id={this.state.renaming || ''}
                    folder={renamingItem.type === 'folder'}
                    instance={(renamingItem as ListElementScript).instance}
                    instances={this.props.instances}
                    instanceHosts={this.props.instanceHosts}
                    onClose={() => this.setState({ renaming: null })}
                    onRename={(oldId, newId, newName, newInstance) =>
                        this.props.onRename && this.props.onRename(oldId, newId, newName, newInstance)
                    }
                />
            ) : null,

            this.state.deleting ? (
                <DialogDelete
                    key="dialog-delete"
                    name={(this.state.listItems.find(i => i.id === this.state.deleting) as ListElement).title}
                    id={this.state.deleting}
                    onClose={() => this.setState({ deleting: null })}
                    onDelete={id => this.props.onDelete && this.props.onDelete(id)}
                />
            ) : null,

            this.state.choosingType ? (
                <DialogAddNewScript
                    key="dialog-script-type"
                    onRecipes={
                        this.props.onRecipes
                            ? () => {
                                  this.setState({ choosingType: false });
                                  this.props.onRecipes!();
                              }
                            : undefined
                    }
                    onClose={type => {
                        const newState: Partial<SideDrawerState> = { choosingType: false };
                        if (type) {
                            newState.creatingScript = type;
                        }
                        this.setState(newState as SideDrawerState);
                    }}
                />
            ) : null,

            this.state.creatingScript ? (
                <DialogNew
                    key="dialog-new-script"
                    onClose={() => this.setState({ creatingScript: null })}
                    title={I18n.t('Create new script')}
                    name={this.getUniqueName()}
                    parents={this.getFolders()}
                    folder={false}
                    existingItems={this.state.listItems.map(item => item.id)}
                    instance={this.props.instances[0] || 0}
                    instances={this.props.instances}
                    type={this.state.creatingScript}
                    parent={this.parent as string}
                    onAdd={(id, name, instance, type) =>
                        this.props.onAddNew && this.props.onAddNew(id, name, false, instance, type)
                    }
                />
            ) : null,

            this.state.copingScript ? (
                <DialogNew
                    key="dialog-copy-script"
                    onClose={() => this.setState({ copingScript: '' })}
                    title={I18n.t('Copy script')}
                    name={this.getUniqueName(this.state.copingScript)}
                    parents={this.getFolders()}
                    folder={false}
                    instance={parseInt(copingItem?.common?.engine?.split('.').pop() as string, 10) || 0}
                    instances={this.props.instances}
                    type={(copingItem?.common?.engineType as ScriptType) || 'Javascript/js'}
                    parent={this.parent as string}
                    onAdd={(id, name, instance, type) => {
                        const copingItem: ioBroker.ScriptObject | undefined =
                            this.state.copingScript && this.props.scripts[this.state.copingScript].type === 'script'
                                ? (this.props.scripts[this.state.copingScript] as ioBroker.ScriptObject)
                                : undefined;
                        if (copingItem?.common) {
                            // disable script by coping
                            copingItem.common.enabled = false;
                        }
                        this.props.onAddNew &&
                            this.props.onAddNew(
                                id,
                                name,
                                false,
                                instance,
                                type,
                                copingItem?.common?.source,
                                getStartCondition(copingItem?.common),
                            );
                    }}
                />
            ) : null,

            this.state.creatingFolder ? (
                <DialogNew
                    key="dialog-new-folder"
                    onClose={() => this.setState({ creatingFolder: false })}
                    title={I18n.t('Create new folder')}
                    parents={this.getFolders()}
                    name={this.getUniqueFolderName()}
                    parent={this.parent as string}
                    onAdd={(id, name) => this.props.onAddNew && this.props.onAddNew(id, name, true)}
                />
            ) : null,

            this.state.errorText ? (
                <DialogError
                    key="error"
                    onClose={() => this.setState({ errorText: '' })}
                    text={this.state.errorText}
                />
            ) : null,

            this.getAdapterDebugDialog(),

            this.state.showRunStatistics ? (
                <DialogRunStatistics
                    key="run-statistics"
                    socket={this.props.socket}
                    instances={this.props.instances}
                    scripts={this.props.scripts}
                    onEdit={this.props.onEdit}
                    onClose={() => this.setState({ showRunStatistics: false })}
                />
            ) : null,

            this.state.showExportDialog ? (
                <Dialog
                    key="dialog-export-format"
                    open
                    onClose={() => this.setState({ showExportDialog: false })}
                >
                    <DialogTitle>{I18n.t('Export all scripts')}</DialogTitle>
                    <DialogActions>
                        <Button
                            variant="contained"
                            onClick={() => {
                                this.setState({ showExportDialog: false });
                                this.props.onExport!(true);
                            }}
                            color="primary"
                        >
                            {I18n.t('as JSON')}
                        </Button>
                        <Button
                            variant="contained"
                            onClick={() => {
                                this.setState({ showExportDialog: false });
                                this.props.onExport!(false);
                            }}
                            color="grey"
                        >
                            {I18n.t('as plain text')}
                        </Button>
                        <Button
                            variant="contained"
                            onClick={() => this.setState({ showExportDialog: false })}
                            color="primary"
                        >
                            {I18n.t('Cancel')}
                        </Button>
                    </DialogActions>
                </Dialog>
            ) : null,
        ];
    }
}
