import {
    readdirSync,
    lstatSync,
    statSync,
    existsSync,
    readFileSync,
    openSync,
    fstatSync,
    closeSync,
    writeFileSync,
    mkdirSync,
    unlinkSync,
    watch,
    realpathSync,
    type Stats,
    type FSWatcher,
} from 'node:fs';
import { access } from 'node:fs/promises';
import { join, normalize, dirname, extname } from 'node:path';
import type { ScriptType } from '../types';
import type { MirrorProblem } from './health';
import { isFbdSource } from './fb/graph';
import { escapeRegExp } from './tools';

const MODE_0777 = 511;
/**
 * Many editors save a file in several steps (truncate + write, or temp file + rename), so one save fires
 * several watcher events. The file is read only when it was quiet for this time, so one save leads to one
 * update of the script and one restart (#2467).
 */
export const FILE_CHANGE_DEBOUNCE_MS = 300;

/**
 * A file that is still being copied (e.g. via SMB) can already have its final size while its content is null
 * characters. Such a file is not taken over but read again after this time (#2620).
 */
export const NULL_RETRY_DELAY_MS = 1000;
/** How often a file with null characters is read again before the mirror gives up until its next event */
export const NULL_RETRY_COUNT = 30;

/** The scripts whose code is generated from blocks; the blocks are in the last line of the source */
const VISUAL_TYPES: ScriptType[] = ['Blockly', 'Rules', 'FBD'];

/** How long `getProblem()` waits for the mirror directory: the stat of an unmounted network share may hang */
export const ACCESS_TIMEOUT_MS = 2000;

/**
 * Whether a path can be reached, without waiting longer than the time limit
 *
 * @param path the directory
 * @param timeoutMs how long to wait
 */
async function reachable(path: string, timeoutMs: number): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const result = await Promise.race([
        access(path).then(
            () => true,
            () => false,
        ),
        new Promise<boolean>(resolve => {
            timer = setTimeout(() => resolve(false), timeoutMs);
        }),
    ]);
    clearTimeout(timer);
    return result;
}

/**
 * The number of the instance that mirrors, from the setting `mirrorInstance`.
 *
 * The instance selector of the admin stores "javascript.1", older configurations a number or "1".
 * `parseInt("javascript.1")` is NaN, which made every choice instance 0 (#902).
 *
 * @param value the setting as it is stored
 * @returns the instance number, 0 if none can be read
 */
export function mirrorInstanceNumber(value: unknown): number {
    if (typeof value === 'number') {
        return Number.isInteger(value) && value >= 0 ? value : 0;
    }
    const match = typeof value === 'string' ? value.trim().match(/(?:^|\.)(\d+)$/) : null;
    return match ? parseInt(match[1], 10) : 0;
}

/**
 * Splits the source of a script that is made in a visual editor (Blockly, Rules, function blocks) into its
 * generated code and the last line, a comment with the blocks.
 *
 * @param source the source of the script
 * @returns both parts, or `null` if there is no such comment
 */
function splitVisualSource(source: string | undefined): { code: string; blocks: string } | null {
    const lines = (source || '').replace(/\r\n?/g, '\n').trimEnd().split('\n');
    const blocks = lines.pop() || '';
    return blocks.startsWith('//') ? { code: lines.join('\n').trim(), blocks } : null;
}

/**
 * Whether only the generated code of a visual script differs, but not its blocks. The script runs with the new code
 * then, but the editor still shows the old blocks and generates the old code from them (#1959).
 *
 * @param engineType the type of the script
 * @param oldSource the source before the change
 * @param newSource the source after it
 */
export function isOnlyGeneratedCodeChanged(
    engineType: string | undefined,
    oldSource: string | undefined,
    newSource: string | undefined,
): boolean {
    if (!VISUAL_TYPES.includes(engineType as ScriptType)) {
        return false;
    }
    const before = splitVisualSource(oldSource);
    const after = splitVisualSource(newSource);
    return !!before && !!after && before.blocks === after.blocks && before.code !== after.code;
}

export class Mirror {
    private adapter: ioBroker.Adapter;
    private readonly diskRoot: string;
    private readonly from: string;
    private readonly lastSyncID: string;
    private readonly log: {
        log: (text: string) => void;
        silly: (text: string) => void;
        debug: (text: string) => void;
        info: (text: string) => void;
        warn: (text: string) => void;
        error: (text: string) => void;
    };
    private watchedFolder: Record<string, FSWatcher> = {};
    private watchedLinks: FSWatcher[] = [];
    private changeTimers: Record<string, NodeJS.Timeout> = {};
    /** The files with null characters that are read again, with the number of retries so far */
    private readonly nullRetries: Record<string, number> = {};
    /** The IDs of the files and folders that scanDisk() found but could not read: their files are not overwritten */
    private readonly unreadable = new Set<string>();
    private readonly diskList: Record<string, { ts: number; source: string; name: string }>;
    private dbList: Record<string, ioBroker.BaseObject> = {};
    private ready = false;
    /** The mirror directory could not be created: nothing is mirrored */
    private createError: string | null = null;
    /** The folders that cannot be watched, with the error */
    private readonly watchErrors: Record<string, string> = {};

    constructor(options: { diskRoot: string; adapter: ioBroker.Adapter; log?: ioBroker.Logger }) {
        if (!options.adapter) {
            throw new Error('No adapter defined');
        }
        this.adapter = options.adapter;
        this.diskRoot = normalize(options.diskRoot || '').replace(/\\/g, '/');
        this.from = `system.adapter.${this.adapter.namespace}`;
        this.lastSyncID = `${this.from}.lastSync`;
        this.diskList = {};

        if (options.log) {
            this.log = options.log as unknown as {
                log: (text: string) => void;
                silly: (text: string) => void;
                debug: (text: string) => void;
                info: (text: string) => void;
                warn: (text: string) => void;
                error: (text: string) => void;
            };
            this.log.log = this.log.log || ((text: string) => console.log(text));
        } else {
            this.log = {
                silly: text => console.log(text),
                debug: text => console.log(text),
                info: text => console.log(text),
                log: text => console.log(text),
                warn: text => console.warn(text),
                error: text => console.error(text),
            };
        }
        // Which instance mirrors is decided by the setting `mirrorInstance` (see main.ts), not here:
        // this used to allow only javascript.0, whatever was chosen (#902)
        if (!options.diskRoot?.trim()) {
            return;
        }

        if (!existsSync(this.diskRoot)) {
            try {
                mkdirSync(this.diskRoot);
            } catch (err: unknown) {
                this.log.error(`Cannot create directory ${this.diskRoot}: ${err as Error}`);
                this.createError = String(err);
                return;
            }
        }

        this.diskList = this.scanDisk();
        this.checkLastSyncObject(lastSyncTime =>
            this.scanDB(list => {
                this.dbList = list;
                this.sync(lastSyncTime);

                this.adapter.setForeignState(this.lastSyncID, Date.now(), true);

                this.ready = true;
                // monitor all folders
                this.watchFolders(this.diskRoot);
                // the files that sync() skipped
                for (const file of Object.keys(this.nullRetries)) {
                    this._retryNullFile(file, this._fileName2scriptId(file));
                }
            }),
        );
    }

    watchFolders(root_: string): void {
        root_ = root_.endsWith('/') ? root_ : `${root_}/`;

        // ignore all .xxx folders, like ".git", ".idea", so users may not have scripts starting with "."
        let files: string[];
        try {
            files = readdirSync(root_).filter(name => !name.startsWith('.'));
        } catch (err: unknown) {
            this.watchErrors[root_] = String(err);
            return this.log.warn(`Error while trying to watch folder ${root_}: ${err as Error}`);
        }
        for (const file of files) {
            const name = join(root_, file).replace(/\\/g, '/');
            // the folder is watched also if one of its entries cannot be, e.g. a broken link
            try {
                if (statSync(name).isDirectory()) {
                    this.watchFolders(name);
                } else if (lstatSync(name).isSymbolicLink()) {
                    const linkTarget = realpathSync(name);

                    this.log.info(`Watch symlinked file ${name} -> ${linkTarget}`);
                    this.watchedLinks.push(
                        watch(linkTarget, (eventType /*, _filename*/) => {
                            // Pretend the symlink source was changed.
                            this.log.debug(`File ${name} ${eventType}`);
                            this.onFileChange(eventType, name);
                        }),
                    );
                }
            } catch (err: unknown) {
                this.log.warn(`Error while trying to watch ${name}: ${err as Error}`);
            }
        }
        delete this.watchErrors[root_];

        if (!this.watchedFolder[root_]) {
            this.log.info(`Watch ${root_}`);
            try {
                this.watchedFolder[root_] = watch(root_, (eventType, fileName) => {
                    // e.g. a commit changes the folder ".git" itself: without this it would be watched from then on (#1685)
                    if (fileName?.startsWith('.')) {
                        return;
                    }
                    this.log.debug(`File ${root_}${fileName} ${eventType}`);
                    this.onFileChange(eventType, root_ + fileName);
                });
            } catch (err: any) {
                this.log.error(`Could not watch folder ${root_}: ${err.message}`);
                this.log.error(`Please check that no other processes change data in the mirror directory!`);
                this.watchErrors[root_] = String(err?.message || err);
                // there is no watcher to listen to
                return;
            }

            this.watchedFolder[root_].on('error', () => {
                this.log.debug(`Folder ${root_} was deleted`);
                try {
                    this.watchedFolder[root_] && this.watchedFolder[root_].close();
                } catch {
                    // ignore error
                }

                if (this.watchedFolder[root_]) {
                    delete this.watchedFolder[root_];
                }
            });
        }
    }

    checkLastSyncObject(cb: (lastSyncTime: number) => void): void {
        void this.adapter.getForeignObject(this.lastSyncID, (_err, obj) => {
            if (!obj) {
                // create variable
                const obj: ioBroker.StateObject = {
                    _id: this.lastSyncID,
                    common: {
                        name: 'Last sync time',
                        type: 'number',
                        role: 'timestamp',
                        write: false,
                        min: 0,
                        read: true,
                    },
                    type: 'state',
                    native: {},
                };

                this.adapter.setForeignObject(this.lastSyncID, obj, () =>
                    this.adapter.setForeignState(this.lastSyncID, 0, true, () => cb?.(0)),
                );
            } else {
                void this.adapter.getForeignState(this.lastSyncID, (_err, state) => cb?.(state?.val as number));
            }
        });
    }

    static getDBFolder(id: string): string {
        const parts = id.split('.');
        parts.pop();
        return parts.join('.');
    }

    static isBlockly(data: string): boolean {
        const pos = data.lastIndexOf('\n');
        if (pos !== -1) {
            data = data.substring(pos + 1);
            if (data[0] === '/' && data[1] === '/') {
                data = Buffer.from(data.substring(2), 'base64').toString('utf8');
                if (data.startsWith('%3Cxml')) {
                    return true;
                }
            }
        }
        return false;
    }

    static isRules(data: string): boolean {
        const pos = data.lastIndexOf('\n');
        if (pos !== -1) {
            data = data.substring(pos + 1);
            if (data.startsWith('//{"') && data.endsWith('}')) {
                return true;
            }
        }
        return false;
    }

    static detectType(fileName: string, data: string): ScriptType {
        if (fileName.endsWith('.ts')) {
            return 'TypeScript/ts';
        }
        if (isFbdSource(data)) {
            return 'FBD';
        }
        return Mirror.isBlockly(data) ? 'Blockly' : Mirror.isRules(data) ? 'Rules' : 'Javascript/js';
    }

    updateFolderTime(id: string): void {
        this.dbList[id].ts = Date.now();
        this.dbList[id].from = this.from;
        void this.adapter.setForeignObject(id, this.dbList[id] as ioBroker.Object);
    }

    private _getDiskPath(pathDisk: string[]): string {
        return join(this.diskRoot, pathDisk.join('/')).replace(/\\/g, '/');
    }

    private static _getDbPath(pathDB: string[]): string {
        if (!pathDB || !pathDB.length) {
            return 'script.js';
        }
        return `script.js.${pathDB.join('.')}`;
    }

    /**
     * The direct children of a folder, as a pattern over the script IDs.
     *
     * The segments are names the user chooses, so they are literals and not pattern syntax. Unescaped
     * they used to break the sync in two ways: `Lampen (Flur` made the pattern invalid and threw a
     * `SyntaxError` right in the middle of `sync()`, while `[ab]` stayed valid but matched the
     * children of the folder `a` instead of its own (#2239).
     *
     * @param segments The path segments below `script.js`
     */
    private static _childrenOf(segments: string[]): RegExp {
        const path = segments
            .filter(segment => segment.length)
            .map(segment => escapeRegExp(segment))
            .join('\\.');

        return new RegExp(`^script\\.js${path ? `\\.${path}` : ''}\\.[^.]+$`);
    }

    private _getFilesInPath(pathDisk: string): string[] {
        const reg = Mirror._childrenOf(pathDisk.substring(this.diskRoot.length + 1).split(/[/\\]/));
        return Object.keys(this.diskList)
            .filter(file => reg.test(file))
            .map(id => id.split('.').pop() || '');
    }

    private _getObjectsInPath(pathDB: string): string[] {
        // `pathDB` is always `script.js` or `script.js.<folder>...` - see `_getDbPath()`
        const reg = Mirror._childrenOf(pathDB.split('.').slice(2));
        return Object.keys(this.dbList)
            .filter(id => reg.test(id))
            .map(id => id.split('.').pop() || '');
    }

    /**
     * Write file to disk, synchron, catch (and print) error.
     *
     * @param id of script
     * @returns true if write was successful
     */
    private _writeFile(id: string): boolean {
        const diskListEntry = this.diskList[id];
        try {
            //check if the directory exists and create if not:
            mkdirSync(dirname(diskListEntry.name), { recursive: true, mode: MODE_0777 });
            writeFileSync(diskListEntry.name, diskListEntry.source, { mode: MODE_0777 });
            diskListEntry.ts = Date.now();
            return true;
        } catch (err: unknown) {
            this.log.error(`Cannot write file ${diskListEntry ? diskListEntry.name : id}: ${err as Error}`);
            return false;
        }
    }

    sync(lastSyncTime: number, pathDisk?: string[], pathDB?: string[]): void {
        lastSyncTime = lastSyncTime || 0;
        pathDisk = pathDisk || [];
        pathDB = pathDB || [];

        const dirDisk = this._getDiskPath(pathDisk);
        const dirDB = Mirror._getDbPath(pathDB);
        const files = this._getFilesInPath(dirDisk);
        const objects = this._getObjectsInPath(dirDB);
        // the files that scanDisk() left out because of null characters
        const nullIds = Object.keys(this.nullRetries).map(file => this._fileName2scriptId(file));

        for (let o = objects.length - 1; o >= 0; o--) {
            // if folder
            if (this.dbList[`${dirDB}.${objects[o]}`] && this.dbList[`${dirDB}.${objects[o]}`].type === 'channel') {
                // dive into
                const nextPathDisk = JSON.parse(JSON.stringify(pathDisk));
                nextPathDisk.push(objects[o]);
                const nextPathDB = JSON.parse(JSON.stringify(pathDB));
                nextPathDB.push(objects[o]);
                objects.splice(o, 1);
                this.sync(lastSyncTime, nextPathDisk, nextPathDB);
            } else {
                // try to find this DB script on disk
                for (let f = files.length - 1; f >= 0; f--) {
                    if (objects[o] === files[f]) {
                        const id = `${dirDB}.${objects[o]}`;

                        if (!this.diskList[id]) {
                            continue;
                        }

                        // A script that an older version filled with null characters (#2620): scanDisk() lists only
                        // files without them, so the file is the good copy, even if it is older than the script
                        const isDbCorrupted = !!this.dbList[id].common.source?.includes('\0');

                        if (
                            !isDbCorrupted &&
                            (!this.dbList[id].ts ||
                                (this.dbList[id].ts > this.diskList[id].ts &&
                                    this.dbList[id].ts - this.diskList[id].ts > 2000))
                        ) {
                            // copy text to file
                            this.dbList[id].ts = Date.now();
                            this.diskList[id].source = this.dbList[id].common.source;
                            this.log.debug(`Update disk with ${this.diskList[id].name}`);
                            this._writeFile(id);
                        } else if (
                            isDbCorrupted ||
                            // The file is also newer after the mirror itself wrote it. Writing the same source back
                            // would restart the script (#2638)
                            (this.dbList[id].ts &&
                                this.diskList[id].ts - this.dbList[id].ts > 2000 &&
                                this.dbList[id].common.source !== this.diskList[id].source)
                        ) {
                            // copy file to DB
                            this._warnAboutGeneratedCode(id, this.diskList[id].name, this.diskList[id].source);
                            this.dbList[id].common.source = this.diskList[id].source;
                            this.dbList[id].ts = this.diskList[id].ts;
                            this.dbList[id].from = this.from;
                            this.log.debug(`Update DB with ${id}`);
                            void this.adapter.setForeignObject(id, this.dbList[id] as ioBroker.Object);
                        }
                        files.splice(f, 1);
                        objects.splice(o, 1);
                        break;
                    }
                }
            }
        }

        // go through objects, that does not exist on disk
        for (let o = objects.length - 1; o >= 0; o--) {
            if (nullIds.includes(`${dirDB}.${objects[o]}`) || this._isUnreadable(`${dirDB}.${objects[o]}`)) {
                // the file is there, but still has null characters or could not be read
                continue;
            }
            const fileName = this._scriptId2FileName(
                `${dirDB}.${objects[o]}`,
                this.dbList[`${dirDB}.${objects[o]}`].common.engineType,
            );
            this.log.info(`Created script file on disk ${fileName}`);
            const f = `script.js.${fileName
                .substring(this.diskRoot.length)
                .replace(/[\\/]/g, '.')
                .replace(/\.js$|\.ts$/g, '')}`;
            this.diskList[f] = { name: fileName, source: this.dbList[`${dirDB}.${objects[o]}`].common.source, ts: 0 };
            this._writeFile(f);
        }

        // go through files, that does not exist in DB
        for (let f = files.length - 1; f >= 0; f--) {
            // read creation time
            const id = `${dirDB}.${files[f]}`;
            if (this.diskList[id] && this.diskList[id].ts > lastSyncTime) {
                // The file was created after last sync. So create it in DB too
                this.dbList[id] = {
                    _id: id,
                    common: {
                        name: files[f],
                        enabled: false,
                        source: this.diskList[id].source,
                        engine: `system.adapter.${this.adapter.namespace}`,
                        engineType: Mirror.detectType(this.diskList[id].name, this.diskList[id].source),
                        debug: false,
                        verbose: false,
                    },
                    type: 'script',
                    ts: this.diskList[id].ts,
                    native: {},
                };
                this.log.debug(`Create script in DB with ${id}`);
                // ensure that every script has a folder and if not, then create it
                this._checkIfAllFoldersAreExist(id, this.dbList);
                void this.adapter.setForeignObject(id, this.dbList[id] as ioBroker.Object);
            } else {
                this.log.warn(`Please delete file ${join(dirDisk, files[f])}`);
            }
        }
    }

    private _scriptId2FileName(id: string, type: ScriptType): string {
        id = id.substring('script.js.'.length);
        const parts = id.split('.');
        return (
            join(this.diskRoot, parts.join('/')).replace(/\\/g, '/') +
            (type && type.toLowerCase() === 'typescript/ts' ? '.ts' : '.js')
        );
    }

    private _fileName2scriptId(file: string): string {
        file = file.substring(this.diskRoot.length).replace(/\.js$/g, '').replace(/\.ts$/g, '');
        const parts = file.replace(/\\/g, '/').split('/');
        if (!parts[0] && parts.length) {
            parts.shift();
        }

        return `script.js.${parts.join('.')}`;
    }

    /**
     * Whether the file of a script may be on disk with a content that the mirror does not know
     *
     * @param id the ID of the script
     */
    private _isUnreadable(id: string): boolean {
        for (const one of this.unreadable) {
            if (id === one || id.startsWith(`${one}.`)) {
                return true;
            }
        }
        return false;
    }

    /**
     * Remembers a file or folder that could not be read
     *
     * @param path the file or folder
     */
    private _setUnreadable(path: string): void {
        // the mirror directory itself results in "script.js."
        this.unreadable.add(this._fileName2scriptId(path).replace(/\.$/, ''));
    }

    removeScriptsInFolder(folder: string): void {
        // Deleting a folder on disk is meant to delete its scripts in the database - that is what
        // the mirroring is for. A folder that only *looks* gone because the mirror directory as a
        // whole became unreachable is a different story: an unmounted share or a changed permission
        // would otherwise take the scripts with it. In that case nothing is deleted and the next
        // start syncs the directory again from the database.
        if (!existsSync(this.diskRoot)) {
            this.log.warn(
                `Mirror directory ${this.diskRoot} is not accessible - the scripts of ${folder} are kept in the database`,
            );
            return;
        }

        // get all files in this folder
        const folderId = this._fileName2scriptId(folder);
        for (const id in this.dbList) {
            if (
                Object.prototype.hasOwnProperty.call(this.dbList, id) &&
                (id.startsWith(folderId) || id === folderId.replace(/\.$/, ''))
            ) {
                // delete it
                if (this.dbList[id]) {
                    this.log.debug(`Delete script ${id} in DB`);
                    delete this.dbList[id];
                    this.adapter.delForeignObject(id);
                }
                if (this.diskList[id]) {
                    delete this.diskList[id];
                }
            }
        }
    }

    onFileChange(_event: 'change' | 'create' | 'delete' | 'rename', file: string): void {
        if (!this.ready) {
            return;
        }
        let stats: Stats | undefined;
        const exists = existsSync(file);
        if (exists) {
            try {
                stats = statSync(file);
            } catch (err: unknown) {
                this.log.error(`Cannot read file ${file}: ${err as Error}`);
            }

            if (stats?.isDirectory()) {
                file = file.endsWith('/') ? file : `${file}/`;
                if (exists) {
                    !this.watchedFolder[file] && this.watchFolders(file);
                    try {
                        // scan folder anew
                        const files = readdirSync(file).filter(name => !name.startsWith('.'));

                        // update all files in this directory
                        files.forEach(f => this.onFileChange('change', join(file, f).replace(/\\/g, '/')));
                    } catch (err: unknown) {
                        this.log.error(`Error while checking files in directory ${file}: ${err as Error}`);
                    }
                } else {
                    if (this.watchedFolder[file]) {
                        this.watchedFolder[file].close();
                        delete this.watchedFolder[file];
                    }
                    this.removeScriptsInFolder(file);
                }
                return;
            }
        } else if (this.watchedFolder[file]) {
            if (!exists) {
                try {
                    if (this.watchedFolder[file]) {
                        this.watchedFolder[file].close();
                        delete this.watchedFolder[file];
                    }
                } catch {
                    // ignore error
                }
                this.removeScriptsInFolder(file);
            }
            return;
        } else if (this.watchedFolder[`${file}/`]) {
            if (!exists) {
                file = `${file}/`;
                // delete all files in this folder

                try {
                    if (this.watchedFolder[file]) {
                        this.watchedFolder[file].close();
                        delete this.watchedFolder[file];
                    }
                } catch {
                    // ignore error
                }
                this.removeScriptsInFolder(file);
            }
            return;
        }

        if (!file.match(/\.ts$|\.js$/)) {
            return;
        }
        const id = this._fileName2scriptId(file);

        /*
         * What happened to the file is decided only once it was quiet for FILE_CHANGE_DEBOUNCE_MS, and not by
         * the event: Node reports only "change" and "rename", and "rename" comes for a new file as much as for
         * a deleted one - also for a file that an editor saves through a temporary file renamed over the old
         * one. An editor that moves the old version away first even lets the file vanish for a moment. Taking
         * every "rename" for a deletion removed scripts whose files were still there.
         */
        if (this.changeTimers[file]) {
            clearTimeout(this.changeTimers[file]);
        }
        delete this.nullRetries[file];
        this.changeTimers[file] = setTimeout(() => {
            delete this.changeTimers[file];
            this._processFileChange(file, id);
        }, FILE_CHANGE_DEBOUNCE_MS);
    }

    /**
     * Reads a file through one handle, so that its time and its source are of the same file even if it is
     * replaced meanwhile.
     *
     * @param file the file to read
     * @returns its source and modification time, or `null` if there is no such file
     */
    private static _readScriptFile(file: string): { source: string; ts: number } | null {
        let fd: number;
        try {
            fd = openSync(file, 'r');
        } catch (err: unknown) {
            if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
                return null;
            }
            throw err;
        }
        try {
            return { ts: fstatSync(fd).mtime.getTime(), source: readFileSync(fd).toString() };
        } finally {
            closeSync(fd);
        }
    }

    /**
     * Takes a file over into the DB once it was quiet for FILE_CHANGE_DEBOUNCE_MS: its source if it is there,
     * otherwise its deletion.
     *
     * @param file the changed file
     * @param id the ID of its script
     */
    private _processFileChange(file: string, id: string): void {
        if (!this.ready) {
            return;
        }
        let content: { source: string; ts: number } | null;
        try {
            content = Mirror._readScriptFile(file);
        } catch (err: unknown) {
            this.log.error(`Cannot read file ${file}: ${err as Error}`);
            return;
        }
        if (content?.source.includes('\0')) {
            this._retryNullFile(file, id);
            return;
        }
        delete this.nullRetries[file];
        if (!content) {
            // gone for good, not only for a moment
            this._processFileDelete(id, file);
            this.adapter.setForeignState(this.lastSyncID, Date.now(), true);
            return;
        }
        const { source, ts } = content;
        try {
            this.diskList[id] = { ts, source, name: file };

            if (this.dbList[id]) {
                if (this.dbList[id].common.source !== source) {
                    this._warnAboutGeneratedCode(id, file, source);
                    this.dbList[id].common.source = source;
                    this.dbList[id].ts = ts;
                    this.log.debug(`Update script ${id} in DB`);
                    this.dbList[id].from = this.from;
                    /*
                     * Only the source. Writing the whole cached object would carry everything
                     * else in it back into the database as well, and a file says nothing about
                     * whether its script is enabled or which instance runs it (#2396). Together
                     * with the cache being kept in step above this holds even when the object
                     * changes while a write is on its way.
                     */
                    void this.adapter.extendForeignObject(id, {
                        common: { source },
                    } as Partial<ioBroker.ScriptObject>);
                } else {
                    this.dbList[id].ts = ts;
                }
            } else {
                this.log.debug(`Create script ${id} in DB`);
                const parts = id.split('.');
                // new script
                this.dbList[id] = {
                    _id: id,
                    common: {
                        name: parts.pop(),
                        engineType: Mirror.detectType(file, source),
                        source,
                        enabled: false,
                        engine: `system.adapter.${this.adapter.namespace}`,
                        debug: false,
                        verbose: false,
                    },
                    type: 'script',
                    native: {},
                    ts: ts,
                };
                this._checkIfAllFoldersAreExist(id, this.dbList);
                void this.adapter.setForeignObject(id, this.dbList[id] as ioBroker.Object);
            }
        } catch (err: unknown) {
            this.log.error(`Cannot take over file ${file}: ${err as Error}`);
        }
        this.adapter.setForeignState(this.lastSyncID, Date.now(), true);
    }

    /**
     * Tells the user that a change of a file is not in the blocks of its script. Call it before the source is taken
     * over.
     *
     * @param id the ID of the script
     * @param file its changed file
     * @param source the new source
     */
    private _warnAboutGeneratedCode(id: string, file: string, source: string): void {
        const { engineType, source: oldSource } = this.dbList[id].common;
        if (isOnlyGeneratedCodeChanged(engineType, oldSource, source)) {
            this.log.warn(
                `In file ${file} only the generated code of the ${engineType} script ${id} was changed, but not its blocks. The script runs with the new code, but the editor still shows the old blocks, and saving the script there undoes the change. Please change the blocks in the editor`,
            );
        }
    }

    /**
     * Reads a file with null characters again later, at most NULL_RETRY_COUNT times. The next event of the file
     * replaces the timer and starts the count anew.
     *
     * @param file the file with null characters
     * @param id the ID of its script
     */
    private _retryNullFile(file: string, id: string): void {
        const retries = this.nullRetries[file] || 0;
        if (retries >= NULL_RETRY_COUNT) {
            delete this.nullRetries[file];
            this.log.warn(`File ${file} contains null characters and was not taken over`);
            return;
        }
        this.nullRetries[file] = retries + 1;
        this.log.debug(`File ${file} contains null characters, read it again (${retries + 1}/${NULL_RETRY_COUNT})`);
        this.changeTimers[file] = setTimeout(() => {
            delete this.changeTimers[file];
            this._processFileChange(file, id);
        }, NULL_RETRY_DELAY_MS);
    }

    /**
     * Deletes the script of a file that is gone.
     *
     * @param id the ID of the script
     * @param file the file that is gone
     */
    private _processFileDelete(id: string, file: string): void {
        // As in removeScriptsInFolder(): a file that only *looks* gone because the whole mirror directory became
        // unreachable (an unmounted share, a changed permission) must not take its script with it.
        if (!existsSync(this.diskRoot)) {
            this.log.warn(
                `Mirror directory ${this.diskRoot} is not accessible - the script ${id} is kept in the database`,
            );
            return;
        }
        // <name>.js and <name>.ts are files of the same script: when the script changes its type, the file with
        // the other extension replaces the old one, and the old one being gone is no deletion of the script
        const scriptFile = this.diskList[id]?.name;
        if (scriptFile && extname(scriptFile) !== extname(file) && existsSync(scriptFile)) {
            this.log.debug(`${file} was replaced by ${scriptFile}`);
            return;
        }
        if (this.dbList[id]) {
            this.log.debug(`Delete script ${id} in DB`);
            delete this.dbList[id];
            this.adapter.delForeignObject(id);
        }
        if (this.diskList[id]) {
            delete this.diskList[id];
        }
    }

    /**
     * What keeps the mirroring from working now, for the system health of admin; `null` if it works
     *
     * @param timeoutMs how long to wait for the directory: an unmounted network share may not answer
     */
    async getProblem(timeoutMs: number = ACCESS_TIMEOUT_MS): Promise<MirrorProblem | null> {
        if (this.createError !== null) {
            return { kind: 'create', path: this.diskRoot, detail: this.createError };
        }
        if (!(await reachable(this.diskRoot, timeoutMs))) {
            return { kind: 'access', path: this.diskRoot };
        }
        for (const folder of Object.keys(this.watchErrors)) {
            // a folder that is gone (e.g. deleted right after it was created) needs no watcher
            if (await reachable(folder, timeoutMs)) {
                return { kind: 'watch', path: folder, detail: this.watchErrors[folder] };
            }
            delete this.watchErrors[folder];
        }
        return null;
    }

    /** Stops all watchers and drops the changes that were not processed yet */
    destroy(): void {
        Object.values(this.changeTimers).forEach(timer => clearTimeout(timer));
        this.changeTimers = {};
        this.ready = false;
        for (const watcher of [...Object.values(this.watchedFolder), ...this.watchedLinks]) {
            try {
                watcher.close();
            } catch {
                // ignore error
            }
        }
        this.watchedFolder = {};
        this.watchedLinks = [];
    }

    onObjectChange(id: string, obj: ioBroker.ScriptObject | null | undefined): void {
        if (!this.dbList || !id || !this.ready) {
            return;
        }

        if (!obj?.common) {
            // File was deleted
            if (this.dbList[id]) {
                /*
                 * A deleted object comes without its type, so the file name is taken from what the mirror knows:
                 * the file it wrote or found, else the type of the script it had. Built from the deleted object
                 * it always ended in .js and the .ts file of a TypeScript script stayed on disk, also when the
                 * script was only renamed or moved.
                 */
                const file =
                    this.diskList[id]?.name ||
                    this._scriptId2FileName(id, this.dbList[id].common?.engineType as ScriptType);
                delete this.dbList[id];
                const folderId = Mirror.getDBFolder(id);
                if (this.dbList[folderId]) {
                    this.updateFolderTime(folderId);
                }

                if (existsSync(file)) {
                    try {
                        this.log.debug(`Delete ${file} on disk`);
                        unlinkSync(file);
                    } catch (err: unknown) {
                        this.log.error(`Cannot delete ${file}: ${err as Error}`);
                    }
                }
                if (this.diskList[id]) {
                    delete this.diskList[id];
                }
            }
        } else if (obj.type === 'script' && id.startsWith('script.js.')) {
            const file = this._scriptId2FileName(id, obj.common.engineType as ScriptType);
            const known = this.dbList[id];
            /*
             * The cache follows *every* change of the object, not only one that touched the source.
             * It used to be refreshed only on a changed source, so enabling a script in the admin or
             * moving it to another instance left a stale copy here - and the next change of the file
             * on disk wrote that copy back, which silently disabled the script again and pulled it
             * back to its old instance (#2396).
             */
            this.dbList[id] = obj;
            const sourceChanged = !known || known.common.source !== obj.common.source;
            // A script that became TypeScript or JavaScript (e.g. by a ZIP import) gets a file with the other extension
            const previousFile = this.diskList[id]?.name;
            const typeChanged = !!previousFile && extname(previousFile) !== extname(file);
            const differs = this.diskList[id]
                ? this.diskList[id].source !== obj.common.source
                : // e.g. only enabled: that is no reason to overwrite a file whose content is not known
                  !this._isUnreadable(id);
            if (sourceChanged || typeChanged || differs) {
                this.log.debug(`${known ? 'Update' : 'Create'} ${file} on disk`);
                this.diskList[id] = { ts: 0, source: obj.common.source, name: file };
                if (this._writeFile(id) && typeChanged && existsSync(previousFile)) {
                    try {
                        this.log.debug(`Delete ${previousFile} on disk`);
                        unlinkSync(previousFile);
                    } catch (err: unknown) {
                        this.log.error(`Cannot delete ${previousFile}: ${err as Error}`);
                    }
                }
            }
            this.dbList[id].ts = Date.now();
        }

        this.adapter.setForeignState(this.lastSyncID, Date.now(), true);
    }

    scanDisk(
        dirPath?: string,
        list?: Record<string, { ts: number; source: string; name: string }>,
    ): Record<string, { ts: number; source: string; name: string }> {
        dirPath = dirPath || this.diskRoot;
        list = list || {};
        if (!dirPath || dirPath.startsWith('.') || !existsSync(dirPath)) {
            return list;
        }

        let files: string[];
        try {
            files = readdirSync(dirPath).filter(name => !name.startsWith('.'));
        } catch (err: unknown) {
            this.log.error(`Error while checking files in directory ${dirPath}: ${err as Error}`);
            this._setUnreadable(dirPath);
            return list;
        }

        for (const file of files) {
            const fullName = join(dirPath, file);
            // One entry that cannot be read, e.g. a broken link, must not hide the other files of the folder: sync()
            // would take them for missing and overwrite them with the scripts of the DB
            try {
                if (statSync(fullName).isDirectory()) {
                    this.scanDisk(fullName.replace(/\\/g, '/'), list);
                } else if (file.match(/\.js$|\.ts$/)) {
                    const content = Mirror._readScriptFile(fullName);
                    if (!content) {
                        // deleted meanwhile
                        continue;
                    }
                    if (content.source.includes('\0')) {
                        // still being copied: sync() leaves it alone, it is read again after the start (#2620)
                        this.nullRetries[fullName.replace(/\\/g, '/')] = 0;
                        continue;
                    }
                    list[this._fileName2scriptId(fullName)] = { ...content, name: fullName };
                }
            } catch (err: unknown) {
                this.log.error(`Cannot read ${fullName}: ${err as Error}`);
                this._setUnreadable(fullName);
            }
        }
        return list;
    }

    private _checkIfAllFoldersAreExist(id: string, list: Record<string, ioBroker.BaseObject>): void {
        const parts = id.split('.');
        for (let i = parts.length - 1; i >= 2; i--) {
            parts.pop();
            const folderId = parts.join('.');
            if (!list[folderId]) {
                const obj: ioBroker.ChannelObject = {
                    _id: folderId,
                    common: {
                        name: parts[parts.length - 1],
                    },
                    type: 'channel',
                    native: {},
                };
                list[folderId] = obj;
                try {
                    this.adapter.setForeignObject(folderId, obj, err => {
                        if (err) {
                            this.log.warn(`Error while checking script folder ${folderId} for id "${id}": ${err}`);
                        }
                    });
                } catch (err: unknown) {
                    this.log.warn(`Error while checking script folder ${folderId} for id "${id}": ${err as Error}`);
                }
            }
        }
    }

    scanDB(cb: (list: Record<string, ioBroker.BaseObject>) => void): void {
        this.adapter.getObjectView(
            'system',
            'channel',
            { startkey: 'script.js.', endkey: 'script.js.\u9999' },
            (err, res) => {
                // this is not required, because JavaScript subscribes on ALL objects
                // adapter.subscribeForeignObjects('script.js.*');
                const list: Record<string, ioBroker.ChannelObject | ioBroker.ScriptObject> = {};
                if (err) {
                    this.log.error(`Error while checking scripts channel from objects database: ${err}`);
                }
                if (res?.rows) {
                    for (let i = 0; i < res.rows.length; i++) {
                        const value = res.rows[i].value;
                        if (value?._id && value.common) {
                            list[res.rows[i].value._id] = res.rows[i].value;
                        }
                    }
                }
                this.adapter.getObjectView(
                    'script',
                    'javascript',
                    { startkey: 'script.js.', endkey: 'script.js.\u9999' },
                    (err, res) => {
                        if (err) {
                            this.log.error(`Error while checking scripts javascript from objects database: ${err}`);
                        }
                        if (res?.rows) {
                            for (let i = 0; i < res.rows.length; i++) {
                                const value = res.rows[i].value;
                                if (value?._id && value.common) {
                                    list[res.rows[i].value._id] = res.rows[i].value;
                                    // ensure that every script has a folder and if not, then create it
                                    this._checkIfAllFoldersAreExist(res.rows[i].value._id, list);
                                }
                            }
                        }
                        cb?.(list);
                    },
                );
            },
        );
    }
}
