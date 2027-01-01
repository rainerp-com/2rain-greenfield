/**
 * PROOF-2, SCENARIOS-REPAIR.md: a workshop day on the jobs of
 * `proof2-repair-stock-steps.ts`, by the operations the pages press: goods
 * bought and received, parts held, taken and put back, hours clocked, invoices
 * and credits. The hours of the time clock are the test's own, and so is which
 * person a signed-in user is (a deployment's operator seats them).
 */

import pg from 'pg';

import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { ARRIVAL, ORDER, OUTSIDE } from './proof2-repair-stock-steps.js';
import { BILL, CREDIT, JOB, PART_LINE, RATE } from './proof-jobs.js';
import { N, ZONE, entity, relation, type Json } from './proof-names.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from './stock-tracking-owner.js';
import { nameStockSetupForDemoManager } from './stock-setup-fixture.js';
import { booksNow, said, type CompanyWorld } from './proof2-repair-world.js';

const STOCK = deriveLineStockIds(entity(PART_LINE));
const local = (operationId: string) => operationId.split(':operation.')[1]!;
const SLIP = `${PART_LINE}_stock_slip`;
export const TAKE = local(STOCK.takeOperationId);
/** A product to the cent, as a form sends it: without closing zeros. */
const times = (a: string, b: string) =>
  String(Number((Number(a) * Number(b)).toFixed(2)));
export const cents = (minor: unknown) => (Number(minor ?? 0) / 100).toFixed(2);
export const day = (back = 0) =>
  new Date(booksNow() - back * 86_400_000).toLocaleDateString('en-CA', {
    timeZone: ZONE,
  });
/** This moment by the company's own clock, to the millisecond. */
const moment = () => {
  const at = new Date();
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: `${at.toLocaleString('sv-SE', { timeZone: ZONE }).replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
  };
};
/** The time clock runs forward only, whichever company it is asked in. */
let last = Date.now() - 20 * 86_400_000;

export interface Part {
  readonly item: string;
  readonly needed: string;
  readonly price?: string;
  readonly words?: string;
}

export async function workshop(
  w: CompanyWorld,
  /** The person who clocks, where another company of theirs is open already. */
  known?: string,
) {
  const { pool, company: COMPANY } = w;
  const company = (args: Json) => w.onRecord('legal_entity', COMPANY, args);
  const seat = await w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    ({ tenantId, environmentId, principalId }) =>
      Promise.resolve({ tenantId, environmentId, principalId }),
  );
  // The books and the accounts of stock, once.
  await w.press(
    'bookkeeping_books_start_set',
    await company({ date: '2020-01-01', expectedPrior: '' }),
  );
  await w.press(
    'bookkeeping_chart_setup',
    await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
  );
  // An owner's seat holds this; the demo's manager stands for the owner.
  if (!known) await nameStockSetupForDemoManager(pool, seat, seat.principalId);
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
  /** "Set up stock accounting" for one action that moves stock at cost. */
  const stockAccounts = async (operation: string, cost?: string) =>
    w.press(
      'bookkeeping_stock_setup',
      await company({
        operationId: `${N}operation.${operation}`,
        inventoryAccount: await account('1200'),
        clearingAccount: await account('2400'),
        ...(cost && { costOfSalesAccount: await account(cost) }),
        permanent: 'yes',
      }),
    );
  await stockAccounts(`${ARRIVAL}_action_receive_stock`);
  await stockAccounts(local(STOCK.issueOperationId), '5000');
  await stockAccounts(local(STOCK.returnOperationId), '5000');
  // The company is ready.
  const { rows: of } = await pool.query<{ t: string; e: string }>(
    'SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.ledger_companies LIMIT 1',
  );
  const scope = [of[0]!.t, of[0]!.e, COMPANY];

  const customer = await w.party('Birch Dairy');
  const supplier = await w.party('Supplier A');
  const place = (code: string, more: Json = {}) =>
    w.create('location', {
      code,
      name: code,
      type: `${N}option.warehouse`,
      ...more,
    });
  const main = await place(known ? 'SOUTH' : 'MAIN');
  let made = 0;
  const item = (name: string, more: Json = {}) =>
    w.create('item', {
      sku: `${known ? 'S' : 'P'}-${String((made += 1))}`,
      name,
      base_unit: 'EA',
      ...more,
    });

  const ana = known ?? (await w.seat('manager', 'Ana'));
  const timeClock = (instant: number | null) =>
    pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT ${instant === null ? 'clock_timestamp()' : `'${new Date(instant).toISOString()}'::timestamptz`} $$`,
    );
  const clockIn = async (id: string, type = JOB) => {
    last += 60_000;
    await timeClock(last);
    return (await w.press(`${type}_clock_in`, { recordId: id }))
      .capabilityResult as { entryId: string; revision: number };
  };
  const clockOut = async (
    id: string,
    entry: { entryId: string; revision: number },
    minutes: number,
    type = JOB,
  ) => {
    last += minutes * 60_000;
    await timeClock(last);
    await w.press(`${type}_clock_out`, {
      recordId: id,
      arguments: { entryId: entry.entryId, entryRevision: entry.revision },
    });
  };
  /** Whoever is still clocked in there is clocked out by hand. */
  const stopClock = async (id: string) => {
    const { rows } = await pool.query<{ entryId: string; revision: number }>(
      `SELECT entry_id::text AS "entryId", revision::int AS revision
         FROM platform.time_entry_heads WHERE record_id=$1 AND state='open'`,
      [id],
    );
    for (const entry of rows) await clockOut(id, entry, 1);
    return rows.length;
  };
  const clocked = async (id: string, minutes: number, type = JOB) =>
    clockOut(id, await clockIn(id, type), minutes, type);

  /** Pieces of an item at every place together, and what they are worth. */
  const shelf = async (id: string) => {
    const { rows } = await pool.query<{ units: string; value: string }>(
      `SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,
              (coalesce(sum(k.minor_delta),0)
               + coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
                            WHERE s.company_id=$1 AND s.item_id=$2),0))::text AS value
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.company_id=$1 AND m.item_id=$2 AND m.disposition='complete'`,
      [COMPANY, id],
    );
    return `${rows[0]!.units} / ${cents(rows[0]!.value)}`;
  };
  /** What each account holds, debit less credit. */
  const ledger = async () => {
    const { rows } = await pool.query<{ code: string; net: string }>(
      `SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE (l.tenant_id::text,l.environment_id::text,l.company_id::text)=($1,$2,$3)
        GROUP BY 1 ORDER BY 1`,
      scope,
    );
    return Object.fromEntries(rows.map((r) => [r.code, cents(r.net)]));
  };

  /** Goods ordered: item, how many, at what cost each, for which line. */
  const order = async (
    entries: readonly {
      readonly item: string;
      readonly count: string;
      readonly cost: string;
      readonly forLine?: string;
      readonly forJob?: string;
    }[],
  ) => {
    const id = await w.create(
      ORDER,
      { name: 'Order', currency: 'CAD' },
      { supplier, location: main },
    );
    const lines: string[] = [];
    for (const [k, one] of entries.entries())
      lines.push(
        await w.create(
          `${ORDER}_lines`,
          {
            line_number: String(k + 1),
            description: 'Goods',
            ordered: one.count,
            unit: 'EA',
            unit_price: one.cost,
            amount: times(one.count, one.cost),
          },
          {
            parent: id,
            product: one.item,
            ...(one.forLine && { for_jobs: one.forLine }),
            ...(one.forJob && { for_the_job: one.forJob }),
          },
        ),
      );
    await w.move(ORDER, id, 'open');
    /** Some of it arrives, or all; the receipt. */
    const receive = async (
      counts = entries.map(({ count }) => count),
      numbers: readonly string[] = [],
    ) => {
      const receipt = await w.create(
        ARRIVAL,
        { name: 'Receipt', currency: 'CAD', received_at: moment() },
        { purchase_order: id, location: main },
      );
      for (const [k, count] of counts.entries())
        await w.create(
          `${ARRIVAL}_lines`,
          {
            line_number: String(k + 1),
            description: 'Goods',
            received: count,
            unit: 'EA',
            unit_cost: entries[k]!.cost,
            ...(numbers[k] && { lot_or_serial: numbers[k] }),
          },
          {
            parent: receipt,
            product: entries[k]!.item,
            origin: lines[k]!,
            stock_location: main,
          },
        );
      await w.move(ARRIVAL, receipt, 'mark_ready');
      await w.post(`${ARRIVAL}_action_receive_stock`, receipt);
      return receipt;
    };
    return { id, lines, receive };
  };
  const buy = async (id: string, count: string, cost: string) =>
    (await order([{ item: id, count, cost }])).receive();

  const line = (job: string, n: number, part: Part) =>
    w.create(
      PART_LINE,
      {
        line_number: String(n),
        description: part.words ?? 'Part',
        needed: part.needed,
        price: part.price ?? '0',
        charge: times(part.needed, part.price ?? '0'),
      },
      { parent: job, product: part.item },
    );
  /** A job with its lines, opened unless a draft is wanted. */
  const job = async (
    name: string,
    parts: readonly Part[],
    {
      open = true,
      values = {},
      of = customer,
      links = {},
    }: {
      open?: boolean;
      values?: Json;
      of?: string;
      links?: Record<string, string>;
    } = {},
  ) => {
    const id = await w.create(
      JOB,
      { name, currency: 'CAD', ...values },
      { customer: of, location: main, ...links },
    );
    const lines: string[] = [];
    for (const part of parts)
      lines.push(await line(id, lines.length + 1, part));
    if (open) await w.move(JOB, id, 'open');
    return { id, lines };
  };
  /** Everything owed leaves the shelf on one slip. */
  const slip = async (id: string, input: Json = {}) =>
    (await w.press(TAKE, { recordId: id, ...input })).readBack!.recordId;
  const take = async (id: string, input: Json = {}) => {
    const waiting = await slip(id, input);
    await w.post(local(STOCK.issueOperationId), waiting);
    return waiting;
  };
  const slipLines = async (one: string) =>
    (
      await w.world.list(`${N}query.${SLIP}_lines_list`, {
        parentScope: {
          recordId: one,
          relationId: relation(`${SLIP}_lines_parent`),
        },
      })
    ).map(({ recordId }) => recordId);
  /** Some of a slip back on the shelf; owed again only when said so. */
  const putBack = async (
    one: string,
    counts: readonly string[],
    sendAgain = false,
    /** Not where it came from: a place whose stock is not offered. */
    place?: string,
  ) => {
    const lines = await slipLines(one);
    const back = await w.press(local(STOCK.putBackOperationId), {
      recordId: one,
      quantities: counts.map((quantity, k) => ({
        lineId: lines[k]!,
        quantity,
      })),
      sendAgain,
      ...(place && { place }),
    });
    await w.post(local(STOCK.returnOperationId), back.readBack!.recordId);
    return back.readBack!.recordId;
  };
  /** Pieces of an item at one place. */
  const at = async (id: string, location: string) =>
    (await w.all('posted_stock_balance'))
      .filter(({ values }) =>
        [id, location].every((one) => Object.values(values).includes(one)),
      )
      .reduce(
        (sum, { values }) =>
          sum +
          Number(values[`${N}field.posted_stock_balance_posted_quantity`]),
        0,
      );
  /** Pieces of an item by lot or serial number; empty ones left out. */
  const numbers = async (id: string) => {
    const count: Record<string, number> = {};
    for (const { values } of await w.all('inventory_movement'))
      if (values[`${N}field.inventory_movement_item_id`] === id) {
        const number = String(
          values[`${N}field.inventory_movement_tracking_number`],
        );
        count[number] =
          (count[number] ?? 0) +
          Number(values[`${N}field.inventory_movement_quantity_delta`]);
      }
    return Object.fromEntries(
      Object.entries(count)
        .filter(([, n]) => n !== 0)
        .map(([number, n]) => [number, String(n)]),
    );
  };
  /** A bill button of a job: what it made, or what it says. */
  const button = async (id: string, operation: string) => {
    const done = await w.press(operation, await w.onRecord(JOB, id));
    return done.capabilityResult as unknown as {
      readonly documentId: string | null;
      readonly notes?: readonly string[];
    };
  };
  const TAKEN = `${JOB}_job_invoice_generate`;
  const TIME = `${JOB}_job_invoice_time_generate`;
  const bill = async (id: string) => {
    const notes: string[] = [];
    let draft: string | null = null;
    for (const operation of [TAKEN, TIME])
      try {
        const made = await button(id, operation);
        draft = made.documentId ?? draft;
        notes.push(...(made.notes ?? []));
      } catch (error) {
        notes.push((error as Error).message);
      }
    return { draft, notes };
  };
  const totalOf = async (type: string, id: string) =>
    (await w.linesOf(`${type}_lines`, id))
      .reduce(
        (sum, { values }) =>
          sum + Number(values[`${N}field.${type}_lines_amount`]),
        0,
      )
      .toFixed(2);
  const issue = async (type: string, id: string) => {
    await w.edit(type, id, { document_date: day() });
    await w.post(`${type}_action_issue`, id);
    return totalOf(type, id);
  };
  const owed = async () => (await ledger())['1100'] ?? '0.00';
  /** The record's own page, as words. */
  const recordPage = (type: string, id: string) =>
    w.page(`${type}_detail`, {
      record: id,
      [`${N}parameter.${type}_get_legal_entity_scope`]: COMPANY,
    });
  /** Another shop's bill, the job named on its one line; issued. */
  const outside = async (jobId: string, amount: string, orderedAs?: string) => {
    const id = await w.create(
      OUTSIDE,
      { name: 'Outside', currency: 'CAD', document_date: day() },
      { supplier },
    );
    await w.create(
      `${OUTSIDE}_lines`,
      { line_number: '1', item: 'Work', amount },
      {
        parent: id,
        job: jobId,
        ...(orderedAs && { ordered_as: orderedAs }),
      },
    );
    await w.post(`${OUTSIDE}_action_issue`, id);
    return id;
  };
  /** The owner's own switch, which only a person in the owner's seat turns. */
  const followNumbers = async () =>
    switchStockTracking(
      pool,
      seat,
      await seatStaffAccount(pool, seat, 'staff-owner'),
      COMPANY,
    );
  /**
   * GST of 5 % and a code of nothing, and the company's registration. No page
   * of the application writes these: each is reviewed and confirmed by the
   * catalog's own two calls, as the signed-in person.
   */
  const registerTax = async () => {
    await pool.query(
      "SELECT platform.tax_provision_starter($1,$2,ARRAY['ca'])",
      [seat.tenantId, seat.environmentId],
    );
    const serving = new pg.Pool({
      ...pool.options,
      user: 'north_star_runtime',
      max: 1,
    });
    try {
      for (const [action, proposal] of [
        [
          'putCode',
          {
            code: 'ZERO',
            label: 'Zero rate',
            active: true,
            version: { effectiveFrom: '2026-01-01', components: [] },
          },
        ],
        [
          'putRegistration',
          {
            companyId: COMPANY,
            jurisdictionId: 'ca',
            registrationNumber: 'RT-0001',
            effectiveFrom: '2026-01-01',
          },
        ],
      ] as const)
        await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          async (view) => {
            const inTrust = <T>(body: (client: pg.PoolClient) => Promise<T>) =>
              withTrustedRequestTransaction(
                serving,
                trustedContextForRequestRuntimeView(view),
                body,
                'read committed',
              );
            const { reviewId, digest } = await inTrust(
              async (client) =>
                (
                  await client.query<{
                    r: { reviewId: string; digest: string };
                  }>('SELECT platform.tax_review($1,$2,$3,$4) AS r', [
                    view.release.releaseId,
                    view.pointer.fence,
                    action,
                    JSON.stringify(proposal),
                  ])
                ).rows[0]!.r,
            );
            await inTrust((client) =>
              client.query('SELECT platform.tax_confirm($1,$2)', [
                reviewId,
                digest,
              ]),
            );
          },
        );
    } finally {
      await serving.end();
    }
    await pool.query(
      'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      scope,
    );
    await pool.query(
      `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,currency_code,account_id)
       SELECT $1,$2,$3,'northstar.ledger:role.tax_payable','ca.gst',NULL,account_id
         FROM platform.ledger_accounts WHERE company_id=$3 AND account_code='2100'`,
      scope,
    );
  };
  return {
    ...w,
    stockAccounts,
    registerTax,
    followNumbers,
    STOCK,
    TAKEN,
    TIME,
    customer,
    supplier,
    main,
    ana,
    place,
    item,
    shelf,
    ledger,
    order,
    buy,
    line,
    job,
    slip,
    slipLines,
    take,
    putBack,
    at,
    numbers,
    button,
    bill,
    totalOf,
    issue,
    owed,
    recordPage,
    outside,
    clockIn,
    clockOut,
    clocked,
    timeClock,
    said,
    stopClock,
    /** "Add a pay rate" of the person who clocks. */
    payRate: async (
      jobId: string,
      rate: string,
      from = '2026-01-01',
      type = JOB,
    ) =>
      w.press(`${type}_set_rate`, {
        recordId: jobId,
        arguments: {
          workerRecordId: ana,
          effectiveFrom: from,
          rate,
          currency: 'CAD',
        },
      }),
    setRates: async (
      jobId: string,
      sold: string,
      paid: string,
      from = '2026-01-01',
    ) => {
      await w.create(
        RATE,
        { name: 'Ana', rate_per_hour: sold },
        { person: ana },
      );
      await w.press(`${JOB}_set_rate`, {
        recordId: jobId,
        arguments: {
          workerRecordId: ana,
          effectiveFrom: from,
          rate: paid,
          currency: 'CAD',
        },
      });
    },
    voided: (type: string, id: string, answer = {}) =>
      said(
        (async () =>
          w.press(`${type}_action_void`, await w.onRecord(type, id, answer)))(),
      ),
    CREDIT,
    BILL,
  };
}
export type Workshop = Awaited<ReturnType<typeof workshop>>;
