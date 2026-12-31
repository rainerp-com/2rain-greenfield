import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient, PoolConfig } from 'pg';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { finishDesign, FINISHED, IDS, UNDONE } from './finish-designs.js';
import {
  entity,
  JOB,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';
import { OUTSIDE, partForRecordBooks } from './part-for-record-books.js';
import {
  partForRecordWorld,
  type PartForRecordWorld,
} from './part-for-record-world.js';

export * from './finish-designs.js';

const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

export type Part = readonly [item: string, needed: string];

export async function finishWorld(
  slug: string,
  connection: PoolConfig,
  pool: Pool,
  authored: Json = finishDesign(),
) {
  return finishSteps(
    await partForRecordWorld(authored, slug, connection, pool),
    pool,
  );
}

/** The same steps in a business that is already open. */
export async function finishSteps<W extends PartForRecordWorld>(
  w: W,
  pool: Pool,
  /** What is enabled first, where the design receives nothing as Arrivals. */
  first?: readonly string[],
) {
  const b = await partForRecordBooks(w, pool, first);
  await b.books.enable(IDS.finish);
  await b.books.enable(IDS.undoFinish);
  await b.books.enable(STOCK.returnOperationId);

  /** Goods on the shelf: each item, how many, at what cost each. */
  const shelf = async (
    entries: readonly (readonly [string, string, string])[],
    /** Now, for goods of an item that was finished already. */
    now = false,
  ) => {
    const order = await w.order(
      'Shelf',
      entries.map(([item, quantity, rate]) => ({ item, quantity, rate })),
    );
    const truck = await w.arrival(
      'Shelf truck',
      order.recordId,
      entries.map(([item, quantity, cost], k) => ({
        item,
        quantity,
        cost,
        origin: order.lines[k]!,
      })),
      ...(now ? [instant()] : []),
    );
    await w.receive(truck);
    return truck;
  };
  /** An open job that makes `count` of `makes` out of `parts`. */
  const making = async (
    name: string,
    makes: string,
    count: string,
    parts: readonly Part[],
    /** What else a design's jobs say. */
    more: {
      readonly values?: Readonly<Record<string, ImmutableJsonValue>>;
      readonly links?: Readonly<Record<string, string>>;
    } = {},
  ) => {
    const { recordId } = await w.world.create(
      JOB,
      { name, how_many: count, ...more.values },
      { customer: w.customer, location: w.main, makes, ...more.links },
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
  /** This moment, to the millisecond, by the company's own clock. */
  const instant = (ago = 0) => {
    const at = new Date(Date.now() - ago);
    const local = at.toLocaleString('sv-SE', { timeZone: 'America/Edmonton' });
    return {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: `${local.replace(' ', 'T')}.${String(at.getMilliseconds()).padStart(3, '0')}`,
    };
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
      usedFor?: string;
    } = {},
  ) => {
    const { recordId } = await w.world.create(
      FINISHED,
      {
        name: 'Finish',
        finished_at: more.at ?? instant(),
        ...(more.usedFor && {
          cost_so_far_was_for_how_many: more.usedFor,
        }),
      },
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
  /** A button that makes a document of a record; the document, made ready. */
  const pressed = async (type: string, record: string, made: string) => {
    w.succeeded(
      await w.press(
        `${ns}operation.${type}_${made.slice('custom_'.length)}_generate`,
        {
          recordId: record,
          expectedRevision: (await w.world.read(type, record)).revision,
        },
      ),
    );
    const back = made === FINISHED ? 'made_on' : 'finish';
    const { rows } = await pool.query<{ id: string }>(
      `SELECT record_id::text AS id FROM ${w.table(entity(made)).name}
        WHERE ${w.table(entity(made)).link(relation(`${made}_${back}`))} = $1
        ORDER BY age(xmin) LIMIT 1`,
      [record],
    );
    const recordId = rows[0]!.id;
    await w.move(made, recordId, 'mark_ready');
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
      { name: 'Undo', taken_out_at: at ?? instant() },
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
  const asPerson = () =>
    w.runtime.entry.run(w.manager, (view) =>
      Promise.resolve([
        view.tenantId,
        view.environmentId,
        view.principalId,
        view.release.releaseId,
      ]),
    );
  const scoped = async <T>(
    run: (db: PoolClient, release: string) => Promise<T>,
  ) => {
    const person = await asPerson();
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      await db.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
        person.slice(0, 3),
      );
      const result = await run(db, person[3]!);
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
  const addToStock = (
    bill: string,
    amount: string,
    document: string,
    line = 0,
  ) =>
    scoped(async (db, release) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT movement_id::text AS id FROM platform.inventory_movement_facts WHERE source_record_id=$1 ORDER BY quantity_delta DESC',
        [document],
      );
      const of = [
        release,
        COMPANY,
        entity(OUTSIDE),
        bill,
        JSON.stringify({ amount, split: 'quantity', receipts: rows[line]!.id }),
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
          release,
          'test:operation.add',
          ...of.slice(1),
          plan.digest,
          randomUUID(),
        ],
      );
      return plan;
    });
  /** A journal by hand that puts an expense on the job; its number. */
  const journalOn = (job: string, minor: number) =>
    scoped(async (db) => {
      const { rows } = await db.query<{ id: string; code: string }>(
        "SELECT account_id AS id,account_code AS code FROM platform.ledger_accounts WHERE account_code IN ('6000','2100','4000')",
      );
      const of = (code: string) => rows.find((r) => r.code === code)!.id;
      const entry = await db.query<{ n: string }>(
        `WITH e AS (SELECT north_star_internal.ledger_write_entry(
                   (SELECT release_id FROM platform.active_release_pointers LIMIT 1),$1,'manual',$2,'CAD',$3,jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1),NULL) AS id)
                 SELECT id::text AS n FROM e`,
        [
          COMPANY,
          JSON.stringify({ civil: '2026-01-05' }),
          JSON.stringify([
            {
              accountId: of('6000'),
              side: 'D',
              amount: minor,
              costObject: {
                dimensionId: 'costObject',
                entityId: `northstar.app:entity.${JOB}`,
                recordId: job,
              },
            },
            { accountId: of('4000'), side: 'C', amount: minor },
          ]),
        ],
      );
      return (
        await db.query<{ n: number }>(
          'SELECT entry_number::int AS n FROM platform.ledger_entries WHERE entry_id=$1',
          [entry.rows[0]!.n],
        )
      ).rows[0]!.n;
    });
  /** "Take cost out of stock" on that bill: what it added, off again. */
  const offStock = (bill: string) =>
    scoped(async (db, release) => {
      const { rows } = await db.query<{ id: string }>(
        'SELECT addition_id AS id FROM platform.stock_cost_additions WHERE source_record_id=$1 AND undoes IS NULL AND north_star_internal.stock_cost_standing(company_id,addition_id)',
        [bill],
      );
      const of = [COMPANY, entity(OUTSIDE), bill, rows[0]!.id];
      const { plan } = (
        await db.query<{ plan: { digest: string } }>(
          'SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4) AS plan',
          of,
        )
      ).rows[0]!;
      await db.query(
        'SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)',
        [release, 'test:operation.undo', ...of, plan.digest, randomUUID()],
      );
    });
  /** The outside bill, issued; its ID. */
  const outsideBill = async (
    job: string | null,
    amount: string,
    currency = 'CAD',
  ) => {
    const id = await b.drafted(
      OUTSIDE,
      { item: 'Outside work' },
      job ? { job } : {},
      amount,
      currency,
    );
    await w.posted(`${ns}operation.${OUTSIDE}_action_issue`, id);
    return id;
  };
  /** That bill, void: the exact mirror of its entry, as its page writes it. */
  const voidBill = (id: string) =>
    scoped(async (db, release) => {
      const { rows } = await db.query<{ entry: string; day: string }>(
        "SELECT entry_id AS entry,accounting_date::text AS day FROM platform.ledger_entries WHERE record_id=$1 AND reason_code='openItem.issue'",
        [id],
      );
      await db.query(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',NULL,$4,$5)`,
        [
          release,
          COMPANY,
          JSON.stringify({ civil: rows[0]!.day }),
          JSON.stringify({
            sourceTypeId: entity(OUTSIDE),
            recordId: id,
            sourceHeaderRevision: 9,
            sourceLineSetVersion: 1,
            ruleId: 'test:bill',
            ruleVersion: 1,
            reasonCode: 'openItem.void',
          }),
          rows[0]!.entry,
        ],
      );
    });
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
    pressFinish: (job: string) => pressed(JOB, job, FINISHED),
    pressUndo: (finish: string) => pressed(FINISHED, finish, UNDONE),
    review,
    undone,
    outside,
    outsideBill,
    voidBill,
    instant,
    putBack,
    addToStock,
    offStock,
    journalOn,
    scoped,
    held,
    reconciled,
    putIn: (id: string) => w.posted(IDS.finish, id),
    takeOut: (id: string) => w.posted(IDS.undoFinish, id),
    operation: (local: string) => `${ns}operation.${local}`,
  };
}
export type FinishWorld = Awaited<ReturnType<typeof finishWorld>>;
