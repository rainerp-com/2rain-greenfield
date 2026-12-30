"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-55 (estimate 653 s)
/**
 * BATCH-258, on PostgreSQL: BILL-AT-CAP-1 beside CREDIT-PART-1, RATE-START-1
 * and GENERATE-POOL-1. Once a hire has ended, "credit it" goes away when
 * credit notes cover what was billed too much, and says the rest before that;
 * an ordinary list works out nothing for a person who may not see invoices;
 * "Ready to bill" is pressed on one connection; a hire billed early is not
 * billed anew there after its rule was made again another way.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const request_work_meter_js_1 = require("../../packages/postgres-provider/src/request-work-meter.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const NS = 'northstar.app:';
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['hour', 'day', 'week', 'fourWeek'],
    prices: PRICES,
};
/** Its rule brings the invoice; the hires' own rule goes live after it. */
const FIRST = {
    ...HIRES,
    local: 'custom_loans',
    label: 'Loans',
    tools: 'Saws',
    schedule: 'end',
    rule: 'Loan rates',
};
const REMADE = { ...HIRES, later: true };
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR;
const ended = (amount) => `Billed ${amount} more than the time costs; no later bill can take it off, so credit it.`;
/** How often a request reads the prices to work a charge out. */
class TermsMeter extends request_work_meter_js_1.RequestWorkMeter {
    terms = 0;
    observe(client, text, values) {
        if (/billing_quote_terms/u.test(text))
            this.terms += 1;
        super.observe(client, text, values);
    }
}
async function price({ hire }) {
    const on = await hire(HIRES, AGREED, 2);
    const form = (0, rate_hires_js_1.controls)(await on.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`);
    const shown = await on.post({
        ...form,
        ...Object.fromEntries(PRICES.map((amount, k) => [`priceAmount${String(k)}`, amount])),
        priceFrom: '2026-01-01',
    });
    const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
    strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
}
(0, node_test_1.default)('BATCH-258: too much billed beside credit notes, the list without invoices, and the press on one connection', { timeout: 1_200_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('bill-at-cap-credited', [{ ...HIRES, exchange: true }], false, async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        await price(hires);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const row = async (on) => (0, rate_hires_js_1.words)([
            ...ready
                .section(await ready.read(ready.readyUrl()), 'Billed too much so far')
                .matchAll(/<tr>[\s\S]*?<\/tr>/gu),
        ]
            .map((m) => m[0])
            .find((one) => one.includes(on.recordId)) ?? '');
        await t.test('a hire that ended: credits lower what is too much, and end it', async () => {
            const party = await customer('Credited customer');
            const on = await hire(HIRES, AGREED, 90, party);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-05-19', '1000');
            await back(20 * rate_hires_js_1.DAY);
            // It came back on day 8: a week and a day, 500.00.
            await on.correct({ end: -12 * rate_hires_js_1.DAY });
            await on.elapsed(40 * rate_hires_js_1.DAY);
            const says = async (amount) => {
                const page = (0, rate_hires_js_1.words)(await on.get());
                const review = await on.generate();
                const listed = await row(on);
                for (const [where, text] of Object.entries({
                    page,
                    review,
                    listed,
                }))
                    if (amount === null)
                        strict_1.default.doesNotMatch(text, /more than the time costs|credit it/u, `${where} still asks for a credit`);
                    else
                        strict_1.default.ok(text.includes(ended(amount)), `${where} does not say ${amount}: ${text.slice(-1500)}`);
                strict_1.default.match(review, /Nothing new to charge\./u);
            };
            await says('500.00');
            const part = await books.credit(party, line, '200', '2026-06-20');
            // A draft credits nothing yet.
            await says('500.00');
            await part.issue();
            await says('300.00');
            await (await books.credit(party, line, '300', '2026-06-20')).issue();
            await says(null);
        });
        await t.test('a list works out no charge for a person who may not see invoices', async () => {
            const permission = `${NS}permission.${hire_invoices_js_1.HIRE_INVOICE}_read`;
            const shown = [
                await hire(HIRES, AGREED, 90),
                await hire(HIRES, AGREED, 90),
            ];
            for (const on of shown)
                await on.out(null);
            await shown[0].elapsed(2 * rate_hires_js_1.DAY);
            const records = await Promise.all(shown.map(async ({ recordId }) => ({
                recordId,
                revision: await books.revision(HIRES.local, recordId),
            })));
            const { chargesSoFar, entry } = app.runtime;
            /** What the list asks the database about charges. */
            const asked = async () => {
                const meter = new TermsMeter();
                // The read a list with a "Charge so far" column makes.
                const { status } = await (0, request_work_meter_js_1.runWithRequestWorkMeter)(meter, () => entry.run({ headers: ready.headers }, (view) => chargesSoFar.read(view, {
                    quoteQueryId: chargesSoFar.quoteFor(view, `${NS}entity.${HIRES.local}`),
                    records,
                    company: agent_world_js_1.COMPANY,
                })));
                return { status, terms: meter.terms };
            };
            const may = await asked();
            strict_1.default.equal(may.status, 'read');
            strict_1.default.ok(may.terms > 0, 'the list works out no charge');
            const taken = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
            strict_1.default.ok(taken.rowCount, 'nobody held ' + permission);
            try {
                strict_1.default.deepEqual(await asked(), { status: 'withheld', terms: 0 }, 'charges are worked out and then dropped');
            }
            finally {
                await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1', [permission]);
            }
        });
        await t.test('one tool exchanged for another inside a period billed at its price: billed as one stretch', async () => {
            // The right to exchange is given by name, never by itself.
            await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               SELECT tenant_id,environment_id,role_id,$2,resource_id FROM platform.current_policy_permission_grants
                WHERE permission_id=$1 AND revoked_at IS NULL`, ['start', 'exchange'].map((verb) => `${NS}permission.${HIRES.local}_tools_${verb}`));
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await back.exchange(5 * rate_hires_js_1.DAY);
            await on.elapsed(REACHED - rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await ready.standing(on), []);
            await on.elapsed(REACHED);
            await on.generate();
            await back.exchange(20 * rate_hires_js_1.DAY);
            await back(30 * rate_hires_js_1.DAY);
            await on.elapsed(30 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // One press bills one period, with or without an exchange.
            let presses = 0;
            while (!/Nothing new to charge\./u.test(await on.generate()))
                strict_1.default.ok(++presses < 5, 'every press bills something');
            // 1,000.00 for 28 days and two more days at 100.00.
            strict_1.default.deepEqual((await ready.standing(on)).map((l) => l.cents), ['100000', '20000'], 'an exchange changed what the time costs');
        });
        await t.test('"Ready to bill" is pressed on a pool of one connection', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(REACHED);
            const said = await (0, pool_of_one_js_1.onPoolOfOne)('Ready to bill', () => ready.press({ [on.recordId]: '1000.00' }));
            strict_1.default.deepEqual((await ready.standing(on)).map((l) => l.cents), ['100000'], 'the press on one connection billed nothing: ' + said);
        });
    }, { onTestClock: true, credits: true });
});
(0, node_test_1.default)('BATCH-258: billed early, its rule made again month by month: "Ready to bill" refuses in words', { timeout: 900_000 }, async () => {
    await (0, rate_hires_js_1.withHires)('bill-at-cap-remade', [FIRST, REMADE], false, async (hires) => {
        const { app, pool, world, hire, remake } = hires;
        await price(hires);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const on = await hire(HIRES, AGREED, 90);
        await on.out(null);
        await on.elapsed(REACHED);
        await on.generate();
        const [line] = await ready.standing(on);
        await books.issue(line, '2026-05-19', '1000');
        await remake([
            FIRST,
            { ...REMADE, schedule: 'month', eachPeriod: true },
        ]);
        await price(hires);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        await on.elapsed(40 * rate_hires_js_1.DAY);
        const refusal = /billed under an earlier form of this rule/u;
        strict_1.default.match((0, rate_hires_js_1.words)(await ready.read(ready.readyUrl())), refusal);
        const said = await ready.press({ [on.recordId]: '1000.00' });
        strict_1.default.match(said, refusal);
        strict_1.default.deepEqual((await ready.standing(on)).map((l) => l.cents), ['100000'], 'billed time was billed anew');
    }, { onTestClock: true });
});
