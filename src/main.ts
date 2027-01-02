/*
 * Javascript adapter
 *
 * The MIT License (MIT)
 *
 * Copyright (c) 2014-2026 bluefox <dogafox@gmail.com>,
 *
 * Copyright (c) 2014      hobbyquaker
 */

import { Script, type ScriptOptions } from 'node:vm';
import { readFileSync, existsSync, statSync, writeFileSync, type Stats } from 'node:fs';
import { join, sep, normalize } from 'node:path';
import { fork, type ForkOptions } from 'node:child_process';
import { setTypeScriptResolveOptions } from 'virtual-tsc';
import { isDeepStrictEqual } from 'node:util';
import prettier from 'prettier';

import * as dgram from 'node:dgram';
import * as crypto from 'node:crypto';
import * as dns from 'node:dns';
import * as events from 'node:events';
import * as http from 'node:http';
import * as https from 'node:https';
import * as http2 from 'node:http2';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import * as util from 'node:util';
import * as child_process from 'node:child_process';
import * as stream from 'node:stream';
import * as zlib from 'node:zlib';

// @ts-expect-error no types available
import * as suncalc from 'suncalc2';
import * as axios from 'axios';
// @ts-expect-error no types available
import * as wake_on_lan from 'wake_on_lan';
import * as nodeSchedule from 'node-schedule';

import {
    getAbsoluteDefaultDataDir,
    getAbsoluteInstanceDataDir,
    Adapter,
    EXIT_CODES,
    type AdapterOptions,
} from '@iobroker/adapter-core';
import type SentryPlugin from '@iobroker/plugin-sentry';
import type { GetTimesResult } from 'suncalc';
import type { CompileResult } from 'virtual-tsc/build/util';
import { LazyTsServer } from './lib/lazyTsServer';

import { Mirror, mirrorInstanceNumber } from './lib/mirror';
import ProtectFs from './lib/protectFs';
import { setLanguage, getLanguage } from './lib/words';
import { sandBox, removeFromDispatchIndex } from './lib/sandbox';
import {
    DEFAULT_START_TIMEOUT,
    describeMissing,
    isInstanceCondition,
    normalizeReadyOptions,
    ReadinessWatcher,
    type MissingCondition,
    type ReadinessCallbacks,
    type ReadinessHost,
    type StartCondition,
} from './lib/readiness';
import { ScriptPauses, type PauseResult } from './lib/scriptPauses';
import { requestModuleNameByUrl } from './lib/nodeModulesManagement';
import { SecretsManager, isSecretId } from './lib/secrets';
import type { FbDebugCommand, FbDebugStatus } from './lib/fb/types';
import { AiBackend } from '@iobroker/ai-core';
import { JS_AI_ALIASES, jsActiveAiSettings, jsAiSettings } from './lib/ai';
import { COMMANDS, HELP } from './lib/help';
import { checkJavaScript, placeInSource, type ScriptProblem } from './lib/checkScript';
import {
    addVersion,
    describeSource,
    indexPath,
    isWorthStoring,
    parseIndex,
    resolveHistoryVersions,
    versionPath,
    fileToString,
    decodeFolderName,
    formatBytes,
    sumIndex,
    trimIndex,
    HISTORY_ROOT,
    type ScriptVersion,
} from './lib/scriptHistory';
import { createEventObject, type EventObj } from './lib/eventObj';
import { type AstroEventName, Scheduler } from './lib/scheduler';
import {
    getTargetTsLib,
    getTsCompilerOptions,
    tsCompilerOptions,
    jsDeclarationCompilerOptions,
} from './lib/typescriptSettings';
import { copyStateForScript, getHttpRequestConfig, hashSource, hasNaNDelay } from './lib/tools';
import {
    healthFindings,
    type GlobalScriptProblem,
    type HealthFinding,
    type HealthPlainSecrets,
    type HealthScript,
    type HealthScriptProblem,
    type MirrorProblem,
    type ScriptProblemKind,
} from './lib/health';
import {
    findPlainSecretBlocks,
    findPlainSecretRanges,
    findPlainSecrets,
    type PlainSecretBlock,
    type PlainSecretRange,
} from './lib/plainSecrets';
import { RecipeCatalog, RECIPES_CACHE_FILE } from './lib/recipes';
import {
    MAX_STATISTICS_DAYS,
    onlyReadable,
    resolveStatisticsDays,
    RunStatistics,
    type RunStatisticsResult,
} from './lib/runStatistics';
import {
    collectStateUsages,
    MAX_RUNTIME_READS,
    RuntimeAccessStore,
    ScriptUsageCache,
    type RuntimeSubscription,
    type ScriptInfo,
    type StateUsage,
} from './lib/stateUsages';
import {
    resolveTypescriptLibs,
    resolveTypings,
    scriptIdToTSFilename,
    transformScriptBeforeCompilation,
    transformGlobalDeclarations,
    wrapCompiledGlobalScriptInCommonJsScope,
    wrapCompiledScriptInCommonJsScope,
} from './lib/typescriptTools';
import type {
    FileSubscriptionResult,
    JavascriptContext,
    JavaScriptAdapterConfig,
    JsScript,
    ScriptType,
    SubscriptionResult,
    SubscribeObject,
    JavascriptTimer,
    SandboxType,
    DebugState,
} from './types';
import type { PatternEventCompareFunction } from './lib/patternCompareFunctions';
import { decryptText } from './lib/crypto';

type MODULES = {
    fs: ProtectFs;
    'fs/promises': ProtectFs['promises'];
    dgram: typeof dgram;
    crypto: typeof crypto;
    dns: typeof dns;
    events: typeof events;
    http: typeof http;
    https: typeof https;
    http2: typeof http2;
    net: typeof net;
    os: typeof os;
    path: typeof path;
    util: typeof util;
    child_process: typeof child_process;
    stream: typeof stream;
    zlib: typeof zlib;
    suncalc: typeof suncalc;
    axios: typeof axios;
    wake_on_lan: typeof wake_on_lan;
    nodeSchedule: typeof nodeSchedule;
};

/**
 * List of forbidden Locations for a mirror directory
 * relative to the default data directory
 *
 * ATTENTION: the same list is also in the `validator` of `mirrorPath` in `admin/jsonConfig.json`,
 * which rejects such a path before it is saved. That one has to assume the default installation
 * directory, because the browser cannot know where the data directory of the host is - so this check
 * here is the authoritative one and stays.
 */
const forbiddenMirrorLocations: string[] = [
    'backup-objects',
    'files',
    'backitup',
    '../backups',
    '../node_modules',
    '../log',
];

const packageJson: Record<string, any> = JSON.parse(readFileSync(`${__dirname}/../package.json`).toString());
const SCRIPT_CODE_MARKER = 'script.js.';
// Name prefix of the ephemeral scripts started via the "execute" message, which have no `scriptEnabled` state
const EXECUTE_SCRIPT_MARKER = `${SCRIPT_CODE_MARKER}__execute_`;

/** After so many characters of sources searched for passwords, the instance does its other work first */
const SOURCE_PAUSE = 1_000_000;

let webstormDebug: string | undefined;

// ambient declarations for typescript
let tsAmbient: Record<string, string>;

// TypeScript's scripts are only recompiled if their source hash changes.
// If an adapter update fixes the compilation bugs, a user won't notice until the changes and re-save the script.
// To avoid that, we also include the
// adapter version and TypeScript version in the hash
const tsSourceHashBase = `versions:adapter=${packageJson.version},typescript=${packageJson.dependencies.typescript}`;

// taken from here: https://stackoverflow.com/questions/11887934/how-to-check-if-dst-daylight-saving-time-is-in-effect-and-if-so-the-offset
function dstOffsetAtDate(dateInput: Date): number {
    const fullYear: number = dateInput.getFullYear() | 0;
    // "Leap Years are any year that can be exactly divided by 4 (2012, 2016, etc.)
    //   except if it can be exactly divided by 100, then it isn't (2100, 2200, etc.)
    //    except if it can be exactly divided by 400, then it is (2000, 2400)"
    // (https://www.mathsisfun.com/leap-years.html).
    const isLeapYear: 1 | 0 = ((fullYear & 3) | ((fullYear / 100) & 3)) === 0 ? 1 : 0;
    // (fullYear & 3) = (fullYear % 4), but faster
    //Alternative:var isLeapYear=(new Date(currentYear,1,29,12)).getDate()===29?1:0
    const fullMonth: number = dateInput.getMonth() | 0;
    return (
        // 1. We know what the time since the Epoch really is
        +dateInput - // same as the dateInput.getTime() method
        // 2. We know what the time since the Epoch at the start of the year is
        +new Date(fullYear, 0) - // day defaults to 1 if not explicitly zeroed
        // 3. Now, subtract what we would expect the time to be if daylight savings
        //      did not exist. This yields the time-offset due to daylight savings.
        // Calculate the day of the year in the Gregorian calendar
        // The code below works based upon the facts of signed right shifts
        //    • (x) >> n: shifts n and fills in the n highest bits with 0s
        //    • (-x) >> n: shifts n and fills in the n highest bits with 1s
        // (This assumes that x is a positive integer)
        ((((-1 + // the first day in the year is day 1
            (31 & (-fullMonth >> 4)) + // January // (-11)>>4 = -1
            ((28 + isLeapYear) & ((1 - fullMonth) >> 4)) + // February
            (31 & ((2 - fullMonth) >> 4)) + // March
            (30 & ((3 - fullMonth) >> 4)) + // April
            (31 & ((4 - fullMonth) >> 4)) + // May
            (30 & ((5 - fullMonth) >> 4)) + // June
            (31 & ((6 - fullMonth) >> 4)) + // July
            (31 & ((7 - fullMonth) >> 4)) + // August
            (30 & ((8 - fullMonth) >> 4)) + // September
            (31 & ((9 - fullMonth) >> 4)) + // October
            (30 & ((10 - fullMonth) >> 4)) + // November
            // There are no months past December: the year rolls into the next.
            // Thus, "fullMonth" is 0-based, so it will never be 12 in JavaScript

            (dateInput.getDate() | 0)) & // get day of the month
            0xffff) *
            24 *
            60 + // 24 hours in a day, 60 minutes in an hour
            (dateInput.getHours() & 0xff) * 60 + // 60 minutes in an hour
            (dateInput.getMinutes() & 0xff)) |
            0) *
            60 *
            1000 - // 60 seconds in a minute * 1000 milliseconds in a second
        (dateInput.getSeconds() & 0xff) * 1000 - // 1000 milliseconds in a second
        dateInput.getMilliseconds()
    );
}

const regExGlobalOld = /_global$/;
const regExGlobalNew = /script\.js\.global\./;

function checkIsGlobal(obj: ioBroker.ScriptObject): boolean {
    return obj?.common && (regExGlobalOld.test(obj.common.name) || regExGlobalNew.test(obj._id));
}

/**
 * The first error of a TypeScript compilation in one line, for the system health of admin. The line number would
 * be one of the transformed source, so the line itself is named.
 *
 * @param diagnostics what the compiler reported
 */
function firstTsError(diagnostics: CompileResult['diagnostics']): string | undefined {
    const error = diagnostics.find(diag => diag.type === 'error') || diagnostics[0];
    if (!error) {
        return undefined;
    }
    const line = error.sourceLine?.trim();
    return line ? `${error.description} (${line})` : error.description;
}

/** A script that waits for its start condition */
interface WaitingScript {
    watcher: ReadinessWatcher;
    /** Since when, ms since the epoch */
    since: number;
    /** It waits longer than the start condition allows, and that was reported */
    timedOut: boolean;
}

/** The states in the start condition of a script; what is no valid condition is left out */
function startConditionIds(obj: ioBroker.ScriptObject): string[] {
    const all = (obj.common as { startCondition?: Partial<StartCondition> | null }).startCondition?.all;
    return Array.isArray(all)
        ? all.map(condition => (condition as { id?: unknown })?.id).filter(id => typeof id === 'string')
        : [];
}

/** The fields in which the instances store the compiled sources and the declarations of a script */
const SCRIPT_CACHE_FIELDS = ['compiled', 'declarations', 'sourceHash'];

/**
 * Whether a script object changed in more than the stored compilation results.
 * Every instance on every host compiles the global scripts and writes the result to the shared
 * object. Instances of different versions never agree on the hash, so each one overwrites the
 * cache of the other - and if that counted as a change of the script, they would restart each
 * other forever (#2402). A non-global TypeScript script is not restarted on its own cache write either.
 */
function scriptChanged(obj: ioBroker.ScriptObject, formerObj: ioBroker.ScriptObject): boolean {
    const common = obj.common as unknown as Record<string, unknown>;
    const formerCommon = formerObj.common as unknown as Record<string, unknown>;
    const keys = new Set([...Object.keys(common), ...Object.keys(formerCommon)]);
    for (const key of keys) {
        if (!SCRIPT_CACHE_FIELDS.includes(key) && JSON.stringify(common[key]) !== JSON.stringify(formerCommon[key])) {
            return true;
        }
    }
    return false;
}

function fileMatching(sub: FileSubscriptionResult, id: string, fileName: string): boolean {
    if (sub.idRegEx) {
        if (!sub.idRegEx.test(id)) {
            return false;
        }
    } else {
        if (sub.id !== id) {
            return false;
        }
    }
    if (sub.fileRegEx) {
        if (!sub.fileRegEx.test(fileName)) {
            return false;
        }
    } else {
        if (sub.fileNamePattern !== fileName) {
            return false;
        }
    }

    return true;
}

function getNextTimeEvent(time: string, useNextDay?: boolean): Date {
    const now: Date = getAstroStartOfDay();
    const [timeHours, timeMinutes] = time.split(':');
    const nTimeHours = parseInt(timeHours, 10);
    const nTimeMinutes = parseInt(timeMinutes, 10);
    if (
        useNextDay &&
        (now.getHours() > nTimeHours || (now.getHours() === nTimeHours && now.getMinutes() > nTimeMinutes))
    ) {
        now.setDate(now.getDate() + 1);
    }

    now.setHours(nTimeHours);
    now.setMinutes(nTimeMinutes);

    return now;
}

function getAstroStartOfDay(): Date {
    const d = new Date();
    d.setMinutes(0);
    d.setSeconds(0);
    d.setMilliseconds(0);
    d.setTime(d.getTime() - d.getTimezoneOffset() * 60 * 1000);
    d.setUTCHours(0);

    return d;
}

function formatHoursMinutesSeconds(date: Date): string {
    const h = String(date.getHours());
    const m = String(date.getMinutes());
    const s = String(date.getSeconds());

    return `${h.padStart(2, '0')}:${m.padStart(2, '0')}:${s.padStart(2, '0')}`;
}

// Due to a npm bug, virtual-tsc may be hoisted to the top level node_modules, but
// TypeScript may still be in the adapter level (https://npm.community/t/packages-with-peerdependencies-are-incorrectly-hoisted/4794),
// so we need to tell virtual-tsc where TypeScript is
setTypeScriptResolveOptions({
    paths: [require.resolve('typescript')],
});

/**
 * How long a TypeScript language service may keep its program and type checker after the last
 * compilation. They are what makes the compiler expensive (~95 MB heap each), and scripts are
 * compiled in bursts - at startup and when the user saves one - so after a minute of quiet the
 * memory is better given back. The next compilation rebuilds it in about a second.
 * See https://github.com/ioBroker/ioBroker.javascript/issues/2373
 */
const TS_MEMORY_RELEASE_DELAY_MS = 60_000;

/**
 * How long a script editor counts as open after its last sign of life. The editor pings the adapter
 * every 10 seconds while its tab is visible; after this long without a ping the GUI is considered
 * gone and the type definitions and compilers are given back.
 */
const EDITOR_ONLINE_TIMEOUT_MS = 30_000;

/** An editor showing a function block diagram online asks every 10 s; after this, it is gone */
const FBD_WATCH_TIMEOUT_MS = 30_000;

/** How often it is checked whether the editor has gone away */
const EDITOR_CHECK_INTERVAL_MS = 10_000;

// compiler instance for global JS declarations. Built on the first compilation only - see LazyTsServer
const jsDeclarationServer = new LazyTsServer(jsDeclarationCompilerOptions, undefined, TS_MEMORY_RELEASE_DELAY_MS);
/**
 * Stores the IDs of script objects whose change should be ignored because
 * the compiled source was just updated
 */

class JavaScript extends Adapter {
    declare public config: JavaScriptAdapterConfig;

    /** The catalog of the recipes for the editor, created with the first request */
    private recipeCatalog: RecipeCatalog | null = null;

    private readonly context: JavascriptContext;

    private errorLogFunction: {
        error: (msg: string) => void;
        warn: (msg: string) => void;
        info: (msg: string) => void;
        debug: (msg: string) => void;
        silly: (msg: string) => void;
    } = {
        error: (msg: string) => console.error(msg),
        warn: (msg: string) => console.warn(msg),
        info: (msg: string) => console.log(msg),
        debug: (msg: string) => console.debug(msg),
        silly: (msg: string) => console.debug(msg),
    };

    private readonly mods: MODULES;

    private objectsInitDone = false;
    private statesInitDone = false;
    /**
     * Set by main() once the global scripts are assembled and all scripts were loaded. Until then a start
     * command does not start a script itself: the global scripts may not be there yet, and main() loads it
     * anyway (#2561). The scripts concerned are remembered and checked by main() afterwards.
     */
    private scriptsLoaded = false;
    private readonly scriptsChangedWhileLoading = new Set<string>();

    private objects: Record<string, ioBroker.Object> = {};
    private states: Record<string, ioBroker.State> = {};
    private readonly interimStateValues: Record<string, ioBroker.State> = {};
    private readonly stateIds: string[] = [];
    /** Fast O(1) lookup set – always kept in sync with stateIds */
    private readonly stateIdSet: Set<string> = new Set();

    private readonly subscriptions: SubscriptionResult[] = [];
    /**
     * O(1) dispatch map for subscriptions with exact (non-wildcard) string IDs.
     * Always kept in sync with `subscriptions`.
     */
    private readonly subscriptionsMap: Map<string, SubscriptionResult[]> = new Map();
    /**
     * Subscriptions whose pattern.id is a RegExp, contains wildcards (*,?), or is undefined.
     * These must still be checked linearly on every state change.
     */
    private readonly subscriptionsWildcard: SubscriptionResult[] = [];
    private readonly subscriptionsFile: FileSubscriptionResult[] = [];
    private readonly subscriptionsObject: SubscribeObject[] = [];
    /** The IDs each script names in its source, for `getStateUsages`; kept until the source changes */
    private readonly usageCache = new ScriptUsageCache();
    /** The states each script read and wrote since this instance started, for `getStateUsages` */
    private readonly runtimeAccesses = new RuntimeAccessStore();
    /** O(1) dispatch map for subscriptionsObject – exact id → subscribers */
    private readonly subscriptionsObjectMap: Map<string, SubscribeObject[]> = new Map();
    /** Object subscriptions with `*` in the pattern - these must be checked linearly on every object change */
    private readonly subscriptionsObjectWildcard: SubscribeObject[] = [];
    /** IO-9: Cache for sendTo broadcast – adapterName → instance list, invalidated on object change */
    private readonly sendToInstanceCache: Map<string, string[]> = new Map();
    private readonly subscribedPatterns: Record<string, number> = {};
    private readonly subscribedPatternsFile: Record<string, number> = {};
    private readonly adapterSubs: Record<string, Set<string>> = {};
    private readonly timers: { [scriptName: string]: JavascriptTimer[] } = {};
    /** Reverse-index: scriptName → Set of stateIds that have timers for this script – O(1) cleanup */
    private readonly timersByScript: Map<string, Set<string>> = new Map();
    /** O(1) Set for enum-id lookups – replaces sorted string[] array */
    private readonly _enums: Set<string> = new Set();
    private readonly names: { [name: string]: string | string[] } = {}; // name: id
    /** Reverse map: id → name for O(1) getName() lookups */
    private readonly nameById: Map<string, string> = new Map();
    private readonly scripts: Record<string, JsScript> = {};
    private password: string = '';
    private readonly messageBusHandlers: Record<
        string,
        Record<string, { id: number; sandbox: SandboxType; cb: (data: any, result: any) => void }[]>
    > = {};
    private readonly logSubscriptions: Record<
        string,
        {
            sandbox: SandboxType;
            cb: (info: ioBroker.LogMessage) => void;
            id: number;
            severity: ioBroker.LogLevel | '*';
        }[]
    > = {};
    private readonly tempDirectories: { [scriptName: string]: string } = {}; // name: path
    private readonly folderCreationVerifiedObjects: Record<string, boolean> = {};
    /** The folders below `scriptEnabled` and `scriptProblem` that exist, see `ensureScriptFolders` */
    private readonly scriptFoldersVerified = new Set<string>();

    /** if logs are subscribed or not */
    private logSubscribed = false;

    private timeSettings: {
        format12: boolean;
        leadingZeros: boolean;
    } = { format12: false, leadingZeros: true };

    private dayScheduleTimer: NodeJS.Timeout | null = null; // schedule for astrological day
    private sunScheduleTimer: NodeJS.Timeout | null = null; // schedule for sun moment times
    private timeScheduleTimer: NodeJS.Timeout | null = null; // schedule for astrological day

    private activeStr = ''; // enabled state prefix

    private mirror: Mirror | undefined;
    /** The mirror directory of the settings is one of ioBroker itself, so nothing is mirrored */
    private mirrorForbidden = false;

    /**
     * For the system health of admin (`getHealth`): why an enabled script of this instance does not run, or why its
     * start failed. Cleared when the script is started again.
     */
    private readonly scriptProblems = new Map<string, HealthScriptProblem>();
    /** Blockly scripts of this instance that wait "NaN" ms (#2471), until they are saved again */
    private readonly nanDelayScripts = new Set<string>();
    /** The enabled scripts that wait for their start condition, see `waitForStartCondition` */
    private readonly waitingScripts = new Map<string, WaitingScript>();
    /** Who waits for an update of a state, by the ID of the state, see `readinessHost` */
    private readonly readinessListeners = new Map<string, Set<(state: ioBroker.State | null) => void>>();
    /** Who waits for a change of an instance, by the ID of its object, see `readinessHost` */
    private readonly instanceListeners = new Map<string, Set<() => void>>();
    private waitingScriptsTimer: NodeJS.Timeout | null = null;
    /** Counts the attempts to start a script: only the last one may start it, see `prepareScript` */
    private readonly startAttempts = new Map<string, number>();
    /** Global scripts with errors: they change only with a restart of the instance */
    private readonly globalScriptProblems: GlobalScriptProblem[] = [];
    /** The npm modules of the setting `libraries` that could not be installed, with the error */
    private readonly libraryProblems = new Map<string, string | undefined>();
    /** The packages were installed before the start, on the slave of a redundant pair */
    private librariesInstalled = false;

    private stopCounters: Record<string, number> = {};

    private setStateCountCheckInterval: NodeJS.Timeout | null = null;

    /** Providers, keys and the push of long answers for the AI of the script editor */
    private readonly ai = new AiBackend(this, {
        getSettings: () => jsActiveAiSettings(this, this.config),
        aliases: JS_AI_ALIASES,
    });

    /**
     * Decrypted credentials of the central ioBroker credential store (`system.credentials.*`),
     * exposed to the scripts as the global `SECRETS` object. Kept up to date by `onObjectChange`.
     */
    private readonly secretsManager: SecretsManager = new SecretsManager(this);

    private globalScript = '';
    /** Generated declarations for global TypeScripts */
    private globalDeclarations = '';
    // Remember which definitions the global scripts
    // have access to, because it depends on the compilation order
    private knownGlobalDeclarationsByScript: Record<string, string> = {};
    private globalScriptLines = 0;
    /** Lines that only the wrapper of the debugged script has, see createVM() */
    private debugWrapperLines = 0;
    /** Running counter to build unique names for ad-hoc scripts started via the "execute" message */
    private executeCounter = 0;
    // compiler instance for typescript. Built on the first compilation only - see LazyTsServer
    private readonly tsServer: LazyTsServer;

    /** Set once the type definitions have been read from disk - see `prepareTypings()` */
    private typingsLoaded = false;
    /** The declaration files that came from the packages, so they can be given back again */
    private typingPackageFiles: string[] = [];
    /** Until when a script editor counts as open. Refreshed by every `editorPing` */
    private editorOnlineUntil = 0;
    /** Counts the editors that started to show a function block diagram online - see `fbdWatch` */
    private fbdViewers = 0;
    /** Checks regularly whether the editor is gone and the type definitions can be unloaded */
    private editorCheckInterval: NodeJS.Timeout | null = null;
    /** Set once the user has been told that TypeScript is compiled without type definitions */
    private typingsWarningShown = false;

    private logCollectors: { name: string; collector: (severity: ioBroker.LogLevel, msg: string) => void }[] = [];

    private debugState: DebugState = {
        scriptName: '',
        child: null,
        promiseOnEnd: null,
        paused: false,
        started: 0,
        running: false,
    };

    constructor(options: Partial<AdapterOptions> = {}) {
        options = {
            ...options,
            name: 'javascript', // adapter name
            useFormatDate: true,
            /*
             * The script editor subscribes here so that a finished AI answer can be *pushed* to it.
             * An AI request regularly runs longer than 30 s, and `@iobroker/ws` answers every socket
             * callback with the string "timeout" after exactly that (socket.io.js: `Date.now() + 30_000`,
             * not configurable). The answer then arrived in a dead callback and the chat stayed empty
             * with nothing in any log. So the editor gets an immediate acknowledgement and the result
             * later as an instance message.
             */
            uiClientSubscribe: (info: { clientId: string; message: ioBroker.Message }) =>
                this.ai.onUiClientSubscribe(info) ?? { accepted: false, error: 'Unknown subscription type' },
            uiClientUnsubscribe: (info: { clientId: string }) => this.ai.onUiClientUnsubscribe(info),
            /**
             * If the JS-Controller catches an unhandled error, this will be called,
             * so we have a chance to handle it ourselves.
             */
            error: (err: Error): boolean => {
                // Identify unhandled errors originating from callbacks in scripts
                // These are not caught by wrapping the execution code in try-catch
                if (err && typeof err.stack === 'string') {
                    const scriptCodeMarkerIndex = err.stack.indexOf(SCRIPT_CODE_MARKER);
                    if (scriptCodeMarkerIndex > -1) {
                        // This is a script error
                        let scriptName = err.stack.substring(scriptCodeMarkerIndex);
                        scriptName = scriptName.substring(0, scriptName.indexOf(':'));
                        this.logError(scriptName, 'Error:', err);
                        // One-off code of the message "execute" is not a script and is not counted
                        if (!scriptName.startsWith(EXECUTE_SCRIPT_MARKER)) {
                            this.context.runStatistics?.unhandledError(scriptName, err);
                        }

                        // Leave the script running for now
                        // signal to the JS-Controller that we handled the error ourselves
                        return true;
                    }
                    // check if a path contains adaptername but not own node_module
                    // this regex matched "iobroker.javascript/" if NOT followed by "node_modules"
                    if (!err.stack.match(/iobroker\.javascript[/\\](?!.*node_modules).*/g)) {
                        // This is an error without any info on origin (mostly async errors like connection errors)
                        // also consider it as being from a script
                        this.log.error(
                            'An error happened which is most likely from one of your scripts, but the originating script could not be detected.',
                        );
                        this.log.error(`Error: ${err.message}`);
                        this.log.error(err.stack);

                        // signal to the JS-Controller that we handled the error ourselves
                        return true;
                    }
                }

                return false;
            },
        };

        super(options as AdapterOptions);

        this.on('objectChange', this.onObjectChange.bind(this));
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('ready', this.onReady.bind(this));
        this.on('message', this.onMessage.bind(this));
        this.on('unload', this.onUnload.bind(this));
        this.on('fileChange', this.onFileChange.bind(this));
        this.on('log', this.onLog.bind(this));

        this.mods = {
            fs: {} as ProtectFs,
            'fs/promises': {} as ProtectFs['promises'],
            dgram,
            crypto,
            dns,
            events,
            http,
            https,
            http2,
            net,
            os,
            path,
            util,
            child_process,
            stream,
            zlib,

            suncalc,
            axios,
            wake_on_lan,
            nodeSchedule,
        };

        // check the webstorm debug and just debug modes
        let debugMode: string | undefined;
        if (process.argv) {
            for (let a = 1; a < process.argv.length; a++) {
                if (process.argv[a].startsWith('--webstorm')) {
                    webstormDebug = process.argv[a].replace(/^(.*?=\s*)/, '');
                }
                if (process.argv[a] === '--debugScript') {
                    if (!process.argv[a + 1]) {
                        console.log('No script name provided');
                        process.exit(300);
                    } else {
                        debugMode = process.argv[a + 1];
                    }
                }
            }
        }

        if (debugMode) {
            // This process was started by the inspector (see `debugStart`) with `--debug`, so the whole log goes
            // through the pipes of that process. If it is gone, writing to them fails with EPIPE, and an unhandled
            // EPIPE would end the debugged process with an uncaught exception (#2382)
            process.stdout.on('error', () => {});
            process.stderr.on('error', () => {});
        }

        this.context = {
            mods: this.mods,
            objects: this.objects,
            states: this.states,
            interimStateValues: this.interimStateValues,
            stateIds: this.stateIds,
            errorLogFunction: this.errorLogFunction,
            subscriptions: this.subscriptions,
            subscriptionsMap: this.subscriptionsMap,
            subscriptionsWildcard: this.subscriptionsWildcard,
            subscriptionsFile: this.subscriptionsFile,
            subscriptionsObject: this.subscriptionsObject,
            subscriptionsObjectMap: this.subscriptionsObjectMap,
            subscriptionsObjectWildcard: this.subscriptionsObjectWildcard,
            sendToInstanceCache: this.sendToInstanceCache,
            subscribedPatterns: this.subscribedPatterns,
            subscribedPatternsFile: this.subscribedPatternsFile,
            adapterSubs: this.adapterSubs,
            cacheObjectEnums: {},
            timers: this.timers,
            timersByScript: this.timersByScript,
            enums: this._enums,
            names: this.names,
            scripts: this.scripts,
            messageBusHandlers: this.messageBusHandlers,
            logSubscriptions: this.logSubscriptions,
            tempDirectories: this.tempDirectories,
            folderCreationVerifiedObjects: this.folderCreationVerifiedObjects,

            isEnums: false, // If some subscription wants enum
            channels: null,
            devices: null,
            logWithLineInfo: this.logWithLineInfo.bind(this),
            watchReadiness: this.watchReadiness.bind(this),
            pauseScript: this.pauseScript.bind(this),
            resumeScript: this.resumeScript.bind(this),
            scheduler: null,
            timerId: 0,
            rulesOpened: null, // opened rules
            fbdWatch: new Map(),
            fbdDebug: new Map(),
            fbdDebugSettings: new Map(),
            runStatistics: null,
            language: this.language || 'en',

            updateLogSubscriptions: this.updateLogSubscriptions.bind(this),
            convertBackStringifiedValues: this.convertBackStringifiedValues.bind(this),
            updateObjectContext: this.updateObjectContext.bind(this),
            prepareStateObject: this.prepareStateObject.bind(this),
            debugMode,
            getAbsoluteDefaultDataDir,
            adapter: this,
            logError: this.logError.bind(this),
            allowSelfSignedCerts: false,
            secrets: this.secretsManager.secrets,
        };

        this.tsServer = new LazyTsServer(tsCompilerOptions, this.tsLog, TS_MEMORY_RELEASE_DELAY_MS);
    }

    /** The catalog of the recipes, see lib/recipes.ts */
    private getRecipeCatalog(): RecipeCatalog {
        this.recipeCatalog ||= new RecipeCatalog({
            version: packageJson.version,
            fetchText: async (url: string): Promise<string> => {
                const response = await axios.default({
                    ...getHttpRequestConfig(url, { timeout: 15000 }, this.config.allowSelfSignedCerts),
                    method: 'get',
                });
                if (response.status !== 200) {
                    throw new Error(`HTTP ${response.status}`);
                }
                return typeof response.data === 'string' ? response.data : JSON.stringify(response.data);
            },
            readCache: async (): Promise<string | null> =>
                fileToString(await this.readFileAsync(this.namespace, RECIPES_CACHE_FILE)),
            writeCache: async (text: string): Promise<void> => {
                await this.ensureHistoryStorage();
                await this.writeFileAsync(this.namespace, RECIPES_CACHE_FILE, text);
            },
        });
        return this.recipeCatalog;
    }

    /**
     * Make sure the instance has a file area, which is where the script history lives.
     *
     * The adapter's own namespace needs a `meta` object before anything can be written under it.
     * Deliberately not `javascript.admin`: that is the UI's file area and every
     * `iobroker upload javascript` wipes it.
     */
    private async ensureHistoryStorage(): Promise<void> {
        try {
            await this.setForeignObjectNotExistsAsync(this.namespace, {
                type: 'meta',
                common: {
                    name: 'javascript files',
                    type: 'meta.user',
                },
                native: {},
            });
        } catch (e) {
            this.log.warn(
                `Cannot create the file storage of the instance: ${e instanceof Error ? e.message : String(e)}`,
            );
        }
    }

    /**
     * Keep the saved source of a script, so it can be looked at and brought back later.
     *
     * Hooked into the object change and not into the editor on purpose: this way a change from the
     * mirror directory, from the object browser, from another script or from the AI is kept just
     * the same as one typed into the editor.
     *
     * @param id id of the script
     * @param obj the script as it is now
     * @param formerObj the script as it was before this change, if it existed
     */
    private async storeScriptVersion(
        id: string,
        obj: ioBroker.ScriptObject,
        formerObj: ioBroker.ScriptObject | undefined,
    ): Promise<void> {
        const keep = resolveHistoryVersions(this.config.historyVersions);
        if (!keep) {
            return;
        }
        // Only the instance that runs the script writes its history, otherwise two instances
        // store every version twice
        if (obj.common?.engine !== `system.adapter.${this.namespace}`) {
            return;
        }
        const source = obj.common.source;
        if (!isWorthStoring(formerObj?.common?.source, source)) {
            return;
        }

        try {
            const ts = typeof obj.ts === 'number' && obj.ts ? obj.ts : Date.now();
            const entry: ScriptVersion = {
                ts,
                ...(obj.from ? { from: obj.from } : {}),
                ...(obj.user ? { user: obj.user } : {}),
                // The source of a protected script is encrypted in the object and is kept that
                // way - the history must not be the place where it lies around in plain text
                ...describeSource(source, !!(obj.native as { protected?: boolean })?.protected),
            };

            await this.writeFileAsync(this.namespace, versionPath(id, ts), source);

            const raw = await this.readFileAsync(this.namespace, indexPath(id)).catch(() => null);
            const current = parseIndex(fileToString(raw));
            const { index, obsolete } = addVersion(current, entry, keep);
            await this.writeFileAsync(this.namespace, indexPath(id), JSON.stringify(index));

            for (const old of obsolete) {
                await this.delFileAsync(this.namespace, versionPath(id, old)).catch(() => {
                    /* a version that is already gone is one we do not have to delete */
                });
            }
            this.log.debug(`Script history: stored version ${ts} of ${id} (${index.length} kept)`);
        } catch (e) {
            // A history is a convenience; it must never get in the way of saving a script
            this.log.warn(`Cannot store the version of ${id}: ${e instanceof Error ? e.message : String(e)}`);
        }
    }

    /**
     * The stored versions of a script, newest first, without their sources.
     *
     * @param id id of the script
     */
    private async readScriptVersions(id: string): Promise<ScriptVersion[]> {
        try {
            const raw = await this.readFileAsync(this.namespace, indexPath(id));
            return parseIndex(fileToString(raw));
        } catch {
            // No history yet - not an error, just nothing to show
            return [];
        }
    }

    /** What every stored history occupies, biggest first - read from the indexes, never from the sources */
    private async collectHistoryUsage(): Promise<{
        rows: { id: string; exists: boolean; versions: number; bytes: number }[];
        total: { scripts: number; versions: number; bytes: number };
    }> {
        const rows: { id: string; exists: boolean; versions: number; bytes: number }[] = [];
        let folders: { file: string }[] = [];
        try {
            folders = await this.readDirAsync(this.namespace, HISTORY_ROOT);
        } catch {
            // Nothing stored yet
        }
        for (const folder of folders) {
            const id = decodeFolderName(folder.file);
            const index = await this.readScriptVersions(id);
            if (!index.length) {
                continue;
            }
            const { versions, bytes } = sumIndex(index);
            rows.push({ id, exists: !!this.objects[id], versions, bytes });
        }
        rows.sort((a, b) => b.bytes - a.bytes);
        return {
            rows,
            total: {
                scripts: rows.length,
                versions: rows.reduce((sum, r) => sum + r.versions, 0),
                bytes: rows.reduce((sum, r) => sum + r.bytes, 0),
            },
        };
    }

    /**
     * Remove stored versions.
     *
     * @param options what to remove
     * @param options.id the script whose versions are meant
     * @param options.ts one single version of that script; without it the whole history goes
     * @param options.orphans every history whose script no longer exists
     * @param options.all every stored version there is - the scripts themselves stay untouched
     */
    private async deleteHistory(options: { id?: string; ts?: number; orphans?: boolean; all?: boolean }): Promise<{
        deleted: number;
        bytes: number;
    }> {
        let deleted = 0;
        let bytes = 0;

        /**
         * Delete versions of one script and write the remaining index back.
         *
         * @param id the script
         * @param keep the versions that stay; an empty list removes the index as well
         * @param drop the versions to remove
         */
        const apply = async (id: string, keep: ScriptVersion[], drop: ScriptVersion[]): Promise<void> => {
            for (const version of drop) {
                bytes += version.size || 0;
                deleted++;
                await this.delFileAsync(this.namespace, versionPath(id, version.ts)).catch(() => {
                    /* a version that is already gone is one we do not have to delete */
                });
            }
            if (keep.length) {
                await this.writeFileAsync(this.namespace, indexPath(id), JSON.stringify(keep));
            } else {
                await this.delFileAsync(this.namespace, indexPath(id)).catch(() => {
                    /* already gone */
                });
            }
        };

        if (options.orphans || options.all) {
            const { rows } = await this.collectHistoryUsage();
            // `all` takes everything, `orphans` only what has no script behind it anymore
            for (const row of options.all ? rows : rows.filter(r => !r.exists)) {
                await apply(row.id, [], await this.readScriptVersions(row.id));
            }
        } else if (options.id) {
            const index = await this.readScriptVersions(options.id);
            if (options.ts) {
                await apply(
                    options.id,
                    index.filter(v => v.ts !== options.ts),
                    index.filter(v => v.ts === options.ts),
                );
            } else {
                await apply(options.id, [], index);
            }
        }
        this.log.debug(`Script history: removed ${deleted} versions (${formatBytes(bytes)})`);
        return { deleted, bytes };
    }

    /**
     * Cut every history down to the configured number of versions.
     *
     * Without this a smaller limit would only take effect script by script, on the next save of
     * each - and setting it to zero would never free anything at all.
     */
    private async trimAllHistories(): Promise<void> {
        const keep = resolveHistoryVersions(this.config.historyVersions);
        let folders: { file: string }[] = [];
        try {
            folders = await this.readDirAsync(this.namespace, HISTORY_ROOT);
        } catch {
            return;
        }
        for (const folder of folders) {
            const id = decodeFolderName(folder.file);
            const index = await this.readScriptVersions(id);
            if (!index.length) {
                continue;
            }
            const { index: kept, obsolete } = trimIndex(index, keep);
            if (!obsolete.length) {
                continue;
            }
            for (const ts of obsolete) {
                await this.delFileAsync(this.namespace, versionPath(id, ts)).catch(() => {
                    /* already gone */
                });
            }
            if (kept.length) {
                await this.writeFileAsync(this.namespace, indexPath(id), JSON.stringify(kept));
            } else {
                await this.delFileAsync(this.namespace, indexPath(id)).catch(() => {
                    /* already gone */
                });
            }
            this.log.debug(`Script history: trimmed ${id} to ${kept.length} versions`);
        }
    }

    async onObjectChange(id: string, obj?: ioBroker.Object | null): Promise<void> {
        // When still in initializing: already remember current values,
        // but data structures are initialized elsewhere
        if (!this.objectsInitDone) {
            if (obj) {
                this.objects[id] = obj;
            }
            return;
        }

        if (id.startsWith('enum.')) {
            // clear cache
            this.context.cacheObjectEnums = {};

            // update this._enums Set
            if (obj) {
                this._enums.add(id);
            } else {
                this._enums.delete(id);
            }
        }

        // Keep the decrypted credentials (global `SECRETS`) in sync with the central credential store
        if (isSecretId(id)) {
            if (obj) {
                await this.secretsManager.update(id);
            } else {
                this.secretsManager.remove(id);
            }
            this.updateSecretsDeclarations();
        }

        // IO-9: Invalidate sendTo instance-cache when adapter instances change
        if (id.startsWith('system.adapter.')) {
            const parts = id.split('.');
            if (parts.length >= 3) {
                const adapterName = parts[2]; // e.g. "zigbee" from "system.adapter.zigbee.0"
                this.sendToInstanceCache.delete(adapterName);
            }
        }

        if (id === 'system.config' && obj?.common?.language) {
            // set language for debug messages
            setLanguage(obj.common.language);
            this.language = obj.common.language;
            this.context.language = this.language as ioBroker.Languages;
        }

        // update stored time format for variables.dayTime
        if (id === `${this.namespace}.variables.dayTime` && obj?.native) {
            this.timeSettings.format12 = obj.native.format12 || false;
            this.timeSettings.leadingZeros = obj.native.leadingZeros === undefined ? true : obj.native.leadingZeros;
        }

        // send changes to the disk mirror
        this.mirror?.onObjectChange(id, obj as ioBroker.ScriptObject | null);

        const formerObj = this.objects[id];

        this.updateObjectContext(id, obj); // Update all Meta object data

        // a listener may end itself or others while it is called
        for (const listener of [...(this.instanceListeners.get(id) || [])]) {
            listener();
        }

        // for the alias object changes on the state objects, we need to manually update the
        // state cache value, because the new value is only published on the next change
        if (obj?.type === 'state' && id.startsWith('alias.0.')) {
            // execute async for speed
            this.getForeignStateAsync(id)
                .then(state => {
                    if (state) {
                        this.states[id] = state;
                    } else if (this.states[id] !== undefined) {
                        delete this.states[id];
                    }
                })
                .catch(() => {
                    /* ignore */
                });
        }

        // O(1) dispatch via pattern map instead of O(n) forEach
        const objSubs = this.subscriptionsObjectMap.get(id);
        if (objSubs) {
            for (const sub of objSubs) {
                try {
                    this.callObjectTrigger(sub, id, obj);
                } catch (err: any) {
                    this.log.error(`Error in callback: ${err.toString()}`);
                }
            }
        }
        // patterns with "*" cannot be looked up by the id
        for (const sub of this.subscriptionsObjectWildcard) {
            if (sub.regex!.test(id)) {
                try {
                    this.callObjectTrigger(sub, id, obj);
                } catch (err: any) {
                    this.log.error(`Error in callback: ${err.toString()}`);
                }
            }
        }

        // Keep the saved source before the branches below decide what else to do with it
        if (obj?.type === 'script') {
            await this.storeScriptVersion(id, obj, formerObj as ioBroker.ScriptObject | undefined);
        }

        // handle Script object updates
        if (!obj && formerObj?.type === 'script') {
            // Object Deleted just now
            if (checkIsGlobal(formerObj)) {
                // it was a global Script, and it was enabled and is now deleted => restart adapter
                if (formerObj.common.enabled) {
                    this.log.info(`Active global Script ${id} deleted. Restart instance.`);
                    this.restart();
                }
            } else if (formerObj.common?.engine === `system.adapter.${this.namespace}`) {
                // It was a non-global Script and deleted => stop and remove it
                this.pauses.drop(id);
                await this.stopScript(id);
                // main() may still be loading it: then it is stopped there afterwards
                this.postponeWhileLoading(id);

                // delete scriptEnabled.blabla variable
                const idActive = `scriptEnabled.${id.substring(SCRIPT_CODE_MARKER.length)}`;
                await this.delStateAsync(idActive);
                await this.delObjectAsync(idActive);

                // delete scriptProblem.blabla variable
                const idProblem = `scriptProblem.${id.substring(SCRIPT_CODE_MARKER.length)}`;
                await this.delStateAsync(idProblem);
                await this.delObjectAsync(idProblem);

                await this.removeEmptyScriptFolders(`${this.namespace}.${idActive}`);
                await this.removeEmptyScriptFolders(`${this.namespace}.${idProblem}`);
            }
        } else if (!formerObj && obj?.type === 'script') {
            // New script that does not exist before
            if (checkIsGlobal(obj)) {
                // new global script added => restart adapter
                if (obj.common.enabled) {
                    this.log.info(`Active global Script ${id} created. Restart instance.`);
                    this.restart();
                }
            } else if (obj.common?.engine === `system.adapter.${this.namespace}`) {
                // new non-global script - create states for scripts
                await this.createActiveObject(id, !!obj.common.enabled);
                await this.createProblemObject(id);
                if (obj.common.enabled && !this.postponeWhileLoading(id)) {
                    // if enabled => Start a script
                    await this.loadScriptById(id);
                }
            }
        } else if (obj?.type === 'script' && formerObj?.common) {
            // Script changed ...
            if (checkIsGlobal(obj)) {
                if (
                    (obj.common.enabled || formerObj.common.enabled) &&
                    scriptChanged(obj, formerObj as ioBroker.ScriptObject)
                ) {
                    this.log.info(`Global Script ${id} updated. Restart instance.`);
                    this.restart();
                }
            } else if (scriptChanged(obj, formerObj as ioBroker.ScriptObject)) {
                // No global script, and not only its stored compilation result changed
                if (obj.common?.engine === `system.adapter.${this.namespace}`) {
                    // create states for scripts
                    await this.createActiveObject(id, !!obj.common.enabled);
                    await this.createProblemObject(id);
                }

                if (
                    (formerObj.common.enabled && !obj.common.enabled) ||
                    (formerObj.common.engine === `system.adapter.${this.namespace}` &&
                        obj.common.engine !== `system.adapter.${this.namespace}`)
                ) {
                    // Script disabled
                    if (formerObj.common.enabled && formerObj.common.engine === `system.adapter.${this.namespace}`) {
                        // Remove it from executing. Disabled by hand counts more than a pause
                        this.pauses.drop(id);
                        if (!this.postponeWhileLoading(id)) {
                            await this.stopScript(id);
                        }
                    }
                } else if (
                    (!formerObj.common.enabled && obj.common.enabled) ||
                    (formerObj.common.engine !== `system.adapter.${this.namespace}` &&
                        obj.common.engine === `system.adapter.${this.namespace}`)
                ) {
                    // Script enabled

                    if (
                        obj.common.enabled &&
                        obj.common.engine === `system.adapter.${this.namespace}` &&
                        !this.postponeWhileLoading(id)
                    ) {
                        // Start script
                        await this.loadScriptById(id);
                    }
                } else if (
                    (obj.common.engine === `system.adapter.${this.namespace}` ||
                        formerObj.common.engine === `system.adapter.${this.namespace}`) &&
                    !this.postponeWhileLoading(id)
                ) {
                    // Source changed => restart the script (only on the relevant instance)
                    this.restartRunningScript(id);
                }
            }
        }
    }

    onStateChange(id: string, state?: ioBroker.State | null): void {
        if (this.interimStateValues[id] !== undefined) {
            // any update invalidates the remembered interim value
            delete this.interimStateValues[id];
        }
        if (!id || id.startsWith('messagebox.') || id.startsWith('log.')) {
            return;
        }

        if (id === `${this.namespace}.debug.to` && state && !state.ack) {
            if (!this.context.debugMode) {
                this.debugSendToInspector(state.val);
            }
            return;
        }

        // When still in initializing: already remember current values,
        // but data structures are initialized elsewhere
        if (!this.statesInitDone) {
            if (state) {
                this.states[id] = state;
            }
            return;
        }

        const oldState: ioBroker.State | null | undefined = this.states[id];
        const deleted = !state;
        if (state) {
            if (oldState) {
                // enable or disable script
                if (!state.ack && id.startsWith(this.activeStr) && this.objects[id]?.native?.script) {
                    const scriptId: string = this.objects[id].native.script;
                    const scriptObj = this.objects[scriptId] as ioBroker.ScriptObject | undefined;
                    if (
                        state.val &&
                        scriptObj?.type === 'script' &&
                        scriptObj.common?.enabled &&
                        scriptObj.common.engine === `system.adapter.${this.namespace}` &&
                        !checkIsGlobal(scriptObj)
                    ) {
                        // Already enabled => the object does not change, so restart the script directly
                        this.pauses.drop(scriptId);
                        if (!this.postponeWhileLoading(scriptId)) {
                            this.restartRunningScript(scriptId);
                        }
                    } else {
                        void this.extendForeignObject(scriptId, {
                            common: { enabled: state.val },
                        });
                    }
                }

                // monitor if the adapter is alive and send all subscriptions once more, after the adapter goes online
                if (/*oldState && */ oldState.val === false && state.val && id.endsWith('.alive')) {
                    if (this.adapterSubs[id]) {
                        const parts = id.split('.');
                        const a = `${parts[2]}.${parts[3]}`;
                        for (const sub of this.adapterSubs[id]) {
                            this.log.info(`Detected coming adapter "${a}". Send subscribe: ${sub}`);
                            this.sendTo(a, 'subscribe', sub);
                        }
                    }
                }
            } else if (/*!oldState && */ !this.stateIdSet.has(id)) {
                this.sortedInsert(id);
                this.stateIdSet.add(id);
            }
            this.states[id] = state;
        } else {
            if (oldState) {
                delete this.states[id];
            }
            state = {} as ioBroker.State;
            const pos = this.binaryIndexOf(this.stateIds, id);
            if (pos !== -1) {
                this.stateIds.splice(pos, 1);
                this.stateIdSet.delete(id);
            }
        }

        const listeners = this.readinessListeners.get(id);
        if (listeners) {
            // a listener may end itself or others while it is called
            for (const listener of [...listeners]) {
                listener(deleted ? null : state);
            }
        }

        // Collect matching subscriptions:
        // 1. O(1) exact-id map lookup – only buckets for this specific state id
        // 2. Linear scan over wildcard/regex subscriptions (unavoidable)
        // EventObj is created lazily – only when at least one subscription must be dispatched.
        const exactSubs = this.subscriptionsMap.get(id);
        const wildcardSubs = this.subscriptionsWildcard;
        const hasWork = (exactSubs && exactSubs.length > 0) || wildcardSubs.length > 0;

        if (!hasWork) {
            return;
        }

        let _eventObj: EventObj | null = null;
        const getEvent = (): EventObj => {
            if (!_eventObj) {
                _eventObj = createEventObject(
                    this.context,
                    id,
                    this.convertBackStringifiedValues(id, state),
                    this.convertBackStringifiedValues(id, oldState),
                );
            }
            return _eventObj;
        };

        if (exactSubs) {
            for (let i = 0, l = exactSubs.length; i < l; i++) {
                const sub = exactSubs[i];
                if (sub?.patternCompareFunctions && patternMatching(getEvent(), sub.patternCompareFunctions)) {
                    try {
                        sub.callback(getEvent());
                    } catch (err: any) {
                        this.log.error(`Error in callback: ${err.toString()}`);
                    }
                }
            }
        }

        // if this state matches any subscriptions
        for (let i = 0, l = wildcardSubs.length; i < l; i++) {
            const sub = wildcardSubs[i];
            if (sub?.patternCompareFunctions && patternMatching(getEvent(), sub.patternCompareFunctions)) {
                try {
                    sub.callback(getEvent());
                } catch (err: any) {
                    this.log.error(`Error in callback: ${err.toString()}`);
                }
            }
        }
    }

    onFileChange(id: string, fileName: string, size: number | null): void {
        // if this file matches any subscriptions
        for (let i = 0, l = this.subscriptionsFile.length; i < l; i++) {
            const sub = this.subscriptionsFile[i];
            if (sub && fileMatching(sub, id, fileName)) {
                try {
                    sub.callback(id, fileName, size, sub.withFile);
                } catch (err: any) {
                    this.log.error(`Error in callback: ${err.toString()}`);
                }
            }
        }
    }

    async onUnload(callback: () => void): Promise<void> {
        try {
            // Do not wait for it: the inspector needs a moment to stop the debugged process, and it does that by
            // itself as soon as the connection to this process is gone. The shutdown must not be delayed by it.
            void this.debugStop();
            this.stopTimeSchedules();
            this.mirror?.destroy();
            if (this.setStateCountCheckInterval) {
                clearInterval(this.setStateCountCheckInterval);
                this.setStateCountCheckInterval = null;
            }
            await this.ai.stop();
            this.secretsManager.destroy();
            if (this.editorCheckInterval) {
                clearInterval(this.editorCheckInterval);
                this.editorCheckInterval = null;
            }
            this.tsServer.destroy();
            jsDeclarationServer.destroy();
            const wereWaiting = this.waitingScripts.size > 0;
            this.pauses.close();
            await this.stopAllScripts();
            if (this.waitingScriptsTimer) {
                clearTimeout(this.waitingScriptsTimer);
                this.waitingScriptsTimer = null;
            }
            if (wereWaiting) {
                await this.setState('info.waitingScripts', '{}', true);
            }
            await this.context.runStatistics?.stop();
        } catch (err: unknown) {
            this.log.error(`Error during unload: ${(err as Error).message}`);
        } finally {
            if (typeof callback === 'function') {
                callback();
            }
        }
    }

    async onReady(): Promise<void> {
        this.errorLogFunction = this.log;
        this.context.errorLogFunction = this.log;
        this.config.maxSetStatePerMinute = parseInt(this.config.maxSetStatePerMinute as unknown as string, 10) || 1000;
        this.config.maxTriggersPerScript = parseInt(this.config.maxTriggersPerScript as unknown as string, 10) || 100;

        if (this.supportsFeature?.('PLUGINS')) {
            const sentryInstance: InstanceType<typeof SentryPlugin> = this.getPluginInstance('sentry') as InstanceType<
                typeof SentryPlugin
            >;
            if (sentryInstance) {
                const Sentry = sentryInstance.getSentryObject();
                Sentry?.withScope(scope => {
                    scope.addEventProcessor((event, _hint) => {
                        if (event.exception?.values?.[0]) {
                            const eventData = event.exception.values[0];
                            if (
                                eventData.stacktrace?.frames &&
                                Array.isArray(eventData.stacktrace.frames) &&
                                eventData.stacktrace.frames.length
                            ) {
                                // Exclude event if script Marker is included
                                if (
                                    eventData.stacktrace.frames.find(frame =>
                                        frame.filename?.includes(SCRIPT_CODE_MARKER),
                                    )
                                ) {
                                    return null;
                                }
                                // Exclude event if own directory is included but not inside own node_modules
                                const ownNodeModulesDir = join(__dirname, 'node_modules');
                                if (
                                    !eventData.stacktrace.frames.find(
                                        frame =>
                                            frame.filename?.includes(__dirname) &&
                                            !frame.filename.includes(ownNodeModulesDir),
                                    )
                                ) {
                                    return null;
                                }
                                // We have exception data and did not sort it out, so report it
                                return event;
                            }
                        }

                        // No exception in it ... do not report
                        return null;
                    });
                });
            }
        }

        // On the slave of a redundant pair everything is loaded, but no script runs until its host is the master.
        // The packages for the scripts come first: npm can need minutes, and then nobody has to wait for it
        const { redundancy } = this as { redundancy?: { role: string; whenActive?: () => Promise<void> } };
        if (redundancy?.role === 'slave') {
            await this.installLibraries();
            this.librariesInstalled = !this.libraryProblems.size;
        }
        await redundancy?.whenActive?.();

        await this.main();
    }

    /**
     * Whether the user a message was sent on behalf of may have code executed here.
     *
     * `obj.user` arrives with js-controller 7.2.5 and newer: a socket server such as `admin` or `web`
     * puts the authenticated user of the connection there, and a socket client cannot set it itself.
     * Where it is missing - an older controller, a script, an adapter that names nobody - nothing is
     * checked and everything stays as it was.
     *
     * The right asked for is the one `cmdExec` is checked against: running a script here is running
     * code on this host, whatever the ACL of the single objects it then touches says.
     *
     * @param obj the incoming message
     */
    /**
     * Stops a script and starts it again. Several calls in a row - object changes in fast frequency -
     * start it only once, after the last stop.
     */
    private restartRunningScript(id: string): void {
        this.stopCounters[id] = this.stopCounters[id] ? this.stopCounters[id] + 1 : 1;
        void this.stopScript(id).then(() => {
            if (!--this.stopCounters[id]) {
                void this.loadScriptById(id);
            }
        });
    }

    /**
     * The message `restartScript` (`{ script: 'script.js.…' }`): restarts a script of this instance
     * that runs. A global script is part of every script, so for it the caller restarts the whole
     * instance (`result: 'instance'`). The user who sent it - where the controller names one - needs
     * the right to write objects, as for the `enabled: true` the editor wrote before.
     */
    private async restartScriptFor(obj: ioBroker.Message): Promise<{ result?: 'script' | 'instance'; error?: string }> {
        const id: unknown = obj.message?.script;
        if (typeof id !== 'string' || !id.startsWith(SCRIPT_CODE_MARKER)) {
            return { error: 'No script given' };
        }
        const user = (obj as { user?: string }).user;
        let scriptObj: ioBroker.ScriptObject | null | undefined;
        try {
            if (user) {
                const permissions = await this.calculatePermissionsAsync(user, {
                    restartScript: { type: 'object', operation: 'write' },
                } as const);
                if (!permissions?.object?.write) {
                    return { error: `User "${user}" has no permission to restart scripts` };
                }
            }
            scriptObj = (await this.getForeignObjectAsync(id)) as ioBroker.ScriptObject | null | undefined;
        } catch (e) {
            return { error: `Cannot restart "${id}": ${e instanceof Error ? e.message : String(e)}` };
        }
        if (scriptObj?.type !== 'script' || scriptObj.common?.engine !== `system.adapter.${this.namespace}`) {
            return { error: `Script "${id}" does not belong to ${this.namespace}` };
        }
        if (!scriptObj.common.enabled) {
            return { error: `Script "${id}" is not running` };
        }
        if (checkIsGlobal(scriptObj)) {
            return { result: 'instance' };
        }
        this.pauses.drop(id);
        if (!this.postponeWhileLoading(id)) {
            this.restartRunningScript(id);
        }
        return { result: 'script' };
    }

    /**
     * The messages `pauseScript` and `resumeScript` of the editor or of a script in another instance (#2569). The
     * user who sent it needs the right to write objects, as for `restartScript`, and to read the states of the
     * condition: otherwise the pause would tell their values.
     *
     * @param obj the message, `{ script, options, by }`
     */
    private async pauseScriptFor(
        obj: ioBroker.Message,
    ): Promise<{ result?: PauseResult | { resumed: boolean }; error?: string }> {
        const message = (obj.message || {}) as { script?: unknown; options?: { until?: unknown }; by?: unknown };
        const id = message.script;
        if (typeof id !== 'string' || !id.startsWith(SCRIPT_CODE_MARKER)) {
            return { error: 'No script given' };
        }
        const user = (obj as { user?: string }).user as ioBroker.ObjectIDs.User | undefined;
        try {
            if (user) {
                const permissions = await this.calculatePermissionsAsync(user, {
                    pauseScript: { type: 'object', operation: 'write' },
                } as const);
                if (!permissions?.object?.write) {
                    return { error: `User "${user}" has no permission to pause scripts` };
                }
            }
            if (obj.command === 'resumeScript') {
                return { result: { resumed: await this.resumeScript(id) } };
            }
            const until = message.options?.until;
            if (user && until) {
                for (const condition of Array.isArray(until) ? until : [until]) {
                    const stateId = (condition as { id?: unknown } | null)?.id;
                    if (typeof stateId === 'string') {
                        await this.getForeignStateAsync(stateId, { user });
                    }
                }
            }
            const by = typeof message.by === 'string' && message.by ? message.by : user || obj.from;
            return { result: await this.pauseScript(id, message.options, by) };
        } catch (e) {
            return { error: e instanceof Error ? e.message : String(e) };
        }
    }

    /**
     * Ends the current run of a script of this instance and starts it anew later, see {@link ScriptPauses}
     *
     * @param id the ID of the script
     * @param options when the pause ends
     * @param by who pauses it
     */
    private pauseScript(id: string, options: unknown, by?: string): Promise<PauseResult> {
        return this.pauses.pause(id, options, by);
    }

    /**
     * Ends the pause of a script of this instance now
     *
     * @param id the ID of the script
     * @returns false if it was not paused
     */
    private resumeScript(id: string): Promise<boolean> {
        return this.pauses.resume(id);
    }

    /**
     * While main() still loads the scripts, a script is not started or stopped here: the global scripts may
     * not be ready yet, and main() loads the script anyway. The ID is remembered, main() checks it afterwards (#2561).
     *
     * @param id The ID of the script
     * @returns true if the start or stop was postponed
     */
    private postponeWhileLoading(id: string): boolean {
        if (this.scriptsLoaded) {
            return false;
        }
        this.log.debug(`${id}: scripts are still being loaded, the script is checked afterwards`);
        this.scriptsChangedWhileLoading.add(id);
        return true;
    }

    /**
     * Brings the scripts, that were started, stopped or changed while main() loaded the scripts, to the
     * state of their current object: each one runs once if it is enabled for this instance (#2561).
     *
     * @param loadedWith The objects main() loaded the scripts with
     */
    private async checkScriptsChangedWhileLoading(loadedWith: Map<string, ioBroker.ScriptObject>): Promise<void> {
        const ids = [...this.scriptsChangedWhileLoading];
        this.scriptsChangedWhileLoading.clear();
        for (const id of ids) {
            const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
            const ownScript =
                obj?.type === 'script' &&
                obj.common?.engine === `system.adapter.${this.namespace}` &&
                !checkIsGlobal(obj);
            const shouldRun = ownScript && !!obj?.common?.enabled;
            const formerObj = loadedWith.get(id);
            // a script that waits for its start condition or is paused is loaded too
            const isLoaded = (): boolean => !!this.scripts[id] || this.waitingScripts.has(id) || this.pauses.has(id);
            if (shouldRun && !isLoaded()) {
                await this.loadScriptById(id);
            } else if (!shouldRun && isLoaded()) {
                await this.stopScript(id);
            } else if (shouldRun && obj && formerObj && scriptChanged(obj, formerObj)) {
                // the source changed while it was loaded
                this.restartRunningScript(id);
                continue;
            }
            if (ownScript) {
                const idActive = `scriptEnabled.${id.substring(SCRIPT_CODE_MARKER.length)}`;
                await this.setState(idActive, isLoaded(), true);
            }
        }
    }

    private async mayExecuteFor(obj: ioBroker.Message): Promise<string | null> {
        // `user` is not in the older `@iobroker/types` this adapter builds against
        const user = (obj as { user?: string }).user;
        if (!user) {
            return null;
        }
        try {
            const permissions = await this.calculatePermissionsAsync(user, {
                cmdExec: { type: 'other', operation: 'execute' },
            } as const);
            if (permissions?.other?.execute) {
                return null;
            }
            return `User "${user}" has no permission to execute scripts`;
        } catch (e) {
            return `Cannot check the permissions of "${user}": ${e instanceof Error ? e.message : String(e)}`;
        }
    }

    /**
     * Warns about the one setup that the fix for #2369 stops working.
     *
     * Until 10.1.3 a custom OpenAI-compatible endpoint was addressed as `provider: 'openai'`, so its
     * requests were signed with the OpenAI key and routed to the custom URL. The documented
     * workaround was therefore to put the *custom* endpoint's key into the OpenAI field. Both halves
     * of that are gone now - the two providers no longer share a key or a URL - and such a setup
     * would silently start answering 401. Deliberately no fallback to `gptKey`: that is what used to
     * hand a real OpenAI key to a third-party host.
     */
    private warnAboutMisplacedCustomAiKey(): void {
        // the own fields do not count while the system-wide AI settings are used
        if (!(this.config.gptBaseUrl || '').trim() || this.config.credentialType === 'system') {
            return;
        }
        const settings = jsAiSettings(this.config);
        const of = settings.credentialType === 'manager' ? settings.credentialIds : settings.keys;
        if (!of.custom && of.openai) {
            this.log.warn(
                `A custom AI endpoint ("${this.config.gptBaseUrl}") is configured, but its own API key is empty. ` +
                    `Requests to it are no longer signed with the OpenAI key - move the key of that endpoint into ` +
                    `the "API key (optional)" field of the adapter settings.`,
            );
        }
    }

    /**
     * Where the scripts of this instance use states and objects: the IDs in their sources, what the running scripts
     * subscribed and what the scripts read and wrote since the start of the instance. The answer to `getStateUsages`
     * (`StateUsagesAnswer` of `@iobroker/types`).
     *
     * @param request `{ids?, lang?}`: only the usages of these IDs, including the patterns that match one of them
     */
    getStateUsages(request: { ids?: unknown; lang?: ioBroker.Languages } | null | undefined): {
        version: 1;
        usages: StateUsage[];
        error?: string;
    } {
        if (!this.objectsInitDone) {
            return { version: 1, usages: [], error: 'The instance is still starting' };
        }
        const started = Date.now();
        const lang = request?.lang || this.language || 'en';
        const nameOf = (obj: ioBroker.Object | undefined, id: string): string => {
            const name = obj?.common?.name;
            if (name && typeof name === 'object') {
                return name[lang] || name.en || id.split('.').pop() || id;
            }
            return name || id.split('.').pop() || id;
        };

        const engine = `system.adapter.${this.namespace}`;
        const scripts: ScriptInfo[] = [];
        const scriptIds = new Set<string>();
        const limited: string[] = [];
        for (const id in this.objects) {
            if (!id.startsWith(SCRIPT_CODE_MARKER)) {
                continue;
            }
            const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
            if (obj?.type !== 'script' || obj.common?.engine !== engine) {
                continue;
            }
            scriptIds.add(id);
            let source = typeof obj.common.source === 'string' ? obj.common.source : '';
            const isProtected = !!(obj.native as { protected?: boolean } | undefined)?.protected;
            if (isProtected) {
                // without the password only the subscriptions of the running script are known
                source = this.password && source ? decryptText(this.password, source) : '';
            }
            // the folders between "script.js" and the script
            const parts = id.split('.');
            const path: string[] = [];
            for (let i = 3; i < parts.length; i++) {
                const folderId = parts.slice(0, i).join('.');
                path.push(nameOf(this.objects[folderId], folderId));
            }
            const recorder = this.runtimeAccesses.get(id, source);
            if (recorder?.limited) {
                limited.push(id);
            }
            scripts.push({
                id,
                path,
                name: nameOf(obj, id),
                engineType: obj.common.engineType || '',
                source,
                enabled: !!obj.common.enabled,
                protected: isProtected,
                accesses: recorder?.ids,
                startCondition: startConditionIds(obj),
            });
        }
        this.usageCache.keepOnly(scriptIds);
        this.runtimeAccesses.keepOnly(scriptIds);

        const subscriptions: RuntimeSubscription[] = [];
        for (const sub of this.context.subscriptions) {
            const id = sub.pattern?.id;
            if (!sub.name) {
                continue;
            }
            if (id instanceof RegExp) {
                subscriptions.push({ scriptId: sub.name, id: id.toString(), pattern: true });
            } else if (typeof id === 'string' && id) {
                subscriptions.push({ scriptId: sub.name, id, ...(id.includes('*') ? { pattern: true } : {}) });
            }
        }
        for (const sub of this.context.subscriptionsObject) {
            if (sub.name && typeof sub.pattern === 'string' && sub.pattern) {
                subscriptions.push({
                    scriptId: sub.name,
                    id: sub.pattern,
                    ...(sub.pattern.includes('*') ? { pattern: true } : {}),
                });
            }
        }

        const ids = Array.isArray(request?.ids)
            ? (request.ids as unknown[]).filter((id): id is string => typeof id === 'string' && !!id)
            : undefined;
        const usages = collectStateUsages({
            scripts,
            subscriptions,
            cache: this.usageCache,
            namespace: this.namespace,
            exists: id => !!this.objects[id],
            ids,
            lang,
        });
        this.log.debug(
            `getStateUsages: ${usages.length} usages in ${scripts.length} scripts in ${Date.now() - started} ms`,
        );
        if (limited.length) {
            this.log.debug(
                `getStateUsages: only the first ${MAX_RUNTIME_READS} states that these scripts read are known: ${limited.join(', ')}`,
            );
        }
        return { version: 1, usages };
    }

    /**
     * What is wrong with the scripts of this instance now, for the system health of admin (`getHealth`): from what
     * is known in memory, only the access to the mirror directory is looked at (with a time limit) and the sources
     * are searched for passwords
     *
     * @param request `{lang?}`: the language of the names of the scripts
     */
    async getHealth(request: { lang?: ioBroker.Languages } | null | undefined): Promise<HealthFinding[]> {
        // the process that debugs one script knows nothing about the others
        if (this.context.debugMode) {
            return [];
        }
        const lang = request?.lang || this.language || 'en';
        const nameOf = (id: string, obj: ioBroker.ScriptObject): string => {
            const name = obj.common.name as ioBroker.StringOrTranslated | undefined;
            return (
                (name && typeof name === 'object' ? name[lang] || name.en : name) ||
                id.substring(SCRIPT_CODE_MARKER.length)
            );
        };
        const engine = `system.adapter.${this.namespace}`;
        const scripts: HealthScript[] = [];
        const ids = new Set([...this.scriptProblems.keys(), ...this.nanDelayScripts, ...Object.keys(this.scripts)]);
        for (const id of ids) {
            const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
            if (obj?.type !== 'script' || obj.common?.engine !== engine || checkIsGlobal(obj)) {
                // deleted or moved to another instance
                if (!this.scripts[id]) {
                    this.scriptProblems.delete(id);
                    this.nanDelayScripts.delete(id);
                }
                continue;
            }
            if (!obj.common.enabled) {
                continue;
            }
            const running = !!this.scripts[id] && !this.scripts[id].stopped;
            const deprecated = running ? this.scripts[id].deprecated : undefined;
            const problem = this.scriptProblems.get(id);
            const nanDelay = this.nanDelayScripts.has(id);
            if (!problem && !nanDelay && !deprecated?.size) {
                continue;
            }
            scripts.push({
                id,
                name: nameOf(id, obj),
                running,
                problem,
                nanDelay,
                deprecated: deprecated ? [...deprecated] : undefined,
            });
        }

        let mirror: MirrorProblem | null = null;
        if (this.mirrorForbidden) {
            mirror = { kind: 'forbidden', path: this.config.mirrorPath };
        } else if (this.mirror) {
            mirror = await this.mirror.getProblem();
        }

        // also the scripts that are switched off and the global ones: every backup has them too
        const plainSecrets: HealthPlainSecrets[] = [];
        let read = 0;
        for (const id of Object.keys(this.objects)) {
            const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
            const source: unknown = obj?.type === 'script' && obj.common?.engine === engine && obj.common.source;
            // the source of a protected script is encrypted
            if (!obj || typeof source !== 'string' || (obj.native as { protected?: boolean } | undefined)?.protected) {
                continue;
            }
            read += source.length;
            if (read > SOURCE_PAUSE) {
                // the scripts go first: on a slow host they would wait for a big search
                read = 0;
                await new Promise<void>(resolve => setImmediate(resolve));
            }
            const found = findPlainSecrets(source, obj.common.engineType);
            if (found.lines.length || found.hidden) {
                plainSecrets.push({ id, name: nameOf(id, obj), ...found });
            }
        }

        return healthFindings({
            scripts,
            plainSecrets,
            globalScripts: this.globalScriptProblems,
            libraries: [...this.libraryProblems].map(([name, detail]) => ({ name, detail })),
            mirror,
        });
    }

    /**
     * Remembers why an enabled script does not run, for {@link getHealth}
     *
     * @param id the ID of the script
     * @param kind why
     * @param detail the error
     */
    private noteScriptProblem(id: string, kind: ScriptProblemKind, detail?: string): void {
        // the scripts run once by the message "execute" have no object
        if (id.startsWith(SCRIPT_CODE_MARKER) && !id.startsWith(EXECUTE_SCRIPT_MARKER)) {
            this.scriptProblems.set(id, { kind, detail });
        }
    }

    /**
     * An error in one line, with the place in the script if the stack names it, e.g.
     * `script.js.common.Test:3:7: TypeError: x is not a function`. The error may come from the context of a script,
     * so it is not checked with `instanceof Error`.
     *
     * @param err what was thrown
     * @param fixLine corrects the line number of the place, default: without the lines of the global scripts
     */
    private errorDetail(err: unknown, fixLine: (where: string) => string = where => this.fixLineNo(where)): string {
        const error = err as { name?: unknown; message?: unknown; stack?: unknown } | null | undefined;
        if (typeof error?.message !== 'string') {
            return String(err);
        }
        const text =
            typeof error.name === 'string' && error.name && error.name !== 'Error'
                ? `${error.name}: ${error.message}`
                : error.message;
        const where =
            typeof error.stack === 'string' ? error.stack.match(/script\.js\.[^\s():]+:\d+(?::\d+)?/)?.[0] : undefined;
        return where ? `${fixLine(where)}: ${text}` : text;
    }

    /**
     * Remembers a global script with an error, for {@link getHealth}. Global scripts are read only when the
     * instance starts, so this stays true until the next start.
     *
     * @param obj the global script
     * @param kind `syntax` - no script can start, `compile` - the TypeScript is left out
     * @param detail the error
     */
    private noteGlobalScriptProblem(obj: ioBroker.ScriptObject, kind: 'syntax' | 'compile', detail?: string): void {
        const name = obj.common?.name as ioBroker.StringOrTranslated | undefined;
        this.globalScriptProblems.push({
            id: obj._id,
            name:
                (name && typeof name === 'object' ? name[this.language || 'en'] || name.en : name) ||
                obj._id.substring(SCRIPT_CODE_MARKER.length),
            kind,
            detail,
        });
    }

    onMessage(obj: ioBroker.Message): void {
        // the AI commands, also under the names the editor used before `ai-core`
        if (this.ai.handleMessage(obj)) {
            return;
        }
        switch (obj?.command) {
            case 'help': {
                // a description of all messages for AI agents and scripts
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, { help: HELP, commands: COMMANDS }, obj.callback);
                }
                break;
            }

            // process messageTo commands
            case 'toScript':
            case 'jsMessageBus':
                if (
                    obj.message &&
                    (obj.message.instance === null ||
                        obj.message.instance === undefined ||
                        `javascript.${obj.message.instance}` === this.namespace ||
                        obj.message.instance === this.namespace)
                ) {
                    Object.keys(this.messageBusHandlers).forEach(name => {
                        // the script name could be script.js.xxx or only xxx
                        if (
                            (!obj.message.script || obj.message.script === name) &&
                            this.messageBusHandlers[name][obj.message.message]
                        ) {
                            this.messageBusHandlers[name][obj.message.message].forEach(handler => {
                                const sandbox = handler.sandbox;

                                if (sandbox.verbose) {
                                    sandbox.log(`onMessage: ${JSON.stringify(obj.message)}`, 'info');
                                }

                                try {
                                    this.callTrigger(name, () =>
                                        handler.cb.call(sandbox, obj.message.data, (result: any) => {
                                            if (sandbox.verbose) {
                                                sandbox.log(`onMessage result: ${JSON.stringify(result)}`, 'info');
                                            }

                                            if (obj.callback) {
                                                this.sendTo(obj.from, obj.command, result, obj.callback);
                                            }
                                        }),
                                    );
                                } catch (err: unknown) {
                                    void this.setState(
                                        `scriptProblem.${name.substring(SCRIPT_CODE_MARKER.length)}`,
                                        true,
                                        true,
                                    );
                                    this.logError(name, 'Error in callback:', err as Error);
                                }
                            });
                        }
                    });
                }
                break;

            case 'editorPing': {
                // A script editor says it is still open. As long as that is the case, the type
                // definitions and the compilers stay in memory, so saving a script stays fast.
                this.editorOnlineUntil = Date.now() + EDITOR_ONLINE_TIMEOUT_MS;
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, { ok: true }, obj.callback);
                }
                break;
            }

            case 'loadTypings': {
                // The editor is asking - now the type definitions are worth their memory
                this.editorOnlineUntil = Date.now() + EDITOR_ONLINE_TIMEOUT_MS;
                this.prepareTypings(false);

                // Load typings for the editor
                const typings: Record<string, string> = {};

                // try to load TypeScript lib files from disk
                try {
                    const typescriptLibs = resolveTypescriptLibs(getTargetTsLib(this.config));
                    Object.assign(typings, typescriptLibs);
                } catch {
                    /* ok, no lib then */
                }

                // provide the already-loaded ioBroker typings and global script declarations
                Object.assign(typings, tsAmbient);

                // also provide the known global declarations for each global script
                for (const globalScriptPaths of Object.keys(this.knownGlobalDeclarationsByScript)) {
                    typings[`${globalScriptPaths}.d.ts`] = this.knownGlobalDeclarationsByScript[globalScriptPaths];
                }

                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, { typings }, obj.callback);
                }
                break;
            }

            case 'calcAstroAll': {
                if (obj.message) {
                    const sunriseOffset =
                        parseInt(
                            obj.message.sunriseOffset === undefined
                                ? this.config.sunriseOffset
                                : obj.message.sunriseOffset,
                            10,
                        ) || 0;
                    const sunsetOffset =
                        parseInt(
                            obj.message.sunsetOffset === undefined
                                ? this.config.sunsetOffset
                                : obj.message.sunsetOffset,
                            10,
                        ) || 0;
                    const longitude =
                        parseFloat(
                            obj.message.longitude === undefined ? this.config.longitude : obj.message.longitude,
                        ) || 0;
                    const latitude =
                        parseFloat(obj.message.latitude === undefined ? this.config.latitude : obj.message.latitude) ||
                        0;
                    const today = getAstroStartOfDay();
                    let astroEvents: GetTimesResult & { nextSunrise: Date; nextSunset: Date } = {} as GetTimesResult & {
                        nextSunrise: Date;
                        nextSunset: Date;
                    };
                    try {
                        astroEvents = this.mods.suncalc.getTimes(today, latitude, longitude);
                    } catch (err: unknown) {
                        this.log.error(`Cannot calculate astro data: ${err as Error}`);
                    }
                    if (astroEvents) {
                        try {
                            astroEvents.nextSunrise = this.getAstroEvent(
                                today,
                                obj.message.sunriseEvent || this.config.sunriseEvent,
                                obj.message.sunriseLimitStart || this.config.sunriseLimitStart,
                                obj.message.sunriseLimitEnd || this.config.sunriseLimitEnd,
                                sunriseOffset,
                                false,
                                latitude,
                                longitude,
                                true,
                            );
                            astroEvents.nextSunset = this.getAstroEvent(
                                today,
                                obj.message.sunsetEvent || this.config.sunsetEvent,
                                obj.message.sunsetLimitStart || this.config.sunsetLimitStart,
                                obj.message.sunsetLimitEnd || this.config.sunsetLimitEnd,
                                sunsetOffset,
                                true,
                                latitude,
                                longitude,
                                true,
                            );
                        } catch (err: unknown) {
                            this.log.error(`Cannot calculate astro data: ${err as Error}`);
                        }
                    }

                    const result: Record<string, { isValidDate: boolean; serverTime: string; date: string }> = {};
                    const keys = Object.keys(astroEvents).sort(
                        (a, b) =>
                            (astroEvents as unknown as Record<string, number>)[a] -
                            (astroEvents as unknown as Record<string, number>)[b],
                    );
                    keys.forEach(key => {
                        const validDate =
                            (astroEvents as unknown as Record<string, number | null>)[key] !== null &&
                            !isNaN((astroEvents as unknown as Record<string, Date>)[key].getTime());

                        result[key] = {
                            isValidDate: validDate,
                            serverTime: validDate
                                ? formatHoursMinutesSeconds((astroEvents as unknown as Record<string, Date>)[key])
                                : 'n/a',
                            date: validDate
                                ? (astroEvents as unknown as Record<string, Date>)[key].toISOString()
                                : 'n/a',
                        };
                    });

                    if (obj.callback) {
                        this.sendTo(obj.from, obj.command, result, obj.callback);
                    }
                }
                break;
            }

            case 'calcAstro': {
                if (obj.message) {
                    const longitude =
                        parseFloat(
                            obj.message.longitude === undefined ? this.config.longitude : obj.message.longitude,
                        ) || 0;
                    const latitude =
                        parseFloat(obj.message.latitude === undefined ? this.config.latitude : obj.message.latitude) ||
                        0;
                    const today = getAstroStartOfDay();

                    const sunriseEvent = obj.message?.sunriseEvent || this.config.sunriseEvent;
                    const sunriseLimitStart = obj.message?.sunriseLimitStart || this.config.sunriseLimitStart;
                    const sunriseLimitEnd = obj.message?.sunriseLimitEnd || this.config.sunriseLimitEnd;
                    const sunriseOffset =
                        parseInt(
                            obj.message.sunriseOffset === undefined
                                ? this.config.sunriseOffset
                                : obj.message.sunriseOffset,
                            10,
                        ) || 0;
                    const nextSunrise = this.getAstroEvent(
                        today,
                        sunriseEvent,
                        sunriseLimitStart,
                        sunriseLimitEnd,
                        sunriseOffset,
                        false,
                        latitude,
                        longitude,
                        true,
                    );

                    const sunsetEvent = obj.message?.sunsetEvent || this.config.sunsetEvent;
                    const sunsetLimitStart = obj.message?.sunsetLimitStart || this.config.sunsetLimitStart;
                    const sunsetLimitEnd = obj.message?.sunsetLimitEnd || this.config.sunsetLimitEnd;
                    const sunsetOffset =
                        parseInt(
                            obj.message.sunsetOffset === undefined
                                ? this.config.sunsetOffset
                                : obj.message.sunsetOffset,
                            10,
                        ) || 0;
                    const nextSunset = this.getAstroEvent(
                        today,
                        sunsetEvent,
                        sunsetLimitStart,
                        sunsetLimitEnd,
                        sunsetOffset,
                        true,
                        latitude,
                        longitude,
                        true,
                    );

                    const validDateSunrise = nextSunrise !== null && !isNaN(nextSunrise.getTime());
                    const validDateSunset = nextSunset !== null && !isNaN(nextSunset.getTime());

                    this.log.debug(
                        `calcAstro sunrise: ${sunriseEvent} -> start ${sunriseLimitStart}, end: ${sunriseLimitEnd}, offset: ${sunriseOffset} - ${validDateSunrise ? nextSunrise.toISOString() : 'n/a'}`,
                    );
                    this.log.debug(
                        `calcAstro sunset:  ${sunsetEvent} -> start ${sunsetLimitStart}, end: ${sunsetLimitEnd}, offset: ${sunsetOffset} - ${validDateSunset ? nextSunset.toISOString() : 'n/a'}`,
                    );

                    if (obj.callback) {
                        this.sendTo(
                            obj.from,
                            obj.command,
                            {
                                nextSunrise: {
                                    isValidDate: validDateSunrise,
                                    serverTime: validDateSunrise ? formatHoursMinutesSeconds(nextSunrise) : 'n/a',
                                    date: nextSunrise.toISOString(),
                                },
                                nextSunset: {
                                    isValidDate: validDateSunset,
                                    serverTime: validDateSunset ? formatHoursMinutesSeconds(nextSunset) : 'n/a',
                                    date: nextSunset.toISOString(),
                                },
                            },
                            obj.callback,
                        );
                    }
                }
                break;
            }

            case 'debug': {
                if (!this.context.debugMode) {
                    this.debugStart(obj.message);
                }
                break;
            }

            case 'debugStop': {
                if (!this.context.debugMode) {
                    void this.debugStop().then(() => console.log('stopped'));
                }
                break;
            }

            case 'rulesOn': {
                this.context.rulesOpened = obj.message;
                console.log(`Enable messaging for ${this.context.rulesOpened}`);
                break;
            }

            case 'fbdWatch': {
                // An editor shows a function block diagram online. While it keeps asking, the runtime
                // of the script sends snapshots to `debug.fbd`; a window that just goes away is
                // forgotten after FBD_WATCH_TIMEOUT_MS. `full`: a new viewer, who needs everything once.
                // `path`: the instance of a user block whose inside the editor shows, like `b3/b7`.
                const { script, watch, full, path } = (obj.message || {}) as {
                    script?: string;
                    watch?: boolean;
                    full?: boolean;
                    path?: string;
                };
                if (typeof script === 'string') {
                    if (watch) {
                        const current = this.context.fbdWatch.get(script);
                        const until = Date.now() + FBD_WATCH_TIMEOUT_MS;
                        // several editors may look into several instances
                        const paths = current?.paths || new Map<string, number>();
                        if (typeof path === 'string' && path) {
                            paths.set(path, until);
                        }
                        this.context.fbdWatch.set(script, {
                            until,
                            viewer: !current || full ? ++this.fbdViewers : current.viewer,
                            paths,
                        });
                    } else {
                        this.context.fbdWatch.delete(script);
                    }
                }
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, { ok: true }, obj.callback);
                }
                break;
            }

            case 'fbdDebug': {
                // The online view forces values, sets breakpoints or steps through a diagram. The
                // runtime of the script does it and answers with how it stands now.
                const { script, ...command } = (obj.message || {}) as { script?: string } & FbDebugCommand;
                const handler = typeof script === 'string' ? this.context.fbdDebug.get(script) : undefined;
                let result: { status: FbDebugStatus } | { error: string };
                if (!handler) {
                    result = { error: 'The diagram does not run' };
                } else if (!this.context.fbdWatch.has(script!)) {
                    // everything the online view sets ends with it
                    result = { error: 'The diagram is not shown online' };
                } else {
                    try {
                        result = { status: handler(command) };
                    } catch (error: unknown) {
                        result = { error: (error as Error).message };
                    }
                }
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, result, obj.callback);
                }
                break;
            }

            case 'rulesOff': {
                // maybe if (context.rulesOpened === obj.message)
                console.log(`Disable messaging for ${this.context.rulesOpened}`);
                this.context.rulesOpened = null;
                break;
            }

            case 'getScriptVersions': {
                // The stored versions of one script, without their sources - the list must stay
                // cheap, a history of 30 Blockly versions is megabytes
                void (async () => {
                    if (!obj.callback) {
                        return;
                    }
                    const scriptId = (obj.message?.id || '').toString();
                    if (!scriptId) {
                        this.sendTo(obj.from, obj.command, { error: 'No script ID provided' }, obj.callback);
                        return;
                    }
                    const versions = await this.readScriptVersions(scriptId);
                    this.sendTo(obj.from, obj.command, { versions }, obj.callback);
                })();
                break;
            }

            case 'getScriptVersion': {
                // The source of one stored version, fetched when it is actually looked at
                void (async () => {
                    if (!obj.callback) {
                        return;
                    }
                    const scriptId = (obj.message?.id || '').toString();
                    const ts = parseInt(obj.message?.ts as string, 10);
                    if (!scriptId || isNaN(ts)) {
                        this.sendTo(obj.from, obj.command, { error: 'No script ID or timestamp' }, obj.callback);
                        return;
                    }
                    try {
                        const raw = await this.readFileAsync(this.namespace, versionPath(scriptId, ts));
                        const source = fileToString(raw);
                        this.sendTo(obj.from, obj.command, { source }, obj.callback);
                    } catch (e) {
                        this.sendTo(
                            obj.from,
                            obj.command,
                            { error: `Cannot read the version: ${e instanceof Error ? e.message : String(e)}` },
                            obj.callback,
                        );
                    }
                })();
                break;
            }

            case 'getHistoryUsage': {
                // Read by the overview in the adapter settings (`textSendTo` with container html)
                void (async () => {
                    if (!obj.callback) {
                        return;
                    }
                    try {
                        this.sendTo(obj.from, obj.command, await this.collectHistoryUsage(), obj.callback);
                    } catch (e) {
                        this.sendTo(
                            obj.from,
                            obj.command,
                            { error: `Cannot read the history: ${e instanceof Error ? e.message : String(e)}` },
                            obj.callback,
                        );
                    }
                })();
                break;
            }

            case 'deleteHistory': {
                // One version, the history of one script, or every history without a script
                void (async () => {
                    if (!obj.callback) {
                        return;
                    }
                    const scriptId = (obj.message?.id || '').toString();
                    const orphans = !!obj.message?.orphans;
                    // Wiping every history is a deliberate request, never the default of a
                    // message that forgot to say what it meant
                    const all = !!obj.message?.all;
                    if (!scriptId && !orphans && !all) {
                        this.sendTo(obj.from, obj.command, { error: 'No script ID provided' }, obj.callback);
                        return;
                    }
                    try {
                        const ts = parseInt(obj.message?.ts as string, 10);
                        const result = await this.deleteHistory({
                            ...(scriptId ? { id: scriptId } : {}),
                            ...(isNaN(ts) ? {} : { ts }),
                            ...(orphans ? { orphans: true } : {}),
                            ...(all ? { all: true } : {}),
                        });
                        this.sendTo(obj.from, obj.command, result, obj.callback);
                    } catch (e) {
                        this.sendTo(
                            obj.from,
                            obj.command,
                            { error: `Cannot delete: ${e instanceof Error ? e.message : String(e)}` },
                            obj.callback,
                        );
                    }
                })();
                break;
            }

            case 'getRecipes': {
                // The catalog of the recipes for the editor: from the URL of the settings, without
                // internet the copy in the file storage of the instance
                void this.getRecipeCatalog()
                    .get(this.config.recipesUrl, !!obj.message?.force)
                    .then(answer => obj.callback && this.sendTo(obj.from, obj.command, answer, obj.callback));
                break;
            }

            case 'getStateUsages': {
                // admin asks where the scripts use states and objects (common.supportedMessages.stateUsages):
                // without ids for all of them whenever its object browser opens, so the answer comes from a cache
                if (obj.callback) {
                    this.sendTo(obj.from, obj.command, this.getStateUsages(obj.message), obj.callback);
                }
                break;
            }

            case 'getRunStatistics': {
                if (obj.callback) {
                    // `user` is not in the older `@iobroker/types` this adapter builds against
                    void this.getRunStatistics(obj.message, (obj as { user?: string }).user)
                        .catch((err: unknown): { error: string } => ({ error: String(err) }))
                        .then(answer => this.sendTo(obj.from, obj.command, answer, obj.callback));
                }
                break;
            }

            case 'getHealth': {
                // the system health of admin 8.4 (common.supportedMessages.health) asks during its deep check: the
                // answer comes from what the instance already knows
                if (obj.callback) {
                    void this.getHealth(obj.message)
                        .catch((err: unknown): { error: string } => ({ error: String(err) }))
                        .then(answer => this.sendTo(obj.from, obj.command, answer, obj.callback));
                }
                break;
            }

            case 'getIoBrokerDataDir': {
                if (obj.callback) {
                    this.sendTo(
                        obj.from,
                        obj.command,
                        {
                            dataDir: getAbsoluteDefaultDataDir(),
                            sep,
                        },
                        obj.callback,
                    );
                }
                break;
            }

            case 'getSecrets': {
                // Reports which credentials exist and which fields they have, so the instance
                // settings and the Blockly editor can show the available `SECRETS.<name>.<field>`
                // expressions. The decrypted values never leave the backend.
                if (obj.callback) {
                    this.sendTo(
                        obj.from,
                        obj.command,
                        {
                            enabled: this.config.enableSecrets !== false,
                            secrets: this.secretsManager.getStructure(),
                        },
                        obj.callback,
                    );
                }
                break;
            }

            case 'findPlainSecrets': {
                // The script editor asks where passwords stand in plain text in the script that is being edited
                if (obj.callback) {
                    // `user` is not in the older `@iobroker/types` this adapter builds against
                    void this.getPlainSecrets(obj.message, (obj as { user?: string }).user)
                        .catch((err: unknown): { error: string } => ({ error: String(err) }))
                        .then(answer => this.sendTo(obj.from, obj.command, answer, obj.callback));
                }
                break;
            }

            case 'prettier': {
                // Format the code with Prettier
                if (obj.message && typeof obj.message.code === 'string') {
                    try {
                        prettier
                            .format(obj.message.code, {
                                parser: obj.message.type === 'typescript' ? 'babel-ts' : 'babel',
                                printWidth: 120,
                                semi: true,
                                tabWidth: 4,
                                useTabs: false,
                                trailingComma: 'all',
                                singleQuote: true,
                                singleAttributePerLine: true,
                                endOfLine: 'lf',
                                bracketSpacing: true,
                                arrowParens: 'avoid',
                                quoteProps: 'as-needed',
                            })
                            .then(formattedCode => {
                                if (obj.callback) {
                                    this.sendTo(obj.from, obj.command, { code: formattedCode }, obj.callback);
                                } else {
                                    this.logWithLineInfo(`Formatted code:\n${formattedCode}`);
                                }
                            })
                            .catch(e => {
                                this.logError('Prettier', 'Error formatting code:', e as Error);
                                this.sendTo(obj.from, obj.command, { error: (e as Error).toString() }, obj.callback);
                            });
                    } catch (e) {
                        this.logError('Prettier', 'Error formatting code:', e as Error);
                        this.sendTo(obj.from, obj.command, { error: (e as Error).toString() }, obj.callback);
                    }
                } else {
                    this.sendTo(obj.from, obj.command, { error: 'No code provided' }, obj.callback);
                }
                break;
            }

            case 'restartScript': {
                // The restart button of the editor. Writing `enabled: true` into a script that runs
                // already changes nothing in its object, so that restarts nothing (#2423).
                void this.restartScriptFor(obj).then(result => {
                    if (obj.callback) {
                        this.sendTo(obj.from, obj.command, result, obj.callback);
                    }
                    if (result.result === 'instance') {
                        this.log.info(`Global script ${obj.message.script} restarted. Restart instance.`);
                        this.restart();
                    }
                });
                break;
            }

            case 'pauseScript':
            case 'resumeScript': {
                void this.pauseScriptFor(obj).then(result => {
                    if (obj.callback) {
                        this.sendTo(obj.from, obj.command, result, obj.callback);
                    }
                });
                break;
            }

            case 'execute': {
                if (obj.callback) {
                    /*
                     * This runs code on this host with the whole ioBroker API behind it. Anybody who
                     * may send a message here could ask for it, and the message never said on whose
                     * behalf - so there was nothing to check it against. Where the controller names
                     * the user (js-controller 7.2.5 and newer), that user needs the right a command on
                     * the host needs; where it does not, nothing changes.
                     */
                    void this.mayExecuteFor(obj)
                        .then(async error =>
                            error ? { ok: false, error, logs: [], output: '' } : await this.executeScript(obj.message),
                        )
                        .then(result => this.sendTo(obj.from, obj.command, result, obj.callback))
                        .catch(err =>
                            this.sendTo(
                                obj.from,
                                obj.command,
                                {
                                    ok: false,
                                    error: `Internal error: ${err as Error}`,
                                    logs: [],
                                    output: '',
                                },
                                obj.callback,
                            ),
                        );
                }
                break;
            }

            case 'checkScript': {
                if (obj.callback) {
                    let result: Record<string, unknown>;
                    try {
                        result = this.checkScript(obj.message);
                    } catch (err: unknown) {
                        result = { ok: false, error: `Internal error: ${err as Error}`, problems: [] };
                    }
                    this.sendTo(obj.from, obj.command, result, obj.callback);
                }
                break;
            }
        }
    }

    onLog(msg: ioBroker.LogMessage): void {
        for (const name of Object.keys(this.logSubscriptions)) {
            for (const handler of this.logSubscriptions[name]) {
                if (
                    typeof handler.cb === 'function' &&
                    (handler.severity === '*' || handler.severity === msg.severity)
                ) {
                    handler.sandbox.logHandler = handler.severity || '*';
                    this.callTrigger(name, () => handler.cb.call(handler.sandbox, msg));
                    handler.sandbox.logHandler = undefined;
                }
            }
        }

        // Special case if some script is executed now with "execute" command, and we see "script.js.__execute_X:" at the beginning
        if (this.logCollectors.length) {
            for (const logCollector of this.logCollectors) {
                if (msg.message.includes(`${logCollector.name}:`)) {
                    logCollector.collector(msg.severity as ioBroker.LogLevel, msg.message);
                }
            }
        }
    }

    /**
     * Calls the callback of a trigger of a script and counts it as one run in the statistics
     *
     * @param name ID of the script
     * @param call calls the callback and returns its result
     */
    private callTrigger(name: string, call: () => unknown): void {
        const statistics = this.context.runStatistics;
        // a script that is only executed once by a message is not in the list
        if (!statistics || !this.scripts[name]) {
            call();
            return;
        }
        try {
            statistics.run(name, 'event', call);
        } catch (err: unknown) {
            statistics.error(name);
            throw err;
        }
    }

    private callObjectTrigger(sub: SubscribeObject, id: string, obj: ioBroker.Object | null | undefined): void {
        if (sub.internal) {
            sub.callback(id, obj);
        } else {
            this.callTrigger(sub.name, () => sub.callback(id, obj));
        }
    }

    /** Starts to count the runs of the scripts, or deletes what was counted if it is switched off */
    private async startRunStatistics(): Promise<void> {
        // the process that debugs one script must not write into the files of the instance
        if (this.context.debugMode) {
            return;
        }
        const dir = join(getAbsoluteInstanceDataDir(this), 'statistics');
        const days = resolveStatisticsDays(this.config.statisticsDays);
        try {
            if (days) {
                const statistics = new RunStatistics({ dir, days, warn: text => this.log.warn(text) });
                this.context.runStatistics = statistics;
                await statistics.start();
            } else {
                await RunStatistics.clear(dir);
            }
        } catch (err: unknown) {
            this.log.warn(`Statistics of the scripts: ${err as Error}`);
        }
    }

    /**
     * How often the scripts of this instance ran and failed, by weekday and hour (message `getRunStatistics`).
     * Scripts the user may not read are left out.
     *
     * @param request `{days?}`: how many days up to now, 7 by default
     * @param user who asks, if the controller tells it
     */
    async getRunStatistics(
        request: { days?: number } | null | undefined,
        user?: string,
    ): Promise<{ enabled: boolean; keepDays: number } & Partial<RunStatisticsResult>> {
        const statistics = this.context.runStatistics;
        const keepDays = resolveStatisticsDays(this.config.statisticsDays);
        if (!statistics) {
            return { enabled: false, keepDays };
        }
        const days = Math.min(Math.max(Math.round(Number(request?.days) || 7), 1), MAX_STATISTICS_DAYS);
        const result = await onlyReadable(
            await statistics.query(days),
            user,
            async id => !!(await this.getForeignObjectAsync(id, { user: user as ioBroker.ObjectIDs.User | undefined })),
        );
        return { enabled: true, keepDays, ...result };
    }

    /**
     * Where passwords, tokens and keys stand in plain text in a script, and which credentials hold the same value. The
     * comparison is done here, so that no stored value gets to the browser.
     *
     * @param request the source of the script, or the XML of a Blockly script
     * @param user who asks; undefined if the controller does not tell it
     */
    async getPlainSecrets(
        request: { source?: unknown; xml?: unknown } | null | undefined,
        user?: string,
    ): Promise<{ secrets: PlainSecretRange[] } | { blocks: PlainSecretBlock[] }> {
        // a match would tell a user without the rights that the guessed password is the stored one
        const readable = await this.secretsManager.getReadable(user);
        const findCredentials = (values: string[]): string[] => this.secretsManager.findValue(values, readable);
        if (typeof request?.xml === 'string') {
            return { blocks: findPlainSecretBlocks(request.xml, findCredentials) };
        }
        const source = typeof request?.source === 'string' ? request.source : '';
        return { secrets: findPlainSecretRanges(source, findCredentials) };
    }

    logError(scriptName: string, msg: string, e: Error, offs?: number): void {
        const stack = e.stack ? e.stack.toString().split('\n') : e ? e.toString() : '';
        if (!msg.includes('\n')) {
            msg = msg.replace(/[: ]*$/, ': ');
        }
        if (!msg.endsWith(' ')) {
            msg += ':';
        }
        if (!scriptName.startsWith(SCRIPT_CODE_MARKER)) {
            scriptName = SCRIPT_CODE_MARKER + scriptName;
        }

        this.errorLogFunction.error(`${scriptName}: ${msg}${this.fixLineNo(stack[0])}`);
        for (let i = offs || 1; i < stack.length; i++) {
            if (!stack[i]) {
                continue;
            }
            if (stack[i].match(/runInNewContext|javascript\.js:/)) {
                break;
            }
            this.errorLogFunction.error(`${scriptName}: ${this.fixLineNo(stack[i])}`);
        }
    }

    logWithLineInfo(msg: string): void {
        this.errorLogFunction.warn(msg);

        // get current error stack
        const stack = new Error().stack?.split('\n');

        if (stack) {
            for (let i = 3; i < stack.length; i++) {
                if (!stack[i]) {
                    continue;
                }
                if (stack[i].match(/runInContext|runInNewContext|javascript\.js:/)) {
                    break;
                }
                this.errorLogFunction.warn(this.fixLineNo(stack[i]));
            }
        }
    }

    async main(): Promise<void> {
        await this.ensureHistoryStorage();
        // Makes a changed limit take effect at once instead of script by script
        await this.trimAllHistories();

        // Patch the font as it sometimes is wrong
        if (!this.context.debugMode) {
            if (await this.patchFont()) {
                this.log.debug('Font patched');
            }
        }

        this.log.debug(`config.subscribe (Do not subscribe all states on start): ${this.config.subscribe}`);

        // correct jsonConfig for admin
        const instObj: ioBroker.InstanceObject | null | undefined = await this.getForeignObjectAsync(
            `system.adapter.${this.namespace}`,
        );
        if (instObj?.common) {
            if (instObj.common.adminUI?.config !== 'json') {
                if (instObj.common.adminUI) {
                    instObj.common.adminUI.config = 'json';
                } else {
                    instObj.common.adminUI = { config: 'json' };
                }
                void this.setForeignObject(instObj._id, instObj);
            }
        }

        if (webstormDebug) {
            this.errorLogFunction = {
                error: console.error,
                warn: console.warn,
                info: console.info,
                debug: console.log,
                silly: console.log,
            };
            this.context.errorLogFunction = this.errorLogFunction;
        }
        this.activeStr = `${this.namespace}.scriptEnabled.`;

        this.mods.fs = new ProtectFs(this.log, getAbsoluteDefaultDataDir());
        this.mods['fs/promises'] = this.mods.fs.promises; // to avoid require('fs/promises');

        // The instance configuration is only available now, so the compiler gets the options
        // the user has selected in the "TypeScript" tab. Nothing was compiled yet, so this
        // does not throw any work away.
        this.tsServer.setOptions(getTsCompilerOptions(this.config));

        // As long as a script editor is open, the compilers keep their program, so saving a script
        // does not have to wait for it to be built again
        const editorIsOpen = (): boolean => this.isEditorOnline();
        this.tsServer.setKeepAlive(editorIsOpen);
        jsDeclarationServer.setKeepAlive(editorIsOpen);

        // ... and once it has been closed for a while, everything is given back
        this.editorCheckInterval = setInterval(() => this.unloadTypings(), EDITOR_CHECK_INTERVAL_MS);
        this.editorCheckInterval.unref();

        // try to read TS declarations
        try {
            tsAmbient = {
                'javascript.d.ts': readFileSync(this.mods.path.join(__dirname, 'lib/javascript.d.ts'), 'utf8'),
            };
            this.tsServer.provideAmbientDeclarations(tsAmbient);
            jsDeclarationServer.provideAmbientDeclarations(tsAmbient);
        } catch (err: unknown) {
            this.log.warn(`Could not read TypeScript ambient declarations: ${err as Error}`);
            // This should not happen, so send an error report to Sentry
            if (this.supportsFeature && this.supportsFeature('PLUGINS')) {
                const sentryInstance = this.getPluginInstance('sentry');
                if (sentryInstance) {
                    const sentryObject = sentryInstance.getSentryObject();
                    sentryObject?.captureException(err);
                }
            }
            // Keep the adapter from crashing when the included typings cannot be read
            tsAmbient = {};
        }

        if (!this.librariesInstalled) {
            await this.installLibraries();
        }
        // The TS declarations for Node.js and the 3rd party modules are NOT read here. Only two things
        // need them - compiling a TypeScript script and the autocompletion of the built-in editor - and
        // they are not free: 2.5 MB of declaration files that add about 90 MB to the compiler's program.
        // An instance that runs plain JavaScript and is edited elsewhere never asks for them, and then
        // they are never read. See `prepareTypings()`.

        await this.getData();
        await this.startRunStatistics();

        this.context.scheduler = new Scheduler(
            this.log,
            Date,
            this.mods.suncalc,
            this.config.latitude,
            this.config.longitude,
        );
        await this.dayTimeSchedules();
        await this.sunTimeSchedules();
        await this.timeSchedule();

        // Store allowSelfSignedCerts on the context, so sandbox HTTP functions can use it
        // without setting NODE_TLS_REJECT_UNAUTHORIZED in the environment of the process (which affects all adapters in compact mode)
        this.context.allowSelfSignedCerts = this.config.allowSelfSignedCerts;

        // In `manager` credential mode the configured AI credentials are subscribed, so a change in the
        // central credential store counts without a restart
        await this.ai.start();
        this.warnAboutMisplacedCustomAiKey();

        // Read the central credential store, so the scripts can use `SECRETS.<name>.<field>`.
        // Later changes are picked up in `onObjectChange`.
        await this.secretsManager.load(this.config.enableSecrets !== false);
        this.updateSecretsDeclarations();

        // what waited before the last stop of the instance
        if (!this.context.debugMode) {
            await this.setState('info.waitingScripts', '{}', true);
            this.pauses.restore((await this.getStateAsync('info.pausedScripts'))?.val);
        }

        const doc = await this.getObjectViewAsync('script', 'javascript', {});
        if (doc?.rows?.length) {
            // sort global scripts if configured
            if (this.config.sortGlobalScriptsAlphabetically) {
                doc.rows.sort((a, b) => a.value._id.localeCompare(b.value._id));
            }
            // assemble global script
            for (let g = 0; g < doc.rows.length; g++) {
                const obj = doc.rows[g].value;
                if (checkIsGlobal(obj)) {
                    if (obj && obj.common) {
                        const engineType = (obj.common.engineType || '').toLowerCase();

                        if (obj.common.enabled) {
                            if (engineType.startsWith('typescript')) {
                                // TypeScript
                                this.log.info(`${obj._id}: compiling TypeScript source...`);
                                // In order to compile global TypeScript, we need to do some transformations
                                // 1. For top-level-await, some statements must be wrapped in an immediately-invoked async function
                                // 2. If any global script uses `import`, the declarations are no longer visible if they are not exported with `declare global`
                                const transformedSource = transformScriptBeforeCompilation(obj.common.source, true);
                                // The source code must be transformed in order to support top level await
                                // Global scripts must not be treated as a module, otherwise their methods
                                // cannot be found by the normal scripts
                                // We need to hash both global declarations that are known until now
                                // AND the script source, because changing either can change the compilation output
                                const sourceHash: string = hashSource(
                                    tsSourceHashBase + this.globalDeclarations + transformedSource,
                                );

                                let compiled: string | undefined;
                                let declarations: string | undefined;
                                // If we already stored the compiled source code and the original source hash,
                                // use the hash to check whether we can rely on the compiled source code or
                                // if we need to compile it again
                                if (
                                    typeof obj.common.compiled === 'string' &&
                                    typeof obj.common.sourceHash === 'string' &&
                                    sourceHash === obj.common.sourceHash
                                ) {
                                    // We can reuse the stored source
                                    compiled = obj.common.compiled;
                                    declarations = obj.common.declarations;
                                    this.log.info(
                                        `${obj._id}: source code did not change, using cached compilation result...`,
                                    );
                                } else {
                                    // We don't have a hashed source code, or the original source changed, compile it
                                    const filename = scriptIdToTSFilename(obj._id);
                                    let tsCompiled: CompileResult;
                                    try {
                                        this.prepareTypings(true);
                                        tsCompiled = this.tsServer.compile(filename, transformedSource);
                                    } catch (err: unknown) {
                                        this.log.error(`${obj._id}: TypeScript compilation failed:\n${err as Error}`);
                                        this.noteGlobalScriptProblem(obj, 'compile', String(err));
                                        continue;
                                    }

                                    const errors = tsCompiled.diagnostics
                                        .map(diag => `${diag.annotatedSource}\n`)
                                        .join('\n');

                                    if (tsCompiled.success) {
                                        if (errors.length > 0) {
                                            this.log.warn(
                                                `${obj._id}: TypeScript compilation completed with errors:\n${errors}`,
                                            );
                                        } else {
                                            this.log.info(`${obj._id}: TypeScript compilation successful`);
                                        }
                                        compiled = tsCompiled.result;
                                        // Global scripts that have been transformed to support `import` need to have their declarations transformed aswell
                                        declarations = transformGlobalDeclarations(tsCompiled.declarations || '');

                                        const newCommon: {
                                            compiled: string | undefined;
                                            declarations?: string;
                                            sourceHash: string;
                                        } = {
                                            sourceHash,
                                            compiled,
                                        };
                                        if (declarations) {
                                            newCommon.declarations = declarations;
                                        }

                                        // Store the compiled source and the original source hash, so we don't need to do the work again next time.
                                        // No instance restarts on this change, see scriptChanged()
                                        void this.extendForeignObject(obj._id, {
                                            common: newCommon,
                                        });
                                    } else {
                                        this.log.error(`${obj._id}: TypeScript compilation failed:\n${errors}`);
                                        this.noteGlobalScriptProblem(
                                            obj,
                                            'compile',
                                            firstTsError(tsCompiled.diagnostics),
                                        );
                                        continue;
                                    }
                                }
                                this.globalScript += `${wrapCompiledGlobalScriptInCommonJsScope(compiled || '')}\n`;
                                // if declarations were generated, remember them
                                if (declarations != null) {
                                    this.provideDeclarationsForGlobalScript(obj._id, declarations);
                                }
                            } else {
                                // javascript
                                const sourceCode = obj.common.source;
                                this.globalScript += `${sourceCode}\n`;
                                // Every script gets this code in front of its own: with a syntax error in it, no
                                // script can start. Only parsed, as in the wrapper of createVM(), not run.
                                try {
                                    new Script(`(async () => {\n${sourceCode}\n})();`, { filename: obj._id });
                                } catch (err: unknown) {
                                    // the line of the wrapper does not count
                                    this.noteGlobalScriptProblem(
                                        obj,
                                        'syntax',
                                        this.errorDetail(err, where =>
                                            where.replace(/:(\d+)/, (_m, n: string) => `:${Number(n) - 1}`),
                                        ),
                                    );
                                }

                                // The declarations let TypeScripts use the functions defined in global
                                // JavaScripts. Generating them means building the whole TypeScript program,
                                // which costs a second or two and around 95 MB of heap - and it has to happen
                                // in every instance, because global scripts do not belong to one. So the
                                // result is stored on the object, the same way the compiled TypeScript
                                // sources are, and only generated again when the source or the declarations
                                // of the global scripts before this one have changed.
                                // The prefix keeps this hash apart from the one the TypeScript branch
                                // writes: a script that is switched between JavaScript and TypeScript
                                // must never accept the stored result of the other engine.
                                const sourceHash: string = hashSource(
                                    `${tsSourceHashBase},jsDeclarations${this.globalDeclarations}${sourceCode}`,
                                );
                                let declarations: string | undefined;

                                if (
                                    typeof obj.common.declarations === 'string' &&
                                    typeof obj.common.sourceHash === 'string' &&
                                    sourceHash === obj.common.sourceHash
                                ) {
                                    // We can reuse the stored declarations
                                    declarations = obj.common.declarations;
                                } else {
                                    const filename = scriptIdToTSFilename(obj._id);
                                    let tsCompiled: CompileResult;
                                    try {
                                        tsCompiled = jsDeclarationServer.compile(filename, sourceCode);
                                    } catch (err: unknown) {
                                        this.log.warn(
                                            `${obj._id}: Error while generating type declarations, skipping:\n${err as Error}`,
                                        );
                                        continue;
                                    }
                                    if (tsCompiled.success && tsCompiled.declarations != null) {
                                        declarations = tsCompiled.declarations;

                                        // Store them, so the next start does not have to build the program again.
                                        // No instance restarts on this change, see scriptChanged()
                                        void this.extendForeignObject(obj._id, {
                                            common: { sourceHash, declarations },
                                        });
                                    }
                                }

                                // if declarations were generated, remember them
                                if (declarations != null) {
                                    this.provideDeclarationsForGlobalScript(obj._id, declarations);
                                }
                            }
                        }
                    }
                }
            }
        }

        this.globalScript = this.globalScript.replace(/\r\n/g, '\n');
        this.globalScriptLines = this.globalScript.split(/\n/g).length - 1;

        // The objects the scripts were loaded with, to find what changed meanwhile
        const loadedWith = new Map<string, ioBroker.ScriptObject>();
        try {
            if (doc?.rows?.length) {
                // load all scripts, each with its current object: the view may be older than a change in between
                const loading: Promise<boolean>[] = [];
                for (let i = 0; i < doc.rows.length; i++) {
                    const obj = this.objects[doc.rows[i].value._id] as ioBroker.ScriptObject | undefined;
                    if (obj?.type === 'script' && !checkIsGlobal(obj)) {
                        loadedWith.set(obj._id, obj);
                        // prepareScript() decrypts the source in the given object, the cached one must stay as it is
                        loading.push(
                            this.loadScript({ ...obj, common: { ...obj.common } }).catch((err: unknown) => {
                                this.log.error(`${obj._id}: cannot load script: ${err as Error}`);
                                return false;
                            }),
                        );
                    }
                }
                await Promise.all(loading);
            }
        } finally {
            // From now on a start command starts a script itself again
            this.scriptsLoaded = true;
        }
        try {
            await this.checkScriptsChangedWhileLoading(loadedWith);
        } catch (err: unknown) {
            this.log.error(`Cannot check the scripts changed while loading: ${err as Error}`);
        }
        // A pause may end only now: before, the script would be loaded twice
        this.pauses.start();

        // The process started for debugging of one script must not synchronize the scripts with the disk
        if (this.config.mirrorPath?.trim() && !this.context.debugMode) {
            this.config.mirrorInstance = mirrorInstanceNumber(this.config.mirrorInstance);
            if (this.instance !== this.config.mirrorInstance) {
                // Up to 10.7.0 javascript.0 mirrored whatever instance was chosen here, and no other
                // instance ever did (#902): say why the directory stays as it is now
                this.log.warn(
                    `The scripts are not mirrored to "${this.config.mirrorPath}" by this instance: the setting "Instance that mirrors the scripts" selects javascript.${this.config.mirrorInstance}`,
                );
            } else {
                const ioBDataDir = getAbsoluteDefaultDataDir() + sep;
                this.config.mirrorPath = normalize(this.config.mirrorPath);
                let mirrorForbidden = false;
                for (let dir of forbiddenMirrorLocations) {
                    dir = join(ioBDataDir, dir) + sep;
                    if (dir.includes(this.config.mirrorPath) || this.config.mirrorPath.startsWith(dir)) {
                        this.log.error(`The Mirror directory is not allowed to be a central ioBroker directory!`);
                        this.log.error(`Directory ${this.config.mirrorPath} is not allowed to mirror files!`);
                        mirrorForbidden = true;
                        this.mirrorForbidden = true;
                        break;
                    }
                }
                if (!mirrorForbidden) {
                    this.mirror = new Mirror({
                        adapter: this,
                        log: this.log,
                        diskRoot: this.config.mirrorPath,
                    });
                }
            }
        }

        // Check setState counter per minute and stop a script if too high
        this.setStateCountCheckInterval = setInterval(() => {
            for (const id of Object.keys(this.scripts)) {
                if (!this.scripts[id]) {
                    continue;
                }
                const currentSetStatePerMinuteCounter = this.scripts[id].setStatePerMinuteCounter;
                this.scripts[id].setStatePerMinuteCounter = 0;
                if (currentSetStatePerMinuteCounter > this.config.maxSetStatePerMinute) {
                    this.scripts[id].setStatePerMinuteProblemCounter++;
                    this.log.debug(
                        `${id}: Script has reached the maximum of ${this.config.maxSetStatePerMinute} setState calls per minute in ${this.scripts[id].setStatePerMinuteProblemCounter} consecutive minutes`,
                    );
                    // Allow "too high counters" for 1 minute for script starts or such and only
                    // stop the script when lasts longer
                    if (this.scripts[id].setStatePerMinuteProblemCounter > 1) {
                        this.log.error(
                            `${id}: Script is calling setState more than ${this.config.maxSetStatePerMinute} times per minute! Stopping Script now! Please check your script!`,
                        );
                        this.scriptProblems.set(id, { kind: 'limit', limit: this.config.maxSetStatePerMinute });
                        void this.stopScript(id);
                    }
                } else if (this.scripts[id].setStatePerMinuteProblemCounter > 0) {
                    this.scripts[id].setStatePerMinuteProblemCounter--;
                    this.log.debug(
                        `Script ${id} has NOT reached the maximum of ${this.config.maxSetStatePerMinute} setState calls per minute. Decrease problem counter to ${this.scripts[id].setStatePerMinuteProblemCounter}`,
                    );
                }
            }
        }, 60_000).unref();
    }

    /**
     * Publishes the names of the existing credentials as ambient declarations, so the editor can
     * suggest them after typing `SECRETS.` and the TypeScript compiler knows them.
     */
    private updateSecretsDeclarations(): void {
        if (!tsAmbient) {
            return;
        }
        const declarationPath = 'secrets.d.ts';
        const declarations = this.secretsManager.getDeclarations();
        if (tsAmbient[declarationPath] === declarations) {
            return;
        }
        tsAmbient[declarationPath] = declarations;
        this.tsServer.provideAmbientDeclarations({ [declarationPath]: declarations });
        jsDeclarationServer.provideAmbientDeclarations({ [declarationPath]: declarations });
    }

    /**
     * Makes sure the type definitions of Node.js, ioBroker and the configured libraries are available.
     * Called right before the two things that need them: compiling a TypeScript script and answering
     * the editor's request for the typings. Everything else - running JavaScript, generating the
     * declarations of a global JavaScript - works without them, and an instance that only does that
     * never reads them at all.
     *
     * When the user switched them off, a TypeScript compilation is warned about once: without them the
     * compiler does not know `require`, `process` or `Buffer`, so the script very likely fails to
     * compile - and the reason would otherwise not be obvious.
     *
     * @param forTypeScript Whether a TypeScript compilation is about to happen (only then it is worth warning)
     */
    private prepareTypings(forTypeScript: boolean): void {
        if (this.config.loadTypings === false) {
            if (forTypeScript && !this.typingsWarningShown) {
                this.typingsWarningShown = true;
                this.log.warn(
                    'A TypeScript script is compiled, but "Load type definitions" is switched off in the instance settings. ' +
                        'Node.js and ioBroker types are unknown to the compiler, which will most likely fail the compilation.',
                );
            }
            return;
        }
        if (this.typingsLoaded || !tsAmbient) {
            return;
        }
        this.typingsLoaded = true;
        this.loadTypeScriptDeclarations();
    }

    /** Whether a script editor has recently said that it is open */
    private isEditorOnline(): boolean {
        return Date.now() < this.editorOnlineUntil;
    }

    /**
     * Gives the type definitions back once no editor is open any more. Only the files that were read
     * from the packages are dropped - the declarations of the global scripts are generated and cannot
     * be read again, so they stay. The compilers are thrown away with them, which also frees the
     * `lib*.d.ts` in their virtual file systems. The next TypeScript compilation or editor request
     * reads everything again.
     */
    private unloadTypings(): void {
        if (!this.typingsLoaded || this.isEditorOnline()) {
            return;
        }
        this.log.debug(
            `No script editor open - releasing the type definitions (${this.typingPackageFiles.length} files)`,
        );
        for (const fileName of this.typingPackageFiles) {
            delete tsAmbient[fileName];
        }
        this.tsServer.forgetDeclarations(this.typingPackageFiles);
        jsDeclarationServer.forgetDeclarations(this.typingPackageFiles);
        this.tsServer.unload();
        jsDeclarationServer.unload();
        this.typingPackageFiles = [];
        this.typingsLoaded = false;
    }

    private loadTypeScriptDeclarations(): void {
        // try to load the typings on disk for all 3rd party modules
        const packages = [
            'node', // this provides auto-completion for most builtins
            '@iobroker/types', // this provides auto-completion for most builtins
        ];
        // Also include user-selected libraries (but only those that are also installed)
        if (typeof this.config?.libraries === 'string' && typeof this.config.libraryTypings === 'string') {
            const installedLibs = this.config.libraries
                .split(/[,;\s]+/)
                .map(s => s.trim().split('@')[0])
                .filter(s => !!s);

            const wantsTypings = this.config.libraryTypings
                .split(/[,;\s]+/)
                .map(s => s.trim())
                .filter(s => !!s);

            // O(1) lookups – avoids O(n²) Array.includes inside loops
            const installedSet = new Set(installedLibs);
            const wantsSet = new Set(wantsTypings);
            const packagesSet = new Set(packages);

            // Add all installed libraries the user has requested typings for to the list of packages
            for (const lib of installedLibs) {
                if (wantsSet.has(lib) && !packagesSet.has(lib)) {
                    packages.push(lib);
                    packagesSet.add(lib);
                }
            }
            // Some packages have submodules (e.g., rxjs/operators) that are not exposed through the main entry point
            // If typings are requested for them, also add them if the base module is installed
            for (const lib of wantsTypings) {
                // Extract the package name and check if we need to add it
                if (!lib.includes('/')) {
                    continue;
                }
                const pkgName = lib.substring(0, lib.indexOf('/'));

                if (installedSet.has(pkgName) && !packagesSet.has(lib)) {
                    packages.push(lib);
                    packagesSet.add(lib);
                }
            }
        }
        for (const pkg of packages) {
            let pkgTypings = resolveTypings(
                pkg,
                this.getAdapterScopedPackageIdentifier ? this.getAdapterScopedPackageIdentifier(pkg) : pkg,
            );
            if (!pkgTypings) {
                // Create the empty dummy declarations so users don't get the "not found" error
                // for installed packages
                if (pkg.includes('/')) {
                    pkgTypings = {
                        [`node_modules/${pkg}/index.d.ts`]: `declare module "${pkg}";`,
                    };
                } else {
                    pkgTypings = {
                        [`node_modules/@types/${pkg}/index.d.ts`]: `declare module "${pkg}";`,
                    };
                }
            }
            this.log.debug(`Loaded TypeScript definitions for "${pkg}": ${JSON.stringify(Object.keys(pkgTypings))}`);
            // remember which files these were, so they can be given back when nobody needs them
            this.typingPackageFiles.push(...Object.keys(pkgTypings));
            // remember the declarations for the editor
            Object.assign(tsAmbient, pkgTypings);
            // and give the language servers access to them
            this.tsServer.provideAmbientDeclarations(pkgTypings);
            jsDeclarationServer.provideAmbientDeclarations(pkgTypings);
        }
    }

    updateObjectContext(id: string, obj: ioBroker.Object | null | undefined): void {
        if (obj) {
            // add state to state ID's list
            if (obj.type === 'state') {
                if (!this.stateIdSet.has(id)) {
                    this.sortedInsert(id);
                    this.stateIdSet.add(id);
                }
                if (this.context.devices && this.context.channels) {
                    const parts = id.split('.');
                    parts.pop();
                    const chn = parts.join('.');
                    this.context.channels[chn] ||= new Set();
                    this.context.channels[chn].add(id);

                    parts.pop();
                    const dev = parts.join('.');
                    this.context.devices[dev] ||= new Set();
                    this.context.devices[dev].add(id);
                }
            }
        } else {
            // delete object from state ID's list
            const pos = this.binaryIndexOf(this.stateIds, id);
            if (pos !== -1) {
                this.stateIds.splice(pos, 1);
                this.stateIdSet.delete(id);
            }
            if (this.context.devices && this.context.channels) {
                const parts = id.split('.');
                parts.pop();
                const chn = parts.join('.');
                this.context.channels[chn]?.delete(id);

                parts.pop();
                const dev = parts.join('.');
                this.context.devices[dev]?.delete(id);
            }

            delete this.folderCreationVerifiedObjects[id];
        }

        if (!obj && this.objects[id]) {
            // objects were deleted
            this.removeFromNames(id);
            delete this.objects[id];
        } else if (obj && !this.objects[id]) {
            // object was added
            this.objects[id] = obj;
            this.addToNames(obj);
        } else if (obj && this.objects[id].common) {
            // Object just changed
            this.objects[id] = obj;

            const n = this.getName(id);
            let nn = this.objects[id].common ? this.objects[id].common.name : '';

            if (nn && typeof nn === 'object') {
                nn = nn[getLanguage()] || nn.en;
            }

            if (n !== nn) {
                if (n) {
                    this.removeFromNames(id);
                }
                if (nn) {
                    this.addToNames(obj);
                }
            }
        }
    }

    async stopAllScripts(): Promise<void> {
        const scripts = [...new Set([...Object.keys(this.scripts), ...this.waitingScripts.keys()])];
        const promises: Promise<boolean>[] = [];
        for (let i = 0; i < scripts.length; i++) {
            promises.push(this.stopScript(scripts[i]));
        }
        return Promise.all(promises).then(() => {});
    }

    /** The paused scripts (#2569): they stay enabled, but `prepareScript()` does not start them */
    private readonly pauses = new ScriptPauses({
        whyNot: id => {
            const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
            if (obj?.type !== 'script') {
                return 'there is no such script';
            }
            if (checkIsGlobal(obj)) {
                return 'it is a global script';
            }
            if (obj.common?.engine !== `system.adapter.${this.namespace}`) {
                return `it does not belong to ${this.namespace}`;
            }
            return obj.common.enabled ? null : 'it is disabled';
        },
        stop: id => {
            this.scriptProblems.delete(id);
            return this.stopScript(id);
        },
        start: id => this.restartRunningScript(id),
        save: json => this.setState('info.pausedScripts', json, true),
        report: (id, problem) => {
            if (problem) {
                this.noteScriptProblem(id, 'paused', problem);
            } else if (this.scriptProblems.get(id)?.kind === 'paused') {
                this.scriptProblems.delete(id);
            }
        },
        watch: (options, callbacks) => this.watchReadiness(options, callbacks),
        log: {
            info: text => this.log.info(text),
            warn: text => this.log.warn(text),
        },
        now: () => Date.now(),
        setTimeout: (callback, ms) => setTimeout(callback, ms),
        clearTimeout: timer => clearTimeout(timer as NodeJS.Timeout),
    });

    /** What {@link ReadinessWatcher} needs of the adapter */
    private readonly readinessHost: ReadinessHost = {
        getState: id => this.getForeignStateAsync(id),
        objectExists: id => Promise.resolve(!!this.objects[id]),
        watch: (id, callback) => {
            let listeners = this.readinessListeners.get(id);
            if (!listeners) {
                listeners = new Set();
                this.readinessListeners.set(id, listeners);
            }
            listeners.add(callback);
            if (this.config.subscribe) {
                // only the states that somebody needs are subscribed: counted together with those of the scripts
                if (!this.subscribedPatterns[id]) {
                    this.subscribedPatterns[id] = 1;
                    this.subscribeForeignStates(id);
                    // a script that subscribes it later expects the current value here, see `subscribePattern`
                    void this.getForeignState(id, (_err, state) => {
                        if (state && this.subscribedPatterns[id]) {
                            this.states[id] ||= state;
                        }
                    });
                } else {
                    this.subscribedPatterns[id]++;
                }
            }
            return () => {
                listeners.delete(callback);
                if (!listeners.size && this.readinessListeners.get(id) === listeners) {
                    this.readinessListeners.delete(id);
                }
                if (this.config.subscribe && this.subscribedPatterns[id] && !--this.subscribedPatterns[id]) {
                    delete this.subscribedPatterns[id];
                    this.unsubscribeForeignStates(id);
                    delete this.states[id];
                }
            };
        },
        getInstance: instance => {
            const obj = this.objects[`system.adapter.${instance}`] as ioBroker.InstanceObject | undefined;
            return obj?.type === 'instance'
                ? { enabled: !!obj.common?.enabled, scheduled: obj.common?.mode === 'schedule' }
                : undefined;
        },
        watchInstance: (instance, callback) => {
            const id = `system.adapter.${instance}`;
            let listeners = this.instanceListeners.get(id);
            if (!listeners) {
                listeners = new Set();
                this.instanceListeners.set(id, listeners);
            }
            listeners.add(callback);
            return () => {
                listeners.delete(callback);
                if (!listeners.size && this.instanceListeners.get(id) === listeners) {
                    this.instanceListeners.delete(id);
                }
            };
        },
        now: () => Date.now(),
        monotonic: () => performance.now(),
        setTimeout: (callback, ms) => setTimeout(callback, ms),
        clearTimeout: timer => clearTimeout(timer as NodeJS.Timeout),
    };

    /**
     * Watches the conditions of a script. A state ID without instance is one of this instance, as in `getState()`.
     *
     * @param options the options as the user gave them
     * @param callbacks who wants to know
     */
    private watchReadiness(options: unknown, callbacks: ReadinessCallbacks): ReadinessWatcher {
        const normalized = normalizeReadyOptions(options);
        for (const condition of normalized.all) {
            if (!isInstanceCondition(condition)) {
                const own = `${this.namespace}.${condition.id}`;
                if (!this.objects[condition.id] && (this.objects[own] || !condition.id.includes('.'))) {
                    condition.id = own;
                }
            }
        }
        return new ReadinessWatcher(normalized, this.readinessHost, callbacks);
    }

    /**
     * Starts a script as soon as its start condition is met (`common.startCondition`, #2568). Until then the script
     * counts as enabled, but nothing of it runs. `stopScript()` ends the waiting.
     *
     * @param obj the object of the script, not decrypted yet
     * @param startCondition its start condition
     * @returns false if the start condition is invalid: then the script does not start at all
     */
    private async waitForStartCondition(obj: ioBroker.ScriptObject, startCondition: StartCondition): Promise<boolean> {
        const id = obj._id;
        const idProblem = `scriptProblem.${id.substring(SCRIPT_CODE_MARKER.length)}`;
        // loaded twice in a row: only the last one counts
        this.waitingScripts.get(id)?.watcher.cancel();
        this.waitingScripts.delete(id);

        const since = Date.now();
        const timeoutMs = startCondition.timeoutMs || DEFAULT_START_TIMEOUT;
        const describe = (missing: MissingCondition[]): string =>
            missing.length ? missing.map(describeMissing).join('; ') : 'the conditions are not met for long enough';
        let waiting: WaitingScript;
        try {
            const watcher = this.watchReadiness(
                { ...startCondition, timeoutMs },
                {
                    onReady: () => {
                        this.log.info(`${id}: start condition is met after ${Date.now() - since} ms`);
                        // stays in the list until the script is loaded: a stop in between must not get lost
                        this.prepareScript(obj, waiting)
                            .catch((err: unknown) => this.log.error(`${id}: cannot start script: ${err as Error}`))
                            .finally(() => {
                                if (this.waitingScripts.get(id) === waiting) {
                                    this.waitingScripts.delete(id);
                                    this.publishWaitingScripts();
                                }
                            });
                    },
                    onChange: missing => {
                        // while the conditions are met the last reason stays in the system health
                        if (waiting.timedOut && missing.length) {
                            this.noteScriptProblem(id, 'waiting', describe(missing));
                        }
                        this.publishWaitingScripts();
                    },
                    onTimeout: missing => {
                        const text = describe(missing);
                        this.noteScriptProblem(id, 'waiting', text);
                        if (startCondition.onTimeout === 'fail') {
                            this.log.error(
                                `${id}: script is not started, its start condition is not met after ${timeoutMs} ms: ${text}`,
                            );
                            waiting.watcher.cancel();
                            this.waitingScripts.delete(id);
                            void this.setState(idProblem, { val: true, ack: true, c: 'startCondition' });
                        } else {
                            this.log.warn(
                                `${id}: script still waits, its start condition is not met after ${timeoutMs} ms: ${text}`,
                            );
                            waiting.timedOut = true;
                        }
                        this.publishWaitingScripts();
                    },
                },
            );
            waiting = { watcher, since, timedOut: false };
        } catch (err: unknown) {
            const text = `Invalid start condition: ${(err as Error).message}`;
            this.log.error(`${id}: ${text}`);
            this.noteScriptProblem(id, 'other', text);
            await this.setState(idProblem, { val: true, ack: true, c: 'startCondition' });
            return false;
        }
        this.waitingScripts.set(id, waiting);
        this.log.info(`${id}: waits for its start condition`);
        this.publishWaitingScripts();
        return true;
    }

    /** Tells the editor in `info.waitingScripts` which scripts wait and for what; several changes at once are one */
    private publishWaitingScripts(): void {
        this.waitingScriptsTimer ||= setTimeout(() => {
            this.waitingScriptsTimer = null;
            const scripts: Record<string, { since: number; timedOut: boolean; missing: MissingCondition[] }> = {};
            for (const [id, { watcher, since, timedOut }] of this.waitingScripts) {
                scripts[id] = { since, timedOut, missing: watcher.getMissing() };
            }
            this.setState('info.waitingScripts', JSON.stringify(scripts), true).catch((err: unknown) =>
                this.log.warn(`Cannot write info.waitingScripts: ${err as Error}`),
            );
        }, 300);
    }

    /**
     * The state as a script gets it: a copy, with the value of an array or object state parsed from its JSON
     * (see `copyStateForScript`). The cached state is never changed and never handed out itself (#1758).
     *
     * @param id the full ID of the state
     * @param state the state, e.g. from the cache
     */
    convertBackStringifiedValues(
        id: string,
        state: ioBroker.State | null | undefined,
    ): ioBroker.State | null | undefined {
        const type = this.objects[id]?.common?.type;
        return copyStateForScript(state, type, err => {
            const text = `Could not parse value for id "${id}" into ${type}: ${err.toString()}`;
            if (id.startsWith('javascript.') || id.startsWith('0_userdata.0')) {
                this.log.info(text);
            } else {
                this.log.debug(text);
            }
        });
    }

    prepareStateObjectSimple(id: string, state: ioBroker.StateValue, isAck: boolean): ioBroker.State {
        // otherwise, assume that the given state is the value to be set
        const oState: ioBroker.State = { val: state, ack: isAck } as ioBroker.State;

        return this.prepareStateObject(id, oState);
    }

    prepareStateObject(id: string, state: ioBroker.SettableState | null): ioBroker.State {
        let oState: ioBroker.State;

        if (state && typeof state === 'object') {
            oState = state as ioBroker.State;
        } else {
            oState = { val: null } as ioBroker.State;
        }

        if (this.config.subscribe) {
            return oState;
        }
        // set other values to have a full state object
        // mirrors logic from statesInRedis
        if (oState.ts === undefined) {
            oState.ts = Date.now();
        }

        if (oState.q === undefined) {
            oState.q = 0;
        }

        oState.from =
            typeof oState.from === 'string' && oState.from !== '' ? oState.from : `system.adapter.${this.namespace}`;

        if (oState.lc === undefined) {
            const formerStateValue = this.interimStateValues[id] || this.states[id];
            if (!formerStateValue) {
                oState.lc = oState.ts;
            } else {
                // isDeepStrictEqual works on objects and primitive values
                const hasChanged = !isDeepStrictEqual(formerStateValue.val, oState.val);
                if (!formerStateValue.lc || hasChanged) {
                    oState.lc = oState.ts;
                } else {
                    oState.lc = formerStateValue.lc;
                }
            }
        }

        return oState;
    }

    async getData(): Promise<void> {
        // This is the only subscription to objects. onObject() of the scripts is served from it, so a script must
        // never subscribe or unsubscribe objects itself: with onObject('*') it would end this one as it stops.
        await this.subscribeForeignObjectsAsync('*');

        if (!this.config.subscribe) {
            await this.subscribeForeignStatesAsync('*');
        } else {
            await this.subscribeStatesAsync('debug.to');
            await this.subscribeStatesAsync('scriptEnabled.*');
        }

        this.log.info('requesting all states');

        const statesPromise = this.getForeignStatesAsync('*')
            .then(res => {
                if (!res) {
                    this.log.error(`Could not initialize states: no result`);
                    this.terminate(EXIT_CODES.START_IMMEDIATELY_AFTER_STOP);
                    return;
                }
                if (!this.config.subscribe) {
                    this.states = Object.assign(res, this.states);
                    this.context.states = this.states;

                    this.addGetProperty(this.states);
                }

                // remember all IDs – sort once to guarantee the sorted invariant
                // required by binaryIndexOf() / sortedInsert() used later
                const keys = Object.keys(res).sort();
                for (const id of keys) {
                    this.stateIds.push(id);
                    this.stateIdSet.add(id);
                }
                this.statesInitDone = true;
                this.log.info('received all states');
            })
            .catch((err: any) => {
                this.log.error(`Could not initialize states: ${err?.message || 'no result'}`);
                this.terminate(EXIT_CODES.START_IMMEDIATELY_AFTER_STOP);
            });

        this.log.info('requesting all objects');

        const objectsPromise = this.getObjectListAsync({ include_docs: true })
            .then(res => {
                if (!res?.rows) {
                    this.log.error(`Could not initialize objects: no result`);
                    this.terminate(EXIT_CODES.START_IMMEDIATELY_AFTER_STOP);
                    return;
                }
                this.objects = {};
                this.context.objects = this.objects;
                for (let i = 0; i < res.rows.length; i++) {
                    const doc = res.rows[i]?.doc;
                    if (!doc) {
                        this.log.debug(`Got empty object for index ${i} (${res.rows[i].id})`);
                        continue;
                    }
                    if (this.objects[doc._id] === undefined) {
                        // If was already there, ignore
                        this.objects[doc._id] = doc;
                    }
                    doc.type === 'enum' && this._enums.add(doc._id);

                    // Collect all names
                    this.addToNames(this.objects[doc._id]);
                }
                this.addGetProperty(this.objects);

                const systemConfig = this.objects['system.config'];
                this.password = systemConfig?.native?.javascriptPassword
                    ? this.decrypt(systemConfig?.native.javascriptPassword)
                    : '';

                // set language for debug messages
                if (systemConfig?.common?.language) {
                    setLanguage(systemConfig.common.language);
                    this.language = systemConfig.common.language;
                    this.context.language = this.language as ioBroker.Languages;
                } else if (this.language) {
                    setLanguage(this.language);
                    this.context.language = this.language;
                }

                // try to use system coordinates
                if (this.config.useSystemGPS) {
                    if (systemConfig?.common?.latitude || systemConfig?.common?.longitude) {
                        this.config.latitude = systemConfig.common.latitude;
                        this.config.longitude = systemConfig.common.longitude;
                    } else if (this.latitude && this.longitude) {
                        this.config.latitude = this.latitude;
                        this.config.longitude = this.longitude;
                    }
                }
                this.config.latitude = parseFloat(this.config.latitude as unknown as string);
                this.config.longitude = parseFloat(this.config.longitude as unknown as string);

                if (isNaN(this.config.latitude)) {
                    this.log.warn(`Configured latitude is not a number - check (instance/system) configuration`);
                } else if (this.config.latitude < -90 || this.config.latitude > 90) {
                    this.log.warn(
                        `Configured latitude "${this.config.latitude}" is invalid - check (instance/system) configuration`,
                    );
                }

                if (isNaN(this.config.longitude)) {
                    this.log.warn(`Configured longitude is not a number - check (instance/system) configuration`);
                } else if (this.config.longitude < -180 || this.config.longitude > 180) {
                    this.log.warn(
                        `Configured longitude "${this.config.longitude}" is invalid - check (instance/system) configuration`,
                    );
                }

                this.config.sunriseEvent ||= 'nightEnd';
                this.config.sunriseOffset ||= 0;
                this.config.sunriseLimitStart ||= '06:00';
                this.config.sunriseLimitEnd ||= '12:00';

                this.config.sunsetEvent ||= 'dusk';
                this.config.sunsetOffset ||= 0;
                this.config.sunsetLimitStart ||= '18:00';
                this.config.sunsetLimitEnd ||= '23:00';

                this.objectsInitDone = true;
                this.log.info('received all objects');
            })
            .catch((err: any) => {
                this.log.error(`Could not initialize objects: ${err?.message || 'no result'}`);
                this.terminate(EXIT_CODES.START_IMMEDIATELY_AFTER_STOP);
            });

        return Promise.all([statesPromise, objectsPromise]).then(() => {});
    }

    /**
     * Creates the folders between `<namespace>.scriptEnabled` (or `scriptProblem`) and the state of a script, one for
     * each folder of the script, with the name of that folder: `javascript.0.scriptEnabled.Light` for the script
     * `script.js.Light.Hall`. A state must not hang below a missing object. `scriptEnabled` and `scriptProblem`
     * themselves are instanceObjects of io-package.json: they are created here only if the instance object does not
     * know them yet.
     *
     * @param stateId full ID of the state of the script, e.g. `javascript.0.scriptEnabled.Light.Hall`
     */
    async ensureScriptFolders(stateId: string): Promise<void> {
        const parts = stateId.split('.');
        // <adapter>.<instance>.scriptEnabled.<folder>...<script>
        for (let i = 3; i < parts.length; i++) {
            const folderId = parts.slice(0, i).join('.');
            if (this.scriptFoldersVerified.has(folderId)) {
                continue;
            }
            if (!this.objects[folderId]) {
                const scriptFolder = this.objects[`${SCRIPT_CODE_MARKER}${parts.slice(3, i).join('.')}`];
                const definition =
                    i === 3
                        ? (this.ioPack as { instanceObjects?: ioBroker.Object[] }).instanceObjects?.find(
                              obj => obj._id === parts[2],
                          )
                        : undefined;
                const obj: ioBroker.FolderObject = {
                    _id: folderId,
                    type: 'folder',
                    common: { name: definition?.common?.name || scriptFolder?.common?.name || parts[i - 1] },
                    native: {},
                };
                try {
                    await this.setForeignObjectNotExistsAsync(folderId, obj);
                } catch (err: unknown) {
                    this.log.warn(`Cannot create the folder ${folderId}: ${(err as Error).message}`);
                    continue;
                }
            }
            this.scriptFoldersVerified.add(folderId);
        }
    }

    /**
     * Deletes the folders above the deleted state of a script that hold no state anymore, e.g. after the last script
     * of a folder was deleted or moved to another folder. `scriptEnabled` and `scriptProblem` themselves stay.
     *
     * @param stateId full ID of the deleted state, e.g. `javascript.0.scriptEnabled.Light.Hall`
     */
    async removeEmptyScriptFolders(stateId: string): Promise<void> {
        const parts = stateId.split('.');
        for (let i = parts.length - 1; i >= 4; i--) {
            const folderId = parts.slice(0, i).join('.');
            try {
                const obj = await this.getForeignObjectAsync(folderId);
                if (obj && obj.type !== 'folder') {
                    return;
                }
                const children = await this.getObjectViewAsync('system', 'state', {
                    startkey: `${folderId}.`,
                    endkey: `${folderId}.\u9999`,
                });
                if (children.rows.length) {
                    return;
                }
                this.scriptFoldersVerified.delete(folderId);
                if (obj) {
                    await this.delForeignObjectAsync(folderId);
                }
            } catch (err: unknown) {
                this.log.debug(`Cannot remove the folder ${folderId}: ${(err as Error).message}`);
                return;
            }
        }
    }

    async createActiveObject(id: string, enabled: boolean): Promise<void> {
        const idActive = `${this.namespace}.scriptEnabled.${id.substring(SCRIPT_CODE_MARKER.length)}`;
        await this.ensureScriptFolders(idActive);

        if (!this.objects[idActive]) {
            this.objects[idActive] = {
                _id: idActive,
                common: {
                    name: `scriptEnabled.${id.substring(SCRIPT_CODE_MARKER.length)}`,
                    desc: 'controls script activity',
                    type: 'boolean',
                    write: true,
                    read: true,
                    role: 'switch.active',
                },
                native: {
                    script: id,
                },
                type: 'state',
            };
            try {
                await this.setForeignObjectAsync(idActive, this.objects[idActive]);
                const intermediateStateValue = this.prepareStateObjectSimple(idActive, enabled, true);
                await this.setForeignStateAsync(idActive, enabled, true);
                if (enabled && !this.config.subscribe) {
                    this.interimStateValues[idActive] = intermediateStateValue;
                }
            } catch {
                // ignore
            }
        } else {
            const state = await this.getForeignStateAsync(idActive);
            if (state && state.val !== enabled) {
                const intermediateStateValue = this.prepareStateObjectSimple(idActive, enabled, true);
                await this.setForeignStateAsync(idActive, enabled, true);
                if (enabled && !this.config.subscribe) {
                    this.interimStateValues[idActive] = intermediateStateValue;
                }
            }
        }
    }

    async createProblemObject(id: string): Promise<void> {
        const idProblem = `${this.namespace}.scriptProblem.${id.substring(SCRIPT_CODE_MARKER.length)}`;
        await this.ensureScriptFolders(idProblem);

        if (!this.objects[idProblem]) {
            this.objects[idProblem] = {
                _id: idProblem,
                common: {
                    name: `scriptProblem.${id.substring(SCRIPT_CODE_MARKER.length)}`,
                    desc: 'Script has a problem',
                    type: 'boolean',
                    expert: true,
                    write: false,
                    read: true,
                    role: 'indicator.error',
                },
                native: {
                    script: id,
                },
                type: 'state',
            };
            try {
                await this.setForeignObjectAsync(idProblem, this.objects[idProblem]);
                await this.setForeignStateAsync(idProblem, false, true);
            } catch {
                // ignore
            }
        } else {
            const state = await this.getForeignStateAsync(idProblem);
            if (state && state.val !== false) {
                await this.setForeignStateAsync(idProblem, false, true);
            }
        }
    }

    addToNames(obj: ioBroker.Object): void {
        const id = obj._id;

        if (obj.common?.name) {
            let name = obj.common.name;
            if (name && typeof name === 'object') {
                name = name[getLanguage()] || name.en;
            }
            if (!name || typeof name !== 'string') {
                // TODO, take name in current language
                return;
            }

            if (!this.names[name]) {
                this.names[name] = id;
            } else {
                // convert to array
                if (!Array.isArray(this.names[name])) {
                    this.names[name] = [this.names[name] as string];
                }

                (this.names[name] as string[]).push(id);
            }

            // keep reverse-map up to date for O(1) getName()
            this.nameById.set(id, name);
        }
    }

    removeFromNames(id: string): void {
        const n = this.getName(id);

        if (n) {
            if (Array.isArray(this.names[n])) {
                const arr = this.names[n];
                const pos = arr.indexOf(id);
                if (pos > -1) {
                    arr.splice(pos, 1);
                    if (arr.length === 1) {
                        this.names[n] = arr[0];
                    }
                }
            } else {
                delete this.names[n];
            }

            // keep reverse-map up to date for O(1) getName()
            this.nameById.delete(id);
        }
    }

    getName(id: string): string | null {
        return this.nameById.get(id) ?? null;
    }

    async installNpm(npmLib: string): Promise<number> {
        return new Promise((resolve, reject) => {
            const path = __dirname;

            // Also, set the working directory (cwd) of the process instead of using --prefix
            // because that has ugly bugs on Windows
            const cmd = `npm install ${npmLib} --omit=dev`;
            this.log.info(`Installing ${npmLib} into ${__dirname} - cmd: ${cmd}`);

            // System call used for update of js-controller itself,
            // because during the installation the npm packet will be deleted too, but some files must be loaded even during the installation process.
            const child = this.mods.child_process.exec(cmd, {
                windowsHide: true,
                cwd: path,
                timeout: 120_000, // 2 minutes max – prevents infinite blocking
            });

            child.stdout?.on('data', buf => this.log.info(buf.toString('utf8')));

            child.stderr?.on('data', buf => this.log.error(buf.toString('utf8')));

            child.on('err', err => {
                this.log.error(`Cannot install ${npmLib}: ${err}`);
                reject(new Error(`Cannot install ${npmLib}: ${err}`));
            });
            child.on('error', err => {
                this.log.error(`Cannot install ${npmLib}: ${err}`);
                reject(new Error(`Cannot install ${npmLib}: ${err}`));
            });

            child.on('exit', (code: number /* , signal */) => {
                if (code) {
                    this.log.error(`Cannot install ${npmLib}: ${code}`);
                    reject(new Error(`Cannot install ${npmLib}: ${code}`));
                }
                // command succeeded
                resolve(code);
            });
        });
    }

    async installLibraries(): Promise<void> {
        if (typeof this.config?.libraries !== 'string') {
            this.config.libraries = '';
        }

        const libraries: string[] = this.config.libraries
            .split(/[,;\s]+/)
            .map(d => d.trim())
            .filter(d => d);

        this.log.debug(`Custom libraries in config: "${this.config.libraries}": ${JSON.stringify(libraries)}`);
        // the settings change only with a restart of the instance
        this.libraryProblems.clear();

        let installedNodeModules: string[] = [];
        const keepModules: string[] = [];

        // js-controller >= 6.x
        if (typeof this.listInstalledNodeModules === 'function') {
            installedNodeModules = await this.listInstalledNodeModules();

            this.log.debug(`Found installed libraries: ${JSON.stringify(installedNodeModules)}`);
        }

        for (const lib of libraries) {
            let depName = lib;
            let version = 'latest';

            if (depName.includes('@') && depName.lastIndexOf('@') > 0) {
                const parts = depName.split('@');
                version = parts.pop() ?? 'latest';
                depName = parts.join('@');
            }

            /** The real module name, because the dependency can be a URL too */
            let moduleName = depName;

            if (URL.canParse(depName)) {
                moduleName = await requestModuleNameByUrl(depName);

                this.log.debug(`Found custom library in config: "${moduleName}@${version}" (from ${depName})`);
            } else {
                this.log.debug(`Found custom library in config: "${moduleName}@${version}"`);
            }

            keepModules.push(moduleName);

            // js-controller >= 6.x
            if (typeof this.installNodeModule === 'function') {
                try {
                    const result = await this.installNodeModule(depName, { version });
                    if (result.success) {
                        this.log.debug(`Installed custom library: "${moduleName}@${version}"`);

                        const importedModule: any = await this.importNodeModule(moduleName);
                        (this.mods as Record<string, any>)[moduleName] = importedModule.default ?? importedModule;
                    } else {
                        this.log.warn(`Cannot install custom npm package "${moduleName}@${version}"`);
                        this.libraryProblems.set(lib, undefined);
                    }
                } catch (err: unknown) {
                    this.log.warn(`Cannot install custom npm package "${moduleName}@${version}": ${err as Error}`);
                    this.libraryProblems.set(lib, String(err));
                }
            } else if (!existsSync(`${__dirname}/node_modules/${depName}/package.json`)) {
                // js-controller < 6.x
                this.log.info(`Installing custom library (legacy mode): "${lib}"`);

                try {
                    await this.installNpm(lib);
                    this.log.info(`Installed custom npm package (legacy mode): "${lib}"`);
                } catch (err: any) {
                    this.log.warn(`Cannot install custom npm package "${lib}" (legacy mode): ${err.toString()}`);
                    this.libraryProblems.set(lib, String(err));
                }
            }
        }

        // js-controller >= 6.x
        if (typeof this.uninstallNodeModule === 'function') {
            for (const installedNodeModule of installedNodeModules) {
                if (!keepModules.includes(installedNodeModule)) {
                    try {
                        await this.uninstallNodeModule(installedNodeModule);

                        this.log.info(`Removed custom npm package: "${installedNodeModule}"`);
                    } catch (err: any) {
                        this.log.warn(`Cannot remove custom npm package ${installedNodeModule}: ${err.toString()}`);
                    }
                }
            }
        }
    }

    createVM(source: string, name: string, wrapAsync: boolean): false | JsScript {
        if (this.context.debugMode && name !== this.context.debugMode) {
            return false;
        }

        if (!this.context.debugMode) {
            const logSubscriptionsText =
                "\n;\nlog(`registered ${__engine.__subscriptions} subscription${__engine.__subscriptions === 1 ? '' : 's'}," +
                " ${__engine.__schedules} schedule${__engine.__schedules === 1 ? '' : 's'}," +
                " ${__engine.__subscriptionsMessage} message${__engine.__subscriptionsMessage === 1 ? '' : 's'}," +
                " ${__engine.__subscriptionsLog} log${__engine.__subscriptionsLog === 1 ? '' : 's'}" +
                " and ${__engine.__subscriptionsFile} file subscription${__engine.__subscriptionsFile === 1 ? '' : 's'}`);\n";

            if (wrapAsync) {
                // no new line after the bracket: fixLineNo() counts on the same lines as in a TypeScript
                source = `(async () => {${source}\n${logSubscriptionsText}\n})();`;
            } else {
                if (source.endsWith('export {};\n')) {
                    // If the source ends with "export {};" place the log subscriptions before it
                    source = source.slice(0, -11); // remove "export {};\n"
                    source = `${source}\n${logSubscriptionsText}\nexport {};\n`;
                } else {
                    source = `${source}\n${logSubscriptionsText}`;
                }
            }
        } else {
            if (wrapAsync) {
                // the debugger of the editor looks for exactly this first line, and its breakpoints are line numbers
                source = `(async () => {debugger;\n${source}\n})();`;
                this.debugWrapperLines = 1;
            } else {
                source = `debugger;${source}`;
            }
        }

        try {
            const options: ScriptOptions = {
                filename: name,
                // displayErrors: true,
                // lineOffset: this.globalScriptLines
            };
            return {
                script: new Script(source, options),
                wrappedAsync: wrapAsync,
            } as JsScript;
        } catch (err: unknown) {
            this.logError(name, `compile failed at`, err as Error);
            this.noteScriptProblem(name, 'syntax', this.errorDetail(err));
            return false;
        }
    }

    execute(
        script: JsScript,
        name: string,
        engineType: ScriptType,
        verbose: boolean,
        debug: boolean,
        /**
         * Optional sink for the "execute" message API. When provided, the script runs in an
         * ephemeral diagnostic mode: every log line (the script's own `log()`/`console.*` output
         * AND all verbose internal operations) is forwarded to this collector instead of the
         * adapter log, and no `scriptProblem` state is written.
         */
        logCollector?: ((severity: ioBroker.LogLevel, message: string) => void) | null,
    ): void {
        script.intervals = new Set();
        script.timeouts = new Set();
        script.schedules = [];
        script.wizards = [];
        script.name = name;
        script.engineType = engineType;
        script._id = Math.floor(Math.random() * 0xffffffff);
        script.subscribes = {};
        script.subscribesFile = {};
        script.setStatePerMinuteCounter = 0;
        script.setStatePerMinuteProblemCounter = 0;
        if (!logCollector) {
            void this.setState(`scriptProblem.${name.substring(SCRIPT_CODE_MARKER.length)}`, {
                val: false,
                ack: true,
                expire: 1000,
            });
        }

        const sandbox = sandBox(script, name, verbose, debug, this.context, logCollector);

        try {
            const started: unknown = script.script.runInNewContext(sandbox, {
                filename: name,
                // The debugger recognizes the context of the debugged script by this name
                contextName: name,
                displayErrors: true,
                // lineOffset: this.globalScriptLines
            });
            if (script.wrappedAsync && !logCollector) {
                // All scripts but TypeScript run in an async function: an error that ends one is not thrown here
                (started as Promise<void>).then(undefined, (err: unknown): never => {
                    // not if the script was stopped or restarted while it waited in an `await`
                    if (this.scripts[name] === script) {
                        this.noteScriptProblem(name, 'start', this.errorDetail(err));
                    }
                    // the start of a script is not a run
                    this.context.runStatistics?.ignore(err);
                    // stays unhandled, so it is logged as before (option `error` of the adapter)
                    throw err;
                });
            }
        } catch (err: unknown) {
            if (logCollector) {
                const e = err as Error;
                const stack = (e?.stack ? e.stack.toString() : String(err))
                    .split('\n')
                    .map(line => this.fixLineNo(line))
                    .join('\n');
                logCollector('error', `Error by run: ${stack}`);
            } else {
                void this.setState(`scriptProblem.${name.substring(SCRIPT_CODE_MARKER.length)}`, {
                    val: true,
                    ack: true,
                    c: 'execute',
                });
                this.logError(name, 'Error by run:', err as Error);
                this.noteScriptProblem(name, 'start', this.errorDetail(err));
            }
        }
    }

    /**
     * Check a script without running it: the syntax of a JavaScript, the diagnostics of the TypeScript compiler
     * with the declarations of the global scripts for a TypeScript. `wouldRun` tells whether this instance would
     * run it with its settings: a TypeScript with errors only if the setting "no emit on error" is off.
     *
     * @param message the message
     * @param message.source the source
     * @param message.code the source, if `source` is not given
     * @param message.engineType "Javascript/js" (default) or "TypeScript/ts"
     */
    checkScript(message: { source?: string; code?: string; engineType?: string }): {
        ok: boolean;
        error?: string;
        engineType?: 'Javascript/js' | 'TypeScript/ts';
        wouldRun?: boolean;
        problems: ScriptProblem[];
    } {
        const source: unknown = message?.source ?? message?.code;
        const engineTypeStr = (message?.engineType || '').toString().toLowerCase();
        const isTypeScript = engineTypeStr.startsWith('typescript') || engineTypeStr === 'ts';
        const engineType: 'Javascript/js' | 'TypeScript/ts' = isTypeScript ? 'TypeScript/ts' : 'Javascript/js';
        if (typeof source !== 'string') {
            return { ok: false, error: 'No source code provided', engineType, problems: [] };
        }
        if (!isTypeScript) {
            const problems = checkJavaScript(source);
            return { ok: !problems.length, engineType, wouldRun: !problems.length, problems };
        }
        const transformed = transformScriptBeforeCompilation(source, false);
        this.prepareTypings(true);
        // One file name for all checks: the compiler keeps the files it saw
        const compiled = this.tsServer.compile(scriptIdToTSFilename(`${SCRIPT_CODE_MARKER}__check__`), transformed);
        const problems: ScriptProblem[] = compiled.diagnostics
            .filter(diagnostic => diagnostic.type === 'error' || diagnostic.type === 'warning')
            .map(diagnostic => ({
                severity: diagnostic.type as 'error' | 'warning',
                ...placeInSource(source, transformed, diagnostic.lineNr, diagnostic.charNr),
                message: diagnostic.description,
            }));
        return {
            ok: !problems.some(problem => problem.severity === 'error'),
            engineType,
            wouldRun: compiled.success,
            problems,
        };
    }

    /**
     * Run an ad-hoc script sent via the `execute` message and return everything it logged.
     *
     * The script is compiled (JavaScript or TypeScript), executed with the same sandbox API as a
     * regular script (verbose by default, so internal operations like setState/subscribe are logged
     * too), left running for `timeout` ms to collect asynchronous output, and afterwards stopped and
     * fully cleaned up (timers, subscriptions, schedules). It is ephemeral: no script object or
     * states are created.
     *
     * Expected `message`:
     * - `source` / `code` (string, required) – the script source
     * - `engineType` (string, optional) – `TypeScript/ts` to compile as TypeScript, otherwise JavaScript
     * - `verbose` (boolean, optional, default `true`) – log internal sandbox operations
     * - `logLevel` (silly|debug|info|warn|error, optional, default `silly`) – minimum severity to return
     * - `timeout` (number ms, optional, default 5000, clamped to 0…60000) – collection window
     * - `maxLogs` (number, optional, default 5000) – cap on returned log lines
     */
    async executeScript(message: {
        source: string;
        engineType?: 'Javascript/js' | 'TypeScript/ts';
        timeout?: number | string;
        verbose?: boolean;
        logLevel?: ioBroker.LogLevel;
        maxLogs?: number | string;
    }): Promise<{
        ok: boolean;
        error?: string;
        engineType: 'Javascript/js' | 'TypeScript/ts';
        runtime: number;
        truncated: boolean;
        logs: { ts: number; severity: ioBroker.LogLevel; message: string }[];
        output: string;
    }> {
        const LEVELS: ioBroker.LogLevel[] = ['silly', 'debug', 'info', 'warn', 'error'];

        const source: unknown = message?.source ?? (message as any)?.code;
        const engineTypeStr = (message?.engineType || '').toString().toLowerCase();
        const isTypeScript = engineTypeStr.startsWith('typescript') || engineTypeStr === 'ts';
        const engineType: 'Javascript/js' | 'TypeScript/ts' = isTypeScript ? 'TypeScript/ts' : 'Javascript/js';

        const empty = (
            error: string,
        ): {
            ok: boolean;
            error: string;
            engineType: 'Javascript/js' | 'TypeScript/ts';
            runtime: number;
            truncated: boolean;
            logs: { ts: number; severity: ioBroker.LogLevel; message: string }[];
            output: string;
        } => ({ ok: false, error, engineType, runtime: 0, truncated: false, logs: [], output: '' });

        if (typeof source !== 'string' || !source.trim()) {
            return empty('No source code provided');
        }

        if (this.context.debugMode) {
            return empty('Cannot execute a script while a debug session is active');
        }

        let timeout = parseInt(message?.timeout as string, 10);
        if (isNaN(timeout)) {
            timeout = 5000;
        }
        timeout = Math.max(0, Math.min(timeout, 60000));

        const verbose = message?.verbose !== false;
        const minLevel: ioBroker.LogLevel = message?.logLevel
            ? LEVELS.includes(message?.logLevel)
                ? message.logLevel
                : 'silly'
            : 'silly';
        let maxLogs = parseInt(message?.maxLogs as string, 10);
        if (isNaN(maxLogs) || maxLogs <= 0) {
            maxLogs = 5000;
        }

        const name = `${EXECUTE_SCRIPT_MARKER}${++this.executeCounter}`;

        // Compile the source the same way regular scripts are compiled
        let createdScript: JsScript | false;
        if (isTypeScript) {
            const transformedSource = transformScriptBeforeCompilation(source, false);
            const filename = scriptIdToTSFilename(name);
            let tsCompiled: CompileResult;
            try {
                this.prepareTypings(true);
                tsCompiled = this.tsServer.compile(filename, transformedSource);
            } catch (err: unknown) {
                return empty(`TypeScript compilation failed: ${err as Error}`);
            }
            if (!tsCompiled.success) {
                const errors = tsCompiled.diagnostics.map(diag => diag.annotatedSource).join('\n');
                return empty(`TypeScript compilation failed:\n${errors}`);
            }
            createdScript = this.createVM(
                `${this.globalScript}\n${wrapCompiledScriptInCommonJsScope(tsCompiled.result || '')}`,
                name,
                false,
            );
        } else {
            createdScript = this.createVM(`${this.globalScript}\n${source}`, name, true);
        }

        if (!createdScript) {
            return empty('Compilation failed');
        }

        const logs: { ts: number; severity: ioBroker.LogLevel; message: string }[] = [];
        let truncated = false;
        const collector = (severity: ioBroker.LogLevel, msg: string): void => {
            if (logs.length >= maxLogs) {
                truncated = true;
                return;
            }
            logs.push({ ts: Date.now(), severity, message: msg });
        };
        this.logCollectors.push({ name, collector });
        this.updateLogSubscriptions();

        this.scripts[name] = createdScript;
        this.execute(createdScript, name, engineType, verbose, false, collector);

        // Let asynchronous output (timeouts, awaited code, triggered subscriptions) accumulate
        if (timeout) {
            await new Promise<void>(resolve => setTimeout(resolve, timeout));
        }

        // Stop and clean up the ephemeral script (timers, subscriptions, schedules, …)
        await this.stopScript(name, true);

        const pos = this.logCollectors.findIndex(it => it.name === name);
        if (pos !== -1) {
            this.logCollectors.splice(pos, 1);
        }
        this.updateLogSubscriptions();

        const minIdx = LEVELS.indexOf(minLevel);
        const filtered = logs.filter(entry => {
            const idx = LEVELS.indexOf(entry.severity);
            return idx < 0 || idx >= minIdx;
        });

        return {
            ok: true,
            engineType,
            runtime: timeout,
            truncated,
            logs: filtered,
            output: filtered.map(entry => `[${entry.severity}] ${entry.message}`).join('\n'),
        };
    }

    /**
     * Finds the index of `id` in a sorted array using binary search – O(log n).
     * Returns -1 if not found. Used instead of Array.indexOf on stateIds.
     */
    private binaryIndexOf(arr: string[], id: string): number {
        let lo = 0;
        let hi = arr.length - 1;
        while (lo <= hi) {
            const mid = (lo + hi) >>> 1;
            if (arr[mid] === id) {
                return mid;
            } else if (arr[mid] < id) {
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        return -1;
    }

    /**
     * Inserts `id` into the sorted `stateIds` array using binary search – O(log n).
     * Much faster than push() + sort() which is O(n log n) on every insertion.
     */
    private sortedInsert(id: string): void {
        let lo = 0;
        let hi = this.stateIds.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (this.stateIds[mid] < id) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }
        if (this.stateIds[lo] !== id) {
            this.stateIds.splice(lo, 0, id);
        }
    }

    unsubscribe(id: string | RegExp | string[]): void {
        if (!id) {
            this.log.warn('unsubscribe: empty name');
            return;
        }

        if (Array.isArray(id)) {
            id.forEach(sub => this.unsubscribe(sub));
            return;
        }

        if (id.constructor && id.constructor.name === 'RegExp') {
            // adapter.log.warn('unsubscribe: todo - process regexp');
            return;
        }

        if (typeof id !== 'string') {
            this.log.error(`unsubscribe: invalid type of id - ${typeof id}`);
            return;
        }
        const parts = id.split('.');
        const _adapter = `system.adapter.${parts[0]}.${parts[1]}`;
        if (this.objects[_adapter]?.common?.subscribable) {
            const a = `${parts[0]}.${parts[1]}`;
            const alive = `system.adapter.${a}.alive`;
            if (this.adapterSubs[alive]) {
                this.adapterSubs[alive].delete(id);
                if (!this.adapterSubs[alive].size) {
                    delete this.adapterSubs[alive];
                }
            }
            this.sendTo(a, 'unsubscribe', id);
        }
    }

    // Analyze if logs are still required or not
    updateLogSubscriptions(): void {
        let found = '';

        if (this.logCollectors.length) {
            found = this.logCollectors[0].name;
        } else {
            // go through all scripts and check if some script still requires logs
            Object.keys(this.logSubscriptions).forEach(scriptName => {
                if (!this.logSubscriptions?.[scriptName] || !this.logSubscriptions[scriptName].length) {
                    delete this.logSubscriptions[scriptName];
                } else {
                    found = scriptName;
                }
            });
        }

        if (this.requireLog) {
            if (found && !this.logSubscribed) {
                this.logSubscribed = true;
                void this.requireLog(this.logSubscribed);
                this.log.info(`Subscribed to log messages (at least because of ${found})`);
            } else if (!found && this.logSubscribed) {
                this.logSubscribed = false;
                void this.requireLog(this.logSubscribed);
                this.log.info(`Unsubscribed from log messages (not found any subscribers)`);
            }
        }
    }

    async stopScript(name: string, silent?: boolean): Promise<boolean> {
        const waiting = this.waitingScripts.get(name);
        if (waiting) {
            waiting.watcher.cancel();
            this.waitingScripts.delete(name);
            this.publishWaitingScripts();
            if (!this.scripts[name]) {
                this.log.info(`${name}: Stopping script, it still waited for its start condition`);
                await this.setState(
                    `scriptEnabled.${name.substring(SCRIPT_CODE_MARKER.length)}`,
                    this.pauses.has(name),
                    true,
                );
                return true;
            }
        }
        const script = this.scripts[name];
        if (!script) {
            return false;
        }

        // `silent` is used for ephemeral scripts started via the "execute" message – they have no
        // `scriptEnabled` state and should not appear in the adapter log.
        if (!silent) {
            this.log.info(`${name}: Stopping script`);

            // also stopped by stopAllScripts() or the setState limit while the "execute" message waits for its output
            if (!name.startsWith(EXECUTE_SCRIPT_MARKER)) {
                // a paused script stays enabled
                await this.setState(
                    `scriptEnabled.${name.substring(SCRIPT_CODE_MARKER.length)}`,
                    this.pauses.has(name),
                    true,
                );
            }
        }

        // Otherwise another stopScript() was faster, and a new execution may already be registered under this name
        if (this.scripts[name] === script) {
            this.releaseScriptResources(name, script);

            // if callback for on stop
            if (typeof script.onStopCb === 'function') {
                script.onStopTimeout = parseInt(script.onStopTimeout as unknown as string, 10) || 1000;

                await new Promise(resolve => {
                    let timeout: NodeJS.Timeout | null = setTimeout(() => {
                        if (timeout) {
                            timeout = null;
                            resolve(true);
                        }
                    }, script.onStopTimeout);

                    try {
                        script.onStopCb(() => {
                            if (timeout) {
                                clearTimeout(timeout);
                                timeout = null;
                                resolve(true);
                            }
                        });
                    } catch (err: unknown) {
                        this.log.error(`${name}: error in onStop callback: ${err as Error}`);
                    }
                });
            }

            // A callback of the script that still runs (e.g. it waited in an `await` while the script was
            // stopped) may have started timers, schedules or subscriptions during the waits above: release
            // them too. From now on the sandbox refuses to start new ones for this script (#1756).
            script.stopped = true;
            if (this.scripts[name] === script) {
                this.releaseScriptResources(name, script);
                delete this.scripts[name];
            }
            return true;
        }
        return false;
    }

    /**
     * Registers a new execution of a script. One that is still registered under this name is ended before:
     * nobody could stop it anymore afterwards (#2618).
     *
     * @param name The ID of the script
     * @param script The new execution
     */
    private registerScript(name: string, script: JsScript): void {
        const former = this.scripts[name];
        if (former) {
            former.stopped = true;
            this.releaseScriptResources(name, former);
        }
        this.scripts[name] = script;
    }

    /**
     * Releases what a script holds: its subscriptions, timers, intervals, delayed states, schedules, log
     * and message handlers and its temp directory. stopScript() calls it twice, before and after onStop(),
     * so it may be called again for what was added in between.
     *
     * @param name The ID of the script
     * @param script The execution of the script to release
     */
    private releaseScriptResources(name: string, script: JsScript): void {
        if (this.messageBusHandlers[name]) {
            delete this.messageBusHandlers[name];
        }

        if (this.tempDirectories[name]) {
            try {
                this.mods.fs.rmSync(this.tempDirectories[name], { recursive: true });

                this.log.debug(`${name}: Removed temp directory: ${this.tempDirectories[name]}`);
            } catch {
                this.log.warn(`${name}: Unable to remove temp directory: ${this.tempDirectories[name]}`);
            }

            delete this.tempDirectories[name];
        }

        if (this.logSubscriptions[name]) {
            delete this.logSubscriptions[name];
            this.updateLogSubscriptions();
        }

        // Remove from subscriptions
        this.context.isEnums = false;
        if (this.config.subscribe) {
            // check all subscribed IDs
            Object.keys(script.subscribes).forEach(id => {
                if (this.subscribedPatterns[id]) {
                    this.subscribedPatterns[id] -= script.subscribes[id];
                    if (this.subscribedPatterns[id] <= 0) {
                        this.unsubscribeForeignStates(id);
                        delete this.subscribedPatterns[id];
                        if (this.states[id]) {
                            delete this.states[id];
                        }
                    }
                }
            });
        }

        for (let i = this.subscriptions.length - 1; i >= 0; i--) {
            if (this.subscriptions[i].name === name) {
                const sub = this.subscriptions.splice(i, 1)[0];
                // Also remove from the O(1) dispatch structures – shared helper to keep the
                // exact-id classification identical to the subscribe side in sandbox.ts
                if (sub) {
                    removeFromDispatchIndex(this.context, sub);
                }
                if (sub?.pattern.id) {
                    this.unsubscribe(sub.pattern.id);
                }
            } else {
                if (
                    (!this.context.isEnums && this.subscriptions[i].pattern.enumName) ||
                    this.subscriptions[i].pattern.enumId
                ) {
                    this.context.isEnums = true;
                }
            }
        }

        // check all subscribed files
        Object.keys(script.subscribesFile).forEach(key => {
            if (this.subscribedPatternsFile[key]) {
                this.subscribedPatternsFile[key] -= script.subscribesFile[key];
                if (this.subscribedPatternsFile[key] <= 0) {
                    const [id, file] = key.split('$%$');
                    void this.unsubscribeForeignFiles(id, file);
                    delete this.subscribedPatternsFile[key];
                }
            }
        });
        for (let i = this.subscriptionsFile.length - 1; i >= 0; i--) {
            if (this.subscriptionsFile[i].name === name) {
                this.subscriptionsFile.splice(i, 1);
            }
        }

        for (let i = this.subscriptionsObject.length - 1; i >= 0; i--) {
            if (this.subscriptionsObject[i].name === name) {
                const sub = this.subscriptionsObject.splice(i, 1)[0];
                if (sub) {
                    // Remove from O(1) dispatch map
                    const mapSubs = this.subscriptionsObjectMap.get(sub.pattern);
                    if (mapSubs) {
                        const pos = mapSubs.indexOf(sub);
                        if (pos !== -1) {
                            mapSubs.splice(pos, 1);
                        }
                        if (!mapSubs.length) {
                            this.subscriptionsObjectMap.delete(sub.pattern);
                        }
                    }
                    const wildcardPos = this.subscriptionsObjectWildcard.indexOf(sub);
                    if (wildcardPos !== -1) {
                        this.subscriptionsObjectWildcard.splice(wildcardPos, 1);
                    }
                }
            }
        }

        // End all waitForReady()
        for (const watcher of script.readyWatchers || []) {
            watcher.cancel();
        }
        script.readyWatchers?.clear();

        // Stop all timeouts
        for (const t of script.timeouts) {
            clearTimeout(t);
        }
        // Stop all intervals
        for (const t of script.intervals) {
            clearInterval(t);
        }
        // Stop all delayed states (setStateDelayed timers) – O(1) via reverse-index
        const scriptStateIds = this.timersByScript.get(name);
        if (scriptStateIds) {
            for (const stateId of scriptStateIds) {
                if (this.timers[stateId]) {
                    for (let i = this.timers[stateId].length - 1; i >= 0; i--) {
                        if (this.timers[stateId][i].scriptName === name) {
                            clearTimeout(this.timers[stateId][i].t);
                            this.timers[stateId].splice(i, 1);
                        }
                    }
                    if (!this.timers[stateId].length) {
                        delete this.timers[stateId];
                    }
                }
            }
            this.timersByScript.delete(name);
        }
        // Stop all scheduled jobs
        for (let i = 0; i < script.schedules.length; i++) {
            if (script.schedules[i]) {
                const _name = script.schedules[i].name;
                if (!this.mods.nodeSchedule.cancelJob(script.schedules[i])) {
                    this.log.error(`${name}: Error by canceling scheduled job "${_name}"`);
                }
            }
        }
        // The jobs are canceled => an onStop callback must not see them anymore via getSchedules()
        script.schedules = [];

        // Stop all time wizards jobs
        if (this.context.scheduler) {
            for (let i = 0; i < script.wizards.length; i++) {
                if (script.wizards[i]) {
                    this.context.scheduler.remove(script.wizards[i]);
                }
            }
        }
        script.wizards = [];

        // released: a second call must not count them again
        script.subscribes = {};
        script.subscribesFile = {};
        script.timeouts.clear();
        script.intervals.clear();
    }

    /**
     * Whether the script is enabled for this instance by its current object. The object a start works with
     * may be older.
     *
     * @param id The ID of the script
     */
    private isScriptEnabled(id: string): boolean {
        const obj = this.objects[id] as ioBroker.ScriptObject | undefined;
        return (
            obj?.type === 'script' && !!obj.common?.enabled && obj.common.engine === `system.adapter.${this.namespace}`
        );
    }

    /**
     * Begins a new attempt to start a script: all older ones, that still wait for something, end (see `prepareScript`)
     *
     * @param id The ID of the script
     * @returns the number of the attempt
     */
    private nextStartAttempt(id: string): number {
        const attempt = (this.startAttempts.get(id) || 0) + 1;
        this.startAttempts.set(id, attempt);
        return attempt;
    }

    /**
     * Compiles and starts an enabled script of this instance
     *
     * @param obj the object of the script
     * @param waited set if the start condition of the script was waited for and is met now
     * @param startAttempt the attempt this start belongs to, a new one if not given
     */
    async prepareScript(obj: ioBroker.ScriptObject, waited?: WaitingScript, startAttempt?: number): Promise<boolean> {
        // A restart stops the script first: one that still runs must not be loaded a second time (#2561)
        if (obj?._id && obj.common?.enabled && this.scripts[obj._id]) {
            this.log.debug(`${obj._id}: script is already running, not started again`);
            return false;
        }
        const isPaused = (): boolean => !this.context.debugMode && this.pauses.has(obj._id);
        const attempt = startAttempt ?? (obj?._id ? this.nextStartAttempt(obj._id) : 0);
        if (obj?._id) {
            if (this.startAttempts.get(obj._id) !== attempt) {
                this.log.debug(`${obj._id}: was started again in the meantime, this older start ends`);
                return false;
            }
            if (obj.common?.enabled && obj.common.engine === `system.adapter.${this.namespace}` && isPaused()) {
                this.log.debug(`${obj._id}: is paused, not started`);
                return false;
            }
            // started anew (or not at all): what was wrong is found again
            this.scriptProblems.delete(obj._id);
            this.nanDelayScripts.delete(obj._id);
        }
        if (obj?.common?.enabled && this.debugState.scriptName === obj._id) {
            const id = obj._id;
            await this.debugStop();
            this.log.info(`${id}: Debugging was stopped, because started in normal mode`);
            return this.prepareScript(obj, undefined, attempt);
        }

        if (
            obj?.common?.source &&
            (obj.common.enabled || this.context.debugMode === obj._id) &&
            obj.common.engine === `system.adapter.${this.namespace}`
        ) {
            const name = obj._id;
            const nameId = name.substring(SCRIPT_CODE_MARKER.length);
            if (!nameId.length || nameId.endsWith('.')) {
                this.log.error(`${name}: Script name "${name}" is invalid!`);
                this.noteScriptProblem(name, 'other', `Script name "${name}" is invalid`);
                return false;
            }
            const idActive = `scriptEnabled.${nameId}`;
            // Paused, loaded again or disabled since this start began, or stopped since the start condition is met
            const isOutdated = (): boolean => {
                if (
                    isPaused() ||
                    this.startAttempts.get(name) !== attempt ||
                    (!!waited && this.waitingScripts.get(name) !== waited)
                ) {
                    return true;
                }
                // stopScript() finds nothing to stop as long as the script is not registered (#2618)
                if (!this.context.debugMode && !this.isScriptEnabled(name)) {
                    this.log.debug(`${name}: was disabled in the meantime, not started`);
                    if (this.objects[name]?.common?.engine === `system.adapter.${this.namespace}`) {
                        void this.setState(idActive, false, true);
                    }
                    return true;
                }
                return false;
            };
            if (isOutdated()) {
                return false;
            }
            if (!this.config.subscribe) {
                this.interimStateValues[idActive] = this.prepareStateObjectSimple(
                    `${this.namespace}.${idActive}`,
                    true,
                    true,
                );
            }
            await this.setState(idActive, true, true);
            if (isOutdated()) {
                return false;
            }

            const startCondition = (obj.common as { startCondition?: StartCondition | null }).startCondition;
            // The debugger starts the script at once
            if (startCondition && !waited && !this.context.debugMode) {
                return this.waitForStartCondition(obj, startCondition);
            }

            if (this.password && obj.native?.protected) {
                obj.common.source = decryptText(this.password, obj.common.source);
            }
            obj.common.engineType ||= '' as 'TypeScript/ts' | 'Blockly' | 'Rules' | 'Javascript/js';

            if (
                obj.common.engineType.toLowerCase().startsWith('javascript') ||
                obj.common.engineType === 'Blockly' ||
                obj.common.engineType === 'Rules' ||
                // function block diagram: generated JavaScript, like Blockly and Rules (not known to @iobroker/types yet)
                (obj.common.engineType as ScriptType) === 'FBD'
            ) {
                // Javascript
                this.log.info(`${name}: start JavaScript (${obj.common.engineType})`);
                if (obj.common.engineType === 'Blockly' && hasNaNDelay(obj.common.source)) {
                    this.nanDelayScripts.add(name);
                    this.log.warn(
                        `${name}: a pause or a delay of this script is "NaN" ms, so it does not wait. The editor made "NaN" of a variable in the time field since version 10.1.0 - open the script in the editor and save it again (#2471)`,
                    );
                }

                let sourceFn = name;
                if (webstormDebug) {
                    const fn = name.replace(/^script\.js\./, '').replace(/\./g, '/');
                    sourceFn = this.mods.path.join(webstormDebug, `${fn}.js`);
                }
                const createdScript = this.createVM(`${this.globalScript}\n${obj.common.source}`, sourceFn, true);
                if (!createdScript) {
                    return false;
                }
                createdScript.stateAccess = this.runtimeAccesses.start(name, obj.common.source);
                this.registerScript(name, createdScript);
                this.execute(
                    this.scripts[name],
                    sourceFn,
                    obj.common.engineType as ScriptType,
                    obj.common.verbose,
                    obj.common.debug,
                );
                return true;
            }

            if (obj.common.engineType.toLowerCase().startsWith('typescript')) {
                // TypeScript
                this.log.info(`${name}: Compiling TypeScript source`);
                // The source code must be transformed in order to support top level await
                // and to force TypeScript to compile the code as a module
                const transformedSource = transformScriptBeforeCompilation(obj.common.source, false);
                // We need to hash both global declarations that are known until now
                // AND the script source, because changing either can change the compilation output
                const sourceHash = hashSource(tsSourceHashBase + this.globalDeclarations + transformedSource);

                let compiled: string;
                // If we already stored the compiled source code and the original source hash,
                // use the hash to check whether we can rely on the compiled source code or
                // if we need to compile it again
                if (
                    typeof obj.common.compiled === 'string' &&
                    typeof obj.common.sourceHash === 'string' &&
                    sourceHash === obj.common.sourceHash
                ) {
                    // We can reuse the stored source
                    compiled = obj.common.compiled;
                    this.log.info(`${name}: source code did not change, using cached compilation result...`);
                } else {
                    // We don't have a hashed source code, or the original source changed, compile it
                    const filename = scriptIdToTSFilename(name);
                    let tsCompiled: CompileResult;
                    try {
                        this.prepareTypings(true);
                        tsCompiled = this.tsServer.compile(filename, transformedSource);
                    } catch (err: unknown) {
                        this.log.error(`${obj._id}: TypeScript compilation failed:\n${err as Error}`);
                        this.noteScriptProblem(name, 'compile', String(err));
                        return false;
                    }

                    const errors = tsCompiled.diagnostics.map(diag => `${diag.annotatedSource}\n`).join('\n');

                    if (tsCompiled.success) {
                        if (errors.length > 0) {
                            this.log.warn(`${name}: TypeScript compilation had errors:\n${errors}`);
                        } else {
                            this.log.info(`${name}: TypeScript compilation successful`);
                        }
                        compiled = tsCompiled.result || '';

                        // Store the compiled source and the original source hash, so we don't need to do the work again next time.
                        // The script is not restarted on this change, see scriptChanged()
                        await this.extendForeignObjectAsync(name, {
                            common: {
                                sourceHash,
                                compiled,
                            },
                        });
                        if (isOutdated()) {
                            return false;
                        }
                    } else {
                        this.log.error(`${name}: TypeScript compilation failed:\n${errors}`);
                        this.noteScriptProblem(name, 'compile', firstTsError(tsCompiled.diagnostics));
                        return false;
                    }
                }
                const createdScript: JsScript | false = this.createVM(
                    `${this.globalScript}\n${wrapCompiledScriptInCommonJsScope(compiled)}`,
                    name,
                    false,
                );
                if (!createdScript) {
                    return false;
                }
                createdScript.stateAccess = this.runtimeAccesses.start(name, obj.common.source);
                this.registerScript(name, createdScript);
                this.execute(
                    this.scripts[name],
                    name,
                    obj.common.engineType as ScriptType,
                    obj.common.verbose,
                    obj.common.debug,
                );
                return true;
            }

            this.log.warn(`${obj._id}: Unknown engine type: ${obj.common.engineType}`);
            this.noteScriptProblem(name, 'other', `Unknown engine type: ${obj.common.engineType}`);
            return false;
        }

        let _name: string;
        if (obj?._id) {
            _name = obj._id;
            const scriptIdName = _name.substring(SCRIPT_CODE_MARKER.length);

            if (!scriptIdName.length || scriptIdName.endsWith('.')) {
                this.log.error(`${obj._id}: Script name "${_name}" is invalid!`);
                return false;
            }
            await this.setState(`scriptEnabled.${scriptIdName}`, false, true);
        }
        if (!obj) {
            this.log.error('Invalid script');
        }
        return false;
    }

    async loadScriptById(id: string): Promise<boolean> {
        // Counted before the object is read: a start that began earlier has an older source and must not win (#2618)
        const attempt = this.nextStartAttempt(id);
        let obj: ioBroker.ScriptObject | null | undefined;
        try {
            obj = (await this.getForeignObjectAsync(id)) as ioBroker.ScriptObject | null | undefined;
        } catch (err: any) {
            this.log.error(`${id}: Invalid script: ${err}`);
        }
        if (!obj) {
            return false;
        }
        return this.loadScript(obj, attempt);
    }

    async loadScript(
        nameOrObject: ioBroker.ScriptObject,
        attempt = this.nextStartAttempt(nameOrObject._id),
    ): Promise<boolean> {
        // create states for scripts
        await this.createActiveObject(nameOrObject._id, !!nameOrObject?.common?.enabled);
        await this.createProblemObject(nameOrObject._id);
        return this.prepareScript(nameOrObject, undefined, attempt);
    }

    getAstroEvent(
        date: Date,
        astroEvent: AstroEventName,
        start: string,
        end: string,
        offsetMinutes: number | string,
        isDayEnd: boolean,
        latitude: number,
        longitude: number,
        useNextDay?: boolean,
    ): Date {
        let ts: Date = this.mods.suncalc.getTimes(date, latitude, longitude)[astroEvent];

        if (!ts || ts.getTime().toString() === 'NaN') {
            ts = isDayEnd ? getNextTimeEvent(end, useNextDay) : getNextTimeEvent(start, useNextDay);
        }
        ts.setMilliseconds(0);
        ts.setMinutes(ts.getMinutes() + (parseInt(offsetMinutes as unknown as string, 10) || 0));

        const [timeHoursStart, timeMinutesStart] = start.split(':');
        const nTimeHoursStart = parseInt(timeHoursStart, 10);
        const nTimeMinutesStart = parseInt(timeMinutesStart, 10) || 0;

        if (
            ts.getHours() < nTimeHoursStart ||
            (ts.getHours() === nTimeHoursStart && ts.getMinutes() < nTimeMinutesStart)
        ) {
            ts = getNextTimeEvent(start, useNextDay);
            ts.setSeconds(0);
        }

        const [timeHoursEnd, timeMinutesEnd] = end.split(':');
        const nTimeHoursEnd = parseInt(timeHoursEnd, 10);
        const nTimeMinutesEnd = parseInt(timeMinutesEnd, 10) || 0;

        if (ts.getHours() > nTimeHoursEnd || (ts.getHours() === nTimeHoursEnd && ts.getMinutes() > nTimeMinutesEnd)) {
            ts = getNextTimeEvent(end, useNextDay);
            ts.setSeconds(0);
        }

        // if event in the past
        if (date > ts && useNextDay) {
            // take the next day
            ts.setDate(ts.getDate() + 1);
        }
        return ts;
    }

    async timeSchedule(): Promise<void> {
        const now = new Date();
        let hours = now.getHours();
        const minutes = now.getMinutes();
        if (this.timeSettings.format12) {
            if (hours > 12) {
                hours -= 12;
            }
        }
        let sHours: string;
        if (this.timeSettings.leadingZeros) {
            sHours = hours.toString().padStart(2, '0');
        } else {
            sHours = hours.toString();
        }

        await this.setState('variables.dayTime', {
            val: `${sHours}:${minutes.toString().padStart(2, '0')}`,
            ack: true,
        });

        now.setMinutes(now.getMinutes() + 1);
        now.setSeconds(0);
        now.setMilliseconds(0);
        const interval = now.getTime() - Date.now();
        this.timeScheduleTimer = setTimeout(() => this.timeSchedule(), interval);
    }

    async dayTimeSchedules(): Promise<void> {
        // Always clear any existing timer to prevent memory leaks on rapid re-scheduling
        if (this.dayScheduleTimer) {
            clearTimeout(this.dayScheduleTimer);
            this.dayScheduleTimer = null;
        }

        // get astrological event
        if (
            this.config.latitude === undefined ||
            this.config.longitude === undefined ||
            (this.config.latitude as unknown as string) === '' ||
            (this.config.longitude as unknown as string) === '' ||
            this.config.latitude === null ||
            this.config.longitude === null
        ) {
            this.log.error('Longitude or latitude does not set. Cannot use astro.');
            return;
        }

        // Calculate the next event today
        const todayDate = getAstroStartOfDay();
        const nowDate = new Date();

        const todaySunrise = this.getAstroEvent(
            todayDate,
            this.config.sunriseEvent,
            this.config.sunriseLimitStart,
            this.config.sunriseLimitEnd,
            this.config.sunriseOffset,
            false,
            this.config.latitude,
            this.config.longitude,
        );
        const todaySunset = this.getAstroEvent(
            todayDate,
            this.config.sunsetEvent,
            this.config.sunsetLimitStart,
            this.config.sunsetLimitEnd,
            this.config.sunsetOffset,
            true,
            this.config.latitude,
            this.config.longitude,
        );

        // Sunrise
        let sunriseTimeout = todaySunrise.getTime() - nowDate.getTime();
        if (sunriseTimeout < 0 || sunriseTimeout > 3600000) {
            sunriseTimeout = 3600000;
        }

        // Sunset
        let sunsetTimeout = todaySunset.getTime() - nowDate.getTime();
        if (sunsetTimeout < 0 || sunsetTimeout > 3600000) {
            sunsetTimeout = 3600000;
        }

        const isDayTime: ioBroker.State | null | undefined = await this.getStateAsync('variables.isDayTime');
        let isDay: boolean;
        if (sunriseTimeout < 5000) {
            isDay = true;
        } else if (sunsetTimeout < 5000) {
            isDay = false;
        } else {
            // check if in between
            isDay = nowDate.getTime() > todaySunrise.getTime() - 60000 && nowDate <= todaySunset;
        }

        const valDayTime = isDayTime ? !!isDayTime.val : false;
        if (valDayTime !== isDay || isDayTime === null) {
            await this.setState('variables.isDayTime', isDay, true);
        }

        const dayLightSaving: ioBroker.State | null | undefined =
            await this.getStateAsync('variables.isDaylightSaving');
        const isDayLightSaving = dstOffsetAtDate(nowDate) !== 0;
        const val = dayLightSaving ? !!dayLightSaving.val : false;

        if (val !== isDayLightSaving || dayLightSaving === null) {
            await this.setState('variables.isDaylightSaving', isDayLightSaving, true);
        }

        let nextTimeout = sunriseTimeout;
        if (sunriseTimeout > sunsetTimeout) {
            nextTimeout = sunsetTimeout;
        }
        nextTimeout = nextTimeout - 3000;
        if (nextTimeout < 3000) {
            nextTimeout = 3000;
        }

        this.dayScheduleTimer = setTimeout(() => this.dayTimeSchedules(), nextTimeout);
    }

    stopTimeSchedules(): void {
        if (this.dayScheduleTimer) {
            clearTimeout(this.dayScheduleTimer);
            this.dayScheduleTimer = null;
        }
        if (this.sunScheduleTimer) {
            clearTimeout(this.sunScheduleTimer);
            this.sunScheduleTimer = null;
        }
        if (this.timeScheduleTimer) {
            clearTimeout(this.timeScheduleTimer);
            this.timeScheduleTimer = null;
        }
    }

    async patchFont(): Promise<boolean> {
        let stat: Stats | undefined;
        let dbFile: Buffer | undefined;
        let fileName = `${__dirname}/../admin/vs/base/browser/ui/codicons/codicon/codicon.ttf`;
        let jsonFileName = `${__dirname}/../admin/vsFont/codicon.json`;
        try {
            if (existsSync(fileName)) {
                stat = statSync(fileName);
            }
            if (!stat) {
                jsonFileName = `${__dirname}/admin/vsFont/codicon.json`;
                fileName = `${__dirname}/admin/vs/base/browser/ui/codicons/codicon/codicon.ttf`;
                if (existsSync(fileName)) {
                    stat = statSync(fileName);
                }
            }
            const _dbFile = await this.readFileAsync(
                'javascript.admin',
                `vs/base/browser/ui/codicons/codicon/codicon.ttf`,
            );
            if (_dbFile?.file) {
                dbFile = _dbFile.file as Buffer;
            }
        } catch {
            // ignore
        }

        if (stat?.size !== 73452 || dbFile?.byteLength !== 73452) {
            try {
                const buffer = Buffer.from(JSON.parse(readFileSync(jsonFileName).toString()), 'base64');

                const jszip = await import('jszip');
                const zip = await jszip.loadAsync(buffer);
                let data: ArrayBuffer | undefined;
                if (zip) {
                    data = await zip.file('codicon.ttf')?.async('arraybuffer');
                    if (data?.byteLength !== 73452) {
                        this.log.error(`Cannot patch font: invalid font file!`);
                        return false;
                    }
                } else {
                    this.log.error(`Cannot patch font: invalid font file!`);
                    return false;
                }
                writeFileSync(fileName, Buffer.from(data));
                // upload this file
                await this.writeFileAsync(
                    'javascript.admin',
                    'vs/base/browser/ui/codicons/codicon/codicon.ttf',
                    Buffer.from(data),
                );
                return true;
            } catch (err: unknown) {
                this.log.error(`Cannot patch font: ${err as Error}`);
                return false;
            }
        }
        return false;
    }

    async sunTimeSchedules(): Promise<void> {
        if (this.config.createAstroStates) {
            if (!isNaN(this.config.longitude) && !isNaN(this.config.latitude)) {
                const calcDate = getAstroStartOfDay();

                const times = this.mods.suncalc.getTimes(calcDate, this.config.latitude, this.config.longitude);

                this.log.debug(`[sunTimeSchedules] Times: ${JSON.stringify(times)}`);

                for (const t in times) {
                    try {
                        const objId = `variables.astro.${t}`;

                        await this.setObjectNotExistsAsync(objId, {
                            type: 'state',
                            common: {
                                name: `Astro ${t}`,
                                type: 'string',
                                role: 'value',
                                read: true,
                                write: false,
                            },
                            native: {},
                        });

                        if (times[t] !== null && !isNaN(times[t].getTime())) {
                            const timeFormatted = formatHoursMinutesSeconds(times[t]);
                            await this.setState(objId, {
                                val: timeFormatted,
                                c: times[t].toISOString(),
                                ack: true,
                            });
                        } else {
                            await this.setState(objId, { val: null, c: 'n/a', ack: true, q: 0x01 });
                        }
                    } catch (err: unknown) {
                        this.log.error(
                            `[sunTimeSchedules] Unable to set state for astro time "${t}" (${times[t].getTime()}): ${err as Error}`,
                        );
                    }
                }

                const todayDate = new Date();
                todayDate.setHours(0);
                todayDate.setMinutes(0);
                todayDate.setSeconds(1);
                todayDate.setMilliseconds(0);
                todayDate.setDate(todayDate.getDate() + 1);

                this.log.debug(`[sunTimeSchedules] Next: ${todayDate.toISOString()}`);
                this.sunScheduleTimer = setTimeout(() => this.sunTimeSchedules(), todayDate.getTime() - Date.now());
            }
        } else {
            // remove astro states if disabled
            this.delObject('variables.astro', { recursive: true });
        }
    }

    /**
     * Redirects the virtual-tsc log output to the ioBroker log
     */
    tsLog = (message: string, severity?: ioBroker.LogLevel): void => {
        // shift the severities around, we don't care about the small details
        if (!severity || severity === 'info') {
            severity = 'debug';
        } else if (severity === 'debug') {
            severity = 'silly';
        }

        if (this?.log) {
            this.log[severity](message);
        } else {
            console.log(`[${severity.toUpperCase()}] ${message}`);
        }
    };

    addGetProperty(object: Record<string, any>): void {
        try {
            Object.defineProperty(object, 'get', {
                value: function (id: string): any {
                    return this[id] || this[`${this.namespace}.${id}`];
                },
                enumerable: false,
            });
        } catch {
            console.error('Cannot install get property');
        }
    }

    /**
     * Add declarations for global scripts
     *
     * @param scriptID - The current script the declarations were generated from
     * @param declarations - Declarations from a script
     */
    provideDeclarationsForGlobalScript(scriptID: string, declarations: string): void {
        // Remember which declarations this global script had access to;
        // we need this so the editor doesn't show a duplicate identifier error
        if (this.globalDeclarations != null && this.globalDeclarations !== '') {
            this.knownGlobalDeclarationsByScript[scriptID] = this.globalDeclarations;
        }
        // and concatenate the global declarations for the next scripts
        this.globalDeclarations += `${declarations}\n`;
        // remember all previously generated global declarations,
        // so global scripts can reference each other
        const globalDeclarationPath = 'global.d.ts';
        tsAmbient[globalDeclarationPath] = this.globalDeclarations;
        // make sure the next script compilation has access to the updated declarations
        this.tsServer.provideAmbientDeclarations({
            [globalDeclarationPath]: this.globalDeclarations,
        });
        jsDeclarationServer.provideAmbientDeclarations({
            [globalDeclarationPath]: this.globalDeclarations,
        });
    }

    /**
     * Converts the line number in a line of an error stack to the one in the source of the script: the global scripts
     * and a line break stand before it in the executed code
     *
     * @param line a line of the stack, e.g. `    at script.js.common.Test:12:5`
     */
    fixLineNo(line: string): string {
        if (line.includes('javascript.js:')) {
            return line;
        }
        if (!/scripts?\.js[.\\/]/.test(line)) {
            return line;
        }
        const before = this.globalScriptLines + 1 + this.debugWrapperLines;
        const fix = (lineNo: string): string => (Number(lineNo) > before ? String(Number(lineNo) - before) : lineNo);
        if (/:(\d+):/.test(line)) {
            return line.replace(/:(\d+):/, (_$0, $1) => `:${fix($1)}:`);
        }
        return line.replace(/:(\d+)$/, (_$0, $1) => `:${fix($1)}`);
    }

    async debugStop(): Promise<void> {
        if (this.debugState.child) {
            this.debugSendToInspector({ cmd: 'end' });
            // The inspector stops the debugged process first and ends itself only then, because that process writes
            // its log through its pipes (#2382). Kill it only if it does not manage that in time.
            this.debugState.endTimeout = setTimeout(() => {
                this.debugState.endTimeout = null;
                this.debugState.child?.kill('SIGKILL');
            }, 5_000);
            this.debugState.promiseOnEnd ||= Promise.resolve(0);
        } else {
            this.debugState.promiseOnEnd = Promise.resolve(0);
        }

        await this.debugState.promiseOnEnd;

        this.debugState.child = null;
        this.debugState.running = false;
        this.debugState.scriptName = '';
        if (this.debugState.endTimeout) {
            clearTimeout(this.debugState.endTimeout);
            this.debugState.endTimeout = null;
        }
    }

    async debugDisableScript(id: string | undefined): Promise<void> {
        if (id) {
            const obj = this.objects[id];
            if (obj?.common?.enabled) {
                await this.extendForeignObjectAsync(obj._id, { common: { enabled: false } });
            }
        }
    }

    debugSendToInspector(message: any): void {
        if (this.debugState.child) {
            try {
                this.log.debug(`send to debugger: ${typeof message === 'string' ? message : JSON.stringify(message)}`);
                this.debugState.child.send(message);
            } catch (e) {
                const scriptName = this.debugState.scriptName;
                void this.debugStop().then(() =>
                    this.log.warn(
                        `${scriptName}: Debugging was stopped, because the inspector is not reachable: ${(e as Error).message}`,
                    ),
                );
            }
        } else {
            this.log.error(`${this.debugState.scriptName}: Cannot send command to terminated inspector`);
            void this.setState(
                'debug.from',
                JSON.stringify({ cmd: 'error', error: `Cannot send command to terminated inspector`, id: 1 }),
                true,
            );
        }
    }

    debugStart(data: { breakOnStart?: boolean; scriptName?: string; adapter?: string }): void {
        if (Date.now() - this.debugState.started < 1000) {
            console.log('Start ignored');
            return;
        }

        this.debugState.started = Date.now();
        // stop the script if it's running
        void this.debugDisableScript(data.scriptName)
            .then(() => this.debugStop())
            .then(() => {
                if (data.adapter) {
                    this.debugState.adapterInstance = data.adapter;
                    this.debugState.scriptName = '';
                } else {
                    this.debugState.adapterInstance = '';
                    this.debugState.scriptName = data.scriptName as string;
                }

                this.debugState.breakOnStart = data.breakOnStart;

                this.debugState.promiseOnEnd = new Promise(resolve => {
                    const options: ForkOptions = {
                        stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
                        //stdio: ['pipe', 'pipe', 'pipe', 'ipc']
                    };
                    const args: string[] = [];
                    if (this.debugState.adapterInstance) {
                        args.push('--breakOnStart');
                    }

                    this.debugState.child = fork(`${__dirname}/lib/inspect.js`, args, options);

                    /*debugState.child.stdout.setEncoding('utf8');
                    debugState.child.stderr.setEncoding('utf8');
                    debugState.child.stdout.on('data', childPrint);
                    debugState.child.stderr.on('data', childPrint);*/

                    this.debugState.child?.on(
                        'message',
                        (
                            message:
                                | string
                                | {
                                      cmd: 'ready' | 'watched' | 'paused' | 'resumed' | 'log' | 'readyToDebug';
                                      severity?: string;
                                      text?: string;
                                      scriptId?: string;
                                      script?: string;
                                  },
                        ) => {
                            let oMessage: {
                                cmd: 'ready' | 'watched' | 'paused' | 'resumed' | 'log' | 'readyToDebug';
                                severity?: string;
                                text?: string;
                                scriptId?: string;
                                script?: string;
                            };
                            if (typeof message === 'string') {
                                try {
                                    oMessage = JSON.parse(message);
                                } catch {
                                    return this.log.error(`Cannot parse message from inspector: ${message}`);
                                }
                            } else {
                                oMessage = message;
                            }

                            if (oMessage.cmd !== 'ready') {
                                void this.setState('debug.from', JSON.stringify(oMessage), true);
                            }

                            switch (oMessage.cmd) {
                                case 'ready': {
                                    this.debugSendToInspector({
                                        cmd: 'start',
                                        scriptName: this.debugState.scriptName,
                                        adapterInstance: this.debugState.adapterInstance,
                                        instance: this.instance,
                                    });
                                    break;
                                }

                                case 'watched': {
                                    //console.log(`WATCHED: ${JSON.stringify(oMessage)}`);
                                    break;
                                }

                                case 'paused': {
                                    this.debugState.paused = true;
                                    break;
                                }

                                case 'resumed': {
                                    this.debugState.paused = false;
                                    //console.log(`STARTED`);
                                    break;
                                }
                            }
                        },
                    );
                    this.debugState.child?.on('error', error => {
                        this.log.error(`Cannot start inspector: ${error}`);
                        void this.setState('debug.from', JSON.stringify({ cmd: 'error', error }), true);
                    });

                    this.debugState.child?.on('exit', async (code: number): Promise<void> => {
                        if (code) {
                            await this.setState(
                                'debug.from',
                                JSON.stringify({ cmd: 'error', error: `invalid response code: ${code}` }),
                                true,
                            );
                        }
                        await this.setState('debug.from', JSON.stringify({ cmd: 'debugStopped', code }), true);
                        this.debugState.child = null;
                        resolve(code);
                    });
                });
            });
    }
}

function patternMatching(
    event: EventObj,
    patternFunctions: PatternEventCompareFunction[] & { logic?: 'and' | 'or' },
): boolean {
    const logic = patternFunctions.logic ?? 'and';
    for (let i = 0, len = patternFunctions.length; i < len; i++) {
        const result = patternFunctions[i](event);
        if (logic === 'and' && !result) {
            return false; // short-circuit AND – one false is enough
        }
        if (logic === 'or' && result) {
            return true; // short-circuit OR – one true is enough
        }
    }
    // AND: all passed → true; OR: none matched → false
    return logic === 'and';
}

// If started as allInOne mode => return function to create an instance
if (require.main !== module) {
    // Export the constructor in compact mode
    module.exports = (options: Partial<AdapterOptions> | undefined) => new JavaScript(options);
} else {
    // otherwise start the instance directly
    (() => new JavaScript())();
}
