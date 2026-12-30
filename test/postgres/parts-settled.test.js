"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-339 (estimate 133 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: an order is not closed while something its slips
 * took is on no issued invoice, and whoever cancels it reads what is still
 * out; each with the quantity and its value to the cent. A draft does not
 * count, a void or a credited quantity counts again, and goods put back are
 * asked for no more.
 *
 * Orders and kits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const document_generation_js_1 = require("../../packages/customization/src/document-generation.js");
const record_fact_js_1 = require("../../packages/canonical-model/src/record-fact.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const parts_out_js_1 = require("../../packages/postgres-provider/src/parts-out.js");
const record_facts_js_1 = require("../../packages/postgres-provider/src/record-facts.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const rule = (action, kind, otherwise) => ({
    kind: 'guardMove',
    entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
    action,
    requires: { kind },
    otherwise,
});
/** An order may have an agreed price beside its parts, billed in shares. */
const agreedList = {
    kind: 'addLineTable',
    entity: `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`,
    label: 'Agreed price',
    fields: [
        { label: 'Work', type: 'text', required: true },
        {
            label: 'Agreed',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
            required: true,
        },
    ],
};
let agreedPress = '';
const agreedButton = (authored) => {
    const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}` &&
        one.document === `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.BILL}` &&
        one.amount === `${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.ORDER}_agreed_price_agreed`);
    strict_1.default.equal(offers.length, 1, 'one way to bill the agreed price');
    const { member } = (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill agreed price', {}, undefined, [`${taken_billing_fixture_js_1.NS}state.${taken_billing_fixture_js_1.ORDER}_open`]);
    const taken = new Set(authored.operations.map(({ operationId }) => operationId));
    const ids = (0, document_generation_js_1.deriveGenerationIds)(member, (id) => taken.has(id));
    agreedPress = ids.operationId.replace(`${taken_billing_fixture_js_1.NS}operation.`, '');
    return { ...member, ids };
};
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('parts taken are billed or back, to the cent', { timeout: 900_000 }, (t) => (0, taken_credit_world_js_1.withCreditedBills)('parts-settled', async (company) => {
    const { runtime, pool, reader, scope, table, world, revision, confirm, order, ship, partBack, press, refusal, billLines, issue, credit, voided, billedSeven, take, } = company;
    const move = async (action, recordId) => refusal(world.invoke(`${taken_billing_fixture_js_1.ORDER}_action_${action}`, {
        recordId,
        expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
    }));
    const stop = (action, recordId) => runtime.entry.run(MANAGER, (view) => runtime.operationGateway.previewMoveStop(view, `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_${action}`, recordId, agent_world_js_1.COMPANY));
    const warned = (action, recordId) => runtime.entry.run(MANAGER, (view) => runtime.operationGateway.previewMoveWarnings(view, `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_${action}`, recordId, agent_world_js_1.COMPANY));
    const stage = async (recordId) => String((await world.read(taken_billing_fixture_js_1.ORDER, recordId)).values[`${taken_billing_fixture_js_1.NS}derived_state_field.machine.${taken_billing_fixture_js_1.ORDER}`]).split(`${taken_billing_fixture_js_1.ORDER}_`)[1];
    const open = (name, what) => `Close is not possible now. ${name} has parts from stock that are on no issued invoice: ${what} Bill them and issue the invoice, or put them back. Nothing was changed.`;
    await t.test('taken, drafted, issued, voided: only the issued invoice counts', async () => {
        const sold = await order('Order 1', [
            { quantity: '10', price: '5', total: '50', perSlip: '7' },
        ]);
        await ship(sold.id);
        const says = open('Order 1', 'line 1 (UNIT-1) 7 EA, CAD 35.00.');
        // The review says it before the press, in the words of the refusal.
        strict_1.default.equal(await stop('close', sold.id), says);
        strict_1.default.equal(await move('close', sold.id), says);
        const { documentId } = await press(sold.id);
        strict_1.default.equal(await move('close', sold.id), says, 'a draft was taken for a bill');
        await issue(documentId, '35');
        strict_1.default.equal(await stop('close', sold.id), null);
        await voided(taken_billing_fixture_js_1.BILL, documentId);
        strict_1.default.equal(await move('close', sold.id), says, 'a void bill was taken for a bill');
        const again = await press(sold.id);
        await issue(again.documentId, '35');
        strict_1.default.equal(await move('close', sold.id), 'accepted');
        strict_1.default.equal(await stage(sold.id), 'closed');
    });
    await t.test('what is taken later, comes back, or is credited is counted by quantity', async () => {
        const sold = await billedSeven('Order 2');
        await take(sold, '3');
        strict_1.default.equal(await move('close', sold.id), open('Order 2', 'line 1 (UNIT-1) 3 EA, CAD 15.00.'));
        const rest = await press(sold.id);
        await issue(rest.documentId, '15');
        strict_1.default.equal(await stop('close', sold.id), null);
        // 2 credited and not back: they are out and on no invoice.
        const back = await credit(sold.bill, sold.billLine, '10', '2');
        await confirm(taken_credit_world_js_1.issueCredit, back);
        strict_1.default.equal(await stop('close', sold.id), open('Order 2', 'line 1 (UNIT-1) 2 EA, CAD 10.00.'));
        // They come back: nothing is out that is not billed.
        await partBack(sold.id, sold.slip, '2');
        strict_1.default.equal(await move('close', sold.id), 'accepted');
        // The two bills stand as they were: a rule only looks.
        strict_1.default.equal((await billLines(sold.bill)).length, 1);
    });
    await t.test('who may not read one of them is told that something is out, and not what', async () => {
        const sold = await order('Order 6', [
            { quantity: '3', price: '18', total: '54', perSlip: '3' },
        ]);
        await ship(sold.id);
        await runtime.entry.run(MANAGER, async (view) => {
            const storage = await (0, charge_so_far_js_1.storageOf)(reader, view);
            const catalogs = (0, record_facts_js_1.factCatalogs)(view);
            const { effect } = catalogs.operations.find((o) => o.operationId === `${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_close`);
            const condition = effect.conditions[0];
            strict_1.default.equal(condition.kind, 'partsBilled');
            const entityId = `${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}`;
            const said = (denied) => (0, request_context_js_1.withTrustedRequestTransaction)(reader, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, parts_out_js_1.partsOutFact)({
                client,
                storage: storage,
                given: {
                    view,
                    releaseId: view.release.releaseId,
                    principalId: view.principalId,
                    entityId,
                    recordId: sold.id,
                    company: agent_world_js_1.COMPANY,
                    subject: 'Order 6',
                },
                condition: condition,
                names: {
                    mayRead: (queryId) => queryId !== denied,
                    onlyTheirs: () => false,
                },
            })));
            strict_1.default.match((await said(null)).sentence, /3 EA, CAD 54\.00/u);
            const reads = (0, record_fact_js_1.recordFactReads)(condition, entityId, catalogs);
            const item = `${taken_billing_fixture_js_1.NS}entity.item`;
            strict_1.default.ok(reads.length >= 5, JSON.stringify(reads));
            for (const { of, queryId } of reads) {
                const { sentence, value } = (await said(queryId));
                if (of === item) {
                    strict_1.default.doesNotMatch(sentence, /UNIT-1/u);
                    continue;
                }
                strict_1.default.equal(sentence, 'Order 6 has something from stock that is not billed yet. You cannot see what.', queryId);
                strict_1.default.equal(value, null);
            }
        });
    });
    await t.test('several lines, each and together', async () => {
        const sold = await order('Order 3', [
            { quantity: '3', price: '18', total: '54', perSlip: '3' },
            { quantity: '2', price: '7.35', total: '14.7', perSlip: '2' },
        ]);
        await ship(sold.id);
        strict_1.default.equal(await move('close', sold.id), open('Order 3', 'line 1 (UNIT-1) 3 EA, CAD 54.00; line 2 (UNIT-1) 2 EA, CAD 14.70. Together CAD 68.70 before tax.'));
    });
    await t.test('a slip that is being confirmed at this moment is not missed', async () => {
        const sold = await order('Order 4', [
            { quantity: '1', price: '5', total: '5', perSlip: '1' },
        ]);
        const slip = await ship(sold.id);
        const other = await pool.connect();
        try {
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM ${table(taken_credit_world_js_1.SLIP)} WHERE tenant_id=$1 AND record_id=$2 FOR UPDATE`, [scope[0], slip]);
            strict_1.default.match(await move('close', sold.id), /is being changed by somebody else at this moment\. Nothing was changed\. Try again\./u);
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await stage(sold.id), 'open');
    });
    await t.test('a warning names what is out, and the person may go on', async () => {
        const sold = await order('Order 5', [
            { quantity: '10', price: '5', total: '50', perSlip: '7' },
        ]);
        strict_1.default.deepEqual(await warned('cancel', sold.id), []);
        const slip = await ship(sold.id);
        const says = (what) => [
            `Order 5 still has parts from stock: line 1 (UNIT-1) ${what}. Put them back first.`,
        ];
        strict_1.default.deepEqual(await warned('cancel', sold.id), says('7 EA, CAD 35.00'));
        await partBack(sold.id, slip, '2');
        strict_1.default.deepEqual(await warned('cancel', sold.id), says('5 EA, CAD 25.00'));
        strict_1.default.equal(await stop('cancel', sold.id), null);
        strict_1.default.equal(await move('cancel', sold.id), 'accepted');
        strict_1.default.equal(await stage(sold.id), 'cancelled');
    });
    await t.test('BILLED-STANDS-1: an agreed price covers the parts; an hourly order beside it still waits for them', async () => {
        const agreed = async (name) => {
            let line = '';
            const sold = await order(name, [{ quantity: '10', price: '18', total: '180', perSlip: '3' }], undefined, undefined, undefined, async (parent) => {
                ({ recordId: line } = await world.create(`${taken_billing_fixture_js_1.ORDER}_agreed_price`, { line_number: '1', work: 'All of it', agreed: '150' }, { parent }));
            });
            await ship(sold.id);
            return { ...sold, line };
        };
        const fixed = await agreed('Order fixed');
        strict_1.default.notEqual(await refusal(company.press(fixed.id)), 'accepted', 'parts were billed beside the agreed price');
        const upTo = async (percent) => (await world.invoke(agreedPress, {
            recordId: fixed.id,
            expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, fixed.id),
            shares: [{ lineId: fixed.line, upTo: percent }],
        })).capabilityResult.documentId;
        const first = 'Close is not possible now. Order fixed has an agreed price that is on no issued invoice, and parts from stock that it covers. Press “Bill agreed price” and issue the invoice first. Nothing was changed.';
        strict_1.default.equal(await move('close', fixed.id), first, 'closed with 150.00 agreed and nothing billed');
        strict_1.default.equal(await stop('close', fixed.id), first);
        const part = await upTo('40');
        strict_1.default.equal(await move('close', fixed.id), first, 'by a draft');
        await issue(part, '60');
        strict_1.default.match(await move('close', fixed.id), /Not billed yet: CAD 90\.00 of All of it \(40 % is billed\)/u, 'a job at an agreed price waits for parts that no button bills');
        await voided(taken_billing_fixture_js_1.BILL, part);
        strict_1.default.equal(await move('close', fixed.id), first, 'by a void bill');
        await issue(await upTo('100'), '150');
        strict_1.default.equal(await move('close', fixed.id), 'accepted', 'a job at an agreed price waits for parts that no button bills');
        // Credited in full, it is billed all the same: its button bills it
        // no more, so Close does not send anybody there.
        const back = await agreed('Order goodwill');
        const all = (await world.invoke(agreedPress, {
            recordId: back.id,
            expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, back.id),
            shares: [{ lineId: back.line, upTo: '100' }],
        })).capabilityResult.documentId;
        await issue(all, '150');
        const [line] = await billLines(all);
        await confirm(taken_credit_world_js_1.issueCredit, await credit(all, line.id, '150'));
        strict_1.default.equal(await move('close', back.id), 'accepted', 'sent to a button that bills nothing');
        const hourly = await order('Order hourly', [
            { quantity: '10', price: '18', total: '180', perSlip: '3' },
        ]);
        await ship(hourly.id);
        strict_1.default.equal(await move('close', hourly.id), open('Order hourly', 'line 1 (UNIT-1) 3 EA, CAD 54.00.'));
    });
}, [
    agreedList,
    agreedButton,
    rule('Close', 'partsBilled', 'refuse'),
    rule('Cancel', 'partsBack', 'warn'),
]));
