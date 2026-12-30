"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-682 (estimate 250 s)
/**
 * GOING-OUT-1 on PostgreSQL: parts leave the shelf for a job only when what was
 * billed is paid. Asked before the slip is confirmed and again when it is: a
 * payment that was taken back in between leaves every part on the shelf. A
 * credit lowers what has to be paid; the bill of another company pays nothing
 * here. Jobs and braces are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const going_out_design_js_1 = require("../helpers/going-out-design.js");
const sections_tables_js_1 = require("../helpers/sections-tables.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(proof2_make_build_js_1.PART));
const TAKE = STOCK.issueOperationId.split(':operation.')[1];
const DRAFT = STOCK.takeOperationId.split(':operation.')[1];
const named = (name) => three_in_one_setup_js_1.STEPS.find((step) => step.name === name);
(0, node_test_1.default)('parts leave the shelf when the job is paid', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('going-out-stock', [
    ...proof2_make_build_js_1.BUILD_STEPS,
    named('Customer payments'),
    named('Credit notes'),
    (0, going_out_design_js_1.paidRule)(proof2_make_build_js_1.JOB, 'Close'),
    // It leads to the stage of the everyday "Open", in which stock leaves.
    {
        name: 'One may be opened unpaid',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB),
            states: [],
            transitions: [{ label: 'Open unpaid', from: 'Draft', to: 'Open' }],
            stock: {
                lines: (0, proof_names_js_1.relation)(`${proof2_make_build_js_1.PART}_parent`),
                moves: [
                    { action: 'Open', does: 'holds' },
                    { action: 'Open unpaid', does: 'holds' },
                    { action: 'Close', does: 'releases' },
                    { action: 'Cancel', does: 'releases' },
                ],
                takeIn: ['Open'],
            },
        }),
    },
], async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const table = await (0, sections_tables_js_1.recordTables)(w.pool);
    const brace = await w.item('BRACE');
    await (await w.buy([[brace, '20', '7.25']])).receive();
    /** A job of 4 braces, billed at 600.00, and its slip, drafted. */
    const job = async (name) => {
        const { id } = await w.job(name, [[brace, '4']]);
        const price = await w.create(proof2_make_build_js_1.PRICE, { line_number: '1', section: 'All', agreed: '600' }, { parent: id });
        const { documentId: bill } = (await w.press(`${proof2_make_build_js_1.JOB}_customer_invoices_generate`, {
            ...(await w.onRecord(proof2_make_build_js_1.JOB, id)),
            shares: [{ lineId: price, upTo: '100' }],
        })).capabilityResult;
        const slip = (await w.press(DRAFT, {
            recordId: id,
        })).readBack.recordId;
        return { id, bill, slip };
    };
    const onHand = async () => (await w.shelf(brace)).split(' / ')[0];
    /** The yes to what was read a moment ago. */
    const confirm = (operation, seen) => w.app.runtime.entry
        .run(MANAGER, (view) => w.app.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: proof_names_js_1.N + 'operation.' + operation,
        input: seen.review.input,
        confirmationGrant: seen.grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    }, w.app.runtime.operationMediation.issueInvocation(view, 'UI')))
        .then(() => 'done', (error) => error.message);
    const issue = async (bill) => {
        await w.edit(proof2_make_build_js_1.TYPES.invoice, bill, { document_date: (0, proof2_make_world_js_1.day)() });
        await w.posted(`${proof2_make_build_js_1.TYPES.invoice}_action_issue`, bill);
    };
    const take = (slip) => w.posted(TAKE, slip).then(() => 'done', (error) => error.message);
    const pay = async (bill, amount) => {
        const payment = await w.create(proof2_make_build_js_1.TYPES.payment, { name: 'Transfer', currency: 'CAD', amount, document_date: (0, proof2_make_world_js_1.day)() }, { customer: w.customer });
        await w.posted(`${proof2_make_build_js_1.TYPES.payment}_action_issue`, payment);
        const applicationId = (0, node_crypto_1.randomUUID)();
        await w.press('custom_customer_payment_uses_create', await w.onRecord(proof2_make_build_js_1.TYPES.payment, payment, {
            lines: [{ applicationId, target: bill, amount }],
        }));
        return {
            back: async () => w.press('custom_customer_payment_uses_archive', await w.onRecord(proof2_make_build_js_1.TYPES.payment, payment, {
                applicationIds: [applicationId],
            })),
        };
    };
    await t.test('nothing leaves for a draft bill or an open one', async () => {
        const one = await job('Gate');
        strict_1.default.match(await take(one.slip), /Gate .*Nothing was taken from stock/u);
        await issue(one.bill);
        strict_1.default.match(await take(one.slip), /Gate is not paid yet: CAD 600\.00 is missing.*Nothing was taken from stock/u);
        strict_1.default.equal(await onHand(), '20');
        const paid = await pay(one.bill, '600');
        // Between what was read and the yes.
        const seen = await w.review(TAKE, one.slip);
        strict_1.default.ok(seen.grant);
        await paid.back();
        strict_1.default.match(await confirm(TAKE, seen), /CAD 600\.00 is missing.*Nothing was taken from stock/u);
        strict_1.default.equal(await onHand(), '20', 'it left unpaid');
        await pay(one.bill, '600');
        strict_1.default.equal(await take(one.slip), 'done');
        strict_1.default.equal(await onHand(), '16');
    });
    await t.test('a credit of 100.00 leaves 500.00 to pay', async () => {
        const one = await job('Fence');
        await issue(one.bill);
        const [line] = await w.linesOf(proof2_make_build_js_1.TYPES.invoice, one.bill);
        const credit = await w.create(proof2_make_build_js_1.TYPES.credit, { name: 'Less', currency: 'CAD', document_date: (0, proof2_make_world_js_1.day)() }, { customer: w.customer, invoice: one.bill });
        await w.create(`${proof2_make_build_js_1.TYPES.credit}_lines`, { line_number: '1', item: 'Less', amount: '100' }, { parent: credit, invoice_line: line });
        await w.posted(`${proof2_make_build_js_1.TYPES.credit}_action_issue`, credit);
        strict_1.default.equal(await w.tried('custom_credit_uses_create', await w.onRecord(proof2_make_build_js_1.TYPES.credit, credit, {
            lines: [
                {
                    applicationId: (0, node_crypto_1.randomUUID)(),
                    target: one.bill,
                    amount: '100',
                },
            ],
        })), 'succeeded');
        await pay(one.bill, '499.99');
        strict_1.default.match(await take(one.slip), /CAD 0\.01 is missing/u);
        await pay(one.bill, '0.01');
        strict_1.default.equal(await take(one.slip), 'done');
        strict_1.default.equal(await onHand(), '12');
    });
    await t.test('the bill of another company pays nothing here', async () => {
        const one = await job('Porch');
        await issue(one.bill);
        await pay(one.bill, '600');
        const bills = table(proof2_make_build_js_1.TYPES.invoice);
        const other = (0, node_crypto_1.randomUUID)();
        const move = async (from, to) => {
            const client = await w.pool.connect();
            try {
                await client.query('SET session_replication_role = replica');
                const { rowCount } = await client.query(`UPDATE ${bills.name} SET legal_entity_id=$2 WHERE record_id=$3 AND legal_entity_id=$1`, [from, to, one.bill]);
                strict_1.default.equal(rowCount, 1);
            }
            finally {
                await client.query('SET session_replication_role = DEFAULT');
                client.release();
            }
        };
        await move(agent_world_js_1.COMPANY, other);
        strict_1.default.match(await take(one.slip), /Nothing was taken from stock/u);
        strict_1.default.equal(await onHand(), '12');
        await move(other, agent_world_js_1.COMPANY);
        strict_1.default.equal(await take(one.slip), 'done');
    });
}, (0, going_out_design_js_1.alsoLetsGo)(proof2_make_build_js_1.JOB, 'Open unpaid')));
