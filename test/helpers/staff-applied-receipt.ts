import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { staffStockCommands } from './staff-priced-receipt.js';

// Two distinct decisions. Posting the receipt must not pay the invoice.
// Applying it must not create another journal.
export async function staffAppliedReceipt(
  f: BrowserStaffFixture,
  handle: string,
  invoice: string,
  customer: string,
): Promise<void> {
  const ns = 'northstar.app:';
  const receipt = 'custom_customer_receipt';
  const bill = 'custom_customer_bill';
  const allocation = 'custom_payment_allocation';
  const {
    entry,
    operationGateway,
    request,
    invoke,
    scope,
    table,
    link,
    live,
    ledger,
  } = await staffBillingCommands(f, handle);
  const field = (name: string) =>
    physicalNameFor('column', ns + 'field.' + name);
  const headers = async (entity: string) => {
    const column = (name: string) => field(entity + '_' + name);
    return (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${link(entity + '_customer')} AS customer,
          ${column('number')} AS number, ${column('currency')} AS currency,
          trim_scale(${column('total')})::text AS total,
          trim_scale(${column('applied')})::text AS applied,
          trim_scale(${column('balance')})::text AS balance
          FROM ${table(entity)} WHERE ${live}`,
        scope,
      )
    ).rows;
  };
  const allocations = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, ${link(allocation + '_receipt')} AS source,
      ${link(allocation + '_invoice')} AS target,
      trim_scale(${field(allocation + '_amount')})::text AS amount
      FROM ${table(allocation)} WHERE ${live}`,
        scope,
      )
    ).rows;
  const initial = await ledger();
  const billed = await headers(bill);
  const open = {
    customer,
    currency: 'CAD',
    total: '33.06',
    applied: '0',
    balance: '33.06',
  };
  assert.equal(billed.length, 1);
  assert.match(billed[0].number, /^CB-0*1$/u);
  assert.deepEqual(billed, [
    {
      id: invoice,
      revision: billed[0].revision,
      number: billed[0].number,
      ...open,
    },
  ]);
  assert.deepEqual(await headers(receipt), []);
  assert.deepEqual(await allocations(), []);
  const { create } = await staffStockCommands(f, handle);
  const today = await f.pool.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  const payment = await create(
    receipt,
    {
      name: 'Transfer',
      currency: 'CAD',
      amount: '33.06',
      document_date: today.rows[0]!.day,
    },
    { customer },
  );
  const operationId = ns + 'operation.' + receipt + '_action_issue';
  const { review, grant } = await entry.run({}, (view) =>
    operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      payment,
      f.company,
    ),
  );
  assert.match(review.summary, /^Total CAD 33\.06\./u);
  assert.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
    ['receivable', '', '', '33.06'],
    ['undeposited funds', '', '33.06', ''],
  ]);
  assert.deepEqual(
    await ledger(),
    initial,
    'receipt draft or preview posted a journal',
  );
  const issue = {
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: review.input,
    confirmationGrant: grant,
    idempotencyKey: randomUUID(),
  } as const;
  const posted = await invoke(issue);
  assert.equal(posted.readBack?.recordId, payment);
  const received = await headers(receipt);
  assert.equal(received.length, 1);
  assert.match(received[0].number, /^RC-0*1$/u);
  assert.deepEqual(received, [
    {
      id: payment,
      revision: posted.readBack!.revision,
      number: received[0].number,
      ...open,
    },
  ]);
  const books = await ledger();
  assert.deepEqual(
    books.filter((row) => row.record_id !== payment),
    initial,
    'receipt changed prior postings',
  );
  const journal = books.filter((row) => row.record_id === payment);
  const expected = {
    entry_id: journal[0]?.entry_id,
    record_id: payment,
    reason_code: 'openItem.issue',
    entry_kind: 'posting',
    currency_code: 'CAD',
    amount: '3306',
  };
  assert.deepEqual(journal, [
    { ...expected, role_id: 'northstar.ledger:role.receivable', side: 'C' },
    {
      ...expected,
      role_id: 'northstar.ledger:role.undeposited_funds',
      side: 'D',
    },
  ]);
  const unallocated = async () => {
    assert.deepEqual(await allocations(), []);
    assert.deepEqual(
      await headers(bill),
      billed,
      'invoice changed before application',
    );
    assert.deepEqual(await headers(receipt), received);
    assert.deepEqual(await ledger(), books);
  };
  await unallocated();
  assert.deepEqual((await invoke(issue)).trust, posted.trust);
  await unallocated();
  const apply = (applicationId: string, amount: string) =>
    request(allocation + '_create', {
      recordId: payment,
      expectedRevision: posted.readBack!.revision,
      arguments: { lines: [{ applicationId, target: invoice, amount }] },
    });
  await assert.rejects(
    async () => invoke(await apply(randomUUID(), '33.07')),
    /openItem\.exceedsBalance/u,
  );
  await unallocated();
  const id = randomUUID();
  const command = await apply(id, '33.06');
  const settled = async () => {
    assert.deepEqual(
      await allocations(),
      [{ id, source: payment, target: invoice, amount: '33.06' }],
      'expected one receipt allocation against the chosen invoice',
    );
    for (const [entity, prior] of [
      [receipt, received[0]!],
      [bill, billed[0]!],
    ] as const) {
      assert.deepEqual(
        await headers(entity),
        [
          {
            ...prior,
            revision: prior.revision + 1,
            applied: '33.06',
            balance: '0',
          },
        ],
        'unexpected open item balance after payment on ' + entity,
      );
    }
    assert.deepEqual(await ledger(), books, 'allocation changed the books');
  };
  const result = await invoke(command);
  await settled();
  assert.deepEqual((await invoke(command)).trust, result.trust);
  await settled();
}
