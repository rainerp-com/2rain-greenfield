"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILL_FEES_OP = void 0;
exports.moneyTasks = moneyTasks;
/**
 * PROOF-2, SCENARIOS-HIRE.md: what the office does with money beside the rent:
 * a fee is written and billed, an invoice issued, credited, paid, and security
 * held and used. Every step is the operation its page confirms.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const proof2_hire_money_steps_js_1 = require("./proof2-hire-money-steps.js");
const proof_world_js_1 = require("./proof-world.js");
/** The button that bills the fees of a hire. */
exports.BILL_FEES_OP = `${proof2_hire_money_steps_js_1.KINDED.local}_hire_invoice_generate`;
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
function moneyTasks(w) {
    let lines = 0;
    /** The evening of that day: nothing is booked on a day to come. */
    const onDay = (day) => w.clock(`${day}T20:00`);
    /** A fee written on a hire. */
    const fee = async (hire, name, quantity, price) => {
        lines += 1;
        return w.create(proof2_hire_money_steps_js_1.FEES, {
            line_number: String(lines),
            fee: name,
            quantity,
            price,
            amount: String(Math.round(Number(quantity) * Number(price) * 100) / 100),
        }, { parent: hire });
    };
    /** The live lines the fee button put on invoices for this hire. */
    const billedFees = async (hire) => {
        const own = await w.world.list(`${proof_world_js_1.N}query.${proof2_hire_money_steps_js_1.FEES}_list`, {
            parentScope: {
                recordId: hire,
                relationId: (0, proof_world_js_1.relation)(`${proof2_hire_money_steps_js_1.FEES}_parent`),
            },
        });
        const { rows } = await w.pool.query(`SELECT line_id::text AS line, item_id::text AS invoice
         FROM platform.open_item_supplied_lines
        WHERE released_at IS NULL AND EXISTS (
          SELECT FROM unnest($1::text[]) AS fee WHERE strpos(supply_key, fee) > 0)
        ORDER BY supplied_at, line_id`, [own.map(({ recordId }) => recordId)]);
        return rows;
    };
    const amountOf = async (type, line) => Number((await w.world.read(type, line)).values[(0, proof_world_js_1.field)(`${type}_amount`)]).toFixed(2);
    /** "Bill fees"; what stands on invoices of it after the press. */
    const press = async (hire) => {
        await w.tried(exports.BILL_FEES_OP, await w.onRecord(proof2_hire_money_steps_js_1.KINDED.local, hire));
        return Promise.all((await billedFees(hire)).map(({ line }) => amountOf(`${proof2_hire_money_steps_js_1.INVOICE}_lines`, line)));
    };
    const balance = async (type, id) => Number((await w.world.read(type, id)).values[(0, proof_world_js_1.field)(`${type}_balance`)]).toFixed(2);
    /** The invoice the fees were last billed on, dated and issued. */
    const issued = async (hire, day) => {
        await onDay(day);
        const invoice = (await billedFees(hire)).at(-1).invoice;
        strict_1.default.equal(await w.issue(proof2_hire_money_steps_js_1.INVOICE, invoice, day), 'succeeded');
        return invoice;
    };
    /** A document with an amount of its own, or with lines, issued. */
    const issueWith = async (type, id, total, line, more = {}) => {
        const operation = `${type}_action_issue`;
        const { postingDigest } = await (0, billing_drafts_world_js_1.previewPosting)(w.pool, w.world, operation, id);
        return w.tried(operation, await w.onRecord(type, id, {
            total: String(Number(total)),
            postingDigest,
            ...(line && {
                lineSetDigest: (0, open_item_js_1.openItemLineSetDigest)([
                    {
                        recordId: line,
                        revision: await w.revision(`${type}_lines`, line),
                    },
                ]),
            }),
            ...more,
        }));
    };
    /** Part of a credit or of a payment used on an invoice. */
    const use = async (uses, type, source, invoice, amount, applicationId = (0, node_crypto_1.randomUUID)()) => w.tried(`${uses}_create`, await w.onRecord(type, source, {
        lines: [
            {
                applicationId,
                target: invoice,
                amount: String(Number(amount)),
            },
        ],
    }));
    /** A credit note that takes back so much of an invoice's first line, issued
     * and used on that invoice. */
    const credit = async (customer, invoice, amount, day, apply = true, 
    /** CREDIT-FREES-1: what a person answers; none leaves it billed. */
    again) => {
        await onDay(day);
        const [line] = await w.linesOf(proof2_hire_money_steps_js_1.INVOICE, invoice);
        const id = await w.create(proof2_hire_money_steps_js_1.CREDIT, { name: 'Too much', currency: 'CAD', document_date: day }, { customer, invoice });
        const own = await w.create(`${proof2_hire_money_steps_js_1.CREDIT}_lines`, { line_number: '1', amount: String(Number(amount)) }, { parent: id, invoice_line: line.recordId });
        const said = await issueWith(proof2_hire_money_steps_js_1.CREDIT, id, amount, own, again && { again, dueLines: [line.recordId] });
        strict_1.default.equal(said, 'succeeded');
        if (apply)
            strict_1.default.equal(await use('custom_credit_uses', proof2_hire_money_steps_js_1.CREDIT, id, invoice, amount), 'succeeded');
        return id;
    };
    /** Money of a customer that arrived, issued. */
    const paid = async (customer, amount, day) => {
        await onDay(day);
        const id = await w.create(proof2_hire_money_steps_js_1.PAYMENT, {
            name: 'Payment',
            currency: 'CAD',
            amount: String(Number(amount)),
            document_date: day,
        }, { customer });
        strict_1.default.equal(await issueWith(proof2_hire_money_steps_js_1.PAYMENT, id, amount), 'succeeded');
        return id;
    };
    /** A payment held as security for a hire, or given back. */
    const out = async (type, customer, payment, amount, day, hire) => {
        await onDay(day);
        const id = await w.create(type, {
            name: 'Security',
            currency: 'CAD',
            amount: String(Number(amount)),
            document_date: day,
        }, { customer, ...(hire && { held_for: hire }) });
        const operationId = `${proof_world_js_1.N}operation.${type}_action_issue`;
        const { entry, operationGateway, operationMediation } = w.world.runtime;
        const applicationId = (0, node_crypto_1.randomUUID)();
        // Its review names the payment it comes out of, and is confirmed as shown.
        const said = await (0, billing_drafts_world_js_1.outcome)(entry.run(MANAGER, async (view) => {
            const { review, grant } = await operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY, { applicationId, source: payment });
            return operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: grant,
            }, operationMediation.issueInvocation(view, 'UI'));
        }));
        return { id, said, applicationId };
    };
    /** Some of a payment taken back from what it was used on. */
    const release = async (uses, payment, use) => w.tried(`${uses}_archive`, await w.onRecord(proof2_hire_money_steps_js_1.PAYMENT, payment, { applicationIds: [use] }));
    return {
        release,
        fee,
        billedFees,
        press,
        balance,
        issued,
        issueWith,
        use,
        credit,
        paid,
        out,
    };
}
