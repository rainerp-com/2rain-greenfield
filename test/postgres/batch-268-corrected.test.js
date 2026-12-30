"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-111 (estimate 529 s)
/**
 * BATCH-268 on PostgreSQL: what HIRE-CORRECT-1 puts right beside a changed
 * quantity (REPEAT-BILL-1), a price agreed on the record (PRICE-KIND-1), a late
 * hand-over (HIRE-RIGHT-1) and the daily run. 30.00 for each started day, or 90,
 * 330 and 840 for a day, a week and 28 days. Every figure is worked out by hand.
 *
 * Hires, tools and mixers are a test case only (rule 17). A booked unit is
 * always one, so what an invoice for two of them leaves behind is written as
 * its own rows hold it (`asTwo`); no page can be asked.
 */
const ready_to_check_js_1 = require("../helpers/ready-to-check.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const price_kind_js_1 = require("../helpers/price-kind.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const NS = 'northstar.app:';
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days7',
    rule: 'Day rate',
    units: ['day'],
    prices: ['30'],
    corrections: true,
    hours: true,
};
/** EARLY-OUT-1: an early hand-over is charged from its own hour. */
const EARLY = {
    ...HIRES,
    local: 'custom_early_hires',
    label: 'Early hires',
    tools: 'Ladders',
    rule: 'Early day rate',
    earlyStart: 'handOver',
};
const KINDS = { ...price_kind_js_1.MIXERS, corrections: true };
const AGREED = '2026-05-04T10:00';
const at = (days) => new Date(Date.parse('2026-05-04T16:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
(0, node_test_1.default)('BATCH-268: a hand-over or return put right, beside what the other pieces changed', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('batch-268-corrected', [HIRES, KINDS, EARLY], false, async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const priced = await first.post({
            ...(0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"'),
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        });
        await (0, price_kind_js_1.confirm)(first, priced);
        const early = await hire(EARLY, AGREED, 2);
        await early
            .post({
            ...(0, rate_hires_js_1.controls)(await early.get(true), 'name="priceAmount0"'),
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        })
            .then((page) => (0, price_kind_js_1.confirm)(early, page));
        const small = await (0, price_kind_js_1.named)(hires, 'sizes', 'Small');
        const mixer = async () => {
            const on = await hire(KINDS, AGREED, 70);
            on.next.kind = small;
            on.next.booking = await on.book();
            return on;
        };
        await (0, price_kind_js_1.publish)(await mixer(), 'group', price_kind_js_1.SMALL);
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        /** Prices are published at the server's clock; the hires run on the
         * test's, before it. */
        const agreed = async (said) => {
            await said;
            await pool.query(`DO $$ BEGIN SET LOCAL session_replication_role=replica;
               UPDATE platform.billing_rate_tables t SET published_at=c.instant-interval '1 minute'
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant; END $$`);
        };
        const step = async (on, role, verb, effectiveAt) => {
            const { rows } = await pool.query(`SELECT f.booking_id::text AS id,f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId]);
            const result = await world.invoke(`${role}_${verb}`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(role.replace(/_(?:tools|mixers|ladders)$/u, ''), on.recordId)).revision,
                arguments: {
                    bookingId: rows[0].id,
                    bookingRevision: rows[0].revision,
                    reason: 'Entered late',
                    effectiveAt,
                },
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        };
        const TOOLS = 'custom_hires_tools';
        const cents = async (on) => (await ready.standing(on)).map((line) => line.cents);
        /** Seven days invoiced: 210.00. */
        const week = async (name, back, type = HIRES) => {
            const party = await customer(name);
            const on = await hire(type, AGREED, 90, party);
            await on.out(back ? 7 * rate_hires_js_1.DAY : null);
            await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            const [line] = await ready.standing(on);
            strict_1.default.equal(line.cents, '21000');
            await books.issue(line, '2026-05-12', '210');
            return { party, on, line: line };
        };
        /** A record's amount as it is stored, made twice as much. */
        const twice = async (record) => {
            const { rows } = await pool.query(`SELECT table_name AS tab, column_name AS col FROM information_schema.columns
              WHERE table_schema='north_star_module' AND data_type='numeric'`);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role=replica');
                let changed = 0;
                for (const { tab, col } of rows)
                    changed +=
                        (await client.query(`UPDATE north_star_module.${client.escapeIdentifier(tab)} SET ${client.escapeIdentifier(col)}=420
                      WHERE record_id=$1 AND ${client.escapeIdentifier(col)}=210`, [record])).rowCount ?? 0;
                strict_1.default.ok(changed > 0, 'no stored amount was found');
                await client.query(`UPDATE platform.billing_charge_lines SET cents=42000, fence=jsonb_set(fence,'{quantity}','"2"') WHERE line_id=$1`, [record]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        await t.test('an invoice for two, credited, its hand-over taken back: one unit out for 5 of the same days is 150.00', async () => {
            const { party, on, line } = await week('Never two', true);
            const note = await books.credit(party, line, '210', '2026-05-12');
            await note.issue();
            await twice(line.line);
            const { rows } = await pool.query(`SELECT record_id::text AS line FROM platform.trust_business_change_documents
                WHERE record_type LIKE '%custom_hire_credit_lines' ORDER BY recorded_at DESC LIMIT 1`);
            await twice(rows[0].line);
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            // Two of its days were invoiced for two.
            await step(on, TOOLS, 'start', at(5));
            await on.elapsed(10 * rate_hires_js_1.DAY);
            await step(on, TOOLS, 'return', at(10));
            await on.elapsed(10 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual((await cents(on)).sort(), ['15000', '42000'], 'days are charged for the units of a hand-over that never was');
        });
        await t.test('an invoice for two, one from day 8, the return corrected from day 10 to day 9: Generate and the plan both say 480.00', async () => {
            const { on, line } = await week('One of two', false);
            await twice(line.line);
            await step(on, TOOLS, 'return', at(10)).catch(async () => {
                await on.elapsed(10 * rate_hires_js_1.DAY);
                await step(on, TOOLS, 'return', at(10));
            });
            await on.elapsed(10 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            const correction = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-13T10:00');
            strict_1.default.doesNotMatch(correction.shown, /too much|give a credit/u, 'the plan charges the invoiced days for the units of now');
            await (0, hire_corrections_js_1.done)(correction.press());
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /too much|give a credit/u, 'the record calls a right invoice too much');
            strict_1.default.doesNotMatch(await on.generate(), /too much|by hand/u);
            strict_1.default.deepEqual(await cents(on), ['42000', '6000']);
        });
        const AGAIN = 'CAD 30.00 of the CAD 210.00 billed for the hand-over that was taken back was credited, so that time is charged again. If any of it was goodwill, change the amount on the draft.';
        await t.test('a goodwill credit before the take-back: 30.00 is charged again, and the amount is said before the yes, once', async () => {
            const { party, on, line } = await week('Goodwill', true);
            const note = await books.credit(party, line, '30', '2026-05-12');
            await note.issue();
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await step(on, TOOLS, 'start', at(5));
            await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Nine days are 270.00, and 180.00 of the invoice still stands.
            (0, hire_corrections_js_1.says)(await on.generate(), AGAIN);
            strict_1.default.deepEqual((await cents(on)).sort(), ['21000', '9000']);
            const [, bill] = await ready.standing(on);
            await books.issue(bill, '2026-05-19', '90');
            await on.elapsed(21 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.doesNotMatch(await on.generate(), /was credited, so that time is charged again/u, 'a credit that is charged again already is said on a later bill');
            strict_1.default.deepEqual((await cents(on)).sort(), [
                '21000',
                '21000',
                '9000',
            ]);
        });
        const AGAIN_WORDS = /was credited, so that time is charged again/u;
        const roleOf = ({ local, tools } = HIRES) => `${local}_${tools.toLowerCase()}`;
        /** It really went out then: entered two days late, then put right. */
        const reallyOut = async (on, when, type) => {
            await step(on, roleOf(type), 'start', at(5));
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'handOver', when, roleOf(type))).press());
        };
        /** 210.00 issued, 30.00 of it credited, the hand-over taken back. */
        const goodwill = async (name, type) => {
            const one = await week(name, false, type);
            await (await books.credit(one.party, one.line, '30', '2026-05-12')).issue();
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(one.on, 'never', undefined, roleOf(type))).press());
            return one;
        };
        await t.test('a goodwill credit as large as the day that fell away: the draft of the next week says it all the same', async () => {
            const { on } = await goodwill('Out a day later');
            await reallyOut(on, '2026-05-05T10:00');
            await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Thirteen days are 390.00, and 180.00 of the invoice still stands.
            (0, hire_corrections_js_1.says)(await on.generate(), AGAIN);
            strict_1.default.deepEqual((await cents(on)).sort(), ['21000', '21000']);
        });
        await t.test('a goodwill credit given after the first new bill is said on the next one, and not after it', async () => {
            const { party, on, line } = await week('Goodwill later', false);
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await step(on, TOOLS, 'start', at(5));
            await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Nine days are 270.00, and the 210.00 stand.
            strict_1.default.doesNotMatch(await on.generate(), AGAIN_WORDS);
            const billOf = async (amount) => (await ready.standing(on)).filter((l) => l.cents === amount)[0];
            await books.issue(await billOf('6000'), '2026-05-18', '60');
            await (await books.credit(party, line, '30', '2026-05-18')).issue();
            await on.elapsed(21 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Sixteen days are 480.00, and 180.00 + 60.00 stand.
            (0, hire_corrections_js_1.says)(await on.generate(), AGAIN);
            await books.issue(await billOf('24000'), '2026-05-25', '240');
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.doesNotMatch(await on.generate(), AGAIN_WORDS, 'a goodwill credit that a bill took up is said again');
            strict_1.default.deepEqual((await cents(on)).sort(), [
                '21000',
                '21000',
                '24000',
                '6000',
            ]);
        });
        await t.test('really out three days earlier: the bill of 240.00 says the goodwill, the next bill does not, and voided it is said again', async () => {
            const { on } = await goodwill('Out earlier', EARLY);
            await reallyOut(on, '2026-05-01T10:00', EARLY);
            await on.elapsed(11 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            // Two weeks since day -3 are 420.00, and 180.00 still stands.
            (0, hire_corrections_js_1.says)(await on.generate(), AGAIN);
            const [bill] = (await ready.standing(on)).filter((line) => line.cents === '24000');
            strict_1.default.ok(bill, JSON.stringify(await cents(on)));
            await books.issue(bill, '2026-05-15', '240');
            await on.elapsed(18 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.doesNotMatch(await on.generate(), AGAIN_WORDS, 'a bill after the one that charged it again says it a second time');
            strict_1.default.deepEqual((await cents(on)).sort(), [
                '21000',
                '21000',
                '24000',
            ]);
            await books.voidInvoice(bill.invoice);
            (0, hire_corrections_js_1.says)(await on.generate(), AGAIN);
        });
        await t.test('taken back after its hours are over it is "no show" again: open to a late hand-over, and its dates stay', async () => {
            const on = await hire(HIRES, AGREED, 2);
            await on.out(null);
            await on.elapsed(3 * rate_hires_js_1.DAY);
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            const state = async () => (await pool.query(`SELECT f.state FROM platform.booking_commitments f
                     JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId])).rows[0].state;
            strict_1.default.equal(await state(), 'confirmed');
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Hand over Tools/u, 'the late hand-over is not offered');
            // The unit is asked for by somebody else, which settles the clock.
            const other = await hire(HIRES, '2026-05-10T10:00', 2);
            other.next.unit = on.booked[0];
            await on.elapsed(3 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await other.step('hold', {
                resourceId: on.booked[0],
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: '2026-05-10T10:00',
                    end: '2026-05-12T10:00',
                },
            });
            strict_1.default.equal(await state(), 'noShow');
            const later = await world
                .invoke(`${HIRES.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(HIRES.local, on.recordId))
                    .revision,
                patch: {
                    [`${NS}field.${HIRES.local}_ends_at`]: {
                        schemaVersion: 'northstar.date-time-value/v1',
                        civil: '2026-05-13T10:00',
                        zone: 'America/Edmonton',
                    },
                },
            })
                .then((r) => r.outcome, (error) => error.message);
            strict_1.default.match(later, /is also the end of this record's booking/u, 'the dates left the booking that may still go out');
            await step(on, TOOLS, 'start', at(1));
            await step(on, TOOLS, 'return', at(2));
            await on.elapsed(4 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), ['3000']);
        });
        await t.test('ten per cent off from day 8, then the return corrected by two days: 54.00 is the next bill, and nothing is too much or by hand', async () => {
            const role = 'custom_long_hires_mixers';
            const on = await mixer();
            await on.out(null);
            await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            await on.issue();
            await agreed((0, price_kind_js_1.confirm)(on, await (0, price_kind_js_1.percentOff)(on, '10')));
            await on.elapsed(10 * rate_hires_js_1.DAY);
            await step(on, role, 'return', at(10));
            await on.elapsed(10 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            // A week and 3 days at the new prices are 540.00, less 297.00.
            strict_1.default.deepEqual(await cents(on), ['33000', '24300']);
            await on.issue();
            await on.elapsed(13 * rate_hires_js_1.DAY);
            const correction = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-16T10:00', role);
            strict_1.default.doesNotMatch(correction.shown, /too much|by hand/u);
            (0, hire_corrections_js_1.says)(correction.shown, 'CAD 54.00');
            await (0, hire_corrections_js_1.done)(correction.press());
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /too much|by hand|give a credit/u, 'the one sum does not follow the price agreed half way');
            await on.generate();
            strict_1.default.deepEqual(await cents(on), ['33000', '24300', '5400']);
        });
        await t.test('handed over again after the prices went up: the invoice and the prices it was made at stay', async () => {
            const role = 'custom_long_hires_mixers';
            const on = await mixer();
            await on.out(null);
            await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            await on.issue();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            const other = await mixer();
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await agreed((0, price_kind_js_1.publish)(other, 'group', ['95.00', '400.00', '900.00']));
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never', undefined, role)).press());
            await step(on, role, 'start', at(6));
            await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            const [week1, ...more] = await cents(on);
            strict_1.default.equal(week1, '33000', 'an issued invoice changed');
            // Eight days since day 6 are a week and a day. They began at the
            // prices of the invoice and go on by them: 420.00 less 330.00.
            strict_1.default.deepEqual(more, ['9000']);
        });
        /** "Ready to check" and "Not prepared", as anybody reads them, and their
         * rows of one record. */
        const lists = (0, ready_to_check_js_1.readyToCheck)(app.baseUrl, 'custom_hire_invoice');
        const row = async (id) => [
            ...lists.rowsOf(await lists.list(), id),
            ...lists.rowsOf(await lists.list('left'), id),
        ].join(' | ');
        const told = async (id) => (0, rate_hires_js_1.words)(await row(id));
        const DRAFTED = 'is drafted, not issued yet';
        const mayReadCredits = async (yes) => {
            const { rowCount } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${yes ? 'NULL' : 'transaction_timestamp()'}
              WHERE permission_id=$1`, [`${NS}permission.custom_hire_credit_read`]);
            strict_1.default.ok(rowCount, 'no right to read credits was found');
        };
        const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
        try {
            const { scheduleId } = await p.setUp(await p.owner(), HIRES.local);
            await t.test('back earlier than was billed: the daily run bills nothing and names what a person has to credit, until it is given', async () => {
                const { party, on, line } = await week('Not settled', true);
                await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00')).press());
                await p.run(scheduleId);
                const [item] = await p.itemsOf(scheduleId, on.recordId);
                strict_1.default.equal(item?.state, 'failed', `a hire with something left to do is passed over as settled: ${JSON.stringify(item)}`);
                (0, hire_corrections_js_1.says)(item.reason ?? '', 'CAD 60.00');
                strict_1.default.match(item.reason, /give a credit/u);
                strict_1.default.deepEqual(await cents(on), ['21000']);
                (0, hire_corrections_js_1.says)(await told(on.recordId), 'give a credit for CAD 60.00');
                // Ann gives two thirds of it, then the rest.
                const credit = async (amount) => (await books.credit(party, line, amount, '2026-05-12')).issue();
                await credit('40');
                const part = await told(on.recordId);
                (0, hire_corrections_js_1.says)(part, 'give a credit for CAD 20.00');
                strict_1.default.doesNotMatch(part, /60\.00/u);
                await credit('20');
                strict_1.default.equal(await row(on.recordId), '', 'a credit that was given is asked for again');
                const due = await p.view((view) => p.work.due.read({
                    view,
                    companyId: agent_world_js_1.COMPANY,
                    day: '',
                    payload: { generateOperationId: (0, prepared_bills_js_1.generateOf)(HIRES.local) },
                    after: null,
                    limit: 25,
                }));
                strict_1.default.ok(!due.due.some((one) => one.recordId === on.recordId), 'whoever presses next is offered it again');
            });
            await t.test('a credit that is drafted is named and not asked for again, in part and in full, and a voided one is asked for again', async () => {
                const { party, on, line } = await week('Drafted', true);
                await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00')).press());
                await p.run(scheduleId);
                const part = await books.credit(party, line, '40', '2026-05-12');
                (0, hire_corrections_js_1.says)(await told(on.recordId), `A credit for CAD 40.00 ${DRAFTED}; give a credit for CAD 20.00 on`);
                const rest = await books.credit(party, line, '20', '2026-05-12');
                const both = await row(on.recordId);
                (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(both), 'Credits for CAD 60.00 are drafted, not issued');
                strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(both), /give a credit/u, 'a drafted credit is asked for a second time');
                for (const { id } of [part, rest])
                    strict_1.default.ok(both.includes(id), 'the drafted credit has no link');
                const record = await on.get();
                (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(record), 'Credits for CAD 60.00 are drafted');
                strict_1.default.ok(record.includes(rest.id), 'the record has no link');
                await mayReadCredits(false);
                try {
                    const unseen = await row(on.recordId);
                    (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(unseen), 'Credits for CAD 60.00 are drafted');
                    for (const { id } of [part, rest])
                        strict_1.default.ok(!unseen.includes(id), 'a hidden credit has a link');
                }
                finally {
                    await mayReadCredits(true);
                }
                await part.issue();
                (0, hire_corrections_js_1.says)(await told(on.recordId), `A credit for CAD 20.00 ${DRAFTED}.`);
                await rest.issue();
                strict_1.default.equal(await told(on.recordId), '');
                const voided = await world.invoke('custom_hire_credit_action_void', {
                    recordId: rest.id,
                    expectedRevision: (await world.read('custom_hire_credit', rest.id)).revision,
                    arguments: {},
                });
                strict_1.default.equal(voided.outcome, 'succeeded', JSON.stringify(voided));
                (0, hire_corrections_js_1.says)(await told(on.recordId), 'give a credit for CAD 20.00');
            });
            await t.test('a draft made by itself says beside its amount what was credited and is charged again', async () => {
                const { party, on, line } = await week('By itself', true);
                await (await books.credit(party, line, '30', '2026-05-12')).issue();
                await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
                await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
                await step(on, TOOLS, 'start', at(5));
                await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
                await p.run(scheduleId);
                strict_1.default.deepEqual((await cents(on)).sort(), ['21000', '9000']);
                const [, draft] = await ready.standing(on);
                (0, hire_corrections_js_1.says)(await told(draft.invoice), AGAIN);
            });
        }
        finally {
            await p.close();
        }
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, {
        onTestClock: true,
        credits: true,
        prepared: [HIRES.local],
    });
});
