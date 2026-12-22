import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import {
  canonicalAuthoredProjection,
  type BoardSource,
} from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { activateReviewed } from './staff-customer-credit.js';
import { staffStartBooks } from './staff-books-start.js';
import { staffBillingCommands } from './staff-issued-invoice.js';
import {
  checkStaffPostingReview,
  checkStaffVoidReview,
  issueOnStaffTargetPage,
  releaseOnStaffPaymentPage,
} from './staff-payment-form.js';
import { planGrant, type planningSession } from './staff-planning-session.js';
import { staffStockCommands } from './staff-priced-receipt.js';
import { field } from './staff-preview-client.js';

const ns = 'northstar.app:';
const role = 'northstar.ledger:role.';
type Session = Awaited<ReturnType<typeof planningSession>>;

export const HOLD = 'custom_held_money';
export const HOLD_LINE = 'custom_hold_allocation';
export const RECEIPT = 'custom_customer_receipt';
export const BILL = 'custom_customer_bill';
export const PAYMENT_LINE = 'custom_payment_allocation';
export const REFUND = 'custom_customer_refund';
export const REFUND_LINE = 'custom_refund_application';
export const ORDER = 'custom_dispatch_orders';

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

/** The owner adds a board of the orders, with every move it can offer. */
export async function publishOrderBoard(session: Session) {
  const { review, actor } = session;
  const before = await session.active();
  const target = boardTargets(
    canonicalAuthoredProjection(before.definition) as unknown as BoardSource,
  ).find((offer) => offer.frame.entityId === ns + 'entity.' + ORDER);
  assert.ok(target, 'the orders offer no board');
  const board = draftBoardRevision(
    target,
    'Order board',
    defaultBoardChoices(target),
  );
  const drafted = await review.draft(
    // A signed-in change set holds two changes or more.
    {
      kind: 'changeSet',
      patches: [
        board,
        {
          kind: 'addField',
          entity: ns + 'entity.location',
          screens: 'record',
          field: { type: 'text', label: 'Dock note' },
        },
      ],
    },
    actor,
    before.generation,
  );
  assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
  await review.prepare(drafted.patchId, actor, before.generation);
  await activateReviewed(session, drafted.patchId);
  return { surfaceId: board.surfaceId, target };
}

/** A move of one order's card: its review page, and the press on Confirm. */
export async function boardMove(
  f: BrowserStaffFixture,
  session: Session,
  { surfaceId, target }: Awaited<ReturnType<typeof publishOrderBoard>>,
  order: { readonly id: string; readonly revision: number },
  from: string,
  move: string,
) {
  const stage = target.stages.find((s) => s.label === from);
  const operation = target.moves.find(
    (m) => m.label === move && m.fromStateId === stage?.stateId,
  );
  assert.ok(
    stage && operation,
    'the board offers no ' +
      move +
      ': ' +
      JSON.stringify([target.stages, target.moves]),
  );
  const path =
    '/?' +
    new URLSearchParams({
      surface: surfaceId,
      [ns + 'parameter.' + ORDER + '_list_legal_entity_scope']: f.company,
    });
  const post = (action: string, more: Record<string, string>) =>
    session.visit(
      path,
      new URLSearchParams({
        _csrf: csrf(session.handle),
        boardAction: action,
        recordId: order.id,
        expectedRevision: String(order.revision),
        sourceState: stage.stateId,
        ...more,
      }),
    );
  const carried = (html: string) => ({
    idempotencyKey: field(html, 'idempotencyKey'),
    boardTicket: field(html, 'boardTicket'),
    operationId: operation.operationId,
  });
  const opened = await post('open', {});
  assert.equal(opened.status, 200, opened.html);
  const reviewed = await post('choose', carried(opened.html));
  assert.equal(reviewed.status, 200, reviewed.html);
  assert.ok(reviewed.html.includes('Confirm ' + move), reviewed.html);
  return {
    /** What the page says about held money, or undefined. */
    warning: /<p role="alert" data-held-money>([^<]*)<\/p>/u.exec(
      reviewed.html,
    )?.[1],
    confirm: () =>
      post('confirm', {
        ...carried(reviewed.html),
        confirmationGrant: field(reviewed.html, 'confirmationGrant'),
      }),
  };
}

/** Books, grants, commands and reads for the held-money cases. */
export async function heldMoneyBench(
  f: BrowserStaffFixture,
  session: Session,
  permissions: Parameters<typeof planGrant>[1],
) {
  const { handle } = session;
  const grant = planGrant(f, permissions);
  for (const id of [
    ...[HOLD, REFUND, RECEIPT, BILL].flatMap((type) => [
      type + '_read',
      type + '_create',
      type + '_action_issue',
      type + '_action_void',
    ]),
    ...[HOLD_LINE, REFUND_LINE, PAYMENT_LINE].flatMap((type) => [
      type + '_read',
      type + '_create',
      type + '_archive',
    ]),
    BILL + '_lines_create',
    BILL + '_lines_read',
    ORDER + '_create',
    ORDER + '_read',
    ORDER + '_action_open',
    ORDER + '_action_close',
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
  const { entry, operationGateway, request, invoke, table, live, ledger } =
    await staffBillingCommands(f, handle);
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
  const revision = async (type: string, id: string) =>
    (
      await f.pool.query<{ revision: number }>(
        `SELECT revision::int AS revision FROM ${table(type)} WHERE ${live} AND record_id=$4`,
        [...scope, id],
      )
    ).rows[0]!.revision;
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
  const issue = async (type: string, id: string) => {
    const { revision } = await header(type, id);
    const confirm = await checkStaffPostingReview(
      f,
      session.visit,
      type,
      id,
      revision,
      () => undefined,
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
  const apply = async (source: string, target: string, amount: string) =>
    invoke(
      await request(PAYMENT_LINE + '_create', {
        recordId: source,
        expectedRevision: (await header(RECEIPT, source)).revision,
        arguments: { lines: [{ applicationId: randomUUID(), target, amount }] },
      }),
    );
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
    page,
    create,
    request,
    invoke,
    header,
    revision,
    applied,
    net,
    agree,
    ledger,
    receive,
    bill,
    draftUse,
    use,
    review,
    release,
    voidHold,
    apply,
    setAside,
  };
}
