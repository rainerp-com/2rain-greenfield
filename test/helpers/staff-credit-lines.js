"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.billInitial = billInitial;
exports.billInitialWith = billInitialWith;
exports.publishBillCredit = publishBillCredit;
exports.creditBench = creditBench;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const staff_customer_credit_js_1 = require("./staff-customer-credit.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const ns = 'northstar.app:';
const drafted = (label, prefix, use, role) => ({
    name: label,
    draft: (authored) => (0, index_js_1.draftSettlement)(authored, label, {
        target: ns + 'entity.' + staff_held_money_js_1.BILL,
        applicationLabel: use,
        prefix,
        ...(role ? { creditRole: role } : {}),
    }),
});
function billInitial(...types) {
    return billInitialWith({}, ...types);
}
/** The same with other choices on the order, and changes made after it. */
function billInitialWith(choice, ...types) {
    const offered = {
        payment: drafted('Customer receipt', 'RC', 'Payment allocation'),
        typedCredit: drafted('Goodwill credit', 'GC', 'Use goodwill', 'northstar.ledger:role.revenue'),
        lineCredit: drafted('Bill credit', 'CN', 'Use bill credit', record_members_js_1.CREDIT_INVOICE_LINES),
        // Pays a credit note with typed lines back in cash; drafted after it.
        typedRefund: {
            name: 'Customer refund',
            draft: (authored) => {
                const refund = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, 'Customer refund', {
                    credit: ns + 'entity.' + staff_held_money_js_1.TYPED,
                    applicationLabel: 'Refund application',
                    prefix: 'RF',
                });
                strict_1.default.equal(refund.status, 'drafted', JSON.stringify(refund));
                return refund.change;
            },
        },
    };
    return (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)([
        ...(0, part_for_record_designs_js_1.supplyFirst)(),
        {
            name: 'Dispatch orders',
            draft: (authored) => (0, index_js_1.draftLinkedDocument)(authored, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
                linesLabel: 'Entries',
                valueLabel: 'Requested',
                stock: 'demandAndTakeWithCost',
                reference: { label: 'Product', target: ns + 'entity.item' },
                headerReference: {
                    label: 'Customer',
                    target: ns + 'entity.party',
                },
                columns: [{ label: 'Charge', format: 'money' }],
                ...(!choice.bill && {
                    invoice: {
                        label: 'Customer bill',
                        prefix: 'CB',
                        amountLabel: 'Charge',
                    },
                }),
                ...choice.order,
            }),
        },
        ...(choice.bill ?? []),
        ...types.map((type) => offered[type]),
        ...(choice.after ?? []),
    ]));
}
/** The owner proposes a credit note for the customer bill in the Builder form:
 * its lines take back the bill's own. */
function publishBillCredit(session) {
    const { visit, builder, handle } = session;
    return visit(builder).then((opened) => (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
        previewLabel: 'Bill credit',
        previewReceiptTarget: ns + 'entity.' + staff_held_money_js_1.BILL,
        previewReceiptPrefix: 'CN',
        previewApplication: 'Use bill credit',
        previewCreditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        previewType: 'text',
    }), 'line credit'));
}
/** Books, two customers and the commands of the credit cases. */
async function creditBench(f, session, permissions) {
    const b = await (0, staff_held_money_js_1.heldMoneyBench)(f, session, permissions);
    const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
    const customer = await b.create('party', { number: 'C-01', name: 'A' });
    const other = await b.create('party', { number: 'C-02', name: 'B' });
    const line = async (type, parent, amount, relations = {}, number = 1, values = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await b.invoke(await b.request(type + '_lines_create', {
            recordId,
            legalEntityId: f.company,
            values: {
                [ns + 'field.' + type + '_lines_amount']: amount,
                [ns + 'field.' + type + '_lines_line_number']: String(number),
                ...Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    ns + 'field.' + type + '_lines_' + name,
                    value,
                ])),
            },
            relations: {
                [ns + 'relation.' + type + '_lines_parent']: parent,
                ...relations,
            },
        }));
        return recordId;
    };
    const bill = async (party, ...amounts) => {
        const id = await b.create(staff_held_money_js_1.BILL, { name: 'Goods', ...b.terms }, { customer: party });
        const lines = [];
        for (const [at, amount] of amounts.entries())
            lines.push(await line(staff_held_money_js_1.BILL, id, amount, {}, at + 1));
        await b.issue(staff_held_money_js_1.BILL, id);
        return { id, lines };
    };
    const credit = async (invoice, taken, extra = {}) => {
        const id = await b.create(staff_held_money_js_1.CREDIT, {
            name: 'Goods back',
            ...b.terms,
            ...(extra.day && { document_date: extra.day }),
            ...(extra.currency && { currency: extra.currency }),
        }, { customer: extra.party ?? customer, invoice: invoice.id });
        for (const [at, [billed, amount]] of taken.entries())
            await line(staff_held_money_js_1.CREDIT, id, amount, { [ns + 'relation.' + staff_held_money_js_1.CREDIT + '_lines_invoice_line']: billed }, at + 1);
        return id;
    };
    const review = (id) => b.entry.run({}, (view) => b.operationGateway.prepareIssueConfirmation(view, ns + 'operation.' + staff_held_money_js_1.CREDIT + '_action_issue', id, f.company));
    const refusedAs = async (id, words, what) => {
        const before = await b.ledger();
        await strict_1.default.rejects(review(id), words, what);
        strict_1.default.deepEqual(await b.ledger(), before, 'a refusal posted');
    };
    /** The accounts of a record's own entry, by code and side. */
    const accounts = async (record) => (await f.pool.query(`SELECT a.account_code || ' ' || l.side || ' ' || l.amount AS leg
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a
             ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
               =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
            AND x.reason_code='openItem.issue' ORDER BY 1`, [...scope, record])).rows.map((row) => row.leg);
    /** A credit note with one typed line, issued and used on nothing. */
    const typed = async (amount, party = customer, day) => {
        const id = await b.create(staff_held_money_js_1.TYPED, { name: 'Goodwill', ...b.terms, ...(day && { document_date: day }) }, { customer: party });
        await line(staff_held_money_js_1.TYPED, id, amount);
        return b.issue(staff_held_money_js_1.TYPED, id);
    };
    const applyFrom = async (type, use, source, target, amount) => b.invoke(await b.request(use + '_create', {
        recordId: source,
        expectedRevision: (await b.header(type, source)).revision,
        arguments: { lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }] },
    }));
    const useTyped = (source, target, amount) => applyFrom(staff_held_money_js_1.TYPED, staff_held_money_js_1.TYPED_LINE, source, target, amount);
    /** Takes everything a line credit was used on back from its invoice. */
    const release = async (credit, before = []) => {
        const [used, ...more] = (await b.applied(staff_held_money_js_1.CREDIT_LINE)).filter((one) => !before.includes(one.id));
        strict_1.default.ok(used && !more.length, 'expected one use of the credit');
        await b.invoke(await b.request(staff_held_money_js_1.CREDIT_LINE + '_archive', {
            recordId: credit,
            expectedRevision: (await b.header(staff_held_money_js_1.CREDIT, credit)).revision,
            arguments: { applicationIds: [used.id] },
        }));
    };
    const voided = async (type, id) => b.invoke(await b.request(type + '_action_void', {
        recordId: id,
        expectedRevision: (await b.header(type, id)).revision,
        arguments: {},
    }));
    /** Confirms a review that was shown earlier, as a page left open would. */
    const confirm = async ({ review: shown, grant, }) => b.invoke({
        ...(await b.request(staff_held_money_js_1.CREDIT + '_lines_archive', {
            recordId: (0, node_crypto_1.randomUUID)(),
            expectedRevision: 1,
        })),
        operationId: ns + 'operation.' + staff_held_money_js_1.CREDIT + '_action_issue',
        input: shown.input,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: grant,
    });
    /** Fixture state: rows changed behind the application's guards. */
    const tamper = async (sql, values) => {
        const client = await f.pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            const { rowCount } = await client.query(sql, [...values]);
            await client.query('COMMIT');
            strict_1.default.ok(rowCount, 'the fixture changed nothing');
        }
        finally {
            client.release();
        }
    };
    return {
        b,
        scope,
        customer,
        other,
        line,
        bill,
        credit,
        review,
        refusedAs,
        accounts,
        typed,
        useTyped,
        release,
        voided,
        confirm,
        tamper,
        paid: async (invoice, amount, party = customer) => {
            const receipt = await b.receive(party, amount);
            await applyFrom(staff_held_money_js_1.RECEIPT, staff_held_money_js_1.PAYMENT_LINE, receipt.id, invoice, amount);
            return receipt;
        },
    };
}
