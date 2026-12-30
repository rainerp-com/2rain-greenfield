"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-499 (estimate 266 s)
/**
 * JOB-RIGHT-1, round 1, on PostgreSQL: what was agreed at 10,000.00 is not
 * changed by an action of a task, by a step of another record or by the
 * assistant either, nor by the same id in another company. Work goes on: a task may go from Planned to Done. What the
 * owner names (Approve, Withdraw) may change it.
 *
 * Jobs, sections and tasks are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const kept_figures_fixture_js_1 = require("../helpers/kept-figures-fixture.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_make_price_js_1 = require("../helpers/proof-make-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const changes = (figures, then) => new RegExp(`MODULE_RECORD_KEPT.*This would change ${figures}\\. While a Jobs is Agreed or Closed, a Sections record that is Included, Seen or Aside stays as it was agreed\\. Nothing was changed\\. ${then}`, 'su');
const PRICE = '“Price” and “Tasks to do and done”';
const WITHDRAW = 'Use “Withdraw” on the Sections record instead\\.';
const QUOTE_AGAIN = 'To change it, first use “Back to quote” on the Jobs\\.';
const NO_WAY_BACK = 'No action of the Jobs leads back from where it is now\\.';
(0, node_test_1.default)('an agreed figure is kept by its result', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kept-figures', kept_figures_fixture_js_1.FIGURES_SETUP, async (w) => {
    const { fill, shown } = (0, proof_make_price_js_1.reads)(w);
    const money = async (type, id, name) => Number((await shown(type, id, name)) ?? 0).toFixed(2);
    const amount = (section) => money(kept_figures_fixture_js_1.SECTIONS, section, 'amount');
    const price = (job) => money(kept_figures_fixture_js_1.JOBS, job, 'price');
    let lines = 0;
    const line = (type, parent, values) => w.create(type, { line_number: String((lines += 1)), ...values }, { parent });
    const press = (type, id, action, args) => (0, proof_hire_stock_js_1.refusal)(w.move(type, id, action, args));
    /** Weld 6,000.00 and Paint 4,000.00, included and agreed. */
    const agreed = async (agree = true) => {
        const job = await w.create(kept_figures_fixture_js_1.JOBS, { name: 'Gate' });
        const shelf = await w.create(kept_figures_fixture_js_1.LIBRARY, { name: 'Shelf' });
        await line(`${kept_figures_fixture_js_1.LIBRARY}_lines`, shelf, { task: 'Primer', hours: '3' });
        const north = await w.create(kept_figures_fixture_js_1.SECTIONS, { name: 'North', rate: '100', times: '1' }, { job, library: shelf });
        const weld = await line(kept_figures_fixture_js_1.TASKS, north, { task: 'Weld', hours: '60' });
        const paint = await line(kept_figures_fixture_js_1.TASKS, north, { task: 'Paint', hours: '40' });
        const sweep = await line(kept_figures_fixture_js_1.TASKS, north, { task: 'Sweep', hours: '0' });
        const steel = await line(kept_figures_fixture_js_1.MATERIALS, north, { task: 'Steel', hours: '7' });
        const crane = await line(kept_figures_fixture_js_1.OUTSIDE, north, { task: 'Crane', cost: '900' });
        await w.move(kept_figures_fixture_js_1.SECTIONS, north, 'include');
        if (agree)
            await w.move(kept_figures_fixture_js_1.JOBS, job, 'agree');
        strict_1.default.equal(await amount(north), '10000.00');
        strict_1.default.equal(await price(job), '10000.00');
        return { job, north, weld, paint, sweep, steel, crane };
    };
    await t.test('without the rule a dropped task lowers it', async () => {
        const { job, weld, paint } = await agreed();
        await w.move(kept_figures_fixture_js_1.TASKS, paint, 'drop');
        strict_1.default.equal(await price(job), '6000.00');
        await w.move(kept_figures_fixture_js_1.TASKS, weld, 'drop');
        strict_1.default.equal(await price(job), '0.00');
    });
    await w.ship([kept_figures_fixture_js_1.FIGURES_RULE]);
    await t.test('no action of a line changes it, and work goes on', async () => {
        const { job, north, weld, paint, sweep, steel, crane } = await agreed();
        const still = async (what) => {
            strict_1.default.equal(await amount(north), '10000.00', what);
            strict_1.default.equal(await price(job), '10000.00', what);
            strict_1.default.equal(await money(kept_figures_fixture_js_1.SECTIONS, north, 'outside_cost'), '900.00', what);
        };
        for (const [what, figures, id, action, type, args] of [
            ['Drop on Paint', PRICE, paint, 'drop', kept_figures_fixture_js_1.TASKS],
            ['Drop on Weld', PRICE, weld, 'drop', kept_figures_fixture_js_1.TASKS],
            // Worth 0.00: the figure is the same, and one line fewer counts.
            ['Drop on Sweep', '“Tasks to do and done”', sweep, 'drop', kept_figures_fixture_js_1.TASKS],
            // Money of the section that the job does not take.
            ['Skip on Crane', '“Outside cost”', crane, 'skip', kept_figures_fixture_js_1.OUTSIDE],
            [
                'a price written by the action',
                PRICE,
                weld,
                'finish_with_an_extra',
                kept_figures_fixture_js_1.TASKS,
                { [(0, proof_world_js_1.field)(`${kept_figures_fixture_js_1.TASKS}_extra`)]: '500' },
            ],
        ])
            for (const again of ['', ', pressed again']) {
                strict_1.default.match(await press(type, id, action, args), changes(figures, WITHDRAW), what + again);
                await still(what + again);
            }
        strict_1.default.equal(await w.state(kept_figures_fixture_js_1.TASKS, paint), 'planned');
        // The assistant's own press of the same action.
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.world.invoke(`${kept_figures_fixture_js_1.TASKS}_action_drop`, (await w.onRecord(kept_figures_fixture_js_1.TASKS, paint)), { channel: 'AGENT' })), changes(PRICE, WITHDRAW));
        await still('the assistant');
        strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(fill(kept_figures_fixture_js_1.SECTIONS, north, 'library')), /MODULE_RECORD_KEPT/u);
        await still('a fill');
        // Work goes on: the hours done rise from 0 to 40, and nobody agreed on
        // them; nor on a quantity that is not needed after all.
        strict_1.default.equal(await money(kept_figures_fixture_js_1.SECTIONS, north, 'hours_done'), '0.00');
        await w.move(kept_figures_fixture_js_1.TASKS, paint, 'finish');
        strict_1.default.equal(await money(kept_figures_fixture_js_1.SECTIONS, north, 'hours_done'), '40.00');
        await still('a finished task');
        await w.move(kept_figures_fixture_js_1.MATERIALS, steel, 'skip');
        strict_1.default.equal(await money(kept_figures_fixture_js_1.SECTIONS, north, 'materials_needed'), '0.00');
        await w.move(kept_figures_fixture_js_1.TASKS, weld, 'finish');
        await w.move(kept_figures_fixture_js_1.TASKS, weld, 'not_finished');
        await w.move(kept_figures_fixture_js_1.TASKS, sweep, 'finish_with_an_extra', {
            [(0, proof_world_js_1.field)(`${kept_figures_fixture_js_1.TASKS}_extra`)]: '0',
        });
        strict_1.default.equal(await w.state(kept_figures_fixture_js_1.TASKS, paint), 'done');
        await still('work');
    });
    await t.test('nor does an action between two kept stages', async () => {
        const { job, north, weld } = await agreed();
        strict_1.default.match(await press(kept_figures_fixture_js_1.SECTIONS, north, 'set_aside'), changes('“Price”', WITHDRAW));
        const errand = (action) => w
            .create(kept_figures_fixture_js_1.ERRANDS, { name: 'Errand' }, { section: north })
            .then((id) => w.move(kept_figures_fixture_js_1.ERRANDS, id, action));
        // The same as a step of another record: neither of the two moves.
        await strict_1.default.rejects(errand('give_up'), (error) => {
            strict_1.default.match(`MODULE_RECORD_KEPT ${String(error.details?.message)}`, changes('“Price”', WITHDRAW));
            return true;
        });
        strict_1.default.equal(await w.state(kept_figures_fixture_js_1.SECTIONS, north), 'included');
        await errand('check');
        strict_1.default.equal(await w.state(kept_figures_fixture_js_1.SECTIONS, north), 'seen');
        strict_1.default.equal(await price(job), '10000.00');
        // Not one of the named actions is possible from here.
        strict_1.default.match(await press(kept_figures_fixture_js_1.TASKS, weld, 'drop'), changes(PRICE, QUOTE_AGAIN));
        await w.move(kept_figures_fixture_js_1.JOBS, job, 'close');
        strict_1.default.match(await press(kept_figures_fixture_js_1.TASKS, weld, 'drop'), changes(PRICE, NO_WAY_BACK));
        strict_1.default.match(await w.tried(`${kept_figures_fixture_js_1.SECTIONS}_archive`, await w.onRecord(kept_figures_fixture_js_1.SECTIONS, north)), /stays as it was agreed, with its lines\. Nothing was changed\. No action of the Jobs leads back from where it is now\./u);
        strict_1.default.equal(await price(job), '10000.00');
    });
    await t.test('what the owner names may change it', async () => {
        const { job, north, paint } = await agreed();
        const gate = await w.create(kept_figures_fixture_js_1.SECTIONS, { name: 'Extra' }, { job });
        const task = await line(kept_figures_fixture_js_1.TASKS, gate, { task: 'Hinge', hours: '5' });
        strict_1.default.equal(await amount(gate), '0.00');
        // Approve writes the rate its lines read: 5 hours at 200.00.
        strict_1.default.equal(await press(kept_figures_fixture_js_1.SECTIONS, gate, 'approve', {
            [(0, proof_world_js_1.field)(`${kept_figures_fixture_js_1.SECTIONS}_rate`)]: '200',
        }), 'done');
        strict_1.default.equal(await money(kept_figures_fixture_js_1.TASKS, task, 'amount'), '1000.00');
        strict_1.default.equal(await amount(gate), '1000.00');
        strict_1.default.equal(await price(job), '11000.00');
        strict_1.default.match(await press(kept_figures_fixture_js_1.TASKS, task, 'drop'), changes(PRICE, WITHDRAW));
        // Undo: withdrawn, changed, and a quote again changes the rest.
        await w.move(kept_figures_fixture_js_1.SECTIONS, gate, 'withdraw');
        strict_1.default.equal(await price(job), '10000.00');
        await w.move(kept_figures_fixture_js_1.TASKS, task, 'drop');
        strict_1.default.equal(await amount(gate), '0.00');
        await w.move(kept_figures_fixture_js_1.JOBS, job, 'back_to_quote');
        await w.move(kept_figures_fixture_js_1.TASKS, paint, 'drop');
        strict_1.default.equal(await amount(north), '6000.00');
        await w.move(kept_figures_fixture_js_1.TASKS, paint, 'take_up_again');
        strict_1.default.equal(await price(job), '10000.00');
    });
    await t.test('a drop and an agree at one moment', async () => {
        for (let round = 0; round < 6; round += 1) {
            const { job, paint, crane } = await agreed(false);
            const [drop, agree] = [
                await w.onRecord(kept_figures_fixture_js_1.TASKS, paint),
                await w.onRecord(kept_figures_fixture_js_1.JOBS, job),
            ];
            const [dropped, agreedNow] = await Promise.all([
                w.tried(`${kept_figures_fixture_js_1.TASKS}_action_drop`, drop),
                w.tried(`${kept_figures_fixture_js_1.JOBS}_action_agree`, agree),
            ]);
            strict_1.default.equal(await price(job), dropped === 'succeeded' ? '6000.00' : '10000.00');
            strict_1.default.equal(agreedNow, 'succeeded');
            if (dropped !== 'succeeded')
                strict_1.default.match(dropped, /MODULE_RECORD_KEPT/u);
            // From now on it stands, whoever was first.
            strict_1.default.match(await press(kept_figures_fixture_js_1.OUTSIDE, crane, 'skip'), changes('“Outside cost”', WITHDRAW));
        }
    });
    await t.test('one id in two companies', async () => {
        /** An archive or an action of a record as it was when it was made. */
        const now = (operation, recordId) => w
            .tried(operation, { recordId, expectedRevision: 1 })
            .then((said) => (said === 'succeeded' ? 'done' : said));
        const table = async (id) => {
            const { rows } = await w.pool.query(`SELECT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' AND column_name = 'record_id'`);
            for (const { name } of rows)
                if ((await w.pool.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id = $1`, [id])).rowCount)
                    return name;
            throw new Error('no table holds this record');
        };
        // The key begins with the company: one that sorts before, one after.
        for (const other of [
            '00000000-0000-4000-8000-0000000000b1',
            'ffffffff-ffff-4fff-bfff-ffffffffffb2',
        ]) {
            await w.press('legal_entity_create', {
                recordId: other,
                values: {
                    [(0, proof_world_js_1.field)('legal_entity_code')]: `KF-${other.slice(-2)}`,
                    [(0, proof_world_js_1.field)('legal_entity_name')]: `Company ${other.slice(-2)}`,
                    [(0, proof_world_js_1.field)('legal_entity_is_default')]: false,
                    [(0, proof_world_js_1.field)('legal_entity_status')]: `${proof_world_js_1.N}option.legal_entity_status_active`,
                },
            });
            const { job, north, weld, paint } = await agreed();
            const there = async (type, recordId, values, links = {}) => {
                await w.press(`${type}_create`, {
                    recordId,
                    legalEntityId: other,
                    values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                        (0, proof_world_js_1.field)(`${type}_${k}`),
                        v,
                    ])),
                    relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                        (0, proof_world_js_1.relation)(`${type}_${k}`),
                        v,
                    ])),
                });
                return recordId;
            };
            // There a job that is a quote and a new section have the same ids.
            await there(kept_figures_fixture_js_1.JOBS, job, { name: 'Gate' });
            await there(kept_figures_fixture_js_1.SECTIONS, north, { name: 'North', rate: '1' }, { job });
            const theirs = await there(kept_figures_fixture_js_1.TASKS, (0, node_crypto_1.randomUUID)(), { line_number: '1', task: 'Weld', hours: '5' }, { parent: north });
            const [jobs, sections] = [await table(job), await table(north)];
            const row = async () => (await w.pool.query(`SELECT to_jsonb(r)::text AS row FROM north_star_module."${sections}" r
                WHERE record_id = $1 AND legal_entity_id = $2`, [north, other])).rows[0].row;
            const before = await row();
            const holder = await w.pool.connect();
            try {
                // Somebody holds the other company's two rows: nobody waits here.
                await holder.query('BEGIN');
                for (const [name, id] of [
                    [jobs, job],
                    [sections, north],
                ])
                    await holder.query(`SELECT 1 FROM north_star_module."${name}"
                WHERE record_id = $1 AND legal_entity_id = $2 FOR UPDATE`, [id, other]);
                for (const [operation, id, says] of [
                    [`${kept_figures_fixture_js_1.TASKS}_action_drop`, weld, changes(PRICE, WITHDRAW)],
                    [`${kept_figures_fixture_js_1.TASKS}_action_drop`, paint, changes(PRICE, WITHDRAW)],
                    [`${kept_figures_fixture_js_1.TASKS}_archive`, paint, /MODULE_RECORD_KEPT.*with its lines/su],
                ])
                    strict_1.default.match(await Promise.race([
                        now(operation, id),
                        (0, promises_1.setTimeout)(20_000, 'it waited for the other company', {
                            ref: false,
                        }),
                    ]), says);
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
            strict_1.default.equal(await row(), before);
            // The program takes no archive of an id that two companies hold.
            strict_1.default.notEqual(await now(`${kept_figures_fixture_js_1.SECTIONS}_archive`, north), 'done');
            strict_1.default.equal(await price(job), '10000.00');
            // There nothing was agreed, and its own work is free.
            strict_1.default.equal(await now(`${kept_figures_fixture_js_1.TASKS}_action_drop`, theirs), 'done');
            strict_1.default.equal(await price(job), '10000.00');
        }
    });
}));
