"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-799 (estimate 260 s)
/**
 * FEE-AT-28-1 on PostgreSQL, the two cases the review of its code named: a fee
 * for each unit of a quantity that changes after the invoice, and a price of the
 * fee agreed anew while the first month stands on a draft.
 *
 * Units, vans and hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const fee_with_time_js_1 = require("../helpers/fee-with-time.js");
const price_kind_js_1 = require("../helpers/price-kind.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const hire_design_js_1 = require("../helpers/hire-design.js");
const NS = 'northstar.app:';
const UNIT_FEE = 'Unit fee';
const VANS = {
    local: 'custom_vans',
    label: 'Vans',
    tools: 'Keys',
    kinds: 'Sizes',
    schedule: 'calendarMonth',
    rule: 'Van rent',
    units: ['month'],
    prices: ['250'],
    fee: 'Van set up',
    feeWithTime: true,
};
/** A fee for each unit of the order's quantity. */
const perUnit = () => {
    const plan = (0, index_js_1.pricePlan)({
        name: UNIT_FEE,
        unit: 'atStart',
        schedule: 'withTime',
        currency: 'CAD',
    });
    const own = (kind, local) => `${NS}${kind}.${rate_hires_js_1.UNITS.local}_${local}`;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRatePlanVersion',
                schemaVersion: 'v6',
                ratePlan: {
                    ...plan,
                    components: plan.components.map((c) => ({ ...c, perQuantity: true })),
                },
            },
            {
                kind: 'bindRatePlan',
                schemaVersion: 'v6',
                binding: 'unit_fee',
                plan: { id: UNIT_FEE, version: '1' },
                billedType: `${NS}entity.${rate_hires_js_1.UNITS.local}`,
                roles: {
                    customer: own('relation', 'customer'),
                    currency: own('field', 'currency'),
                    start: own('field', 'starts_at'),
                    end: own('field', 'ends_at'),
                    quantity: own('field', 'units'),
                    zone: hire_design_js_1.ZONE,
                },
                source: { kind: 'agreedInterval' },
                drafts: {
                    documentType: NS + 'entity.custom_hire_invoice',
                    wordsField: NS + 'field.custom_hire_invoice_lines_item',
                },
            },
        ],
    };
};
/** Days from 1 January 2026 to a day, at ten in the morning. */
const since = (day) => Date.parse(day) - Date.parse('2026-01-01') + 10 * rate_hires_js_1.HOUR;
(0, node_test_1.default)('FEE-AT-28-1: for each unit, and at a price agreed anew: once, and the right amount', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('fee-with-time-prices', [VANS], false, async (w) => {
        const { app, pool, world, hire } = w;
        const f = await (0, fee_with_time_js_1.feeWorld)(w, [
            [VANS, VANS.rule, VANS.prices],
            [VANS, VANS.fee, ['30']],
            [rate_hires_js_1.UNITS, 'Unit rates', ['250']],
            [rate_hires_js_1.UNITS, UNIT_FEE, ['30']],
        ]);
        const agreedOnTestClock = async () => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role=replica');
                const { rowCount } = await client.query(`UPDATE platform.billing_rate_tables t SET published_at=c.instant
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant`);
                strict_1.default.equal(rowCount, 1);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        await t.test('two units: 500.00 and 60.00; three and then one: the fee stays 60.00', async () => {
            const on = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', 181 - 1 / 24);
            const quantity = async (units) => {
                const done = await world.invoke(`${rate_hires_js_1.UNITS.local}_update`, {
                    recordId: on.recordId,
                    expectedRevision: (await world.read(rate_hires_js_1.UNITS.local, on.recordId))
                        .revision,
                    patch: { [`${NS}field.${rate_hires_js_1.UNITS.local}_units`]: units },
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const first = ['unit_fee 6000', 'unit_rates 50000'];
            await on.elapsed(since('2026-02-01'));
            strict_1.default.deepEqual(await f.press(on), [first]);
            await on.issue();
            await quantity('3');
            await on.elapsed(since('2026-03-01'));
            strict_1.default.deepEqual(await f.press(on), [first, ['unit_rates 75000']], 'the fee follows a quantity it was not invoiced for');
            await on.issue();
            await quantity('1');
            await on.elapsed(since('2026-04-01'));
            strict_1.default.deepEqual(await f.press(on), [
                first,
                ['unit_rates 25000'],
                ['unit_rates 75000'],
            ]);
        });
        await t.test('a fee of 30.00 agreed at 40.00 while January is a draft: with February billed too, 40.00 once', async () => {
            const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
            try {
                const ann = await p.owner();
                const { scheduleId } = await p.setUp(ann, VANS.local);
                const on = await hire(VANS, '2026-01-01T00:00', 181 - 1 / 24);
                on.next.kind = await (0, price_kind_js_1.named)(w, 'sizes', 'Small');
                await on.out(null);
                const drafted = async () => (await f.standing(on)).map((l) => `${l.component} ${l.cents}`);
                await on.elapsed(since('2026-02-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await drafted(), [
                    'van_rent 25000',
                    'van_set_up 3000',
                ]);
                const shown = await on.post({
                    ...(0, rate_hires_js_1.controls)(await on.get(true), 'name="priceAmount0"', `name="pricePlan" value="${VANS.fee}"`, 'name="priceKind" value="record"'),
                    priceAmount0: '40',
                });
                await (0, price_kind_js_1.confirm)(on, shown);
                // Published before the next run, on the clock of the test; a price
                // that billed something keeps the moment it was published.
                await agreedOnTestClock();
                await on.elapsed(since('2026-03-01') + rate_hires_js_1.DAY);
                await p.run(scheduleId);
                await p.run(scheduleId);
                strict_1.default.deepEqual(await drafted(), ['van_rent 25000', 'van_rent 25000', 'van_set_up 4000'], 'the fee is billed twice, or at its old price');
                strict_1.default.equal(new Set((await f.standing(on)).map((l) => l.invoice)).size, 2, 'the fee has an invoice of its own');
            }
            finally {
                await p.close();
            }
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, {
        onTestClock: true,
        prepared: [VANS.local],
        unitRates: { unit: 'month', also: [], schedule: 'calendarMonth' },
        more: [perUnit()],
    });
});
