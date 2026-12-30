"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-375 (estimate 161 s)
/**
 * RETURN-CREDIT-1 with BILL-TAKEN-1: an order of 10 at 5.00 each that is billed
 * by what each slip took. What came back belongs to the bill of ITS slip.
 *
 * | slip 1 on CB-1 | slip 2      | came back      | the draft says     |
 * |----------------|-------------|----------------|--------------------|
 * | 7 for 35.00    | 3 for 15.00 | 2 of slip 1    | 2 for 10.00 on CB-1 |
 * | 7 for 35.00    | 3, no bill  | 2 of slip 1    | 2 for 10.00 on CB-1 |
 * | 7 for 35.00    | the 2 again | 2 of slip 1    | 2 for 10.00 on CB-1 |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const initial = () => (0, return_credit_world_js_1.returnCreditInitial)({
    columns: [
        { label: 'Charge', format: 'money' },
        { label: 'Unit price', format: 'money' },
    ],
    invoice: {
        label: 'Customer bill',
        amountLabel: 'Charge',
        priceLabel: 'Unit price',
        prefix: 'CB',
    },
});
(0, node_test_1.default)('what came back is credited on the bill of its own slip', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-7', '500');
        /** 10 ordered at 5.00; 7 left on the first slip and were billed. */
        const sold = async (name) => {
            const order = await w.order(name, [
                kit,
                '10',
                { charge: '50', unit_price: '5' },
            ]);
            const line = order.lines[0];
            const take = (quantity) => w.ship(order.id, { quantities: [{ lineId: line, quantity }] });
            const slip = await take('7');
            return { ...order, line, take, slip, bill: await w.billed(order.id) };
        };
        const only = async (invoice) => {
            const drafts = (await w.credits()).filter((c) => c.state === 'draft');
            strict_1.default.deepEqual(drafts.map((c) => c.invoice), [invoice], 'the credit is on the bill of another slip');
            return drafts[0];
        };
        const says = async (invoice) => (await only(invoice)).lines.map((l) => [l.quantity, l.amount, l.words]);
        const two = [['2', '10', '2 EA of Item KIT-7 came back']];
        const summary = async (order) => {
            const shown = await w.preview(order);
            strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
            return shown.summary;
        };
        const owed = async (invoice) => (await b.header(staff_held_money_js_1.BILL, invoice)).balance;
        await t.test('two bills: the one whose goods came back', async () => {
            const s = await sold('Two slips');
            await s.take('3');
            const second = await w.billed(s.id);
            strict_1.default.deepEqual([await owed(s.bill.id), await owed(second.id)], ['35', '15']);
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.bill.id), two);
            const draft = await only(s.bill.id);
            strict_1.default.match((await w.review(draft.id)).review.summary, /takes back 2 of 7 billed/u);
            await b.issue(staff_held_money_js_1.CREDIT, draft.id);
            strict_1.default.deepEqual([await owed(s.bill.id), await owed(second.id)], ['25', '15']);
            strict_1.default.doesNotMatch((await w.pageNotes(s.id)).join(' '), /[Nn]othing (?:was|is) credited/u, 'the page says that nothing was credited beside a credit');
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });
        await t.test('more is out than was billed', async () => {
            const s = await sold('One bill');
            await s.take('3');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            const said = await summary(s.id);
            strict_1.default.doesNotMatch(said, /on the same bill/u, said);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.bill.id), two);
            await b.issue(staff_held_money_js_1.CREDIT, (await only(s.bill.id)).id);
            // Only now the other 3 are billed.
            strict_1.default.equal(await owed((await w.billed(s.id)).id), '15');
        });
        await t.test('goods sent again are billed by their own slip', async () => {
            const s = await sold('Again');
            await w.back(s.id, s.slip, [[s.line, '2']], true);
            await s.take('2');
            const said = await summary(s.id);
            strict_1.default.match(said, /They leave on a new slip, and that slip is billed for them by the billing button\./u);
            strict_1.default.doesNotMatch(said, /bills nothing by itself/u);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.bill.id), two, 'goods that left again on another slip were not credited');
            await b.issue(staff_held_money_js_1.CREDIT, (await only(s.bill.id)).id);
            // 7 with the customer: 25.00 left of the first bill, 10.00 new.
            strict_1.default.equal(await owed((await w.billed(s.id)).id), '10');
            strict_1.default.equal(await owed(s.bill.id), '25');
        });
        await t.test('an amount that was used is not asked for again', async () => {
            const s = await sold('Used up');
            const { number } = await b.issue(staff_held_money_js_1.CREDIT, await w.credit(s.bill, [[s.bill.lines[0], '4']]));
            await w.back(s.id, s.slip, [[s.line, '2']]);
            const way = `${number} took back 4.00 without saying how many. If it was for these goods`;
            strict_1.default.ok((await w.pageNotes(s.id)).join(' ').includes(way));
            strict_1.default.ok((await summary(s.id)).includes(way));
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual((await only(s.bill.id)).lines.map((l) => [l.quantity, l.amount]), [['2', '6']]);
            await b.issue(staff_held_money_js_1.CREDIT, (await only(s.bill.id)).id);
            await w.back(s.id, s.slip, [[s.line, '1']]);
            await strict_1.default.rejects(w.billed(s.id, false), (error) => {
                strict_1.default.ok(!error.message.includes(way), error.message);
                strict_1.default.match(error.message, /Credit 1 more of it by quantity/u);
                return true;
            });
            const page = (await w.pageNotes(s.id)).join(' ');
            strict_1.default.ok(!page.includes(way), `the page sends a person to a credit that was used already: ${page}`);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual((await only(s.bill.id)).lines.map((l) => [l.quantity, l.amount]), [['1', '5']]);
            await b.issue(staff_held_money_js_1.CREDIT, (await only(s.bill.id)).id);
            // 35.00 - 4.00 - 6.00 - 5.00: 4 with the customer at 5.00.
            strict_1.default.equal(await owed(s.bill.id), '20');
        });
        await t.test('goods the customer keeps are credited by hand', async () => {
            const s = await sold('Kept');
            await s.take('3');
            const typed = await w.credit(s.bill, [[s.bill.lines[0], '10']]);
            await w.changeCredit(typed, { quantity: '2', amount: '10' });
            strict_1.default.match((await w.review(typed)).review.summary, /takes back 2 of a line, and 2 of them are still with the customer/u);
            await b.issue(staff_held_money_js_1.CREDIT, typed);
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.refusedCredit(s.id, /nothing left to credit/u, 'credited twice');
        });
        await t.test('a draft put back is asked by its slip at Issue', async () => {
            const s = await sold('Slip drafts');
            await s.take('3');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.done(w.draftCredit(s.id));
            const first = await only(s.bill.id);
            await w.discard(first);
            await w.done(w.draftCredit(s.id));
            const second = await only(s.bill.id);
            await w.restore(first);
            await b.issue(staff_held_money_js_1.CREDIT, first.id);
            await w.refusedAs(second.id, /This draft says that 2 of a line came back, and only 0 came back/u, 'the same goods were credited by two drafts');
        });
    }, { drafts: true, initial: initial() });
});
