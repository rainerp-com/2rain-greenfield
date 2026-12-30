import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLinkedDocument,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { supplyFirst } from './part-for-record-designs.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { publishThroughReview } from './staff-customer-credit.js';
import {
  BILL,
  CREDIT,
  CREDIT_LINE,
  heldMoneyBench,
  PAYMENT_LINE,
  RECEIPT,
  TYPED,
  TYPED_LINE,
} from './staff-held-money.js';
import type { planningSession } from './staff-planning-session.js';
import { field } from './staff-preview-client.js';
import { composeSteps, initialOf } from './three-in-one-setup.js';

const ns = 'northstar.app:';
type Session = Awaited<ReturnType<typeof planningSession>>;

const drafted = (
  label: string,
  prefix: string,
  use: string,
  role?: string,
) => ({
  name: label,
  draft: (authored: unknown) =>
    draftSettlement(authored, label, {
      target: ns + 'entity.' + BILL,
      applicationLabel: use,
      prefix,
      ...(role ? { creditRole: role as never } : {}),
    }),
});
/**
 * The company's design, installed as its own application: the priced order
 * and its customer bill, and the payment and credit types a case needs. Each
 * is drafted by the function the Builder's form calls, so a case spends its
 * minutes on credits and not on publishing one design after another.
 */
type BillStep = Parameters<typeof composeSteps>[0][number];
type BillType = 'payment' | 'lineCredit' | 'typedCredit' | 'typedRefund';
export function billInitial(...types: readonly BillType[]) {
  return billInitialWith({}, ...types);
}
/** The same with other choices on the order, and changes made after it. */
export function billInitialWith(
  choice: {
    readonly order?: Partial<Parameters<typeof draftLinkedDocument>[4]>;
    /** Made after the order, before the payment and credit types. */
    readonly bill?: readonly BillStep[];
    readonly after?: readonly BillStep[];
  },
  ...types: readonly BillType[]
) {
  const offered = {
    payment: drafted('Customer receipt', 'RC', 'Payment allocation'),
    typedCredit: drafted(
      'Goodwill credit',
      'GC',
      'Use goodwill',
      'northstar.ledger:role.revenue',
    ),
    lineCredit: drafted(
      'Bill credit',
      'CN',
      'Use bill credit',
      CREDIT_INVOICE_LINES,
    ),
    // Pays a credit note with typed lines back in cash; drafted after it.
    typedRefund: {
      name: 'Customer refund',
      draft: (authored: unknown) => {
        const refund = draftCustomerCreditRefund(authored, 'Customer refund', {
          credit: ns + 'entity.' + TYPED,
          applicationLabel: 'Refund application',
          prefix: 'RF',
        });
        assert.equal(refund.status, 'drafted', JSON.stringify(refund));
        return (refund as { change: unknown }).change;
      },
    },
  };
  return initialOf(
    composeSteps([
      ...supplyFirst(),
      {
        name: 'Dispatch orders',
        draft: (authored) =>
          draftLinkedDocument(
            authored,
            ns + 'entity.location',
            'Dispatch orders',
            'exactDecimal',
            {
              linesLabel: 'Entries',
              valueLabel: 'Requested',
              stock: 'demandAndTakeWithCost',
              reference: { label: 'Product', target: ns + 'entity.item' },
              headerReference: {
                label: 'Customer',
                target: ns + 'entity.party',
              },
              columns: [{ label: 'Charge', format: 'money' }],
              ...(!choice.bill && {
                invoice: {
                  label: 'Customer bill',
                  prefix: 'CB',
                  amountLabel: 'Charge',
                },
              }),
              ...choice.order,
            },
          ),
      },
      ...(choice.bill ?? []),
      ...types.map((type) => offered[type]),
      ...(choice.after ?? []),
    ]),
  );
}

/** The owner proposes a credit note for the customer bill in the Builder form:
 * its lines take back the bill's own. */
export function publishBillCredit(session: Session) {
  const { visit, builder, handle } = session;
  return visit(builder).then((opened) =>
    publishThroughReview(
      session,
      new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(opened.html, 'previewBase'),
        previewLabel: 'Bill credit',
        previewReceiptTarget: ns + 'entity.' + BILL,
        previewReceiptPrefix: 'CN',
        previewApplication: 'Use bill credit',
        previewCreditRole: CREDIT_INVOICE_LINES,
        previewType: 'text',
      }),
      'line credit',
    ),
  );
}

/** Books, two customers and the commands of the credit cases. */
export async function creditBench(
  f: BrowserStaffFixture,
  session: Session,
  permissions: Parameters<typeof heldMoneyBench>[2],
) {
  const b = await heldMoneyBench(f, session, permissions);
  const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
  const customer = await b.create('party', { number: 'C-01', name: 'A' });
  const other = await b.create('party', { number: 'C-02', name: 'B' });
  const line = async (
    type: string,
    parent: string,
    amount: string,
    relations: Record<string, string> = {},
    number = 1,
    values: Record<string, string> = {},
  ) => {
    const recordId = randomUUID();
    await b.invoke(
      await b.request(type + '_lines_create', {
        recordId,
        legalEntityId: f.company,
        values: {
          [ns + 'field.' + type + '_lines_amount']: amount,
          [ns + 'field.' + type + '_lines_line_number']: String(number),
          ...Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              ns + 'field.' + type + '_lines_' + name,
              value,
            ]),
          ),
        },
        relations: {
          [ns + 'relation.' + type + '_lines_parent']: parent,
          ...relations,
        },
      }),
    );
    return recordId;
  };
  const bill = async (party: string, ...amounts: string[]) => {
    const id = await b.create(
      BILL,
      { name: 'Goods', ...b.terms },
      { customer: party },
    );
    const lines: string[] = [];
    for (const [at, amount] of amounts.entries())
      lines.push(await line(BILL, id, amount, {}, at + 1));
    await b.issue(BILL, id);
    return { id, lines };
  };
  const credit = async (
    invoice: { id: string },
    taken: readonly (readonly [string, string])[],
    extra: { party?: string; day?: string; currency?: string } = {},
  ) => {
    const id = await b.create(
      CREDIT,
      {
        name: 'Goods back',
        ...b.terms,
        ...(extra.day && { document_date: extra.day }),
        ...(extra.currency && { currency: extra.currency }),
      },
      { customer: extra.party ?? customer, invoice: invoice.id },
    );
    for (const [at, [billed, amount]] of taken.entries())
      await line(
        CREDIT,
        id,
        amount,
        { [ns + 'relation.' + CREDIT + '_lines_invoice_line']: billed },
        at + 1,
      );
    return id;
  };
  const review = (id: string) =>
    b.entry.run({}, (view) =>
      b.operationGateway.prepareIssueConfirmation(
        view,
        ns + 'operation.' + CREDIT + '_action_issue',
        id,
        f.company,
      ),
    );
  const refusedAs = async (id: string, words: RegExp, what: string) => {
    const before = await b.ledger();
    await assert.rejects(review(id), words, what);
    assert.deepEqual(await b.ledger(), before, 'a refusal posted');
  };
  /** The accounts of a record's own entry, by code and side. */
  const accounts = async (record: string) =>
    (
      await f.pool.query<{ leg: string }>(
        `SELECT a.account_code || ' ' || l.side || ' ' || l.amount AS leg
           FROM platform.ledger_entries x
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a
             ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
               =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
            AND x.reason_code='openItem.issue' ORDER BY 1`,
        [...scope, record],
      )
    ).rows.map((row) => row.leg);

  /** A credit note with one typed line, issued and used on nothing. */
  const typed = async (amount: string, party = customer, day?: string) => {
    const id = await b.create(
      TYPED,
      { name: 'Goodwill', ...b.terms, ...(day && { document_date: day }) },
      { customer: party },
    );
    await line(TYPED, id, amount);
    return b.issue(TYPED, id);
  };
  const applyFrom = async (
    type: string,
    use: string,
    source: string,
    target: string,
    amount: string,
  ) =>
    b.invoke(
      await b.request(use + '_create', {
        recordId: source,
        expectedRevision: (await b.header(type, source)).revision,
        arguments: { lines: [{ applicationId: randomUUID(), target, amount }] },
      }),
    );
  const useTyped = (source: string, target: string, amount: string) =>
    applyFrom(TYPED, TYPED_LINE, source, target, amount);
  /** Takes everything a line credit was used on back from its invoice. */
  const release = async (credit: string, before: readonly string[] = []) => {
    const [used, ...more] = (await b.applied(CREDIT_LINE)).filter(
      (one) => !before.includes(one.id),
    );
    assert.ok(used && !more.length, 'expected one use of the credit');
    await b.invoke(
      await b.request(CREDIT_LINE + '_archive', {
        recordId: credit,
        expectedRevision: (await b.header(CREDIT, credit)).revision,
        arguments: { applicationIds: [used.id] },
      }),
    );
  };
  const voided = async (type: string, id: string) =>
    b.invoke(
      await b.request(type + '_action_void', {
        recordId: id,
        expectedRevision: (await b.header(type, id)).revision,
        arguments: {},
      }),
    );
  /** Confirms a review that was shown earlier, as a page left open would. */
  const confirm = async ({
    review: shown,
    grant,
  }: Awaited<ReturnType<typeof review>>) =>
    b.invoke({
      ...(await b.request(CREDIT + '_lines_archive', {
        recordId: randomUUID(),
        expectedRevision: 1,
      })),
      operationId: ns + 'operation.' + CREDIT + '_action_issue',
      input: shown.input,
      idempotencyKey: randomUUID(),
      confirmationGrant: grant,
    });
  /** Fixture state: rows changed behind the application's guards. */
  const tamper = async (sql: string, values: readonly unknown[]) => {
    const client = await f.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      const { rowCount } = await client.query(sql, [...values]);
      await client.query('COMMIT');
      assert.ok(rowCount, 'the fixture changed nothing');
    } finally {
      client.release();
    }
  };
  return {
    b,
    scope,
    customer,
    other,
    line,
    bill,
    credit,
    review,
    refusedAs,
    accounts,
    typed,
    useTyped,
    release,
    voided,
    confirm,
    tamper,
    paid: async (invoice: string, amount: string, party = customer) => {
      const receipt = await b.receive(party, amount);
      await applyFrom(RECEIPT, PAYMENT_LINE, receipt.id, invoice, amount);
      return receipt;
    },
  };
}
