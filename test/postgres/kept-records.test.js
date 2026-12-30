"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-303 (estimate 362 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: Jobs priced by their Sections, set up by the
 * drafts of Customize, saved, approved and made live. What was agreed stays at
 * 10,000.00 through every path, two people at once and the same press twice;
 * a kind of work ends without its old lines; and both are as they were in the
 * release before and after a rollback.
 *
 * Jobs and sections are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const LINES = `${kept_records_fixture_js_1.SECTIONS}_lines`;
const KEEPS = /MODULE_RECORD_KEPT.*While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./su;
const JOINS = /MODULE_RECORD_KEPT.*While a Jobs is Agreed or Closed, no Sections record joins it or leaves it\. Nothing was changed\./su;
(0, node_test_1.default)('what was agreed stays', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kept-records', kept_records_fixture_js_1.KEPT_SETUP, async (w) => {
    const price = async (job) => {
        const { values } = await w.world.read(kept_records_fixture_js_1.JOBS, job);
        const key = Object.keys(values).find((one) => one.endsWith('_price'));
        return Number(values[key] ?? 0).toFixed(2);
    };
    const job = (name = 'Gate') => w.create(kept_records_fixture_js_1.JOBS, { name });
    const section = (values, links = {}) => w.create(kept_records_fixture_js_1.SECTIONS, { name: 'Section', ...values }, links);
    const line = (parent, task, kind) => w.create(LINES, { line_number: String(1 + Math.floor(Math.random() * 9e5)), task }, { parent, ...(kind && { kind }) });
    const archive = async (type, id) => w.tried(`${type}_archive`, await w.onRecord(type, id));
    const restore = (type, id, revision) => w.tried(`${type}_restore`, { recordId: id, expectedRevision: revision });
    /** The table that holds a record; its name is a digest. */
    const tableOf = async (id) => {
        const { rows } = await w.pool.query(`SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
        for (const { name } of rows)
            if ((await w.pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`, [id])).rowCount)
                return name;
        throw new Error('no table holds this record');
    };
    const agreed = async (lined = true) => {
        const id = await job();
        const north = await section({ amount: '10000' }, { job: id });
        const task = lined ? await line(north, 'Weld') : '';
        await w.move(kept_records_fixture_js_1.SECTIONS, north, 'include');
        await w.move(kept_records_fixture_js_1.JOBS, id, 'agree');
        strict_1.default.equal(await price(id), '10000.00');
        return { id, north, task };
    };
    await t.test('before the owner adds the rule the program does what it did', async () => {
        const { id, north } = await agreed(false);
        strict_1.default.equal(await archive(kept_records_fixture_js_1.SECTIONS, north), 'succeeded');
        strict_1.default.equal(await price(id), '0.00');
    });
    // Two changes, each live by itself, so that the last can be rolled back.
    for (const rule of kept_records_fixture_js_1.KEPT_RULES)
        await w.ship([rule]);
    await t.test('10,000.00 stays through every path', async () => {
        const { id, north, task } = await agreed();
        // Taken off, then included again while it is still a quote.
        const early = await w.create(kept_records_fixture_js_1.JOBS, { name: 'Early' });
        const gone = await section({ amount: '400' }, { job: early });
        await w.move(kept_records_fixture_js_1.SECTIONS, gone, 'include');
        const goneAt = await w.revision(kept_records_fixture_js_1.SECTIONS, gone);
        strict_1.default.equal(await archive(kept_records_fixture_js_1.SECTIONS, gone), 'succeeded');
        await w.move(kept_records_fixture_js_1.JOBS, early, 'agree');
        const waiting = await job('Waiting');
        const later = await section({ amount: '50' }, { job: waiting });
        await w.move(kept_records_fixture_js_1.JOBS, waiting, 'agree');
        const taskAt = await w.revision(LINES, task);
        const paths = [
            ['archive', () => archive(kept_records_fixture_js_1.SECTIONS, north), KEEPS],
            [
                'edit',
                () => (0, proof_hire_stock_js_1.refusal)(w.edit(kept_records_fixture_js_1.SECTIONS, north, { amount: '9000' })),
                KEEPS,
            ],
            [
                'its own way out',
                () => (0, proof_hire_stock_js_1.refusal)(w.move(kept_records_fixture_js_1.SECTIONS, north, 'leave_out')),
                KEEPS,
            ],
            ['a new line', () => (0, proof_hire_stock_js_1.refusal)(line(north, 'Paint')), KEEPS],
            [
                'a line edited',
                () => (0, proof_hire_stock_js_1.refusal)(w.edit(LINES, task, { task: 'Cut' })),
                KEEPS,
            ],
            ['a line taken off', () => archive(LINES, task), KEEPS],
            [
                'a removed one brought back',
                () => restore(kept_records_fixture_js_1.SECTIONS, gone, goneAt + 1),
                KEEPS,
            ],
            [
                'a new section',
                () => (0, proof_hire_stock_js_1.refusal)(section({ amount: '1' }, { job: id })),
                JOINS,
            ],
            [
                'one included in it',
                () => (0, proof_hire_stock_js_1.refusal)(w.move(kept_records_fixture_js_1.SECTIONS, later, 'include')),
                JOINS,
            ],
        ];
        for (const [what, run, says] of paths) {
            strict_1.default.match(await run(), says, what);
            // Pressed again: the same answer, and still nothing.
            strict_1.default.match(await run(), says, `${what}, again`);
        }
        strict_1.default.equal(await price(id), '10000.00');
        strict_1.default.equal(await price(early), '0.00');
        strict_1.default.equal(await price(waiting), '0.00');
        strict_1.default.equal(await w.revision(LINES, task), taskAt);
        // A section that is not agreed itself is still worked on.
        await w.edit(kept_records_fixture_js_1.SECTIONS, later, { amount: '60' });
        // Undo: a quote again, and everything can be changed.
        await w.move(kept_records_fixture_js_1.JOBS, id, 'back_to_quote');
        strict_1.default.equal(await archive(LINES, task), 'succeeded');
        strict_1.default.equal(await restore(LINES, task, taskAt + 1), 'succeeded');
        await w.edit(kept_records_fixture_js_1.SECTIONS, north, { amount: '9000' });
        strict_1.default.equal(await price(id), '9000.00');
    });
    await t.test('two people at once, and one press twice', async () => {
        const id = await job();
        const north = await section({ amount: '10000' }, { job: id });
        await w.move(kept_records_fixture_js_1.SECTIONS, north, 'include');
        const table = await tableOf(id);
        const task = await line(north, 'Weld');
        const other = await w.pool.connect();
        try {
            // Somebody is agreeing the job and has not finished.
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM north_star_module."${table}" WHERE record_id = $1 FOR UPDATE`, [id]);
            strict_1.default.match(await archive(LINES, task), /Somebody is working on this Jobs at the moment\. Nothing was changed\. Try again\./u);
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await archive(LINES, task), 'succeeded');
        strict_1.default.equal(await price(id), '10000.00');
        // Really at once: whoever is first, an agreed 10,000.00 never shrinks.
        for (let round = 0; round < 6; round += 1) {
            const one = await job(`Round ${String(round)}`);
            const part = await section({ amount: '10000' }, { job: one });
            await w.move(kept_records_fixture_js_1.SECTIONS, part, 'include');
            const [agree, off] = [
                await w.onRecord(kept_records_fixture_js_1.JOBS, one),
                await w.onRecord(kept_records_fixture_js_1.SECTIONS, part),
            ];
            const [took] = await Promise.all([
                w.tried(`${kept_records_fixture_js_1.SECTIONS}_archive`, off),
                w.tried(`${kept_records_fixture_js_1.JOBS}_action_agree`, agree),
            ]);
            strict_1.default.equal(await price(one), took === 'succeeded' ? '0.00' : '10000.00');
            if ((await w.state(kept_records_fixture_js_1.JOBS, one)) === 'agreed' && took !== 'succeeded')
                strict_1.default.match(await archive(kept_records_fixture_js_1.SECTIONS, part), KEEPS);
        }
        const input = (await w.onRecord(kept_records_fixture_js_1.SECTIONS, north));
        const key = (0, node_crypto_1.randomUUID)();
        for (let press = 0; press < 2; press += 1)
            strict_1.default.equal((await w.world.invoke(`${kept_records_fixture_js_1.SECTIONS}_archive`, input, {
                idempotencyKey: key,
            })).outcome, 'succeeded');
        strict_1.default.equal(await price(id), '0.00');
    });
    await t.test("another company's job is not told apart", async () => {
        const company = (0, node_crypto_1.randomUUID)();
        await w.press('legal_entity_create', {
            recordId: company,
            values: {
                [(0, proof_world_js_1.field)('legal_entity_code')]: 'KR-B',
                [(0, proof_world_js_1.field)('legal_entity_name')]: 'Company B',
                [(0, proof_world_js_1.field)('legal_entity_is_default')]: false,
                [(0, proof_world_js_1.field)('legal_entity_status')]: `${proof_world_js_1.N}option.legal_entity_status_active`,
            },
        });
        const theirs = (0, node_crypto_1.randomUUID)();
        await w.press(`${kept_records_fixture_js_1.JOBS}_create`, {
            recordId: theirs,
            legalEntityId: company,
            values: { [(0, proof_world_js_1.field)(`${kept_records_fixture_js_1.JOBS}_name`)]: 'Theirs' },
            relations: {},
        });
        await w.press(`${kept_records_fixture_js_1.JOBS}_action_agree`, {
            recordId: theirs,
            expectedRevision: 1,
        });
        const [agreedThere, unknown] = await Promise.all([theirs, (0, node_crypto_1.randomUUID)()].map((id) => (0, proof_hire_stock_js_1.refusal)(section({ amount: '1' }, { job: id }))));
        strict_1.default.equal(agreedThere, unknown);
        strict_1.default.doesNotMatch(agreedThere, /MODULE_RECORD_KEPT/u);
    });
    await t.test('a kind of work ends, and its old lines keep it', async () => {
        const id = await job();
        const part = await section({ amount: '1' }, { job: id });
        const bench = await w.create(kept_records_fixture_js_1.KINDS, { name: 'Bench' });
        const old = await line(part, 'Weld', bench);
        const benchAt = await w.revision(kept_records_fixture_js_1.KINDS, bench);
        strict_1.default.equal(await archive(kept_records_fixture_js_1.KINDS, bench), 'succeeded');
        strict_1.default.match(await w.page(kept_records_fixture_js_1.SECTIONS, part), /Weld.*Bench/u);
        await w.edit(LINES, old, { task: 'Weld twice' });
        const oldAt = await w.revision(LINES, old);
        strict_1.default.equal(await archive(LINES, old), 'succeeded');
        strict_1.default.equal(await restore(LINES, old, oldAt + 1), 'succeeded');
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(line(part, 'New', bench)), /MODULE_RELATION_VIOLATION/u);
        // Back to the release before: old lines stay, and no other kind ends.
        await w.service.rollback();
        const site = await w.create(kept_records_fixture_js_1.KINDS, { name: 'Site' });
        await line(part, 'Fit', site);
        strict_1.default.match(await archive(kept_records_fixture_js_1.KINDS, site), /MODULE_ARCHIVE_RESTRICTED/u);
        strict_1.default.match(await w.page(kept_records_fixture_js_1.SECTIONS, part), /Weld twice.*Bench/u);
        await w.edit(LINES, old, { task: 'Weld again' });
        strict_1.default.equal(await restore(kept_records_fixture_js_1.KINDS, bench, benchAt + 1), 'succeeded');
        await line(part, 'New', bench);
        // The rule of the release before the last still holds.
        const { north } = await agreed(false);
        strict_1.default.match(await archive(kept_records_fixture_js_1.SECTIONS, north), KEEPS);
    });
}));
