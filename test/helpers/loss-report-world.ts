/**
 * LOST-UNIT-1A: the hire company of `loss-report-steps.ts` on a database: stock
 * kept in its books, pumps that arrived at a price, and the two presses of
 * "Report lost" as their page makes them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  lossRefusalWords,
  lossReportHref,
} from '../../apps/web/src/loss-report.js';
import type {
  LossFigures,
  LossReportGateway,
  UndoFigures,
} from '../../packages/postgres-provider/src/loss-report.js';
import { COMPANY } from '../agent/agent-world.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import {
  ARRIVAL,
  CREDIT,
  HIRE,
  PAYMENT,
  LINES,
  PRICE,
  PUMP,
  REPORT,
  SUPPLY,
  op,
} from './loss-report-steps.js';
import { setClosedThroughAsOwner } from './ledger-closed-through-fixture.js';
import { stocked } from './proof-hire-stock.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import {
  DAY,
  ZONE,
  at,
  entity,
  field,
  when,
  words,
  type ProofWorld,
} from './proof-world.js';

export * from './loss-report-steps.js';
export const PERSON = (actor = 'manager') => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
export const RATES = { day: '100.00', week: '500.00', fourWeek: '1500.00' };
/** The price of one pump on its arrival: its book cost. */
export const COST = '1250.00';

/** A day of the company, so many from today, at a time of it: stock is posted
 * by the real clock, so this company lives in the present. */
export const day = (from: number, time?: string) => {
  const civil = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE }).format(
    Date.now() + from * DAY,
  );
  return time ? `${civil}T${time}` : civil;
};
/** The present, for bookings and bills too. */
export const present = (w: ProofWorld) => w.clock(Date.now());

/** Net of every account by its code, debit less credit, zeros left out. */
export const ledger = async (w: ProofWorld) =>
  Object.fromEntries(
    (
      await w.pool.query<{ code: string; net: string }>(
        `SELECT a.account_code AS code,
                (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(14,2)::text AS net
           FROM platform.ledger_lines l
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) <> 0 ORDER BY 1`,
      )
    ).rows.map((r) => [r.code, r.net]),
  );

/** Three pieces of an item that arrive at a price, each under its own number
 * where the item is followed by one. */
export async function arrived(
  w: ProofWorld,
  item: string,
  depot: string,
  since: string,
  cost: string,
  numbers: readonly string[] = [],
) {
  const supply = await w.create(
    SUPPLY,
    { name: `Order ${item}` },
    { location: depot },
  );
  const origin = await w.create(
    `${SUPPLY}_lines`,
    { line_number: '1', description: 'Pumps', requested: '3', unit: 'EA' },
    { parent: supply, product: item },
  );
  await w.move(SUPPLY, supply, 'open');
  const arrival = await w.create(
    ARRIVAL,
    { name: 'Arrival', currency: 'CAD', received_at: when(since) },
    { source: supply, location: depot },
  );
  for (const [k, number] of (numbers.length ? numbers : [null]).entries())
    await w.create(
      `${ARRIVAL}_lines`,
      {
        line_number: String(k + 1),
        description: 'Pumps',
        arrived: number ? '1' : '3',
        unit: 'EA',
        unit_cost: String(Number(cost)),
        ...(number && { lot_or_serial: number }),
      },
      { parent: arrival, product: item, origin, stock_location: depot },
    );
  await w.move(ARRIVAL, arrival, 'mark_ready');
  await post(w, `${ARRIVAL}_action_receive_stock`, arrival);
}

/** Books with stock in them, the depot and three pumps that cost COST each. */
export async function lossCompany(
  w: ProofWorld,
  {
    /** Whether the company keeps its stock in the books. */
    books = true,
    /** Whether a hand-over moves the pump in stock (not in `PLAIN_STEPS`). */
    moves = true,
    code = '',
    price = '2000' as string | null,
    since = day(-6, '08:00'),
    /** The pumps are followed one by one, under these numbers. */
    numbers = [] as readonly string[],
  } = {},
) {
  if (code === '') {
    await w.books();
    if (books) await stockBooks(w);
  }
  const arrive = (item: string, depot: string) =>
    arrived(w, item, depot, since, COST, numbers);
  const s = await stocked(w, {
    code,
    arrive,
    outAt: moves,
    ...(numbers.length && { tracking: 'unit' }),
  });
  if (price !== null)
    for (const unit of [s.p1, s.p2, s.p3])
      await w.edit(PUMP, unit, { replacement_price: price });
  if (code === '') {
    const holder = await w.create(
      HIRE,
      {
        name: 'Prices',
        currency: 'CAD',
        starts_at: when(day(0, '09:00')),
        ends_at: when(day(1, '09:00')),
      },
      { customer: await w.party('Nobody') },
    );
    await w.publish(HIRE, holder, 'Hire rate', RATES);
  }
  return s;
}

/** A hire booked some days ago and handed over then, typed in today: stock
 * keeps the time of what was typed by the real clock. */
export async function handedOver(
  w: ProofWorld,
  s: Awaited<ReturnType<typeof stocked>>,
  customer: string,
  unit: string,
  from: number,
  to: number,
) {
  await w.clock(day(Math.min(from, 0) - 1, '10:00'));
  const one = await s.booked(
    customer,
    unit,
    day(from, '09:00'),
    day(to, '09:00'),
  );
  await present(w);
  await one.out(new Date(at(day(from, '09:00'))).toISOString());
  return one;
}

/** A hire handed over on another day than its agreed start: its unit is held
 * from the earlier of the two. */
export async function handedOverApart(
  w: ProofWorld,
  s: Awaited<ReturnType<typeof stocked>>,
  customer: string,
  unit: string,
  [out, from, to]: readonly [number, number, number],
) {
  const first = Math.min(out, from);
  await w.clock(day(first - 1, '10:00'));
  const one = await s.hire(customer, day(from, '09:00'), day(to, '09:00'));
  await one.move('agree');
  await one.hold(unit, day(first, '09:00'), day(to, '09:00'));
  await one.confirm();
  await present(w);
  await one.out(new Date(at(day(out, '09:00'))).toISOString());
  return one;
}

const DAY_OF = (type: string) => ({
  name: 'For the lost pump',
  currency: 'CAD',
  ...(type && { document_date: day(0) }),
});
/** A payment taken today and used on one invoice. */
export async function paid(
  w: ProofWorld,
  customer: string,
  invoice: string,
  amount: string,
) {
  const receipt = await w.create(
    PAYMENT,
    { ...DAY_OF(PAYMENT), amount },
    { customer },
  );
  await post(w, `${PAYMENT}_action_issue`, receipt);
  await w.press(
    'custom_use_hire_payment_create',
    await w.onRecord(PAYMENT, receipt, {
      lines: [{ applicationId: randomUUID(), target: invoice, amount }],
    }),
  );
  return receipt;
}
/** A credit note of today over one line of an invoice, issued. */
export async function credited(
  w: ProofWorld,
  customer: string,
  invoice: string,
  line: string,
  amount: string,
) {
  const note = await w.create(CREDIT, DAY_OF(CREDIT), { customer, invoice });
  await w.create(
    `${CREDIT}_lines`,
    { line_number: '1', amount },
    { parent: note, invoice_line: line },
  );
  await post(w, `${CREDIT}_action_issue`, note);
  return note;
}
/** Puts the last use of a hire right, as its own form sends it. */
export async function corrected(
  w: ProofWorld,
  hire: string,
  what: { readonly takeBack?: true; readonly end?: string },
) {
  const { rows } = await w.pool.query<{
    booking: string;
    revision: number;
    evidence: string;
    nth: number;
  }>(
    `SELECT f.booking_id::text AS booking, f.revision, u.evidence_id::text AS evidence, u.revision AS nth
       FROM platform.booking_commitments f
       JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
       JOIN platform.booking_use_revisions u USING (tenant_id,environment_id,booking_id)
      WHERE o.record_id=$1 AND u.evidence_kind='use' ORDER BY u.revision DESC LIMIT 1`,
    [hire],
  );
  const now = rows[0]!;
  return w.press(
    `${HIRE}_pump_correct`,
    await w.onRecord(HIRE, hire, {
      bookingId: now.booking,
      bookingRevision: now.revision,
      evidenceId: now.evidence,
      evidenceRevision: now.nth,
      reason: 'It was recorded wrongly.',
      ...what,
    }),
  );
}
/** The company collects this tax, at five per cent; its account is chosen by
 * what it returns. */
export async function taxed(w: ProofWorld, code: string) {
  const { rows } = await w.pool.query<{ id: string }>(
    `SELECT account_id::text AS id FROM platform.ledger_accounts
      WHERE company_id=$1 AND active AND kind_role_id LIKE '%role.tax_payable' ORDER BY account_code LIMIT 1`,
    [COMPANY],
  );
  assert.ok(rows[0], 'the chart has no account for a tax that is owed');
  const { tenantId, environmentId } = await w.app.runtime.entry.run(
    PERSON(),
    (view) =>
      Promise.resolve({
        tenantId: view.tenantId,
        environmentId: view.environmentId,
      }),
  );
  const receipt = async (action: string) => {
    const id = randomUUID();
    await w.pool.query(
      `INSERT INTO platform.tax_catalog_receipts(tenant_id,environment_id,receipt_id,principal_id,action,digest,details)
       VALUES ($1,$2,$3,$4,$5,repeat('c',64),'{}')`,
      [tenantId, environmentId, id, randomUUID(), action],
    );
    return id;
  };
  await w.pool.query('SELECT north_star_internal.tax_put_code($1,$2,$3,$4)', [
    tenantId,
    environmentId,
    JSON.stringify({
      code,
      label: `${code} (fixture)`,
      active: true,
      version: {
        effectiveFrom: '2020-01-01',
        components: [
          {
            componentId: 'ca.gst',
            jurisdictionId: 'ca',
            label: 'ca.gst',
            ratePercent: '5',
            recoverablePercent: '0',
          },
        ],
      },
    }),
    await receipt('putCode'),
  ]);
  await w.pool.query(
    `INSERT INTO platform.tax_registrations(tenant_id,environment_id,registration_id,company_id,jurisdiction_id,
       registration_number,effective_from,receipt_id) VALUES ($1,$2,gen_random_uuid(),$3,'ca','RT-0001','2020-01-01',$4)`,
    [tenantId, environmentId, COMPANY, await receipt('putRegistration')],
  );
  return () =>
    w.pool.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
       VALUES ($1,$2,$3,'northstar.ledger:role.tax_payable','ca.gst',NULL,$4)`,
      [tenantId, environmentId, COMPANY, rows[0]!.id],
    );
}
/** A report that stands alone, without the ended booking, the slip and the
 * invoice: what the database says of it at the commit. */
export async function halfReport(
  w: ProofWorld,
  hire: {
    readonly booking: () => { bookingId: string; revision: number } | undefined;
  },
  lostOn: string,
): Promise<string> {
  const view = await w.app.runtime.entry.run(PERSON(), (own) =>
    Promise.resolve({
      tenantId: own.tenantId,
      environmentId: own.environmentId,
      principalId: own.principalId,
      releaseId: own.release.releaseId,
    }),
  );
  const { bookingId, revision } = hire.booking()!;
  const db = await w.pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(
      "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
      [view.tenantId, view.environmentId, view.principalId],
    );
    await db.query('SELECT platform.loss_begin($1,$2,$3,$4,$5,$6,$7)', [
      view.releaseId,
      randomUUID(),
      REPORT.entityId,
      REPORT.slotId,
      bookingId,
      revision,
      lostOn,
    ]);
    await db.query('COMMIT');
    return 'done';
  } catch (error) {
    await db.query('ROLLBACK');
    return (error as Error).message;
  } finally {
    db.release();
  }
}
/** Money of the customer held against a hire. */
export async function heldFor(
  w: ProofWorld,
  customer: string,
  hire: string,
  amount: string,
) {
  const receipt = await w.create(
    PAYMENT,
    { ...DAY_OF(PAYMENT), amount },
    { customer },
  );
  await post(w, `${PAYMENT}_action_issue`, receipt);
  const hold = await w.create(
    'custom_deposits_held',
    { ...DAY_OF(PAYMENT), amount },
    { customer, held_for: hire },
  );
  await post(w, 'custom_deposits_held_action_issue', hold, receipt);
}
/** The page a person reads before the yes, as words. */
export async function lossPage(
  w: ProofWorld,
  recordId: string,
  lostOn: string,
  actor = 'manager',
) {
  const url = new URL(
    lossReportHref({
      entityId: REPORT.entityId,
      slotId: REPORT.slotId,
      recordId,
      lostOn,
      company: COMPANY,
    }),
    w.app.baseUrl,
  );
  return words(await (await fetch(url, PERSON(actor))).text());
}
/** Everything posted through this day is closed; null opens it again. */
export const closeBooks = (w: ProofWorld, through: string | null) =>
  setClosedThroughAsOwner(
    w.pool as never,
    'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
    [COMPANY, through],
  );

/** Items of the company can be followed by lot or serial number. */
export async function followByNumber(w: ProofWorld) {
  const scope = await w.app.runtime.entry.run(PERSON(), (view) =>
    Promise.resolve({
      tenantId: view.tenantId,
      environmentId: view.environmentId,
    }),
  );
  await switchStockTracking(
    w.pool as never,
    scope,
    await seatStaffAccount(w.pool as never, scope, 'staff-owner'),
    COMPANY,
  );
}

/** Gives the second person of the world every right of the first but these. */
export async function people(w: ProofWorld) {
  const ids = await Promise.all(
    ['manager', 'buyer'].map((actor) =>
      w.app.runtime.entry.run(PERSON(actor), (view) =>
        Promise.resolve({
          tenantId: view.tenantId,
          environmentId: view.environmentId,
          principalId: view.principalId,
        }),
      ),
    ),
  );
  const [first, second] = ids;
  const { rows } = await w.pool.query<{ id: string; resource: string }>(
    `SELECT DISTINCT g.permission_id AS id, g.resource_id AS resource
       FROM platform.current_policy_permission_grants g
       JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
      WHERE m.principal_id=$1 AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
    [first!.principalId],
  );
  return async (without: readonly string[], roleKey?: string) => {
    for (const one of without)
      assert.ok(
        rows.some(({ id }) => id.endsWith(`:permission.${one}`)),
        one,
      );
    const at = [second!.tenantId, second!.environmentId];
    await w.pool.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
      [...at, second!.principalId],
    );
    const role = randomUUID();
    await w.pool.query(
      'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)',
      [
        ...at,
        role,
        roleKey ? `staff-business:${roleKey}:${role}` : `test-${role}`,
      ],
    );
    const held = rows.filter(
      ({ id }) => !without.some((one) => id.endsWith(`:permission.${one}`)),
    );
    await w.pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT $1,$2,$3,* FROM unnest($4::text[],$5::text[])`,
      [...at, role, held.map((r) => r.id), held.map((r) => r.resource)],
    );
    await w.pool.query(
      `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
      [...at, second!.principalId, role],
    );
  };
}

/** The accounts of the chart that stock posts to, and every action that does. */
export async function stockBooks(w: ProofWorld) {
  const { rows } = await w.pool.query<{ id: string; role: string }>(
    `SELECT DISTINCT ON (kind_role_id) account_id::text AS id, split_part(kind_role_id,'role.',2) AS role
       FROM platform.ledger_accounts WHERE company_id=$1 AND active ORDER BY kind_role_id, account_code`,
    [COMPANY],
  );
  const of = (role: string) => {
    const found = rows.find((r) => r.role === role);
    assert.ok(found, `no ${role} account in ${JSON.stringify(rows)}`);
    return found.id;
  };
  const { rows: scope } = await w.pool.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.active_release_pointers',
  );
  const books = await enrolBuilderBooks(
    w.pool,
    [scope[0]!.t, scope[0]!.e, COMPANY],
    false,
    'receive',
    {
      asset: of('inventory_asset'),
      clearing: of('accrued_liability'),
      expense: of('cost_of_sales'),
    },
  );
  for (const operation of [
    `${ARRIVAL}_action_receive_stock`,
    `${HIRE}_lines_stock_slip_take`,
    `${HIRE}_lines_stock_return_put_back`,
  ])
    await books.enable(op(operation));
}

/** A press that posts, as its page makes it: the review, then that very one. */
export const post = (
  w: ProofWorld,
  operation: string,
  recordId: string,
  /** The payment a hold takes its money from. */
  source?: string,
) =>
  w.app.runtime.entry.run(PERSON(), async (view) => {
    const { review, grant } =
      await w.app.runtime.operationGateway.prepareIssueConfirmation(
        view,
        op(operation),
        recordId,
        COMPANY,
        ...(source ? ([{ source, applicationId: randomUUID() }] as const) : []),
      );
    const done = await w.app.runtime.operationGateway.invoke(
      view,
      {
        schemaVersion: 'northstar.semantic-operation-request/v1',
        operationId: op(operation),
        input: review.input,
        idempotencyKey: randomUUID(),
        confirmationGrant: grant,
      },
      w.app.runtime.operationMediation.issueInvocation(view, 'UI'),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  });

/** The very words of the page. */
const said = (
  answer:
    | { readonly kind: 'preview' | 'done' }
    | Extract<
        Awaited<ReturnType<LossReportGateway['preview']>>,
        { kind: 'refused' }
      >,
) => {
  if (answer.kind !== 'refused') return null;
  if (process.env.LOSS_DEBUG) console.error(answer.error);
  return lossRefusalWords(answer);
};
/** The two presses of the page, each with its own reading first. */
export function lossPresses(w: ProofWorld, actor = 'manager') {
  const { lossReports } = w.app.runtime;
  const person = PERSON(actor);
  const ask = (recordId: string, lostOn: string) => ({
    entityId: REPORT.entityId,
    slotId: REPORT.slotId,
    recordId,
    lostOn,
  });
  const preview = (recordId: string, lostOn: string) =>
    w.app.runtime.entry.run(person, (view) =>
      lossReports.preview(view, ask(recordId, lostOn)),
    );
  const read = async (recordId: string, lostOn: string) => {
    const answer = await preview(recordId, lostOn);
    if (answer.kind !== 'preview') throw new Error(said(answer) ?? '');
    return answer;
  };
  const report = async (
    recordId: string,
    lostOn: string,
    key: string = randomUUID(),
  ): Promise<{ figures: LossFigures; lossId: string; invoiceId: string }> => {
    const { figures, confirmation } = await read(recordId, lostOn);
    const done = await w.app.runtime.entry.run(person, (view) =>
      lossReports.confirm(view, ask(recordId, lostOn), {
        ...confirmation,
        requestKey: key,
      }),
    );
    if (done.kind !== 'done') throw new Error(said(done) ?? '');
    return { figures, ...done };
  };
  /** The sentence it is refused with, or null where it can be pressed. */
  const refused = async (recordId: string, lostOn: string) =>
    said(await preview(recordId, lostOn));
  const back = (recordId: string, lossId: string) => ({
    entityId: entity(HIRE),
    recordId,
    lossId,
  });
  const previewUndo = (recordId: string, lossId: string) =>
    w.app.runtime.entry.run(person, (view) =>
      lossReports.previewUndo(view, back(recordId, lossId)),
    );
  const undo = async (
    recordId: string,
    lossId: string,
    key: string = randomUUID(),
  ): Promise<UndoFigures> => {
    const answer = await previewUndo(recordId, lossId);
    if (answer.kind !== 'preview') throw new Error(said(answer) ?? '');
    const done = await w.app.runtime.entry.run(person, (view) =>
      lossReports.confirmUndo(view, back(recordId, lossId), {
        ...answer.confirmation,
        requestKey: key,
      }),
    );
    if (done.kind !== 'done') throw new Error(said(done) ?? '');
    return answer.figures;
  };
  const undoRefused = async (recordId: string, lossId: string) =>
    said(await previewUndo(recordId, lossId));
  const notices = (type: string, recordId: string) =>
    w.app.runtime.entry.run(person, (view) =>
      lossReports.notices(view, entity(type), recordId),
    );
  /** A press sent once more, whatever the page of it held. */
  const again = (
    recordId: string,
    lostOn: string,
    given: { digest: string; token: string },
    key: string,
  ) =>
    w.app.runtime.entry.run(person, (view) =>
      lossReports.confirm(view, ask(recordId, lostOn), {
        ...given,
        requestKey: key,
      }),
    );
  return {
    preview,
    again,
    read,
    report,
    refused,
    previewUndo,
    undo,
    undoRefused,
    notices,
  };
}
export { HIRE, LINES, PRICE, PUMP, field };
