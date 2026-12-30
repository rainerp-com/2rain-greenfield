"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-114 (estimate 528 s)
/**
 * HIRE-CORRECT-1, review round 1: whose charge an invoice was, and what of a
 * credit is owed again. Worked out by hand at 30.00 for each started day: 7 days
 * are 210.00, 5 days 150.00, 8 days 240.00 and one day 30.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const NS = 'northstar.app:';
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Day rate',
    units: ['day'],
    prices: ['30'],
    corrections: true,
};
const AGREED = '2026-05-04T10:00';
(0, node_test_1.default)('what was billed belongs to its booking, and what of a credit is owed again is said by the day', { timeout: 1_200_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('hire-corrections-owed', [HIRES], false, async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const form = (0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`);
        const priced = await first.post({
            ...form,
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        });
        strict_1.default.equal((await first.post((0, rate_hires_js_1.controls)(priced.html, 'confirmationGrant'))).status, 303, (0, rate_hires_js_1.words)(priced.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const { use } = (0, credit_ahead_world_js_1.usedOn)(books);
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const credit = async (party, line, amount, day = '2026-05-12') => (await books.credit(party, line, amount, day)).issue();
        /** Out for 7 days, back, and 210.00 issued on day 8. */
        const issued = async (name) => {
            const party = await customer(name);
            const on = await hire(HIRES, AGREED, 90, party);
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            strict_1.default.equal(line.cents, '21000');
            await books.issue(line, '2026-05-12', '210');
            return { party, on, line: line };
        };
        const takeBack = async (on) => {
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
        };
        /** A booking step by the record's own operation. */
        const step = async (on, verb, args) => {
            const result = await world.invoke(`custom_hires_tools_${verb}`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(HIRES.local, on.recordId))
                    .revision,
                arguments: args,
            });
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            const { bookingId, revision } = result.capabilityResult;
            return { bookingId, bookingRevision: revision };
        };
        /** The booking is called off, and the right unit is booked, goes out on
         * that day and is back 5 days later. */
        const bookedAgain = async (on, day = 9) => {
            const { rows } = await pool.query(`SELECT f.booking_id::text AS id,f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`, [on.recordId]);
            await step(on, 'cancel', {
                bookingId: rows[0].id,
                bookingRevision: rows[0].revision,
                reason: 'The wrong one',
            });
            const held = await step(on, 'hold', {
                resourceId: await on.unit(),
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: `2026-05-${String(4 + day).padStart(2, '0')}T10:00`,
                    end: '2026-06-13T10:00',
                },
            });
            const agreed = await step(on, 'confirm', held);
            await on.elapsed(day * rate_hires_js_1.DAY);
            const out = await step(on, 'start', { ...agreed, reason: null });
            await on.elapsed((day + 5) * rate_hires_js_1.DAY);
            await step(on, 'return', { ...out, reason: null });
        };
        /** An invoice a person makes: one line, issued. */
        const byHand = async (party, amount, text) => {
            const [invoice, line] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
            const field = (name) => `${NS}field.${hire_invoices_js_1.HIRE_INVOICE}_${name}`;
            await books.invoke(`${hire_invoices_js_1.HIRE_INVOICE}_create`, {
                recordId: invoice,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [field('currency')]: 'CAD' },
                relations: {
                    [`${NS}relation.${hire_invoices_js_1.HIRE_INVOICE}_customer`]: party,
                },
            });
            await books.invoke(`${hire_invoices_js_1.HIRE_INVOICE}_lines_create`, {
                recordId: line,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('lines_item')]: text,
                    [field('lines_amount')]: amount,
                    [field('lines_line_number')]: '1',
                },
                relations: {
                    [`${NS}relation.${hire_invoices_js_1.HIRE_INVOICE}_lines_parent`]: invoice,
                },
            });
            await books.issue({ invoice, line }, '2026-05-18', amount);
            return { invoice, line };
        };
        const markIn = (shown) => {
            const mark = /write “([0-9A-F]{8})”/u.exec(shown)?.[1];
            strict_1.default.ok(mark, `what is owed again is not said, with no mark for a bill by hand: ${shown}`);
            return mark;
        };
        const cents = async (on) => (await on.lines()).map((l) => l.cents).sort();
        await t.test('the credited charge of a booking that was called off takes nothing off the next one: 150.00 is drafted', async () => {
            const { on, party, line } = await issued('Booked again');
            await takeBack(on);
            await credit(party, line, '210');
            await bookedAgain(on);
            const shown = await on.generate();
            strict_1.default.doesNotMatch(shown, /Nothing new to charge|by hand/u);
            (0, hire_corrections_js_1.says)(shown, 'CAD 150.00');
            strict_1.default.deepEqual(await cents(on), ['15000', '21000']);
            (0, hire_corrections_js_1.says)(await on.prepare().then((p) => p.shown), 'Nothing new to');
        });
        await t.test('what of that charge is not credited yet is said beside the next one, and never taken off it', async () => {
            const { on, party, line } = await issued('Half credited');
            await takeBack(on);
            await credit(party, line, '60');
            await bookedAgain(on);
            (0, hire_corrections_js_1.says)(await on.generate(), 'CAD 150.00 is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD 150.00 on ');
            strict_1.default.deepEqual(await cents(on), ['15000', '21000']);
        });
        await t.test('credited before or after it is taken back, and out again on the same booking for 5 days: the next charge bills 150.00, once, and nothing is by hand', async () => {
            for (const first of ['credit', 'takeBack']) {
                const { on, party, line } = await issued(`Again, ${first} first`);
                if (first === 'credit')
                    await credit(party, line, '210');
                await takeBack(on);
                if (first !== 'credit')
                    await credit(party, line, '210');
                (0, hire_corrections_js_1.says)(await on.refused(), 'What was billed was credited.');
                await on.elapsed(9 * rate_hires_js_1.DAY);
                await on.move('start');
                await on.elapsed(10 * rate_hires_js_1.DAY);
                strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /by hand|CAD 210\.00 more/u);
                await on.elapsed(14 * rate_hires_js_1.DAY);
                await on.move('return');
                const shown = await on.generate();
                (0, hire_corrections_js_1.says)(shown, 'CAD 150.00');
                strict_1.default.doesNotMatch(shown, /by hand|Nothing new to charge/u);
                strict_1.default.deepEqual(await cents(on), ['15000', '21000'], first);
                const again = (await on.prepare()).shown;
                (0, hire_corrections_js_1.says)(again, 'Nothing new to charge.');
                strict_1.default.doesNotMatch(again, /by hand|give a credit/u);
            }
        });
        await t.test('out again while a credit stands: only what it costs by now is to be billed by hand, 30.00, and a day later 60.00', async () => {
            const { on, party, line } = await issued('Out by now');
            // Out from day 3: 4 days are 120.00.
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'handOver', '2026-05-07T10:00')).press());
            await credit(party, line, '90');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()), 'bill CAD 30.00 by hand');
            await on.elapsed(9 * rate_hires_js_1.DAY);
            (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()), 'bill CAD 60.00 by hand');
        });
        await t.test('credited, billed by hand, and credited again on the first invoice: 60.00 is owed the second time too', async () => {
            const { on, party, line } = await issued('To and fro');
            const fiveDays = '2026-05-09T10:00';
            const sevenDays = '2026-05-11T10:00';
            const move = async (when, ...said) => {
                const moved = await (0, hire_corrections_js_1.put)(on, 'back', when);
                (0, hire_corrections_js_1.says)(moved.shown, ...said);
                await (0, hire_corrections_js_1.done)(moved.press());
            };
            await move(fiveDays, 'give a credit for CAD 60.00 on ');
            await credit(party, line, '60');
            await move(sevenDays, 'bill CAD 60.00 by hand');
            const mark = markIn((await on.prepare()).shown);
            await byHand(party, '80', 'A broken window');
            (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()), 'bill CAD 60.00 by hand');
            await byHand(party, '40', `Two days (${mark.toLowerCase()})`);
            (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()), 'bill CAD 20.00 by hand');
            await byHand(party, '20', `The rest ${mark}`);
            (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'Nothing new to charge.');
            await move(fiveDays, 'give a credit for CAD 60.00 on ');
            await credit(party, line, '60');
            await move(sevenDays, 'bill CAD 60.00 by hand');
            const { shown } = await on.prepare();
            (0, hire_corrections_js_1.says)(shown, 'CAD 150.00 stands billed', 'bill CAD 60.00 by hand');
            strict_1.default.doesNotMatch(shown, /Nothing new to charge/u);
        });
        await t.test('a credit for another reason is counted, named by its number, and said to be left out', async () => {
            const { on, party, line } = await issued('Bad service');
            await credit(party, line, '50');
            // Nothing was corrected, so nothing is asked of it.
            strict_1.default.doesNotMatch((await on.prepare()).shown, /by hand/u);
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-10T10:00')).press());
            // 6 days are 180.00, and 160.00 stands.
            (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'CAD 50.00 of it was credited (HC-', 'bill CAD 20.00 by hand', 'If a credit was given for another reason, leave that much out.');
        });
        await t.test('billed by hand for a booking that was taken back and booked again: that it is to be credited is said until it is', async () => {
            const { on, party, line } = await issued('By hand, then again');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00')).press());
            await credit(party, line, '60');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-11T10:00')).press());
            const mark = markIn((await on.prepare()).shown);
            const own = await byHand(party, '60', `Two days ${mark}`);
            await takeBack(on);
            (0, hire_corrections_js_1.says)(await on.refused(), 'CAD 210.00 is billed: give a credit for CAD 210.00 on ');
            await credit(party, line, '150');
            await bookedAgain(on, 15);
            (0, hire_corrections_js_1.says)(await on.generate(), 'CAD 60.00 is billed for an earlier booking of this record whose hand-over was taken back: give a credit for CAD 60.00 on ');
            await credit(party, own, '60', '2026-05-18');
            strict_1.default.doesNotMatch((await on.prepare()).shown, /earlier booking of this record/u);
        });
        await t.test('a credit that names no line is named with its amount after a take-back and in the reminder, and the whole is not asked again beside it', async () => {
            const { on, party, line } = await issued('Goodwill');
            await use('custom_goodwill', party, line.invoice, '210');
            await takeBack(on);
            const named = /GW-\d+ CAD 210\.00 was used on HI-\S+ already and names no line\. If that was for this, nothing is left to credit;/u;
            const refused = await on.refused();
            (0, hire_corrections_js_1.says)(refused, 'It was never handed over. CAD 210.00 is billed:');
            strict_1.default.match(refused, named);
            strict_1.default.doesNotMatch(refused, /give a credit for CAD 210/u);
            // Out again, from day 9 to day 14: 150.00 on the same booking.
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await on.move('start');
            await on.elapsed(14 * rate_hires_js_1.DAY);
            await on.move('return');
            const again = (await on.prepare()).shown;
            (0, hire_corrections_js_1.says)(again, 'CAD 60.00 too much');
            strict_1.default.match(again, /GW-\d+ CAD 210\.00/u);
            strict_1.default.doesNotMatch(again, /give a credit for CAD 60/u);
            // Booked again: the reminder of the earlier booking names it too.
            const again2 = await issued('Goodwill, then again');
            await use('custom_goodwill', again2.party, again2.line.invoice, '50');
            await takeBack(again2.on);
            await bookedAgain(again2.on);
            const reminder = await again2.on.generate();
            (0, hire_corrections_js_1.says)(reminder, 'CAD 210.00 is billed for an earlier booking of this record whose hand-over was taken back: GW-', 'give a credit for the rest, CAD 160.00, on HI-');
            strict_1.default.deepEqual(await cents(again2.on), ['15000', '21000']);
            // A payment is no credit, and is not named as one.
            const paid = await issued('Paid');
            await use('custom_hire_payment', paid.party, paid.line.invoice, '210');
            await takeBack(paid.on);
            (0, hire_corrections_js_1.says)(await paid.on.refused(), 'CAD 210.00 is billed: give a credit for CAD 210.00 on HI-');
        });
        await t.test('issued, and the hand-over was before the record begins: one way out is said, and followed it bills 240.00', async () => {
            const { on, line } = await issued('Out a day before');
            const early = await (0, hire_corrections_js_1.put)(on, 'handOver', '2026-05-03T10:00');
            const way = 'Void those charges, change its start to 3 May, then generate charges again.';
            (0, hire_corrections_js_1.says)(early.shown, way);
            strict_1.default.doesNotMatch(early.shown, /Change its start/u);
            await (0, hire_corrections_js_1.done)(early.press());
            (0, hire_corrections_js_1.says)(await on.refused(), way);
            await books.voidInvoice(line.invoice);
            await on.startAt('2026-05-03T10:00');
            await on.generate();
            strict_1.default.deepEqual(await cents(on), ['21000', '24000']);
        });
        await t.test('an invoice that is paid in part: it stays as it is, and what is too much of it is said as before', async () => {
            const { on, party, line } = await issued('Paid in part');
            const type = 'custom_hire_payment';
            const id = (0, node_crypto_1.randomUUID)();
            const field = (name) => `${NS}field.${type}_${name}`;
            await books.invoke(`${type}_create`, {
                recordId: id,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('name')]: 'Bank transfer',
                    [field('currency')]: 'CAD',
                    [field('document_date')]: '2026-05-12',
                    [field('amount')]: '100',
                },
                relations: { [`${NS}relation.${type}_customer`]: party },
            });
            const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(pool, world, `${type}_action_issue`, id);
            await books.invoke(`${type}_action_issue`, {
                recordId: id,
                expectedRevision: await books.revision(type, id),
                arguments: { total: '100', postingDigest },
            });
            await books.invoke('custom_use_hire_payment_create', {
                recordId: id,
                expectedRevision: await books.revision(type, id),
                arguments: {
                    lines: [
                        {
                            applicationId: (0, node_crypto_1.randomUUID)(),
                            target: line.invoice,
                            amount: '100',
                        },
                    ],
                },
            });
            const invoice = () => world.read(hire_invoices_js_1.HIRE_INVOICE, line.invoice);
            const before = await invoice();
            const earlier = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00');
            (0, hire_corrections_js_1.says)(earlier.shown, 'That is CAD 60.00 too much: give a credit for CAD 60.00 on ');
            await (0, hire_corrections_js_1.done)(earlier.press());
            const after = await invoice();
            strict_1.default.deepEqual([after.revision, after.values], [before.revision, before.values]);
            await credit(party, line, '60');
            (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'Nothing new to charge.');
        });
        await t.test('a draft from before cannot be issued after a correction, and after a take-back the page says to archive it', async () => {
            const on = await hire(HIRES, AGREED, 90, await customer('Drafted'));
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00')).press());
            await strict_1.default.rejects(books.issue(line, '2026-05-12', '210'), /changed|again|stale/iu);
            await takeBack(on);
            const refused = await on.refused();
            (0, hire_corrections_js_1.says)(refused, 'It was never handed over, so there is nothing to charge.', 'still asks CAD 210.00 for it and can no longer be issued: archive that draft, its lines first.');
            await books.invoke(`${hire_invoices_js_1.HIRE_INVOICE}_lines_archive`, {
                recordId: line.line,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE + '_lines', line.line),
            });
            await books.invoke(`${hire_invoices_js_1.HIRE_INVOICE}_archive`, {
                recordId: line.invoice,
                expectedRevision: await books.revision(hire_invoices_js_1.HIRE_INVOICE, line.invoice),
            });
            strict_1.default.doesNotMatch(await on.refused(), /archive that draft/u);
        });
    }, { onTestClock: true, credits: true, payments: true });
});
