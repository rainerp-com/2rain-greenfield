"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TYPED_LINE = exports.TYPED = exports.CREDIT_LINE = exports.CREDIT = exports.ORDER = exports.REFUND_LINE = exports.REFUND = exports.PAYMENT_LINE = exports.BILL = exports.RECEIPT = exports.HOLD_LINE = exports.HOLD = void 0;
exports.publishCreditUse = publishCreditUse;
exports.heldMoneyBench = heldMoneyBench;
exports.heldPresses = heldPresses;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_customer_credit_js_1 = require("./staff-customer-credit.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const staff_issued_invoice_js_1 = require("./staff-issued-invoice.js");
const staff_payment_form_js_1 = require("./staff-payment-form.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const ns = 'northstar.app:';
const role = 'northstar.ledger:role.';
exports.HOLD = 'custom_held_money';
exports.HOLD_LINE = 'custom_hold_allocation';
exports.RECEIPT = 'custom_customer_receipt';
exports.BILL = 'custom_customer_bill';
exports.PAYMENT_LINE = 'custom_payment_allocation';
exports.REFUND = 'custom_customer_refund';
exports.REFUND_LINE = 'custom_refund_application';
exports.ORDER = 'custom_dispatch_orders';
/** CREDIT-PART-1: a credit that takes back lines of a customer bill. */
exports.CREDIT = 'custom_bill_credit';
exports.CREDIT_LINE = 'custom_use_bill_credit';
/** Its review B1: a credit note with typed lines on the same bill type. */
exports.TYPED = 'custom_goodwill_credit';
exports.TYPED_LINE = 'custom_use_goodwill';
/** The owner proposes a use of the receipt's credit in the Builder form:
 * held for a record type, or (none named) paid back in cash. */
async function publishCreditUse(session, use) {
    const { visit, builder, handle } = session;
    const opened = await visit(builder);
    strict_1.default.match(opened.html, /Hold it for a Dispatch orders \(owed back, not income\)/u, 'the form offers no record to hold money for');
    const base = (0, staff_preview_client_js_1.field)(opened.html, 'previewBase');
    const form = (extra = {}) => new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: base,
        previewLabel: use.label,
        previewRefundCredit: ns + 'entity.' + exports.RECEIPT,
        previewRefundPrefix: use.prefix,
        previewRefundApplication: use.application,
        previewRefundHeldFor: use.heldFor ? ns + 'entity.' + use.heldFor : '',
        ...extra,
    });
    const previewed = await visit(builder, form());
    strict_1.default.equal(previewed.status, 200, 'no preview of ' + use.label);
    if (use.heldFor)
        strict_1.default.match(previewed.html, /owed back and never counts as income/u);
    const saved = await visit(builder, form({ previewSave: (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave') }));
    strict_1.default.equal(saved.status, 200, 'not saved: ' + use.label);
    const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewRefundReview');
    const sent = await visit(builder, form({ previewRefundReview: token }));
    strict_1.default.match(sent.html, /Sent for review/u);
    return (0, staff_customer_credit_js_1.activateReviewed)(session, token.split('.')[0]);
}
/** Books, grants, commands and reads for the held-money cases. */
async function heldMoneyBench(f, session, permissions) {
    const { handle } = session;
    const grant = (0, staff_planning_session_js_1.planGrant)(f, permissions);
    // A design without one of these types has nothing of it to grant.
    const has = (type) => permissions.some((one) => one.permissionId === ns + 'permission.' + type + '_read');
    for (const id of [
        ...[exports.HOLD, exports.REFUND, exports.RECEIPT, exports.BILL, exports.CREDIT, exports.TYPED]
            .filter(has)
            .flatMap((type) => [
            type + '_read',
            type + '_create',
            type + '_action_issue',
            type + '_action_void',
        ]),
        ...[exports.HOLD_LINE, exports.REFUND_LINE, exports.PAYMENT_LINE, exports.CREDIT_LINE, exports.TYPED_LINE]
            .filter(has)
            .flatMap((type) => [type + '_read', type + '_create', type + '_archive']),
        ...[exports.BILL, exports.CREDIT, exports.TYPED]
            .filter(has)
            .flatMap((type) => [type + '_lines_create', type + '_lines_read']),
        exports.ORDER + '_create',
        exports.ORDER + '_read',
    ])
        await grant(ns + 'permission.' + id);
    await (0, staff_books_start_js_1.staffStartBooks)(f, handle, session.actor.principalId, f.company, '2000-01-01', [
        { code: '1000', kind: 'cash', label: 'Cash' },
        { code: '1050', kind: 'undeposited_funds', label: 'Funds to deposit' },
        { code: '1100', kind: 'receivable', label: 'Accounts receivable' },
        {
            code: '2350',
            kind: 'other_current_liability',
            label: 'Money held for customers',
        },
        { code: '4000', kind: 'revenue', label: 'Sales' },
    ], 'form');
    const { entry, operationGateway, request, invoke, table, live, ledger } = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
    const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
    const column = (local) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + local);
    const header = async (type, id) => {
        const c = (name) => column(type + '_' + name);
        const state = (0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type);
        const { rows } = await f.pool.query(`SELECT record_id AS id, revision::int, ${c('number')} AS number, ${state} AS state,
          trim_scale(${c('total')})::text AS total,
          trim_scale(${c('applied')})::text AS applied,
          trim_scale(${c('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live} AND record_id=$4`, [...scope, id]);
        strict_1.default.equal(rows.length, 1, 'expected one ' + type);
        return rows[0];
    };
    /** Live application lines of one type: id and amount. */
    const applied = async (type) => (await f.pool.query(`SELECT record_id AS id, trim_scale(${column(type + '_amount')})::text AS amount
           FROM ${table(type)} WHERE ${live} ORDER BY record_id`, scope)).rows;
    /** Net debit less credit per role in cents, roles at zero left out. */
    const net = async () => {
        const totals = new Map();
        for (const leg of await ledger())
            totals.set(String(leg.role_id).slice(role.length), (totals.get(String(leg.role_id).slice(role.length)) ?? 0) +
                (leg.side === 'D' ? 1 : -1) * Number(leg.amount));
        return Object.fromEntries([...totals].filter(([, cents]) => cents !== 0).sort());
    };
    /** Money held on the records: issued holds that are not void, in cents. */
    const heldOnRecords = async () => {
        const state = (0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + exports.HOLD);
        const { rows } = await f.pool.query(`SELECT coalesce(sum(${column(exports.HOLD + '_total')}),0)*100 AS cents
         FROM ${table(exports.HOLD)} WHERE ${live} AND ${state} NOT IN ($4,$5)`, [
            ...scope,
            ns + 'state.' + exports.HOLD + '_draft',
            ns + 'state.' + exports.HOLD + '_void',
        ]);
        return Number(rows[0].cents);
    };
    /** The liability account and the records must say the same. */
    const agree = async () => {
        const held = await heldOnRecords();
        const books = (await net()).other_current_liability ?? 0;
        strict_1.default.equal(0 - books, held, 'the ledger and the records disagree');
        return held;
    };
    const day = (await f.pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
    const terms = { currency: 'CAD', document_date: day };
    /** Issue a document that takes no credit, on its own page. */
    const issue = async (type, id, 
    /** The review's words, as the page shows them. */
    said = () => undefined) => {
        const { revision } = await header(type, id);
        const confirm = await (0, staff_payment_form_js_1.checkStaffPostingReview)(f, session.visit, type, id, revision, ({ summary }) => said(summary));
        const submitted = await confirm();
        await submitted.retry();
        return header(type, id);
    };
    const receive = async (customer, amount) => issue(exports.RECEIPT, await create(exports.RECEIPT, { name: 'Money received', ...terms, amount }, { customer }));
    const bill = async (customer, amount) => {
        const id = await create(exports.BILL, { name: 'Charge', ...terms }, { customer });
        const line = (0, node_crypto_1.randomUUID)();
        await invoke(await request(exports.BILL + '_lines_create', {
            recordId: line,
            legalEntityId: f.company,
            values: { [ns + 'field.' + exports.BILL + '_lines_amount']: amount },
            relations: { [ns + 'relation.' + exports.BILL + '_lines_parent']: id },
        }));
        return issue(exports.BILL, id);
    };
    const draftUse = (type, customer, amount, order) => create(type, { name: 'Use of ' + amount, ...terms, amount }, { customer, ...(order ? { held_for: order } : {}) });
    /** Issue a hold or refund from a chosen receipt on its page, with a retry. */
    const use = async (type, id, source, summary) => {
        const before = await ledger();
        const submitted = await (0, staff_payment_form_js_1.issueOnStaffTargetPage)(f, session, type, await header(type, id), source, {
            summary,
            unchanged: async () => strict_1.default.deepEqual(await ledger(), before, 'a review posted'),
        });
        const after = await ledger();
        await submitted.retry();
        strict_1.default.deepEqual(await ledger(), after, 'a retry posted again');
        return header(type, id);
    };
    const review = (type, id, source) => entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, ns + 'operation.' + type + '_action_issue', id, f.company, { source, applicationId: (0, node_crypto_1.randomUUID)() }));
    const release = async (source, applicationId) => {
        const books = await ledger();
        const { revision } = await header(exports.RECEIPT, source);
        const released = await (0, staff_payment_form_js_1.releaseOnStaffPaymentPage)(f, session, exports.RECEIPT, source, exports.HOLD_LINE, {
            applicationId,
            revision,
            held: true,
            summary: /Release CAD [0-9.]+ applied from RC-/u,
            unchanged: async () => strict_1.default.equal((await header(exports.RECEIPT, source)).revision, revision),
        });
        await released.replay();
        strict_1.default.deepEqual(await ledger(), books, 'a release posted a journal');
    };
    const voidHold = async (id) => {
        const { revision } = await header(exports.HOLD, id);
        const confirm = await (0, staff_payment_form_js_1.checkStaffVoidReview)(f, session, exports.HOLD, id, revision);
        const submitted = await confirm();
        const after = await ledger();
        await submitted.retry();
        strict_1.default.deepEqual(await ledger(), after, 'a second void posted');
    };
    /**
     * CREDIT-PART-1: the one-press use of a held amount, on the receipt's page:
     * review it and return the confirmation, sent by `confirm` as often as
     * asked to the server that signed it.
     */
    const reviewHeldUse = async (source, applicationId, to) => {
        const { appliedPage, forms, sendOn, diagnostic } = (0, staff_payment_form_js_1.paymentReleasePage)(f, session, exports.RECEIPT, source, exports.HOLD_LINE, 'held');
        const shown = await session.visit(appliedPage);
        const [offered, ...more] = forms(shown.html).filter((one) => one.fields.get('heldApplicationId') === applicationId);
        strict_1.default.ok(offered && !more.length, 'no one-press use of the held amount');
        if (to) {
            offered.fields.set('balanceTarget', to.target);
            offered.fields.set('balanceAmount', to.amount);
        }
        const reviewed = await session.visit(appliedPage, offered.fields);
        const [confirm] = forms(reviewed.html);
        return {
            status: reviewed.status,
            html: reviewed.html,
            code: diagnostic(reviewed.html),
            confirm: () => {
                strict_1.default.equal(confirm?.fields.get('paymentAction'), 'heldUse');
                return sendOn(reviewed.instance)(confirm.fields);
            },
            /** The same, sent as it is: for sessions kept on one server, where two
             * confirmations can travel at the same moment. */
            press: () => session.visit(appliedPage, confirm.fields),
        };
    };
    const apply = async (source, target, amount) => invoke(await request(exports.PAYMENT_LINE + '_create', {
        recordId: source,
        expectedRevision: (await header(exports.RECEIPT, source)).revision,
        arguments: { lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }] },
    }));
    /** Fixture state: an account set aside as due to a second company (0185),
     * and then chosen for its kind in this company's account map. */
    const setAside = async (code) => {
        const [tenant, environment, company] = scope;
        const { rows: [account], } = await f.pool.query(`SELECT account_id AS id, kind_role_id AS kind FROM platform.ledger_accounts
        WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`, [tenant, environment, company, code]);
        strict_1.default.ok(account, 'no account ' + code);
        const second = (0, node_crypto_1.randomUUID)();
        const dueFrom = (0, node_crypto_1.randomUUID)();
        await f.pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', [tenant, environment, second]);
        await f.pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
       VALUES ($1,$2,$3,$4,'1290','northstar.ledger:role.other_current_asset','Due from the other company')`, [tenant, environment, company, dueFrom]);
        await f.pool.query(`INSERT INTO platform.ledger_intercompany_accounts(tenant_id,environment_id,company_id,
         counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid())`, [
            tenant,
            environment,
            company,
            second,
            dueFrom,
            account.id,
            session.actor.principalId,
        ]);
        return {
            choose: () => f.pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
           VALUES ($1,$2,$3,$4,$5)`, [tenant, environment, company, account.kind, account.id]),
        };
    };
    const page = async (type, id, show) => {
        const shown = await session.visit('/?' +
            new URLSearchParams({
                surface: ns + 'surface.' + type + '_detail',
                record: id,
                [ns + 'parameter.' + type + '_get_legal_entity_scope']: f.company,
                ...(show ? { openBalances: show } : {}),
            }));
        strict_1.default.equal(shown.status, 200, 'no page for ' + type);
        return shown.html;
    };
    return {
        entry,
        operationGateway,
        page,
        create,
        request,
        invoke,
        header,
        applied,
        net,
        agree,
        ledger,
        receive,
        issue,
        terms,
        bill,
        draftUse,
        use,
        review,
        release,
        reviewHeldUse,
        voidHold,
        apply,
        setAside,
    };
}
/** CREDIT-PART-1: an order of the customer, holds for it from a receipt, and
 * the whole state a refused or repeated press must leave alone. */
async function heldPresses(b, customer, location) {
    const order = await b.create(exports.ORDER, { name: 'Order 1', currency: 'CAD' }, { location, customer });
    const hold = async (amount, receipt) => {
        const { number, balance } = await b.header(exports.RECEIPT, receipt);
        const left = (Number(balance) - Number(amount)).toFixed(2);
        const held = await b.use(exports.HOLD, await b.draftUse(exports.HOLD, customer, amount, order), receipt, `Apply CAD ${Number(amount).toFixed(2)} from ${String(number)}. Available CAD ${Number(balance).toFixed(2)}. Remaining CAD ${left}.`);
        const lines = await b.applied(exports.HOLD_LINE);
        return { held, line: lines.find((l) => l.amount === amount).id };
    };
    const state = async (type, id) => (await b.header(type, id)).state.slice((ns + 'state.' + type + '_').length);
    const everything = async (...records) => ({
        books: await b.ledger(),
        lines: [await b.applied(exports.HOLD_LINE), await b.applied(exports.PAYMENT_LINE)],
        records: await Promise.all(records.map(([t, id]) => b.header(t, id))),
    });
    return { hold, state, everything };
}
