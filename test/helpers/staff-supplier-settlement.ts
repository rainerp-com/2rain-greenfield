import type { planningSession } from './staff-planning-session.js';
import { checkOpenBalances, retryStaffIssue } from './staff-payment-form.js';
import {
  PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
  PREDICATE_POSITION_PROFILE_VERSION,
  canonicalizeAndHash,
} from '../../packages/canonical-model/src/index.js';
import { submitSurfaceRuntimeIntent } from '../../apps/web/src/surface-runtime.js';
import { staffDocumentGateway } from './staff-document-stock.js';
import { field as hidden } from './staff-preview-client.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import { staffStockCommands } from './staff-priced-receipt.js';

// Exercise the owner's published operations. Only the assertions read the
// stored figures and ledger directly. No stock or bank movement is implied.
export async function staffSupplierSettlement(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  supplier: string,
): Promise<void> {
  const { handle } = session;
  const ns = 'northstar.app:';
  const billType = 'custom_supplier_bill';
  const paymentType = 'custom_supplier_payment';
  const allocation = 'custom_supplier_allocation';
  const total = '32.47';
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
  const { create } = await staffStockCommands(f, handle);
  const field = (local: string) =>
    physicalNameFor('column', ns + 'field.' + local);
  const header = async (type: string, record?: string) => {
    const column = (name: string) => field(type + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + type,
    );
    const { rows } = await f.pool.query(
      `SELECT record_id AS id, revision::int, ${link(type + '_supplier')} AS supplier,
          ${column('number')} AS number, ${column('currency')} AS currency, ${state} AS state,
          trim_scale(${column('total')})::text AS total,
          trim_scale(${column('applied')})::text AS applied,
          trim_scale(${column('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live} ${record ? 'AND record_id=$4' : ''}`,
      record ? [...scope, record] : scope,
    );
    assert.equal(rows.length, 1, 'expected exactly one ' + type);
    return rows[0]!;
  };
  const applications = async () =>
    (
      await f.pool.query(
        `SELECT record_id AS id, ${link(allocation + '_payment')} AS payment,
          ${link(allocation + '_bill')} AS bill,
          trim_scale(${field(allocation + '_amount')})::text AS amount
         FROM ${table(allocation)} WHERE ${live}
         ORDER BY ${field(allocation + '_amount')}`,
        scope,
      )
    ).rows;

  const today = await f.pool.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  const terms = { currency: 'CAD', document_date: today.rows[0]!.day };
  const initial = await ledger();
  const bill = await create(
    billType,
    { name: 'Supplier charges', ...terms },
    { supplier },
  );
  for (const [line_number, item, amount] of [
    ['1', 'Inspection', '12.34'],
    ['2', 'Handling', '20.13'],
  ] as const)
    await create(
      billType + '_lines',
      { line_number, item, amount },
      { parent: bill },
    );
  const payment = await create(
    paymentType,
    { name: 'Payment', ...terms, amount: total },
    { supplier },
  );
  assert.deepEqual(await ledger(), initial, 'drafts posted a journal');

  const issue = async (
    type: string,
    id: string,
    prefix: RegExp,
    debit: string,
    credit: string,
    party = supplier,
    value = total,
  ) => {
    const before = await ledger();
    const operationId = ns + 'operation.' + type + '_action_issue';
    const { review, grant } = await entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        id,
        f.company,
      ),
    );
    assert.ok(review.summary.startsWith('Total CAD ' + value + '.'));
    assert.deepEqual(
      review.rows.map((row) => row.slice(1)).sort(),
      [
        [debit, '', value, ''],
        [credit, '', '', value],
      ].sort(),
    );
    assert.deepEqual(await ledger(), before, 'preview posted a journal');
    const command = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input: review.input,
      confirmationGrant: grant,
      idempotencyKey: randomUUID(),
    } as const;
    const result = await invoke(command);
    assert.equal(result.readBack?.recordId, id);
    const row = await header(type, id);
    assert.match(row.number, prefix);
    assert.deepEqual(row, {
      id,
      revision: result.readBack!.revision,
      supplier: party,
      number: row.number,
      currency: 'CAD',
      state: ns + 'state.' + type + '_open',
      total: value,
      applied: '0',
      balance: value,
    });
    const after = await ledger();
    assert.deepEqual(
      after.filter((r) => r.record_id !== id),
      before,
    );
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
    assert.deepEqual(
      legs,
      [
        { ...common, role_id: role + debit, side: 'D' },
        { ...common, role_id: role + credit, side: 'C' },
      ].sort((a, b) => a.role_id.localeCompare(b.role_id)),
    );
    assert.deepEqual((await invoke(command)).trust, result.trust);
    assert.deepEqual(await ledger(), after, 'issue replay changed the books');
    assert.deepEqual(await header(type, id), row);
    return row;
  };
  const billed = await issue(billType, bill, /^SB-0*1$/u, 'expense', 'payable');
  const paid = await issue(
    paymentType,
    payment,
    /^SP-0*1$/u,
    'payable',
    'cash',
  );
  const posted = await ledger();
  assert.equal(posted.length, initial.length + 4);
  const accounts = await f.pool.query(
    `SELECT DISTINCT l.account_id FROM platform.ledger_entries x
       JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
       WHERE x.tenant_id=$1 AND x.environment_id=$2 AND x.company_id=$3
       AND x.record_id IN ($4,$5) AND l.role_id='northstar.ledger:role.payable'`,
    [...scope, bill, payment],
  );
  assert.equal(
    accounts.rowCount,
    1,
    'the two journals used different payable accounts',
  );

  const expected: {
    id: string;
    payment: string;
    bill: string;
    amount: string;
  }[] = [];
  const check = async (applied: string, balance: string, state: string) => {
    assert.deepEqual(await applications(), expected);
    for (const [type, prior] of [
      [billType, billed],
      [paymentType, paid],
    ] as const)
      assert.deepEqual(await header(type), {
        ...prior,
        revision: prior.revision + expected.length,
        applied,
        balance,
        state: ns + 'state.' + type + '_' + state,
      });
    assert.deepEqual(await ledger(), posted, 'application changed the ledger');
  };
  const allocate = (id: string, amount: string) =>
    request(allocation + '_create', {
      recordId: payment,
      expectedRevision: paid.revision + expected.length,
      arguments: { lines: [{ applicationId: id, target: bill, amount }] },
    });
  await check('0', total, 'open');
  for (const [amount, applied, balance, state] of [
    ['12.34', '12.34', '20.13', 'partially_settled'],
    ['20.13', total, '0', 'settled'],
  ] as const) {
    if (balance !== '0') {
      // Lose the allocation readback only after a separate connection sees
      // the committed partial payment. Both balances still permit a duplicate.
      let failures = 0;
      let line = '';
      const surface = await staffDocumentGateway(f, handle, {
        async narrow({ definition }) {
          if (
            line &&
            !failures &&
            definition.queryType === 'get' &&
            definition.sourceEntityId === ns + 'entity.' + allocation &&
            (await applications()).some((row) => row.id === line)
          ) {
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
              positionProfileVersion: PREDICATE_POSITION_PROFILE_VERSION,
              predicateDigest: canonicalizeAndHash(filter).contentHash,
              root: { kind: 'booleanPredicate', value: true },
              schemaVersion: PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
            },
          };
        },
      });
      const path =
        '/?' +
        new URLSearchParams({
          surface: ns + 'surface.' + paymentType + '_detail',
          record: payment,
          [ns + 'parameter.' + paymentType + '_get_legal_entity_scope']:
            f.company,
          openBalances: '1',
        });
      const submit = (fields: Record<string, string>) =>
        surface.entry.run({}, (view) =>
          submitSurfaceRuntimeIntent(view, path, fields, surface),
        );
      const selection = {
        operationId: ns + 'operation.' + allocation + '_create',
        expectedRevision: String(paid.revision),
        balanceTarget: bill,
        balanceAmount: amount,
      };
      const preview = await submit({ ...selection, paymentAction: 'review' });
      assert.equal(preview.statusCode, 200);
      line = hidden(preview.html, 'applicationId');
      const confirm = {
        ...selection,
        paymentAction: 'apply',
        applicationId: line,
        confirmationGrant: hidden(preview.html, 'confirmationGrant'),
      };
      const interrupted = await submit(confirm);
      assert.equal(failures, 1);
      expected.push({ id: line, payment, bill, amount });
      await check(applied, balance, state);
      assert.equal(interrupted.statusCode, 503);
      assert.match(
        interrupted.html,
        /data-diagnostic-code="OPERATION_UNAVAILABLE"/u,
      );
      assert.match(interrupted.html, /Check the record/u);
      assert.doesNotMatch(interrupted.html, /Preview this operation again/u);
      const replay = await submit(confirm);
      assert.equal(replay.statusCode, 303);
      assert.equal(replay.location, path);
      await check(applied, balance, state);
      await assert.rejects(
        async () => invoke(await allocate(randomUUID(), '20.14')),
        /openItem\.exceedsBalance/u,
      );
      await check(applied, balance, state);
    } else {
      const id = randomUUID();
      const command = await allocate(id, amount);
      const result = await invoke(command);
      expected.push({ id, payment, bill, amount });
      await check(applied, balance, state);
      assert.deepEqual((await invoke(command)).trust, result.trust);
      await check(applied, balance, state);
    }
  }

  // Two open bills have identical amounts and currency. The owner can
  // apply a smaller payment only to the bill of its stored supplier.
  const another = await create('party', { number: 'S-03', name: 'Supplier C' });
  const newBill = async (party: string, prefix: RegExp) => {
    const id = await create(
      billType,
      { name: 'Additional charge', ...terms },
      { supplier: party },
    );
    await create(
      billType + '_lines',
      { line_number: '1', item: 'Service', amount: total },
      { parent: id },
    );
    return issue(billType, id, prefix, 'expense', 'payable', party);
  };
  const unrelated = await newBill(another, /^SB-0*2$/u);
  const selected = await newBill(supplier, /^SB-0*3$/u);
  const smaller = '12.33';
  const paymentId = await create(
    paymentType,
    { name: 'Part payment', ...terms, amount: smaller },
    { supplier },
  );
  const partial = await issue(
    paymentType,
    paymentId,
    /^SP-0*2$/u,
    'payable',
    'cash',
    supplier,
    smaller,
  );
  const before = await ledger();
  const form = await checkOpenBalances(
    f,
    session.visit,
    paymentType,
    paymentId,
    partial.number,
    allocation,
    billType,
    selected.id,
    selected.number,
    smaller,
    {
      balance: total,
      otherPartyDocument: unrelated.id,
      overPayment: '12.34',
    },
  );
  assert.deepEqual(await applications(), expected);
  assert.deepEqual(await header(paymentType, paymentId), partial);
  assert.deepEqual(await header(billType, selected.id), selected);
  assert.deepEqual(await header(billType, unrelated.id), unrelated);
  assert.deepEqual(await ledger(), before);
  const submitted = await form.confirm();
  expected.unshift({
    id: form.applicationId,
    payment: paymentId,
    bill: selected.id,
    amount: smaller,
  });
  const reconciled = async () => {
    assert.deepEqual(await applications(), expected);
    assert.deepEqual(await header(paymentType, paymentId), {
      ...partial,
      revision: partial.revision + 1,
      state: ns + 'state.' + paymentType + '_settled',
      applied: smaller,
      balance: '0',
    });
    assert.deepEqual(await header(billType, selected.id), {
      ...selected,
      revision: selected.revision + 1,
      state: ns + 'state.' + billType + '_partially_settled',
      applied: smaller,
      balance: '20.14',
    });
    assert.deepEqual(await header(billType, unrelated.id), unrelated);
    assert.deepEqual(await ledger(), before);
  };
  await reconciled();
  await retryStaffIssue(
    session,
    ns + 'operation.' + allocation + '_create',
    submitted,
  );
  await reconciled();
}
