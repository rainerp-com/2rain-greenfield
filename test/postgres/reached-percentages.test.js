"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-318 (estimate 355 s)
/**
 * FEE-28-1 on PostgreSQL: a price rule as the owner's form drafts it, with
 * day, week and 4-week prices and two percentages of the time charged, billed
 * at least every 28 days and as soon as the 28-day price is reached, through
 * the record page's own Generate charges. Every fee is on the invoice of its
 * time, for the same days, once.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000'],
    percentages: ['Waiver', 'Eco fee'],
};
const AGREED = '2026-05-04T10:00';
const PERIOD = ['2026-05-04', '2026-06-01'];
const FULL = [
    ['eco_fee', '2000', ...PERIOD],
    ['time_rates', '100000', ...PERIOD],
    ['waiver', '12000', ...PERIOD],
];
(0, node_test_1.default)('FEE-28-1: percentages of the time are billed with it, once, when the 28-day price is reached', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('reached-percentages', [HIRES], false, async ({ app, pool, world, hire, review, customer }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const asked = (0, rate_hires_js_1.words)(await priced.get(true));
        strict_1.default.match(asked, /for Waiver, of the time charged \(%\)/u);
        // The prices by their time, then the percentages by their names.
        const shown = await review(priced, [...HIRES.prices, '2', '12']);
        strict_1.default.ok((0, rate_hires_js_1.words)(shown.html).includes('12 % for Waiver, of the time charged'), (0, rate_hires_js_1.words)(shown.html).slice(-1500));
        const done = await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        /** The charges that stand, by invoice in the order drafted. */
        const standing = async (on) => {
            const { rows } = await pool.query(`SELECT s.document_id::text AS invoice, l.component_id AS component, l.cents::text AS cents,
                    to_char(l.period_start AT TIME ZONE 'America/Edmonton','YYYY-MM-DD') AS from,
                    to_char(l.period_end AT TIME ZONE 'America/Edmonton','YYYY-MM-DD') AS to,
                    p.legal_entity_id::text AS company
               FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
               JOIN platform.open_item_supplied_lines p USING (tenant_id,environment_id,line_id)
              WHERE s.service_record=$1 AND p.released_at IS NULL
              ORDER BY l.period_start, l.component_id`, [on.recordId]);
            for (const row of rows)
                strict_1.default.equal(row.company, agent_world_js_1.COMPANY);
            return rows;
        };
        const lines = async (on) => (await standing(on)).map((l) => [l.component, l.cents, l.from, l.to]);
        /** Pressed until nothing is due, then once more. */
        const bill = async (on) => {
            let presses = 0;
            while (!/Nothing new to charge\./u.test(await on.generate()))
                strict_1.default.ok(++presses < 5, 'every press bills something');
            return lines(on);
        };
        /** One hire out since the agreed start, billed on day 18. */
        const billedEarly = async () => {
            const on = await hire(HIRES, AGREED, 60);
            const back = await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), FULL);
            return { on, back };
        };
        await t.test('day 14 nothing; day 18 the whole 28 days with both percentages, once', async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(14 * rate_hires_js_1.DAY);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            strict_1.default.deepEqual(await lines(on), []);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            const page = (0, rate_hires_js_1.words)(await on.get());
            for (const said of [
                'the 28-day price was reached on',
                'Waiver: 12 % of 1,000.00 for the time charged.',
                'Eco fee: 2 % of 1,000.00 for the time charged.',
            ])
                strict_1.default.ok(page.includes(said), page.slice(-2500));
            strict_1.default.match(await on.generate(), /Total CAD 1140\.00/u);
            strict_1.default.deepEqual(await lines(on), FULL, 'the percentages are not billed with their time');
            strict_1.default.equal(new Set((await standing(on)).map((l) => l.invoice)).size, 1);
            const reasons = await on.reasons();
            strict_1.default.equal(reasons.length, 3);
            strict_1.default.ok(reasons.includes('Waiver: 12 % of 1,000.00 for the time charged.'), JSON.stringify(reasons));
            // Pressed again, and at the end of the period: nothing.
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            await on.elapsed(28 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), FULL, 'a percentage is billed again');
        });
        await t.test('back on day 20: nothing more, nothing back', async () => {
            const { on, back } = await billedEarly();
            await back(20 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            // The same amounts; the draft now names the days it was out.
            strict_1.default.deepEqual((await bill(on)).map(([component, cents]) => [component, cents]), FULL.map(([component, cents]) => [component, cents]));
            strict_1.default.equal((await lines(on))[0][3], '2026-05-24');
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /more than the time/u);
        });
        await t.test('the second period starts on day 29, on its own time', async () => {
            const { on, back } = await billedEarly();
            await on.issue();
            await back(30 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), [
                ...FULL,
                ['eco_fee', '400', '2026-06-01', '2026-06-03'],
                ['time_rates', '20000', '2026-06-01', '2026-06-03'],
                ['waiver', '2400', '2026-06-01', '2026-06-03'],
            ]);
            strict_1.default.ok((await on.reasons()).includes('Waiver: 12 % of 1,200.00 for the time charged since the start; 120.00 of this percentage is billed already.'));
        });
        await t.test('two people press at once: one bill', async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            const both = [await on.prepare(), await on.prepare()];
            await Promise.all(both.map(({ press }) => press()));
            strict_1.default.deepEqual(await lines(on), FULL, 'two people pressing at once bill a percentage twice');
        });
        await t.test('issued at 1,140.00, voided: time and percentages billed once more, together', async () => {
            const { on } = await billedEarly();
            await on.issue();
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            await on.voidInvoice();
            strict_1.default.deepEqual(await lines(on), []);
            strict_1.default.deepEqual(await bill(on), FULL);
        });
        await t.test('the time taken off a draft by hand: its percentages are not issued without it', async () => {
            const { on } = await billedEarly();
            const time = (await standing(on)).find((l) => l.component === 'time_rates');
            const { rows } = await pool.query(`SELECT l.line_id::text AS line FROM platform.billing_charge_lines l
                 JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                WHERE s.service_record=$1 AND l.component_id='time_rates'`, [on.recordId]);
            const line = rows[0].line;
            const gone = await world.invoke('custom_hire_invoice_lines_archive', {
                recordId: line,
                expectedRevision: (await world.read('custom_hire_invoice_lines', line)).revision,
            });
            strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            await strict_1.default.rejects(on.issue());
            const { rows: issued } = await pool.query('SELECT count(*)::int AS n FROM platform.open_item_supplied_lines WHERE item_id=$1 AND issued_at IS NOT NULL', [time.invoice]);
            strict_1.default.equal(issued[0].n, 0, 'a percentage is issued without its time');
            // The next press puts the time back beside them.
            strict_1.default.deepEqual(await bill(on), FULL);
        });
        await t.test('a return corrected later: too much is said with the percentages, and they move with the time', async () => {
            const { on, back } = await billedEarly();
            await on.issue();
            await back(20 * rate_hires_js_1.DAY);
            // Back after 9 days in truth: 600.00, so 456.00 too much in all.
            await on.correct({ end: -11 * rate_hires_js_1.DAY });
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Billed 456\.00 \(with its percentages\) more than the time costs/u);
            strict_1.default.deepEqual(await bill(on), FULL);
            // The invoice voided, the 9 days and their percentages are billed.
            await on.voidInvoice();
            strict_1.default.deepEqual((await bill(on)).map(([component, cents]) => [component, cents]), [
                ['eco_fee', '1200'],
                ['time_rates', '60000'],
                ['waiver', '7200'],
            ]);
        });
        await t.test('the start corrected late: 228.00 too much, 28.00 after a credit for the time alone, nothing billed again', async () => {
            const party = await customer('Corrected customer');
            const on = await hire(HIRES, AGREED, 60, party);
            const back = await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), FULL);
            await on.issue();
            await back(20 * rate_hires_js_1.DAY);
            // Out from day 6 in truth: 14 days, 800.00, 96.00 and 16.00.
            await on.correct({ start: 6 * rate_hires_js_1.DAY });
            await on.elapsed(40 * rate_hires_js_1.DAY);
            const says = async (amount) => {
                const sentence = `Billed ${amount} (with its percentages) more than the time costs`;
                for (const text of [(0, rate_hires_js_1.words)(await on.get()), await on.generate()])
                    strict_1.default.ok(text.includes(sentence), text.slice(-1500));
                strict_1.default.deepEqual(await lines(on), FULL);
            };
            await says('228.00');
            const { rows } = await pool.query(`SELECT p.line_id::text AS line, north_star_internal.business_day(p.tenant_id,p.environment_id,p.legal_entity_id,now())::text AS day
                 FROM platform.open_item_supplied_lines p
                 JOIN platform.billing_charge_lines l USING (tenant_id,environment_id,line_id)
                 JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
                WHERE s.service_record=$1 AND l.component_id='time_rates' AND p.released_at IS NULL`, [on.recordId]);
            const { invoice } = (await standing(on))[0];
            await (await books.credit(party, { invoice, line: rows[0].line }, '200', rows[0].day)).issue();
            await says('28.00');
        });
        await t.test('a customer who declines a percentage, at 0: the time alone, also in the second period', async () => {
            const on = await hire(HIRES, AGREED, 60, await customer('Declines'));
            const own = await review(on, [...HIRES.prices, '2', '0'], 'own');
            const done = await on.post((0, rate_hires_js_1.controls)(own.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
            const back = await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            const declined = FULL.filter(([id]) => id !== 'waiver');
            strict_1.default.deepEqual(await bill(on), declined, 'a line of 0.00 is drafted');
            await on.issue();
            await back(30 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /Waiver: 0 %/u);
            strict_1.default.deepEqual(await bill(on), [
                ...declined,
                ['eco_fee', '400', '2026-06-01', '2026-06-03'],
                ['time_rates', '20000', '2026-06-01', '2026-06-03'],
            ]);
        });
        await t.test('a record of another company: nothing is drafted', async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            // As if the record were another company's: its stored company.
            const { rows } = await pool.query(`SELECT c.table_name AS name FROM information_schema.columns c
                WHERE c.table_schema='north_star_module' AND c.column_name='record_id'`);
            const { revision } = await world.read(HIRES.local, on.recordId);
            const client = await pool.connect();
            let moved = 0;
            try {
                await client.query('SET session_replication_role = replica');
                for (const { name } of rows) {
                    const row = (await client.query(`SELECT to_jsonb(x) AS row FROM north_star_module."${name}" x WHERE record_id=$1`, [on.recordId])).rows[0]?.row;
                    for (const [column, value] of Object.entries(row ?? {}))
                        if (value === agent_world_js_1.COMPANY) {
                            await client.query(`UPDATE north_star_module."${name}" SET "${column}"=$2 WHERE record_id=$1`, [on.recordId, crypto.randomUUID()]);
                            moved++;
                        }
                }
                await client.query('RESET session_replication_role');
            }
            finally {
                client.release();
            }
            strict_1.default.ok(moved > 0, 'the record has a stored company');
            const outcome = await world
                .invoke('custom_hires_billing_generate', {
                recordId: on.recordId,
                expectedRevision: revision,
            })
                .then((result) => result.outcome, () => 'refused');
            strict_1.default.notEqual(outcome, 'succeeded');
            strict_1.default.deepEqual(await on.lines(), [], 'a record of another company is billed');
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true, credits: true });
});
