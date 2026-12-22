import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationRequestEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { issueThroughForm } from './from-blank-journey.js';
import type { planningSession } from './staff-planning-session.js';
import type { StaffPages } from './staff-record-pages.js';

/** Reads only: the company's stored records and journal (no command). */
export function billingReads(f: BrowserStaffFixture) {
  const ns = 'northstar.app:';
  const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
  const table = (local: string) =>
    'north_star_module.' + physicalNameFor('table', ns + 'entity.' + local);
  const link = (name: string) =>
    physicalNameFor('column', ns + 'relation.' + name + '/target-record-id');
  const live =
    'tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NULL';
  const ledger = async () =>
    (
      await f.pool.query(
        `SELECT x.entry_id, x.record_id, x.reason_code, x.entry_kind, x.currency_code, l.role_id, l.side, l.amount::text
       FROM platform.ledger_entries x LEFT JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
      WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
      ORDER BY x.entry_id,l.role_id,l.line_number`,
        scope,
      )
    ).rows;
  return { scope, table, link, live, ledger };
}

export async function staffBillingCommands(
  f: BrowserStaffFixture,
  handle: string,
) {
  const ns = 'northstar.app:';
  const { entry, operationGateway, operationMediation } =
    await staffDocumentGateway(f, handle);
  const request = (local: string, input: ImmutableJsonValue) =>
    entry.run({}, async (view) => {
      const operationId = ns + 'operation.' + local;
      const operation = parsePinnedOperationCatalog(
        view.projections.operation.payload,
      ).find((op) => op.operationId === operationId);
      assert.ok(operation, 'missing published operation ' + local);
      return {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: randomUUID(),
        confirmationGrant:
          operation.confirmation === 'humanRequired'
            ? operationMediation.issueConfirmationGrant(
                view,
                operationId,
                input,
              )
            : null,
      } as const;
    });
  const invoke = async (command: SemanticOperationRequestEnvelope) => {
    const result = await entry.run({}, (view) =>
      operationGateway.invoke(
        view,
        command,
        operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(
      result.outcome,
      'succeeded',
      command.operationId + ' ' + JSON.stringify(result),
    );
    assert.ok(result.trust?.invocationId);
    return result;
  };
  const { scope, table, link, live, ledger } = billingReads(f);
  return {
    entry,
    operationGateway,
    request,
    invoke,
    scope,
    table,
    link,
    live,
    ledger,
  };
}

// Every write goes through the published operations under the staff session.
// Inspect the stored source, invoice and journal independently of the previews.
export async function staffIssuedInvoice(
  f: BrowserStaffFixture,
  handle: string,
  recordId: string,
  customer: string,
): Promise<string> {
  const ns = 'northstar.app:';
  const order = 'custom_dispatch_orders';
  const bill = 'custom_customer_bill';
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
  const field = (name: string) => ns + 'field.' + bill + '_' + name;
  const column = (name: string) => physicalNameFor('column', field(name));
  const source = await f.pool.query<{ id: string; revision: number }>(
    `SELECT record_id AS id, revision::int FROM ${table(order + '_lines')}
      WHERE ${live} AND ${link(order + '_lines_parent')}=$4`,
    [...scope, recordId],
  );
  assert.equal(source.rowCount, 1);
  const headers = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${link(bill + '_customer')} AS customer,
       ${column('currency')} AS currency, ${column('number')} AS number,
       trim_scale(${column('subtotal')})::text AS subtotal, trim_scale(${column('total')})::text AS total,
       trim_scale(${column('applied')})::text AS applied, trim_scale(${column('balance')})::text AS balance
       FROM ${table(bill)} WHERE ${live}`,
        scope,
      )
    ).rows;
  const lines = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${link(bill + '_lines_parent')} AS parent,
      trim_scale(${column('lines_amount')})::text AS amount
       FROM ${table(bill + '_lines')} WHERE ${live}`,
        scope,
      )
    ).rows;
  const initial = await ledger();
  const generate = () =>
    request(order + '_customer_bill_generate', {
      recordId,
      expectedRevision: 2,
    });
  const command = await generate();
  const draft = await invoke(command);
  assert.equal(draft.readBack?.recordId, recordId);
  const { documentId: invoice, drafted } = draft.capabilityResult as {
    documentId: string;
    drafted: number;
  };
  assert.ok(invoice);
  assert.equal(drafted, 1);
  const before = await headers();
  assert.equal(before.length, 1);
  assert.equal(before[0].id, invoice);
  assert.equal(before[0].customer, customer);
  assert.equal(before[0].currency, 'CAD');
  const generated = await lines();
  assert.equal(generated.length, 1);
  assert.equal(generated[0].parent, invoice);
  assert.equal(
    generated[0].amount,
    '33.06',
    'the generated invoice did not use the selected money field',
  );
  const retry = await invoke(command);
  assert.deepEqual(retry.trust, draft.trust);
  assert.deepEqual(retry.capabilityResult, draft.capabilityResult);
  await assert.rejects(
    async () => invoke(await generate()),
    /Nothing new to bill/u,
  );
  assert.deepEqual(await headers(), before);
  assert.deepEqual(await lines(), generated);
  const today = await f.pool.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  await invoke(
    await request(bill + '_update', {
      recordId: invoice,
      expectedRevision: before[0].revision,
      patch: { [field('document_date')]: today.rows[0]!.day },
    }),
  );
  const operationId = ns + 'operation.' + bill + '_action_issue';
  const { review, grant } = await entry.run({}, (view) =>
    operationGateway.prepareIssueConfirmation(
      view,
      operationId,
      invoice,
      f.company,
    ),
  );
  assert.match(review.summary, /^Total CAD 33\.06\./u);
  assert.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
    ['receivable', '', '33.06', ''],
    ['revenue', '', '', '33.06'],
  ]);
  assert.deepEqual(
    await ledger(),
    initial,
    'draft or review changed the books',
  );
  const issue = {
    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
    operationId,
    input: review.input,
    confirmationGrant: grant,
    idempotencyKey: randomUUID(),
  } as const;
  const posted = await invoke(issue);
  assert.equal(posted.readBack?.recordId, invoice);
  const issued = await headers();
  assert.equal(issued.length, 1);
  assert.match(issued[0].number, /^CB-0*1$/u);
  assert.deepEqual(issued, [
    {
      ...before[0],
      number: issued[0].number,
      revision: posted.readBack!.revision,
      subtotal: '33.06',
      total: '33.06',
      applied: '0',
      balance: '33.06',
    },
  ]);
  const books = await ledger();
  assert.deepEqual(
    books.filter((row) => row.record_id !== invoice),
    initial,
  );
  const journal = books.filter((row) => row.record_id === invoice);
  const expected = {
    entry_id: journal[0]?.entry_id,
    record_id: invoice,
    reason_code: 'openItem.issue',
    entry_kind: 'posting',
    currency_code: 'CAD',
    amount: '3306',
  };
  assert.deepEqual(journal, [
    { ...expected, role_id: 'northstar.ledger:role.receivable', side: 'D' },
    { ...expected, role_id: 'northstar.ledger:role.revenue', side: 'C' },
  ]);
  assert.deepEqual((await invoke(issue)).trust, posted.trust);
  await assert.rejects(
    async () => invoke(await generate()),
    /Nothing new to bill/u,
  );
  assert.deepEqual(await ledger(), books);
  assert.deepEqual(await headers(), issued);
  assert.deepEqual(await lines(), generated);
  const supplied = await f.pool.query(
    `SELECT item_id, line_id, sources, issued_at IS NOT NULL AS issued
       FROM platform.open_item_supplied_lines
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND released_at IS NULL`,
    scope,
  );
  assert.deepEqual(supplied.rows, [
    {
      item_id: invoice,
      line_id: generated[0].id,
      issued: true,
      sources: [
        {
          entityId: ns + 'entity.' + order + '_lines',
          recordId: source.rows[0]!.id,
          revision: source.rows[0]!.revision,
        },
      ],
    },
  ]);
  return invoice;
}

/**
 * OWNER-JOURNEYS-3. The same invoice made on the signed-in pages: the order's
 * "Bill lines" Task drafts it, a second press finds nothing new to bill, the
 * owner sets its date with Edit and issues it from its record page; the
 * preview is read from the page. The stored invoice, its line, the journal
 * and the supplied-line ledger are checked as in `staffIssuedInvoice`.
 */
export async function issueInvoiceOnPages(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  pages: StaffPages,
  recordId: string,
  customer: string,
): Promise<string> {
  const ns = 'northstar.app:';
  const order = 'custom_dispatch_orders';
  const bill = 'custom_customer_bill';
  const { scope, table, link, live, ledger } = billingReads(f);
  const field = (name: string) => ns + 'field.' + bill + '_' + name;
  const column = (name: string) => physicalNameFor('column', field(name));
  const source = await f.pool.query<{ id: string; revision: number }>(
    `SELECT record_id AS id, revision::int FROM ${table(order + '_lines')}
      WHERE ${live} AND ${link(order + '_lines_parent')}=$4`,
    [...scope, recordId],
  );
  assert.equal(source.rowCount, 1);
  const headers = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${link(bill + '_customer')} AS customer,
       ${column('currency')} AS currency, ${column('number')} AS number,
       trim_scale(${column('subtotal')})::text AS subtotal, trim_scale(${column('total')})::text AS total,
       trim_scale(${column('applied')})::text AS applied, trim_scale(${column('balance')})::text AS balance
       FROM ${table(bill)} WHERE ${live}`,
        scope,
      )
    ).rows;
  const lines = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${link(bill + '_lines_parent')} AS parent,
      trim_scale(${column('lines_amount')})::text AS amount
       FROM ${table(bill + '_lines')} WHERE ${live}`,
        scope,
      )
    ).rows;
  const initial = await ledger();
  const generate = ns + 'action.' + order + '_customer_bill_generate';
  await pages.record('Dispatch orders', recordId);
  const billed = await pages.task('Bill lines', generate);
  // OWNER-JOURNEYS-4 (review M3): the review page is read before it is
  // confirmed, and the last page says the Task is done.
  assert.match(
    billed.shown[1] ?? '',
    /Bill this Dispatch orders's lines onto an Customer bill\./u,
    'the Bill lines review page did not say what it bills',
  );
  assert.match(billed.shown.at(-1) ?? '', /Bill lines: done/u);
  const before = await headers();
  assert.equal(before.length, 1, 'Bill lines did not draft one invoice');
  const invoice = before[0].id as string;
  assert.equal(before[0].customer, customer);
  assert.equal(before[0].currency, 'CAD');
  const generated = await lines();
  assert.equal(generated.length, 1);
  assert.equal(generated[0].parent, invoice);
  assert.equal(
    generated[0].amount,
    '33.06',
    'the generated invoice did not use the selected money field',
  );
  // Pressed again, the Task is refused and drafts nothing. (The page names
  // the refusal only as unavailable, not as "Nothing new to bill".)
  const nothingNew = async () => {
    await pages.record('Dispatch orders', recordId);
    const { steps } = await pages.task('Bill lines', generate);
    assert.match(
      steps.at(-1)!,
      /data-diagnostic-code="OPERATION_UNAVAILABLE"|Nothing new to bill/u,
      'a second Bill lines was not refused',
    );
  };
  await nothingNew();
  assert.deepEqual(await headers(), before);
  assert.deepEqual(await lines(), generated);
  const today = await f.pool.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  await pages.record('Customer bill', invoice);
  await pages.edit({ [bill + '_document_date']: today.rows[0]!.day });
  const dated = await headers();
  assert.deepEqual(
    withoutRevision(dated),
    withoutRevision(before),
    'Edit changed more than the date',
  );
  assert.deepEqual(
    await ledger(),
    initial,
    'draft or review changed the books',
  );
  const issued = await issueThroughForm(
    f,
    session,
    pages,
    'Customer bill',
    bill,
    invoice,
    (shown) => {
      assert.match(shown.summary, /^Total CAD 33\.06\./u);
      // OWNER-JOURNEYS-4 (review M2): whole rows, the account a person
      // reads included.
      assert.deepEqual(
        [...shown.rows].sort(),
        [
          ['1100 Accounts receivable', 'receivable', '', '33.06', ''],
          ['4000 Revenue', 'revenue', '', '', '33.06'],
        ],
        'the invoice page did not move CAD 33.06 from revenue to the receivable',
      );
    },
    { retry: true },
  );
  assert.match(issued.number, /^CB-0*1$/u);
  const stored = await headers();
  assert.deepEqual(stored, [
    {
      ...dated[0],
      number: stored[0].number,
      revision: stored[0].revision,
      subtotal: '33.06',
      total: '33.06',
      applied: '0',
      balance: '33.06',
    },
  ]);
  const books = await ledger();
  assert.deepEqual(
    books.filter((row) => row.record_id !== invoice),
    initial,
  );
  const journal = books.filter((row) => row.record_id === invoice);
  const expected = {
    entry_id: journal[0]?.entry_id,
    record_id: invoice,
    reason_code: 'openItem.issue',
    entry_kind: 'posting',
    currency_code: 'CAD',
    amount: '3306',
  };
  assert.deepEqual(journal, [
    { ...expected, role_id: 'northstar.ledger:role.receivable', side: 'D' },
    { ...expected, role_id: 'northstar.ledger:role.revenue', side: 'C' },
  ]);
  await nothingNew();
  assert.deepEqual(await ledger(), books);
  assert.deepEqual(await headers(), stored);
  assert.deepEqual(await lines(), generated);
  const supplied = await f.pool.query(
    `SELECT item_id, line_id, sources, issued_at IS NOT NULL AS issued
       FROM platform.open_item_supplied_lines
      WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND released_at IS NULL`,
    scope,
  );
  assert.deepEqual(supplied.rows, [
    {
      item_id: invoice,
      line_id: generated[0].id,
      issued: true,
      sources: [
        {
          entityId: ns + 'entity.' + order + '_lines',
          recordId: source.rows[0]!.id,
          revision: source.rows[0]!.revision,
        },
      ],
    },
  ]);
  return invoice;
}

/** A header without the fields an Edit of the date may move. */
const withoutRevision = (rows: Record<string, unknown>[]) =>
  rows.map((row) =>
    Object.fromEntries(Object.entries(row).filter(([k]) => k !== 'revision')),
  );
