// postgres-suite: postgres-269 (estimate 120 s)
/**
 * STEPS-1, review round 1 (5), on PostgreSQL: a list and an engine's own
 * button, two lists, and a review beside a button never wait for each other
 * in a ring. Each round is pressed at the same moment on connections of its
 * own; the database's own count of deadlocks says whether there was one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { edge } from '../helpers/step-edges-fixture.js';
import { stepEdgesWorld } from '../helpers/step-edges-world.js';

let opened: ReturnType<typeof open> | undefined;
async function open() {
  const w = await stepEdgesWorld('step-edges-locks');
  const deadlocks = async () => {
    // A finished session hands its counts over; ask until they stand still.
    await w.admin.query('SELECT pg_stat_clear_snapshot()');
    return w.count(
      'SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()',
    );
  };
  const table = async (recordId: string) => {
    const { rows } = await w.admin.query<{ name: string }>(
      "SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'",
    );
    for (const { name } of rows)
      if (
        await w.count(
          `SELECT count(*) AS n FROM north_star_module."${name}" WHERE record_id::text=$1`,
          [recordId],
        )
      )
        return `north_star_module."${name}"`;
    throw new Error('the record was not found');
  };
  /** The button “Bill work order”, as its own press. */
  const button = async (orderId: string) => {
    try {
      await w.press('work_order', 'invoice_generate', orderId);
      return 'done';
    } catch (error) {
      return (error as Error).message;
    }
  };
  return { ...w, deadlocks, table, button };
}
const world = () => (opened ??= open());

test('K1: a list takes the engine’s key first and the record second, as the engine’s own button does', async () => {
  const w = await world();
  const order = await w.order('K1', await w.job('J-K1'));
  const prepared = await w.review('work_order', 'finish', order.id);
  // Another person holds the order's row: the list waits for it. Whoever
  // presses the button now must already wait for the list, not hold the key.
  const other = await w.admin.connect();
  try {
    const orders = await w.table(order.id);
    await other.query('BEGIN');
    await other.query(`SELECT 1 FROM ${orders} WHERE record_id=$1 FOR UPDATE`, [
      order.id,
    ]);
    const listed = w.confirm('work_order', 'finish', prepared);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const waiting = w.button(order.id);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const { rows } = await w.admin.query<{ kind: string }>(
      `SELECT l.locktype AS kind FROM pg_locks l JOIN pg_stat_activity a USING (pid)
        WHERE NOT l.granted AND a.datname=current_database() ORDER BY 1`,
    );
    await other.query('ROLLBACK');
    const [{ outcome }] = [await listed];
    await waiting;
    assert.deepEqual(
      rows.map(({ kind }) => kind),
      ['advisory', 'transactionid'],
      'the button took the key that the list still needs',
    );
    assert.equal(outcome, 'done');
  } finally {
    await other.query('ROLLBACK').catch(() => undefined);
    other.release();
  }
  assert.equal(await w.billed(order.lines), 1);
});

test('K2: the button against the list, and against its review, round after round: no deadlock, one bill', async () => {
  const w = await world();
  const before = await w.deadlocks();
  for (let round = 0; round < 12; round += 1) {
    const order = await w.order(`K2-${String(round)}`, await w.job('J-K2'));
    const prepared = await w.review('work_order', 'finish', order.id);
    const [listed, , reviewed] = await Promise.all([
      w.confirm('work_order', 'finish', prepared),
      w.button(order.id),
      w
        .review('work_order', 'finish', order.id)
        .then(() => 'read')
        .catch((error: Error) => error.message),
    ]);
    assert.doesNotMatch(
      `${listed.outcome} ${reviewed}`,
      /deadlock|40P01/iu,
      'a database word reached the page',
    );
    assert.equal(await w.billed(order.lines), 1, `round ${String(round)}`);
  }
  assert.equal(
    (await w.deadlocks()) - before,
    0,
    'the list and the button waited for each other',
  );
});

test('K3: two lists that make two numbered records in opposite order: no deadlock, both done', async () => {
  const w = await world();
  const party = async (label: string) =>
    (
      await w.world.invoke('party_create', {
        recordId: randomUUID(),
        values: {
          'northstar.app:field.party_name': label,
          'northstar.app:field.party_number': `P-${randomUUID().slice(0, 8)}`,
        },
        relations: {},
      })
    ).readBack!.recordId;
  const [supplier, customer] = [await party('Supply'), await party('Buyer')];
  const request = (label: string) =>
    w.create('request', { name: label, supplier, customer, currency: 'CAD' });
  const before = await w.deadlocks();
  for (let round = 0; round < 8; round += 1) {
    const [a, b] = [await request('K3a'), await request('K3b')];
    const [forward, reverse] = [
      await w.review('request', 'forward', a),
      await w.review('request', 'reverse', b),
    ];
    assert.ok(forward.grant, JSON.stringify(forward.review));
    assert.ok(reverse.grant, JSON.stringify(reverse.review));
    const answers = await Promise.all([
      w.confirm('request', 'forward', forward),
      w.confirm('request', 'reverse', reverse),
    ]);
    assert.deepEqual(
      answers.map(({ outcome }) => outcome),
      ['done', 'done'],
      JSON.stringify(answers),
    );
  }
  // And once with the wait that makes the ring: somebody numbers a sale; the
  // list that raises the sale first waits, then the one that raises it second.
  const [a, b] = [await request('K3c'), await request('K3d')];
  const forward = await w.review('request', 'forward', a);
  const reverse = await w.review('request', 'reverse', b);
  const other = await w.admin.connect();
  try {
    await other.query('BEGIN');
    await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      `${w.tenant}:${w.time.environment}:northstar.app:document_sequence.sales_order`,
    ]);
    const pause = () => new Promise((resolve) => setTimeout(resolve, 900));
    const second = w.confirm('request', 'reverse', reverse);
    await pause();
    const first = w.confirm('request', 'forward', forward);
    await pause();
    await other.query('ROLLBACK');
    assert.deepEqual(
      (await Promise.all([first, second])).map(({ outcome }) => outcome),
      ['done', 'done'],
      'two lists took the number sequences in opposite order',
    );
  } finally {
    await other.query('ROLLBACK').catch(() => undefined);
    other.release();
  }
  assert.equal((await w.deadlocks()) - before, 0);
});

test('K5: Return pressed on the booking while a list returns the same unit: no deadlock, returned once', async () => {
  const w = await world();
  const before = await w.deadlocks();
  for (let round = 0; round < 8; round += 1) {
    const label = `K5-${String(round)}`;
    const { visit, bookingId } = await w.visitOut(label);
    const job = await w.job('J-K5');
    const trip = await w.create('trip', { name: label }, { visit, job });
    assert.equal((await w.doBoth('trip', 'leave', trip)).outcome, 'done');
    const prepared = await w.review('trip', 'end', trip);
    assert.ok(prepared.grant, JSON.stringify(prepared.review));
    const returned = w
      .press('visit', 'rental_return', visit, {
        arguments: { bookingId, bookingRevision: 3 },
      })
      .then(() => 'done')
      .catch((error: Error) => error.message);
    // One press of the two, now one and now the other, is a moment ahead.
    await new Promise((resolve) => setTimeout(resolve, round * 6));
    const [listed, pressed] = await Promise.all([
      w.confirm('trip', 'end', prepared),
      returned,
    ]);
    assert.doesNotMatch(
      `${listed.outcome} ${pressed}`,
      /deadlock|40P01/iu,
      'a database word reached the page',
    );
    assert.equal(await w.booking(bookingId), 'returned');
    if (listed.outcome !== 'done') await w.time.settle();
  }
  assert.equal(
    (await w.deadlocks()) - before,
    0,
    'the list and Return waited for each other',
  );
});

test('K4: how long a review holds its locks', async (t) => {
  const w = await world();
  const order = await w.order('K4', await w.job('J-K4'), ['1', '2', '3']);
  const orders = await w.table(order.id);
  const times: number[] = [];
  for (let round = 0; round < 6; round += 1) {
    const began = performance.now();
    let held = 0;
    let over = false;
    const review = w.review('work_order', 'finish', order.id).then((told) => {
      over = true;
      return told;
    });
    while (!over) {
      const at = performance.now();
      const free = await w.admin
        .query(
          `SELECT 1 FROM ${orders} WHERE record_id=$1 FOR NO KEY UPDATE SKIP LOCKED`,
          [order.id],
        )
        .then(({ rowCount }) => rowCount === 1);
      if (!free) held += performance.now() - at + 2;
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    assert.ok((await review).grant);
    times.push(Math.round(held));
    void began;
  }
  t.diagnostic(`a review held the record for ms: ${times.join(', ')}`);
  assert.ok(edge.entity('job'));
  assert.ok(Math.max(...times) < 5_000, 'a review held its locks too long');
});
