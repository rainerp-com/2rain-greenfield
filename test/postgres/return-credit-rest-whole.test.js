"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-487 (estimate 272 s)
/**
 * RETURN-CREDIT-1, review round 2: one order line on two invoices that each
 * bill 5 for 100.00, and 30.00 given on the older one without a quantity. It
 * was taken off the goods of the newest, so the older cannot give all of its
 * own: 5 come back on it for 100.00, and it has 70.00 left.
 *
 * | order      | older         | newest             | given | goods  |
 * |------------|---------------|--------------------|-------|--------|
 * | rest last  | 30, 5 for 70  | 5 for 70, then 30  |   200 | 200.00 |
 * | rest first | 30, 5 for 70  | 5 for 70, then 30  |   200 | 200.00 |
 *
 * Review round 3: two drafts are never open for one line when the first was
 * lowered. Two bills of 5 for 50.00, 10.00 given on the older one; 2 back are
 * 2 for 10.00 on the newest; the other 8 wait for that draft, or 90.00 would
 * be given for goods of 100.00 and nothing would say so.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
(0, node_test_1.default)('two whole invoices of a line: the rest of one is given on the other', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-9', '500');
        for (const restFirst of [false, true])
            await t.test(restFirst ? 'the rest given first' : 'the rest given last', async () => {
                const order = await w.order(`Whole ${String(restFirst)}`, [
                    kit,
                    '5',
                    '100',
                ]);
                const line = order.lines[0];
                const numbered = async (bill) => ({
                    ...bill,
                    number: (await b.header(staff_held_money_js_1.BILL, bill.id)).number,
                });
                const slip = await w.ship(order.id);
                const older = await numbered(await w.billed(order.id));
                const newest = await numbered(await w.billedAgain(order.id, older.id));
                const given = async (bill, amount) => (await b.issue(staff_held_money_js_1.CREDIT, await w.credit(bill, [[bill.lines[0], amount]]))).number;
                const credited = async (bill) => {
                    await w.done(w.draftCredit(order.id));
                    const [draft, ...more] = (await w.credits()).filter((c) => c.state === 'draft');
                    strict_1.default.ok(draft && !more.length);
                    strict_1.default.deepEqual([draft.invoice, draft.lines.map((l) => [l.quantity, l.amount])], [bill.id, [['5', '70']]]);
                    const { summary } = (await w.review(draft.id)).review;
                    await b.issue(staff_held_money_js_1.CREDIT, draft.id);
                    return summary;
                };
                const one = await given(older, '30');
                await w.back(order.id, slip, [[line, '5']], true);
                await credited(newest);
                const again = await w.ship(order.id);
                await w.back(order.id, again, [[line, '5']]);
                const cannot = `CAD 30.00 of these goods cannot be credited on ${older.number}, because ${one} took 30.00 there that was taken off for goods of ${newest.number}.`;
                const way = `${cannot} Credit CAD 30.00 on ${newest.number} without a quantity as well.`;
                const other = restFirst ? await given(newest, '30') : undefined;
                const shown = await w.preview(order.id);
                strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
                const said = shown.summary;
                const words = other
                    ? `${cannot} ${other} gave that back already: leave ${other} as it is.`
                    : way;
                strict_1.default.ok(said.includes(words), `the draft is too low and nobody is told: ${said}`);
                const review = await credited(older);
                strict_1.default.equal(review.includes(way), !restFirst, review);
                if (!restFirst)
                    await given(newest, '30');
                for (const bill of [older, newest])
                    strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, bill.id)).balance, '0');
                await w.refusedCredit(order.id, /nothing left to credit/u, 'credited again');
            });
        // Review round 5: 25.00 on the older one as a price reduction, then 6 of
        // 10 at 5.00 come back: 25.00 and the newest one's 25.00 are due.
        await t.test('a reduction of one bill, goods of both back', async () => {
            const order = await w.order('Both whole', [kit, '5', '25']);
            const line = order.lines[0];
            const slip = await w.ship(order.id);
            const older = await w.billed(order.id);
            const newest = await w.billedAgain(order.id, older.id);
            const numberOf = async (bill) => (await b.header(staff_held_money_js_1.BILL, bill.id)).number;
            const cut = await b.issue(staff_held_money_js_1.CREDIT, await w.credit(older, [[older.lines[0], '25']]));
            await w.back(order.id, slip, [[line, '5']], true);
            const again = await w.ship(order.id);
            await w.back(order.id, again, [[line, '1']]);
            const [of, on] = [await numberOf(older), await numberOf(newest)];
            const way = `${cut.number} took back 25.00 without saying how many. If it was for these goods, void it and give it again with the quantity 1 on ${of} and the quantity 5 on ${on}. If it was only a price reduction, credit the 5 on ${on} by quantity.`;
            const said = await b.page(staff_held_money_js_1.ORDER, order.id);
            strict_1.default.ok(said.includes(way), `the page advises to void a true price reduction: ${/took back.{0,300}/su.exec(said)?.[0] ?? said}`);
            const more = await w.credit(newest, [[newest.lines[0], '25']]);
            await w.changeCredit(more, { quantity: '5', amount: '25' });
            await b.issue(staff_held_money_js_1.CREDIT, more);
            for (const bill of [older, newest])
                strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, bill.id)).balance, '0');
        });
        await t.test('a lowered draft goes first', async () => {
            const order = await w.order('Two drafts', [kit, '5', '50']);
            const line = order.lines[0];
            const slip = await w.ship(order.id);
            const older = await w.billed(order.id);
            const newest = await w.billedAgain(order.id, older.id);
            const numberOf = async (bill) => (await b.header(staff_held_money_js_1.BILL, bill.id)).number;
            const drafts = async () => (await w.credits()).filter((c) => c.state === 'draft');
            await b.issue(staff_held_money_js_1.CREDIT, await w.credit(older, [[older.lines[0], '10']]));
            await w.back(order.id, slip, [[line, '2']], true);
            await w.done(w.draftCredit(order.id));
            const [first] = await drafts();
            strict_1.default.deepEqual([first.invoice, first.lines.map((l) => [l.quantity, l.amount])], [newest.id, [['2', '10']]]);
            await w.back(order.id, slip, [[line, '3']], true);
            const again = await w.ship(order.id);
            await w.back(order.id, again, [[line, '5']]);
            await w.refusedCredit(order.id, new RegExp(`${await numberOf(newest)} has an open draft credit already: “Goods back on Two drafts”\\. Issue or remove it first; no second one is made\\. Nothing is drafted\\.`, 'u'), 'a second draft beside one that was lowered');
            await b.issue(staff_held_money_js_1.CREDIT, first.id);
            await w.done(w.draftCredit(order.id));
            const both = await drafts();
            strict_1.default.deepEqual(both
                .map((c) => [
                c.invoice === newest.id,
                ...c.lines.map((l) => [l.quantity, l.amount]),
            ])
                .sort(), 
            // The older has 40.00 left for its 50.00: the newest gives the rest.
            [
                [false, ['5', '40']],
                [true, ['3', '40']],
            ]);
            // The older one first: the order of issue changes nothing.
            for (const one of both.sort((x) => (x.invoice === older.id ? -1 : 1)))
                await b.issue(staff_held_money_js_1.CREDIT, one.id);
            // 100.00 for 10 at 10.00.
            strict_1.default.deepEqual([
                (await b.header(staff_held_money_js_1.BILL, older.id)).balance,
                (await b.header(staff_held_money_js_1.BILL, newest.id)).balance,
            ], ['0', '0']);
            await w.refusedCredit(order.id, /nothing left to credit/u, 'again');
        });
    }, { drafts: true, initial: (0, return_credit_world_js_1.returnCreditInitial)() });
});
