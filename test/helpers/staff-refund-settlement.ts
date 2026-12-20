import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import {
  holdsFor,
  LEDGER_BOOKS_GRANT,
  assertSeatedBookkeeper,
  staffStartBooks,
  unseatOwner,
} from './staff-books-start.js';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SemanticOperationPolicyDeniedError } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { activateReviewed } from './staff-customer-credit.js';
import {
  checkStaffPostingReview,
  checkStaffVoidReview,
  issueOnStaffTargetPage,
  retryStaffIssue,
} from './staff-payment-form.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { field } from './staff-preview-client.js';
import { payFromSecondSameNamedCredit } from './staff-target-choice.js';

const ns = 'northstar.app:';
type Session = Awaited<ReturnType<typeof planningSession>>;

/** One refund, named in the Builder, of one published customer credit type. */
export interface RefundSource {
  /** The published credit type, by local name (`custom_customer_receipt`). */
  readonly credit: string;
  /** The credit's number series, as issued. */
  readonly creditNumber: RegExp;
  readonly label: string;
  readonly application: string;
  readonly prefix: string;
  /** The refund and application types those labels publish, by local name. */
  readonly refundType: string;
  readonly applicationType: string;
}

/**
 * BUILDER-REFUND-SOURCE-REUSE-1: the refund Builder step for any listed
 * customer credit. It previews, saves and submits through the signed-in
 * Builder, and a different reviewer approves it (`activateReviewed`).
 */
export async function publishRefund(session: Session, source: RefundSource) {
  const { visit, builder, handle } = session;
  const base = field((await visit(builder)).html, 'previewBase');
  const form = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: base,
      previewLabel: source.label,
      previewRefundCredit: ns + 'entity.' + source.credit,
      previewRefundPrefix: source.prefix,
      previewRefundApplication: source.application,
      ...extra,
    });
  const previewed = await visit(builder, form());
  assert.equal(previewed.status, 200, 'no refund preview');
  const saved = await visit(
    builder,
    form({ previewSave: field(previewed.html, 'previewSave') }),
  );
  assert.equal(saved.status, 200, 'no saved refund');
  const reviewToken = field(saved.html, 'previewRefundReview');
  const sent = await visit(builder, form({ previewRefundReview: reviewToken }));
  assert.equal(sent.status, 200, 'no refund submission');
  assert.match(sent.html, /Sent for review/u);
  return activateReviewed(session, reviewToken.split('.')[0]!);
}

/**
 * BUILDER-REFUND-SETTLE-1, for any published credit source: the credit is
 * issued and posted, then the refund's own issue (OPEN-ITEM-TARGET-SETTLE-1:
 * `openItem.issueApply/v2`, as every new refund is published) pays the cash
 * out and applies the named credit to it for its whole total, in one
 * reviewed confirmation. Issues are confirmed against their own reviewed
 * postings and replayed; a review without the apply permission is denied;
 * an over-refund (CAD 50.01 against CAD 50) is refused at review, before
 * any grant or payout; the unapply and the payout's void restore the
 * balances and mirror the journal. With `neighbour`, a receipt of the same
 * customer is issued too and must never move: the payout clears its own
 * source only. Only the assertions read stored rows and the ledger.
 */
export async function settleRefund(
  f: BrowserStaffFixture,
  session: Session,
  model: Awaited<ReturnType<Session['active']>>,
  source: RefundSource,
  observation: Pick<TestContext, 'diagnostic'>,
  neighbour?: { readonly type: string; readonly number: RegExp },
) {
  const { handle } = session;
  const creditType = source.credit;
  const refundType = source.refundType;
  const application = source.applicationType;

  // ---- setup only: the owner's grants and the company's books
  const grant = planGrant(f, model.permissions);
  for (const id of [
    creditType + '_create',
    creditType + '_action_issue',
    ...(neighbour
      ? [neighbour.type + '_create', neighbour.type + '_action_issue']
      : []),
    refundType + '_read',
    refundType + '_create',
    refundType + '_action_issue',
    refundType + '_action_void',
    application + '_read',
    application + '_archive',
  ])
    await grant(ns + 'permission.' + id);
  // The application's create (the refund issue's apply leg) is granted
  // only after its absence is shown to deny the refund's review.
  const grantApply = () => grant(ns + 'permission.' + application + '_create');
  // OWNER-SEAT-1: the seat already holds it from the verified design; unseat
  // it so its absence can be shown (disclosed fixture state).
  await unseatOwner(
    f.pool,
    f.realm,
    ns + 'permission.' + application + '_create',
  );
  const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
  // OWNER-SEAT-1: the install step seated the owner with the books grant;
  // no fixture membership. Both source designs use the same company forms,
  // with one explicit cash account.
  const principal = session.actor.principalId;
  const canConfigure = () =>
    holdsFor(f.pool, f.realm, principal, LEDGER_BOOKS_GRANT[0], f.company);
  await assertSeatedBookkeeper(f.pool, f.realm, principal, f.company);
  const start = performance.now();
  const accounts = await staffStartBooks(
    f,
    handle,
    principal,
    f.company,
    '2000-01-01',
    [
      { code: '1000', kind: 'cash', label: 'Cash' },
      { code: '1050', kind: 'undeposited_funds', label: 'Funds to deposit' },
      { code: '1100', kind: 'receivable', label: 'Accounts receivable' },
    ],
    'form',
  );
  observation.diagnostic(
    JSON.stringify({
      creditType,
      booksFormsAndRevocationMs: Math.round(performance.now() - start),
    }),
  );
  assert.equal(
    await canConfigure(),
    true,
    'the owner seat lost the books grant during setup',
  );
  assert.ok(accounts.cash && accounts.undeposited_funds && accounts.receivable);
  assert.equal(new Set(Object.values(accounts)).size, 3);

  let { entry, operationGateway, request, invoke, table, link, live, ledger } =
    await staffBillingCommands(f, handle);
  const { create } = await staffStockCommands(f, handle);
  const column = (local: string) =>
    physicalNameFor('column', ns + 'field.' + local);
  /** The one live row of `type` (or, given `id`, that row of it). */
  const header = async (type: string, id?: string) => {
    const c = (name: string) => column(type + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + type,
    );
    const { rows: all } = await f.pool.query(
      `SELECT record_id AS id, revision::int, ${link(type + '_customer')} AS customer,
          ${c('number')} AS number, ${c('currency')} AS currency, ${state} AS state,
          trim_scale(${c('total')})::text AS total,
          trim_scale(${c('applied')})::text AS applied,
          trim_scale(${c('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live}`,
      scope,
    );
    const rows = id === undefined ? all : all.filter((row) => row.id === id);
    assert.equal(rows.length, 1, 'expected exactly one ' + type);
    return rows[0]!;
  };
  const applications = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, ${link(application + '_credit')} AS credit,
            ${link(application + '_refund')} AS refund,
            trim_scale(${column(application + '_amount')})::text AS amount
           FROM ${table(application)} WHERE ${live}`,
        scope,
      )
    ).rows;

  const day = (
    await f.pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const terms = { currency: 'CAD', document_date: day };
  const customer = await create('party', {
    number: 'C-01',
    name: 'Customer A',
  });
  const initial = await ledger();
  assert.deepEqual(initial, [], 'books were not empty');
  const nearby = neighbour
    ? await create(
        neighbour.type,
        { name: 'Neighbouring receipt', ...terms, amount: '50' },
        { customer },
      )
    : undefined;
  const credit = await create(
    creditType,
    { name: 'Overpayment', ...terms, amount: '50' },
    { customer },
  );
  const refund = await create(
    refundType,
    { name: 'Refund of overpayment', ...terms, amount: '30' },
    { customer },
  );
  // A separate draft for more than the credit holds (CAD 50.01 against 50).
  const over = await create(
    refundType,
    { name: 'Refund above the credit', ...terms, amount: '50.01' },
    { customer },
  );
  assert.deepEqual(await ledger(), initial, 'drafts posted a journal');

  // ---- issue, confirmed against its own reviewed posting, and replayed
  const role = 'northstar.ledger:role.';
  const issue = async (
    type: string,
    id: string,
    total: string,
    cents: string,
    debit: string,
    credited: string,
    prefix: RegExp,
  ) => {
    // The person reviews roles by name and amounts at the currency's scale.
    const shown = (r: string) => r.replaceAll('_', ' ');
    const money = Number(total).toFixed(2);
    const before = await ledger();
    const operationId = ns + 'operation.' + type + '_action_issue';
    const { review } = await entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        f.company,
      ),
    );
    assert.deepEqual(
      review.rows.map((row) => row.slice(1)).sort(),
      [
        [shown(debit), '', money, ''],
        [shown(credited), '', '', money],
      ].sort(),
      type + ' reviewed another posting',
    );
    assert.deepEqual(await ledger(), before, 'a review posted a journal');
    // SIGNED-SETTLEMENT-COMPLETE-1: confirm on the signed-in detail page.
    const saved = await header(type);
    const confirm = await checkStaffPostingReview(
      f,
      session.visit,
      type,
      id,
      saved.revision,
      review,
    );
    assert.deepEqual(await header(type), saved, 'review changed the draft');
    assert.deepEqual(await ledger(), before, 'a form review posted');
    const submitted = await confirm();
    const row = await header(type);
    assert.match(row.number, prefix);
    assert.deepEqual(row, {
      id,
      revision: saved.revision + 1,
      customer,
      number: row.number,
      currency: 'CAD',
      state: ns + 'state.' + type + '_open',
      total,
      applied: '0',
      balance: total,
    });
    const after = await ledger();
    const legs = after.filter((r) => r.record_id === id);
    const common = {
      entry_id: legs[0]?.entry_id,
      record_id: id,
      reason_code: 'openItem.issue',
      entry_kind: 'posting',
      currency_code: 'CAD',
      amount: cents,
    };
    assert.deepEqual(
      legs,
      [
        { ...common, role_id: role + debit, side: 'D' },
        { ...common, role_id: role + credited, side: 'C' },
      ].sort((a, b) => a.role_id.localeCompare(b.role_id)),
      type + ' posted another journal',
    );
    assert.deepEqual(
      after.filter((r) => r.record_id !== id),
      before,
      type + ' touched other journals',
    );
    // The same confirmation again: the same outcome, no second journal.
    await retryStaffIssue(session, operationId, submitted);
    assert.deepEqual(await ledger(), after, type + ' replay posted again');
    assert.deepEqual(await header(type), row);
    return row;
  };
  const neighbourRow =
    neighbour && nearby
      ? await issue(
          neighbour.type,
          nearby,
          '50',
          '5000',
          'undeposited_funds',
          'receivable',
          neighbour.number,
        )
      : undefined;
  const creditRow = await issue(
    creditType,
    credit,
    '50',
    '5000',
    'undeposited_funds',
    'receivable',
    source.creditNumber,
  );
  const credited = await ledger();
  const overDraft = await header(refundType, over);
  const refundDraft = await header(refundType, refund);
  for (const draft of [overDraft, refundDraft])
    assert.equal(draft.number, null, 'a draft refund was numbered');

  // ---- the refund's own issue: reviewed with its credit, then one step
  const refundOperation = ns + 'operation.' + refundType + '_action_issue';
  const reviewRefund = (id: string, applicationId: string, from = credit) =>
    entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        refundOperation,
        id,
        f.company,
        { source: from, applicationId },
      ),
    );
  /** Nothing paid out or applied: every stored row as the credit left it. */
  const beforePayout = async () => {
    assert.deepEqual(await applications(), [], 'a refund applied the credit');
    assert.deepEqual(await header(creditType), creditRow);
    assert.deepEqual(await header(refundType, over), overDraft);
    assert.deepEqual(await header(refundType, refund), refundDraft);
    if (neighbour && neighbourRow)
      assert.deepEqual(
        await header(neighbour.type),
        neighbourRow,
        'a refund moved a neighbouring credit',
      );
    assert.deepEqual(await ledger(), credited, 'a refund paid out');
  };
  await beforePayout();
  // Without the application's create, the refund's issue is not reviewed.
  await assert.rejects(
    reviewRefund(refund, randomUUID()),
    SemanticOperationPolicyDeniedError,
    'a refund was reviewed without the apply permission',
  );
  await beforePayout();
  await grantApply();
  ({ entry, operationGateway, request, invoke, table, link, live, ledger } =
    await staffBillingCommands(f, handle));
  // CAD 50.01 against the CAD 50 credit is refused at review, before any
  // grant or payout.
  await assert.rejects(
    reviewRefund(over, randomUUID()),
    /openItem\.exceedsBalance/u,
    'a refund above the credit was reviewed',
  );
  await beforePayout();
  // This refund's issue takes only its own source type: the neighbouring
  // receipt is read as missing.
  if (neighbour && nearby) {
    await assert.rejects(
      reviewRefund(refund, randomUUID(), nearby),
      /openItem\.recordMissing/u,
      'a neighbouring receipt was reviewed to pay the refund',
    );
    await beforePayout();
  }
  // CAD 30: the reviewed posting, the credit at its current revision.
  const applicationId = randomUUID();
  const { review } = await reviewRefund(refund, applicationId);
  assert.deepEqual(
    review.rows
      .map((row) => row.slice(1))
      .filter((row) => row[0] === 'receivable' || row[0] === 'cash')
      .sort(),
    [
      ['receivable', '', '30.00', ''],
      ['cash', '', '', '30.00'],
    ].sort(),
    refundType + ' reviewed another posting',
  );
  const reviewed = review.input as {
    recordId: string;
    arguments: { application: Record<string, unknown> };
  };
  assert.equal(reviewed.recordId, refund);
  assert.deepEqual(
    reviewed.arguments.application,
    { applicationId, source: credit, sourceRevision: creditRow.revision },
    'the review did not resolve the credit at its current revision',
  );
  await beforePayout();
  // The reviewed input under an ordinarily minted confirmation is refused.
  await assert.rejects(
    async () =>
      invoke(await request(refundType + '_action_issue', review.input)),
    'an ordinary confirmation paid out the refund',
  );
  await beforePayout();
  // One step on the signed-in refund page (SIGNED-SETTLEMENT-COMPLETE-1):
  // the payout posts and the credit settles the refund.
  const payout = await issueOnStaffTargetPage(
    f,
    session,
    refundType,
    refundDraft,
    credit,
    {
      summary:
        'Apply CAD 30.00 from ' +
        String(creditRow.number) +
        '. Available CAD 50.00. Remaining CAD 20.00.',
      unchanged: beforePayout,
    },
  );
  const posted = await ledger();
  const legs = posted.filter((r) => r.record_id === refund);
  const common = {
    entry_id: legs[0]?.entry_id,
    record_id: refund,
    reason_code: 'openItem.issue',
    entry_kind: 'posting',
    currency_code: 'CAD',
    amount: '3000',
  };
  assert.deepEqual(
    legs,
    [
      { ...common, role_id: role + 'receivable', side: 'D' },
      { ...common, role_id: role + 'cash', side: 'C' },
    ].sort((a, b) => a.role_id.localeCompare(b.role_id)),
    refundType + ' posted another journal',
  );
  assert.deepEqual(
    posted.filter((r) => r.record_id !== refund),
    credited,
    refundType + ' touched other journals',
  );
  const paid = await header(refundType, refund);
  assert.match(paid.number, new RegExp('^' + source.prefix + '-0*1$', 'u'));
  // The confirmed form chose its own line ID; the review above is not reused.
  const [paidFrom] = await applications();
  assert.ok(paidFrom);
  const appliedId = String(paidFrom.id);
  const expected: Record<string, string>[] = [
    { id: appliedId, credit, refund, amount: '30' },
  ];
  const check = async (
    creditBalance: string,
    creditState: string,
    creditRevision: number,
    refundBalance: string,
    refundState: string,
    refundRevision: number,
  ) => {
    assert.deepEqual(await applications(), expected);
    const applied = (total: string, balance: string) =>
      String(Number(total) - Number(balance));
    assert.deepEqual(await header(creditType), {
      ...creditRow,
      revision: creditRevision,
      applied: applied('50', creditBalance),
      balance: creditBalance,
      state: ns + 'state.' + creditType + '_' + creditState,
    });
    assert.deepEqual(await header(refundType, refund), {
      id: refund,
      revision: refundRevision,
      customer,
      number: paid.number,
      currency: 'CAD',
      state: ns + 'state.' + refundType + '_' + refundState,
      total: '30',
      applied: applied('30', refundBalance),
      balance: refundBalance,
    });
    assert.deepEqual(await header(refundType, over), overDraft);
    if (neighbour && neighbourRow)
      assert.deepEqual(
        await header(neighbour.type),
        neighbourRow,
        'the payout moved a neighbouring credit',
      );
    assert.deepEqual(await ledger(), posted, 'an application posted');
  };
  const refundRevision = paid.revision;
  await check(
    '20',
    'partially_settled',
    creditRow.revision + 1,
    '0',
    'settled',
    refundRevision,
  );
  // The same confirmation again: the same outcome, nothing new.
  await payout.retry();
  await check(
    '20',
    'partially_settled',
    creditRow.revision + 1,
    '0',
    'settled',
    refundRevision,
  );
  // The credit and the payout use the one receivable control account.
  assert.equal(
    (
      await f.pool.query(
        `SELECT DISTINCT l.account_id FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
          WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
            AND x.record_id IN ($4,$5) AND l.role_id=$6`,
        [...scope, credit, refund, role + 'receivable'],
      )
    ).rowCount,
    1,
    'the credit and the payout used different receivable accounts',
  );
  // A shared role alone cannot establish which account was used. Match
  // every leg to the account the owner actually created through the form.
  const checkAccounts = async (
    id: string,
    reason: string,
    debit: string,
    creditAccount: string,
  ) => {
    const posted = await f.pool.query(
      `SELECT l.side,l.role_id,l.account_id
       FROM platform.ledger_entries x JOIN platform.ledger_lines l
         USING (tenant_id,environment_id,company_id,entry_id)
       WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id,x.reason_code)=($1,$2,$3,$4,$5)
       ORDER BY l.side`,
      [...scope, id, reason],
    );
    assert.deepEqual(
      posted.rows,
      [
        {
          side: 'C',
          role_id: role + creditAccount,
          account_id: accounts[creditAccount],
        },
        { side: 'D', role_id: role + debit, account_id: accounts[debit] },
      ],
      'the ' + reason + ' journal missed the setup accounts',
    );
  };
  await checkAccounts(
    credit,
    'openItem.issue',
    'undeposited_funds',
    'receivable',
  );
  await checkAccounts(refund, 'openItem.issue', 'receivable', 'cash');
  // A settled refund takes no more of the credit.
  const allocate = (
    id: string,
    amount: string,
    revision: number,
    from = credit,
  ) =>
    request(application + '_create', {
      recordId: from,
      expectedRevision: revision,
      arguments: { lines: [{ applicationId: id, target: refund, amount }] },
    });
  await assert.rejects(
    async () =>
      invoke(await allocate(randomUUID(), '0.01', creditRow.revision + 1)),
    /openItem\./u,
    'a settled refund took more credit',
  );
  // This amount fits the original credit but exceeds its remaining balance.
  const overRemaining = await create(
    refundType,
    { name: 'Above the remaining balance', ...terms, amount: '20.01' },
    { customer },
  );
  const remainingDraft = await header(refundType, overRemaining);
  assert.equal(remainingDraft.number, null);
  await assert.rejects(
    reviewRefund(overRemaining, randomUUID()),
    /openItem\.exceedsBalance/u,
    'a second refund above the credit left was reviewed',
  );
  assert.deepEqual(await header(refundType, overRemaining), remainingDraft);
  await check(
    '20',
    'partially_settled',
    creditRow.revision + 1,
    '0',
    'settled',
    refundRevision,
  );

  // ---- reversal as far as the published operations go: unapply
  const unapply = await request(application + '_archive', {
    recordId: credit,
    expectedRevision: creditRow.revision + 1,
    arguments: { applicationIds: [appliedId] },
  });
  await invoke(unapply);
  expected.length = 0;
  await check(
    '50',
    'open',
    creditRow.revision + 2,
    '30',
    'open',
    refundRevision + 1,
  );
  // The reopened refund: more than it is owed is refused, and changes nothing.
  await assert.rejects(
    async () =>
      invoke(await allocate(randomUUID(), '30.01', creditRow.revision + 2)),
    /openItem\.exceedsBalance/u,
    'an over-refund was applied',
  );
  await check(
    '50',
    'open',
    creditRow.revision + 2,
    '30',
    'open',
    refundRevision + 1,
  );
  // This refund's application takes only its own source type.
  if (neighbour && nearby && neighbourRow) {
    await assert.rejects(
      async () =>
        invoke(
          await allocate(randomUUID(), '30', neighbourRow.revision, nearby),
        ),
      {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
        message: 'openItem.recordMissing',
      },
      'a neighbouring receipt paid the refund',
    );
    await check(
      '50',
      'open',
      creditRow.revision + 2,
      '30',
      'open',
      refundRevision + 1,
    );
  }
  // The separate application operation still works on a reopened payout.
  const reappliedId = randomUUID();
  const reapply = await allocate(reappliedId, '30', creditRow.revision + 2);
  const reapplied = await invoke(reapply);
  expected.push({ id: reappliedId, credit, refund, amount: '30' });
  await check(
    '20',
    'partially_settled',
    creditRow.revision + 3,
    '0',
    'settled',
    refundRevision + 2,
  );
  assert.deepEqual((await invoke(reapply)).trust, reapplied.trust);
  await check(
    '20',
    'partially_settled',
    creditRow.revision + 3,
    '0',
    'settled',
    refundRevision + 2,
  );
  await invoke(
    await request(application + '_archive', {
      recordId: credit,
      expectedRevision: creditRow.revision + 3,
      arguments: { applicationIds: [reappliedId] },
    }),
  );
  expected.length = 0;
  await check(
    '50',
    'open',
    creditRow.revision + 4,
    '30',
    'open',
    refundRevision + 3,
  );
  // ...then void the payout, which mirrors its journal.
  const reopened = await header(refundType, refund);
  const creditBeforeVoid = await header(creditType);
  const confirmVoid = await checkStaffVoidReview(
    f,
    session,
    refundType,
    refund,
    refundRevision + 3,
  );
  await check(
    '50',
    'open',
    creditRow.revision + 4,
    '30',
    'open',
    refundRevision + 3,
  );
  const submittedVoid = await confirmVoid();
  const voided = await ledger();
  await checkAccounts(refund, 'openItem.void', 'cash', 'receivable');
  const issued = posted.filter((r) => r.record_id === refund);
  const mirror = voided.filter(
    (r) => r.record_id === refund && r.reason_code === 'openItem.void',
  );
  assert.deepEqual(
    mirror.map((r) => [r.role_id, r.side, r.amount]),
    issued.map((r) => [r.role_id, r.side === 'D' ? 'C' : 'D', r.amount]),
    'the void did not mirror the payout',
  );
  assert.deepEqual(
    voided.filter((r) => !mirror.includes(r)),
    posted,
    'the void changed other journals',
  );
  const closed = await header(refundType, refund);
  assert.deepEqual(closed, {
    ...reopened,
    state: ns + 'state.' + refundType + '_void',
    revision: refundRevision + 4,
    balance: '0',
  });
  const checkCredit = async () => {
    assert.deepEqual(
      await header(creditType),
      creditBeforeVoid,
      'void changed the restored credit',
    );
    assert.deepEqual(await applications(), [], 'void created an application');
  };
  await checkCredit();
  await submittedVoid.retry();
  await checkCredit();
  assert.deepEqual(
    await header(refundType, refund),
    closed,
    'void retry changed the payout',
  );
  assert.deepEqual(
    await ledger(),
    voided,
    'void retry changed the payout journal',
  );
  assert.deepEqual(await header(refundType, over), overDraft);
  if (neighbour && neighbourRow)
    assert.deepEqual(
      await header(neighbour.type),
      neighbourRow,
      'the reversal moved a neighbouring credit',
    );
  assert.equal(
    (
      await f.pool.query(
        'SELECT FROM platform.inventory_movement_facts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
        scope,
      )
    ).rowCount,
    0,
    'a refund moved stock',
  );

  // ---- OPEN-ITEM-TARGET-FORM-1, after every check above: the signed-in
  // record page pays a new refund from the second of two same-named
  // credits, and nothing settled above moves.
  await payFromSecondSameNamedCredit(f, session, {
    creditType,
    refundType,
    customer,
    terms,
    commands: () => ({ entry, operationGateway, invoke, ledger }),
    create,
    header,
    applications,
    untouched: async () => [
      await header(creditType, credit),
      await header(refundType, refund),
      await header(refundType, over),
      await header(refundType, overRemaining),
      ...(neighbour ? [await header(neighbour.type)] : []),
    ],
  });
}
