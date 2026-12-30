"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-805 (estimate 240 s)
/**
 * APPROVED-AMOUNT-1: an approved amount changes only after the approval is taken
 * back, whichever door the change comes through. Task 21 of the forty, made
 * smaller: an estimate without lines is approved at 980.00 by somebody whose
 * limit is 999.99; 1,020.00 needs the owner. Invented names and amounts. Each
 * silent-harm claim has a case in test/evidence/APPROVED-AMOUNT-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const approved_amount_design_js_1 = require("../helpers/approved-amount-design.js");
const approved_amount_world_js_1 = require("../helpers/approved-amount-world.js");
const APPROVE = `${approved_amount_design_js_1.EST}_action_approve`;
const REOPEN = `${approved_amount_design_js_1.EST}_action_reopen`;
const TAKE_BACK = 'Take the approval back to change the amount.';
(0, node_test_1.default)('an approved amount changes only after the approval is taken back', { timeout: 1_200_000 }, async (t) => {
    await (0, approved_amount_world_js_1.withApprovedAmounts)('approved-amount', async (company) => {
        const { make, at, edit, press, ask, decide, approve, waiting } = company;
        const { lea, owner, world } = company;
        const estimate = async (amount = '980') => {
            const id = await make(approved_amount_design_js_1.EST, { name: 'E', amount });
            await approve(APPROVE, approved_amount_design_js_1.EST, id);
            return id;
        };
        await t.test('page, assistant, import, the system itself: 980.00 stays, up or down; other fields stay open', async () => {
            const id = await estimate();
            for (const door of ['UI', 'AGENT', 'IMPORT', 'SYSTEM'])
                for (const amount of ['1020', '900', null])
                    strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount }, door), `${approved_amount_design_js_1.KEPT}: Approved at 980.00 by Lea Lead. ${TAKE_BACK} “Reopen” does that.`, `APPROVED-AMOUNT-1 ${door}: an approval of 980.00 stood on another amount`);
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.EST, id, 'amount')), 980);
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { words: 'Ring' }), 'succeeded');
            // The same amount, written again, is no change.
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '980' }), 'succeeded');
        });
        await t.test('taken back it is open again, 1,020.00 asks the owner, and stays one stage on', async () => {
            const id = await estimate();
            strict_1.default.equal(await press(REOPEN, approved_amount_design_js_1.EST, id), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '1020' }), 'succeeded');
            strict_1.default.match(await press(APPROVE, approved_amount_design_js_1.EST, id), /^MODULE_MOVE_APPROVAL_REQUIRED/u);
            const { revision } = await world.read(approved_amount_design_js_1.EST, id);
            const first = await ask(APPROVE, {
                recordId: id,
                expectedRevision: revision,
            });
            strict_1.default.equal(await decide(lea, first), 'nextStep');
            const second = await waiting(id);
            strict_1.default.equal(second.role, '@owner');
            strict_1.default.equal(await decide(owner, second.id), 'decided');
            strict_1.default.equal(await press(APPROVE, approved_amount_design_js_1.EST, id), 'succeeded');
            strict_1.default.equal(await press(`${approved_amount_design_js_1.EST}_action_send`, approved_amount_design_js_1.EST, id), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '1030' }), `${approved_amount_design_js_1.KEPT}: Approved at 1,020.00 by Lea Lead and Olive Owner. ${TAKE_BACK}`, 'APPROVED-AMOUNT-1 later stage: an approved amount changed one stage on');
        });
        await t.test('where nobody had to approve, an amount that needs somebody is refused', async () => {
            const id = await make(approved_amount_design_js_1.EST, { name: 'E', amount: '400' });
            strict_1.default.equal(await press(APPROVE, approved_amount_design_js_1.EST, id), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '500' }), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '1020' }), `${approved_amount_design_js_1.KEPT}: Nobody had to approve this at its amount. 1,020.00 needs an approval. ${TAKE_BACK} “Reopen” does that.`, 'APPROVED-AMOUNT-1 below the limit: 1,020.00 went past everybody');
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.EST, id, 'amount')), 500);
            // Approved once, taken back, and through again at an amount that
            // needs nobody: the old approval is not what it stands on.
            const again = await estimate();
            strict_1.default.equal(await press(REOPEN, approved_amount_design_js_1.EST, again), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, again, { amount: '300' }), 'succeeded');
            strict_1.default.equal(await press(APPROVE, approved_amount_design_js_1.EST, again), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, again, { amount: '310' }), 'succeeded');
            strict_1.default.match(await edit(approved_amount_design_js_1.EST, again, { amount: '980' }), /Nobody had to approve this/u, 'APPROVED-AMOUNT-1 again: an approval that was taken back still counted');
        });
        await t.test('a button that writes the amount', async () => {
            const id = await estimate();
            const send = `${approved_amount_design_js_1.EST}_action_send_at`;
            strict_1.default.match(await press(send, approved_amount_design_js_1.EST, id, { amount: '1020' }), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'), 'APPROVED-AMOUNT-1 button: a move wrote 1,020.00 over 980.00');
            strict_1.default.equal(await press(send, approved_amount_design_js_1.EST, id, { amount: '980' }), 'succeeded');
        });
        const rate = await make(approved_amount_design_js_1.RATE, { name: 'Shop', per_hour: '98' });
        const visit = async () => {
            const id = await make(approved_amount_design_js_1.VISIT, { name: 'V', hours: '10' }, { rate });
            await approve(`${approved_amount_design_js_1.VISIT}_action_approve`, approved_amount_design_js_1.VISIT, id);
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.VISIT, id, 'fee')), 980);
            return id;
        };
        await t.test('an amount worked out from another field', async () => {
            const id = await visit();
            strict_1.default.match(await edit(approved_amount_design_js_1.VISIT, id, { hours: '11' }), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'), 'APPROVED-AMOUNT-1 worked out: more hours moved an approved fee');
            strict_1.default.match(await press(`${approved_amount_design_js_1.VISIT}_action_send_at`, approved_amount_design_js_1.VISIT, id, { hours: '11' }), new RegExp(`^${approved_amount_design_js_1.KEPT}`, 'u'), 'APPROVED-AMOUNT-1 worked out: a move moved an approved fee');
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.VISIT, id, 'fee')), 980);
        });
        await t.test('another record changed: a note keeps 980.00; a linked step moves it on; taken back it is read again', async () => {
            const [id, sent] = [await visit(), await visit()];
            strict_1.default.equal(await edit(approved_amount_design_js_1.RATE, rate, { per_hour: '102' }), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.VISIT, id, { words: 'Gate 4' }), 'succeeded');
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.VISIT, id, 'fee')), 980, 'APPROVED-AMOUNT-1 linked: a note turned 980.00 into 1,020.00');
            const trip = await make(approved_amount_design_js_1.TRIP, { name: 'T' }, { visit: sent });
            strict_1.default.equal(await company.confirm(`${approved_amount_design_js_1.TRIP}_action_finish`, trip), 'succeeded');
            strict_1.default.match(await edit(approved_amount_design_js_1.VISIT, sent, { hours: '12' }), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 980\\.00`, 'u'), 'APPROVED-AMOUNT-1 linked step: moved on by a trip, the fee was open');
            strict_1.default.equal(await press(`${approved_amount_design_js_1.VISIT}_action_reopen`, approved_amount_design_js_1.VISIT, id), 'succeeded');
            strict_1.default.equal(await edit(approved_amount_design_js_1.VISIT, id, { words: 'Gate 5' }), 'succeeded');
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.VISIT, id, 'fee')), 1020);
            strict_1.default.equal(await edit(approved_amount_design_js_1.RATE, rate, { per_hour: '98' }), 'succeeded');
        });
        await t.test('changed before this version: it is shown, no order is made from it, and taken back it is asked again', async () => {
            const make_ = `${approved_amount_design_js_1.EST}_order_generate`;
            const good = await estimate();
            strict_1.default.equal(await press(make_, approved_amount_design_js_1.EST, good), 'succeeded');
            const id = await estimate();
            await company.before(approved_amount_design_js_1.EST, id, 'amount', '1020');
            const shown = (await company.history(approved_amount_design_js_1.EST, id)).findLast(({ status }) => status === 'CONSUMED');
            strict_1.default.equal(Number(shown?.amountStep?.amount), 980);
            strict_1.default.equal(Number(shown?.amountNow?.amount), 1020);
            strict_1.default.equal(await press(make_, approved_amount_design_js_1.EST, id), `${approved_amount_design_js_1.KEPT}: Approved at 980.00 by Lea Lead, now 1,020.00. Nothing was made from it. Take the approval back and ask for it again. “Reopen” does that.`, 'APPROVED-AMOUNT-1 next step: an order was made at 1,020.00 on an approval of 980.00');
            // Its other fields are open, and so is the way to what was approved.
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { words: 'Ring' }), 'succeeded');
            strict_1.default.match(await edit(approved_amount_design_js_1.EST, id, { amount: '1030' }), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 980\\.00`, 'u'), 'APPROVED-AMOUNT-1 before: an amount changed once was open for good');
            strict_1.default.equal(await edit(approved_amount_design_js_1.EST, id, { amount: '980' }), 'succeeded');
            strict_1.default.equal(await press(make_, approved_amount_design_js_1.EST, id), 'succeeded');
        });
    });
});
