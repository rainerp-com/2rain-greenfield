"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-314 (estimate 357 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, over releases: prices published and a period issued
 * BEFORE the change is added stay as they are, the next period is prepared after
 * it, and nothing is after it was taken off or rolled back. A quantity changed
 * after two invoiced months counts from the third.
 *
 * Units are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'month',
    rule: 'Time rates',
    units: ['month'],
    prices: ['250'],
};
const since = (day) => Date.parse(day) - Date.parse('2026-01-01') + 10 * rate_hires_js_1.HOUR;
/** 1 January to the end of June; the clocks move in between. */
const HALF_YEAR = 181 - 1 / 24;
const month = (k, cents) => [
    `2026-0${String(k)}-01`,
    `2026-0${String(k + 1)}-01`,
    cents,
];
(0, node_test_1.default)('REPEAT-BILL-1: added to a live price rule, taken off and rolled back', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('prepared-bills-release', [HIRES], false, async ({ app, pool, world, hire, review, change, rollback }) => {
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const priced = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        strict_1.default.equal((await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'))).status, 303);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const prepare = (how) => change([
            {
                kind: 'declarePreparedBills',
                entity: `northstar.app:entity.${rate_hires_js_1.UNITS.local}`,
                prepare: how,
            },
        ]);
        const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
        try {
            // Two units at 250.00 a month.
            const on = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR);
            await on.elapsed(since('2026-02-01'));
            await on.generate();
            const [january] = await p.standing(on.recordId);
            strict_1.default.equal(january.cents, '50000');
            await books.issue(january, '2026-02-01', '500');
            const ann = await p.owner();
            await t.test('before it is added nothing can be set up, and the page is not there', async () => {
                await strict_1.default.rejects(p.setUp(ann, rate_hires_js_1.UNITS.local), /no longer prepared by themselves/u);
                const generates = await p.view(async (view) => app.runtime.preparedBills.generatesFor(view, 'northstar.app:entity.custom_hire_invoice'));
                strict_1.default.deepEqual(generates, []);
            });
            await prepare('whenDue');
            const { scheduleId } = await p.setUp(ann, rate_hires_js_1.UNITS.local);
            const cents = async () => (await p.standing(on.recordId)).map((l) => [l.from, l.to, l.cents]);
            await t.test('the price published before it stands, and February is prepared at it', async () => {
                await on.elapsed(since('2026-03-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(), [month(1, '50000'), month(2, '50000')], 'the price published before is lost: ' +
                    JSON.stringify(await p.itemsOf(scheduleId)));
            });
            await t.test('the quantity changes after January and February were invoiced: they stand, and March is for three', async () => {
                const [, february] = await p.standing(on.recordId);
                strict_1.default.ok(february, 'February has no draft to issue');
                await books.issue(february, '2026-03-01', '500');
                const done = await world.invoke(`${rate_hires_js_1.UNITS.local}_update`, {
                    recordId: on.recordId,
                    expectedRevision: (await world.read(rate_hires_js_1.UNITS.local, on.recordId))
                        .revision,
                    patch: {
                        [`northstar.app:field.${rate_hires_js_1.UNITS.local}_units`]: '3',
                    },
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                await on.elapsed(since('2026-04-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(), [month(1, '50000'), month(2, '50000'), month(3, '75000')], 'invoiced months are billed again at the new quantity');
            });
            const next = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR);
            await t.test('taken off: the run refuses in words and drafts nothing; what stands stays', async () => {
                await prepare('no');
                await next.elapsed(since('2026-02-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await p.standing(next.recordId), []);
                strict_1.default.equal((await cents()).length, 3, 'what stood is gone');
                const { rows } = await pool.query('SELECT outcome FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key DESC LIMIT 1', [scheduleId]);
                strict_1.default.match(JSON.stringify(rows[0].outcome), /no longer prepared by themselves/u);
            });
            await t.test('rolled back to the release before: it is prepared again, at the same price', async () => {
                await rollback();
                await p.run(scheduleId);
                strict_1.default.deepEqual((await p.standing(next.recordId)).map((l) => l.cents), ['50000'], 'the price is lost after a rollback: ' +
                    JSON.stringify(await p.itemsOf(scheduleId, next.recordId)));
            });
        }
        finally {
            await p.close();
        }
    }, {
        onTestClock: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
    });
});
