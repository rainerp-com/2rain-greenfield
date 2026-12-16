import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ReleasedPayment } from './staff-applied-receipt.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { publishRefund, type RefundSource } from './staff-refund-settlement.js';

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
 * customer refund published in the Builder (reviewed by another person),
 * issued as a cash payout and settled from that same receipt with the
 * release's own application. Every write is a published operation under the
 * staff session; only assertions read stored rows. Grants and the cash
 * account are fixture setup only.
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
  const reverse = await request(bill + '_action_void', {
    recordId: invoice,
    expectedRevision: released.bill.revision,
    arguments: {},
  });
  const reversed = await invoke(reverse);
  assert.deepEqual(
    (await invoke(reverse)).trust,
    reversed.trust,
    'the invoice reversal replayed differently',
  );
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
    application + '_read',
    application + '_create',
  ])
    await grant(ns + 'permission.' + id);
  // Setup only: the company's cash account for the payout.
  await f.pool.query(
    "INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),'1000',$4,true,'1000')",
    [...scope, role + 'cash'],
  );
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

  // ---- 3. Issue the cash refund, confirmed against its own posting.
  const { create } = await staffStockCommands(f, session.handle);
  const day = (
    await f.pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const refund = await create(
    refundType,
    {
      name: 'Refund of returned sale',
      currency: 'CAD',
      amount: '33.06',
      document_date: day,
    },
    { customer },
  );
  assert.deepEqual(await ledger(), afterReversal, 'the draft refund posted');
  const operationId = ns + 'operation.' + refundType + '_action_issue';
  const { review, grant: confirmation } = await entry.run({}, (view) =>
    operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      refund,
      f.company,
    ),
  );
  assert.deepEqual(
    review.rows.map((row) => row.slice(1)).sort(),
    [
      ['cash', '', '', '33.06'],
      ['receivable', '', '33.06', ''],
    ],
    'the refund reviewed another posting',
  );
  const issue = {
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: review.input,
    confirmationGrant: confirmation,
    idempotencyKey: randomUUID(),
  } as const;
  const issued = await invoke(issue);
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
  assert.deepEqual((await invoke(issue)).trust, issued.trust);
  assert.deepEqual(await ledger(), paidOut, 'the refund replay posted again');
  const [refundRow] = await headers(refundType);
  assert.ok(refundRow);
  assert.match(refundRow.number, /^RF-0*1$/u);
  assert.deepEqual(refundRow, {
    id: refund,
    revision: issued.readBack!.revision,
    state: ns + 'state.' + refundType + '_open',
    number: refundRow.number,
    ...open,
  });

  // ---- 4. Settle the refund from the paid receipt, once, within both.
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
  const allocate = (id: string, amount: string, revision: number) =>
    request(application + '_create', {
      recordId: payment,
      expectedRevision: revision,
      arguments: { lines: [{ applicationId: id, target: refund, amount }] },
    });
  const unchanged = async () => {
    assert.deepEqual(await applications(), []);
    assert.deepEqual(await headers(receiptType), [released.receipt]);
    assert.deepEqual(await headers(refundType), [refundRow]);
    assert.deepEqual(await ledger(), paidOut);
  };
  await unchanged();
  await assert.rejects(
    async () =>
      invoke(await allocate(randomUUID(), '33.07', released.receipt.revision)),
    /openItem\.exceedsBalance/u,
    'more than the payment was refunded',
  );
  await unchanged();
  const applicationId = randomUUID();
  const settle = await allocate(
    applicationId,
    '33.06',
    released.receipt.revision,
  );
  const settled = async () => {
    assert.deepEqual(await applications(), [
      { id: applicationId, credit: payment, refund, amount: '33.06' },
    ]);
    for (const [type, prior] of [
      [receiptType, released.receipt],
      [refundType, refundRow],
    ] as const)
      assert.deepEqual(
        await headers(type),
        [
          {
            ...prior,
            revision: prior.revision + 1,
            state: ns + 'state.' + type + '_settled',
            applied: '33.06',
            balance: '0',
          },
        ],
        'unexpected balance after the refund on ' + type,
      );
    assert.deepEqual(await headers(bill), [voidedBill]);
    assert.deepEqual(await ledger(), paidOut, 'the application posted');
  };
  const applied = await invoke(settle);
  await settled();
  assert.deepEqual((await invoke(settle)).trust, applied.trust);
  await settled();
  // A second refund of the same payment is refused.
  await assert.rejects(
    async () =>
      invoke(
        await allocate(randomUUID(), '0.01', released.receipt.revision + 1),
      ),
    /openItem\./u,
    'the payment was refunded twice',
  );
  await settled();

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
