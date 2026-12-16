import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { activateReviewed } from './staff-customer-credit.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { field } from './staff-preview-client.js';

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
 * issued and posted, the refund is issued and posted as a cash payout, and
 * the credit is applied to it with the release's own application. Issues
 * are confirmed against their own reviewed postings and replayed; an
 * over-refund is refused; the unapply and the payout's void restore the
 * balances and mirror the journal. With `neighbour`, a receipt of the same
 * customer is issued too and must never move: the payout clears its own
 * source only. Only the assertions read stored rows and the ledger.
 */
export async function settleRefund(
  f: BrowserStaffFixture,
  session: Session,
  model: Awaited<ReturnType<Session['active']>>,
  source: RefundSource,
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
    application + '_create',
    application + '_archive',
  ])
    await grant(ns + 'permission.' + id);
  const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
  await f.pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
    scope,
  );
  await f.pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    scope,
  );
  for (const [code, role] of [
    ['1000', 'cash'],
    ['1050', 'undeposited_funds'],
    ['1100', 'receivable'],
  ] as const)
    await f.pool.query(
      'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
      [...scope, code, 'northstar.ledger:role.' + role],
    );

  const {
    entry,
    operationGateway,
    request,
    invoke,
    table,
    link,
    live,
    ledger,
  } = await staffBillingCommands(f, handle);
  const { create } = await staffStockCommands(f, handle);
  const column = (local: string) =>
    physicalNameFor('column', ns + 'field.' + local);
  const header = async (type: string) => {
    const c = (name: string) => column(type + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + type,
    );
    const { rows } = await f.pool.query(
      `SELECT record_id AS id, revision::int, ${link(type + '_customer')} AS customer,
          ${c('number')} AS number, ${c('currency')} AS currency, ${state} AS state,
          trim_scale(${c('total')})::text AS total,
          trim_scale(${c('applied')})::text AS applied,
          trim_scale(${c('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live}`,
      scope,
    );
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
    { name: 'Refund of overpayment', ...terms, amount: '50.01' },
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
    const { review, grant: confirmation } = await entry.run({}, (view) =>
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
    const command = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input: review.input,
      confirmationGrant: confirmation,
      idempotencyKey: randomUUID(),
    } as const;
    const result = await invoke(command);
    const row = await header(type);
    assert.match(row.number, prefix);
    assert.deepEqual(row, {
      id,
      revision: result.readBack!.revision,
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
    // The same confirmed command again: the same outcome, no second journal.
    assert.deepEqual((await invoke(command)).trust, result.trust);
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
  const payout = await issue(
    refundType,
    refund,
    '50.01',
    '5001',
    'receivable',
    'cash',
    new RegExp('^' + source.prefix + '-0*1$', 'u'),
  );
  // Diagnostic branch only. issue() has checked the confirmed operation,
  // both 5001-cent legs, the persisted open document and the retry.
  assert.deepEqual(await header(creditType), creditRow);
  assert.deepEqual(await applications(), []);
  assert.equal(creditRow.balance, '50');
  assert.fail(
    'credit-bound refund limit: issued and replayed CAD 50.01 against only CAD 50 of unapplied receipt credit',
  );
  const posted = await ledger();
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

  // ---- apply the credit to the refund: within both balances, once
  const expected: Record<string, string>[] = [];
  const check = async (
    creditBalance: string,
    creditState: string,
    refundBalance: string,
    refundState: string,
    changes: number,
  ) => {
    assert.deepEqual(await applications(), expected);
    const applied = (total: string, balance: string) =>
      String(Number(total) - Number(balance));
    assert.deepEqual(await header(creditType), {
      ...creditRow,
      revision: creditRow.revision + changes,
      applied: applied('50', creditBalance),
      balance: creditBalance,
      state: ns + 'state.' + creditType + '_' + creditState,
    });
    assert.deepEqual(await header(refundType), {
      ...payout,
      revision: payout.revision + changes,
      applied: applied('30', refundBalance),
      balance: refundBalance,
      state: ns + 'state.' + refundType + '_' + refundState,
    });
    if (neighbour && neighbourRow)
      assert.deepEqual(
        await header(neighbour.type),
        neighbourRow,
        'the payout moved a neighbouring credit',
      );
    assert.deepEqual(await ledger(), posted, 'an application posted');
  };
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
  await check('50', 'open', '30', 'open', 0);
  // More than the refund is owed is refused, and changes nothing.
  await assert.rejects(
    async () =>
      invoke(await allocate(randomUUID(), '30.01', creditRow.revision)),
    /openItem\.exceedsBalance/u,
    'an over-refund was applied',
  );
  await check('50', 'open', '30', 'open', 0);
  // This refund's application takes only its own source type: the
  // neighbouring receipt cannot be applied through it.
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
    await check('50', 'open', '30', 'open', 0);
  }
  const applicationId = randomUUID();
  const command = await allocate(applicationId, '30', creditRow.revision);
  const result = await invoke(command);
  expected.push({ id: applicationId, credit, refund, amount: '30' });
  await check('20', 'partially_settled', '0', 'settled', 1);
  assert.deepEqual((await invoke(command)).trust, result.trust);
  await check('20', 'partially_settled', '0', 'settled', 1);
  // A settled refund takes no more of the credit.
  await assert.rejects(
    async () =>
      invoke(await allocate(randomUUID(), '0.01', creditRow.revision + 1)),
    /openItem\./u,
    'a settled refund took more credit',
  );
  await check('20', 'partially_settled', '0', 'settled', 1);

  // ---- reversal as far as the published operations go: unapply
  const unapply = await request(application + '_archive', {
    recordId: credit,
    expectedRevision: creditRow.revision + 1,
    arguments: { applicationIds: [applicationId] },
  });
  await invoke(unapply);
  expected.length = 0;
  await check('50', 'open', '30', 'open', 2);
  // ...then void the payout, which mirrors its journal.
  await invoke(
    await request(refundType + '_action_void', {
      recordId: refund,
      expectedRevision: payout.revision + 2,
      arguments: {},
    }),
  );
  const voided = await ledger();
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
  assert.equal(
    (await header(refundType)).state,
    ns + 'state.' + refundType + '_void',
  );
  assert.deepEqual(
    (await header(creditType)).balance,
    '50',
    'the voided payout kept the credit',
  );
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
}
