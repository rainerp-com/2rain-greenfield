/**
 * LOST-UNIT-2, step 3: the one order of locks where units of one order are
 * reported lost and taken back beside each other. Another connection holds the
 * one lock a press must wait for, so it is seen to wait by the database, and
 * what it holds while it waits is asked of the database too: no race.
 */
import assert from 'node:assert/strict';

import pg from 'pg';

import { counterpartyLockText } from '../../packages/postgres-provider/src/issue-locks.js';
import { recordDraftKey } from '../../packages/postgres-provider/src/docgen-open-drafts.js';
import { acquireStockIdentityLocks } from '../../packages/postgres-provider/src/stock-serializer.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { deadlocks, lostOfSeveral } from './lost-of-several.js';
import { LOST_OF_SEVERAL, REPORT, UNDO } from './lost-of-several-steps.js';
import { at } from './lost-unit-world.js';
import { entity, withProofWorld, type ProofWorld } from './proof-world.js';
import { INVOICE, ORDER, RULE, UNIT } from './several-units.js';
import type { Step } from './three-in-one-setup.js';
import {
  anyoneWaits,
  endWriters,
  openWriter,
  untilItWaits,
  untilTheyWait,
  type Writer,
} from './two-connections.js';

/** The company of these proofs, and the connections that hold a lock. */
export async function locksOf(w: ProofWorld, stocked?: string) {
  const context = await w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) => Promise.resolve(trustedContextForRequestRuntimeView(view)),
  );
  const { host, port, database } = w.pool.options;
  const runtime = new pg.Pool({
    host,
    port,
    database,
    user: 'north_star_runtime',
    max: 4,
  } as pg.PoolConfig);
  runtime.on('error', () => undefined);
  const s = await lostOfSeveral(w, '', stocked);
  const day = (days: number) => at(days).slice(0, 10);
  const scope = [context.tenantId, context.environmentId] as const;
  const key = (writer: Writer, text: string) =>
    writer.step((c) =>
      c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [text]),
    );
  /** Whether nobody holds the order's row or the line's now. */
  const rowsAreFree = async (order: string, line: string) => {
    for (const id of [order, line]) {
      const { rows } = await w.pool.query<{ name: string }>(
        `SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`,
      );
      for (const { name } of rows)
        await w.pool.query(
          `SELECT FROM north_star_module."${name}" WHERE record_id=$1 FOR UPDATE NOWAIT`,
          [id],
        );
    }
  };
  const writer = () => openWriter(runtime, w.pool, context);
  return {
    s,
    w,
    day,
    scope,
    key,
    rowsAreFree,
    writer,
    end: async () => {
      await endWriters();
      await runtime.end();
    },
  };
}
export type Locks = Awaited<ReturnType<typeof locksOf>>;

const CASES: readonly {
  readonly name: string;
  readonly run: (locks: Locks) => Promise<void>;
}[] = [
  {
    name: 'an undo waits for the stock and for the customer before it holds a row of the order',
    run: async ({ s, w, day, scope, key, rowsAreFree, writer }) => {
      const o = await s.out(at(-5), [at(5), at(5)]);
      const [a] = o.units;
      await w.clock(Date.now());
      await s.report(a!.line, day(-4));
      const undone = await s.review(UNDO, a!.line);
      assert.ok(undone.grant, s.said(undone));
      const holder = await writer();
      await holder.step((c) =>
        acquireStockIdentityLocks(
          c,
          [s.depot, s.outAt].map((locationId) => ({
            tenantId: scope[0],
            environmentId: scope[1],
            legalEntityId: COMPANY,
            itemId: s.item,
            locationId,
          })),
        ),
      );
      const next = await writer();
      await key(
        next,
        counterpartyLockText(
          { tenantId: scope[0], environmentId: scope[1] },
          COMPANY,
          s.customer,
        ),
      );
      const undo = s.confirm(UNDO, undone);
      undo.catch(() => undefined);
      await untilItWaits(anyoneWaits(w.pool), undo);
      await rowsAreFree(o.id, a!.line);
      await holder.commit();
      await untilItWaits(anyoneWaits(w.pool), undo);
      await rowsAreFree(o.id, a!.line);
      await next.commit();
      assert.equal((await undo).outcome, 'succeeded');
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
    },
  },
  {
    name: 'one unit is taken back while another of the same order is reported lost: nobody is ended, each is done once',
    run: async ({ s, w, day, scope, key, writer }) => {
      const o = await s.out(at(-5), [at(5), at(5)]);
      const [a, b] = o.units;
      await w.clock(Date.now());
      await s.report(a!.line, day(-4));
      const undone = await s.review(UNDO, a!.line);
      const reported = await s.review(REPORT, b!.line, s.lostOn(day(-3)));
      assert.ok(undone.grant, s.said(undone));
      assert.ok(reported.grant, s.said(reported));
      const before = await deadlocks(w);
      // The report has the stock and waits for its bill; the undo comes then.
      const holder = await writer();
      await key(
        holder,
        recordDraftKey(scope, COMPANY, entity(ORDER), entity(INVOICE), o.id),
      );
      const report = s.confirm(REPORT, reported);
      report.catch(() => undefined);
      await untilItWaits(anyoneWaits(w.pool), report);
      const undo = s.confirm(UNDO, undone);
      undo.catch(() => undefined);
      await untilTheyWait(w.pool, 2);
      await holder.commit();
      assert.equal((await report).outcome, 'succeeded');
      // What it read changed by then, or it did not: done once, either way.
      await undo.catch(() => s.undo(a!.line));
      assert.equal(await deadlocks(w), before);
      assert.equal(await w.state(UNIT, a!.line), 'agreed');
      assert.equal(await w.state(UNIT, b!.line), 'lost');
      assert.equal(await s.losses(o.id), 1);
      assert.deepEqual(await s.cents(b!.line), ['27000']);
      assert.deepEqual(await s.cents(a!.line), []);
    },
  },
  {
    name: 'a report waits for the charges of the order before it holds a row of it',
    run: async ({ s, w, day, rowsAreFree, writer }) => {
      const o = await s.out(at(-5), [at(5), at(5)]);
      const [a] = o.units;
      await w.clock(Date.now());
      const holder = await writer();
      await holder.step((c) =>
        c.query('SELECT FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
          COMPANY,
          entity(UNIT),
          a!.line,
          RULE,
        ]),
      );
      const review = s.review(REPORT, a!.line, s.lostOn(day(-3)));
      review.catch(() => undefined);
      await untilItWaits(anyoneWaits(w.pool), review);
      await rowsAreFree(o.id, a!.line);
      await holder.commit();
      const reviewed = await review;
      assert.ok(reviewed.grant, s.said(reviewed));
    },
  },
];

/** One world for all of them, opened by the first and closed after the last. */
/** One world for a file: opened by its first case, closed after its last. */
export function locksWorldOf(
  name: string,
  steps: readonly Step[],
  stocked?: string,
) {
  let opened: Promise<Locks> | undefined;
  let finish: () => void = () => undefined;
  let whole: Promise<void> | undefined;
  return {
    open: () =>
      (opened ??= new Promise<Locks>((resolve, reject) => {
        whole = withProofWorld(name, steps, (w) =>
          locksOf(w, stocked).then(async (locks) => {
            resolve(locks);
            await new Promise<void>((done) => (finish = done));
            await locks.end();
          }),
        );
        whole.catch(reject);
      })),
    close: async () => {
      finish();
      await whole;
    },
  };
}
export const locksWorld = locksWorldOf(
  'lost-of-several-locks',
  LOST_OF_SEVERAL,
);
export const LOCK_CASES = CASES.map(({ name, run }) => ({
  name,
  run: async (locks: Locks) => {
    try {
      await run(locks);
    } finally {
      await endWriters();
    }
  },
}));
