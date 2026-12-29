// postgres-suite: postgres-372 (estimate 160 s)
/**
 * DAILY-STEP: what becomes of a record when the machinery fails INSIDE the
 * application's own operation gateway. The database itself makes each fault, in the
 * record's write or at its COMMIT, for the run's requests only. An unknown outcome is
 * never called a refusal: the item stays claimed, and the next attempt looks for the
 * receipt before it does anything.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { PostgresStandingAuthorities } from '../../packages/postgres-provider/src/standing-authority.js';
import type { DailyAct } from '../../packages/runtime/src/daily-work.js';
import { operationFaultOf } from '../../packages/runtime/src/operation-fault.js';
import { f } from '../agent/arrange.js';
import {
  NOTE,
  withDailyRunWorld,
  type DailyRunWorld,
} from '../helpers/daily-step-run.js';

let world: Promise<DailyRunWorld>;
let finish: () => void = () => undefined;
let finished: Promise<unknown> = Promise.resolve();
before(() => {
  world = new Promise((resolve, reject) => {
    finished = withDailyRunWorld('daily-step-faults', 8, async (w) => {
      await installFaults(w);
      resolve(w);
      await new Promise<void>((done) => {
        finish = done;
      });
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

/**
 * `public.daily_fault` names the fault the run's next write meets: an SQLSTATE to
 * raise, its connection ended before COMMIT or in it, or a finished commit whose answer
 * never leaves the server (it waits for a standby that does not exist, and its
 * connection is ended there: PostgreSQL has then committed).
 */
async function installFaults({ admin, orders }: DailyRunWorld) {
  await admin.query(`CREATE TABLE public.daily_fault (mode text NOT NULL, place text NOT NULL);
    CREATE FUNCTION public.daily_fault() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$
    DECLARE wanted text; BEGIN
      SELECT mode INTO wanted FROM public.daily_fault WHERE place = TG_ARGV[0];
      IF wanted IS NULL OR coalesce(current_setting('north_star.standing_work', true), '') NOT LIKE 'item:%' THEN RETURN NEW; END IF;
      IF wanted = 'ended' THEN PERFORM pg_terminate_backend(pg_backend_pid()); PERFORM pg_sleep(5);
      ELSIF wanted = 'answer' THEN PERFORM set_config('synchronous_commit', 'on', true);
      ELSE RAISE EXCEPTION 'private words of the record' USING ERRCODE = wanted; END IF;
      RETURN NEW; END $$;
    DO $$ DECLARE name text; held boolean; hung integer := 0; BEGIN
      -- Storage names are hashes: the orders' table is the one that holds this order.
      FOR name IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='north_star_module' AND c.relkind='r' LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I x WHERE x::text LIKE %L)', name, '%${orders[0]!}%') INTO held;
        IF held THEN hung := hung + 1;
          EXECUTE format('CREATE TRIGGER daily_fault_record BEFORE UPDATE ON north_star_module.%I FOR EACH ROW EXECUTE FUNCTION public.daily_fault(''record'')', name); END IF; END LOOP;
      IF hung <> 1 THEN RAISE EXCEPTION 'the orders are held in % tables', hung; END IF; END $$;
    CREATE TRIGGER daily_fault_receipt BEFORE INSERT ON platform.semantic_operation_receipts FOR EACH ROW EXECUTE FUNCTION public.daily_fault('receipt');
    CREATE CONSTRAINT TRIGGER daily_fault_commit AFTER INSERT ON platform.semantic_operation_receipts
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.daily_fault('commit');`);
  await admin.query("ALTER SYSTEM SET synchronous_commit = 'local'");
  await admin.query("ALTER SYSTEM SET synchronous_standby_names = 'nobody'");
  await admin.query('SELECT pg_reload_conf()');
}

/** One item is carried out while the fault stands; what the gateway said is kept. */
async function meets(
  w: DailyRunWorld,
  mode: string,
  place: string,
  then: () => Promise<unknown> = async () => undefined,
) {
  await w.admin.query('INSERT INTO public.daily_fault VALUES ($1,$2)', [
    mode,
    place,
  ]);
  const ender = setInterval(() => {
    void w.admin
      .query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE wait_event='SyncRep'",
      )
      .catch(() => undefined);
  }, 100);
  const said: unknown[] = [];
  const act: DailyAct = async (view, request) => {
    try {
      return await w.act(view, request);
    } catch (error) {
      said.push(error);
      await then();
      throw error;
    }
  };
  const report = await w.drain(act, 1).catch((error: unknown) => {
    assert.ok(error instanceof AggregateError);
    return null;
  });
  clearInterval(ender);
  await w.admin.query('DELETE FROM public.daily_fault');
  assert.equal(said.length, 1, 'the gateway was asked once');
  return { report, error: said[0] as Error & { code?: string } };
}
const expire = (w: DailyRunWorld) =>
  w.admin.query(
    "UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'",
  );
const itemOf = async (w: DailyRunWorld, record: string) =>
  (
    await w.admin.query<{
      state: string;
      reason: string | null;
      attempts: number;
      result: { invocationId?: string; recordId?: string } | null;
    }>(
      'SELECT state, reason, attempts, result FROM platform.daily_items WHERE record_id=$1 ORDER BY listed_at DESC LIMIT 1',
      [record],
    )
  ).rows[0]!;
/** The records still to do, in the order they are done. */
const waiting = async (w: DailyRunWorld) =>
  (
    await w.admin.query<{ record: string }>(
      "SELECT record_id AS record FROM platform.daily_items WHERE state='waiting' ORDER BY occurrence_key, record_id",
    )
  ).rows.map(({ record }) => record);
const DAYS = ['2027-05-03', '2027-05-04', '2027-05-05', '2027-05-06'];
let day = 0;
/** A new schedule lists every order again, for a new cause, once nothing is left over. */
async function listAfresh(w: DailyRunWorld) {
  await w.drain();
  w.cause.text = `no note on ${DAYS[day]!}`;
  for (const recordId of w.orders) {
    const order = await w.world.read('purchase_order', recordId);
    if (order.values[f('purchase_order_notes')] === NOTE)
      await w.world.invoke('purchase_order_update', {
        recordId,
        expectedRevision: order.revision,
        patch: { [f('purchase_order_notes')]: 'again' },
      });
  }
  const scheduleId = await w.start(w.ann);
  await w.list(scheduleId, DAYS[day++]!);
  return scheduleId;
}

test('a deadlock, a timeout, a lost connection inside the gateway: tried again, never called refused', async () => {
  const w = await world;
  await listAfresh(w);
  const seen = new Set<string>();
  for (const [mode, place] of [
    ['40P01', 'record'],
    ['55P03', 'receipt'],
    ['57014', 'record'],
    ['40001', 'receipt'],
    ['ended', 'record'],
    ['ended', 'commit'],
  ] as const) {
    const [record] = await waiting(w);
    const before = await w.written();
    const { report, error } = await meets(w, mode, place);
    seen.add(String(error.code));
    const label = `${mode} at the ${place}`;
    assert.equal(
      (await itemOf(w, record!)).state,
      'claimed',
      `${label}: a fault is not an ending`,
    );
    assert.equal(report, null, `${label}: the pass says that something failed`);
    assert.equal(
      operationFaultOf(error),
      place === 'commit' ? 'unknown' : 'passing',
      label,
    );
    assert.equal(await w.written(), before, `${label}: nothing was done`);
    await expire(w);
    assert.equal((await w.drain(w.act, 1)).done, 1, label);
    const item = await itemOf(w, record!);
    assert.deepEqual([item.state, item.attempts], ['done', 2], label);
    assert.equal(await w.written(), before + 1, `${label}: done once`);
  }
  assert.ok(
    seen.has('SEMANTIC_OPERATION_EXECUTION_FAILED') &&
      seen.has('MODULE_PROVIDER_FAILURE'),
    `the faults came through both wrappers: ${[...seen].join()}`,
  );
});

test('a refusal inside the gateway is final, and said once in words', async () => {
  const w = await world;
  await listAfresh(w);
  for (const [mode, place] of [
    ['P0001', 'record'],
    ['23514', 'receipt'],
  ] as const) {
    const [record] = await waiting(w);
    const { report } = await meets(w, mode, place);
    assert.equal(report?.failed, 1, 'a refusal ends the item at once');
    const item = await itemOf(w, record!);
    assert.deepEqual([item.state, item.attempts], ['failed', 1]);
    assert.match(item.reason!, /^The app refused this step \([A-Z0-9_]+\)\.$/u);
  }
});

test('the answer to COMMIT is lost: the receipt is found and nothing is asked again', async () => {
  const w = await world;
  await listAfresh(w);
  const [first, second, third] = await waiting(w);
  const before = await w.written();
  const { error } = await meets(w, 'answer', 'receipt');
  assert.equal(await w.written(), before + 1, 'the write was committed');
  assert.equal(operationFaultOf(error), 'unknown');
  assert.equal(
    (await itemOf(w, first!)).state,
    'claimed',
    'an outcome nobody knows is not an ending',
  );
  await expire(w);
  let asked = 0;
  const count: DailyAct = async (view, request) => {
    asked += 1;
    return w.act(view, request);
  };
  assert.equal((await w.drain(count, 1)).done, 1);
  assert.equal(asked, 0, 'the receipt answers before the gateway is asked');
  const done = await itemOf(w, first!);
  assert.equal(done.state, 'done');
  assert.equal(done.result!.recordId, first);
  const { rows } = await w.admin.query<{ at: string }>(
    'SELECT invocation_id AS at FROM platform.semantic_operation_receipts WHERE invocation_id=$1',
    [done.result!.invocationId],
  );
  assert.equal(rows.length, 1, 'the result is the receipt’s own');

  // Nobody is left to ask again: three attempts are used up.
  await meets(w, 'answer', 'receipt');
  await w.admin.query(
    "UPDATE platform.daily_items SET attempts=3 WHERE state='claimed'",
  );
  await expire(w);
  await w.drain(count, 1);
  assert.deepEqual(
    [(await itemOf(w, second!)).state, (await itemOf(w, second!)).reason],
    ['done', null],
    'the third attempt used up is not a failure when the receipt is there',
  );

  // The owner takes the permission back before the answer is known.
  const authority = w.lastAuthority.id;
  const { report } = await meets(w, 'answer', 'receipt', () =>
    new PostgresStandingAuthorities(w.runtime).end(w.ann.context, authority),
  );
  assert.equal((await itemOf(w, third!)).state, 'done', 'stopped, but done');
  assert.equal(report?.done, 1);
  assert.equal(await w.written(), before + 4);
});

test('one lease is one request: another key or another record is refused by the database', async () => {
  const w = await world;
  await listAfresh(w);
  const [record] = await waiting(w);
  const before = await w.written();
  const codes: unknown[] = [];
  await w.drain(async (view, request) => {
    await w
      .act(view, { ...request, idempotencyKey: randomUUID() })
      .catch((error: unknown) => codes.push(error));
    return { succeeded: false, result: {} };
  }, 1);
  assert.equal(await w.written(), before, 'another key was let through');
  assert.equal(codes.length, 1);
  assert.equal(operationFaultOf(codes[0]), null);
  assert.equal((await itemOf(w, record!)).state, 'failed');
});
