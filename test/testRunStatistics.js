const { expect } = require('chai');
const {
    appendFileSync,
    existsSync,
    mkdtempSync,
    readdirSync,
    readFileSync,
    rmSync,
    writeFileSync,
} = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const vm = require('node:vm');
const { RunStatistics, resolveStatisticsDays, cellOf, onlyReadable } = require('../build/lib/runStatistics');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const A = 'script.js.a';
const B = 'script.js.b';

describe('Statistics of the script runs (#2570)', () => {
    let dir;
    let time;
    let warnings;
    let statistics;
    const timeZone = process.env.TZ;

    const create = options =>
        new RunStatistics({
            dir: join(dir, 'statistics'),
            days: 30,
            now: () => time,
            warn: text => warnings.push(text),
            ...options,
        });
    const files = () => readdirSync(join(dir, 'statistics')).sort();
    const total = (result, id) =>
        Object.values(result.scripts[id] || {}).reduce(
            (sum, counts) => sum.map((value, i) => value + counts[i]),
            [0, 0, 0, 0, 0],
        );
    const hours = result => result.recorded.reduce((sum, ms) => sum + ms, 0) / HOUR;
    const noop = () => {};

    beforeEach(async () => {
        dir = mkdtempSync(join(tmpdir(), 'iob-statistics-'));
        process.env.TZ = 'Europe/Berlin';
        // a Wednesday, 10:00 UTC
        time = Date.UTC(2026, 11, 16, 10);
        warnings = [];
        statistics = create();
        await statistics.start();
    });

    afterEach(async () => {
        await statistics.stop();
        rmSync(dir, { recursive: true, force: true });
        if (timeZone === undefined) {
            delete process.env.TZ;
        } else {
            process.env.TZ = timeZone;
        }
    });

    it('counts 100 schedules and 50 events with 3 errors as 150 runs and 3 errors', async () => {
        for (let i = 0; i < 100; i++) {
            statistics.run(A, 'schedule', noop);
        }
        for (let i = 0; i < 50; i++) {
            try {
                statistics.run(A, 'event', () => {
                    if (i < 3) {
                        throw new Error('x');
                    }
                });
            } catch {
                statistics.error(A);
            }
        }
        const [events, schedules, errors, finished] = total(await statistics.query(7), A);
        expect([events, schedules, errors, finished]).to.deep.equal([50, 100, 3, 147]);
    });

    it('puts a run into the cell of the local weekday and hour', async () => {
        statistics.run(A, 'event', noop);
        const { scripts } = await statistics.query(7);
        // Wednesday, 11:00 in Berlin
        expect(Object.keys(scripts[A])).to.deep.equal([String(3 * 24 + 11)]);
    });

    it('waits for an async callback, also of another context, and counts its rejection once', async () => {
        const unhandled = [];
        const listeners = process.listeners('unhandledRejection');
        process.removeAllListeners('unhandledRejection');
        process.on('unhandledRejection', err => unhandled.push(err));
        try {
            const context = vm.createContext({ setTimeout });
            statistics.run(A, 'event', () =>
                vm.runInContext('(async () => { await new Promise(r => setTimeout(r, 30)); })()', context),
            );
            expect(total(await statistics.query(7), A)).to.deep.equal([1, 0, 0, 0, 0]);
            statistics.run(A, 'event', () => vm.runInContext('(async () => { throw new Error("async"); })()', context));
            await new Promise(resolve => setTimeout(resolve, 60));
            // it stays unhandled, so the adapter logs it as before
            expect(unhandled.map(err => err.message)).to.deep.equal(['async']);
            statistics.unhandledError(A, unhandled[0]);
            const [events, , errors, finished, elapsed] = total(await statistics.query(7), A);
            expect([events, errors, finished]).to.deep.equal([2, 1, 1]);
            expect(elapsed).to.be.within(20, 1000);

            // another one, of a promise nobody waited for
            statistics.unhandledError(A, new Error('other'));
            expect(total(await statistics.query(7), A)[2]).to.equal(2);
        } finally {
            process.removeAllListeners('unhandledRejection');
            listeners.forEach(listener => process.on('unhandledRejection', listener));
        }
    });

    it('distinguishes "no runs" from "not recorded"', async () => {
        time += 30 * MINUTE;
        const { recorded, scripts } = await statistics.query(7);
        expect(recorded[3 * 24 + 11]).to.equal(30 * MINUTE);
        expect(recorded.filter(Boolean)).to.have.length(1);
        expect(scripts).to.deep.equal({});
    });

    it('does not count the time while the computer slept or the clock was changed', async () => {
        time += 20 * MINUTE;
        await statistics.flush();
        time += 9 * HOUR;
        await statistics.flush();
        time -= 5 * HOUR;
        await statistics.flush();
        time += 10 * MINUTE;
        expect(hours(await statistics.query(7))).to.be.closeTo(0.5, 1e-6);
    });

    it('keeps the numbers over a restart and appends only what is new', async () => {
        statistics.run(A, 'event', noop);
        time += 10 * MINUTE;
        await statistics.stop();
        const before = readFileSync(join(dir, 'statistics', '2026-12-16.jsonl'), 'utf8');
        expect(before).to.not.match(/undefined|null/);

        time += 5 * MINUTE;
        statistics = create();
        await statistics.start();
        statistics.run(A, 'event', noop);
        statistics.run(B, 'schedule', noop);
        time += 5 * MINUTE;
        await statistics.flush();
        const after = readFileSync(join(dir, 'statistics', '2026-12-16.jsonl'), 'utf8');
        expect(after.startsWith(before)).to.equal(true);
        const result = await statistics.query(7);
        expect(total(result, A)[0]).to.equal(2);
        expect(total(result, B)[1]).to.equal(1);
        expect(hours(result)).to.be.closeTo(0.25, 1e-6);
    });

    it('writes one line per hour into the file of the UTC day', async () => {
        time = Date.UTC(2026, 11, 16, 23, 50);
        await statistics.flush();
        statistics.run(A, 'event', noop);
        time += 20 * MINUTE;
        statistics.run(A, 'event', noop);
        await statistics.flush();
        expect(files()).to.include.members(['2026-12-16.jsonl', '2026-12-17.jsonl']);
        const result = await statistics.query(7);
        // Thursday 0:00 and 1:00 in Berlin
        expect(Object.keys(result.scripts[A])).to.deep.equal([String(4 * 24), String(4 * 24 + 1)]);
        expect(result.recorded[4 * 24]).to.equal(10 * MINUTE);
        expect(result.recorded[4 * 24 + 1]).to.equal(10 * MINUTE);
    });

    it('reads a file with a line that was cut off by a crash', async () => {
        statistics.run(A, 'event', noop);
        await statistics.flush();
        const file = join(dir, 'statistics', '2026-12-16.jsonl');
        appendFileSync(file, '{"h":494674,"r":1000,"s":{"script.js.a":[1,');
        statistics.run(A, 'event', noop);
        await statistics.flush();
        appendFileSync(file, '\n[]\n{"h":494674,"r":1,"s":{"script.js.a":[1,2]}}\n');
        expect(total(await statistics.query(7), A)[0]).to.equal(2);
    });

    it('adds both hours of the end of the daylight saving time to one cell', async () => {
        // 2026-10-25: 00:00 and 01:00 UTC are both 02:00 in Berlin
        const first = Date.UTC(2026, 9, 25, 0);
        expect(cellOf(first / HOUR)).to.equal(2);
        expect(cellOf(first / HOUR + 1)).to.equal(2);
        time = first;
        await statistics.flush();
        for (let i = 0; i < 8; i++) {
            statistics.run(A, 'schedule', noop);
            time += 15 * MINUTE;
            await statistics.flush();
        }
        const result = await statistics.query(7);
        expect(result.scripts[A][2][1]).to.equal(8);
        expect(result.recorded[2]).to.equal(2 * HOUR);
    });

    it('covers each cell exactly once per week', async () => {
        const line = (hour, counts) => `${JSON.stringify({ h: hour, r: HOUR, s: { [A]: counts } })}\n`;
        const now = time / HOUR;
        for (let hour = now - 15 * 24; hour < now; hour++) {
            const day = new Date(hour * HOUR).toISOString().substring(0, 10);
            appendFileSync(join(dir, `${day}.jsonl`), line(hour, [1, 0, 0, 1, 1]));
        }
        await statistics.stop();
        statistics = create({ dir });
        time -= 1;
        for (const days of [7, 14]) {
            const result = await statistics.query(days);
            expect(
                result.recorded.every(ms => ms === (days / 7) * HOUR),
                `${days}`,
            ).to.equal(true);
            expect(total(result, A)[0]).to.equal(days * 24);
        }
    });

    it('deletes the files that are too old, and nothing else', async () => {
        time += MINUTE;
        await statistics.flush();
        for (const name of ['2026-11-15.jsonl', '2026-11-16.jsonl', 'notes.txt']) {
            writeFileSync(join(dir, 'statistics', name), '');
        }
        await statistics.stop();
        statistics = create();
        await statistics.start();
        expect(files()).to.deep.equal(['2026-11-16.jsonl', '2026-12-16.jsonl', 'notes.txt']);
        await RunStatistics.clear(join(dir, 'statistics'));
        expect(existsSync(join(dir, 'statistics'))).to.equal(false);
    });

    it('keeps the numbers when the file cannot be written, and warns once', async () => {
        await statistics.stop();
        writeFileSync(join(dir, 'blocked'), '');
        statistics = create({ dir: join(dir, 'blocked') });
        await statistics.start();
        statistics.run(A, 'event', noop);
        await statistics.flush();
        statistics.run(A, 'event', noop);
        await statistics.flush();
        expect(warnings).to.have.length(1);
        expect(total(await statistics.query(7), A)[0]).to.equal(2);
    });

    it('leaves out the scripts a user may not read', async () => {
        statistics.run(A, 'event', noop);
        statistics.run(B, 'event', noop);
        statistics.run('script.js.deleted', 'event', noop);
        const result = await statistics.query(7);
        const canRead = async id => {
            if (id === B) {
                throw new Error('permissionError');
            }
            return id === A;
        };
        const ids = async user => Object.keys((await onlyReadable(result, user, canRead)).scripts);
        expect(await ids('system.user.lena')).to.deep.equal([A]);
        expect(await ids('system.user.admin')).to.have.length(3);
        expect(await ids(undefined)).to.have.length(3);
    });

    it('reads the setting', () => {
        expect([undefined, '', null, 'x'].map(resolveStatisticsDays)).to.deep.equal([30, 30, 30, 30]);
        expect([0, '0', 7, '14', -1, 1000].map(resolveStatisticsDays)).to.deep.equal([0, 0, 7, 14, 0, 90]);
    });
});
