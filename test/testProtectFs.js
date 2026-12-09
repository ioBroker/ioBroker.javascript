'use strict';

/**
 * Scripts get a wrapped `fs` (ProtectFs) that checks the paths before it calls Node. It must answer
 * like Node otherwise: `fs.promises.readdir(dir)` returned Dirent objects instead of the names,
 * because the wrapper added `withFileTypes: true` when the script gave no options.
 *
 * Run: npx mocha test/testProtectFs.js --exit
 */
const assert = require('node:assert').strict;
const nodeFs = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const ProtectFs = require('../build/lib/protectFs').default;

const silentLog = { silly() {}, debug() {}, info() {}, warn() {}, error() {}, level: 'info' };

describe('ProtectFs readdir', () => {
    let dir;
    let fs;

    before(() => {
        dir = nodeFs.mkdtempSync(join(tmpdir(), 'protectfs-'));
        nodeFs.writeFileSync(join(dir, 'a.txt'), 'a');
        nodeFs.mkdirSync(join(dir, 'sub'));
        nodeFs.writeFileSync(join(dir, 'sub', 'b.txt'), 'b');
        fs = new ProtectFs(silentLog, join(dir, 'iobroker-data'));
    });

    after(() => nodeFs.rmSync(dir, { recursive: true, force: true }));

    it('fs.promises.readdir(dir) returns the names, as in Node', async () => {
        const names = await fs.promises.readdir(dir);
        assert.deepEqual(names.sort(), ['a.txt', 'sub']);
        assert.deepEqual(names.sort(), (await nodeFs.promises.readdir(dir)).sort());
    });

    it('fs.promises.readdir(dir, { withFileTypes: true }) returns Dirent objects', async () => {
        const entries = await fs.promises.readdir(dir, { withFileTypes: true });
        const byName = Object.fromEntries(entries.map(e => [e.name, e]));
        assert.ok(byName['a.txt'].isFile());
        assert.ok(byName.sub.isDirectory());
    });

    it('fs.promises.readdir passes the encoding and recursive on', async () => {
        assert.deepEqual((await fs.promises.readdir(dir, 'utf8')).sort(), ['a.txt', 'sub']);
        const buffers = await fs.promises.readdir(dir, { encoding: 'buffer' });
        assert.ok(buffers.every(name => Buffer.isBuffer(name)));
        const all = (await fs.promises.readdir(dir, { recursive: true })).map(name => name.replace(/\\/g, '/'));
        assert.deepEqual(all.sort(), ['a.txt', 'sub', 'sub/b.txt']);
    });

    it('fs.readdir(dir, callback) and fs.readdirSync(dir) return the names as well', async () => {
        const names = await new Promise((resolve, reject) =>
            fs.readdir(dir, (err, files) => (err ? reject(err) : resolve(files))),
        );
        assert.deepEqual(names.sort(), ['a.txt', 'sub']);
        assert.deepEqual(fs.readdirSync(dir).sort(), ['a.txt', 'sub']);
    });
});
