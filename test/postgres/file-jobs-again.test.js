"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-862 (estimate 90 s)
/**
 * EXCEL-IN-1: a file that was taken back, corrected and brought again gives
 * exactly what it says now, as often as one likes; what a person archived or
 * removed by hand stays as that person left it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const column = (entity, name) => (0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(entity, 'field', name));
const BUOY = `${change_history_fixture_js_1.NS}:entity.custom_buoy`;
const ROLE = `${change_history_fixture_js_1.NS}:entity.party_role`;
const ARCHIVED = /Its record “[^”]*” is archived, and not because an import was taken back/u;
/** Where a page has no key: what a corrected row becomes. */
const BESIDE = /both will be there/u;
const uses = (w) => {
    const yes = async (list, page) => w.settle(list, await w.pressJob(list, page, 'begin'));
    return {
        yes,
        /** In, or as far as the review goes when it has no yes. */
        bring: async (list, rows, more = {}) => {
            const review = await w.review(list, (0, file_jobs_world_js_1.sheet)(rows), more);
            return { review: (0, file_import_world_js_1.said)(review.html), page: review };
        },
        back: async (list, done) => (0, file_import_world_js_1.said)((await yes(list, await w.pressJob(list, done, 'undo'))).html),
        archive: async (entity, row) => {
            const done = await w.f.invoke(`${entity.replace(`${change_history_fixture_js_1.NS}:entity.`, '')}_archive`, {
                recordId: String(row.record_id),
                expectedRevision: Number(row.revision),
            });
            strict_1.default.equal(done.outcome, 'succeeded');
        },
    };
};
(0, node_test_1.default)('taken back, corrected and brought again', async (t) => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const { yes, bring, back, archive } = uses(w);
        await t.test('customers are customers again, each time', async () => {
            const head = ['Party number', 'Name'];
            const kind = { [`kind:${change_history_fixture_js_1.NS}:option.customer`]: 'yes' };
            const before = (await w.live(ROLE)).length;
            const quays = async () => (await w.live(file_import_world_js_1.PARTY))
                .flatMap((row) => Object.values(row).filter((value) => /^Quay /u.test(String(value))))
                .sort();
            for (const last of ['Quay three', 'Quay 3', 'Quay 3']) {
                const { review, page } = await bring('party', [head, ['Q-1', 'Quay 1'], ['Q-2', 'Quay 2'], ['Q-3', last]], kind);
                strict_1.default.match(review, /New 3 records/u);
                const done = await yes('party', page);
                strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 3\. Not saved: 0\./u);
                strict_1.default.deepEqual(await quays(), ['Quay 1', 'Quay 2', last]);
                strict_1.default.equal((await w.live(ROLE)).length, before + 3, 'their kinds');
                strict_1.default.match(await back('party', done), /Taken back: 3\. Stay: 0\./u);
                strict_1.default.equal((await w.live(ROLE)).length, before);
            }
        });
        await t.test('a voyage has the fee and the stops of the file as it is now', async () => {
            const list = 'custom_voyage';
            const file = (fee, last) => [
                ['Number', 'Captain', 'Harbour', 'Fee'],
                ['V-1', 'Ada Example', 'Northpoint', { n: fee }],
                ['V-1', 'Ada Example', last, { n: '7.5' }],
                ['V-2', 'Bo Example', 'Eastbay', { n: '3' }],
            ];
            const stops = async () => (await w.live(file_jobs_world_js_1.STOPS))
                .map((row) => `${String(row[column(file_jobs_world_js_1.STOPS, 'harbour')])} ${String(Number(row[column(file_jobs_world_js_1.STOPS, 'fee')]))}`)
                .sort();
            const money = { 'currency-4': 'CAD' };
            for (const [fee, last] of [
                ['12.5', 'Southend'],
                ['21.5', 'Westpier'],
                ['21.5', 'Westpier'],
            ]) {
                const { review, page } = await bring(list, file(fee, last), money);
                strict_1.default.match(review, /New 2 records with 3 lines/u);
                const done = await yes(list, page);
                strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 2\. Not saved: 0\./u);
                strict_1.default.deepEqual(await stops(), [
                    'Eastbay 3',
                    `Northpoint ${fee}`,
                    `${last} 7.5`,
                ]);
                strict_1.default.match(await back(list, done), /Taken back: 2\. Stay: 0\./u);
                strict_1.default.deepEqual(await stops(), []);
            }
            // A person takes a stop off, and then archives the voyage.
            await yes(list, (await bring(list, file('21.5', 'Westpier'), money)).page);
            const gone = (await w.live(file_jobs_world_js_1.STOPS)).find((row) => row[column(file_jobs_world_js_1.STOPS, 'harbour')] === 'Westpier');
            await archive(file_jobs_world_js_1.STOPS, gone);
            for (const row of (await w.live(file_jobs_world_js_1.STOPS)).filter((row) => row[column(file_jobs_world_js_1.STOPS, 'harbour')] === 'Northpoint'))
                await archive(file_jobs_world_js_1.STOPS, row);
            const first = (await w.live(file_jobs_world_js_1.VOYAGE)).find((row) => row[column(file_jobs_world_js_1.VOYAGE, 'number')] === 'V-1');
            await archive(file_jobs_world_js_1.VOYAGE, first);
            const { review } = await bring(list, file('21.5', 'Westpier'), money);
            strict_1.default.match(review, /Its record “V-1” is archived, and not because an import was taken back/u);
            strict_1.default.match(review, /In already, not added again 1 record/u);
            strict_1.default.equal((await w.live(file_jobs_world_js_1.VOYAGE)).length, 1);
            strict_1.default.deepEqual(await stops(), ['Eastbay 3']);
        });
        await t.test('a lantern has the maker of the file as it is now, and one archived by hand is named and left', async () => {
            const list = 'custom_lantern';
            const file = (maker) => [
                ['Code', 'Name', 'Price', 'Maker'],
                ['A-1', 'One', { n: '1' }, maker],
                ['A-2', 'Two', { n: '2' }, null],
            ];
            const money = { 'currency-3': 'CAD' };
            const makers = async () => {
                const names = new Map((await w.live(file_jobs_world_js_1.MAKER)).map((row) => [
                    String(row.record_id),
                    String(row[column(file_jobs_world_js_1.MAKER, 'name')]),
                ]));
                return (await w.live(file_jobs_world_js_1.LANTERN))
                    .map((row) => `${String(row[column(file_jobs_world_js_1.LANTERN, 'code')])} ${String(names.get(String(row[(0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'relation', 'maker') +
                    '/target-record-id')])))}`)
                    .sort();
            };
            let done;
            for (const maker of ['Glow House', 'Bright Works', 'Glow House']) {
                if (done)
                    strict_1.default.match(await back(list, done), /Taken back: 2\. Stay: 0\./u);
                const { review, page } = await bring(list, file(maker), money);
                strict_1.default.match(review, /New 2 records/u);
                if (done)
                    strict_1.default.match(review, /2 records of this file came in before/u);
                done = await yes(list, page);
                strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 2\. Not saved: 0\./u);
                strict_1.default.deepEqual(await makers(), [`A-1 ${maker}`, 'A-2 undefined']);
                strict_1.default.equal((await w.live(file_jobs_world_js_1.MAKER)).length, 1);
            }
            const two = (await w.live(file_jobs_world_js_1.LANTERN)).find((row) => row[column(file_jobs_world_js_1.LANTERN, 'code')] === 'A-2');
            await archive(file_jobs_world_js_1.LANTERN, two);
            const { review } = await bring(list, file('Glow House'), money);
            strict_1.default.match(review, /3 Its record “.*” is archived, and not because an import was taken back/u);
            strict_1.default.equal((await w.live(file_jobs_world_js_1.LANTERN)).length, 1);
        });
        await t.test('a small CSV and a workbook answer the same for a record that a person archived', async () => {
            const list = 'custom_buoy';
            const head = ['Code', 'Name'];
            const text = (rows) => [head, ...rows].map((cells) => `${cells.join(',')}\n`).join('');
            const first = [
                ['B-1', 'One'],
                ['B-2', 'Two'],
            ];
            const live = async () => (await w.live(BUOY))
                .map((row) => String(row[column(BUOY, 'code')]))
                .sort();
            const byCode = async (code) => (await w.live(BUOY)).find((row) => row[column(BUOY, 'code')] === code);
            // What went when its import was taken back is made anew.
            const once = await w.bring(list, text(first));
            await w.post(list, {
                importAction: 'takeBack',
                importId: once.importId,
            });
            strict_1.default.deepEqual(await live(), []);
            const again = await w.bring(list, text(first));
            strict_1.default.match((0, file_import_world_js_1.said)(again.html), /Added 2 records/u);
            // One of a file, and one that was made by hand.
            await archive(BUOY, await byCode('B-2'));
            const { outcome } = await w.f.invoke('custom_buoy_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: w.f.scope,
                values: {
                    [(0, file_jobs_world_js_1.of)(BUOY, 'field', 'code')]: 'B-3',
                    [(0, file_jobs_world_js_1.of)(BUOY, 'field', 'name')]: 'Three',
                },
            });
            strict_1.default.equal(outcome, 'succeeded');
            await archive(BUOY, await byCode('B-3'));
            const all = [...first, ['B-3', 'Three'], ['B-4', 'Four']];
            const small = await w.press(list, 'check', text(all));
            const words = (0, file_import_world_js_1.said)(small.html);
            const named = (html) => html.match(new RegExp(ARCHIVED, 'gu'))?.length;
            strict_1.default.equal(named(words), 2, words);
            strict_1.default.match(words, /not added again 1 \(rows 2\)/u, words);
            strict_1.default.match(words, /Save the 1 good row/u, words);
            strict_1.default.match(w.givenBack(small.html).text, /"B-3".*is archived/u);
            const { review } = await bring(list, [head, ...all]);
            strict_1.default.equal(named(review), 2, review);
            strict_1.default.match(review, /New 1 record/u);
            await w.bring(list, text(all));
            strict_1.default.deepEqual(await live(), ['B-1', 'B-4']);
        });
        await t.test('without a key a corrected row comes in beside the record that stayed, and the page says so before the yes', async () => {
            const list = 'custom_lantern_maker';
            const one = await bring(list, [['Name'], ['Loch'], ['Tarn']]);
            const done = await yes(list, one.page);
            const loch = (await w.live(file_jobs_world_js_1.MAKER)).find((row) => row[column(file_jobs_world_js_1.MAKER, 'name')] === 'Loch');
            const { outcome } = await w.f.invoke('custom_lantern_maker_update', {
                recordId: String(loch.record_id),
                expectedRevision: Number(loch.revision),
                patch: { [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.MAKER, 'field', 'short_code')]: 'L' },
            });
            strict_1.default.equal(outcome, 'succeeded');
            strict_1.default.match(await back(list, done), /Taken back: 1\. Stay: 1\./u);
            const corrected = [['Name'], ['Loch Works'], ['Tarn']];
            const { review, page } = await bring(list, corrected);
            strict_1.default.match(review, BESIDE, review);
            const small = await w.press(list, 'check', corrected.map(([name]) => `${name}\n`).join(''));
            strict_1.default.match((0, file_import_world_js_1.said)(small.html), BESIDE, (0, file_import_world_js_1.said)(small.html));
            await yes(list, page);
            const names = (await w.live(file_jobs_world_js_1.MAKER)).map((row) => String(row[column(file_jobs_world_js_1.MAKER, 'name')]));
            for (const name of ['Loch', 'Loch Works', 'Tarn'])
                strict_1.default.equal(names.filter((is) => is === name).length, 1, name);
            // Nothing new, nothing to say.
            strict_1.default.doesNotMatch((await bring(list, corrected)).review, BESIDE);
            // With a key the page knows the record, and says nothing of this.
            strict_1.default.doesNotMatch((await bring('custom_lantern', [
                ['Code', 'Name'],
                ['K-1', 'Known'],
            ])).review, BESIDE);
            for (const row of await w.live(file_jobs_world_js_1.MAKER))
                if (['Loch', 'Loch Works', 'Tarn'].includes(String(row[column(file_jobs_world_js_1.MAKER, 'name')])))
                    await archive(file_jobs_world_js_1.MAKER, row);
        });
        await t.test('the same where nothing but its content tells a row', async () => {
            const list = 'custom_lantern_maker';
            const file = [['Name'], ['Fen'], ['Moor'], ['Fen']];
            const names = async () => (await w.live(file_jobs_world_js_1.MAKER))
                .map((row) => String(row[column(file_jobs_world_js_1.MAKER, 'name')]))
                .filter((name) => name !== 'Glow House')
                .sort();
            const each = { repeats: 'each' };
            let done;
            for (let times = 0; times < 3; times++) {
                if (done)
                    await back(list, done);
                strict_1.default.deepEqual(await names(), []);
                const { page } = await bring(list, file, each);
                done = await yes(list, page);
                strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 3\. Not saved: 0\./u);
                strict_1.default.deepEqual(await names(), ['Fen', 'Fen', 'Moor']);
            }
            const { review } = await bring(list, file, each);
            strict_1.default.match(review, /every row of it is in already/u);
            await archive(file_jobs_world_js_1.MAKER, (await w.live(file_jobs_world_js_1.MAKER)).find((row) => row[column(file_jobs_world_js_1.MAKER, 'name')] === 'Moor'));
            strict_1.default.match((await bring(list, file, each)).review, /Its record “Moor” is archived, and not because an import was taken back/u);
            const small = async (rows) => (0, file_import_world_js_1.said)((await w.press(list, 'check', `Name\n${rows}`, each)).html);
            const words = await small('Fen\nMoor\nFen\n');
            strict_1.default.match(words, ARCHIVED, words);
            strict_1.default.match(words, /not added again 2 \(rows 2, 4\)/u, words);
            strict_1.default.match(words, /Nothing to add/u, words);
            strict_1.default.deepEqual(await names(), ['Fen', 'Fen']);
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
        {
            kind: 'addRecordType',
            label: 'Buoy',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Code', type: 'text' },
                { label: 'Name', type: 'text', required: true },
            ],
        },
        {
            kind: 'declareFileImport',
            entity: BUOY,
            take: true,
            same: [(0, file_jobs_world_js_1.of)(BUOY, 'field', 'code')],
        },
    ]));
});
