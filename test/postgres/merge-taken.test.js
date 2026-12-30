"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-300 (estimate 117 s)
/**
 * MERGE-RECORDS-1 with BILL-TAKEN-1: a finished order that is billed by what
 * its slips took is not finished while a slip line has goods out that no
 * issued bill holds. A merge would leave that money on a customer nobody can
 * bill any more, without a word.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
(0, node_test_1.default)('goods taken and not billed keep a customer from being merged away', async () => {
    await (0, taken_credit_world_js_1.withCreditedBills)('merge-taken', async (company) => {
        const { runtime, invoke, order, press, issue, take, partBack, revision } = company;
        const party = async (number, name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await invoke('party_create', {
                recordId,
                values: {
                    [`${taken_billing_fixture_js_1.NS}field.party_number`]: number,
                    [`${taken_billing_fixture_js_1.NS}field.party_name`]: name,
                    [`${taken_billing_fixture_js_1.NS}field.party_contact_summary`]: 'Terms',
                },
            });
            return recordId;
        };
        const [old, kept] = [
            await party('C-11', 'Elm'),
            await party('C-12', 'Elm Ltd'),
        ];
        /** What stands in the way of the merge: type, record and why. */
        const inTheWay = async () => {
            const answer = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.recordMerges.preview(view, {
                entityId: `${taken_billing_fixture_js_1.NS}entity.party`,
                duplicateId: old,
                keepId: kept,
            }));
            strict_1.default.ok(answer.kind === 'preview', JSON.stringify(answer));
            return answer.blockers
                .flatMap((group) => group.shown.map((s) => [group.entityId, s.recordId]))
                .sort();
        };
        const taken = async (name) => {
            const sold = await order(name, [{ quantity: '7', price: '5', total: '35', perSlip: '7' }], old);
            return { ...sold, slip: await take(sold, '7') };
        };
        const close = async (recordId) => invoke(`${taken_billing_fixture_js_1.ORDER}_action_close`, {
            recordId,
            expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
        });
        // Everything came back before it was billed: nothing is owed for it.
        const returned = await taken('Order 1');
        await partBack(returned.id, returned.slip, '7');
        await close(returned.id);
        strict_1.default.deepEqual(await inTheWay(), []);
        const sold = await taken('Order 2');
        await close(sold.id);
        const waits = [`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`, sold.id];
        strict_1.default.deepEqual(await inTheWay(), [waits], '35.00 taken and not billed was taken for finished');
        // On a draft it is not billed yet; issued, only the open bill is named.
        const { documentId } = await press(sold.id);
        const bill = [`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}`, documentId];
        strict_1.default.deepEqual(await inTheWay(), [bill, waits].sort());
        await issue(documentId, '35');
        strict_1.default.deepEqual(await inTheWay(), [bill]);
    });
});
