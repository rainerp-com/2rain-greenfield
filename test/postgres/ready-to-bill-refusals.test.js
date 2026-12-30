"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-501 (estimate 265 s)
/**
 * BILL-AT-CAP-1, review B2, on PostgreSQL: what a press on "Ready to bill"
 * refuses. Generate itself asks under the record's lock whether the record is
 * held, its draft changed by a person or its amount another; a record of
 * another company, one that fails half way, a month closed between draft and
 * issue; and the rows a page had no time left for.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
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
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR;
(0, node_test_1.default)('BILL-AT-CAP-1: what a press on Ready to bill refuses', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('ready-to-bill-refusals', [HIRES], false, async ({ app, pool, world, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const { readyUrl, read, rowOf, press, standing } = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const cents = async (on) => (await standing(on)).map((l) => l.cents);
        const due = async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(REACHED);
            return on;
        };
        /** The press as Generate gets it, without the page's own look first. */
        const straight = async (on, amount, again = false) => {
            const answer = await (0, billing_generate_js_1.pressedOnList)({ again, amount }, async () => world.invoke('custom_hires_billing_generate', {
                recordId: on.recordId,
                expectedRevision: (await world.read(HIRES.local, on.recordId))
                    .revision,
            }));
            return 'refused' in answer ? answer.refused : answer.done.outcome;
        };
        await t.test('under the lock: another amount than the one seen bills nothing', async () => {
            const on = await due();
            const said = await straight(on, '900.00');
            strict_1.default.deepEqual(await cents(on), [], 'another amount is billed');
            strict_1.default.match(said, /The amount is CAD 1000\.00 now, not CAD 900\.00/u);
            strict_1.default.equal(await straight(on, '1000.00'), 'succeeded');
            strict_1.default.deepEqual(await cents(on), ['100000']);
        });
        await t.test('under the lock: a voided invoice holds the record', async () => {
            const on = await due();
            await straight(on, '1000.00');
            const [line] = await standing(on);
            await books.issue(line, '2026-05-19', '1000');
            await books.voidInvoice(line.invoice);
            const said = await straight(on, '1000.00');
            strict_1.default.deepEqual(await cents(on), [], 'a held record is billed');
            strict_1.default.match(said, /Invoice HI-\d+ was voided/u);
            strict_1.default.equal(await straight(on, '1000.00', true), 'succeeded');
            strict_1.default.deepEqual(await cents(on), ['100000']);
        });
        await t.test('under the lock: a draft a person changed is left alone', async () => {
            const on = await due();
            await straight(on, '1000.00');
            const before = await standing(on);
            await books.date(before[0].invoice, '2026-05-19');
            await on.elapsed(44 * rate_hires_js_1.DAY);
            const said = await straight(on, '1000.00');
            strict_1.default.deepEqual(await standing(on), before, 'a draft a person changed is written over');
            strict_1.default.match(said, /A person changed its draft invoice/u);
        });
        await t.test('a press that names a record of another company bills nothing', async () => {
            const on = await due();
            // As if the record were another company's: its stored company.
            const { rows } = await pool.query(`SELECT c.table_name AS name FROM information_schema.columns c
                WHERE c.table_schema='north_star_module' AND c.column_name='record_id'`);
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
            strict_1.default.equal(await rowOf(on), null, 'the list shows it');
            const other = await due();
            const said = await press({
                [on.recordId]: '1000.00',
                [other.recordId]: '1000.00',
            });
            strict_1.default.match(said, /A record : not billed\. It cannot be read in this company now\./u);
            strict_1.default.match(said, /Hire : draft invoice of CAD 1,000\.00 made/u);
            strict_1.default.deepEqual(await on.lines(), [], 'a record of another company is billed');
            strict_1.default.deepEqual(await cents(other), ['100000']);
        });
        await t.test('one record fails half way: nothing of it stays, the others are billed', async () => {
            const [first, broken, last] = [
                await due(),
                await due(),
                await due(),
            ];
            // The database refuses its charges after its draft was written.
            await pool.query(`CREATE FUNCTION public.break_one() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
                 IF NEW.service_record='${broken.recordId}' THEN RAISE EXCEPTION 'no space left on device'; END IF; RETURN NEW; END $$`);
            await pool.query('CREATE TRIGGER break_one BEFORE INSERT ON platform.billing_charge_sets FOR EACH ROW EXECUTE FUNCTION public.break_one()');
            const invoices = async () => Number((await pool.query('SELECT count(*) AS n FROM platform.open_item_supplied_lines')).rows[0].n);
            const before = await invoices();
            const said = await press({
                [first.recordId]: '1000.00',
                [broken.recordId]: '1000.00',
                [last.recordId]: '1000.00',
            });
            strict_1.default.equal(said.match(/draft invoice of CAD 1,000\.00 made/gu)?.length, 2);
            strict_1.default.match(said, /not billed\. This could not be finished\. Open the record/u);
            strict_1.default.doesNotMatch(said, /no space left/u);
            strict_1.default.deepEqual(await cents(first), ['100000']);
            strict_1.default.deepEqual(await cents(last), ['100000']);
            strict_1.default.deepEqual(await broken.lines(), []);
            strict_1.default.equal(await invoices(), before + 2);
            await pool.query('DROP TRIGGER break_one ON platform.billing_charge_sets');
            // Pressed again once it works: billed, once.
            await press({ [broken.recordId]: '1000.00' });
            strict_1.default.deepEqual(await cents(broken), ['100000']);
        });
        await t.test('rows a page had no time for are said so, and the next look begins with them', async () => {
            const three = [await due(), await due(), await due()];
            const { host, port, database } = pool.options;
            const runtime = new pg_1.default.Pool({
                ...pool.options,
                host,
                port,
                database,
                user: 'north_star_runtime',
            });
            /** A clock that jumps past the page's time after some looks. */
            const after = async (looks) => {
                let asked = 0;
                const reader = (0, charge_so_far_js_1.chargesSoFar)(runtime, app.runtime.queryGateway, () => (++asked > looks ? 60_000 : 0));
                return app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                    const answer = await reader.read(view, {
                        quoteQueryId: reader.quoteFor(view, 'northstar.app:entity.custom_hires'),
                        records: await Promise.all(three.map(async ({ recordId }) => ({
                            recordId,
                            revision: (await world.read(HIRES.local, recordId))
                                .revision,
                        }))),
                        company: agent_world_js_1.COMPANY,
                        due: true,
                    });
                    strict_1.default.ok(answer.status === 'read');
                    return answer.cells;
                });
            };
            const leftOf = (cells) => three.filter(({ recordId }) => {
                const cell = cells[recordId];
                return cell.status === 'refused' && cell.kind === 'later';
            });
            const cells = await after(2);
            const later = leftOf(cells);
            strict_1.default.equal(later.length, 2, JSON.stringify(cells));
            // The time is used up before the first row: one is done all the
            // same, so that asking again always gets further.
            strict_1.default.equal(leftOf(await after(1)).length, 2);
            await runtime.end();
            const url = readyUrl();
            url.searchParams.set('rest', later.map(({ recordId }) => recordId).join(','));
            const html = await read(url);
            strict_1.default.match((0, rate_hires_js_1.words)(html), /only at the 2 left over before\. Something is due now on 2 of them/u);
            for (const { recordId } of three)
                strict_1.default.equal(html.includes(`name="bill_${recordId}"`), later.some((on) => on.recordId === recordId));
        });
        await t.test('the month is closed between the early draft and its issue: refused, then issued on an open day', async () => {
            const on = await due();
            await straight(on, '1000.00');
            const [line] = await standing(on);
            const client = await pool.connect();
            try {
                await client.query('SET session_replication_role = replica');
                await client.query("UPDATE platform.ledger_companies SET closed_through='2026-05-31' WHERE company_id=$1", [agent_world_js_1.COMPANY]);
                await client.query('RESET session_replication_role');
            }
            finally {
                client.release();
            }
            await strict_1.default.rejects(books.issue(line, '2026-05-19', '1000'), /closed/iu);
            strict_1.default.deepEqual(await cents(on), ['100000']);
            await books.issue(line, '2026-06-01', '1000');
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true });
});
