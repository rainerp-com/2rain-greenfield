"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MANAGER = void 0;
exports.withCreditLimit = withCreditLimit;
exports.customerCreditPage = customerCreditPage;
/**
 * CREDIT-LIMIT-2: an owner's order that stops at its customer's credit limit
 * when it is opened, a second action that lets one through with a reason, and a
 * bill for what was taken. Orders and kits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const credit_limit_js_1 = require("../../packages/canonical-model/src/credit-limit.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_limit_design_js_1 = require("./credit-limit-design.js");
const taken_billing_fixture_js_1 = require("./taken-billing-fixture.js");
const taken_credit_world_js_1 = require("./taken-credit-world.js");
exports.MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function withCreditLimit(name, run, rules = [...credit_limit_design_js_1.letThroughParts, (0, credit_limit_design_js_1.creditRule)()], on) {
    await (0, taken_credit_world_js_1.withCreditedBills)(name, (company) => run(limited(company)), rules, on);
}
/** What the page of a customer says of its credit to this person. */
async function customerCreditPage(runtime, person, recordId, 
/** The page of a built-in order says it of the order's customer. */
order) {
    const query = order?.query ?? 'party_credit_get';
    const { values } = await runtime.entry.run(person, async (view) => (await runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${taken_billing_fixture_js_1.NS}query.${query}`,
        arguments: {
            recordId,
            includeArchived: false,
            ...(order && {
                [`${taken_billing_fixture_js_1.NS}parameter.${query}_legal_entity_scope`]: order.company,
            }),
        },
    })).records[0]);
    const [limit, open, agreed, available, status] = [
        'credit_limit',
        'open_balance',
        'on_order',
        'available_credit',
        'credit_status',
    ].map((key) => values[`${taken_billing_fixture_js_1.NS}metric.customer_${key}`] ?? null);
    return { limit, open, agreed, available, status };
}
function limited(company) {
    const { runtime, world, invoke, refusal, revision } = company;
    /** A customer with this limit; null is a limit nobody filled in. */
    const buyer = async (limit, currency = 'cad') => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke('party_create', {
            recordId,
            values: {
                [`${taken_billing_fixture_js_1.NS}field.party_number`]: `C-${recordId.slice(0, 8)}`,
                [`${taken_billing_fixture_js_1.NS}field.party_name`]: 'Account A',
                [`${taken_billing_fixture_js_1.NS}field.party_contact_summary`]: 'Terms',
                [credit_limit_design_js_1.CREDIT_CURRENCY]: `${taken_billing_fixture_js_1.NS}option.party_default_currency_${currency}`,
                ...(limit === null ? {} : { [credit_limit_design_js_1.LIMIT]: limit }),
            },
        });
        return recordId;
    };
    const setLimit = async (recordId, limit) => invoke('party_update', {
        recordId,
        expectedRevision: await revision('party', recordId),
        patch: { [credit_limit_design_js_1.LIMIT]: limit },
    });
    /** A draft order with one line for each amount, each one kit of its own. */
    const draft = async (title, customer, amounts, currency = 'CAD') => {
        const { recordId } = await world.create(taken_billing_fixture_js_1.ORDER, { name: title, currency }, { ...(customer && { customer }), location: company.location });
        const lines = [];
        for (const [k, amount] of amounts.entries())
            lines.push((await world.create(`${taken_billing_fixture_js_1.ORDER}_lines`, {
                line_number: String(k + 1),
                description: `Kit ${String(k + 1)}`,
                requested: '1',
                quote: amount ?? '1',
                ...(amount !== null && { charge: amount }),
                batch_size: '1',
            }, { parent: recordId, product: company.product })).recordId);
        return { id: recordId, lines };
    };
    const move = async (recordId, action = 'open') => refusal(world.invoke(`${taken_billing_fixture_js_1.ORDER}_action_${action}`, {
        recordId,
        expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
    }));
    const asked = (recordId, action) => [`${taken_billing_fixture_js_1.NS}operation.${taken_billing_fixture_js_1.ORDER}_action_${action}`, recordId, agent_world_js_1.COMPANY];
    /** What the page of the second action shows, and its one name. */
    const figures = async (recordId) => (await runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.previewCreditFigures(view, ...asked(recordId, credit_limit_design_js_1.THROUGH))));
    /** The second action with the figures its page showed; none, as a press
     * that never saw them. */
    const through = async (recordId, seen) => refusal(world.invoke(`${taken_billing_fixture_js_1.ORDER}_action_${credit_limit_design_js_1.THROUGH}`, {
        recordId,
        expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
        ...(seen !== undefined && { [credit_limit_js_1.FIGURES_SEEN]: seen }),
    }));
    const giveReason = async (recordId) => invoke(`${taken_billing_fixture_js_1.ORDER}_update`, {
        recordId,
        expectedRevision: await revision(taken_billing_fixture_js_1.ORDER, recordId),
        patch: { [credit_limit_design_js_1.REASON]: 'The owner agreed on the phone' },
    });
    const stage = async (recordId) => String((await world.read(taken_billing_fixture_js_1.ORDER, recordId)).values[`${taken_billing_fixture_js_1.NS}derived_state_field.machine.${taken_billing_fixture_js_1.ORDER}`]).split(`${taken_billing_fixture_js_1.ORDER}_`)[1];
    /** What the review says before the press: a refusal, or the figures. */
    const stop = (recordId, action = 'open') => runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.previewMoveStop(view, ...asked(recordId, action)));
    const shown = (recordId, action = 'open') => runtime.entry.run(exports.MANAGER, (view) => runtime.operationGateway.previewMoveWarnings(view, ...asked(recordId, action)));
    /** A draft credit note of one bill line, for that bill's own customer. */
    const creditOf = async (customer, bill, line, amount) => {
        const { recordId } = await world.create(taken_credit_world_js_1.CREDIT, {
            name: 'Price put right',
            currency: 'CAD',
            document_date: company.today,
        }, { customer, invoice: bill });
        await world.create(`${taken_credit_world_js_1.CREDIT}_lines`, { line_number: '1', amount }, { parent: recordId, invoice_line: line });
        return recordId;
    };
    const customerPage = (recordId) => customerCreditPage(runtime, exports.MANAGER, recordId);
    /** An order that is open, taken and on an issued bill. */
    const billed = async (title, customer, amount) => {
        const order = await draft(title, customer, [amount]);
        strict_1.default.equal(await move(order.id), 'accepted');
        await company.ship(order.id);
        const { documentId } = await company.press(order.id);
        await company.issue(documentId, String(Number(amount)));
        return { ...order, bill: documentId };
    };
    return {
        ...company,
        buyer,
        setLimit,
        draft,
        move,
        stage,
        stop,
        shown,
        figures,
        through,
        giveReason,
        billed,
        creditOf,
        customerPage,
    };
}
