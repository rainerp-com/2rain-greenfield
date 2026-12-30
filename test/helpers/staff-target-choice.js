"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.payFromSecondSameNamedCredit = payFromSecondSameNamedCredit;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_books_start_js_1 = require("./staff-books-start.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_payment_form_js_1 = require("./staff-payment-form.js");
const ns = 'northstar.app:';
/**
 * OPEN-ITEM-TARGET-FORM-1: through the signed-in record page only, a refund
 * is paid from the SECOND of two issued credits that share one name. The
 * picker tells them apart by their visible issued numbers; the review names
 * the chosen credit with its current and remaining balance; the confirmed
 * form posts one payout and one application against that credit; a retry on
 * the issuing pilot returns the same result; the first credit, and every
 * row the bench already settled, stay as they were.
 */
async function payFromSecondSameNamedCredit(f, session, bench) {
    const { visit, handle } = session;
    const { creditType, refundType, customer, terms, header } = bench;
    const role = 'northstar.ledger:role.';
    const kept = await bench.untouched();
    // ---- setup: two credits of one name, issued as the bench issues credits
    const issueCredit = async (id, total) => {
        const { entry, operationGateway } = bench.commands();
        const operationId = ns + 'operation.' + creditType + '_action_issue';
        const { review } = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, id, f.company));
        // SIGNED-SETTLEMENT-COMPLETE-1: confirmed on the signed-in detail page.
        const saved = await header(creditType, id);
        const confirm = await (0, staff_payment_form_js_1.checkStaffPostingReview)(f, visit, creditType, id, saved.revision, review);
        await (0, staff_payment_form_js_1.retryStaffIssue)(session, operationId, await confirm());
        const row = await header(creditType, id);
        strict_1.default.deepEqual([row.state, row.total, row.applied, row.balance], [ns + 'state.' + creditType + '_open', total, '0', total]);
        strict_1.default.ok(row.number, 'an issued credit has no number');
        return row;
    };
    const twin = (amount) => bench.create(creditType, { name: 'Advance', ...terms, amount }, { customer });
    const first = await issueCredit(await twin('15'), '15');
    const second = await issueCredit(await twin('25'), '25');
    strict_1.default.notEqual(first.number, second.number);
    const refund = await bench.create(refundType, { name: 'Refund from the second advance', ...terms, amount: '12' }, { customer });
    const draft = await header(refundType, refund);
    strict_1.default.equal(draft.number, null);
    const before = {
        ledger: await bench.commands().ledger(),
        applications: await bench.applications(),
    };
    // ---- the signed-in record page and its posted forms
    const operationId = ns + 'operation.' + refundType + '_action_issue';
    const detailFor = (record) => '/?' +
        new URLSearchParams({
            surface: ns + 'surface.' + refundType + '_detail',
            record,
            [ns + 'parameter.' + refundType + '_get_legal_entity_scope']: f.company,
        });
    const detail = detailFor(refund);
    const post = (fields, target = draft) => visit(detailFor(target.id), new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        operationId,
        recordId: target.id,
        expectedRevision: String(target.revision),
        ...fields,
    }));
    const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
    const nothingYet = async (why) => {
        strict_1.default.deepEqual(await header(refundType, refund), draft, why);
        strict_1.default.deepEqual(await header(creditType, first.id), first, why);
        strict_1.default.deepEqual(await header(creditType, second.id), second, why);
        strict_1.default.deepEqual(await bench.applications(), before.applications, why);
        strict_1.default.deepEqual(await bench.commands().ledger(), before.ledger, why);
    };
    // The issue asks for a credit first: both are offered, by name and number.
    const key = (0, node_crypto_1.randomUUID)();
    const choice = await post({ idempotencyKey: key });
    strict_1.default.equal(choice.status, 200, 'Unexpected choice response');
    strict_1.default.ok(choice.html.includes('data-confirmation-step="choose-source"'));
    const offered = [
        ...choice.html.matchAll(/<input type="radio" name="targetIssueSource" value="([^"]+)"[^>]*>\s*([^<]*)</gu),
    ].map(([, id, label]) => ({ id: id, label: label.trim() }));
    const twins = offered.filter((option) => [first.id, second.id].includes(option.id));
    strict_1.default.deepEqual([first, second].map((row) => twins.find((option) => option.id === row.id)?.label), ['Advance · ' + first.number, 'Advance · ' + second.number], 'the two same-named credits were not told apart by number');
    const visibleText = choice.html.replace(/<[^>]*>/gu, ' ');
    for (const id of [first.id, second.id, refund])
        strict_1.default.ok(!visibleText.includes(id), 'the picker showed a record ID');
    strict_1.default.ok(!choice.html.includes('confirmationGrant'));
    await nothingYet('choosing a credit wrote something');
    // The second credit: its review names it, its balance and what remains.
    strict_1.default.ok(hidden(choice.html, 'idempotencyKey') === key);
    const reviewed = await post({
        idempotencyKey: key,
        targetIssueSource: second.id,
    });
    strict_1.default.equal(reviewed.status, 200, 'Unexpected reviewed response');
    strict_1.default.ok(reviewed.html.includes('data-confirmation-step="preview"'));
    strict_1.default.ok(reviewed.html.includes(`Apply CAD 12.00 from ${second.number}. Available CAD 25.00. Remaining CAD 13.00.`), 'the review did not name the second credit and its balances');
    strict_1.default.ok(!reviewed.html.includes(String(first.number)));
    strict_1.default.equal(hidden(reviewed.html, 'targetIssueSource'), second.id);
    const confirmationGrant = hidden(reviewed.html, 'confirmationGrant');
    const idempotencyKey = hidden(reviewed.html, 'idempotencyKey');
    strict_1.default.ok(confirmationGrant && idempotencyKey);
    await nothingYet('a review wrote something');
    // The test server alternates its two pilots per request, and each signs
    // its own confirmations: one page between sends the confirmation back to
    // the pilot that reviewed it (as staff-receipt-payable does).
    const alignTo = async (page) => {
        const between = await visit(detail);
        strict_1.default.equal(between.status, 200);
        strict_1.default.notEqual(between.instance, page.instance);
    };
    const confirm = () => post({
        confirmationGrant,
        idempotencyKey,
        targetIssueSource: second.id,
    });
    await alignTo(reviewed);
    const confirmed = await confirm();
    strict_1.default.equal(confirmed.instance, reviewed.instance);
    strict_1.default.ok(confirmed.status >= 200 && confirmed.status < 400, 'Unexpected confirmed response');
    // One payout, one application, from the second credit only.
    const paid = await header(refundType, refund);
    strict_1.default.deepEqual([paid.state, paid.total, paid.applied, paid.balance], [ns + 'state.' + refundType + '_settled', '12', '12', '0']);
    const applied = (await bench.applications()).filter((row) => row.refund === refund);
    strict_1.default.equal(typeof applied[0]?.id, 'string');
    strict_1.default.deepEqual(applied, [{ id: applied[0].id, credit: second.id, refund, amount: '12' }], 'the payout was not applied once from the second credit');
    strict_1.default.deepEqual((await bench.applications()).filter((row) => row.refund !== refund), before.applications, 'the payout moved another application');
    const settled = {
        ...second,
        revision: second.revision + 1,
        applied: '12',
        balance: '13',
        state: ns + 'state.' + creditType + '_partially_settled',
    };
    strict_1.default.deepEqual(await header(creditType, second.id), settled);
    strict_1.default.deepEqual(await header(creditType, first.id), first, 'the first same-named credit moved');
    const posted = await bench.commands().ledger();
    const legs = posted.filter((r) => r.record_id === refund);
    strict_1.default.deepEqual(legs.map((r) => [r.role_id, r.side, r.amount, r.reason_code]).sort(), [
        [role + 'cash', 'C', '1200', 'openItem.issue'],
        [role + 'receivable', 'D', '1200', 'openItem.issue'],
    ]);
    strict_1.default.deepEqual(posted.filter((r) => r.record_id !== refund), before.ledger, 'the payout touched other journals');
    const after = {
        refund: paid,
        applications: await bench.applications(),
        ledger: posted,
    };
    const unchanged = async (why) => {
        strict_1.default.deepEqual(await header(refundType, refund), after.refund, why);
        strict_1.default.deepEqual(await header(creditType, second.id), settled, why);
        strict_1.default.deepEqual(await header(creditType, first.id), first, why);
        strict_1.default.deepEqual(await bench.applications(), after.applications, why);
        strict_1.default.deepEqual(await bench.commands().ledger(), after.ledger, why);
        strict_1.default.deepEqual(await bench.untouched(), kept, why);
    };
    await unchanged('the confirmed payout moved the settled bench');
    // Another pilot cannot verify this confirmation; the issuing pilot
    // returns the one accepted result, and nothing is written again.
    const replay = await confirm();
    strict_1.default.notEqual(replay.instance, reviewed.instance);
    // TASKS-SURVIVE-1: another pilot answers that the review expired.
    strict_1.default.ok(replay.html.includes(staff_payment_form_js_1.EXPIRED_REVIEW));
    await unchanged('another pilot accepted the confirmation');
    const retried = await confirm();
    strict_1.default.equal(retried.instance, reviewed.instance);
    strict_1.default.equal(retried.status, confirmed.status, 'Unexpected retried response');
    await unchanged('the same-pilot retry wrote again');
    // A second cash account makes the posting ambiguous, as in a starter
    // chart with cash and a bank account. The person picks one of them before
    // the review (MONEY-TO-BANK-1): none is chosen for them, nothing is written,
    // and the review names the picked one.
    const principal = session.actor.principalId;
    await (0, staff_books_start_js_1.assertSeatedBookkeeper)(f.pool, f.realm, principal, f.company);
    const bank = await (0, staff_books_start_js_1.staffPutAccounts)(f, handle, principal, f.company, [{ code: '1010', kind: 'cash', label: 'Bank' }], 'form');
    strict_1.default.ok(bank.cash);
    const nextId = await bench.create(refundType, { name: 'Another refund', ...terms, amount: '5' }, { customer });
    const next = await header(refundType, nextId);
    const asked = await post({ idempotencyKey: (0, node_crypto_1.randomUUID)(), targetIssueSource: second.id }, next);
    strict_1.default.equal(asked.status, 200, 'Unexpected account choice response');
    strict_1.default.ok(asked.html.includes('data-confirmation-step="choose-cash-account"') &&
        !asked.html.includes('confirmationGrant') &&
        !asked.html.includes('northstar.ledger:'), 'expected the account choice, without a grant');
    const accounts = [
        ...asked.html.matchAll(/<input type="radio" name="cashAccount" value="([^"]+)"([^>]*)>\s*([^<]*)</gu),
    ].map(([, id, more, label]) => ({ id, more, label: label.trim() }));
    strict_1.default.equal(accounts.length, 2, 'both cash accounts are offered');
    strict_1.default.ok(accounts.every((account) => !account.more.includes('checked')), 'a cash account was chosen for the person');
    strict_1.default.equal(accounts.find(({ id }) => id === bank.cash)?.label, '1010 Bank');
    strict_1.default.ok(!asked.html.replace(/<[^>]*>/gu, ' ').includes(bank.cash), 'the choice showed an account ID');
    strict_1.default.equal(hidden(asked.html, 'targetIssueSource'), second.id);
    strict_1.default.deepEqual(await header(refundType, nextId), next);
    await unchanged('choosing an account changed the settled records');
    const picked = await post({
        idempotencyKey: hidden(asked.html, 'idempotencyKey'),
        targetIssueSource: second.id,
        cashAccount: bank.cash,
    }, next);
    strict_1.default.equal(picked.status, 200, 'Unexpected review of the picked account');
    strict_1.default.ok(picked.html.includes('data-confirmation-step="preview"') &&
        picked.html.includes('1010 Bank'), 'the review does not name the picked account');
    strict_1.default.equal(hidden(picked.html, 'cashAccount'), bank.cash);
    strict_1.default.deepEqual(await header(refundType, nextId), next);
    await unchanged('a review of the picked account wrote something');
}
