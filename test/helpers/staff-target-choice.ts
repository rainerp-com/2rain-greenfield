import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  assertSeatedBookkeeper,
  staffPutAccounts,
} from './staff-books-start.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import type { staffBillingCommands } from './staff-issued-invoice.js';
import type { planningSession } from './staff-planning-session.js';
import {
  EXPIRED_REVIEW,
  checkStaffPostingReview,
  retryStaffIssue,
} from './staff-payment-form.js';

const ns = 'northstar.app:';
type Session = Awaited<ReturnType<typeof planningSession>>;
type Commands = Awaited<ReturnType<typeof staffBillingCommands>>;
type Page = Awaited<ReturnType<Session['visit']>>;
type Row = Record<string, unknown> & {
  readonly id: string;
  readonly revision: number;
  readonly number: string | null;
};

/** What the settlement bench already holds, read and written as it does. */
export interface TargetChoiceBench {
  readonly creditType: string;
  readonly refundType: string;
  readonly customer: string;
  readonly terms: Readonly<Record<string, string>>;
  readonly commands: () => Pick<
    Commands,
    'entry' | 'operationGateway' | 'invoke' | 'ledger'
  >;
  readonly create: (
    type: string,
    values: Record<string, string>,
    links: Record<string, string>,
  ) => Promise<string>;
  readonly header: (type: string, id?: string) => Promise<Row>;
  readonly applications: () => Promise<Record<string, unknown>[]>;
  /** Rows the choice must leave exactly as they are. */
  readonly untouched: () => Promise<unknown>;
}

/**
 * OPEN-ITEM-TARGET-FORM-1: through the signed-in record page only, a refund
 * is paid from the SECOND of two issued credits that share one name. The
 * picker tells them apart by their visible issued numbers; the review names
 * the chosen credit with its current and remaining balance; the confirmed
 * form posts one payout and one application against that credit; a retry on
 * the issuing pilot returns the same result; the first credit, and every
 * row the bench already settled, stay as they were.
 */
export async function payFromSecondSameNamedCredit(
  f: BrowserStaffFixture,
  session: Session,
  bench: TargetChoiceBench,
) {
  const { visit, handle } = session;
  const { creditType, refundType, customer, terms, header } = bench;
  const role = 'northstar.ledger:role.';
  const kept = await bench.untouched();

  // ---- setup: two credits of one name, issued as the bench issues credits
  const issueCredit = async (id: string, total: string) => {
    const { entry, operationGateway } = bench.commands();
    const operationId = ns + 'operation.' + creditType + '_action_issue';
    const { review } = await entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        f.company,
      ),
    );
    // SIGNED-SETTLEMENT-COMPLETE-1: confirmed on the signed-in detail page.
    const saved = await header(creditType, id);
    const confirm = await checkStaffPostingReview(
      f,
      visit,
      creditType,
      id,
      saved.revision,
      review,
    );
    await retryStaffIssue(session, operationId, await confirm());
    const row = await header(creditType, id);
    assert.deepEqual(
      [row.state, row.total, row.applied, row.balance],
      [ns + 'state.' + creditType + '_open', total, '0', total],
    );
    assert.ok(row.number, 'an issued credit has no number');
    return row;
  };
  const twin = (amount: string) =>
    bench.create(
      creditType,
      { name: 'Advance', ...terms, amount },
      { customer },
    );
  const first = await issueCredit(await twin('15'), '15');
  const second = await issueCredit(await twin('25'), '25');
  assert.notEqual(first.number, second.number);
  const refund = await bench.create(
    refundType,
    { name: 'Refund from the second advance', ...terms, amount: '12' },
    { customer },
  );
  const draft = await header(refundType, refund);
  assert.equal(draft.number, null);
  const before = {
    ledger: await bench.commands().ledger(),
    applications: await bench.applications(),
  };

  // ---- the signed-in record page and its posted forms
  const operationId = ns + 'operation.' + refundType + '_action_issue';
  const detailFor = (record: string) =>
    '/?' +
    new URLSearchParams({
      surface: ns + 'surface.' + refundType + '_detail',
      record,
      [ns + 'parameter.' + refundType + '_get_legal_entity_scope']: f.company,
    });
  const detail = detailFor(refund);
  const post = (fields: Record<string, string>, target = draft) =>
    visit(
      detailFor(target.id),
      new URLSearchParams({
        _csrf: csrf(handle),
        operationId,
        recordId: target.id,
        expectedRevision: String(target.revision),
        ...fields,
      }),
    );
  const hidden = (html: string, name: string) =>
    new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
  const nothingYet = async (why: string) => {
    assert.deepEqual(await header(refundType, refund), draft, why);
    assert.deepEqual(await header(creditType, first.id), first, why);
    assert.deepEqual(await header(creditType, second.id), second, why);
    assert.deepEqual(await bench.applications(), before.applications, why);
    assert.deepEqual(await bench.commands().ledger(), before.ledger, why);
  };

  // The issue asks for a credit first: both are offered, by name and number.
  const key = randomUUID();
  const choice = await post({ idempotencyKey: key });
  assert.equal(choice.status, 200, 'Unexpected choice response');
  assert.ok(choice.html.includes('data-confirmation-step="choose-source"'));
  const offered = [
    ...choice.html.matchAll(
      /<input type="radio" name="targetIssueSource" value="([^"]+)"[^>]*>\s*([^<]*)</gu,
    ),
  ].map(([, id, label]) => ({ id: id!, label: label!.trim() }));
  const twins = offered.filter((option) =>
    [first.id, second.id].includes(option.id),
  );
  assert.deepEqual(
    [first, second].map(
      (row) => twins.find((option) => option.id === row.id)?.label,
    ),
    ['Advance · ' + first.number, 'Advance · ' + second.number],
    'the two same-named credits were not told apart by number',
  );
  const visibleText = choice.html.replace(/<[^>]*>/gu, ' ');
  for (const id of [first.id, second.id, refund])
    assert.ok(!visibleText.includes(id), 'the picker showed a record ID');
  assert.ok(!choice.html.includes('confirmationGrant'));
  await nothingYet('choosing a credit wrote something');

  // The second credit: its review names it, its balance and what remains.
  assert.ok(hidden(choice.html, 'idempotencyKey') === key);
  const reviewed = await post({
    idempotencyKey: key,
    targetIssueSource: second.id,
  });
  assert.equal(reviewed.status, 200, 'Unexpected reviewed response');
  assert.ok(reviewed.html.includes('data-confirmation-step="preview"'));
  assert.ok(
    reviewed.html.includes(
      `Apply CAD 12.00 from ${second.number}. Available CAD 25.00. Remaining CAD 13.00.`,
    ),
    'the review did not name the second credit and its balances',
  );
  assert.ok(!reviewed.html.includes(String(first.number)));
  assert.equal(hidden(reviewed.html, 'targetIssueSource'), second.id);
  const confirmationGrant = hidden(reviewed.html, 'confirmationGrant');
  const idempotencyKey = hidden(reviewed.html, 'idempotencyKey');
  assert.ok(confirmationGrant && idempotencyKey);
  await nothingYet('a review wrote something');

  // The test server alternates its two pilots per request, and each signs
  // its own confirmations: one page between sends the confirmation back to
  // the pilot that reviewed it (as staff-receipt-payable does).
  const alignTo = async (page: Page) => {
    const between = await visit(detail);
    assert.equal(between.status, 200);
    assert.notEqual(between.instance, page.instance);
  };
  const confirm = () =>
    post({
      confirmationGrant,
      idempotencyKey,
      targetIssueSource: second.id,
    });
  await alignTo(reviewed);
  const confirmed = await confirm();
  assert.equal(confirmed.instance, reviewed.instance);
  assert.ok(
    confirmed.status >= 200 && confirmed.status < 400,
    'Unexpected confirmed response',
  );

  // One payout, one application, from the second credit only.
  const paid = await header(refundType, refund);
  assert.deepEqual(
    [paid.state, paid.total, paid.applied, paid.balance],
    [ns + 'state.' + refundType + '_settled', '12', '12', '0'],
  );
  const applied = (await bench.applications()).filter(
    (row) => row.refund === refund,
  );
  assert.equal(typeof applied[0]?.id, 'string');
  assert.deepEqual(
    applied,
    [{ id: applied[0]!.id, credit: second.id, refund, amount: '12' }],
    'the payout was not applied once from the second credit',
  );
  assert.deepEqual(
    (await bench.applications()).filter((row) => row.refund !== refund),
    before.applications,
    'the payout moved another application',
  );
  const settled = {
    ...second,
    revision: second.revision + 1,
    applied: '12',
    balance: '13',
    state: ns + 'state.' + creditType + '_partially_settled',
  };
  assert.deepEqual(await header(creditType, second.id), settled);
  assert.deepEqual(
    await header(creditType, first.id),
    first,
    'the first same-named credit moved',
  );
  const posted = await bench.commands().ledger();
  const legs = posted.filter((r) => r.record_id === refund);
  assert.deepEqual(
    legs.map((r) => [r.role_id, r.side, r.amount, r.reason_code]).sort(),
    [
      [role + 'cash', 'C', '1200', 'openItem.issue'],
      [role + 'receivable', 'D', '1200', 'openItem.issue'],
    ],
  );
  assert.deepEqual(
    posted.filter((r) => r.record_id !== refund),
    before.ledger,
    'the payout touched other journals',
  );
  const after = {
    refund: paid,
    applications: await bench.applications(),
    ledger: posted,
  };
  const unchanged = async (why: string) => {
    assert.deepEqual(await header(refundType, refund), after.refund, why);
    assert.deepEqual(await header(creditType, second.id), settled, why);
    assert.deepEqual(await header(creditType, first.id), first, why);
    assert.deepEqual(await bench.applications(), after.applications, why);
    assert.deepEqual(await bench.commands().ledger(), after.ledger, why);
    assert.deepEqual(await bench.untouched(), kept, why);
  };
  await unchanged('the confirmed payout moved the settled bench');

  // Another pilot cannot verify this confirmation; the issuing pilot
  // returns the one accepted result, and nothing is written again.
  const replay = await confirm();
  assert.notEqual(replay.instance, reviewed.instance);
  // TASKS-SURVIVE-1: another pilot answers that the review expired.
  assert.ok(replay.html.includes(EXPIRED_REVIEW));
  await unchanged('another pilot accepted the confirmation');
  const retried = await confirm();
  assert.equal(retried.instance, reviewed.instance);
  assert.equal(retried.status, confirmed.status, 'Unexpected retried response');
  await unchanged('the same-pilot retry wrote again');

  // A second cash account makes the posting ambiguous, as in a starter
  // chart with cash and a bank account. The person picks one of them before
  // the review (MONEY-TO-BANK-1): none is chosen for them, nothing is written,
  // and the review names the picked one.
  const principal = session.actor.principalId;
  await assertSeatedBookkeeper(f.pool, f.realm, principal, f.company);
  const bank = await staffPutAccounts(
    f,
    handle,
    principal,
    f.company,
    [{ code: '1010', kind: 'cash', label: 'Bank' }],
    'form',
  );
  assert.ok(bank.cash);
  const nextId = await bench.create(
    refundType,
    { name: 'Another refund', ...terms, amount: '5' },
    { customer },
  );
  const next = await header(refundType, nextId);
  const asked = await post(
    { idempotencyKey: randomUUID(), targetIssueSource: second.id },
    next,
  );
  assert.equal(asked.status, 200, 'Unexpected account choice response');
  assert.ok(
    asked.html.includes('data-confirmation-step="choose-cash-account"') &&
      !asked.html.includes('confirmationGrant') &&
      !asked.html.includes('northstar.ledger:'),
    'expected the account choice, without a grant',
  );
  const accounts = [
    ...asked.html.matchAll(
      /<input type="radio" name="cashAccount" value="([^"]+)"([^>]*)>\s*([^<]*)</gu,
    ),
  ].map(([, id, more, label]) => ({ id, more, label: label!.trim() }));
  assert.equal(accounts.length, 2, 'both cash accounts are offered');
  assert.ok(
    accounts.every((account) => !account.more!.includes('checked')),
    'a cash account was chosen for the person',
  );
  assert.equal(accounts.find(({ id }) => id === bank.cash)?.label, '1010 Bank');
  assert.ok(
    !asked.html.replace(/<[^>]*>/gu, ' ').includes(bank.cash),
    'the choice showed an account ID',
  );
  assert.equal(hidden(asked.html, 'targetIssueSource'), second.id);
  assert.deepEqual(await header(refundType, nextId), next);
  await unchanged('choosing an account changed the settled records');
  const picked = await post(
    {
      idempotencyKey: hidden(asked.html, 'idempotencyKey')!,
      targetIssueSource: second.id,
      cashAccount: bank.cash,
    },
    next,
  );
  assert.equal(picked.status, 200, 'Unexpected review of the picked account');
  assert.ok(
    picked.html.includes('data-confirmation-step="preview"') &&
      picked.html.includes('1010 Bank'),
    'the review does not name the picked account',
  );
  assert.equal(hidden(picked.html, 'cashAccount'), bank.cash);
  assert.deepEqual(await header(refundType, nextId), next);
  await unchanged('a review of the picked account wrote something');
}
