"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffReceiptPayment = staffReceiptPayment;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_issued_invoice_js_1 = require("./staff-issued-invoice.js");
const staff_books_start_js_1 = require("./staff-books-start.js");
const staff_planning_session_js_1 = require("./staff-planning-session.js");
const staff_payment_form_js_1 = require("./staff-payment-form.js");
/**
 * BILL-STOCK-PAYMENT-1. Call after the supplier payment is published and
 * the voided split bill has released the CAD 20 receipt. `bill` is the
 * saved exact CAD 20 draft against that receipt. Through the signed-in
 * staff gateway and the current release only, it issues that draft as the
 * receipt's claim, pays it with the published outgoing funds, applies it,
 * refuses a void while applied, unapplies, and voids the payment. The bill
 * stays open and owed. Only the assertions read stored rows directly. The
 * new operations' grants and a temporary, company-scoped bookkeeping role are
 * explicit fixture steps; the owner creates the cash account through the
 * signed-in account put.
 */
async function staffReceiptPayment(f, session, supplier, bill, payableAccount) {
    const ns = 'northstar.app:';
    const billType = 'custom_supplier_bill';
    const paymentType = 'custom_outgoing_funds';
    const allocation = 'custom_allocate_funds';
    const role = (name) => 'northstar.ledger:role.' + name;
    const { handle, active, pool, tenantId, environmentId } = session;
    // Fixture setup: the staff owner may use the newly published payment and
    // application. The company still needs a cash account.
    const grant = (0, staff_planning_session_js_1.planGrant)(f, (await active()).permissions);
    for (const permission of [
        paymentType + '_read',
        paymentType + '_create',
        paymentType + '_action_issue',
        paymentType + '_action_void',
        allocation + '_read',
        allocation + '_create',
        allocation + '_archive',
    ])
        await grant(ns + 'permission.' + permission);
    const { entry, operationGateway, request, invoke, scope, table, link, live, ledger, } = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
    const field = (local) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + local);
    const header = async (type, id) => {
        const column = (name) => field(type + '_' + name);
        const state = (0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type);
        const { rows } = await pool.query(`SELECT record_id AS id, revision::int, ${link(type + '_supplier')} AS supplier,
          ${column('number')} AS number, ${column('currency')} AS currency, ${state} AS state,
          trim_scale(${column('total')})::text AS total,
          trim_scale(${column('applied')})::text AS applied,
          trim_scale(${column('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live} AND record_id=$4`, [...scope, id]);
        strict_1.default.equal(rows.length, 1, 'expected one ' + type + ' ' + id);
        return rows[0];
    };
    const applications = async (archived) => (await pool.query(`SELECT record_id AS id, ${link(allocation + '_payment')} AS payment,
          ${link(allocation + '_bill')} AS bill,
          trim_scale(${field(allocation + '_amount')})::text AS amount
         FROM ${table(allocation)}
         WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3
           AND (archived_at IS NOT NULL)=$4`, [...scope, archived])).rows;
    const books = async () => (await pool.query(`SELECT
          (SELECT count(*)::int FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS entries,
          (SELECT count(*)::int FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS claims,
          (SELECT count(*)::int FROM platform.bill_clearing_settlements WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS settlements`, scope)).rows[0];
    const lines = async (id, reason) => (await pool.query(`SELECT x.entry_id::text AS entry,l.line_number::int AS n,l.account_id::text AS account,
           l.role_id AS role,l.side,l.amount::text AS amount,x.currency_code AS currency
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
         WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id,x.reason_code)=($1,$2,$3,$4,$5)
         ORDER BY l.line_number`, [...scope, id, reason])).rows;
    const net = async () => (await pool.query(`SELECT l.role_id AS role,
           sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
         WHERE (x.tenant_id,x.environment_id,x.company_id)=($1,$2,$3)
           AND l.role_id IN ($4,$5,$6)
         GROUP BY l.role_id ORDER BY l.role_id`, [...scope, role('accrued_liability'), role('cash'), role('payable')])).rows;
    // The original stock: its movement, its clearing entitlement and the
    // receipt's own journal entry, none of which a bill or payment may change.
    const stock = async () => ({
        movements: (await pool.query(`SELECT movement_id::text FROM platform.inventory_movement_facts
         WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 ORDER BY movement_id`, scope)).rows,
        entitlements: (await pool.query(`SELECT movement_id::text,clearing_account_id::text,original_entry_id::text,original_line_number
         FROM platform.stock_clearing_entitlements
         WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`, scope)).rows,
    });
    // The trusted reads the void proof uses, in a rolled-back transaction.
    const clearingState = async (movement, account) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
          set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
            return {
                open: (await db.query(`SELECT trim_scale(open_quantity)::text AS units,open_minor::text AS cents
             FROM north_star_internal.bill_lock_receipts($1,'CAD',ARRAY[$2::uuid])`, [f.company, movement])).rows,
                reconciled: (await db.query(`SELECT ledger_minor::text AS ledger,billed_minor::text AS billed,netted_minor::text AS netted,
               settled_minor::text AS settled,unbilled_minor::text AS unbilled,difference::text,
               unmatched_count::text AS unmatched
             FROM north_star_internal.bill_clearing_reconcile($1) WHERE account_id=$2 AND currency_code='CAD'`, [f.company, account])).rows,
            };
        }
        finally {
            try {
                await db.query('ROLLBACK');
            }
            finally {
                db.release();
            }
        }
    };
    const original = await stock();
    strict_1.default.equal(original.movements.length, 1, 'expected the one receipt');
    strict_1.default.equal(original.entitlements.length, 1, 'expected one entitlement');
    const receipt = original.entitlements[0];
    // Starting point: the void released the receipt in full.
    strict_1.default.deepEqual(await clearingState(receipt.movement_id, receipt.clearing_account_id), {
        open: [{ units: '5', cents: '2000' }],
        reconciled: [
            {
                ledger: '2000',
                billed: '0',
                netted: '0',
                settled: '0',
                unbilled: '2000',
                difference: '0',
                unmatched: '0',
            },
        ],
    }, 'the receipt was not free before the replacement bill');
    const start = await books();
    const draft = await header(billType, bill);
    strict_1.default.deepEqual(draft, {
        id: bill,
        revision: draft.revision,
        supplier,
        number: null,
        currency: 'CAD',
        state: ns + 'state.' + billType + '_draft',
        total: draft.total,
        applied: draft.applied,
        balance: draft.balance,
    }, 'the replacement bill is not a draft of this supplier');
    // One reviewed, confirmed issue under the current release; a retry of the
    // same command replays it.
    const issue = async (type, id, debit, credit) => {
        const before = await ledger();
        const operationId = ns + 'operation.' + type + '_action_issue';
        const { review } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, id, f.company));
        strict_1.default.match(review.summary, /^Total CAD 20\.00\./u);
        strict_1.default.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
            [debit.replaceAll('_', ' '), '', '20.00', ''],
            [credit.replaceAll('_', ' '), '', '', '20.00'],
        ].sort(), 'the ' + type + ' review did not show its two legs');
        const saved = await header(type, id);
        // SIGNED-SETTLEMENT-COMPLETE-1: confirm on the signed-in detail page.
        const confirm = await (0, staff_payment_form_js_1.checkStaffPostingReview)(f, session.visit, type, id, saved.revision, review);
        strict_1.default.deepEqual(await header(type, id), saved, 'review changed the draft');
        strict_1.default.deepEqual(await ledger(), before, 'a review posted a journal');
        const submitted = await confirm();
        const posted = await lines(id, 'openItem.issue');
        strict_1.default.equal(new Set(posted.map((l) => l.entry)).size, 1);
        strict_1.default.deepEqual(posted.map((l) => [l.role, l.side, l.amount, l.currency]).sort(), [
            [role(debit), 'D', '2000', 'CAD'],
            [role(credit), 'C', '2000', 'CAD'],
        ].sort(), 'the ' + type + ' issue did not post its two legs');
        const after = await ledger();
        strict_1.default.deepEqual(after.filter((r) => r.record_id !== id), before, 'the ' + type + ' issue changed other postings');
        await (0, staff_payment_form_js_1.retryStaffIssue)(session, operationId, submitted);
        strict_1.default.deepEqual(await ledger(), after, 'an issue retry posted again');
        const row = await header(type, id);
        strict_1.default.deepEqual(row, {
            id,
            revision: saved.revision + 1,
            supplier,
            number: row.number,
            currency: 'CAD',
            state: ns + 'state.' + type + '_open',
            total: '20',
            applied: '0',
            balance: '20',
        });
        return { row, posted };
    };
    // The replacement bill is now the receipt's one claim: it clears the
    // receipt's own account into the payable, and stores one allocation.
    const billed = await issue(billType, bill, 'accrued_liability', 'payable');
    strict_1.default.match(billed.row.number, /^SB-/u);
    strict_1.default.equal(billed.posted.find((l) => l.side === 'D')?.account, receipt.clearing_account_id, 'the bill did not clear the receipt account');
    strict_1.default.deepEqual(await books(), {
        entries: start.entries + 1,
        claims: start.claims + 1,
        settlements: start.settlements + 1,
    }, 'the bill issue did not claim the receipt once');
    const claimed = await clearingState(receipt.movement_id, receipt.clearing_account_id);
    strict_1.default.deepEqual(claimed.reconciled, [
        {
            ledger: '0',
            billed: '-2000',
            netted: '0',
            settled: '2000',
            unbilled: '0',
            difference: '0',
            unmatched: '0',
        },
    ], 'the claimed receipt does not reconcile');
    strict_1.default.deepEqual(claimed.open, [{ units: '0', cents: '0' }], 'the claimed receipt is still open for billing');
    // The published payment, paid once against the bill's supplier.
    const beforeEntry = await ledger();
    const today = await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
    const enterPayment = (name) => (0, staff_payment_form_js_1.enterStaffPayment)(f, session.visit, paymentType, {
        name,
        currency: 'CAD',
        amount: '20',
        document_date: today.rows[0].day,
    }, { relation: 'supplier', recordId: supplier });
    const payment = await enterPayment('Receipt bill payment');
    const paymentDraft = await header(paymentType, payment);
    strict_1.default.deepEqual([paymentDraft.state, paymentDraft.supplier, paymentDraft.currency], [ns + 'state.' + paymentType + '_draft', supplier, 'CAD']);
    strict_1.default.deepEqual(await ledger(), beforeEntry, 'entering a payment posted money');
    // The authorized owner can enter the payment before assigning a cash
    // account. Review must point to setup and leave this same draft usable.
    const blocked = await session.visit('/?' +
        new URLSearchParams({
            surface: ns + 'surface.' + paymentType + '_detail',
            record: payment,
            [ns + 'parameter.' + paymentType + '_get_legal_entity_scope']: f.company,
        }), new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId: ns + 'operation.' + paymentType + '_action_issue',
        recordId: payment,
        expectedRevision: String(paymentDraft.revision),
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    }));
    strict_1.default.equal(blocked.status, 422, 'missing cash account needs setup guidance');
    strict_1.default.ok(blocked.html.includes('Account setup needed') &&
        blocked.html.includes('No cash account') &&
        blocked.html.includes('Ask your bookkeeper') &&
        !/northstar\.ledger:|ledger\.unmappedRole|confirmationGrant/u.test(blocked.html), 'expected cash setup guidance without a confirmation or internal details');
    strict_1.default.deepEqual(await header(paymentType, payment), paymentDraft);
    strict_1.default.deepEqual(await ledger(), beforeEntry);
    strict_1.default.deepEqual(await applications(false), []);
    // The owner creates the cash account with the published account put,
    // under the books grant of the install seat (OWNER-SEAT-1; no fixture role).
    await (0, staff_books_start_js_1.assertSeatedBookkeeper)(pool, f.realm, session.actor.principalId, f.company);
    const cash = await (0, staff_books_start_js_1.staffPutAccounts)(f, handle, session.actor.principalId, f.company, [{ code: '1000', kind: 'cash', label: 'Cash' }], 'form');
    strict_1.default.ok(cash.cash);
    const paid = await issue(paymentType, payment, 'payable', 'cash');
    strict_1.default.match(paid.row.number, /^OUT-/u);
    strict_1.default.equal(paid.posted.find((l) => l.role === role('payable'))?.account, billed.posted.find((l) => l.role === role('payable'))?.account, 'the bill and payment used different payable accounts');
    strict_1.default.equal(billed.posted.find((l) => l.role === role('payable'))?.account, payableAccount, 'the replacement bill missed the account created by the bookkeeper');
    strict_1.default.equal(paid.posted.find((l) => l.role === role('cash'))?.account, cash.cash, 'the payment missed the cash account created by the bookkeeper');
    const settledBooks = await ledger();
    const counted = await books();
    // Apply in full: both are settled, no money moves, a retry replays.
    const applied = [];
    const check = async (state, revisions, figures) => {
        strict_1.default.deepEqual(await applications(false), applied);
        for (const prior of [billed.row, paid.row])
            strict_1.default.deepEqual(await header(prior.id === bill ? billType : paymentType, prior.id), {
                ...prior,
                revision: prior.revision + revisions,
                ...figures,
                state: ns +
                    'state.' +
                    (prior.id === bill ? billType : paymentType) +
                    '_' +
                    state,
            }, 'unexpected ' + state + ' figures on ' + prior.id);
        strict_1.default.deepEqual(await ledger(), settledBooks, 'an application posted');
    };
    const apply = (id, amount) => request(allocation + '_create', {
        recordId: payment,
        expectedRevision: paid.row.revision,
        arguments: { lines: [{ applicationId: id, target: bill, amount }] },
    });
    await strict_1.default.rejects(async () => invoke(await apply((0, node_crypto_1.randomUUID)(), '20.01')), /openItem\.exceedsBalance/u, 'paid more than the bill');
    await check('open', 0, { applied: '0', balance: '20' });
    const form = await (0, staff_payment_form_js_1.checkOpenBalances)(f, session.visit, paymentType, payment, paid.row.number, allocation, billType, bill, billed.row.number, '20');
    await check('open', 0, { applied: '0', balance: '20' });
    const applicationId = form.applicationId;
    const submittedApplication = await form.confirm();
    applied.push({ id: applicationId, payment, bill, amount: '20' });
    await check('settled', 1, { applied: '20', balance: '0' });
    await (0, staff_payment_form_js_1.retryStaffIssue)(session, ns + 'operation.' + allocation + '_create', submittedApplication);
    await check('settled', 1, { applied: '20', balance: '0' });
    // While applied, neither side can be voided.
    const voidPayment = (expectedRevision) => request(paymentType + '_action_void', {
        recordId: payment,
        expectedRevision,
        arguments: {},
    });
    await strict_1.default.rejects(async () => invoke(await voidPayment(paid.row.revision + 1)), /openItem\.notOpen/u, 'an applied payment was voided before its application was undone');
    await strict_1.default.rejects(async () => invoke(await request(billType + '_action_void', {
        recordId: bill,
        expectedRevision: billed.row.revision + 1,
        arguments: {},
    })), /openItem\.notOpen/u, 'an applied stock bill was voided before its application was undone');
    await check('settled', 1, { applied: '20', balance: '0' });
    // Unapply: the application is retired, both reopen in full, no money
    // moves; a retry replays and a new request finds nothing to undo.
    const release = (expectedRevision) => request(allocation + '_archive', {
        recordId: payment,
        expectedRevision,
        arguments: { applicationIds: [applicationId] },
    });
    // SIGNED-SETTLEMENT-COMPLETE-1: the owner releases it on the signed-in
    // payment page; the same confirmation replays the accepted release.
    const releasing = await (0, staff_payment_form_js_1.releaseOnStaffPaymentPage)(f, session, paymentType, payment, allocation, {
        applicationId,
        revision: paid.row.revision + 1,
        summary: new RegExp(`Release CAD 20(?:\\.0+)? applied from ${paid.row.number} to ${billed.row.number}\\?`, 'u'),
        unchanged: () => check('settled', 1, { applied: '20', balance: '0' }),
    });
    applied.length = 0;
    await check('open', 2, { applied: '0', balance: '20' });
    await releasing.replay();
    await check('open', 2, { applied: '0', balance: '20' });
    await strict_1.default.rejects(async () => invoke({
        ...(await release(paid.row.revision + 2)),
        idempotencyKey: releasing.requestKey,
    }), /openItem\.recordMissing/u, 'changed inputs reused the accepted release');
    await strict_1.default.rejects(async () => invoke(await release(paid.row.revision + 2)), /openItem\.recordMissing/u, 'unapplied the payment twice');
    await check('open', 2, { applied: '0', balance: '20' });
    strict_1.default.deepEqual(await applications(true), [{ id: applicationId, payment, bill, amount: '20' }], 'the original application was not retained');
    // Reverse the payment on its signed-in detail page: its issue is mirrored
    // once on the same accounts; a retry replays and a second void refuses.
    const confirmReversal = await (0, staff_payment_form_js_1.checkStaffVoidReview)(f, session, paymentType, payment, paid.row.revision + 2);
    await check('open', 2, { applied: '0', balance: '20' });
    const reversed = await confirmReversal();
    const mirror = await lines(payment, 'openItem.void');
    strict_1.default.equal(new Set(mirror.map((l) => l.entry)).size, 1);
    strict_1.default.deepEqual(mirror.map((l) => [l.n, l.account, l.role, l.side, l.amount, l.currency]), paid.posted.map((l) => [
        l.n,
        l.account,
        l.role,
        l.side === 'D' ? 'C' : 'D',
        l.amount,
        l.currency,
    ]), 'the payment void is not the exact mirror of its issue');
    const reversedBooks = await ledger();
    strict_1.default.deepEqual(reversedBooks.filter((r) => r.entry_id !== mirror[0].entry), settledBooks, 'the payment void changed other postings');
    await reversed.retry();
    await strict_1.default.rejects(async () => invoke(await voidPayment(paid.row.revision + 3)), /openItem\.notOpen/u, 'voided the payment twice');
    strict_1.default.deepEqual(await ledger(), reversedBooks, 'a void retry posted again');
    strict_1.default.deepEqual(await header(paymentType, payment), {
        ...paid.row,
        revision: paid.row.revision + 3,
        state: ns + 'state.' + paymentType + '_void',
        balance: '0',
    });
    strict_1.default.deepEqual(await header(billType, bill), {
        ...billed.row,
        revision: billed.row.revision + 2,
    });
    strict_1.default.deepEqual(await books(), { ...counted, entries: counted.entries + 1 }, 'the payment changed the receipt claim');
    // Replace the voided payment through the actual signed-in confirmation.
    // Keep the independent service issue and trust replay above as a control.
    const replacement = await enterPayment('Replacement payment');
    strict_1.default.notEqual(replacement, payment);
    const saved = await header(paymentType, replacement);
    strict_1.default.deepEqual(saved, { ...paymentDraft, id: replacement });
    const operation = ns + 'operation.' + paymentType + '_action_issue';
    const { review } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operation, replacement, f.company));
    strict_1.default.match(review.summary, /^Total CAD 20\.00\./u);
    strict_1.default.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
        ['cash', '', '', '20.00'],
        ['payable', '', '20.00', ''],
    ]);
    const confirm = await (0, staff_payment_form_js_1.checkStaffPostingReview)(f, session.visit, paymentType, replacement, saved.revision, review);
    strict_1.default.deepEqual(await header(paymentType, replacement), saved);
    strict_1.default.deepEqual(await ledger(), reversedBooks, 'entry or review posted a payment');
    const submitted = await confirm();
    const issued = await header(paymentType, replacement);
    strict_1.default.deepEqual(issued, {
        ...paid.row,
        id: replacement,
        number: issued.number,
    });
    strict_1.default.match(issued.number, /^OUT-/u);
    strict_1.default.notEqual(issued.number, paid.row.number);
    const journal = await lines(replacement, 'openItem.issue');
    strict_1.default.equal(new Set(journal.map((l) => l.entry)).size, 1);
    const amounts = (rows) => rows.map((l) => [l.n, l.account, l.role, l.side, l.amount, l.currency]);
    strict_1.default.deepEqual(amounts(journal), amounts(paid.posted));
    const postedBooks = await ledger();
    strict_1.default.deepEqual(postedBooks.filter((r) => r.entry_id !== journal[0].entry), reversedBooks);
    await (0, staff_payment_form_js_1.retryStaffIssue)(session, operation, submitted);
    strict_1.default.deepEqual(await header(paymentType, replacement), issued);
    strict_1.default.deepEqual(await ledger(), postedBooks, 'retry changed the journal');
    // Void this second payment as well, leaving the original bill open.
    const confirmVoid = await (0, staff_payment_form_js_1.checkStaffVoidReview)(f, session, paymentType, replacement, issued.revision);
    strict_1.default.deepEqual(await header(paymentType, replacement), issued);
    strict_1.default.deepEqual(await ledger(), postedBooks, 'void preview or changed revision posted');
    const voided = await confirmVoid();
    const offset = await lines(replacement, 'openItem.void');
    strict_1.default.equal(new Set(offset.map((l) => l.entry)).size, 1);
    strict_1.default.deepEqual(amounts(offset), amounts(mirror));
    const afterVoid = await ledger();
    strict_1.default.deepEqual(afterVoid.filter((r) => r.entry_id !== offset[0].entry), postedBooks);
    const finalPayment = await header(paymentType, replacement);
    strict_1.default.deepEqual(finalPayment, {
        ...issued,
        revision: issued.revision + 1,
        state: ns + 'state.' + paymentType + '_void',
        balance: '0',
    });
    await voided.retry();
    strict_1.default.deepEqual(await ledger(), afterVoid, 'retry changed the payment void journal');
    strict_1.default.deepEqual(await header(paymentType, replacement), finalPayment, 'retry changed the voided payment');
    strict_1.default.deepEqual(await books(), { ...counted, entries: counted.entries + 3 });
    strict_1.default.deepEqual(await header(billType, bill), {
        ...billed.row,
        revision: billed.row.revision + 2,
    });
    strict_1.default.deepEqual(await applications(false), []);
    // Both pairs net to zero. Only the original bill remains payable.
    strict_1.default.deepEqual(await net(), [
        { role: role('accrued_liability'), net: '0' },
        { role: role('cash'), net: '0' },
        { role: role('payable'), net: '-2000' },
    ], 'the books do not reconcile to the open bill');
    strict_1.default.deepEqual(await clearingState(receipt.movement_id, receipt.clearing_account_id), claimed, 'the payment changed the receipt clearing');
    strict_1.default.deepEqual(await stock(), original, 'the payment changed the stock');
}
