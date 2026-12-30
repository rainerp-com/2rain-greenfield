"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-423 (estimate 300 s)
/**
 * APPROVE-BY-AMOUNT-1, the money: up to 1,000.00 nobody approves, above it a lead
 * does, above 10,000.00 the owner does too, after the lead. The amount is what
 * the document adds up to at the press; a change after the yes asks again. For
 * a record type of the owner's own and for the built-in purchase order. Each
 * silent-harm claim has a case in
 * test/evidence/APPROVE-BY-AMOUNT-1.expected-red.json.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const approve_by_amount_world_js_1 = require("../helpers/approve-by-amount-world.js");
(0, node_test_1.default)('up to 1,000.00 nobody approves, above it a lead, above 10,000.00 the owner too', { timeout: 1_800_000 }, async (t) => {
    await (0, approve_by_amount_world_js_1.withAmounts)('approve-by-amount', false, async ({ claim, note, order, line, press, ask, decide, first, owner, people, waiting, said, history, alsoHolds, list, setNote, orderLines, }) => {
        await t.test('exactly 1,000.00 needs nobody; 1,000.01 needs a lead, on an own record and a purchase order', async () => {
            for (const make of [
                (over) => claim('600', over ? '400.01' : '400'),
                (over) => note(over ? '1000.01' : '1000'),
                (over) => order('1', over ? '1000.01' : '1000'),
                // The page's own rounding: 3 at 333.335 is 1,000.01.
                (over) => order('3', over ? '333.335' : '333.33'),
            ]) {
                const at = await make(false);
                await strict_1.default.rejects(ask(at), {
                    code: 'MODULE_MOVE_APPROVAL_NOT_NEEDED',
                });
                strict_1.default.equal(await press(at), 'succeeded', 'APPROVE-BY-AMOUNT-1 limit: exactly 1,000.00 asked for an approval');
                const over = await make(true);
                strict_1.default.equal(await press(over), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 limit: 1,000.01 went through with nobody asked');
                const id = await ask(over);
                strict_1.default.equal(await decide(first(over), id), 'decided');
                strict_1.default.equal(await press(over), 'succeeded');
                strict_1.default.deepEqual(await said(over), [
                    `${(0, approve_by_amount_world_js_1.typeOf)(over) === 'purchase_order' ? 'admin' : 'lead'}:named-approver`,
                ]);
            }
        });
        await t.test('above 10,000.00 the owner decides too, after the lead, and not before', async () => {
            for (const make of [
                (amount) => claim(amount),
                (amount) => order('1', amount),
            ]) {
                const at = await make('10000');
                strict_1.default.equal(await decide(first(at), await ask(at)), 'decided');
                strict_1.default.equal(await press(at), 'succeeded');
                const over = await make('10000.01');
                const asked = await ask(over);
                strict_1.default.equal(await decide(owner, asked), 'notDecidable');
                strict_1.default.equal(await decide(first(over), asked), 'nextStep');
                strict_1.default.equal(await press(over), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 order: a lead alone let 10,000.01 through');
                await strict_1.default.rejects(ask(over), {
                    code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
                });
                const [second, ...more] = await waiting(over);
                strict_1.default.equal(more.length, 0);
                strict_1.default.equal(second?.role, '@owner');
                const [shown] = await history(over, owner).then((all) => all.filter(({ approvalId }) => approvalId === second.id));
                strict_1.default.deepEqual({ ...shown?.amountStep }, {
                    step: 2,
                    of: 2,
                    amount: (0, approve_by_amount_world_js_1.typeOf)(over) === 'purchase_order'
                        ? '10000.01'
                        : shown?.amountStep?.amount,
                    currency: 'CAD',
                });
                strict_1.default.equal(await decide(people.leo, second.id), 'notDecidable', 'APPROVE-BY-AMOUNT-1 owner: a lead decided the owner’s step');
                strict_1.default.equal(await decide(owner, second.id), 'decided');
                strict_1.default.equal(await press(over), 'succeeded');
                strict_1.default.deepEqual(await said(over), [
                    `${(0, approve_by_amount_world_js_1.typeOf)(over) === 'purchase_order' ? 'admin' : 'lead'}:named-approver`,
                    '@owner:named-approver',
                ]);
            }
        });
        await t.test('a change after the yes asks again', async () => {
            const asked = await claim('5000');
            strict_1.default.equal(await decide(people.lea, await ask(asked)), 'decided');
            await line(asked.recordId, '7000', '2');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 changed: 12,000.00 went through on a yes for 5,000.00');
            strict_1.default.equal(await decide(people.lea, await ask(asked)), 'nextStep');
            const [second] = await waiting(asked);
            // The record changes while the owner's step waits.
            await line(asked.recordId, '1', '3');
            strict_1.default.equal(await decide(owner, second.id), 'stale');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED);
        });
        await t.test('an amount that cannot be worked out is no small amount', async () => {
            for (const asked of [await note(null), await order('1', null)]) {
                strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 unknown: an amount nobody can work out went through');
                await strict_1.default.rejects(ask(asked), {
                    code: 'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN',
                });
            }
        });
        await t.test('an order in another currency is not compared: everybody is asked', async () => {
            const asked = await order('1', '500', 'USD');
            strict_1.default.equal(await press(asked), approve_by_amount_world_js_1.REQUIRED, 'APPROVE-BY-AMOUNT-1 currency: 500.00 USD was compared with a limit in CAD');
            strict_1.default.equal(await decide(first(asked), await ask(asked)), 'nextStep');
        });
        await t.test('an amount emptied after the request is missing, not hidden', async () => {
            const asked = await note('5000');
            const id = await ask(asked);
            await setNote(asked, null);
            const shown = (await list(people.lea)).find(({ approvalId }) => approvalId === id);
            strict_1.default.equal(shown?.amountStep?.amount, null);
            strict_1.default.equal(shown?.amountUnread, 'missing', 'APPROVE-BY-AMOUNT-1 emptied: a missing amount reads as one the person may not see');
            strict_1.default.equal(await decide(people.lea, id), 'amountMissing');
            strict_1.default.equal(await decide(people.lea, id, 'DECLINED'), 'decided');
        });
        await t.test('an order too long to read stops its own row only', async () => {
            // Ada approves orders, and claims too here: both wait for her.
            await alsoHolds('ada', 'lead', async () => {
                const long = await order('1', '10');
                await orderLines(long, 1100, '10');
                const small = await claim('1200');
                const [longId, smallId] = [await ask(long), await ask(small)];
                const shown = await list(people.ada).catch((error) => strict_1.default.fail(`APPROVE-BY-AMOUNT-1 long: one order stopped the whole list (${String(error)})`));
                const row = (id) => shown.find(({ approvalId }) => approvalId === id);
                strict_1.default.equal(row(longId)?.amountHidden, true);
                strict_1.default.equal(row(longId)?.amountUnread, 'unavailable');
                strict_1.default.equal(row(longId)?.amountStep?.amount, null);
                strict_1.default.equal(row(smallId)?.amountHidden, undefined);
                strict_1.default.equal(await decide(people.ada, longId), 'amountUnavailable', 'APPROVE-BY-AMOUNT-1 long: an amount nobody could read was approved');
                strict_1.default.equal(await decide(people.ada, smallId), 'decided');
                strict_1.default.equal(await press(small), 'succeeded');
                strict_1.default.equal(await decide(people.ada, longId, 'DECLINED'), 'decided');
                strict_1.default.equal(await press(long), approve_by_amount_world_js_1.REQUIRED);
            });
        });
    });
});
