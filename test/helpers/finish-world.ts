import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient, PoolConfig } from 'pg';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  finishedGoodsIds,
  finishedGoodsMembers,
} from '../../packages/customization/src/finished-goods-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  relation,
  withOrderingFor,
  type Json,
} from './part-for-record-designs.js';
import {
  OUTSIDE,
  partForRecordBooks,
  withBills,
} from './part-for-record-books.js';
import { partForRecordWorld } from './part-for-record-world.js';

/**
 * MAKE-STOCK-1: jobs that make something: parts taken from stock at cost, a
 * bill for work done outside that names the job, and the two documents that
 * put what was made into stock and take it out again. Names are test cases.
 */
export const CHOICE = {
  label: 'Finished goods',
  undoLabel: 'Finish undone',
  item: relation(`${JOB}_makes`),
  quantity: field(`${JOB}_how_many`),
};
export const FINISHED = 'custom_finished_goods';
export const UNDONE = 'custom_finish_undone';
export const IDS = finishedGoodsIds('northstar.app', CHOICE);

const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

/** A job that says what it makes and how many. */
export const makingJobs = (base: Json): Json =>
  [
    {
      kind: 'addLink',
      entity: entity(JOB),
      label: 'Makes',
      target: entity('item'),
    },
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'How many', type: 'decimal', scale: 2 },
    },
  ].reduce<Json>((release, patch) => changed(release, patch), base);

export const finishDesign = (application?: unknown): Json => {
  const base = makingJobs(withBills(withOrderingFor(false, application)));
  const costed = changed(base, {
    kind: 'declareStockCosts',
    entity: entity(OUTSIDE),
  });
  return changed(costed, {
    kind: 'changeSet',
    patches: finishedGoodsMembers('northstar.app', entity(JOB), CHOICE),
  });
};

export type Part = readonly [item: string, needed: string];

export async function finishWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored: Json = finishDesign(),
) {
  const w = await partForRecordWorld(authored, slug, connection, pool);
  const b = await partForRecordBooks(w, pool);
  await b.books.enable(IDS.finish);
  await b.books.enable(IDS.undoFinish);

  /** Goods on the shelf: each item, how many, at what cost each. */
  const shelf = async (
    entries: readonly (readonly [string, string, string])[],
  ) => {
    const order = await w.order(
      'Shelf',
      entries.map(([item, quantity, rate]) => ({ item, quantity, rate })),
    );
    await w.receive(
      await w.arrival(
        'Shelf truck',
        order.recordId,
        entries.map(([item, quantity, cost], k) => ({
          item,
          quantity,
          cost,
          origin: order.lines[k]!,
        })),
      ),
    );
  };
  /** An open job that makes `count` of `makes` out of `parts`. */
  const making = async (
    name: string,
    makes: string,
    count: string,
    parts: readonly Part[],
  ) => {
    const { recordId } = await w.world.create(
      JOB,
      { name, how_many: count },
      { customer: w.customer, location: w.main, makes },
    );
    const lines: string[] = [];
    for (const [k, [product, needed]] of parts.entries())
      lines.push(
        (
          await w.world.create(
            `${JOB}_lines`,
            { line_number: String(k + 1), description: 'Part', needed },
            { parent: recordId, product },
          )
        ).recordId,
      );
    await w.move(JOB, recordId, 'open');
    return { recordId, lines };
  };
  const take = async (job: string) => {
    const slip = await w.takeSlip(job);
    await w.confirmTake(slip);
    return slip;
  };
  /** Finished goods of `job`, ready to go into stock. */
  const finished = async (
    job: string,
    item: string,
    quantity: string,
    more: {
      serial?: string;
      at?: ReturnType<typeof w.now>;
      place?: string;
    } = {},
  ) => {
    const { recordId } = await w.world.create(
      FINISHED,
      { name: 'Finish', finished_at: more.at ?? w.now() },
      { made_on: job },
    );
    await w.world.create(
      `${FINISHED}_lines`,
      {
        line_number: '1',
        quantity,
        unit: 'EA',
        ...(more.serial && { lot_or_serial_number: more.serial }),
      },
      { parent: recordId, item, stock_location: more.place ?? w.main },
    );
    await w.move(FINISHED, recordId, 'mark_ready');
    return recordId;
  };
  /** The sentence and the lines a person reads before the yes. */
  const review = async (operationId: string, id: string) =>
    (
      await w.runtime.entry.run(w.manager, (view) =>
        w.runtime.operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          id,
          COMPANY,
        ),
      )
    ).review;
  /** The document that takes the goods of `finish` out again, ready. */
  const undone = async (
    finish: string,
    quantity: string,
    at?: ReturnType<typeof w.now>,
  ) => {
    const [line] = await w.linesOf(FINISHED, finish);
    const { recordId } = await w.world.create(
      UNDONE,
      { name: 'Undo', taken_out_at: at ?? w.now(0) },
      { finish },
    );
    await w.world.create(
      `${UNDONE}_lines`,
      { line_number: '1', quantity, unit: 'EA' },
      { parent: recordId, finished_line: line! },
    );
    await w.move(UNDONE, recordId, 'mark_ready');
    return recordId;
  };
  /** Work done outside, billed with the job named. */
  const outside = (job: string, amount: string) =>
    b.issue(OUTSIDE, { item: 'Outside work' }, { job }, amount);
  /** One transaction of the database as the person who works here. */
  const person = await w.runtime.entry.run(w.manager, (view) =>
    Promise.resolve([
      view.tenantId,
      view.environmentId,
      view.principalId,
      view.release.releaseId,
    ]),
  );
  const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        person.slice(0, 3),
      );
      const result = await run(db);
      await db.query('COMMIT');
      return result;
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  };
  /** "Add cost to stock" on an issued bill, for the goods of one document. */
  const addToStock = (bill: string, amount: string, document: string) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1',
        [document],
      );
      const of = [
        person[3],
        COMPANY,
        entity(OUTSIDE),
        bill,
        JSON.stringify({ amount, split: 'quantity', receipts: rows[0]!.id }),
      ];
      const { plan } = (
        await db.query<{
          plan: {
            digest: string;
            stocked: string;
            lines: { cost: string }[];
          };
        }>(
          'SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5) AS plan',
          of,
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          person[3],
          'test:operation.add',
          ...of.slice(1),
          plan.digest,
          randomUUID(),
        ],
      );
      return plan;
    });
  /** The outside bill, issued; its ID. */
  const outsideBill = async (job: string | null, amount: string) => {
    const id = await b.drafted(
      OUTSIDE,
      { item: 'Outside work' },
      job ? { job } : {},
      amount,
    );
    await w.posted(`${ns}operation.${OUTSIDE}_action_issue`, id);
    return id;
  };
  /** Everything a slip took, put back. */
  const putBack = async (slip: string) => {
    const { recordId } = w.succeeded(
      await w.press(STOCK.putBackOperationId, { recordId: slip }),
    );
    await w.posted(STOCK.returnOperationId, recordId);
  };
  /** Units and cents the books hold of one item. */
  const held = (item: string) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ units: string; value: string }>(
        `SELECT trim_scale(units)::text AS units,(minor/100)::numeric(14,2)::text AS value
           FROM north_star_internal.stock_cost_pool($1,$2)`,
        [w.scope[2], item],
      );
      return [rows[0]!.units, rows[0]!.value] as const;
    });
  /** The independent check of the stock books: no cent apart. */
  const reconciled = () =>
    scoped(
      async (db) =>
        (
          await db.query<{ difference: string; first: string | null }>(
            'SELECT difference::text,first_movement::text AS first FROM north_star_internal.stock_books_reconcile($1)',
            [w.scope[2]],
          )
        ).rows,
    );
  return {
    ...w,
    ...b,
    shelf,
    making,
    take,
    finished,
    review,
    undone,
    outside,
    outsideBill,
    voidBill: (id: string) =>
      w.posted(`${ns}operation.${OUTSIDE}_action_void`, id),
    putBack,
    addToStock,
    scoped,
    held,
    reconciled,
    putIn: (id: string) => w.posted(IDS.finish, id),
    takeOut: (id: string) => w.posted(IDS.undoFinish, id),
    operation: (local: string) => `${ns}operation.${local}`,
  };
}
export type FinishWorld = Awaited<ReturnType<typeof finishWorld>>;
