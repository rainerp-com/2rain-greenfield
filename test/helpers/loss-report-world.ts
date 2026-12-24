/**
 * LOST-UNIT-1A: the hire company of `loss-report-steps.ts` on a database: stock
 * kept in its books, pumps that arrived at a price, and the two presses of
 * "Report lost" as their page makes them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type {
  LossFigures,
  UndoFigures,
} from '../../packages/postgres-provider/src/loss-report.js';
import { COMPANY } from '../agent/agent-world.js';
import { enrolBuilderBooks } from './builder-stock-books.js';
import {
  ARRIVAL,
  HIRE,
  LINES,
  PRICE,
  PUMP,
  REPORT,
  SUPPLY,
  op,
} from './loss-report-steps.js';
import { stocked } from './proof-hire-stock.js';
import {
  DAY,
  ZONE,
  at,
  entity,
  field,
  when,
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

/** Books with stock in them, the depot and three pumps that cost COST each. */
export async function lossCompany(
  w: ProofWorld,
  {
    books = true,
    code = '',
    price = '2000' as string | null,
    since = day(-6, '08:00'),
  } = {},
) {
  if (books && code === '') {
    await w.books();
    await stockBooks(w);
  }
  const arrive = async (item: string, depot: string) => {
    const supply = await w.create(
      SUPPLY,
      { name: `Order ${item}` },
      { location: depot },
    );
    const line = await w.create(
      `${SUPPLY}_lines`,
      {
        line_number: '1',
        description: 'Pumps',
        requested: '3',
        unit: 'EA',
      },
      { parent: supply, product: item },
    );
    await w.move(SUPPLY, supply, 'open');
    const arrival = await w.create(
      ARRIVAL,
      { name: 'Arrival', currency: 'CAD', received_at: when(since) },
      { source: supply, location: depot },
    );
    await w.create(
      `${ARRIVAL}_lines`,
      {
        line_number: '1',
        description: 'Pumps',
        arrived: '3',
        unit: 'EA',
        unit_cost: String(Number(COST)),
      },
      {
        parent: arrival,
        product: item,
        origin: line,
        stock_location: depot,
      },
    );
    await w.move(ARRIVAL, arrival, 'mark_ready');
    await post(w, `${ARRIVAL}_action_receive_stock`, arrival);
  };
  const s = await stocked(w, { code, arrive });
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
export const post = (w: ProofWorld, operation: string, recordId: string) =>
  w.app.runtime.entry.run(PERSON(), async (view) => {
    const { review, grant } =
      await w.app.runtime.operationGateway.prepareIssueConfirmation(
        view,
        op(operation),
        recordId,
        COMPANY,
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

const said = (answer: {
  kind: string;
  message?: string | null;
  error?: unknown;
}) => {
  if (answer.kind !== 'refused') return null;
  if (answer.message) return answer.message;
  const chain: string[] = [];
  for (let at = answer.error; at && chain.length < 6; at = (at as Error).cause)
    chain.push(
      `${String((at as { code?: string }).code ?? '')} ${(at as Error).message}`,
    );
  return chain.join(' < ');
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
  return {
    preview,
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
