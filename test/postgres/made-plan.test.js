"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-550 (estimate 230 s)
/**
 * MADE-PLAN-1 on PostgreSQL, through the pages: what open orders still need,
 * through the parts lists, and the drafts a person ticks. Every figure is
 * worked out by hand: missing = needed for made parts + promised - on hand -
 * on the way - on drafts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const made_plan_world_js_1 = require("../helpers/made-plan-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-PLAN-1: what open orders need becomes drafts to make and to buy, once', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-plan', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)((0, made_plan_js_1.withoutPlan)(), made_plan_js_1.PLANNING_DAYS, 'plan'), 'made-plan', connection, pool);
        try {
            const p = (0, buying_orders_pages_js_1.buyingPages)(w, pool, 'plan');
            const m = (0, made_plan_world_js_1.madeSteps)(w);
            const figures = (page, sku) => {
                const row = p.row(page, sku);
                return [
                    row['Needed for made parts'],
                    row['On hand'],
                    row.Promised,
                    row['On the way'],
                    row['On drafts'],
                    row.Missing,
                    row['Order or start by'],
                ];
            };
            const frame = await w.item('FRAME', { lead_time_days: '5' });
            const part = await w.item('PART', {
                preferred_supplier_id: w.supplier,
                lead_time_days: '10',
            });
            const usual = await m.partsList('Frame parts', frame, [[part, '3']], {
                usual_one: true,
            });
            await m.stock(part, '5', '2');
            await w.order('Order 2', [{ item: part, quantity: '2', rate: '2' }]);
            const nothing = await p.open();
            strict_1.default.equal(nothing.status, 200, nothing.text.slice(-900));
            // Nothing has a box: nothing is missing for the open orders.
            strict_1.default.doesNotMatch(nothing.html, /name="tick_/u);
            await m.sale('Sale 1', [[frame, '4']], (0, part_for_record_designs_js_1.companyDay)(30));
            const page = await p.open();
            strict_1.default.deepEqual(figures(page, 'FRAME'), [
                '0 EA',
                '0 EA',
                '4 EA',
                '0 EA',
                '0 EA',
                '4 EA',
                (0, part_for_record_designs_js_1.companyDay)(25),
            ]);
            strict_1.default.deepEqual(figures(page, 'PART'), [
                '12 EA',
                '5 EA',
                '0 EA',
                '2 EA',
                '0 EA',
                '5 EA',
                (0, part_for_record_designs_js_1.companyDay)(15),
            ]);
            await t.test('a draft sale needs nothing yet', async () => {
                await m.sale('Sale 0', [[frame, '9']], (0, part_for_record_designs_js_1.companyDay)(3), true);
                strict_1.default.deepEqual(figures(await p.open(), 'PART'), figures(page, 'PART'));
            });
            strict_1.default.equal(p.row(page, 'FRAME').How, 'Make');
            strict_1.default.equal(p.row(page, 'PART').How, 'Buy');
            const asked = await p.ask(page, [frame, part]);
            strict_1.default.equal(asked.status, 200, asked.text.slice(-900));
            strict_1.default.equal(asked.fields[`quantity_${frame}`], '4');
            // What is made has no supplier.
            strict_1.default.equal(asked.fields[`supplier_${frame}`], undefined);
            strict_1.default.equal(asked.fields[`supplier_${part}`], w.supplier);
            strict_1.default.equal(asked.fields[`quantity_${part}`], '5');
            const before = await p.count();
            strict_1.default.deepEqual(await m.jobs(pool), []);
            // The business has several places: nobody guesses one.
            const nowhere = await p.read(asked);
            strict_1.default.equal(nowhere.status, 422);
            strict_1.default.match(nowhere.text, /Sample FRAME: choose the place where it is made/u);
            strict_1.default.equal(await p.count(), before);
            const place = { madeAt: w.main };
            const review = await p.read(asked, place);
            strict_1.default.equal(review.status, 200, review.text.slice(-900));
            strict_1.default.match(review.text, /Sample PART 12 EA/u);
            strict_1.default.match(review.text, new RegExp(`Make 4 EA: a draft “Sample FRAME ${(0, part_for_record_designs_js_1.companyDay)()}”, needed by ${(0, part_for_record_designs_js_1.companyDay)(30)}`, 'u'));
            strict_1.default.match(review.text, /All of it is done, or none/u);
            const second = await p.read(await p.ask(page, [frame, part]), place);
            // Another form that only makes: no order of it says what was made.
            const third = await p.read(await p.ask(page, [frame]), place);
            const made = await p.confirm(review);
            strict_1.default.equal(made.status, 200, made.text.slice(-900));
            strict_1.default.match(made.text, /Done: 2 rows/u);
            const [job, ...others] = await m.jobs(pool);
            strict_1.default.deepEqual(others, []);
            const jobId = String(job?.id);
            strict_1.default.deepEqual(job, {
                id: jobId,
                name: job?.name,
                makes: frame,
                many: '4',
                due: (0, part_for_record_designs_js_1.companyDay)(30),
                list: usual,
                parts: [[part, '12']],
            });
            const [draft] = (await p.stored(part)).filter((l) => l.state === 'draft');
            strict_1.default.equal(draft?.quantity, '5');
            strict_1.default.equal(draft?.supplier, w.supplier);
            await t.test('pressed twice makes nothing twice', async () => {
                const count = await p.count();
                strict_1.default.notEqual(count, before);
                const again = await p.confirm(review);
                strict_1.default.match(again.text, /Done before/u);
                const other = await p.confirm(second);
                strict_1.default.equal(other.status, 422, other.text.slice(-600));
                strict_1.default.match(other.text, /Nothing was done/u);
                const only = await p.confirm(third);
                strict_1.default.equal((await m.jobs(pool)).length, 1, 'a second form made the same frames again');
                strict_1.default.equal(only.status, 422);
                strict_1.default.equal(await p.count(), count);
                strict_1.default.equal((await m.jobs(pool)).length, 1);
                // What it would make now is nothing, so there is no yes to give.
                strict_1.default.equal(other.sent.tickKey, undefined);
            });
            const after = await p.open();
            strict_1.default.doesNotMatch(after.html, /name="tick_/u);
            strict_1.default.deepEqual(figures(after, 'PART').slice(0, 6), [
                '12 EA',
                '5 EA',
                '0 EA',
                '2 EA',
                '5 EA',
                '0 EA',
            ]);
            strict_1.default.equal(p.row(after, 'FRAME')['On the way'].split(' EA')[0], '4');
            await t.test('opened, its parts are promised once', async () => {
                await w.move(part_for_record_designs_js_1.JOB, jobId, 'open');
                const opened = await p.open();
                strict_1.default.deepEqual(figures(opened, 'PART').slice(0, 6), [
                    '0 EA',
                    '5 EA',
                    '12 EA',
                    '2 EA',
                    '5 EA',
                    '0 EA',
                ]);
            });
            await t.test('a draft called off is missing again', async () => {
                await w.move(part_for_record_designs_js_1.JOB, jobId, 'cancel');
                const missing = await p.open();
                strict_1.default.deepEqual(figures(missing, 'FRAME').slice(3, 6), [
                    '0 EA',
                    '0 EA',
                    '4 EA',
                ]);
                // The order for five parts still stands.
                strict_1.default.equal(figures(missing, 'PART')[5], '0 EA');
            });
            await t.test('two people at one moment: one makes it', async () => {
                const now = await p.open();
                const forms = [
                    await p.read(await p.ask(now, [frame]), place),
                    await p.read(await p.ask(now, [frame]), place),
                ];
                const jobs = (await m.jobs(pool)).length;
                // The key of the item is held until both presses wait for it, so
                // both have read the page's figures before either has made any.
                const held = await pool.connect();
                await held.query('BEGIN');
                await held.query("SELECT pg_advisory_xact_lock(hashtextextended('northstar.buying-order:' || $1, 0))", [JSON.stringify([...w.scope, frame])]);
                const pressed = forms.map((form) => p.confirm(form));
                let waiting = 0;
                for (let turn = 0; turn < 600 && waiting < 2; turn += 1) {
                    const { rows } = await pool.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND NOT granted");
                    waiting = rows[0].n;
                    if (waiting < 2)
                        await new Promise((r) => setTimeout(r, 50));
                }
                await held.query('COMMIT');
                held.release();
                const said = await Promise.all(pressed);
                strict_1.default.equal(waiting, 2, 'both presses did not meet');
                strict_1.default.equal((await m.jobs(pool)).length, jobs + 1, 'two people made the same frames twice');
                strict_1.default.deepEqual(said.map((one) => one.status).sort(), [200, 422]);
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
