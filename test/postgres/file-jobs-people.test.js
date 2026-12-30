"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-857 (estimate 150 s)
/**
 * EXCEL-IN-1: whose job a file is, what its rows may write into the word of
 * where a record came from, a right that goes in the middle, two people with one
 * file, and numbers that a check does not use up.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const LIST = 'custom_lantern';
const CAD = { 'currency-3': 'CAD' };
const HEAD = ['Code', 'Name', 'Price'];
const lanterns = (mark, count) => (0, file_jobs_world_js_1.sheet)([
    HEAD,
    ...Array.from({ length: count }, (_, at) => [
        `${mark}-${String(at + 1)}`,
        `Lantern ${mark}`,
        { n: String(at + 1) },
    ]),
]);
(0, node_test_1.default)('a file is one person’s, in one company, with the rights of each moment', async (t) => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
        const second = await w.secondCompany();
        const { runtime } = w.f.app;
        const jobs = runtime.bulkJobs;
        const pool = jobs['pool'];
        const as = (actor, run) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
        const live = async () => (await w.live(file_jobs_world_js_1.LANTERN)).length;
        /** A create as an import does it, in the transaction that is open. */
        const create = (view, entity, record) => (0, record_writer_transaction_js_1.withRecordWriterChildRequest)(view, (child) => runtime.operationGateway.invoke(child, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: `${entity.replace(':entity.', ':operation.')}_create`,
            input: {
                recordId: record,
                legalEntityId: w.f.scope,
                values: {
                    [(0, file_jobs_world_js_1.of)(entity, 'field', 'name')]: 'Made here',
                    ...(entity === file_jobs_world_js_1.LANTERN && {
                        [(0, file_jobs_world_js_1.of)(entity, 'field', 'code')]: (0, node_crypto_1.randomUUID)(),
                    }),
                },
                ...(entity === file_jobs_world_js_1.LANTERN ? { relations: {} } : {}),
            },
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: null,
        }, runtime.operationMediation.issueInvocation(child, 'IMPORT')));
        await t.test('another person and another company see nothing of it', async () => {
            const page = await w.review(LIST, lanterns('A', 3), CAD);
            const { jobId } = page;
            strict_1.default.equal((await w.look(LIST, jobId, { actor: 'buyer' })).status, 409);
            strict_1.default.equal((await w.look(LIST, jobId, { company: second })).status, 409);
            for (const other of [
                await w.look(LIST, jobId, { actor: 'buyer' }),
                await w.look(LIST, jobId, { company: second }),
                await w.get(w.importPath(LIST), 'buyer'),
                await w.get(w.importPath(LIST, second)),
            ])
                strict_1.default.doesNotMatch(other.html, /lanterns\.xlsx|Lantern A/u);
            // Nor does a yes from there count.
            for (const how of [{ actor: 'buyer' }, { company: second }])
                strict_1.default.equal((await w.pressJob(LIST, page, 'begin', how)).status, 409);
            strict_1.default.equal(await live(), 0);
            const done = await w.settle(LIST, await w.pressJob(LIST, page, 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 3\./u);
            const list = await w.get(w.listPath(LIST, second));
            strict_1.default.doesNotMatch(list.html, /Lantern A/u);
            // The same file in the second company is another matter: three new ones.
            const there = await w.review(LIST, lanterns('A', 3), CAD, {
                company: second,
            });
            strict_1.default.match((0, file_import_world_js_1.said)(there.html), /New 3 records/u);
        });
        await t.test('where a record came from is written only for one’s own running job, its type and its checked rows', async () => {
            const page = await w.review(LIST, (0, file_jobs_world_js_1.sheet)([
                HEAD,
                ['B-1', 'Lantern B', { n: '1' }],
                ['B-2', null, { n: '2' }],
            ]), CAD);
            const job = await as('manager', (view) => jobs.look(view, w.f.scope, page.jobId));
            const file = job.description.file;
            const [good] = await as('manager', (view) => jobs.records(view, w.f.scope, page.jobId, ['open']));
            const [bad] = await as('manager', (view) => jobs.records(view, w.f.scope, page.jobId, ['skipped']));
            // Only the test does something with this job.
            const advance = jobs.advance.bind(jobs);
            jobs.advance = (view, company, id) => jobs.look(view, company, id);
            try {
                class Undone extends Error {
                }
                /** Makes the record as an import does, and says it is of this job. */
                const attempt = async ({ actor = 'manager', entity = file_jobs_world_js_1.LANTERN, record = good.recordId, page: of_ = file.page, } = {}) => {
                    try {
                        await as(actor, (view) => (0, record_writer_transaction_js_1.commitRecordWrites)(pool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), async (client) => {
                            await create(view, entity, record);
                            await client.query('SELECT platform.record_file_import($1,$2,$3,$4,$5,$6,$7,NULL,NULL)', [
                                page.jobId,
                                entity,
                                w.f.scope,
                                file.name,
                                file.sha256,
                                JSON.stringify([{ e: entity, r: record, n: 2 }]),
                                of_,
                            ]);
                            throw new Undone();
                        }));
                        return 'kept';
                    }
                    catch (error) {
                        return error instanceof Undone
                            ? 'taken'
                            : error.message;
                    }
                };
                strict_1.default.equal(await attempt(), 'import.reviewChanged', 'before the yes');
                await as('manager', (view) => jobs.begin(view, w.f.scope, page.jobId, (0, node_crypto_1.randomUUID)()));
                strict_1.default.equal(await attempt(), 'taken', 'the row of the running job');
                for (const [name, one] of [
                    ['another person', { actor: 'buyer' }],
                    ['another type', { entity: file_jobs_world_js_1.MAKER }],
                    ['another page', { page: file_jobs_world_js_1.VOYAGE }],
                    ['a row whose check refused it', { record: bad.recordId }],
                    ['a record of no row', { record: (0, node_crypto_1.randomUUID)() }],
                ])
                    strict_1.default.equal(await attempt(one), 'import.reviewChanged', name);
                await as('manager', (view) => jobs.turn(view, w.f.scope, page.jobId, 'pause'));
                strict_1.default.equal(await attempt(), 'import.reviewChanged', 'a job that waits');
                await as('manager', (view) => jobs.turn(view, w.f.scope, page.jobId, 'stop'));
            }
            finally {
                jobs.advance = advance;
            }
        });
        await t.test('a right that goes in the middle stops it there; back again, it goes on', async () => {
            const buyer = await (0, item_cost_people_js_1.rolesOf)(w.f.pool, runtime.identity, w.principals.buyer);
            await buyer({ company: w.f.scope });
            const page = await w.review(LIST, lanterns('C', 160), CAD, {
                actor: 'buyer',
            });
            await as('buyer', (view) => jobs.begin(view, w.f.scope, page.jobId, (0, node_crypto_1.randomUUID)()));
            const first = await as('buyer', (view) => jobs.advance(view, w.f.scope, page.jobId, 1));
            strict_1.default.ok(first.done > 0 && first.done < 160, String(first.done));
            await buyer({
                company: w.f.scope,
                without: ['custom_lantern_create'],
            });
            // A piece under way ends before the change of the role does.
            const held = (await as('buyer', (view) => jobs.look(view, w.f.scope, page.jobId))).done;
            const before = await live();
            const waits = await as('buyer', (view) => jobs.advance(view, w.f.scope, page.jobId, 5_000));
            strict_1.default.deepEqual([waits.state, waits.why], ['paused', 'noRight']);
            strict_1.default.equal(waits.done, held, 'a row came in without the right');
            strict_1.default.equal(await live(), before);
            await buyer({ company: w.f.scope });
            await as('buyer', (view) => jobs.turn(view, w.f.scope, page.jobId, 'goOn'));
            const last = await as('buyer', (view) => jobs.advance(view, w.f.scope, page.jobId, 60_000));
            strict_1.default.deepEqual([last.state, last.done], ['done', 160]);
            strict_1.default.equal(await live(), before + 160 - held);
        });
        await t.test('two people with one file, at one moment: each row is in once', async () => {
            const before = await live();
            const [mine, theirs] = await Promise.all([
                w.review(LIST, lanterns('D', 120), CAD),
                w.review(LIST, lanterns('D', 120), CAD, { actor: 'buyer' }),
            ]);
            const [one, other] = await Promise.all([
                w
                    .pressJob(LIST, mine, 'begin')
                    .then((page) => w.settle(LIST, page)),
                w
                    .pressJob(LIST, theirs, 'begin', { actor: 'buyer' })
                    .then((page) => w.settle(LIST, page, { actor: 'buyer' })),
            ]);
            const saved = [one, other].map(({ html }) => Number(/Saved: (\d+)/u.exec((0, file_import_world_js_1.said)(html))[1]));
            strict_1.default.equal(saved[0] + saved[1], 120, saved.join(' and '));
            strict_1.default.equal(await live(), before + 120);
        });
        await t.test('a check holds nobody up; a create that stays keeps its company as it is', async () => {
            class Undone extends Error {
            }
            const held = async (write) => {
                let free = false;
                await as('manager', (view) => write(pool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), async () => {
                    await create(view, file_jobs_world_js_1.LANTERN, (0, node_crypto_1.randomUUID)());
                    free = await w.f.pool
                        .query(`SELECT FROM north_star_module."${(0, storage_js_1.physicalNameFor)('table', `${change_history_fixture_js_1.NS}:entity.legal_entity`)}" WHERE record_id=$1 FOR NO KEY UPDATE NOWAIT`, [w.f.scope])
                        .then(({ rowCount }) => rowCount === 1, (error) => {
                        strict_1.default.equal(error.code, '55P03');
                        return false;
                    });
                    throw new Undone();
                })).catch((error) => {
                    if (!(error instanceof Undone))
                        throw error;
                });
                return !free;
            };
            strict_1.default.deepEqual([await held(record_writer_transaction_js_1.rehearseRecordWrites), await held(record_writer_transaction_js_1.commitRecordWrites)], [false, true]);
        });
        await t.test('a check uses up no number that people read', async () => {
            const makers = (0, file_jobs_world_js_1.sheet)([
                ['Name'],
                ...Array.from({ length: 70 }, (_, at) => [
                    `Maker ${String(at + 1)}`,
                ]),
            ]);
            const list = 'custom_lantern_maker';
            for (let times = 0; times < 2; times++)
                strict_1.default.match((0, file_import_world_js_1.said)((await w.review(list, makers)).html), /New 70 records/u);
            const done = await w.settle(list, await w.pressJob(list, await w.review(list, makers), 'begin'));
            strict_1.default.match((0, file_import_world_js_1.said)(done.html), /Saved: 70\./u);
            const columnOf = (name) => (0, storage_js_1.physicalNameFor)('column', (0, file_jobs_world_js_1.of)(file_jobs_world_js_1.MAKER, 'field', name));
            // The first number is still the first, and they follow the file.
            strict_1.default.deepEqual((await w.live(file_jobs_world_js_1.MAKER))
                .map((row) => [
                Number(String(row[columnOf('maker_number')]).replace(/\D/gu, '')),
                String(row[columnOf('name')]),
            ])
                .sort(([a], [b]) => a - b), Array.from({ length: 70 }, (_, at) => [
                at + 1,
                `Maker ${String(at + 1)}`,
            ]));
        });
    }, (0, file_jobs_world_js_1.jobRelease)([
        (0, file_jobs_world_js_1.lanternPage)(),
        (0, file_jobs_world_js_1.voyagePage)(),
        {
            kind: 'declareNumbering',
            entity: file_jobs_world_js_1.MAKER,
            label: 'Maker number',
            prefix: 'M',
            start: '1',
        },
        { kind: 'declareFileImport', entity: file_jobs_world_js_1.MAKER, take: true },
    ]));
});
