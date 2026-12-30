"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-349 (estimate 332 s)
/**
 * RETURN-CREDIT-1, review round 1: money given back without saying for how many
 * goods. It is taken off a proposed credit once, for the whole order line, and
 * every way out a page names is followed here to its end: the customer is then
 * credited exactly what the goods that came back were billed at.
 *
 * | line            | back | without a quantity | drafts                    |
 * |-----------------|------|--------------------|---------------------------|
 * | 7 for 252.00    |    2 | 36.00              | 2 for 36.00 (72 less 36)  |
 * | the same        |    3 | 36.00, used        | 1 for 36.00               |
 * | 7 for 252.00    |    2 | 10.00              | 2 for 62.00               |
 * | 5 + 5 at 100.00 |    2 | 30.00 on the older | 2 for 10.00 on the newest |
 * | the same        |    7 | 60.00 on the older | 5 for 80.00 on the newest |
 * | the same        |    7 | 60.00 on the newest| 5 for 40.00, 2 for 40.00  |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const WAY_OUT = /without saying how many\. If it was for these goods/u;
(0, node_test_1.default)('money without a quantity is taken off once, and every way out works', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-5', '500');
        const only = async (invoice) => {
            const [one, ...more] = (await w.credits()).filter((c) => c.state === 'draft' && c.invoice === invoice);
            strict_1.default.ok(one && !more.length, 'expected one draft credit');
            return one;
        };
        const says = async (invoice) => (await only(invoice)).lines.map((l) => [l.quantity, l.amount]);
        const sold = async (name, quantity, amount) => {
            const order = await w.order(name, [kit, quantity, amount]);
            const slip = await w.ship(order.id);
            const invoice = await w.billed(order.id);
            return { ...order, line: order.lines[0], slip, invoice };
        };
        /** A credit a person types on an invoice, issued; what it was used by. */
        const given = async (invoice, amount, quantity = null) => {
            const id = await w.credit(invoice, [[invoice.lines[0], amount]]);
            if (quantity !== null)
                await w.changeCredit(id, { quantity, amount });
            return issued(id);
        };
        const issued = async (id) => {
            const before = (await b.applied(staff_held_money_js_1.CREDIT_LINE)).map((u) => u.id);
            const { number } = await b.issue(staff_held_money_js_1.CREDIT, id);
            return { id, number: number, before };
        };
        const uses = new Map();
        const use = async (one) => {
            const now = (await b.applied(staff_held_money_js_1.CREDIT_LINE)).map((u) => u.id);
            const own = now.filter((id) => !one.before.includes(id));
            uses.set(one.id, own[0]);
            return one;
        };
        /** Everything else that is used now, so that `release` finds this one. */
        const others = async (one) => (await b.applied(staff_held_money_js_1.CREDIT_LINE))
            .map((u) => u.id)
            .filter((id) => id !== uses.get(one.id));
        const takenBack = async (one) => {
            await w.release(one.id, await others(one));
            await w.voided(staff_held_money_js_1.CREDIT, one.id);
        };
        const page = async (order) => {
            const [offer] = await w.offers({
                entityId: `northstar.app:entity.${staff_held_money_js_1.ORDER}`,
                recordId: order,
            });
            strict_1.default.ok(offer, 'the page says nothing');
            return offer.notes.join('\n');
        };
        const summary = async (order) => {
            const shown = await w.preview(order);
            strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
            return shown.summary;
        };
        const owed = async (invoice) => (await b.header(staff_held_money_js_1.BILL, invoice)).balance;
        await t.test('used once: the way out is not said again', async () => {
            const s = await sold('Used', '7', '252');
            const first = await use(await given(s.invoice, '36'));
            await w.back(s.id, s.slip, [[s.line, '2']]);
            const before = await summary(s.id);
            strict_1.default.match(before, WAY_OUT);
            strict_1.default.ok(before.includes(`CAD 36.00 of ${first.number} is taken off the draft. Either void ${first.number} first, or issue the draft and leave ${first.number} as it is.`), `the review does not name what lowered the draft: ${before}`);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '36']]);
            const second = await use(await issued((await only(s.invoice.id)).id));
            const used = `${second.number} was lowered by 36.00 because ${first.number} had already given that back.`;
            await w.back(s.id, s.slip, [[s.line, '1']]);
            for (const [where, said] of [
                ['page', await page(s.id)],
                ['review', await summary(s.id)],
            ]) {
                strict_1.default.doesNotMatch(said, WAY_OUT, `the ${where} sends a person to a credit that was used already`);
                strict_1.default.ok(said.includes(used), `not named on the ${where}: ${said}`);
            }
            // What the person would have done: refused, with the way that works.
            await w.release(first.id, await others(first));
            await strict_1.default.rejects(w.voided(staff_held_money_js_1.CREDIT, first.id), new RegExp(`${second.number} was lowered by 36\\.00 because ${first.number} had already given that back\\. Void ${second.number} first, then ${first.number}, and then draft the credit again\\.`, 'u'), 'a credit was voided while another one was lowered by it');
            // That way, to its end: 3 back are 108.00, and 108.00 is credited.
            await takenBack(second);
            await w.voided(staff_held_money_js_1.CREDIT, first.id);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['3', '108']]);
            await issued((await only(s.invoice.id)).id);
            strict_1.default.equal(await owed(s.invoice.id), '144');
        });
        await t.test('an open draft that was lowered holds it too', async () => {
            const s = await sold('Drafted', '7', '252');
            const first = await use(await given(s.invoice, '10'));
            await w.back(s.id, s.slip, [[s.line, '2']]);
            strict_1.default.ok((await summary(s.id)).includes(`CAD 10.00 of ${first.number} is taken off the draft.`), 'a small amount lowers the draft without a word');
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '62']]);
            const draft = await only(s.invoice.id);
            const shown = (await w.review(draft.id)).review.summary;
            strict_1.default.ok(shown.includes(`This credit was lowered by 10.00 because ${first.number} had already given that back.`), `the review of a lowered draft does not say why: ${shown}`);
            await w.release(first.id, await others(first));
            await strict_1.default.rejects(w.voided(staff_held_money_js_1.CREDIT, first.id), /The open draft “Goods back on Drafted” was lowered by 10\.00 .* Remove that draft first, then void CN-0*\d+, and then draft the credit again\./u);
            await w.discard(draft);
            await w.voided(staff_held_money_js_1.CREDIT, first.id);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '72']]);
        });
        await t.test('issued as drafted, the sum is right as well', async () => {
            const s = await sold('Left', '7', '252');
            await given(s.invoice, '10');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.done(w.draftCredit(s.id));
            await issued((await only(s.invoice.id)).id);
            // 252.00 - 72.00
            strict_1.default.equal(await owed(s.invoice.id), '180');
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });
        await t.test('credited for less than billed: it is said', async () => {
            const s = await sold('Less', '7', '252');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await given(s.invoice, '36', '2');
            const said = await w.refusedCredit(s.id, /nothing left to credit/u, 'goods on a credit were credited again');
            strict_1.default.match(said, /Line 1: 2 are credited for CAD 36\.00; they were billed at CAD 72\.00\./u, 'the page says only that nothing is left');
        });
        /** One line on two invoices of 5 for 100.00; `back` of it came back. */
        const twice = async (name, back) => {
            const s = await sold(name, '5', '100');
            await w.back(s.id, s.slip, [[s.line, '5']], true);
            const newest = await w.billedAgain(s.id, s.invoice.id);
            const slip = await w.ship(s.id);
            await w.back(s.id, slip, [[s.line, back]]);
            return { ...s, newest, slip };
        };
        await t.test('on the older invoice, for goods of the newest', async () => {
            const s = await sold('Older', '5', '100');
            const newest = await w.billedAgain(s.id, s.invoice.id);
            const first = await given(s.invoice, '30');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            const said = await summary(s.id);
            strict_1.default.ok(said.includes(`CAD 30.00 of ${first.number} is taken off the draft.`), `the credit on the other invoice is not named: ${said}`);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(newest.id), [['2', '10']], 'an amount on another invoice of the line was given again');
            // 30.00 and 10.00 for goods of 40.00.
            await issued((await only(newest.id)).id);
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });
        await t.test('half used on each invoice', async () => {
            const s = await twice('Half', '2');
            const first = await use(await given(s.invoice, '60'));
            // 140.00 for the 7, less 60.00: 40.00 on its own invoice, 20.00 on
            // the newest.
            const said = await summary(s.id);
            strict_1.default.ok(said.includes(`CAD 60.00 of ${first.number}`), said);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.newest.id), [['5', '80']], 'an amount on one invoice was forgotten on the other');
            await issued((await only(s.newest.id)).id);
            // 60.00 + 80.00 for goods of 140.00: nothing more is proposed.
            await strict_1.default.rejects(w.draftCredit(s.id), /Nothing is drafted/u);
        });
        await t.test('on the newest invoice: taken off there', async () => {
            const s = await twice('Newest', '2');
            await given(s.newest, '60');
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual([await says(s.newest.id), await says(s.invoice.id)], [[['5', '40']], [['2', '40']]]);
        });
        await t.test('two reviewed drafts, then both confirmed', async () => {
            // A draft for the older invoice is removed; the newest invoice gets
            // one for the same 2 goods; the first is put back. Each review is
            // right when it is read, because the other is only a draft.
            const s = await sold('Both', '5', '100');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.done(w.draftCredit(s.id));
            const first = await only(s.invoice.id);
            await w.discard(first);
            const newest = await w.billedAgain(s.id, s.invoice.id);
            await w.done(w.draftCredit(s.id));
            const second = await only(newest.id);
            await w.restore(first);
            const [one, two] = [
                await w.review(first.id),
                await w.review(second.id),
            ];
            await w.confirm(one);
            const books = await b.ledger();
            await strict_1.default.rejects(w.confirm(two), /This draft says that 2 of a line came back, and only 0 came back and are not on another credit note\./u, 'the same goods were credited on both invoices');
            strict_1.default.deepEqual(await b.ledger(), books);
        });
        await t.test('a person credits goods the customer keeps', async () => {
            const s = await sold('Kept', '7', '252');
            const typed = await w.credit(s.invoice, [[s.invoice.lines[0], '72']]);
            await w.changeCredit(typed, { quantity: '2', amount: '72' });
            strict_1.default.match((await w.review(typed)).review.summary, /This credit takes back 2 of a line, and 2 of them are still with the customer\. If they come back later, nothing more is credited for them\./u);
            await issued(typed);
            // When they come back they are credited already.
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.refusedCredit(s.id, /2 of 2 that came back are on a credit note already\. There is nothing left to credit\./u, 'goods credited before they came back were credited again');
            // Never more than was billed, and never a quantity below zero.
            const more = await w.credit(s.invoice, [[s.invoice.lines[0], '10']]);
            await w.changeCredit(more, { quantity: '6', amount: '10' });
            await w.refusedAs(more, /This credit takes back 6 of a line, and only 5 of it are billed and not credited yet\./u, 'more goods were credited than were billed');
            await w.changeCredit(more, { quantity: '-1', amount: '10' });
            await w.refusedAs(more, /cannot be below zero/u, 'a quantity below zero');
            // Zero is neither goods nor an amount; billed by slip it is refused too.
            await w.changeCredit(more, { quantity: '0', amount: '10' });
            await w.refusedAs(more, /cannot be below zero, or zero/u, 'zero goods');
        });
    }, { drafts: true, initial: (0, return_credit_world_js_1.returnCreditInitial)() });
});
