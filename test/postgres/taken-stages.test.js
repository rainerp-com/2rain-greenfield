"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-433 (estimate 178 s)
/**
 * BILL-TAKEN-1 with BILL-LINES-STAGE-1: an order billed by what its slips took
 * keeps the rules of the stages it is billed in. Orders of 10 at 5.00.
 *
 * | order     | slips, less back | on a draft | Cancel says is not billed     |
 * |-----------|------------------|------------|-------------------------------|
 * | not drafted | 7              |            | 35.00                         |
 * | drafted   | 7                | 7 for 35.00| nothing                       |
 * | came back | 7 less 2         | 7 for 35.00| 25.00: Issue refuses the line |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const bill_stages_js_1 = require("../../packages/runtime/src/bill-stages.js");
const bill_stage_words_js_1 = require("../../apps/web/src/bill-stage-words.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_billing_world_js_1 = require("../helpers/taken-billing-world.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('a cancelled order bills no slip, and every place says what is lost', async () => {
    await (0, taken_credit_world_js_1.withCreditedBills)('taken-stages', async (company) => {
        const { runtime, invoke, revision, refusal, shown } = company;
        const { press, partBack, billedSeven, take, order, ten, order: made, } = company;
        const move = async (recordId, action) => invoke(`${taken_billing_fixture_js_1.ORDER}_action_${action}`, {
            recordId,
            expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
        });
        const sold = async (name) => {
            const one = await order(name, [ten]);
            return { ...one, slip: await take(one, '7') };
        };
        /** What Cancel says before it is confirmed. */
        const cancelling = (recordId) => runtime.entry.run(manager, (view) => (0, bill_stage_words_js_1.moveBillStopWarning)(view, runtime.unbilledLines, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
            operationId: `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_cancel`,
            recordId,
            company: agent_world_js_1.COMPANY,
        }));
        const button = '“Bill what was taken”';
        const open = await sold('Order 1');
        strict_1.default.equal(await cancelling(open.id), `Not billed yet: CAD 35.00 before tax. After this ${button} bills nothing more for this record. Press ${button} first if something is still owed. You can still confirm.`, 'what slips took and nobody billed is not named before Cancel');
        const drafted = await sold('Order 2');
        const kept = (await press(drafted.id)).documentId;
        // BILLED-STANDS-1: it is billed, and has to be issued before the Cancel.
        const waits = String(await cancelling(drafted.id));
        strict_1.default.doesNotMatch(waits, /Not billed yet/u, 'goods on a draft are called not billed');
        strict_1.default.match(waits, /^CAD 35\.00 before tax is on a draft invoice/u);
        strict_1.default.match(waits, /Issue it first: after this it can never be issued\./u);
        const returned = await sold('Order 3');
        const stale = (await press(returned.id)).documentId;
        await partBack(returned.id, returned.slip, '2');
        strict_1.default.match(String(await cancelling(returned.id)), /^Not billed yet: CAD 25\.00 before tax\./u, 'a draft that Issue refuses counts as billed');
        const issued = await billedSeven('Order 4');
        strict_1.default.equal(await cancelling(issued.id), undefined);
        // After Cancel: nothing is drafted, and no line stays on a draft, by its
        // slip: Issue refuses each one.
        for (const one of [open, drafted, returned])
            await move(one.id, 'cancel');
        const stop = 'is Cancelled: nothing more is billed. To bill what is still owed, type an invoice for its customer by hand.';
        strict_1.default.equal(await refusal(press(open.id)), `Order 1 ${stop}`, 'a cancelled order was billed for its slips');
        // CANCELLED-ASKS-1: 7 of 10 are out and nobody billed them. The page asks
        // for no more goods and says both ways on; no button is said to bill them.
        const [out] = await runtime.entry.run(manager, (view) => company.positions(view, agent_world_js_1.COMPANY, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
            recordId: open.id,
        }));
        const said = (0, line_position_js_1.linePositionWords)(out);
        strict_1.default.deepEqual([said.rows[0].cells, said.columns.includes('Still to bill by button')], [['EA', '10', '7', '0', '0 (7 to put back)', '0'], false], 'a cancelled order is still owed goods, or a button is said to bill them');
        strict_1.default.equal(said.notes[0], 'This record is cancelled: nothing more is to be taken for it. What is still out is to be put back, or billed by hand if the customer keeps it.');
        const pressed = await press(returned.id).catch((error) => strict_1.default.fail(`goods that came back stay on a draft that Issue refuses: ${String(error)}`));
        strict_1.default.deepEqual([pressed.drafted, pressed.withdrawn, await shown(stale)], [0, 1, []], 'goods that came back stay on a draft that Issue refuses');
        strict_1.default.match(pressed.notes.join(' '), /Removed Seal kit on Order 3 from its open invoice\./u);
        // Issue names the press that belongs to the draft, not clocked time.
        const content = await runtime.entry.run(manager, (view) => runtime.unbilledLines.sources(view, agent_world_js_1.COMPANY, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`,
            recordId: kept,
        }));
        const own = await runtime.entry.run(manager, async (view) => (0, bill_stages_js_1.billButtonsOf)(view, `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`).map((b) => b.operationId));
        strict_1.default.deepEqual(content.records.map((r) => r.parts.map((p) => p.operationId)), [own], 'the lines on a draft were not traced to the button that made them');
        strict_1.default.equal((await press(drafted.id)).withdrawn, 1);
        strict_1.default.deepEqual((await shown(kept)).map(([, amount]) => Number(amount)), [], 'a line of a cancelled order stays on a draft that Issue refuses');
        // No button bills a cancelled order, so it does not keep its customer.
        const party = async (number) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId,
                values: {
                    [`${taken_billing_fixture_js_1.NS}field.party_number`]: number,
                    [`${taken_billing_fixture_js_1.NS}field.party_name`]: `Account ${number}`,
                    [`${taken_billing_fixture_js_1.NS}field.party_contact_summary`]: 'Terms',
                },
            });
            return recordId;
        };
        const [old, keep] = [await party('C-21'), await party('C-22')];
        const inTheWay = async () => {
            const seen = await runtime.entry.run(manager, (view) => runtime.recordMerges.preview(view, {
                entityId: `${taken_billing_fixture_js_1.NS}entity.party`,
                duplicateId: old,
                keepId: keep,
            }));
            strict_1.default.ok(seen.kind === 'preview', JSON.stringify(seen));
            return seen.blockers.flatMap((group) => group.shown.map((one) => one.recordId));
        };
        const theirs = async (name, end) => {
            const one = await made(name, [ten], old);
            await take(one, '7');
            await move(one.id, end);
            return one.id;
        };
        await theirs('Order 5', 'cancel');
        strict_1.default.deepEqual(await inTheWay(), [], 'slips of a cancelled order block its customer for ever');
        const closed = await theirs('Order 6', 'close');
        strict_1.default.deepEqual(await inTheWay(), [closed]);
    });
});
(0, node_test_1.default)('the stages the owner ticked hold for what was taken as well', async () => {
    const { authored } = (0, taken_billing_fixture_js_1.recorded)([], (0, taken_billing_fixture_js_1.takenOrderChange)({ ...taken_billing_fixture_js_1.takenInvoice, stages: ['Closed'] }));
    await (0, taken_billing_world_js_1.withTakenBilling)('taken-ticked', authored, async (company) => {
        const { order, ship, press, refusal, invoke, revision, ten } = company;
        const sold = await order('Order 1', [ten]);
        await ship(sold.id);
        strict_1.default.equal(await refusal(press(sold.id)), 'Order 1 is Open; bill it once it is Closed. Press “Close” first.', 'an order was billed in a stage its owner did not tick');
        await invoke(`${taken_billing_fixture_js_1.ORDER}_action_close`, {
            recordId: sold.id,
            expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, sold.id),
        });
        const { documentId } = await press(sold.id);
        strict_1.default.deepEqual((await company.shown(documentId)).map(([, a]) => Number(a)), [35]);
    });
});
