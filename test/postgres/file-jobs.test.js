"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-856 (estimate 120 s)
/**
 * EXCEL-IN-1: a workbook of rows becomes records of a type a company made, as a
 * job: all of it is checked and shown, one yes, and one press takes it back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const HEAD = ['Code', 'Name', 'Lit on', 'Price', 'Share', 'Maker'];
const CAD = { 'currency-4': 'CAD' };
const column = (entity, name) => (0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(entity, 'field', name));
const lanterns = async (w) => (await w.live(file_jobs_world_js_1.LANTERN))
    .map((row) => ({
    code: String(row[column(file_jobs_world_js_1.LANTERN, 'code')]),
    name: String(row[column(file_jobs_world_js_1.LANTERN, 'name')]),
    price: row[column(file_jobs_world_js_1.LANTERN, 'price')],
}))
    .sort((a, b) => a.code.localeCompare(b.code));
(0, node_test_1.default)('a workbook goes in as a job, comes out again in one press, and is never in twice', async (t) => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const row = (n) => [
            `L-${String(n).padStart(4, '0')}`,
            `Lantern ${String(n)}`,
            { n: String(46000 + n), format: 'dd/mm/yyyy' },
            { n: `${String(n)}.5`, format: '0.00' },
            null,
            null,
        ];
        const rows = Array.from({ length: 130 }, (_, at) => row(at + 1));
        rows[6][1] = null;
        rows[40][3] = { e: '#N/A' };
        rows[120][0] = 'L-0002';
        const file = (0, file_jobs_world_js_1.sheet)([['Stock of lanterns'], HEAD, ...rows]);
        let jobId = '';
        await t.test('everything is checked and shown, and nothing is saved', async () => {
            const page = await w.review('custom_lantern', file, CAD);
            const words = (0, file_import_world_js_1.said)(page.html);
            strict_1.default.match(words, /127 of 130 can be saved/u);
            strict_1.default.match(words, /Row 2 names the columns/u);
            strict_1.default.match(words, /9 Name: This value is required/u);
            strict_1.default.match(words, /43 Price: The spreadsheet shows an error here \(#N\/A\)/u);
            strict_1.default.match(words, /123 Code: Row 4 has “L-0002” too/u);
            // 1.5 to 130.5 without rows 7, 41 and 121.
            strict_1.default.match(words, /Price 8,409\.50 CAD/u);
            strict_1.default.deepEqual(await lanterns(w), []);
            jobId = page.jobId;
            const back = w.givenBack(page.html);
            strict_1.default.equal(back.name, 'lanterns - to correct.csv');
            strict_1.default.equal(back.text.trim().split('\r\n').length, 4);
            const [first, second] = await Promise.all([
                w.pressJob('custom_lantern', page, 'begin'),
                w.pressJob('custom_lantern', page, 'begin'),
            ]);
            await w.settle('custom_lantern', second);
            const done = await w.settle('custom_lantern', first);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 127\. Not saved: 3\./u);
            const all = await lanterns(w);
            strict_1.default.equal(all.length, 127);
            strict_1.default.deepEqual(all[0], {
                code: 'L-0001',
                name: 'Lantern 1',
                price: '1.50',
            });
        });
        await t.test('the same file again: it was read before', async () => {
            const page = await w.review('custom_lantern', file, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /In already, not added again 127 records/u);
            strict_1.default.doesNotMatch(page.html, /name="press" value="begin"/u);
        });
        await t.test('one press takes it back; what somebody changed since stays', async () => {
            const start = await w.get(w.importPath('custom_lantern'));
            strict_1.default.match((0, file_import_world_js_1.said)(start.html), /lanterns\.xlsx .*127/u);
            const [first] = await w.live(file_jobs_world_js_1.LANTERN);
            const id = String(first.record_id);
            const changed = await w.f.invoke('custom_lantern_update', {
                recordId: id,
                expectedRevision: Number(first.revision),
                patch: { [(0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'field', 'name')]: 'By hand' },
            });
            strict_1.default.equal(changed.outcome, 'succeeded');
            const undo = await w.postForm('custom_lantern', {
                importAction: 'takeBack',
                importId: jobId,
            });
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /Take “lanterns\.xlsx” back: 127 records/u);
            strict_1.default.match((0, file_import_world_js_1.said)(undo.html), /can be brought back/u);
            const done = await w.settle('custom_lantern', await w.pressJob('custom_lantern', undo, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Taken back: 126\. Stay: 1\./u);
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /It was changed after the import/u);
            strict_1.default.deepEqual((await lanterns(w)).map(({ name }) => name), ['By hand']);
        });
        await t.test('after that the same file says that they went, and makes them anew', async () => {
            const page = await w.review('custom_lantern', file, CAD);
            strict_1.default.match((0, file_import_world_js_1.said)(page.html), /126 records of this file came in before and went when that import was taken back/u);
            strict_1.default.match(page.html, /name="press" value="begin"/u);
            const done = await w.settle('custom_lantern', await w.pressJob('custom_lantern', page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 126/u);
            strict_1.default.equal((await lanterns(w)).length, 127);
        });
    });
});
(0, node_test_1.default)('records with their lines from rows that share a number', async () => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const file = [
            {
                name: 'Voyages',
                rows: [
                    ['Number', 'Captain', 'Harbour', 'Fee'],
                    ['V-1', 'Ada Example', 'Northpoint', { n: '12.5' }],
                    ['V-2', 'Bo Example', 'Eastbay', { n: '3' }],
                    ['V-1', null, 'Southend', { n: '7.5' }],
                    ['V-3', 'Cy Example', 'Westpier', 'free'],
                    ['V-3', 'Cy Example', 'Eastbay', { n: '1' }],
                ],
            },
        ];
        const read = await w.upload('custom_voyage', (0, workbook_js_1.workbook)(file), 'voyages.xlsx');
        const columns = w.columnsOf(read.html);
        // The rows of V-1 stand apart: whether they are one voyage is asked.
        const asked = await w.settle('custom_voyage', await w.postForm('custom_voyage', { ...columns, 'currency-4': 'CAD' }));
        strict_1.default.match((0, file_import_world_js_1.said)(asked.html), /1 record may be there twice .+? V-1 2, 4 The rows stand apart/u);
        const page = await w.settle('custom_voyage', await w.postForm('custom_voyage', {
            ...w.columnsOf(asked.html),
            'currency-4': 'CAD',
            joined: 'one',
        }));
        strict_1.default.match((0, file_import_world_js_1.said)(page.html), /New 2 records with 3 lines/u);
        strict_1.default.match((0, file_import_world_js_1.said)(page.html), /Row 5, Fee: "free" is not a number/u);
        const done = await w.settle('custom_voyage', await w.pressJob('custom_voyage', page, 'begin'));
        strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 2\. Not saved: 1\./u);
        strict_1.default.equal((await w.live(file_jobs_world_js_1.VOYAGE)).length, 2);
        strict_1.default.equal((await w.live(file_jobs_world_js_1.STOPS)).length, 3);
        const undo = await w.pressJob('custom_voyage', done, 'undo');
        const back = await w.settle('custom_voyage', await w.pressJob('custom_voyage', undo, 'begin'));
        strict_1.default.match((0, file_import_world_js_1.said)(back.html), /Taken back: 2\. Stay: 0\./u);
        strict_1.default.equal((await w.live(file_jobs_world_js_1.STOPS)).length, 0);
    });
});
