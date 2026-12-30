"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-402 (estimate 172 s)
/**
 * RETURN-CREDIT-1: what is not credited, and why, in the words a person reads:
 * goods never billed, sent out again, on a line that changed since, on another
 * company's invoice, or for a person who may not read the bill.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const ns = 'northstar.app:';
(0, node_test_1.default)('what is not credited is said, and nothing is guessed', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const kit = await w.item('KIT-3', '500');
        /** Shipped, billed and issued: one line of `quantity` for `amount`. */
        const sold = async (name, quantity, amount) => {
            const order = await w.order(name, [kit, quantity, amount]);
            const slip = await w.ship(order.id);
            const invoice = await w.billed(order.id);
            return { ...order, line: order.lines[0], slip, invoice };
        };
        await t.test('nothing billed, or only drafted: no credit', async () => {
            const order = await w.order('Unbilled', [kit, '3', '30']);
            const slip = await w.ship(order.id);
            await w.back(order.id, slip, [[order.lines[0], '1']]);
            await w.refusedCredit(order.id, /Line 1: nothing was billed for 1 that came back, so there is nothing to credit for it\./u, 'goods that were never billed were credited');
            await w.billed(order.id, false);
            await w.refusedCredit(order.id, /Line 1: 1 that came back is on an invoice that is still a draft\./u, 'a draft invoice was credited');
        });
        await t.test('goods that go out again stay on the bill they were on', async () => {
            const s = await sold('Again', '7', '252');
            await w.back(s.id, s.slip, [[s.line, '1']], true);
            const shown = await w.preview(s.id);
            strict_1.default.match(shown.summary, /Sending them again bills nothing by itself: the line stays billed\. To charge for them, add a new line\./u);
            await w.ship(s.id);
            // The customer has all 7 again, and all 7 are billed.
            await w.refusedCredit(s.id, /Line 1: 1 that came back was sent again and is with the customer on the same bill, so it is not credited\./u, 'goods the customer has were credited');
            // And it is true that nothing bills them again by itself.
            await strict_1.default.rejects(w.billed(s.id, false), /Nothing new to bill/u);
        });
        await t.test('a line changed after it was billed is left to a person', async () => {
            const s = await sold('Changed', '4', '100');
            await w.back(s.id, s.slip, [[s.line, '1']]);
            // Fixture state: this design freezes the lines of an open order;
            // another may let them change.
            await w.tamper(`UPDATE ${w.table(`${ns}entity.${return_credit_world_js_1.LINES}`)}
                SET ${w.column(`${return_credit_world_js_1.LINES}_requested`)}=9, revision=revision+1
              WHERE record_id=$1`, [s.line]);
            await w.refusedCredit(s.id, /Line 1 was changed after CB-0*\d+ billed it, so how many were billed is not known\. Nothing is drafted for it: enter its credit by hand\./u, 'a price per unit was guessed');
        });
        await t.test('an invoice of another company is not credited', async () => {
            const s = await sold('Across', '2', '50');
            await w.back(s.id, s.slip, [[s.line, '1']]);
            // Fixture state: the invoice and its line now belong to another.
            for (const [table, column] of [
                [staff_held_money_js_1.BILL, 'record_id'],
                [staff_held_money_js_1.BILL + '_lines', w.link(staff_held_money_js_1.BILL + '_lines_parent')],
            ])
                await w.tamper(`UPDATE ${w.table(`${ns}entity.${table}`)} SET legal_entity_id=$1 WHERE ${column}=$2`, [(0, node_crypto_1.randomUUID)(), s.invoice.id]);
            await w.refusedCredit(s.id, /nothing was billed for 1 that came back/u, "another company's invoice was credited");
        });
        await t.test('without the right to the invoice: no figure and no draft', async () => {
            const s = await sold('Withheld', '2', '50');
            await w.back(s.id, s.slip, [[s.line, '1']]);
            const order = { entityId: `${ns}entity.${staff_held_money_js_1.ORDER}`, recordId: s.id };
            const [offer] = await w.offers(order);
            strict_1.default.deepEqual([offer?.offered, offer?.recordId], [true, s.id]);
            await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, `${ns}permission.${staff_held_money_js_1.BILL}_lines_read`);
            strict_1.default.deepEqual(await w.offers(order), [], 'the page tells a person without the right about the bill');
            const said = await w.refusedCredit(s.id, /You need the right to read the invoice and its amounts to draft a credit\./u, 'a person without the right was offered a credit');
            strict_1.default.doesNotMatch(said, /CB-|CAD|\d/u, 'the refusal tells a figure');
        });
    }, { drafts: true, initial: (0, return_credit_world_js_1.returnCreditInitial)() });
});
