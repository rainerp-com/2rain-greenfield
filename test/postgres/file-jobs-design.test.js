"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-858 (estimate 200 s)
/**
 * EXCEL-IN-1: what a company says of its rows, and what a person says of a file:
 * names that become records, rows that change what is there, columns that read
 * two ways, sheets, rows that are the same, a design that changes on the way.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const LIST = 'custom_lantern';
const HEAD = ['Code', 'Name', 'Price', 'Maker'];
const CAD = { 'currency-3': 'CAD' };
const column = (entity, name) => (0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(entity, 'field', name));
(0, node_test_1.default)('what a company says of its rows, and a person of a file', async (t) => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const lanterns = async (mark) => (await w.live(file_jobs_world_js_1.LANTERN))
            .map((row) => ({
            id: String(row.record_id),
            revision: Number(row.revision),
            code: String(row[column(file_jobs_world_js_1.LANTERN, 'code')]),
            name: String(row[column(file_jobs_world_js_1.LANTERN, 'name')]),
            price: row[column(file_jobs_world_js_1.LANTERN, 'price')],
            share: row[column(file_jobs_world_js_1.LANTERN, 'share')],
            maker: row[(0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'relation', 'maker') + '/target-record-id')],
        }))
            .filter(({ code }) => code.startsWith(mark))
            .sort((a, b) => a.code.localeCompare(b.code));
        const makers = async () => (await w.live(file_jobs_world_js_1.MAKER)).map((row) => ({
            id: String(row.record_id),
            name: String(row[column(file_jobs_world_js_1.MAKER, 'name')]),
        }));
        const addMaker = async (name, code = null) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.f.invoke('custom_lantern_maker_create', {
                recordId,
                legalEntityId: w.f.scope,
                values: {
                    [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.MAKER, 'field', 'name')]: name,
                    [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.MAKER, 'field', 'short_code')]: code,
                },
            }, (0, node_crypto_1.randomUUID)(), 'manager');
            strict_1.default.equal(made.outcome, 'succeeded');
            return recordId;
        };
        await t.test('a link by name or code; two that fit are not chosen between; one that is missing is made once, and goes again', async () => {
            const bright = await addMaker('Bright Works', 'BW');
            await addMaker('Twin Lamps');
            await addMaker('Twin Lamps');
            const rows = [
                ['A-1', 'By name', { n: '1' }, 'Bright Works'],
                ['A-2', 'By code', { n: '2' }, 'BW'],
                ['A-3', 'Two fit', { n: '3' }, 'Twin Lamps'],
                ['A-4', 'New', { n: '4' }, 'Glow House'],
                ['A-5', 'New too', { n: '5' }, 'glow  house'],
            ];
            const page = await w.review(LIST, (0, file_jobs_world_js_1.sheet)([HEAD, ...rows]), CAD);
            const words = (0, file_import_world_js_1.said)(page.html);
            strict_1.default.match(words, /New 4 records/u);
            strict_1.default.match(words, /New because a row names it: Maker 1 record/u);
            strict_1.default.match(words, /4 Maker: More than one Maker is called "Twin Lamps"/u);
            strict_1.default.equal((await makers()).length, 3, 'a check made a maker');
            const done = await w.settle(LIST, await w.pressJob(LIST, page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 4\. Not saved: 1\./u);
            const made = (await makers()).filter(({ name }) => /glow/iu.test(name));
            strict_1.default.equal(made.length, 1);
            strict_1.default.deepEqual((await lanterns('A-')).map(({ maker }) => maker), [bright, bright, made[0].id, made[0].id]);
            const undo = await w.settle(LIST, await w.pressJob(LIST, await w.pressJob(LIST, done, 'undo'), 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /Taken back: 4\. Stay: 0\./u);
            strict_1.default.deepEqual((await makers()).map(({ name }) => name).sort(), ['Bright Works', 'Twin Lamps', 'Twin Lamps'], 'the maker that only these rows named');
        });
        await t.test('rows that change what is there: read first, and put back in one press but for what somebody changed since', async () => {
            const first = await w.settle(LIST, await w.pressJob(LIST, await w.review(LIST, (0, file_jobs_world_js_1.sheet)([
                HEAD,
                ['B-1', 'One', { n: '10' }, null],
                ['B-2', 'Two', { n: '20' }, null],
                ['B-3', 'Three', { n: '30' }, null],
            ]), CAD), 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(first.html), /Saved: 3\./u);
            const page = await w.review(LIST, (0, file_jobs_world_js_1.sheet)([
                HEAD,
                ['B-1', 'One', { n: '11.5' }, null],
                ['B-2', 'Two more', { n: '20' }, null],
                ['B-3', 'Three', { n: '30' }, null],
                ['B-4', 'Four', { n: '40' }, null],
            ]), CAD);
            const words = (0, file_import_world_js_1.said)(page.html);
            strict_1.default.match(words, /New 1 record /u);
            strict_1.default.match(words, /Change 2 records/u);
            strict_1.default.match(words, /In already, not added again 1 record/u);
            strict_1.default.match(words, /Price 10\.00 Price 11\.50/u);
            const done = await w.settle(LIST, await w.pressJob(LIST, page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 3\./u);
            const after = await lanterns('B-');
            strict_1.default.deepEqual(after.map(({ name, price }) => [name, Number(price)]), [
                ['One', 11.5],
                ['Two more', 20],
                ['Three', 30],
                ['Four', 40],
            ]);
            const touched = await w.f.invoke('custom_lantern_update', {
                recordId: after[1].id,
                expectedRevision: after[1].revision,
                patch: { [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'field', 'name')]: 'By hand' },
            });
            strict_1.default.equal(touched.outcome, 'succeeded');
            const undo = await w.settle(LIST, await w.pressJob(LIST, await w.pressJob(LIST, done, 'undo'), 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /Taken back: 2\. Stay: 1\./u);
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /It was changed after the import/u);
            strict_1.default.deepEqual((await lanterns('B-')).map(({ name, price }) => [
                name,
                Number(price),
            ]), [
                ['One', 10],
                ['By hand', 20],
                ['Three', 30],
            ]);
        });
        await t.test('the sheet, the row of names, and one question for a column', async () => {
            const read = await w.upload(LIST, (0, workbook_js_1.workbook)([
                { name: 'Read me', rows: [['Nothing'], ['here']] },
                {
                    name: 'Prices',
                    rows: [
                        ['Lanterns in May'],
                        ['Code', 'Name', 'Price', 'Share'],
                        ['C-1', 'One', '1,234', { n: '0.05', format: '0%' }],
                        ['C-2', 'Two', '2,500', { n: '0.125', format: '0.0%' }],
                    ],
                },
            ]));
            strict_1.default.match(read.html, /<option value="1" selected>Read me/u);
            const sheets = {
                importAction: 'match',
                importJob: /name="importJob" value="([^"]+)"/u.exec(read.html)[1],
                fileName: 'lanterns.xlsx',
                sheetBefore: '1',
                sheet: '2',
                headerRow: '1',
            };
            const prices = await w.postForm(LIST, sheets);
            strict_1.default.match(prices.html, /name="headerRow"[^>]* value="2"/u);
            // Another row of names is the person's to choose, and said when wrong.
            const wrong = await w.postForm(LIST, {
                ...sheets,
                sheetBefore: '2',
                headerRow: '9',
            });
            strict_1.default.match((0, file_import_world_js_1.said)(wrong.html), /Row 9 of “Prices” names no column/u);
            const columns = { ...w.columnsOf(prices.html), ...CAD };
            const asked = await w.postForm(LIST, columns);
            strict_1.default.match((0, file_import_world_js_1.said)(asked.html), /“1,234” stands there as text and can be read two ways/u);
            strict_1.default.match((0, file_import_world_js_1.said)(asked.html), /“5%” is a percentage/u);
            const page = await w.settle(LIST, await w.postForm(LIST, {
                ...columns,
                'numbers-3': 'dot',
                'percent-4': 'fraction',
            }));
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /New 2 records/u);
            const done = await w.settle(LIST, await w.pressJob(LIST, page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 2\./u);
            strict_1.default.deepEqual((await lanterns('C-')).map(({ price, share }) => [
                Number(price),
                Number(share),
            ]), [
                [1234, 0.05],
                [2500, 0.125],
            ]);
        });
        await t.test('a CSV of more rows than one transaction holds is a job too, and customers get their role', async () => {
            const text = 'Party number,Name\n' +
                Array.from({ length: 130 }, (_, at) => `Q-${String(at + 1)},Quay ${String(at + 1)}`).join('\n') +
                '\nQ-7,Quay 7\n';
            const parties = async () => (await w.live(file_import_world_js_1.PARTY)).filter((row) => Object.values(row).some((value) => /^Quay /u.test(String(value)))).length;
            const read = await w.upload('party', Buffer.from(text), 'quays.csv');
            const columns = {
                ...w.columnsOf(read.html),
                [`kind:${change_history_fixture_js_1.NS}:option.customer`]: 'yes',
            };
            const page = await w.settle('party', await w.postForm('party', columns));
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /New 130 records/u);
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /132 Party number: Row 8 has “Q-7” too/u);
            const done = await w.settle('party', await w.pressJob('party', page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 130\. Not saved: 1\./u);
            strict_1.default.equal(await parties(), 130);
            const roles = async () => (await w.live(`${change_history_fixture_js_1.NS}:entity.party_role`)).length;
            const with_ = await roles();
            const undo = await w.settle('party', await w.pressJob('party', await w.pressJob('party', done, 'undo'), 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /Taken back: 130\. Stay: 0\./u);
            strict_1.default.equal(await parties(), 0);
            strict_1.default.equal(await roles(), with_ - 130);
        });
        await t.test('a file above 16 MB is told in words', async () => {
            const page = await w.upload(LIST, Buffer.alloc(17 * 1024 * 1024, 'a'));
            strict_1.default.equal(page.status, 413);
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /The file is larger than 16 MB\. Split it/u);
        });
        await t.test('rows that are the same in every cell are asked about', async () => {
            const list = 'custom_lantern_maker';
            const names = (0, file_jobs_world_js_1.sheet)([['Name'], ['Fen'], ['Moor'], ['Fen'], ['Fen']]);
            const read = await w.upload(list, (0, workbook_js_1.workbook)(names));
            const columns = w.columnsOf(read.html);
            const asked = await w.postForm(list, columns);
            strict_1.default.match((0, file_import_world_js_1.said)(asked.html), /rows 2, 4, 5/u);
            for (const [repeats, words] of [
                ['one', /New 2 records .*row 4, the same as row 2; row 5/u],
                ['each', /New 4 records/u],
            ])
                strict_1.default.match((0, file_import_world_js_1.said)((await w.settle(list, await w.postForm(list, { ...columns, repeats }))).html), words);
        });
        await t.test('the design changes on the way: it waits, and the rest is read and checked anew', async () => {
            const jobs = w.f.app.runtime.bulkJobs;
            const as = (run) => w.f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            // Only the test does a piece here, not the worker of the application.
            const advance = jobs.advance.bind(jobs);
            jobs.advance = (view, company, jobId) => jobs.look(view, company, jobId);
            try {
                const text = Array.from({ length: 120 }, (_, at) => [
                    `E-${String(at + 1)}`,
                    'Late',
                    { n: '1' },
                    null,
                ]);
                const read = await w.upload(LIST, (0, workbook_js_1.workbook)((0, file_jobs_world_js_1.sheet)([HEAD, ...text])));
                const page = await w.postForm(LIST, {
                    ...w.columnsOf(read.html),
                    ...CAD,
                });
                const jobId = /importJob=([0-9a-f-]{36})/u.exec(page.html)[1];
                for (let state = 'gathering'; state === 'gathering';)
                    ({ state } = await as((view) => advance(view, w.f.scope, jobId, 2_000)));
                await as((view) => jobs.begin(view, w.f.scope, jobId, (0, node_crypto_1.randomUUID)()));
                const first = await as((view) => advance(view, w.f.scope, jobId, 1));
                strict_1.default.ok(first.done > 0 && first.done < 120, String(first.done));
                // As if another release said something else of the type.
                await w.f.pool.query('ALTER TABLE platform.bulk_jobs DISABLE TRIGGER USER');
                await w.f.pool.query('UPDATE platform.bulk_jobs SET contract = $2 WHERE job_id = $1', [jobId, '0'.repeat(64)]);
                await w.f.pool.query('ALTER TABLE platform.bulk_jobs ENABLE TRIGGER USER');
                const waits = await as((view) => advance(view, w.f.scope, jobId, 5_000));
                strict_1.default.deepEqual([waits.state, waits.why, waits.done], ['paused', 'changed', first.done]);
                const stuck = await w.look(LIST, jobId);
                strict_1.default.match((0, file_import_world_js_1.said)(stuck.html), /Go on with the rest/u);
                jobs.advance = advance;
                const rest = await w.settle(LIST, await w.pressJob(LIST, stuck, 'rest'));
                strict_1.default.match((0, file_import_world_js_1.said)(rest.html), new RegExp(`New ${String(120 - first.done)} records`, 'u'));
                const done = await w.settle(LIST, await w.pressJob(LIST, rest, 'begin'));
                strict_1.default.match((0, file_import_world_js_1.said)(done.html), new RegExp(`Saved: ${String(120 - first.done)}\\.`, 'u'));
                const all = await lanterns('E-');
                strict_1.default.equal(all.length, 120);
                strict_1.default.equal(new Set(all.map(({ code }) => code)).size, 120);
            }
            finally {
                jobs.advance = advance;
            }
        });
    }, (0, file_jobs_world_js_1.jobRelease)([
        (0, file_jobs_world_js_1.lanternPage)({
            same: [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'field', 'code')],
            ifSame: 'replace',
            makeMissing: [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'relation', 'maker')],
        }),
        (0, file_jobs_world_js_1.voyagePage)(),
        { kind: 'declareFileImport', entity: file_import_world_js_1.PARTY, take: true },
        { kind: 'declareFileImport', entity: file_jobs_world_js_1.MAKER, take: true },
    ]));
});
