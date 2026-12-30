"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-855 (estimate 400 s)
/**
 * EXCEL-IN-1, the "done when": 5,000 rows of a workbook with 37 wrong ones go
 * into a type a company made; the program is stopped in the middle, more than
 * once, and nothing stands twice; one press takes all of it back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const mortal_pool_js_1 = require("../helpers/mortal-pool.js");
/** Fewer only while somebody works on this file. */
const ROWS = Number(process.env.FILE_JOB_ROWS ?? 5_000);
const LIST = 'custom_lantern';
const column = (name) => (0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(file_jobs_world_js_1.LANTERN, 'field', name));
(0, node_test_1.default)('five thousand rows, 37 of them wrong, a program that dies, and one way back', async (t) => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const { bulkJobs } = w.f.app.runtime;
        const pool = bulkJobs['pool'];
        const rows = Array.from({ length: ROWS }, (_, at) => [
            `L-${String(at + 1)}`,
            `Lantern ${String(at + 1)}`,
            { n: String(46000 + (at % 300)), format: 'dd/mm/yyyy' },
            { n: `${String(at + 1)}.25` },
        ]);
        // Spread over the file: 13 without a name, 12 with an error for a price, 12
        // with the code of the row 100 before.
        const step = Math.floor(ROWS / 38);
        const wrong = Array.from({ length: 37 }, (_, at) => (at + 1) * step);
        for (const [at, row] of wrong.entries())
            if (at % 3 === 0)
                rows[row][1] = null;
            else if (at % 3 === 1)
                rows[row][3] = { e: '#REF!' };
            else
                rows[row][0] = rows[row - 1][0];
        const good = rows.filter((_, at) => !wrong.includes(at));
        // In hundredths, so that nothing is rounded.
        const cents = rows.reduce((sum, _, at) => sum + (wrong.includes(at) ? 0 : (at + 1) * 100 + 25), 0);
        const live = async () => (await w.live(file_jobs_world_js_1.LANTERN)).map((row) => ({
            code: String(row[column('code')]),
            cents: Math.round(Number(row[column('price')]) * 100),
        }));
        const review = await w.review(LIST, (0, file_jobs_world_js_1.sheet)([['Code', 'Name', 'Lit on', 'Price'], ...rows]), { 'currency-4': 'CAD' });
        await t.test('the 37 are named by row, column and reason, and nothing is saved', async () => {
            const words = (0, file_import_world_js_1.said)(review.html);
            strict_1.default.match(words, new RegExp(`${good.length.toLocaleString('en-US')} of ${ROWS.toLocaleString('en-US')} can be saved`, 'u'));
            const { text } = w.givenBack(review.html);
            const lines = text.trim().split('\r\n').slice(1);
            strict_1.default.equal(lines.length, 37);
            for (const [at, row] of wrong.entries()) {
                const place = String(row + 2);
                strict_1.default.match(words, new RegExp(` ${place} ${[
                    'Name: This value is required',
                    'Price: The spreadsheet shows an error here \\(#REF!\\)',
                    `Code: Row ${String(row + 1)} has “L-${String(row)}” too`,
                ][at % 3]}`, 'u'));
            }
            strict_1.default.deepEqual(await live(), []);
        });
        await t.test('stopped at every kind of moment, nothing stands twice', async () => {
            const job = review.jobId;
            const as = (run) => w.f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            await as((view) => bulkJobs.begin(view, w.f.scope, job, crypto.randomUUID()));
            const advance = (milliseconds) => as((view) => bulkJobs.advance(view, w.f.scope, job, milliseconds));
            const commit = (_, text, marked) => marked && /^\s*COMMIT/iu.test(text);
            for (const [name, dies, answered] of [
                [
                    'a piece was taken',
                    (_, x) => x.includes('bulk_job_take'),
                    true,
                ],
                ['among the first rows', (n) => n === 90, false],
                ['later in a piece', (n) => n === 700, true],
                [
                    'before the rows are told where they came from',
                    (_, x) => x.includes('record_file_import'),
                    false,
                ],
                [
                    'before they are marked',
                    (_, x) => x.includes('bulk_job_mark'),
                    false,
                ],
                ['before they are kept', commit, false],
                ['kept, without an answer', commit, true],
            ]) {
                const { life, end } = (0, mortal_pool_js_1.mortalPool)(pool, dies, answered);
                await strict_1.default.rejects(advance(60_000), name);
                strict_1.default.ok(life.dead, `it died: ${name}`);
                await end();
                const { done } = await as((view) => bulkJobs.look(view, w.f.scope, job));
                strict_1.default.equal((await live()).length, done, `kept and counted are one: ${name}`);
            }
            const last = await advance(600_000);
            strict_1.default.deepEqual([last.state, last.done, last.failed], ['done', good.length, 0]);
            const now = await live();
            strict_1.default.equal(now.length, good.length);
            strict_1.default.equal(new Set(now.map(({ code }) => code)).size, good.length);
            strict_1.default.equal(now.reduce((sum, one) => sum + one.cents, 0), cents);
        });
        await t.test('one press takes all of it back', async () => {
            const undo = await w.postForm(LIST, {
                importAction: 'takeBack',
                importId: review.jobId,
            });
            const done = await w.settle(LIST, await w.pressJob(LIST, undo, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), new RegExp(`Taken back: ${good.length.toLocaleString('en-US')}\\. Stay: 0\\.`, 'u'));
            strict_1.default.deepEqual(await live(), []);
        });
    });
});
