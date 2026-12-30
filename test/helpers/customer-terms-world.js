"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusal = exports.terms = exports.typedHeader = exports.billing = exports.step = exports.DUE = exports.INVOICE = exports.ORDER = exports.JOB = exports.CLIENT = exports.N = void 0;
exports.office = office;
/**
 * CUSTOMER-TERMS-1: a company that bills its clients from jobs (a "Bill lines"
 * button) and from charges ("Collect billable" on one invoice for a period),
 * and issues as its page does: the review first, then its own yes. The words
 * of the trade are this test's only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billable_fixture_js_1 = require("./billable-fixture.js");
const billed_charge_fixture_js_1 = require("./billed-charge-fixture.js");
exports.N = 'northstar.app:';
exports.CLIENT = 'custom_client';
exports.JOB = 'custom_job';
exports.ORDER = 'custom_charge';
exports.INVOICE = 'custom_invoice';
exports.DUE = 'due_date';
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const step = (name, patch) => ({ name, draft: () => patch });
exports.step = step;
const billing = () => (0, billed_charge_fixture_js_1.chargeChanges)().map((patch, at) => (0, exports.step)(`Billing ${String(at)}`, patch));
exports.billing = billing;
/** What a person types on an invoice besides. */
const typedHeader = () => (0, exports.step)('A tax point and a site', {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addField',
            entity: billable_fixture_js_1.BILLABLE.invoice,
            field: { label: 'Tax point', type: 'date' },
        },
        {
            kind: 'addLink',
            entity: billable_fixture_js_1.BILLABLE.invoice,
            label: 'Site',
            target: billable_fixture_js_1.BILLABLE.part,
        },
    ],
});
exports.typedHeader = typedHeader;
/** What the form of "When it is due" sends. */
const terms = (more = {}) => (0, exports.step)('When it is due', {
    kind: 'declareDueTerms',
    entity: billable_fixture_js_1.BILLABLE.invoice,
    companyDays: '30',
    orders: [
        `${billed_charge_fixture_js_1.CHARGE.job} new`,
        `${billed_charge_fixture_js_1.CHARGE.charge} new`,
        `${billed_charge_fixture_js_1.CHARGE.chargeJob} new`,
    ],
    ...more,
});
exports.terms = terms;
function office(w) {
    const operation = (type) => `${exports.N}operation.${type}_action_issue`;
    const review = async (invoice, type = exports.INVOICE) => {
        const { review: read, grant } = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.operationGateway.prepareIssueConfirmation(view, operation(type), invoice, agent_world_js_1.COMPANY));
        return { summary: read.summary, input: read.input, grant };
    };
    const confirm = async (read, type = exports.INVOICE) => {
        const done = await w.app.runtime.entry.run(MANAGER, (view) => w.app.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: operation(type),
            input: read.input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: read.grant,
        }, w.app.runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const value = async (type, id, name) => (await w.world.read(type, id)).values[`${exports.N}field.${type}_${name}`] ?? null;
    const document = (done) => done.capabilityResult;
    return {
        review,
        confirm,
        value,
        due: (invoice) => value(exports.INVOICE, invoice, exports.DUE),
        client: async (name, values = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await w.press(`${exports.CLIENT}_create`, {
                recordId,
                relations: {},
                values: Object.fromEntries(Object.entries({ name, ...values }).map(([key, one]) => [
                    `${exports.N}field.${exports.CLIENT}_${key}`,
                    one,
                ])),
            });
            return recordId;
        },
        /** A job with one line, billed by its button. */
        job: async (client, name, values = {}, done = '2026-05-20') => {
            const id = await w.create(exports.JOB, { name, currency: 'CAD', ...values }, { client });
            await w.create(`${exports.JOB}_lines`, { line_number: '1', item: name, done_on: done, amount: '100' }, { parent: id });
            return id;
        },
        bill: async (job) => document(await w.press(`${exports.JOB}_invoice_generate`, await w.onRecord(exports.JOB, job))).documentId,
        /** An approved charge, one of those an invoice collects: what was
         * delivered, for the order (`job`) it belongs to. */
        order: async (client, name, on, values = {}, job) => {
            const id = await w.create(exports.ORDER, {
                name,
                currency: 'CAD',
                qty: '1',
                rate: '50',
                charged_on: on,
                ...values,
            }, { client, ...(job && { job }) });
            await w.move(exports.ORDER, id, 'approve');
            return id;
        },
        invoice: (client, name, typed = {}, links = {}) => w.create(exports.INVOICE, {
            name,
            currency: 'CAD',
            period_from: '2026-05-01',
            period_to: '2026-05-31',
            ...typed,
        }, { client, ...links }),
        collect: async (invoice) => document(await w.press(`${exports.INVOICE}_collect_generate`, await w.onRecord(exports.INVOICE, invoice))),
        /** Dated, read and confirmed; the due date that is stored then. */
        issue: async (invoice, day) => {
            await w.edit(exports.INVOICE, invoice, { document_date: day });
            const read = await review(invoice);
            await confirm(read);
            return { read, due: await value(exports.INVOICE, invoice, exports.DUE) };
        },
    };
}
/** The sentence of a refusal, wherever it is told. */
const refusal = async (press) => {
    try {
        await press;
    }
    catch (error) {
        const said = error;
        return [
            said.sentence,
            said.message,
            said.cause?.sentence,
            said.cause?.message,
        ]
            .filter(Boolean)
            .join(' | ');
    }
    return 'succeeded';
};
exports.refusal = refusal;
