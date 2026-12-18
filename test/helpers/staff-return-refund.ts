import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ReleasedPayment } from './staff-applied-receipt.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { publishRefund, type RefundSource } from './staff-refund-settlement.js';
import {
  checkStaffVoidReview,
  issueOnStaffTargetPage,
} from './staff-payment-form.js';

const ns = 'northstar.app:';
const role = 'northstar.ledger:role.';
type Session = Awaited<ReturnType<typeof planningSession>>;

/** The refund the owner publishes for the sale's own customer receipt. */
export const SALE_REFUND: RefundSource = {
  credit: 'custom_customer_receipt',
  creditNumber: /^RC-0*1$/u,
  label: 'Customer refund',
  application: 'Refund application',
  prefix: 'RF',
  refundType: 'custom_customer_refund',
  applicationType: 'custom_refund_application',
};

/**
 * SALE-RETURN-REFUND-1: the shipped and paid sale came back to stock and its
 * CAD 33.06 allocation was released. The goods are not billed any more, so
 * the invoice is reversed by its own void, which mirrors its journal. The
 * customer did pay: the receipt stays posted, and the money goes back as a
 * customer refund published in the Builder and reviewed by another person.
 * A single confirmation issues the payout and applies the original receipt.
 * The owner created the cash account before receiving stock. The fixture
 * supplies permissions and designates the stock accounts.
 */
export async function refundReturnedSale(
  f: BrowserStaffFixture,
  session: Session,
  released: ReleasedPayment,
) {
  const source = SALE_REFUND;
  const receiptType = source.credit;
  const bill = 'custom_customer_bill';
  const refundType = source.refundType;
  const application = source.applicationType;
  const { invoice, payment } = released;

  const commands = async () => staffBillingCommands(f, session.handle);
  let { request, invoke, scope, table, link, live, ledger } = await commands();
  const column = (local: string) =>
    physicalNameFor('column', ns + 'field.' + local);
  const headers = async (type: string) => {
    const c = (name: string) => column(type + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + type,
    );
    return (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${state} AS state, ${link(type + '_customer')} AS customer,
          ${c('number')} AS number, ${c('currency')} AS currency,
          trim_scale(${c('total')})::text AS total,
          trim_scale(${c('applied')})::text AS applied,
          trim_scale(${c('balance')})::text AS balance
          FROM ${table(type)} WHERE ${live}`,
        scope,
      )
    ).rows;
  };
  const stock = async () =>
    (
      await f.pool.query(
        `SELECT * FROM platform.inventory_movement_facts
          WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3
          ORDER BY movement_id`,
        scope,
      )
    ).rows;
  const stockBefore = await stock();
  assert.ok(stockBefore.length > 0, 'the returned sale moved no stock');
  const financial = new Set([invoice, payment]);
  const others = (rows: readonly Record<string, unknown>[]) =>
    rows.filter((r) => !financial.has(r.record_id as string));
  const returnedBooks = [...released.books];
  assert.deepEqual(await ledger(), returnedBooks);

  // Both documents are posted and open again for CAD 33.06.
  const customer = released.receipt.customer as string;
  const open = {
    customer,
    currency: 'CAD',
    total: '33.06',
    applied: '0',
    balance: '33.06',
  };
  assert.deepEqual(await headers(receiptType), [released.receipt]);
  assert.deepEqual(await headers(bill), [released.bill]);
  for (const row of [released.receipt, released.bill])
    assert.deepEqual(
      row,
      { ...row, ...open },
      'the released payment left another balance',
    );
  assert.equal(released.receipt.state, ns + 'state.' + receiptType + '_open');

  // ---- 1. Reverse the invoice for the returned goods.
  const issuedInvoice = returnedBooks.filter((r) => r.record_id === invoice);
  assert.equal(issuedInvoice.length, 2, 'the invoice posted another journal');
  // SIGNED-SETTLEMENT-COMPLETE-1: through the signed-in invoice page; the
  // review and the refused stale revision post nothing.
  const confirmReversal = await checkStaffVoidReview(
    f,
    session,
    bill,
    invoice,
    released.bill.revision,
  );
  assert.deepEqual(await ledger(), returnedBooks, 'the void review posted');
  assert.deepEqual(await headers(bill), [released.bill]);
  const reversed = await confirmReversal();
  const afterReversal = await ledger();
  const mirror = afterReversal.filter(
    (r) => r.record_id === invoice && r.reason_code === 'openItem.void',
  );
  const legs = (rows: readonly Record<string, unknown>[]) =>
    rows.map((r) => [r.role_id, r.side, r.amount, r.currency_code]).sort();
  assert.deepEqual(
    legs(mirror),
    legs(
      issuedInvoice.map((r) => ({ ...r, side: r.side === 'D' ? 'C' : 'D' })),
    ),
    'the invoice reversal did not mirror the invoice exactly once',
  );
  assert.deepEqual(
    afterReversal.filter((r) => !mirror.includes(r)),
    returnedBooks,
    'the invoice reversal changed other journals',
  );
  const voidedBill = {
    ...released.bill,
    revision: released.bill.revision + 1,
    state: ns + 'state.' + bill + '_void',
    balance: '0',
  };
  assert.deepEqual(await headers(bill), [voidedBill]);
  assert.deepEqual(
    await headers(receiptType),
    [released.receipt],
    'the invoice reversal moved the payment',
  );
  await reversed.retry();
  assert.deepEqual(await ledger(), afterReversal, 'the void retry posted');
  assert.deepEqual(await headers(bill), [voidedBill]);
  const coverage = await f.pool.query(
    `SELECT released_at IS NOT NULL AS released FROM platform.open_item_supplied_lines
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND item_id=$4`,
    [...scope, invoice],
  );
  assert.deepEqual(
    coverage.rows,
    [{ released: true }],
    'the reversed invoice kept its source line claim',
  );
  // The paid receipt cannot be reapplied to the reversed invoice.
  await assert.rejects(
    async () =>
      invoke(
        await request('custom_payment_allocation_create', {
          recordId: payment,
          expectedRevision: released.receipt.revision,
          arguments: {
            lines: [
              { applicationId: randomUUID(), target: invoice, amount: '1' },
            ],
          },
        }),
      ),
    /openItem\./u,
    'the payment was applied to the reversed invoice',
  );

  // ---- 2. The owner publishes the refund of this same receipt type.
  const model = await publishRefund(session, source);
  const grant = planGrant(f, model.permissions);
  for (const id of [
    refundType + '_read',
    refundType + '_create',
    refundType + '_action_issue',
    application + '_create',
  ])
    await grant(ns + 'permission.' + id);
  // Reopen once on the newly published release. Review and submission
  // must use the same confirmation authority.
  const published = await commands();
  ({ request, invoke, scope, table, link, live, ledger } = published);
  assert.deepEqual(
    await ledger(),
    afterReversal,
    'publishing the refund posted a journal',
  );
  const { entry, operationGateway } = published;

  // ---- 3. The refund's own issue pays out and settles from the payment.
  // The published refund application binds the refund's issue to it
  // (`openItem.issueApply/v2`): one reviewed confirmation issues the refund
  // and applies the named payment to it for its whole total.
  const { create } = await staffStockCommands(f, session.handle);
  const day = (
    await f.pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const draftRefund = (amount: string) =>
    create(
      refundType,
      {
        name: 'Refund of returned sale',
        currency: 'CAD',
        amount,
        document_date: day,
      },
      { customer },
    );
  const operationId = ns + 'operation.' + refundType + '_action_issue';
  const reviewRefund = (recordId: string, applicationId: string) =>
    entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        recordId,
        f.company,
        { source: payment, applicationId },
      ),
    );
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
  const refundRow = async (id: string) =>
    (await headers(refundType)).filter((row) => row.id === id);

  // 3a. CAD 33.07 against the CAD 33.06 payment refuses at review, before
  // any grant or payout, on its own draft.
  const over = await draftRefund('33.07');
  const overDraft = await refundRow(over);
  assert.equal(overDraft.length, 1);
  assert.equal(overDraft[0].number, null, 'a draft refund was numbered');
  const beforePayout = async () => {
    assert.deepEqual(await applications(), [], 'a refund applied the payment');
    assert.deepEqual(await headers(receiptType), [released.receipt]);
    assert.deepEqual(await refundRow(over), overDraft);
    assert.deepEqual(await ledger(), afterReversal, 'a refund paid out');
    assert.deepEqual(await stock(), stockBefore, 'a refund moved stock');
  };
  await beforePayout();
  await assert.rejects(
    reviewRefund(over, randomUUID()),
    /openItem\.exceedsBalance/u,
    'a refund above the payment was reviewed',
  );
  await beforePayout();

  // 3b. CAD 33.06: reviewed against its own posting and the payment.
  const refund = await draftRefund('33.06');
  const draftRow = await refundRow(refund);
  assert.equal(draftRow[0].number, null);
  await beforePayout();
  const applicationId = randomUUID();
  const { review } = await reviewRefund(refund, applicationId);
  const posting = review.rows
    .map((row) => row.slice(1))
    .filter((row) => row[0] === 'cash' || row[0] === 'receivable')
    .sort();
  assert.deepEqual(
    posting,
    [
      ['cash', '', '', '33.06'],
      ['receivable', '', '33.06', ''],
    ],
    'the refund reviewed another posting',
  );
  const reviewed = review.input as {
    recordId: string;
    arguments: { application: Record<string, unknown> };
  };
  assert.equal(reviewed.recordId, refund);
  assert.deepEqual(
    reviewed.arguments.application,
    {
      applicationId,
      source: payment,
      sourceRevision: released.receipt.revision,
    },
    'the review did not resolve the payment at its current revision',
  );
  // The reviewed input under an ordinarily minted confirmation is refused:
  // only the reviewed grant issues the refund.
  await assert.rejects(
    async () =>
      invoke(await request(refundType + '_action_issue', review.input)),
    'an ordinary confirmation paid out the refund',
  );
  await beforePayout();
  assert.deepEqual(await refundRow(refund), draftRow);

  // 3c. One step on the signed-in refund page (SIGNED-SETTLEMENT-COMPLETE-1):
  // choose the payment, review, confirm. The payout posts and the payment
  // settles the refund.
  const issued = await issueOnStaffTargetPage(
    f,
    session,
    refundType,
    draftRow[0]!,
    payment,
    {
      summary:
        'Apply CAD 33.06 from ' +
        String(released.receipt.number) +
        '. Available CAD 33.06. Remaining CAD 0.00.',
      unchanged: async () => {
        await beforePayout();
        assert.deepEqual(await refundRow(refund), draftRow);
      },
    },
  );
  const paidOut = await ledger();
  const payout = paidOut.filter((r) => r.record_id === refund);
  const common = {
    entry_id: payout[0]?.entry_id,
    record_id: refund,
    reason_code: 'openItem.issue',
    entry_kind: 'posting',
    currency_code: 'CAD',
    amount: '3306',
  };
  assert.deepEqual(
    payout,
    [
      { ...common, role_id: role + 'cash', side: 'C' },
      { ...common, role_id: role + 'receivable', side: 'D' },
    ],
    'the refund did not pay cash out of receivables',
  );
  assert.deepEqual(
    paidOut.filter((r) => r.record_id !== refund),
    afterReversal,
    'the refund changed other journals',
  );
  const [settledRefund] = await refundRow(refund);
  assert.ok(settledRefund);
  // The confirmed form chose its own line ID; the review above is not reused.
  const [paidFrom] = await applications();
  assert.ok(paidFrom);
  const appliedId = String(paidFrom.id);
  assert.match(settledRefund.number, /^RF-0*1$/u);
  const settled = async () => {
    assert.deepEqual(
      await applications(),
      [{ id: appliedId, credit: payment, refund, amount: '33.06' }],
      'the refund was not settled by one application of the payment',
    );
    assert.deepEqual(
      await headers(receiptType),
      [
        {
          ...released.receipt,
          revision: released.receipt.revision + 1,
          state: ns + 'state.' + receiptType + '_settled',
          applied: '33.06',
          balance: '0',
        },
      ],
      'unexpected balance after the refund on ' + receiptType,
    );
    assert.deepEqual(
      await refundRow(refund),
      [
        {
          id: refund,
          revision: settledRefund.revision,
          state: ns + 'state.' + refundType + '_settled',
          number: settledRefund.number,
          ...open,
          applied: '33.06',
          balance: '0',
        },
      ],
      'unexpected balance after the refund on ' + refundType,
    );
    assert.deepEqual(await refundRow(over), overDraft);
    assert.deepEqual(await headers(bill), [voidedBill]);
    assert.deepEqual(await ledger(), paidOut, 'the application posted');
    assert.deepEqual(await stock(), stockBefore, 'the refund moved stock');
  };
  await settled();
  // The exact retry replays the first result and changes nothing.
  await issued.retry();
  await settled();

  // ---- 4. The payment cannot be refunded twice.
  const cent = await draftRefund('0.01');
  const centDraft = await refundRow(cent);
  assert.equal(centDraft.length, 1);
  assert.equal(centDraft[0].number, null);
  await assert.rejects(
    reviewRefund(cent, randomUUID()),
    /openItem\.(exceedsBalance|sourceNotOpen)/u,
    'a settled payment was reviewed for a second refund',
  );
  // The standalone application returns the application itself. Give this
  // fixture its original read permission so a policy denial cannot stand
  // in for the engine's exhausted-credit check.
  await grant(ns + 'permission.' + application + '_read');
  await assert.rejects(
    async () =>
      invoke(
        await request(application + '_create', {
          recordId: payment,
          expectedRevision: released.receipt.revision + 1,
          arguments: {
            lines: [
              { applicationId: randomUUID(), target: refund, amount: '0.01' },
            ],
          },
        }),
      ),
    /openItem\.sourceNotOpen/u,
    'the payment was refunded twice',
  );
  await settled();
  assert.deepEqual(await refundRow(cent), centDraft);

  // ---- 5. The payment stays recorded as received; no stock moved.
  const final = await ledger();
  assert.deepEqual(
    final.filter(
      (r) => r.record_id === payment && r.reason_code !== 'openItem.issue',
    ),
    [],
    'the refunded payment was voided as if never paid',
  );
  assert.deepEqual(
    final.filter((r) => r.record_id === payment),
    returnedBooks.filter((r) => r.record_id === payment),
  );
  assert.deepEqual(await stock(), stockBefore, 'the refund moved stock');
  assert.deepEqual(
    others(final).filter((r) => r.record_id !== refund),
    others(returnedBooks),
    'the refund changed the stock journal',
  );
  // Net: receivable clears; the cash paid out matches the funds received.
  const net = new Map<string, number>();
  for (const r of final.filter(
    (row) => financial.has(row.record_id as string) || row.record_id === refund,
  ))
    net.set(
      r.role_id as string,
      (net.get(r.role_id as string) ?? 0) +
        (r.side === 'D' ? 1 : -1) * Number(r.amount),
    );
  assert.deepEqual(
    Object.fromEntries([...net].filter(([, v]) => v !== 0).sort()),
    { [role + 'cash']: -3306, [role + 'undeposited_funds']: 3306 },
    'the refunded sale left another balance in the books',
  );
}
