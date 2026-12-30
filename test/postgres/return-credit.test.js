"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-380 (estimate 164 s)
/**
 * RETURN-CREDIT-1 on PostgreSQL: 7 are shipped and billed at 40.00 less 10%,
 * so 36.00 each and 252.00 for the line. 36.00 is credited by hand without saying how
 * many, 2 come back, then 1 more. Worked out here, not read from the code:
 *
 * | after                    | back | credited before | the draft says |
 * |--------------------------|------|-----------------|----------------|
 * | 2 back, 36.00 by hand    |    2 | 36.00, no count | 2 for 36.00    |
 * | 1 more back              |    3 | and 2 for 36.00 | 1 for 36.00    |
 * | nothing more             |    3 | 3, 108.00 in all | nothing       |
 *
 * The customer then owes 252.00 - 108.00 = 144.00, for the 4 they keep.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
(0, node_test_1.default)('billed goods that came back are credited once, for what they were billed at', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-1', '100');
        const order = await w.order('Order 1', [kit, '7', '252']);
        const [line] = order.lines;
        const slip = await w.ship(order.id);
        await w.refusedCredit(order.id, /nothing to credit/u, 'a credit was offered before anything came back');
        const invoice = await w.billed(order.id);
        const books = await b.net();
        await b.issue(staff_held_money_js_1.CREDIT, await w.credit(invoice, [[invoice.lines[0], '36']]));
        await w.back(order.id, slip, [[line, '2']]);
        // Read first: what Confirm makes, and what was credited before.
        const shown = await w.preview(order.id);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        if (shown?.kind !== 'preview')
            return;
        strict_1.default.match(shown.summary, /makes one draft credit note, for CB-0*1\./u);
        strict_1.default.match(shown.summary, /Nothing is issued, refunded or used\./u);
        strict_1.default.match(shown.summary, /CN-0*1 took back 36\.00 without saying how many\. If it was for these goods, void it and give it again with the quantity 2\. If it was only a price reduction, credit the 2 by quantity\./u);
        strict_1.default.deepEqual(shown.rows.map((row) => row.slice(1)), [['2 EA of Item KIT-1 came back', '2', 'CAD 36.00']]);
        await t.test('two people press at once: one draft', async () => {
            const answers = await Promise.allSettled([
                w.draftCredit(order.id),
                w.draftCredit(order.id),
            ]);
            strict_1.default.deepEqual(answers.map((a) => a.status).sort(), ['fulfilled', 'rejected'], 'two presses at once did not make one draft');
            const drafts = (await w.credits()).filter((c) => c.state === 'draft');
            strict_1.default.equal(drafts.length, 1, 'the same goods are on two drafts');
            strict_1.default.deepEqual(drafts[0].lines, [
                {
                    line: invoice.lines[0],
                    amount: '36',
                    quantity: '2',
                    words: '2 EA of Item KIT-1 came back',
                },
            ]);
            strict_1.default.equal(drafts[0].invoice, invoice.id);
            strict_1.default.deepEqual(await b.net(), {
                receivable: books.receivable - 3600,
                revenue: books.revenue + 3600,
            });
        });
        await w.refusedCredit(order.id, /CB-0*1 has an open draft credit already: “Goods back on Order 1”\. Issue or remove it first; no second one is made\./u, 'the open draft was not named');
        const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
        await b.issue(staff_held_money_js_1.CREDIT, draft.id);
        // One more comes back; a retry of the same press makes no second draft.
        await w.back(order.id, slip, [[line, '1']]);
        const key = (0, node_crypto_1.randomUUID)();
        // The page, the review and the press each hold one connection at a time.
        const page = {
            entityId: 'northstar.app:entity.custom_dispatch_orders',
            recordId: order.id,
        };
        const [offer] = await (0, pool_of_one_js_1.onPoolOfOne)('the page', () => w.offers(page));
        strict_1.default.equal(offer?.offered, true);
        await (0, pool_of_one_js_1.onPoolOfOne)('the review', () => w.preview(order.id));
        const made = await (0, pool_of_one_js_1.onPoolOfOne)('drafting a credit', () => w.done(w.draftCredit(order.id, key)));
        strict_1.default.match(w.notesOf(made), /Made a draft credit note for CB-0*1 \(CAD 36\.00\)\./u);
        await w.done(w.draftCredit(order.id, key));
        const again = (await w.credits()).filter((c) => c.state === 'draft');
        strict_1.default.equal(again.length, 1, 'a retry made a second draft');
        strict_1.default.deepEqual(again[0].lines.map((l) => [l.quantity, l.amount]), [['1', '36']]);
        await b.issue(staff_held_money_js_1.CREDIT, again[0].id);
        await w.refusedCredit(order.id, /There is nothing left to credit\./u, 'goods were credited a second time');
        // To a person without the button's own words.
        const unassisted = (await w.pageNotes(order.id)).join(' ');
        strict_1.default.match(unassisted, /Line 1 is on a bill, and goods of it came back\. A credit note takes back something of that bill already: read it before you credit more\./u, 'the page says that nothing was credited beside a live credit');
        // 252.00 billed, 108.00 credited: 4 stay with the customer at 36.00.
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '144');
        strict_1.default.deepEqual(await b.net(), { receivable: 14400, revenue: -14400 });
    }, { drafts: true, initial: (0, return_credit_world_js_1.returnCreditInitial)() });
});
