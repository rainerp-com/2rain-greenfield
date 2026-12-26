/**
 * PROOF-2, SCENARIOS-MAKE.md: a day in the workshop of `proof2-make-build.ts`,
 * each step by the operation its page presses. Two things are the test's: the
 * time clock, and which person of the company a signed-in user is.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { finishedGoodsIds } from '../../packages/customization/src/finished-goods-draft.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ADD_COST,
  FINISHED,
  JOB,
  ORDER,
  OUTSIDE,
  PART,
  PRICE,
  RECEIPT,
  TASK,
  TYPES,
  UNDONE,
} from './proof2-make-build.js';
import { nameStockSetupForDemoManager } from './stock-setup-fixture.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { N, ZONE, entity, field, relation, type Json } from './proof-world.js';
import type { MakeWorld } from './proof2-make-open.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = deriveLineStockIds(entity(PART));
const FINISH = finishedGoodsIds('northstar.app', {
  label: 'Finished goods',
  undoLabel: 'Finish undone',
  item: relation(`${JOB}_makes`),
  quantity: field(`${JOB}_how_many`),
  addCost: ADD_COST,
});
const local = (operationId: string) => operationId.split(':operation.')[1]!;
const cents = (minor: unknown) => (Number(minor ?? 0) / 100).toFixed(2);
export const day = (back = 0) =>
  new Date(Date.now() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: ZONE,
  });
/** This moment by the company's own clock, to the millisecond. */
export const moment = (ago = 0) => {
  const at = new Date(Date.now() - ago);
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${at.toLocaleString('sv-SE', { timeZone: ZONE }).replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
  };
};
/** What a press is refused with, or 'done'. */
export const refused = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string }) =>
      `${String(error.code ?? '')} ${error.message}`,
  );

export async function workshop(w: MakeWorld, code = 'MAIN') {
  const { pool, world, app } = w;
  await w.books();
  const { rows: of } = await pool.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.ledger_companies LIMIT 1',
  );
  const scope = [of[0]!.t, of[0]!.e, COMPANY];
  const principal = await app.runtime.entry.run(manager, (view) =>
    Promise.resolve(view.principalId),
  );
  // The owner of a real company may set up stock accounts; the local demo's
  // manager has no owner seat, so the right is named for them.
  await nameStockSetupForDemoManager(
    pool,
    { tenantId: scope[0]!, environmentId: scope[1]! },
    principal,
  );
  const revisionOf = (type: string, id: string) => w.revision(type, id);

  /** Review one step that posts and say yes to it, as its page does. */
  const review = async (operation: string, id: string) =>
    app.runtime.entry.run(manager, (view) =>
      app.runtime.operationGateway.prepareIssueConfirmation(
        view,
        N + 'operation.' + operation,
        id,
        COMPANY,
      ),
    );
  const posted = async (operation: string, id: string) => {
    const reviewed = await review(operation, id);
    const done = await app.runtime.entry.run(manager, (view) =>
      app.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: N + 'operation.' + operation,
          input: reviewed.review.input,
          confirmationGrant: reviewed.grant,
          idempotencyKey: randomUUID(),
        },
        app.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return reviewed.review;
  };

  /** An account as its review names it before the yes. */
  const account = async (code: string) => {
    const { rows } = await pool.query<{ id: string; name: string }>(
      'SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
      [COMPANY, code],
    );
    return JSON.stringify({
      accountId: rows[0]!.id,
      code,
      name: rows[0]!.name,
    });
  };
  /** "Set up stock accounting", once for each action that moves stock. */
  const enable = async (operation: string, cost?: string) =>
    w.press('bookkeeping_stock_setup', {
      recordId: COMPANY,
      expectedRevision: await revisionOf('legal_entity', COMPANY),
      arguments: {
        operationId: N + 'operation.' + operation,
        inventoryAccount: await account('1200'),
        clearingAccount: await account('2400'),
        ...(cost && { costOfSalesAccount: await account(cost) }),
        permanent: 'yes',
      },
    });

  // The owner's switch for lots and serial numbers, as its page writes it.
  await switchStockTracking(
    pool,
    { tenantId: scope[0]!, environmentId: scope[1]! },
    await seatStaffAccount(
      pool,
      { tenantId: scope[0]!, environmentId: scope[1]! },
      'staff-owner',
    ),
    COMPANY,
  );
  const party = await w.party('Customer A');
  const supplier = await w.party('Supplier A');
  const place = (code: string) =>
    w.create('location', { code, name: code, type: `${N}option.warehouse` });
  const main = await place(code);
  let items = 0;
  /** A stock item; its code is its name and the place it was made for. */
  const item = (name: string, more: Json = {}) =>
    w.create('item', {
      sku: `${name}-${code}-${String((items += 1))}`,
      name: `Sample ${name}`,
      base_unit: 'EA',
      ...more,
    });

  /** The lines of a document, in the order of their numbers. */
  const linesOf = async (type: string, parent: string) =>
    (
      await world.list(`${N}query.${type}_lines_list`, {
        parentScope: {
          recordId: parent,
          relationId: relation(`${type}_lines_parent`),
        },
      })
    )
      .map(({ recordId, values }) => ({
        recordId,
        number: Number(values[field(`${type}_lines_line_number`)]),
      }))
      .sort((a, b) => a.number - b.number)
      .map((row) => row.recordId);

  /** Pieces of an item at every place together, and what they are worth. */
  const shelf = async (id: string) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        scope.slice(0, 2),
      );
      const { rows } = await db.query<{ units: string; value: string }>(
        `SELECT trim_scale(units)::text AS units, minor::text AS value
           FROM north_star_internal.stock_cost_pool($1,$2)`,
        [COMPANY, id],
      );
      return `${rows[0]?.units ?? '0'} / ${cents(rows[0]?.value)}`;
    } finally {
      await db.query('ROLLBACK');
      db.release();
    }
  };
  /** What each account holds, debit less credit; empty ones left out. */
  const ledger = async () => {
    const { rows } = await pool.query<{ code: string; net: string }>(
      `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE (l.tenant_id::text,l.environment_id::text,l.company_id::text)=($1,$2,$3)
        GROUP BY 1 ORDER BY 1`,
      scope,
    );
    return Object.fromEntries(rows.map((r) => [r.code, Number(r.net)]));
  };
  /** What the accounts gained since. */
  const since = async () => {
    const before = await ledger();
    return async () =>
      Object.fromEntries(
        Object.entries(await ledger())
          .map(([code, net]) => [code, net - (before[code] ?? 0)] as const)
          .filter(([, net]) => net !== 0)
          .map(([code, net]) => [code, cents(net)]),
      );
  };

  /** Goods ordered and received: item, how many, at what cost each. */
  const buy = async (
    entries: readonly (readonly [item: string, count: string, cost: string])[],
    { forLine }: { readonly forLine?: string } = {},
  ) => {
    const order = await w.create(
      ORDER,
      { name: 'Order', currency: 'CAD' },
      { supplier, location: main },
    );
    const lines: string[] = [];
    for (const [k, [product, count, cost]] of entries.entries())
      lines.push(
        await w.create(
          `${ORDER}_lines`,
          {
            line_number: String(k + 1),
            description: 'Goods',
            ordered: count,
            unit: 'EA',
            unit_price: cost,
            amount: String(
              Math.round(Number(count) * Number(cost) * 100) / 100,
            ),
          },
          {
            parent: order,
            product,
            ...(forLine && { for_jobs: forLine }),
          },
        ),
      );
    await w.move(ORDER, order, 'open');
    const receive = async () => {
      const receipt = await w.create(
        RECEIPT,
        { name: 'Receipt', currency: 'CAD', received_at: moment() },
        { purchase_order: order, location: main },
      );
      for (const [k, [product, count, cost]] of entries.entries())
        await w.create(
          `${RECEIPT}_lines`,
          {
            line_number: String(k + 1),
            description: 'Goods',
            received: count,
            unit: 'EA',
            unit_cost: cost,
          },
          {
            parent: receipt,
            product,
            origin: lines[k]!,
            stock_location: main,
          },
        );
      await w.move(RECEIPT, receipt, 'mark_ready');
      await posted(`${RECEIPT}_action_receive_stock`, receipt);
      return receipt;
    };
    return { order, lines, receive };
  };
  /** A work order with its parts, opened. */
  const job = async (
    name: string,
    parts: readonly (readonly [item: string, needed: string])[],
    more: Json = {},
    links: Record<string, string> = {},
    open = true,
  ) => {
    const id = await w.create(
      JOB,
      { name, currency: 'CAD', ...more },
      { customer: party, location: main, ...links },
    );
    const lines: string[] = [];
    for (const [product, needed] of parts)
      lines.push(await part(id, lines.length + 1, product, needed));
    if (open) await w.move(JOB, id, 'open');
    return { id, lines };
  };
  const part = (id: string, n: number, product: string, needed: string) =>
    w.create(
      PART,
      { line_number: String(n), description: 'Part', needed, charge: '0' },
      { parent: id, product },
    );
  /** Everything owed taken from the shelf; the slip. */
  const take = async (id: string) => {
    const made = await w.press(local(STOCK.takeOperationId), { recordId: id });
    const slip = made.readBack!.recordId;
    await posted(local(STOCK.issueOperationId), slip);
    return slip;
  };
  const SLIP = `${PART}_stock_slip`;
  /** So many of each line of a slip back on the shelf. */
  const putBack = async (
    slip: string,
    counts: readonly string[],
    sendAgain = false,
  ) => {
    const lines = await linesOf(SLIP, slip);
    const made = await w.press(local(STOCK.putBackOperationId), {
      recordId: slip,
      quantities: counts.map((quantity, k) => ({
        lineId: lines[k]!,
        quantity,
      })),
      sendAgain,
    });
    await posted(local(STOCK.returnOperationId), made.readBack!.recordId);
  };
  /** One unit sold from the shelf, by its serial number; the order. */
  const sell = async (product: string, price: string, serial?: string) => {
    const type = 'custom_sales_orders';
    const order = await w.create(
      type,
      { name: 'Sale', currency: 'CAD' },
      { customer: party, location: main },
    );
    const line = await w.create(
      `${type}_lines`,
      {
        line_number: '1',
        description: 'Cart',
        ordered: '1',
        unit_price: price,
        amount: price,
      },
      { parent: order, product },
    );
    await w.move(type, order, 'open');
    const slip = (
      await w.press(`${type}_lines_stock_draft_take`, {
        recordId: order,
        ...(serial && {
          quantities: [{ lineId: line, quantity: '1', trackingNumber: serial }],
        }),
      })
    ).readBack!.recordId;
    await posted(`${type}_lines_stock_slip_take`, slip);
    const bill = (
      await w.press(
        `${type}_customer_invoices_generate`,
        await w.onRecord(type, order),
      )
    ).capabilityResult as { documentId: string };
    await w.edit(TYPES.invoice, bill.documentId, { document_date: day() });
    await posted(`${TYPES.invoice}_action_issue`, bill.documentId);
    return { order, slip, invoice: bill.documentId };
  };
  /** Work done outside, billed with the work order named; the bill. */
  const outside = async (id: string | null, amount: string) => {
    const bill = await w.create(
      OUTSIDE,
      { name: 'Coating', currency: 'CAD', document_date: day() },
      { supplier },
    );
    await w.create(
      `${OUTSIDE}_lines`,
      { line_number: '1', item: 'Coating', amount },
      { parent: bill, ...(id && { job: id }) },
    );
    await posted(`${OUTSIDE}_action_issue`, bill);
    return bill;
  };
  /** The button that makes `made` out of a record; what it made. */
  const makes = async (operation: string, type: string, id: string) => {
    const done = await w.press(operation, await w.onRecord(type, id));
    return done.capabilityResult as Json;
  };
  /** "Finish", its lines typed as wanted, and "Put into stock". */
  const finish = async (
    id: string,
    makesItem: string,
    units: readonly (readonly [count: string, serial?: string])[],
    { confirm = true }: { readonly confirm?: boolean } = {},
  ) => {
    const made = await w.create(
      FINISHED,
      { name: 'Finish', finished_at: moment() },
      { made_on: id },
    );
    for (const [k, [quantity, serial]] of units.entries())
      await w.create(
        `${FINISHED}_lines`,
        {
          line_number: String(k + 1),
          quantity,
          unit: 'EA',
          ...(serial && { lot_or_serial_number: serial }),
        },
        { parent: made, item: makesItem, stock_location: main },
      );
    await w.move(FINISHED, made, 'mark_ready');
    if (confirm) await posted(local(FINISH.finish), made);
    return made;
  };
  const takeOut = async (finished: string, counts: readonly string[]) => {
    const made = await w.create(
      UNDONE,
      { name: 'Undo', taken_out_at: moment() },
      { finish: finished },
    );
    const lines = await linesOf(FINISHED, finished);
    for (const [k, quantity] of counts.entries())
      await w.create(
        `${UNDONE}_lines`,
        { line_number: String(k + 1), quantity, unit: 'EA' },
        { parent: made, finished_line: lines[k]! },
      );
    await w.move(UNDONE, made, 'mark_ready');
    await posted(local(FINISH.undoFinish), made);
  };

  // The person who clocks: a worker, whose record the signed-in user is.
  const ana = await w.party('Ana');
  await w
    .create(
      'party_role',
      { kind: `${N}option.worker`, status: `${N}option.active` },
      { party: ana },
    )
    .catch(async () => {
      await world.create(
        'party_role',
        { kind: `${N}option.worker`, status: `${N}option.active` } as never,
        { party: ana },
      );
    });
  await pool.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Ana','attended','active') ON CONFLICT DO NOTHING`,
    [scope[0], scope[1], principal, randomBytes(32)],
  );
  await pool.query(
    `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
     VALUES($1,$2,$3,$4,$5,$3)`,
    [scope[0], scope[1], principal, entity('party'), ana],
  );
  // A person's entries only run forward: after the last one there is.
  const { rows: clockedBefore } = await pool.query<{ at: Date | null }>(
    'SELECT max(ended_at) AS at FROM platform.time_entry_heads',
  );
  let last = Math.max(
    Date.now() - 20 * 86_400_000,
    clockedBefore[0]?.at?.getTime() ?? 0,
  );
  const timeClock = (instant: number | null) =>
    pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${instant === null ? 'clock_timestamp()' : `'${new Date(instant).toISOString()}'::timestamptz`} $$`,
    );
  const clockIn = async (type: string, id: string) => {
    last += 60_000;
    await timeClock(last);
    return (await w.press(`${type}_clock_in`, { recordId: id }))
      .capabilityResult as { entryId: string; revision: number };
  };
  const clockOut = async (
    type: string,
    id: string,
    entry: { entryId: string; revision: number },
    minutes: number,
  ) => {
    last += minutes * 60_000;
    await timeClock(last);
    await w.press(`${type}_clock_out`, {
      recordId: id,
      arguments: { entryId: entry.entryId, entryRevision: entry.revision },
    });
  };
  /** Clocked in and out, exactly so many minutes. */
  const clocked = async (type: string, id: string, minutes: number) =>
    clockOut(type, id, await clockIn(type, id), minutes);
  /** "Add a pay rate" on a work order. */
  const payRate = async (id: string, rate: string, from: string) =>
    w.press(`${JOB}_set_rate`, {
      recordId: id,
      arguments: {
        workerRecordId: ana,
        effectiveFrom: from,
        rate,
        currency: 'CAD',
      },
    });

  return {
    ...w,
    review,
    posted,
    enable,
    customer: party,
    supplier,
    /** Another place, for what is out with customers. */
    outPlace: () => place(`${code}-OUT-${String((items += 1))}`),
    main,
    item,
    linesOf,
    shelf,
    ledger,
    since,
    scope,
    buy,
    job,
    part,
    take,
    putBack,
    sell,
    outside,
    makes,
    finish,
    /** "Put into stock" pressed once more on the same document. */
    finishAgain: (made: string) => posted(local(FINISH.finish), made),
    archive: async (type: string, id: string) =>
      w.press(`${type}_archive`, await w.onRecord(type, id)),
    takeOut,
    ana,
    clockIn,
    clockOut,
    clocked,
    payRate,
    timeClock,
    /** So many minutes later on the time clock, and nobody clocks out. */
    runsOn: (minutes: number) => timeClock(last + minutes * 60_000),
    enableAll: async () => {
      for (const [operation, cost] of [
        [`${RECEIPT}_action_receive_stock`],
        [local(STOCK.issueOperationId), '5000'],
        [local(STOCK.returnOperationId), '5000'],
        ['custom_sales_orders_lines_stock_slip_take', '5000'],
        ['custom_sales_orders_lines_stock_return_put_back', '5000'],
        [local(FINISH.finish)],
        [local(FINISH.undoFinish)],
      ] as const)
        await enable(operation, cost);
    },
  };
}
export type Workshop = Awaited<ReturnType<typeof workshop>>;
void [TASK, PRICE, TYPES];
