"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.staffSupplierSettlement = staffSupplierSettlement;
const staff_payment_form_js_1 = require("./staff-payment-form.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_preview_client_js_1 = require("./staff-preview-client.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_issued_invoice_js_1 = require("./staff-issued-invoice.js");
const staff_priced_receipt_js_1 = require("./staff-priced-receipt.js");
// Exercise the owner's published operations. Only the assertions read the
// stored figures and ledger directly. No stock or bank movement is implied.
async function staffSupplierSettlement(f, session, supplier, 
/** The test's explicit fixture grant of the published unapply only. */
grantRelease) {
    const { handle } = session;
    const ns = 'northstar.app:';
    const billType = 'custom_supplier_bill';
    const paymentType = 'custom_supplier_payment';
    const allocation = 'custom_supplier_allocation';
    const total = '32.47';
    const { entry, operationGateway, request, invoke, scope, table, link, live, ledger, } = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
    const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
    const field = (local) => (0, storage_js_1.physicalNameFor)('column', ns + 'field.' + local);
    const header = async (type, record) => {
        const column = (name) => field(type + '_' + name);
        const state = (0, storage_js_1.physicalNameFor)('column', ns + 'derived_state_field.machine.' + type);
        const { rows } = await f.pool.query(`SELECT record_id AS id, revision::int, ${link(type + '_supplier')} AS supplier,
          ${column('number')} AS number, ${column('currency')} AS currency, ${state} AS state,
          trim_scale(${column('total')})::text AS total,
          trim_scale(${column('applied')})::text AS applied,
          trim_scale(${column('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live} ${record ? 'AND record_id=$4' : ''}`, record ? [...scope, record] : scope);
        strict_1.default.equal(rows.length, 1, 'expected exactly one ' + type);
        return rows[0];
    };
    const applications = async () => (await f.pool.query(`SELECT record_id AS id, ${link(allocation + '_payment')} AS payment,
          ${link(allocation + '_bill')} AS bill,
          trim_scale(${field(allocation + '_amount')})::text AS amount
         FROM ${table(allocation)} WHERE ${live}
         ORDER BY ${field(allocation + '_amount')}`, scope)).rows;
    const today = await f.pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
    const terms = { currency: 'CAD', document_date: today.rows[0].day };
    const initial = await ledger();
    const bill = await create(billType, { name: 'Supplier charges', ...terms }, { supplier });
    for (const [line_number, item, amount] of [
        ['1', 'Inspection', '12.34'],
        ['2', 'Handling', '20.13'],
    ])
        await create(billType + '_lines', { line_number, item, amount }, { parent: bill });
    const payment = await create(paymentType, { name: 'Payment', ...terms, amount: total }, { supplier });
    strict_1.default.deepEqual(await ledger(), initial, 'drafts posted a journal');
    const issue = async (type, id, prefix, debit, credit, party = supplier, value = total) => {
        const before = await ledger();
        const operationId = ns + 'operation.' + type + '_action_issue';
        const { review } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, id, f.company));
        strict_1.default.ok(review.summary.startsWith('Total CAD ' + value + '.'));
        strict_1.default.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
            [debit, '', value, ''],
            [credit, '', '', value],
        ].sort());
        strict_1.default.deepEqual(await ledger(), before, 'preview posted a journal');
        // SIGNED-SETTLEMENT-COMPLETE-1: the owner confirms the issue on the
        // signed-in detail page. The service review above only supplies the
        // expected summary and rows; its grant is never submitted.
        const draft = await header(type, id);
        const confirm = await (0, staff_payment_form_js_1.checkStaffPostingReview)(f, session.visit, type, id, draft.revision, review);
        strict_1.default.deepEqual(await header(type, id), draft, 'review changed the draft');
        strict_1.default.deepEqual(await ledger(), before, 'form review posted a journal');
        const submitted = await confirm();
        const row = await header(type, id);
        strict_1.default.match(row.number, prefix);
        strict_1.default.deepEqual(row, {
            id,
            revision: draft.revision + 1,
            supplier: party,
            number: row.number,
            currency: 'CAD',
            state: ns + 'state.' + type + '_open',
            total: value,
            applied: '0',
            balance: value,
        });
        const after = await ledger();
        strict_1.default.deepEqual(after.filter((r) => r.record_id !== id), before);
        const legs = after.filter((r) => r.record_id === id);
        const common = {
            entry_id: legs[0]?.entry_id,
            record_id: id,
            reason_code: 'openItem.issue',
            entry_kind: 'posting',
            currency_code: 'CAD',
            amount: value.replace('.', ''),
        };
        const role = 'northstar.ledger:role.';
        strict_1.default.deepEqual(legs, [
            { ...common, role_id: role + debit, side: 'D' },
            { ...common, role_id: role + credit, side: 'C' },
        ].sort((a, b) => a.role_id.localeCompare(b.role_id)));
        await (0, staff_payment_form_js_1.retryStaffIssue)(session, operationId, submitted);
        strict_1.default.deepEqual(await ledger(), after, 'issue replay changed the books');
        strict_1.default.deepEqual(await header(type, id), row);
        return row;
    };
    const billed = await issue(billType, bill, /^SB-0*1$/u, 'expense', 'payable');
    const paid = await issue(paymentType, payment, /^SP-0*1$/u, 'payable', 'cash');
    const posted = await ledger();
    strict_1.default.equal(posted.length, initial.length + 4);
    const accounts = await f.pool.query(`SELECT DISTINCT l.account_id FROM platform.ledger_entries x
       JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
       WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
       AND x.record_id IN ($4,$5) AND l.role_id='northstar.ledger:role.payable'`, [...scope, bill, payment]);
    strict_1.default.equal(accounts.rowCount, 1, 'the two journals used different payable accounts');
    const expected = [];
    const check = async (applied, balance, state) => {
        strict_1.default.deepEqual(await applications(), expected);
        for (const [type, prior] of [
            [billType, billed],
            [paymentType, paid],
        ])
            strict_1.default.deepEqual(await header(type), {
                ...prior,
                revision: prior.revision + expected.length,
                applied,
                balance,
                state: ns + 'state.' + type + '_' + state,
            });
        strict_1.default.deepEqual(await ledger(), posted, 'application changed the ledger');
    };
    const allocate = (id, amount) => request(allocation + '_create', {
        recordId: payment,
        expectedRevision: paid.revision + expected.length,
        arguments: { lines: [{ applicationId: id, target: bill, amount }] },
    });
    await check('0', total, 'open');
    for (const [amount, applied, balance, state] of [
        ['12.34', '12.34', '20.13', 'partially_settled'],
        ['20.13', total, '0', 'settled'],
    ]) {
        if (balance !== '0') {
            // Lose the allocation readback only after a separate connection sees
            // the committed partial payment. Both balances still permit a duplicate.
            let failures = 0;
            let line = '';
            const surface = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle, {
                async narrow({ definition }) {
                    if (line &&
                        !failures &&
                        definition.queryType === 'get' &&
                        definition.sourceEntityId === ns + 'entity.' + allocation &&
                        (await applications()).some((row) => row.id === line)) {
                        failures++;
                        throw new Error('lost partial application readback');
                    }
                    const filter = {
                        kind: 'booleanPredicate',
                        schemaVersion: 'v6',
                        value: true,
                    };
                    return {
                        filter,
                        filterPlan: {
                            costClass: 'tenantBoundedScan',
                            kind: 'predicateLoweringPlan',
                            positionProfileVersion: index_js_1.PREDICATE_POSITION_PROFILE_VERSION,
                            predicateDigest: (0, index_js_1.canonicalizeAndHash)(filter).contentHash,
                            root: { kind: 'booleanPredicate', value: true },
                            schemaVersion: index_js_1.PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
                        },
                    };
                },
            });
            const path = '/?' +
                new URLSearchParams({
                    surface: ns + 'surface.' + paymentType + '_detail',
                    record: payment,
                    [ns + 'parameter.' + paymentType + '_get_legal_entity_scope']: f.company,
                    openBalances: '1',
                });
            const submit = (fields) => surface.entry.run({}, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, path, fields, surface));
            const selection = {
                operationId: ns + 'operation.' + allocation + '_create',
                expectedRevision: String(paid.revision),
                balanceTarget: bill,
                balanceAmount: amount,
            };
            const preview = await submit({ ...selection, paymentAction: 'review' });
            strict_1.default.equal(preview.statusCode, 200);
            line = (0, staff_preview_client_js_1.field)(preview.html, 'applicationId');
            const confirm = {
                ...selection,
                paymentAction: 'apply',
                applicationId: line,
                confirmationGrant: (0, staff_preview_client_js_1.field)(preview.html, 'confirmationGrant'),
            };
            const interrupted = await submit(confirm);
            strict_1.default.equal(failures, 1);
            expected.push({ id: line, payment, bill, amount });
            await check(applied, balance, state);
            strict_1.default.equal(interrupted.statusCode, 503);
            strict_1.default.match(interrupted.html, /data-diagnostic-code="OPERATION_UNAVAILABLE"/u);
            strict_1.default.match(interrupted.html, /Check the record/u);
            strict_1.default.doesNotMatch(interrupted.html, /Preview this operation again/u);
            const replay = await submit(confirm);
            strict_1.default.equal(replay.statusCode, 303);
            strict_1.default.equal(replay.location, path);
            await check(applied, balance, state);
            await strict_1.default.rejects(async () => invoke(await allocate((0, node_crypto_1.randomUUID)(), '20.14')), /openItem\.exceedsBalance/u);
            await check(applied, balance, state);
        }
        else {
            // SIGNED-SETTLEMENT-COMPLETE-1: the remainder through the same
            // signed-in application form; the bill already shows one application.
            const form = await (0, staff_payment_form_js_1.checkOpenBalances)(f, session.visit, paymentType, payment, paid.number, allocation, billType, bill, billed.number, amount, undefined, 2);
            await check('12.34', '20.13', 'partially_settled');
            const submitted = await form.confirm();
            expected.push({ id: form.applicationId, payment, bill, amount });
            await check(applied, balance, state);
            await (0, staff_payment_form_js_1.retryStaffIssue)(session, ns + 'operation.' + allocation + '_create', submitted);
            await check(applied, balance, state);
        }
    }
    // Two open bills have identical amounts and currency. The owner can
    // apply a smaller payment only to the bill of its stored supplier.
    const another = await create('party', { number: 'S-03', name: 'Supplier C' });
    const newBill = async (party, prefix) => {
        const id = await create(billType, { name: 'Additional charge', ...terms }, { supplier: party });
        await create(billType + '_lines', { line_number: '1', item: 'Service', amount: total }, { parent: id });
        return issue(billType, id, prefix, 'expense', 'payable', party);
    };
    const unrelated = await newBill(another, /^SB-0*2$/u);
    const selected = await newBill(supplier, /^SB-0*3$/u);
    const smaller = '12.33';
    const paymentId = await create(paymentType, { name: 'Part payment', ...terms, amount: smaller }, { supplier });
    const partial = await issue(paymentType, paymentId, /^SP-0*2$/u, 'payable', 'cash', supplier, smaller);
    const before = await ledger();
    // SIGNED-SETTLEMENT-COMPLETE-1: the engine refuses on its own what the
    // form below never offers: more than the payment holds, and a bill of
    // another supplier with the same amount and currency.
    const direct = (target, amount) => request(allocation + '_create', {
        recordId: paymentId,
        expectedRevision: partial.revision,
        arguments: { lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target, amount }] },
    });
    await strict_1.default.rejects(async () => invoke(await direct(selected.id, '12.34')), /openItem\.exceedsBalance/u, 'applied more than the payment holds');
    await strict_1.default.rejects(async () => invoke(await direct(unrelated.id, '12.33')), /openItem\.counterpartyMismatch/u, 'applied a payment to another supplier');
    const form = await (0, staff_payment_form_js_1.checkOpenBalances)(f, session.visit, paymentType, paymentId, partial.number, allocation, billType, selected.id, selected.number, smaller, {
        balance: total,
        otherPartyDocument: unrelated.id,
        overPayment: '12.34',
    });
    strict_1.default.deepEqual(await applications(), expected);
    strict_1.default.deepEqual(await header(paymentType, paymentId), partial);
    strict_1.default.deepEqual(await header(billType, selected.id), selected);
    strict_1.default.deepEqual(await header(billType, unrelated.id), unrelated);
    strict_1.default.deepEqual(await ledger(), before);
    const submitted = await form.confirm();
    expected.unshift({
        id: form.applicationId,
        payment: paymentId,
        bill: selected.id,
        amount: smaller,
    });
    const reconciled = async () => {
        strict_1.default.deepEqual(await applications(), expected);
        strict_1.default.deepEqual(await header(paymentType, paymentId), {
            ...partial,
            revision: partial.revision + 1,
            state: ns + 'state.' + paymentType + '_settled',
            applied: smaller,
            balance: '0',
        });
        strict_1.default.deepEqual(await header(billType, selected.id), {
            ...selected,
            revision: selected.revision + 1,
            state: ns + 'state.' + billType + '_partially_settled',
            applied: smaller,
            balance: '20.14',
        });
        strict_1.default.deepEqual(await header(billType, unrelated.id), unrelated);
        strict_1.default.deepEqual(await ledger(), before);
    };
    await reconciled();
    await (0, staff_payment_form_js_1.retryStaffIssue)(session, ns + 'operation.' + allocation + '_create', submitted);
    await reconciled();
    // BUILDER-UNAPPLY-FORM-EVIDENCE-1: release that one application from the
    // published payment page over the signed-in transport. Only the
    // assertions read stored rows, approvals and the books directly.
    const released = form.applicationId;
    const { applyId, paymentPage, appliedPage, forms, diagnostic, releaseApprovals, sendOn, } = (0, staff_payment_form_js_1.paymentReleasePage)(f, session, paymentType, paymentId, allocation);
    const appliedSection = async () => {
        const page = await session.visit(appliedPage);
        strict_1.default.equal(page.status, 200);
        const section = page.html.match(/<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u)?.[1];
        strict_1.default.ok(section, 'missing applied amounts');
        strict_1.default.ok(section.includes('<td>' + selected.number + '</td>'));
        strict_1.default.ok(section.includes('<td>CAD ' + smaller + '</td>'));
        return section;
    };
    const settledPayment = await header(paymentType, paymentId);
    const settledBill = await header(billType, selected.id);
    const books = await ledger();
    const unchanged = async () => {
        strict_1.default.deepEqual(await applications(), expected);
        strict_1.default.deepEqual(await header(paymentType, paymentId), settledPayment);
        strict_1.default.deepEqual(await header(billType, selected.id), settledBill);
        strict_1.default.deepEqual(await header(billType, unrelated.id), unrelated);
        strict_1.default.deepEqual(await ledger(), books, 'a refused release posted');
    };
    // Without the unapply permission nothing is offered, and a review sent
    // anyway is refused by current policy before any read or grant.
    strict_1.default.doesNotMatch(await appliedSection(), /Correction|unapplyReview/u);
    const forged = new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId: applyId,
        paymentAction: 'unapplyReview',
        expectedRevision: String(settledPayment.revision),
        applicationId: released,
    });
    const refusedReview = await session.visit(appliedPage, forged);
    strict_1.default.equal(refusedReview.status, 403);
    strict_1.default.equal(diagnostic(refusedReview.html), 'OPERATION_PERMISSION_DENIED');
    await unchanged();
    await grantRelease();
    const offered = forms(await appliedSection());
    strict_1.default.equal(offered.length, 1, 'one release per verified application');
    const release = offered[0];
    strict_1.default.equal(release.action, appliedPage);
    strict_1.default.ok(release.fields.get('_csrf'));
    strict_1.default.deepEqual([...release.fields.entries()].filter(([name]) => name !== '_csrf'), [
        ['operationId', applyId],
        ['paymentAction', 'unapplyReview'],
        ['expectedRevision', String(settledPayment.revision)],
        ['applicationId', released],
    ]);
    const refuse = async (fields, change, reason) => {
        const altered = new URLSearchParams(fields);
        for (const [name, value] of Object.entries(change))
            altered.set(name, value);
        const result = await session.visit(appliedPage, altered);
        strict_1.default.equal(result.status, 422, JSON.stringify(change));
        strict_1.default.equal(diagnostic(result.html), reason, JSON.stringify(change));
        await unchanged();
    };
    // Only a shown row of this payment, at its current revision.
    const other = expected.find((row) => row.payment !== paymentId);
    strict_1.default.ok(other);
    for (const applicationId of [(0, node_crypto_1.randomUUID)(), other.id])
        await refuse(release.fields, { applicationId }, 'OPERATION_INPUT_INVALID');
    await refuse(release.fields, { expectedRevision: String(settledPayment.revision - 1) }, 'OPERATION_CONFIRMATION_STALE');
    const reviewed = await session.visit(appliedPage, release.fields);
    strict_1.default.equal(reviewed.status, 200, 'could not review the release');
    strict_1.default.ok(reviewed.html.includes('Release CAD ' +
        smaller +
        ' applied from ' +
        partial.number +
        ' to ' +
        selected.number +
        '?'));
    strict_1.default.match(reviewed.html, new RegExp(`<td[^>]*>CAD ${smaller.replaceAll('.', '\\.')}</td>`, 'u'));
    await unchanged();
    const [confirm, ...extra] = forms(reviewed.html);
    strict_1.default.ok(confirm && !extra.length);
    strict_1.default.equal(confirm.action, appliedPage);
    strict_1.default.equal(confirm.fields.get('paymentAction'), 'unapply');
    strict_1.default.equal(confirm.fields.get('applicationId'), released);
    strict_1.default.equal(confirm.fields.has('releaseKey'), false);
    strict_1.default.ok(confirm.fields.get('confirmationGrant'));
    strict_1.default.deepEqual(await releaseApprovals(), []);
    const send = sendOn(reviewed.instance);
    const rewritten = new URLSearchParams(confirm.fields);
    rewritten.set('releaseKey', released);
    const changedKey = await send(rewritten);
    strict_1.default.equal(changedKey.status, 422);
    strict_1.default.equal(diagnostic(changedKey.html), 'OPERATION_INPUT_INVALID');
    await unchanged();
    // A confirmation for another application is not this person's decision.
    const tampered = new URLSearchParams(confirm.fields);
    tampered.set('applicationId', other.id);
    const forgedConfirm = await send(tampered);
    strict_1.default.equal(forgedConfirm.status, 422);
    strict_1.default.equal(diagnostic(forgedConfirm.html), 'OPERATION_CONFIRMATION_STALE');
    await unchanged();
    const accepted = await send(confirm.fields);
    strict_1.default.equal(accepted.status, 303, 'the release was not accepted');
    const remaining = expected.filter((row) => row.id !== released);
    strict_1.default.equal(remaining.length, expected.length - 1);
    const releasedState = async () => {
        strict_1.default.deepEqual(await applications(), remaining);
        const stored = await f.pool.query(`SELECT archived_at IS NOT NULL AS archived
         FROM ${table(allocation)}
        WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`, [...scope, released]);
        strict_1.default.deepEqual(stored.rows, [{ archived: true }]);
        // Both balances reopen in full; nothing else moves, and no journal posts.
        strict_1.default.deepEqual(await header(paymentType, paymentId), {
            ...partial,
            revision: settledPayment.revision + 1,
        });
        strict_1.default.deepEqual(await header(billType, selected.id), {
            ...selected,
            revision: settledBill.revision + 1,
        });
        strict_1.default.deepEqual(await header(billType, unrelated.id), unrelated);
        strict_1.default.deepEqual(await ledger(), books, 'the release posted a journal');
    };
    await releasedState();
    const approvals = await releaseApprovals();
    strict_1.default.equal(approvals.length, 1);
    strict_1.default.equal(approvals[0].request_key, approvals[0].grant_id, 'the release retry key is not the verified grant');
    strict_1.default.ok(approvals[0].invocation_id && approvals[0].consumed);
    // Resending the same confirmation replays the accepted release.
    const replay = await send(confirm.fields);
    strict_1.default.equal(replay.status, 303, 'the release replay was refused');
    await releasedState();
    strict_1.default.deepEqual(await releaseApprovals(), approvals);
    // A new request for the released row finds nothing left to release.
    await strict_1.default.rejects(async () => invoke(await request(allocation + '_archive', {
        recordId: paymentId,
        expectedRevision: settledPayment.revision + 1,
        arguments: { applicationIds: [released] },
    })), /openItem\./u, 'released an application twice');
    await releasedState();
    strict_1.default.deepEqual(await releaseApprovals(), approvals);
    // A new review of the old row is stale, and the page offers balances again.
    const again = await session.visit(appliedPage, release.fields);
    strict_1.default.equal(again.status, 422);
    strict_1.default.equal(diagnostic(again.html), 'OPERATION_CONFIRMATION_STALE');
    const reopened = await session.visit(paymentPage);
    strict_1.default.equal(reopened.status, 200);
    strict_1.default.match(reopened.html, /Show open balances/u);
    strict_1.default.doesNotMatch(reopened.html, /Show applied amounts/u);
    await releasedState();
}
