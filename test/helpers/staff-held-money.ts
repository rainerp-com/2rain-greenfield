import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { activateReviewed } from './staff-customer-credit.js';
import { staffStartBooks } from './staff-books-start.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import {
  checkStaffPostingReview,
  checkStaffVoidReview,
  issueOnStaffTargetPage,
  paymentReleasePage,
  releaseOnStaffPaymentPage,
} from './staff-payment-form.js';
import {
  HOLD,
  HOLD_LINE,
  RECEIPT,
  BILL,
  PAYMENT_LINE,
  REFUND,
  REFUND_LINE,
  ORDER,
  CREDIT,
  CREDIT_LINE,
  TYPED,
  TYPED_LINE,
} from './staff-bill-design.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { field } from './staff-preview-client.js';

const ns = 'northstar.app:';
const role = 'northstar.ledger:role.';
export {
  HOLD,
  HOLD_LINE,
  RECEIPT,
  BILL,
  PAYMENT_LINE,
  REFUND,
  REFUND_LINE,
  ORDER,
  CREDIT,
  CREDIT_LINE,
  TYPED,
  TYPED_LINE,
};
type Session = Awaited<ReturnType<typeof planningSession>>;

/** The owner proposes a use of the receipt's credit in the Builder form:
 * held for a record type, or (none named) paid back in cash. */
export async function publishCreditUse(
  session: Session,
  use: {
    readonly label: string;
    readonly application: string;
    readonly prefix: string;
    readonly heldFor?: string;
  },
) {
  const { visit, builder, handle } = session;
  const opened = await visit(builder);
  assert.match(
    opened.html,
    /Hold it for a Dispatch orders \(owed back, not income\)/u,
    'the form offers no record to hold money for',
  );
  const base = field(opened.html, 'previewBase');
  const form = (extra: Record<string, string> = {}) =>
    new URLSearchParams({
      _csrf: csrf(handle),
      previewBase: base,
      previewLabel: use.label,
      previewRefundCredit: ns + 'entity.' + RECEIPT,
      previewRefundPrefix: use.prefix,
      previewRefundApplication: use.application,
      previewRefundHeldFor: use.heldFor ? ns + 'entity.' + use.heldFor : '',
      ...extra,
    });
  const previewed = await visit(builder, form());
  assert.equal(previewed.status, 200, 'no preview of ' + use.label);
  if (use.heldFor)
    assert.match(previewed.html, /owed back and never counts as income/u);
  const saved = await visit(
    builder,
    form({ previewSave: field(previewed.html, 'previewSave') }),
  );
  assert.equal(saved.status, 200, 'not saved: ' + use.label);
  const token = field(saved.html, 'previewRefundReview');
  const sent = await visit(builder, form({ previewRefundReview: token }));
  assert.match(sent.html, /Sent for review/u);
  return activateReviewed(session, token.split('.')[0]!);
}

/** Books, grants, commands and reads for the held-money cases. */
export async function heldMoneyBench(
  f: BrowserStaffFixture,
  session: Session,
  permissions: Parameters<typeof planGrant>[1],
) {
  const { handle } = session;
  const grant = planGrant(f, permissions);
  // A design without one of these types has nothing of it to grant.
  const has = (type: string) =>
    permissions.some(
      (one) => one.permissionId === ns + 'permission.' + type + '_read',
    );
  for (const id of [
    ...[HOLD, REFUND, RECEIPT, BILL, CREDIT, TYPED]
      .filter(has)
      .flatMap((type) => [
        type + '_read',
        type + '_create',
        type + '_action_issue',
        type + '_action_void',
      ]),
    ...[HOLD_LINE, REFUND_LINE, PAYMENT_LINE, CREDIT_LINE, TYPED_LINE]
      .filter(has)
      .flatMap((type) => [type + '_read', type + '_create', type + '_archive']),
    ...[BILL, CREDIT, TYPED]
      .filter(has)
      .flatMap((type) => [type + '_lines_create', type + '_lines_read']),
    ORDER + '_create',
    ORDER + '_read',
  ])
    await grant(ns + 'permission.' + id);
  await staffStartBooks(
    f,
    handle,
    session.actor.principalId,
    f.company,
    '2000-01-01',
    [
      { code: '1000', kind: 'cash', label: 'Cash' },
      { code: '1050', kind: 'undeposited_funds', label: 'Funds to deposit' },
      { code: '1100', kind: 'receivable', label: 'Accounts receivable' },
      {
        code: '2350',
        kind: 'other_current_liability',
        label: 'Money held for customers',
      },
      { code: '4000', kind: 'revenue', label: 'Sales' },
    ],
    'form',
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
  const scope = [f.realm.tenantId, f.realm.environmentId, f.company];
  const column = (local: string) =>
    physicalNameFor('column', ns + 'field.' + local);
  const header = async (type: string, id: string) => {
    const c = (name: string) => column(type + '_' + name);
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + type,
    );
    const { rows } = await f.pool.query(
      `SELECT record_id AS id, revision::int, ${c('number')} AS number, ${state} AS state,
          trim_scale(${c('total')})::text AS total,
          trim_scale(${c('applied')})::text AS applied,
          trim_scale(${c('balance')})::text AS balance
         FROM ${table(type)} WHERE ${live} AND record_id=$4`,
      [...scope, id],
    );
    assert.equal(rows.length, 1, 'expected one ' + type);
    return rows[0]! as {
      id: string;
      revision: number;
      number: string | null;
      state: string;
      total: string | null;
      applied: string | null;
      balance: string | null;
    };
  };
  /** Live application lines of one type: id and amount. */
  const applied = async (type: string) =>
    (
      await f.pool.query<{ id: string; amount: string }>(
        `SELECT record_id AS id, trim_scale(${column(type + '_amount')})::text AS amount
           FROM ${table(type)} WHERE ${live} ORDER BY record_id`,
        scope,
      )
    ).rows;
  /** Net debit less credit per role in cents, roles at zero left out. */
  const net = async () => {
    const totals = new Map<string, number>();
    for (const leg of await ledger())
      totals.set(
        String(leg.role_id).slice(role.length),
        (totals.get(String(leg.role_id).slice(role.length)) ?? 0) +
          (leg.side === 'D' ? 1 : -1) * Number(leg.amount),
      );
    return Object.fromEntries(
      [...totals].filter(([, cents]) => cents !== 0).sort(),
    );
  };
  /** Money held on the records: issued holds that are not void, in cents. */
  const heldOnRecords = async () => {
    const state = physicalNameFor(
      'column',
      ns + 'derived_state_field.machine.' + HOLD,
    );
    const { rows } = await f.pool.query<{ cents: string }>(
      `SELECT coalesce(sum(${column(HOLD + '_total')}),0)*100 AS cents
         FROM ${table(HOLD)} WHERE ${live} AND ${state} NOT IN ($4,$5)`,
      [
        ...scope,
        ns + 'state.' + HOLD + '_draft',
        ns + 'state.' + HOLD + '_void',
      ],
    );
    return Number(rows[0]!.cents);
  };
  /** The liability account and the records must say the same. */
  const agree = async () => {
    const held = await heldOnRecords();
    const books = (await net()).other_current_liability ?? 0;
    assert.equal(0 - books, held, 'the ledger and the records disagree');
    return held;
  };
  const day = (
    await f.pool.query<{ day: string }>(
      'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
      [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
    )
  ).rows[0]!.day;
  const terms = { currency: 'CAD', document_date: day };
  /** Issue a document that takes no credit, on its own page. */
  const issue = async (
    type: string,
    id: string,
    /** The review's words, as the page shows them. */
    said: (summary: string) => void = () => undefined,
  ) => {
    const { revision } = await header(type, id);
    const confirm = await checkStaffPostingReview(
      f,
      session.visit,
      type,
      id,
      revision,
      ({ summary }) => said(summary),
    );
    const submitted = await confirm();
    await submitted.retry();
    return header(type, id);
  };
  const receive = async (customer: string, amount: string) =>
    issue(
      RECEIPT,
      await create(
        RECEIPT,
        { name: 'Money received', ...terms, amount },
        { customer },
      ),
    );
  const bill = async (customer: string, amount: string) => {
    const id = await create(BILL, { name: 'Charge', ...terms }, { customer });
    const line = randomUUID();
    await invoke(
      await request(BILL + '_lines_create', {
        recordId: line,
        legalEntityId: f.company,
        values: { [ns + 'field.' + BILL + '_lines_amount']: amount },
        relations: { [ns + 'relation.' + BILL + '_lines_parent']: id },
      }),
    );
    return issue(BILL, id);
  };
  const draftUse = (
    type: string,
    customer: string,
    amount: string,
    order?: string,
  ) =>
    create(
      type,
      { name: 'Use of ' + amount, ...terms, amount },
      { customer, ...(order ? { held_for: order } : {}) },
    );
  /** Issue a hold or refund from a chosen receipt on its page, with a retry. */
  const use = async (
    type: string,
    id: string,
    source: string,
    summary: string,
  ) => {
    const before = await ledger();
    const submitted = await issueOnStaffTargetPage(
      f,
      session,
      type,
      await header(type, id),
      source,
      {
        summary,
        unchanged: async () =>
          assert.deepEqual(await ledger(), before, 'a review posted'),
      },
    );
    const after = await ledger();
    await submitted.retry();
    assert.deepEqual(await ledger(), after, 'a retry posted again');
    return header(type, id);
  };
  const review = (type: string, id: string, source: string) =>
    entry.run({}, (view) =>
      operationGateway.prepareIssueConfirmation(
        view,
        ns + 'operation.' + type + '_action_issue',
        id,
        f.company,
        { source, applicationId: randomUUID() },
      ),
    );
  const release = async (source: string, applicationId: string) => {
    const books = await ledger();
    const { revision } = await header(RECEIPT, source);
    const released = await releaseOnStaffPaymentPage(
      f,
      session,
      RECEIPT,
      source,
      HOLD_LINE,
      {
        applicationId,
        revision,
        held: true,
        summary: /Release CAD [0-9.]+ applied from RC-/u,
        unchanged: async () =>
          assert.equal((await header(RECEIPT, source)).revision, revision),
      },
    );
    await released.replay();
    assert.deepEqual(await ledger(), books, 'a release posted a journal');
  };
  const voidHold = async (id: string) => {
    const { revision } = await header(HOLD, id);
    const confirm = await checkStaffVoidReview(f, session, HOLD, id, revision);
    const submitted = await confirm();
    const after = await ledger();
    await submitted.retry();
    assert.deepEqual(await ledger(), after, 'a second void posted');
  };
  /**
   * CREDIT-PART-1: the one-press use of a held amount, on the receipt's page:
   * review it and return the confirmation, sent by `confirm` as often as
   * asked to the server that signed it.
   */
  const reviewHeldUse = async (
    source: string,
    applicationId: string,
    to?: { readonly target: string; readonly amount: string },
  ) => {
    const { appliedPage, forms, sendOn, diagnostic } = paymentReleasePage(
      f,
      session,
      RECEIPT,
      source,
      HOLD_LINE,
      'held',
    );
    const shown = await session.visit(appliedPage);
    const [offered, ...more] = forms(shown.html).filter(
      (one) => one.fields.get('heldApplicationId') === applicationId,
    );
    assert.ok(offered && !more.length, 'no one-press use of the held amount');
    if (to) {
      offered.fields.set('balanceTarget', to.target);
      offered.fields.set('balanceAmount', to.amount);
    }
    const reviewed = await session.visit(appliedPage, offered.fields);
    const [confirm] = forms(reviewed.html);
    return {
      status: reviewed.status,
      html: reviewed.html,
      code: diagnostic(reviewed.html),
      confirm: () => {
        assert.equal(confirm?.fields.get('paymentAction'), 'heldUse');
        return sendOn(reviewed.instance)(confirm!.fields);
      },
      /** The same, sent as it is: for sessions kept on one server, where two
       * confirmations can travel at the same moment. */
      press: () => session.visit(appliedPage, confirm!.fields),
    };
  };
  const apply = async (source: string, target: string, amount: string) =>
    invoke(
      await request(PAYMENT_LINE + '_create', {
        recordId: source,
        expectedRevision: (await header(RECEIPT, source)).revision,
        arguments: { lines: [{ applicationId: randomUUID(), target, amount }] },
      }),
    );
  /** Capture synthetic rows now and show their IDs under another company
   * only while the test asks. No book entry or right is copied. Fixture
   * transactions end before signed-in operations use their own connections. */
  const copiesElsewhere = async (
    selected: readonly {
      type: string;
      id: string;
      released?: { from: string; to: string };
    }[],
  ) => {
    const elsewhere = randomUUID();
    const credit = link(HOLD_LINE + '_credit');
    const records = await Promise.all(
      selected.map(async ({ type, id, released }) => {
        const name = table(type);

        const { rows } = await f.pool.query<{ columns: string; copy: string }>(
          `SELECT (SELECT string_agg(quote_ident(attname),',' ORDER BY attnum) FROM pg_attribute
                    WHERE attrelid=$5::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='') AS columns,
                  (to_jsonb(r) || $6::jsonb)::text AS copy
             FROM ${name} r
            WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4
              AND ${released ? `archived_at IS NOT NULL AND ${credit}=$7` : 'archived_at IS NULL'}`,
          [
            ...scope,
            id,
            name,
            {
              legal_entity_id: elsewhere,
              ...(released && { [credit]: released.to }),
            },
            ...(released ? [released.from] : []),
          ],
        );
        assert.equal(rows.length, 1);
        return { name, id, ...rows[0]! };
      }),
    );
    const change = async (add: boolean) => {
      const client = await f.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        for (const { name, id, columns, copy } of add
          ? records
          : [...records].reverse()) {
          const result = add
            ? await client.query(
                `INSERT INTO ${name} (${columns})
             SELECT ${columns} FROM jsonb_populate_record(NULL::${name},$1::jsonb)`,
                [copy],
              )
            : await client.query(
                `DELETE FROM ${name} WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND record_id=$4`,
                [scope[0], scope[1], elsewhere, id],
              );
          assert.equal(result.rowCount, 1);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    };
    return async (run: () => Promise<void>) => {
      await change(true);
      try {
        await run();
      } finally {
        await change(false);
      }
    };
  };
  /** Fixture state: an account set aside as due to a second company (0185),
   * and then chosen for its kind in this company's account map. */
  const setAside = async (code: string) => {
    const [tenant, environment, company] = scope;
    const {
      rows: [account],
    } = await f.pool.query<{ id: string; kind: string }>(
      `SELECT account_id AS id, kind_role_id AS kind FROM platform.ledger_accounts
        WHERE (tenant_id,environment_id,company_id,account_code)=($1,$2,$3,$4)`,
      [tenant, environment, company, code],
    );
    assert.ok(account, 'no account ' + code);
    const second = randomUUID();
    const dueFrom = randomUUID();
    await f.pool.query(
      'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
      [tenant, environment, second],
    );
    await f.pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
       VALUES ($1,$2,$3,$4,'1290','northstar.ledger:role.other_current_asset','Due from the other company')`,
      [tenant, environment, company, dueFrom],
    );
    await f.pool.query(
      `INSERT INTO platform.ledger_intercompany_accounts(tenant_id,environment_id,company_id,
         counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,gen_random_uuid())`,
      [
        tenant,
        environment,
        company,
        second,
        dueFrom,
        account.id,
        session.actor.principalId,
      ],
    );
    return {
      choose: () =>
        f.pool.query(
          `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
           VALUES ($1,$2,$3,$4,$5)`,
          [tenant, environment, company, account.kind, account.id],
        ),
    };
  };
  const page = async (type: string, id: string, show?: string) => {
    const shown = await session.visit(
      '/?' +
        new URLSearchParams({
          surface: ns + 'surface.' + type + '_detail',
          record: id,
          [ns + 'parameter.' + type + '_get_legal_entity_scope']: f.company,
          ...(show ? { openBalances: show } : {}),
        }),
    );
    assert.equal(shown.status, 200, 'no page for ' + type);
    return shown.html;
  };
  return {
    entry,
    operationGateway,
    page,
    create,
    request,
    invoke,
    header,
    applied,
    copiesElsewhere,
    net,
    agree,
    ledger,
    receive,
    issue,
    terms,
    bill,
    draftUse,
    use,
    review,
    release,
    reviewHeldUse,
    voidHold,
    apply,
    setAside,
  };
}

/** CREDIT-PART-1: an order of the customer, holds for it from a receipt, and
 * the whole state a refused or repeated press must leave alone. */
export async function heldPresses(
  b: Awaited<ReturnType<typeof heldMoneyBench>>,
  customer: string,
  location: string,
) {
  const order = await b.create(
    ORDER,
    { name: 'Order 1', currency: 'CAD' },
    { location, customer },
  );
  const hold = async (amount: string, receipt: string) => {
    const { number, balance } = await b.header(RECEIPT, receipt);
    const left = (Number(balance) - Number(amount)).toFixed(2);
    const held = await b.use(
      HOLD,
      await b.draftUse(HOLD, customer, amount, order),
      receipt,
      `Apply CAD ${Number(amount).toFixed(2)} from ${String(number)}. Available CAD ${Number(balance).toFixed(2)}. Remaining CAD ${left}.`,
    );
    const lines = await b.applied(HOLD_LINE);
    return { held, line: lines.find((l) => l.amount === amount)!.id };
  };
  const state = async (type: string, id: string) =>
    (await b.header(type, id)).state.slice((ns + 'state.' + type + '_').length);
  const everything = async (...records: [string, string][]) => ({
    books: await b.ledger(),
    lines: [await b.applied(HOLD_LINE), await b.applied(PAYMENT_LINE)],
    records: await Promise.all(records.map(([t, id]) => b.header(t, id))),
  });
  return { hold, state, everything };
}
