// postgres-suite: postgres-370 (estimate 321 s)
/**
 * FACTS-1 on the configured company: a job closes only when every visit that
 * links to it is finished, also when a visit is reopened or added at the same
 * moment, and a purchase order only when its receipts counted everything. What
 * is open is named only to a person who may read it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import pg from 'pg';

import { TIME_SOURCES } from '../../packages/canonical-model/src/index.js';
import { myTime } from '../helpers/my-time.js';
import { readyList } from '../helpers/source-lists.js';
import { edgesRelease, edgesWorld } from '../helpers/booking-edges-world.js';
import { timeWorld } from '../helpers/time-clock-world.js';
import {
  composeFacts,
  FACT_STEPS,
  PURCHASE,
  RECEIPT,
  VISIT,
} from '../helpers/record-facts-setup.js';
import { needsBeside } from '../helpers/needs-beside.js';

// OUTSIDE-1-A2: before each press the page says what it still needs.
needsBeside(['countedInFull', 'linkedHereIn']);

const open = () =>
  edgesWorld(
    'record-facts-linked',
    edgesRelease(
      [],
      undefined,
      undefined,
      composeFacts([
        ...FACT_STEPS,
        {
          name: 'the list of clocked time',
          draft: readyList(TIME_SOURCES.entries),
        },
      ]),
    ),
  );
let opened: ReturnType<typeof open> | undefined;
const shared = () => (opened ??= open());
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
const refused = (fact: string) =>
  `Close is not possible now. ${fact} Nothing was changed.`;
/** A job that is open, with so many planned visits. */
async function jobWith(code: string, visits: number) {
  const w = await shared();
  const { job } = w.TYPES;
  const make = await w.setting(code);
  const record = (await make.job(`Job ${code}`)).recordId;
  await w.move(job, record, 'open');
  const made: string[] = [];
  for (let n = 1; n <= visits; n += 1)
    made.push(
      (
        await w.world.create(
          VISIT,
          { name: `Visit ${code}-${String(n)}` },
          { job: record },
        )
      ).recordId,
    );
  return {
    w,
    make,
    record,
    visits: made,
    close: () => refusal(w.move(job, record, 'close')),
    state: () => w.state(job, record),
  };
}
/** `run` while another connection holds an unfinished change. */
async function during(
  databaseUrl: string,
  sql: string,
  values: readonly unknown[],
  run: () => Promise<void>,
) {
  const other = new pg.Client({ connectionString: databaseUrl });
  await other.connect();
  try {
    await other.query('BEGIN');
    const { rowCount } = await other.query(sql, [...values]);
    assert.equal(rowCount, 1);
    await run();
  } finally {
    await other.query('ROLLBACK');
    await other.end();
  }
}
/** The table one record is stored in; its name says nothing about the type. */
async function tableOf(databaseUrl: string, recordId: string) {
  const admin = new pg.Client({ connectionString: databaseUrl });
  await admin.connect();
  try {
    const { rows } = await admin.query<{ name: string; columns: string }>(
      `SELECT table_name AS name,
              string_agg('"' || column_name || '"', ', ') AS columns
         FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND is_generated = 'NEVER'
        GROUP BY table_name
       HAVING bool_or(column_name = 'record_id')`,
    );
    for (const { name, columns } of rows) {
      const table = `north_star_module."${name}"`;
      const found = await admin.query(
        `SELECT 1 FROM ${table} WHERE record_id = $1`,
        [recordId],
      );
      if (found.rowCount) return { table, columns };
    }
    throw new Error('the record is stored nowhere');
  } finally {
    await admin.end();
  }
}

test('a job with an open visit does not close; it does when every visit is finished', async () => {
  const { w, visits, close, state } = await jobWith('V1', 2);
  await w.move(VISIT, visits[0]!, 'finish');
  const answer = await close();
  assert.equal(
    await state(),
    'open',
    'the job closed while one visit is still open',
  );
  assert.equal(
    answer,
    refused(
      'Visits Visit V1-2 is Planned. Every Visits record that links to Job V1 must be Finished or Cancelled.',
    ),
  );
  await w.move(VISIT, visits[1]!, 'cancel');
  assert.equal(await close(), null);
  assert.equal(await state(), 'closed');
  // Nothing links to this one, and the rule lets it go.
  const plain = await jobWith('V2', 0);
  assert.equal(await plain.close(), null);
});

test('who may not read the visits is told no name, number, stage or type', async () => {
  const { w, close, state, visits } = await jobWith('V3', 2);
  assert.equal(
    await w.without(`${VISIT}_read`, close),
    refused('Job V3 waits for something you cannot see.'),
    'a visit was told to a person who may not read visits',
  );
  assert.equal(await state(), 'open');
  for (const visit of visits) await w.move(VISIT, visit, 'finish');
  assert.equal(await w.without(`${VISIT}_read`, close), null);
});

test('a visit reopened, or added, at the same moment does not slip past the rule', async () => {
  const { w, record, visits, close, state } = await jobWith('V4', 1);
  const visit = visits[0]!;
  await w.move(VISIT, visit, 'finish');
  const url = w.world.databaseUrl;
  const { table, columns } = await tableOf(url, visit);
  const busy =
    /^Something that belongs to Job V4 is being changed by somebody else at this moment\. Nothing was changed\. Try again\.$/u;
  await during(
    url,
    `UPDATE ${table} SET revision = revision WHERE record_id = $1`,
    [visit],
    async () => {
      const answer = await close();
      assert.equal(
        await state(),
        'open',
        'the job closed while its visit was being reopened',
      );
      assert.match(String(answer), busy);
    },
  );
  // A new visit, not committed yet, that nobody else can see.
  await during(
    url,
    `INSERT INTO ${table} (${columns})
     SELECT ${columns} FROM (
       SELECT (jsonb_populate_record(v, jsonb_build_object('record_id', gen_random_uuid()))).*
         FROM ${table} v WHERE record_id = $1) copy`,
    [visit],
    async () => {
      const answer = await close();
      assert.equal(
        await state(),
        'open',
        'the job closed while a visit was being added to it',
      );
      assert.match(String(answer), busy);
    },
  );
  assert.equal(await close(), null);
  assert.equal(await w.state(w.TYPES.job, record), 'closed');
});

test('a warning names the open job, and the unit goes to repair all the same', async () => {
  const w = await shared();
  const { job, unit } = w.TYPES;
  const make = await w.setting('V5');
  const loader = (await make.unit('Loader V5')).recordId;
  const warned = () => w.warnings(unit, loader, 'send_to_repair');
  assert.deepEqual(await warned(), []);
  const record = (await make.job('Job V5', loader)).recordId;
  await w.move(job, record, 'open');
  assert.deepEqual(await warned(), [
    'Jobs Job V5 is Open. Every Jobs record that links to Loader V5 must be Closed.',
  ]);
  assert.deepEqual(await w.without(`${job}_read`, warned), [
    'Loader V5 waits for something you cannot see.',
  ]);
  await w.move(unit, loader, 'send_to_repair');
  assert.equal(await w.state(unit, loader), 'in_repair');
});

test('an order closes only when its receipts counted everything, and what is left is a figure for who may read it', async () => {
  const w = await shared();
  const make = await w.setting('P1');
  const at = { location: make.place };
  const order = (
    await w.world.create(
      PURCHASE,
      { name: 'Order P1', currency: 'CAD' },
      { ...at, supplier: make.customer },
    )
  ).recordId;
  const line = async (number: string, ordered: string) =>
    (
      await w.world.create(
        `${PURCHASE}_lines`,
        {
          line_number: number,
          description: `Goods ${number}`,
          ordered,
          unit: 'EA',
          unit_price: '1',
          amount: ordered,
        },
        { parent: order, product: make.item },
      )
    ).recordId;
  const [first, second] = [await line('1', '5'), await line('2', '3')];
  await w.move(PURCHASE, order, 'open');
  const receive = async (name: string, origin: string, received: string) => {
    const receipt = (
      await w.world.create(
        RECEIPT,
        {
          name,
          currency: 'CAD',
          received_at: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: '2026-06-01T09:00',
          } as never,
        },
        { ...at, purchase_order: order },
      )
    ).recordId;
    await w.world.create(
      `${RECEIPT}_lines`,
      {
        line_number: '1',
        description: name,
        received,
        unit_cost: '1',
        unit: 'EA',
      },
      {
        parent: receipt,
        product: make.item,
        stock_location: make.place,
        origin,
      },
    );
    await w.move(RECEIPT, receipt, 'mark_ready');
    return receipt;
  };
  const close = () => refusal(w.move(PURCHASE, order, 'close'));
  await receive('Delivery 1', first, '5');
  await receive('Delivery 2', second, '1');
  const answer = await close();
  assert.equal(
    await w.state(PURCHASE, order),
    'open',
    'the order closed with goods still to come',
  );
  assert.equal(
    answer,
    refused(
      'Order P1 is not counted in full by Goods receipts: line 2 has 2 EA left.',
    ),
  );
  assert.equal(
    await w.without(`${RECEIPT}_lines_read`, close),
    refused(
      'You may not see everything that decides whether Order P1 is counted in full. Ask somebody who may.',
    ),
    'without the right to read the receipts the order closed, or a figure was told',
  );
  const last = await receive('Delivery 3', second, '2');
  // Taken back, it is open again.
  await w.move(RECEIPT, last, 'reopen');
  assert.equal(
    await close(),
    refused(
      'Order P1 is not counted in full by Goods receipts: line 2 has 2 EA left.',
    ),
  );
  await w.move(RECEIPT, last, 'mark_ready');
  // Not known is never "nothing left": without the reads it still stops.
  assert.match(
    String(await w.without(`${RECEIPT}_read`, close)),
    /You may not see everything/u,
  );
  assert.equal(await close(), null);
  assert.equal(await w.state(PURCHASE, order), 'closed');
});

test('a clock left running on a closed job is said on the job and in the person’s own list', async () => {
  const { w, record, close } = await jobWith('T1', 0);
  const { job } = w.TYPES;
  const t = await timeWorld('record-facts-time', undefined, w.world);
  await t.link(t.ana);
  await t.clockIn(t.ana, job, record);
  const marks = async () =>
    (await t.entries('manager', job, record)).map((entry) => entry.marks);
  assert.deepEqual(await marks(), [[]]);
  // HAS-NOW-1 (batch 263): a job does not close while somebody is clocked in
  // on it; one its person forgot for a day does not hold it back. No clock
  // starts on one that is closed (LOOSE-ENDS-271).
  assert.match(
    String(await close()),
    /while someone is still clocked in on this record/u,
    'the job closed with a running clock',
  );
  await t.clock(new Date(Date.now() + 25 * 3_600_000).toISOString());
  assert.equal(await close(), null);
  await t.clock(null);
  assert.deepEqual(
    (await marks()).flat(),
    ['Still running on a finished record'],
    'a clock runs on a closed job and nothing says so',
  );
  const mine = await t.run('manager', (view) =>
    myTime(w.world.runtime, view, { days: false }),
  );
  assert.deepEqual(
    mine.rows
      .filter((row) => row.recordId === record)
      .flatMap((row) => row.marks),
    ['Still running on a finished record'],
  );
  // The last test: it closes the world with its own connections.
  await t.close();
});
