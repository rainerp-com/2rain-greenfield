import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { billingReads, staffBillingCommands } from './staff-issued-invoice.js';
import {
  paymentReleasePage,
  checkStaffPostingReview,
  checkStaffVoidReview,
  checkOpenBalances,
  enterStaffPayment,
  retryStaffIssue,
} from './staff-payment-form.js';
import type { planningSession } from './staff-planning-session.js';
import { ISSUE_PREVIEW_COLUMNS } from './from-blank-journey.js';
import { assertColumns, type StaffPages } from './staff-record-pages.js';

/** SALE-RETURN-REFUND-1: the paid sale after its stock came back and its
 * CAD 33.06 allocation was released: the posted invoice and receipt, both
 * open again, and the journal at that point. */
export interface ReleasedPayment {
  readonly invoice: string;
  readonly payment: string;
  readonly receipt: Record<string, unknown> & { id: string; revision: number };
  readonly bill: Record<string, unknown> & { id: string; revision: number };
  readonly books: readonly Record<string, unknown>[];
}

// Two distinct decisions. Posting the receipt must not pay the invoice.
// Applying it must not create another journal. With `refund` (opt-in), the
// released payment is handed to the caller instead of the void correction.
export async function staffAppliedReceipt(
  f: BrowserStaffFixture,
  session: Awaited<ReturnType<typeof planningSession>>,
  invoice: string,
  customer: string,
  accounts: Readonly<Record<string, string>>,
  // OWNER-JOURNEYS-3: 'page' reads every preview from its page and sends
  // nothing through the gateway (the from-blank journeys).
  issueVia: 'service' | 'form' | 'page',
  refund?: (released: ReleasedPayment) => Promise<void>,
  // OWNER-JOURNEYS-4 (review B2): with 'page', Issue is pressed on the
  // receipt's own record page, reached from its list.
  pages?: StaffPages,
) {
  const ns = 'northstar.app:';
  const receipt = 'custom_customer_receipt';
  const bill = 'custom_customer_bill';
  const allocation = 'custom_payment_allocation';
  const { scope, table, link, live, ledger } = billingReads(f);
  const commands =
    issueVia === 'page'
      ? undefined
      : await staffBillingCommands(f, session.handle);
  const field = (name: string) =>
    physicalNameFor('column', ns + 'field.' + name);
  const headers = async (entity: string) => {
    const column = (name: string) => field(entity + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + entity,
    );
    return (
      await f.pool.query(
        `SELECT record_id AS id, revision::int, ${state} AS state, ${link(entity + '_customer')} AS customer,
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
      state: ns + 'state.' + bill + '_open',
      revision: billed[0].revision,
      number: billed[0].number,
      ...open,
    },
  ]);
  assert.deepEqual(await headers(receipt), []);
  assert.deepEqual(await allocations(), []);
  const today = await f.pool.query<{ day: string }>(
    'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
    [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
  );
  const payment = await enterStaffPayment(
    f,
    session.visit,
    receipt,
    {
      name: 'Transfer',
      currency: 'CAD',
      amount: '33.06',
      document_date: today.rows[0]!.day,
    },
    { relation: 'customer', recordId: customer },
  );
  const drafts = await headers(receipt);
  assert.equal(drafts.length, 1);
  assert.deepEqual(
    [drafts[0].id, drafts[0].state, drafts[0].customer, drafts[0].currency],
    [payment, ns + 'state.' + receipt + '_draft', customer, 'CAD'],
  );
  const operationId = ns + 'operation.' + receipt + '_action_issue';
  const expectReview = (review: {
    readonly summary: string;
    readonly rows: readonly (readonly string[])[];
  }) => {
    assert.match(review.summary, /^Total CAD 33\.06\./u);
    assert.deepEqual(review.rows.map((row) => row.slice(1)).sort(), [
      ['receivable', '', '', '33.06'],
      ['undeposited funds', '', '33.06', ''],
    ]);
  };
  const service = commands
    ? await commands.entry.run({}, (view) =>
        commands.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          payment,
          f.company,
        ),
      )
    : undefined;
  if (service) expectReview(service.review);
  // Both owner-designed stock flows use the published issue and confirmation
  // controls. Keep the installed-stock journey as a service replay control.
  const revision = drafts[0].revision;
  const onPage =
    issueVia === 'page' && pages
      ? await (async () => {
          await pages.record('Customer receipt', payment);
          const pressed = await pages.command('Issue', operationId);
          assert.ok(pressed.preview, 'Issue showed no preview');
          assertColumns(pressed.preview.columns, ISSUE_PREVIEW_COLUMNS);
          // Review M2: whole rows, the account a person reads included.
          assert.match(pressed.preview.summary, /^Total CAD 33\.06\./u);
          assert.deepEqual(
            [...pressed.preview.rows].sort(),
            [
              ['1050 Undeposited funds', 'undeposited funds', '', '33.06', ''],
              ['1100 Accounts receivable', 'receivable', '', '', '33.06'],
            ],
            'the receipt page did not move CAD 33.06 from the receivable to undeposited funds',
          );
          return pressed;
        })()
      : undefined;
  const confirm =
    issueVia === 'service' || onPage
      ? null
      : await checkStaffPostingReview(
          f,
          session.visit,
          receipt,
          payment,
          revision,
          service ? service.review : expectReview,
        );
  assert.deepEqual(await headers(receipt), drafts, 'review changed the draft');
  assert.deepEqual(await headers(bill), billed);
  assert.deepEqual(await allocations(), []);
  assert.deepEqual(
    await ledger(),
    initial,
    'receipt draft or preview posted a journal',
  );
  let retryIssue: () => Promise<void>;
  if (onPage) {
    await onPage.confirm();
    retryIssue = async () => {
      await onPage.retry();
    };
  } else if (confirm) {
    const submitted = await confirm();
    retryIssue = () => retryStaffIssue(session, operationId, submitted);
  } else {
    const { invoke } = commands!;
    const issue = {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId,
      input: service!.review.input,
      confirmationGrant: service!.grant,
      idempotencyKey: randomUUID(),
    } as const;
    const posted = await invoke(issue);
    assert.equal(posted.readBack?.recordId, payment);
    assert.equal(posted.readBack!.revision, revision + 1);
    retryIssue = async () => {
      assert.deepEqual((await invoke(issue)).trust, posted.trust);
    };
  }
  const received = await headers(receipt);
  assert.equal(received.length, 1);
  assert.match(received[0].number, /^RC-0*1$/u);
  assert.deepEqual(received, [
    {
      id: payment,
      state: ns + 'state.' + receipt + '_open',
      revision: revision + 1,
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
  await retryIssue();
  await unallocated();
  const form =
    issueVia === 'service'
      ? null
      : await checkOpenBalances(
          f,
          session.visit,
          receipt,
          payment,
          received[0]!.number,
          allocation,
          bill,
          invoice,
          billed[0]!.number,
          '33.06',
          // On the page the one cent over the balance is refused there.
          issueVia === 'page'
            ? {
                balance: '33.06',
                otherPartyDocument: payment,
                overPayment: '33.07',
              }
            : undefined,
        );
  await unallocated();
  const apply = (applicationId: string, amount: string) =>
    commands!.request(allocation + '_create', {
      recordId: payment,
      expectedRevision: revision + 1,
      arguments: { lines: [{ applicationId, target: invoice, amount }] },
    });
  if (commands)
    await assert.rejects(
      async () => commands.invoke(await apply(randomUUID(), '33.07')),
      /openItem\.exceedsBalance/u,
    );
  await unallocated();
  const id = form?.applicationId ?? randomUUID();
  const settled = async (expectedBooks = books) => {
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
            state: ns + 'state.' + entity + '_settled',
            applied: '33.06',
            balance: '0',
          },
        ],
        'unexpected open item balance after payment on ' + entity,
      );
    }
    assert.deepEqual(
      await ledger(),
      expectedBooks,
      'allocation changed the books',
    );
  };
  if (form) {
    const submitted = await form.confirm();
    await settled();
    await retryStaffIssue(
      session,
      ns + 'operation.' + allocation + '_create',
      submitted,
    );
  } else {
    const command = await apply(id, '33.06');
    const result = await commands!.invoke(command);
    await settled();
    assert.deepEqual((await commands!.invoke(command)).trust, result.trust);
  }
  await settled();
  // Capture every non-stock journal, including unrelated or newly
  // generated record IDs. The stock fixture separately checks the entire
  // CAD stock journal after every movement.
  const nonStock = async () =>
    (
      await f.pool.query(
        `SELECT e.entry_id,e.record_id,e.source_type_id,e.reason_code,e.currency_code,l.line_number,l.side,l.role_id,l.account_id,l.amount::text
       FROM platform.ledger_entries e LEFT JOIN platform.ledger_lines l
       USING (tenant_id,environment_id,company_id,entry_id)
      WHERE e.tenant_id=$1 AND e.environment_id=$2 AND e.company_id=$3
        AND (e.source_type_id IS DISTINCT FROM 'northstar.stock:transaction' OR e.currency_code <> 'CAD')
      ORDER BY e.entry_id,l.line_number`,
        scope,
      )
    ).rows;
  const collected = await nonStock();
  assert.equal(
    collected.length,
    4,
    'expected only the invoice and receipt legs before return',
  );
  // Role and amount alone do not identify the account that was used.
  // Compare the four stored legs with the accounts created at setup.
  for (const [record, role, side] of [
    [invoice, 'receivable', 'D'],
    [invoice, 'revenue', 'C'],
    [payment, 'undeposited_funds', 'D'],
    [payment, 'receivable', 'C'],
  ] as const) {
    const expectedAccount = accounts[role];
    assert.ok(expectedAccount, 'missing setup account for ' + role);
    const matching = collected.filter(
      (row) =>
        row.record_id === record &&
        row.role_id === 'northstar.ledger:role.' + role &&
        row.side === side,
    );
    assert.deepEqual(
      matching.map((row) => row.account_id),
      [expectedAccount],
      'the posted ' + role + ' leg did not use its setup account',
    );
  }
  // BUILDER-CUSTOMER-RELEASE-PROOF-1: release the one allocation through the
  // signed-in receipt page. The browser never names the retry key: the
  // handler uses the verified grant's ID. Only assertions read stored rows.
  const releaseOnPaymentPage = async (
    paymentRevision: number,
    books: Awaited<ReturnType<typeof ledger>>,
  ) => {
    const {
      applyId,
      paymentPage,
      appliedPage,
      forms,
      diagnostic,
      releaseApprovals: approvals,
      sendOn,
    } = paymentReleasePage(f, session, receipt, payment, allocation);
    const amount = (html: string) =>
      html.includes('<td>CAD 33.06</td>') ||
      html.includes('<td>CAD 33.0600</td>');
    const unchanged = () => settled(books);
    assert.deepEqual(await approvals(), []);

    const shown = await session.visit(appliedPage);
    assert.equal(shown.status, 200);
    const section = shown.html.match(
      /<section aria-label="Applied amounts">([\s\S]*?)<\/section>/u,
    )?.[1];
    assert.ok(section, 'missing applied amounts on the receipt');
    assert.ok(section.includes('<td>' + billed[0]!.number + '</td>'));
    assert.ok(amount(section));
    const offered = forms(section);
    assert.equal(offered.length, 1, 'one release per verified allocation');
    const releaseForm = offered[0]!;
    assert.equal(releaseForm.action, appliedPage);
    assert.ok(releaseForm.fields.get('_csrf'));
    assert.deepEqual(
      [...releaseForm.fields.entries()].filter(([name]) => name !== '_csrf'),
      [
        ['operationId', applyId],
        ['paymentAction', 'unapplyReview'],
        ['expectedRevision', String(paymentRevision)],
        ['applicationId', id],
      ],
    );
    const refuse = async (change: Record<string, string>, reason: string) => {
      const altered = new URLSearchParams(releaseForm.fields);
      for (const [name, value] of Object.entries(change))
        altered.set(name, value);
      const result = await session.visit(appliedPage, altered);
      assert.equal(result.status, 422, JSON.stringify(change));
      assert.equal(diagnostic(result.html), reason, JSON.stringify(change));
      await unchanged();
    };
    // Only a shown allocation of this receipt, at its current revision.
    await refuse({ applicationId: randomUUID() }, 'OPERATION_INPUT_INVALID');
    await refuse(
      { expectedRevision: String(paymentRevision - 1) },
      'OPERATION_CONFIRMATION_STALE',
    );

    const reviewed = await session.visit(appliedPage, releaseForm.fields);
    assert.equal(reviewed.status, 200, 'could not review the release');
    assert.ok(
      reviewed.html.includes(
        'Release CAD 33.06 applied from ' +
          received[0]!.number +
          ' to ' +
          billed[0]!.number +
          '?',
      ),
      'the review did not name the amount, receipt and invoice',
    );
    await unchanged();
    const [confirm, ...extra] = forms(reviewed.html);
    assert.ok(confirm && !extra.length);
    assert.equal(confirm.action, appliedPage);
    assert.equal(confirm.fields.get('paymentAction'), 'unapply');
    assert.equal(confirm.fields.get('applicationId'), id);
    assert.equal(confirm.fields.has('releaseKey'), false);
    assert.ok(confirm.fields.get('confirmationGrant'));
    assert.deepEqual(await approvals(), [], 'review recorded an approval');
    const send = sendOn(reviewed.instance);
    // A browser cannot choose the retry key or another allocation.
    const keyed = new URLSearchParams(confirm.fields);
    keyed.set('releaseKey', randomUUID());
    const changedKey = await send(keyed);
    assert.equal(changedKey.status, 422);
    assert.equal(diagnostic(changedKey.html), 'OPERATION_INPUT_INVALID');
    await unchanged();
    const tampered = new URLSearchParams(confirm.fields);
    tampered.set('applicationId', randomUUID());
    const forged = await send(tampered);
    assert.equal(forged.status, 422);
    assert.equal(diagnostic(forged.html), 'OPERATION_CONFIRMATION_STALE');
    await unchanged();
    assert.deepEqual(await approvals(), []);

    const accepted = await send(confirm.fields);
    assert.equal(accepted.status, 303, 'the release was not accepted');
    const consumed = await approvals();
    assert.equal(consumed.length, 1);
    assert.equal(consumed[0]!.request_key, consumed[0]!.grant_id);
    assert.ok(consumed[0]!.invocation_id && consumed[0]!.consumed);
    assert.deepEqual(await allocations(), []);
    // The same confirmation replays the accepted release.
    const replay = await send(confirm.fields);
    assert.equal(replay.status, 303, 'the release replay was refused');
    assert.deepEqual(await approvals(), consumed);
    assert.deepEqual(await allocations(), []);
    const again = await session.visit(appliedPage, releaseForm.fields);
    assert.equal(again.status, 422);
    assert.equal(diagnostic(again.html), 'OPERATION_CONFIRMATION_STALE');
    const reopened = await session.visit(paymentPage);
    assert.equal(reopened.status, 200);
    assert.match(reopened.html, /Show open balances/u);
    assert.doesNotMatch(reopened.html, /Show applied amounts/u);
    return String(consumed[0]!.request_key);
  };
  // The warehouse returned both shipments. That alone must not undo a
  // payment. This separately confirmed correction is for a mistaken sale
  // and receipt. It does not send money back to a customer.
  return async () => {
    // The later correction still sends its probes through the gateway.
    const { request, invoke } =
      commands ?? (await staffBillingCommands(f, session.handle));
    const returned = await ledger();
    const otherEntries = (rows: typeof returned) =>
      rows.filter((r) => r.record_id !== invoice && r.record_id !== payment);
    assert.deepEqual(
      await nonStock(),
      collected,
      'a stock return changed the non-stock journal without a separate decision',
    );
    // The outstanding shipment and the two mirrors each have two legs.
    assert.equal(
      returned.length,
      books.length + 6,
      'unexpected posting after payment',
    );
    await settled(returned);
    const withdraw = (
      entity: string,
      recordId: string,
      expectedRevision: number,
    ) =>
      request(entity + '_action_void', {
        recordId,
        expectedRevision,
        arguments: {},
      });
    const paymentRevision = received[0]!.revision + 1;
    const billRevision = billed[0]!.revision + 1;
    await assert.rejects(
      async () => invoke(await withdraw(receipt, payment, paymentRevision)),
      /openItem\.notOpen/u,
      'an applied payment was voided before releasing its allocation',
    );
    await settled(returned);

    const release = (expectedRevision: number) =>
      request(allocation + '_archive', {
        recordId: payment,
        expectedRevision,
        arguments: { applicationIds: [id] },
      });
    // BUILDER-CUSTOMER-RELEASE-PROOF-1, SIGNED-SETTLEMENT-COMPLETE-1: every
    // form-issued sale, with or without the later refund, releases on the
    // published receipt page with the owner's existing fixture grant. Only
    // the installed journey keeps the direct service release as a control.
    const releaseKey =
      issueVia !== 'service'
        ? await releaseOnPaymentPage(paymentRevision, returned)
        : await (async () => {
            const undo = await release(paymentRevision);
            const undone = await invoke(undo);
            assert.deepEqual(
              (await invoke(undo)).trust,
              undone.trust,
              'retry did not recover the original release',
            );
            return undo.idempotencyKey;
          })();
    await assert.rejects(
      async () => invoke(await release(paymentRevision)),
      /openItem\.recordMissing/u,
      'a new key treated an archived allocation as live',
    );
    await assert.rejects(
      async () =>
        invoke({
          ...(await release(paymentRevision + 1)),
          idempotencyKey: releaseKey,
        }),
      /openItem\.recordMissing/u,
      'changed inputs reused the accepted release',
    );
    await assert.rejects(
      async () => invoke(await release(paymentRevision + 1)),
      /openItem\.recordMissing/u,
      'released an allocation twice',
    );
    const checkReleased = async () => {
      assert.deepEqual(await allocations(), []);
      const history = await f.pool.query(
        `SELECT record_id AS id, ${link(allocation + '_receipt')} AS source,
          ${link(allocation + '_invoice')} AS target, trim_scale(${field(allocation + '_amount')})::text AS amount
       FROM ${table(allocation)}
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND archived_at IS NOT NULL`,
        scope,
      );
      assert.deepEqual(
        history.rows,
        [{ id, source: payment, target: invoice, amount: '33.06' }],
        'the original allocation was not retained',
      );
    };
    await checkReleased();
    const reopenedReceipt = { ...received[0]!, revision: paymentRevision + 1 };
    const reopenedBill = { ...billed[0]!, revision: billRevision + 1 };
    assert.deepEqual(
      await headers(receipt),
      [reopenedReceipt],
      'releasing the payment did not restore its full balance',
    );
    assert.deepEqual(
      await headers(bill),
      [reopenedBill],
      'releasing the payment did not restore the invoice balance',
    );
    assert.deepEqual(
      await ledger(),
      returned,
      'releasing the payment changed the journal',
    );
    // SALE-RETURN-REFUND-1: the customer paid; their money goes back as a
    // refund, never by voiding the receipt as if it had not been paid.
    if (refund)
      return refund({
        invoice,
        payment,
        receipt: reopenedReceipt,
        bill: reopenedBill,
        books: returned,
      });

    const entries = async () =>
      (
        await f.pool.query(
          `SELECT e.record_id,l.account_id,l.role_id,l.side,l.amount::text,l.currency_code,e.reason_code
         FROM platform.ledger_entries e JOIN platform.ledger_lines l
           USING(tenant_id,environment_id,company_id,entry_id)
        WHERE e.tenant_id=$1 AND e.environment_id=$2 AND e.company_id=$3
          AND e.record_id IN ($4,$5)
        ORDER BY e.record_id,l.role_id`,
          [...scope, invoice, payment],
        )
      ).rows;
    const issued = await entries();
    assert.equal(issued.length, 4);
    const voided = new Set<string>();
    const checkCorrections = async () => {
      await checkReleased();
      const now = await entries();
      assert.deepEqual(
        now.filter((r) => r.reason_code === 'openItem.issue'),
        issued,
      );
      assert.deepEqual(
        now.filter((r) => r.reason_code !== 'openItem.issue'),
        issued
          .filter((r) => voided.has(r.record_id))
          .map((r) => ({
            ...r,
            reason_code: 'openItem.void',
            side: r.side === 'C' ? 'D' : 'C',
          })),
        'the correction did not mirror the original accounts and amounts exactly once',
      );
      for (const [type, original] of [
        [receipt, reopenedReceipt],
        [bill, reopenedBill],
      ] as const) {
        const expectedHeader = voided.has(original.id)
          ? {
              ...original,
              revision: original.revision + 1,
              balance: '0',
              state: ns + 'state.' + type + '_void',
            }
          : original;
        assert.deepEqual(
          await headers(type),
          [expectedHeader],
          'correction changed the wrong document or failed to retain its state and number: ' +
            type,
        );
      }
      assert.deepEqual(
        otherEntries(await ledger()),
        otherEntries(returned),
        'a financial correction changed stock entries',
      );
    };
    for (const [entity, prior] of [
      [receipt, reopenedReceipt],
      [bill, reopenedBill],
    ] as const) {
      if (issueVia !== 'service') {
        const confirm = await checkStaffVoidReview(
          f,
          session,
          entity,
          prior.id,
          prior.revision,
        );
        // Neither preview nor the rejected revision may post the correction.
        await checkCorrections();
        const submitted = await confirm();
        voided.add(prior.id);
        await checkCorrections();
        await submitted.retry();
      } else {
        const cancel = await withdraw(entity, prior.id, prior.revision);
        const cancelled = await invoke(cancel);
        assert.deepEqual((await invoke(cancel)).trust, cancelled.trust);
        voided.add(prior.id);
      }
      await checkCorrections();
    }
    const coverage = await f.pool.query(
      `SELECT released_at IS NOT NULL AS released FROM platform.open_item_supplied_lines
       WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND item_id=$4`,
      [...scope, invoice],
    );
    assert.deepEqual(
      coverage.rows,
      [{ released: true }],
      'void retained the source line claim',
    );
  };
}
