// postgres-suite: postgres-499 (estimate 300 s)
/**
 * SEVERAL-UNITS-1, the six proofs with two connections: the order in which
 * Generate and Issue take their locks for an order of several units. Each
 * proof is the locks themselves, by the product's own functions on the real
 * order, its lines and their bookings; beside each stands the same with the
 * locks taken in the wrong order or left out, which must go wrong.
 *
 * The one order: the order's coverage row, then each unit's (line, then plan);
 * the draft; the order FOR SHARE, then the lines by ID; every booking cursor in
 * ONE call; the agreed-price locks by record, last.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg, { type PoolClient } from 'pg';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { bookingOwnerCursorFence } from '../../packages/postgres-provider/src/booking-owner-usage.js';
import { COMPANY } from '../agent/agent-world.js';
import { relation } from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  ORDER,
  UNIT,
  UNIT_STEPS,
  severalUnits,
} from '../helpers/several-units.js';
import {
  anyoneWaits,
  endWriters,
  endOf,
  holdRecord,
  openWriter,
  untilItWaits,
  type Writer,
} from '../helpers/two-connections.js';

const PLAN = 'Unit rate';
const PRICE = '0'.repeat(64);

test('two writers of one order', { timeout: 900_000 }, async (t) => {
  await withProofWorld('several-units-locks', UNIT_STEPS, async (w) => {
    const s = await severalUnits(w);
    const one = await s.order(await w.party('Alder'));
    const units = [
      await one.unit('2027-06-01T09:00', '2027-06-04T09:00'),
      await one.unit('2027-06-01T09:00', '2027-06-06T09:00'),
    ].sort((x, y) => (x.line < y.line ? -1 : 1));
    const [a, b] = units as [(typeof units)[0], (typeof units)[0]];
    await w.clock('2027-05-31T09:00');
    await one.move('agree');
    for (const [k, unit] of units.entries()) {
      await unit.move('agree');
      await unit.hold(s.pumps[k]!);
      await unit.confirm();
    }
    await w.clock('2027-06-01T09:00');
    await a.out();
    await b.out();
    await w.clock('2027-06-02T09:00');

    // An agreed order takes no more changes, so those are tried on another one.
    const two = await s.order(await w.party('Birch'), 'Draft order');
    const draft = {
      id: two.id,
      lines: [
        (await two.unit('2027-06-01T09:00', '2027-06-04T09:00')).line,
        (await two.unit('2027-06-01T09:00', '2027-06-06T09:00')).line,
      ].sort(),
    };

    const { context, release, fence, usage } = await w.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => {
        const { queries } = view.projections.query.payload as {
          queries: {
            queryId: string;
            sourceEntityId: string;
            readModel?: { binding: string };
          }[];
        };
        return Promise.resolve({
          context: trustedContextForRequestRuntimeView(view),
          release: view.release.releaseId,
          fence: view.pointer.fence,
          usage: queries.find(
            (q) =>
              q.sourceEntityId.endsWith(`entity.${UNIT}`) &&
              q.readModel?.binding.includes('owner_usage'),
          )!.queryId,
        });
      },
    );
    const tableOf = async (id: string) => {
      const { rows } = await w.pool.query<{ name: string }>(
        `SELECT table_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`,
      );
      for (const { name } of rows)
        if (
          (
            await w.pool.query(
              `SELECT FROM north_star_module."${name}" WHERE record_id=$1`,
              [id],
            )
          ).rowCount
        )
          return name;
      throw new Error('no table holds the record');
    };
    const tables = {
      order: await tableOf(one.id),
      unit: await tableOf(a.line),
    };
    const { host, port, database } = w.pool.options;
    const runtime = new pg.Pool({
      host,
      port,
      database,
      user: 'north_star_runtime',
      max: 6,
    } as pg.PoolConfig);
    // What a draft is, for these proofs: a row under the order's lock.
    await w.pool.query(
      `CREATE TABLE public.proof_drafts(draft uuid, line uuid, cents integer, released boolean NOT NULL DEFAULT false);
       GRANT SELECT,INSERT,UPDATE ON public.proof_drafts TO north_star_runtime`,
    );
    const writer = () => openWriter(runtime, w.pool, context);
    const cover = (c: PoolClient, type: string, id: string) =>
      c.query('SELECT * FROM platform.billing_coverage_lock($1,$2,$3,$4)', [
        COMPANY,
        `northstar.app:entity.${type}`,
        id,
        PLAN,
      ]);
    const agreed = (c: PoolClient, line: string) =>
      c.query('SELECT platform.billing_agreed_stands($1,$2,$3)', [
        line,
        PRICE,
        '',
      ]);
    const cursors = async (c: PoolClient, lines: readonly string[]) =>
      (
        await bookingOwnerCursorFence(
          c,
          release,
          fence,
          lines.map((recordId) => ({ queryId: usage, recordId })),
        )
      ).owners.map((o) => o.cursor);
    t.afterEach(endWriters);
    const both = [a.line, b.line];
    /** The locks Generate takes before it reads anything. */
    const agreedOrder = { id: one.id, lines: both };
    const begins = async (g: Writer, of = agreedOrder) => {
      await g.step((c) => cover(c, ORDER, of.id));
      for (const line of of.lines) await g.step((c) => cover(c, UNIT, line));
    };
    const holdsRecords = async (g: Writer, ids = [one.id, ...both]) => {
      const revisions: (number | undefined)[] = [];
      for (const id of ids)
        revisions.push(
          await g.step((c) =>
            holdRecord(
              c,
              [one.id, draft.id].includes(id) ? tables.order : tables.unit,
              id,
            ),
          ),
        );
      return revisions;
    };
    const draftsOf = async () =>
      (
        await w.pool.query<{ drafts: number; lines: number; cents: number }>(
          'SELECT count(DISTINCT draft)::int AS drafts, count(*)::int AS lines, sum(cents)::int AS cents FROM public.proof_drafts',
        )
      ).rows[0]!;
    /** Drafts what is not drafted yet onto the draft that stands. */
    const drafts = (g: Writer, lines: readonly string[]) =>
      g.step(async (c) => {
        const { rows } = await c.query<{ draft: string; line: string }>(
          'SELECT draft, line FROM public.proof_drafts',
        );
        const draft = rows[0]?.draft ?? randomUUID();
        for (const line of lines.filter((l) => !rows.some((r) => r.line === l)))
          await c.query('INSERT INTO public.proof_drafts VALUES ($1,$2,$3)', [
            draft,
            line,
            line === a.line ? 27000 : 45000,
          ]);
      });

    await t.test('1. two Generates make one draft of 720.00', async () => {
      const [g, h] = [await writer(), await writer()];
      await begins(g);
      const second = begins(h);
      await untilItWaits(h.waits, second);
      await drafts(g, both);
      await g.commit();
      await second;
      await drafts(h, both);
      await h.commit();
      assert.deepEqual(await draftsOf(), { drafts: 1, lines: 2, cents: 72000 });
    });
    await t.test('1. without the order’s row: two drafts', async () => {
      await w.pool.query('TRUNCATE public.proof_drafts');
      const [g, h] = [await writer(), await writer()];
      await g.step((c) => cover(c, UNIT, a.line));
      await h.step((c) => cover(c, UNIT, b.line));
      await drafts(g, [a.line]);
      await drafts(h, [b.line]);
      await g.commit();
      await h.commit();
      assert.equal((await draftsOf()).drafts, 2);
    });

    await t.test('2. two Issues of drafts that share both units', async () => {
      const [g, h] = [await writer(), await writer()];
      await holdsRecords(g);
      await holdsRecords(h);
      await g.step((c) => cursors(c, both));
      const second = h.step(async (c) => {
        // The other draft holds its lines the other way round.
        await cursors(c, [...both].reverse());
        for (const line of both) await agreed(c, line);
      });
      await untilItWaits(h.waits, second);
      for (const line of both) await g.step((c) => agreed(c, line));
      await g.commit();
      assert.equal(await endOf(second), 'done');
      await h.commit();
    });
    await t.test('2. one unit at a time: they stop each other', async () => {
      const [g, h] = [await writer(), await writer()];
      await g.step((c) => cursors(c, [a.line]));
      await h.step((c) => cursors(c, [b.line]));
      const first = g.step((c) => cursors(c, [b.line]));
      await untilItWaits(g.waits, first);
      const second = h.step((c) => cursors(c, [a.line]));
      assert.deepEqual(
        [await endOf(first), await endOf(second)].filter((e) => e === '40P01'),
        ['40P01'],
      );
      await g.undo();
      await h.undo();
    });
    await t.test('2. a price lock between two cursors: the same', async () => {
      const [g, h] = [await writer(), await writer()];
      await g.step((c) => cursors(c, [a.line]));
      await h.step((c) => agreed(c, a.line));
      const first = g.step((c) => agreed(c, a.line));
      await untilItWaits(g.waits, first);
      const second = h.step((c) => cursors(c, [a.line]));
      assert.ok([await endOf(first), await endOf(second)].includes('40P01'));
      await g.undo();
      await h.undo();
    });

    await t.test(
      '3. Issue of one period beside the run of the next',
      async () => {
        const [run, issue] = [await writer(), await writer()];
        await begins(run);
        await holdsRecords(issue);
        await issue.step((c) => cursors(c, both));
        await holdsRecords(run);
        const next = run.step(async (c) => {
          await cursors(c, both);
          for (const line of both) await agreed(c, line);
        });
        await untilItWaits(run.waits, next);
        for (const line of both) await issue.step((c) => agreed(c, line));
        await issue.commit();
        assert.equal(await endOf(next), 'done');
        await run.commit();
      },
    );

    const waits = anyoneWaits(w.pool);
    await t.test(
      '4. a return waits for Generate, which has the old use',
      async () => {
        const g = await writer();
        await begins(g);
        const read = await g.step((c) => cursors(c, both));
        await holdsRecords(g);
        await w.clock('2027-06-04T09:00');
        const back = b.back();
        await untilItWaits(waits, back);
        assert.deepEqual(await g.step((c) => cursors(c, both)), read);
        await g.commit();
        assert.equal(await endOf(back), 'done');
        const after = await writer();
        assert.notDeepEqual(await after.step((c) => cursors(c, both)), read);
        await after.commit();
      },
    );
    await t.test(
      '4. Generate waits for an exchange and sees the new use',
      async () => {
        const g = await writer();
        const read = await g.step((c) => cursors(c, both));
        await g.commit();
        // The exchange holds its line and stops at the cursor of its booking.
        const third = await writer();
        await third.step((c) => cursors(c, [a.line]));
        const exchange = a.exchange(s.pumps[2]!);
        await untilItWaits(waits, exchange);
        const h = await writer();
        await begins(h);
        const bill = (async () => {
          await holdsRecords(h);
          return h.step((c) => cursors(c, both));
        })();
        await untilItWaits(h.waits, bill);
        await third.commit();
        assert.deepEqual(
          [await endOf(exchange), await endOf(bill)],
          ['done', 'done'],
        );
        // Whoever came first, the cursor tells it: the old use whole or the new.
        const seen = await bill;
        await h.commit();
        const now = await writer();
        const end = await now.step((c) => cursors(c, both));
        await now.commit();
        assert.notDeepEqual(end, read, 'the exchange moved no cursor');
        assert.ok(
          [read, end].some((x) => JSON.stringify(x) === JSON.stringify(seen)),
        );
      },
    );

    await t.test(
      '5. an edit of the order waits; a line is held as read',
      async () => {
        const g = await writer();
        await begins(g, draft);
        const read = await holdsRecords(g, [draft.id, ...draft.lines]);
        const edits = [
          w.edit(ORDER, draft.id, { name: 'Order, renamed' }),
          w.edit(UNIT, draft.lines[0]!, { what: 'Unit 1, renamed' }),
        ];
        for (const edit of edits) await untilItWaits(waits, edit);
        assert.deepEqual(
          await holdsRecords(g, [draft.id, ...draft.lines]),
          read,
        );
        await g.commit();
        for (const edit of edits) assert.equal(await endOf(edit), 'done');
        const after = await writer();
        const now = await holdsRecords(after, [draft.id, ...draft.lines]);
        await after.commit();
        assert.ok(now[0]! > read[0]! && now[1]! > read[1]!, 'nothing moved');
      },
    );
    await t.test(
      '5. a line added meanwhile is left for the next press',
      async () => {
        const g = await writer();
        await begins(g, draft);
        await holdsRecords(g, [draft.id, ...draft.lines]);
        const added = randomUUID();
        const adding = w.press(`${UNIT}_create`, {
          recordId: added,
          legalEntityId: COMPANY,
          values: {
            'northstar.app:field.custom_orders_lines_line_number': '3',
            'northstar.app:field.custom_orders_lines_what': 'Unit 3',
            'northstar.app:field.custom_orders_lines_starts_at': {
              schemaVersion: 'northstar.date-time-value/v1',
              civil: '2027-06-01T09:00',
              zone: 'America/Edmonton',
            },
            'northstar.app:field.custom_orders_lines_ends_at': {
              schemaVersion: 'northstar.date-time-value/v1',
              civil: '2027-06-02T09:00',
              zone: 'America/Edmonton',
            },
          },
          relations: { [relation(`${UNIT}_parent`)]: draft.id },
        });
        // It may be added at once or after: either way nobody is stopped.
        await Promise.race([adding, new Promise((r) => setTimeout(r, 1500))]);
        await g.step((c) => cursors(c, draft.lines));
        await g.commit();
        assert.equal(await endOf(adding), 'done');
        // The same line, taken off while a Generate holds the order's lines.
        const h = await writer();
        await begins(h, draft);
        await holdsRecords(h, [draft.id, added]);
        const gone = (async () =>
          w.press(`${UNIT}_archive`, await w.onRecord(UNIT, added)))();
        await untilItWaits(waits, gone);
        await h.commit();
        assert.equal(await endOf(gone), 'done');
        const after = await writer();
        assert.equal(
          await after.step((c) => holdRecord(c, tables.unit, added)),
          undefined,
        );
        await after.commit();
      },
    );
    await t.test(
      '5. copying lines in: the order is held first by both',
      async () => {
        const [copy, g] = [await writer(), await writer()];
        await begins(g);
        await copy.step((c) =>
          holdRecord(c, tables.order, one.id, 'FOR UPDATE'),
        );
        const sources = holdsRecords(g);
        await untilItWaits(g.waits, sources);
        await copy.step((c) =>
          holdRecord(c, tables.unit, a.line, 'FOR UPDATE'),
        );
        await copy.commit();
        assert.equal(await endOf(sources), 'done');
        await g.commit();
      },
    );
    await t.test(
      '5. a line before its order: they stop each other',
      async () => {
        const [copy, g] = [await writer(), await writer()];
        await copy.step((c) =>
          holdRecord(c, tables.order, one.id, 'FOR UPDATE'),
        );
        const wrong = holdsRecords(g, [a.line, one.id]);
        await untilItWaits(g.waits, wrong);
        const lines = copy.step((c) =>
          holdRecord(c, tables.unit, a.line, 'FOR UPDATE'),
        );
        assert.ok([await endOf(wrong), await endOf(lines)].includes('40P01'));
        await copy.undo();
        await g.undo();
      },
    );

    await t.test('6. Void is seen whole when all is read at once', async () => {
      await w.pool.query('TRUNCATE public.proof_drafts');
      const first = await writer();
      await drafts(first, both);
      await first.commit();
      const read = (c: PoolClient, lines: readonly string[]) =>
        c.query<{ released: boolean }>(
          'SELECT released FROM public.proof_drafts WHERE line=ANY($1::uuid[]) ORDER BY line',
          [lines],
        );
      const voids = async () => {
        const v = await writer();
        await v.step((c) =>
          c.query('UPDATE public.proof_drafts SET released=NOT released'),
        );
        await v.commit();
      };
      const g = await writer();
      await begins(g);
      const whole = (await g.step((c) => read(c, both))).rows;
      await voids();
      assert.equal(new Set(whole.map((r) => r.released)).size, 1);
      // The control: each unit read by itself has half of the Void.
      const [one_] = (await g.step((c) => read(c, [a.line]))).rows;
      await voids();
      const [two] = (await g.step((c) => read(c, [b.line]))).rows;
      assert.notEqual(one_!.released, two!.released);
      await g.commit();
    });
    await t.test('6. a price agreed on a unit waits for Generate', async () => {
      const [g, price] = [await writer(), await writer()];
      await begins(g);
      const publish = price.step(async (c) => {
        // As `billing_publish`: the holder, its coverage row, then the price.
        await holdRecord(c, tables.unit, a.line);
        await cover(c, UNIT, a.line);
        await agreed(c, a.line);
      });
      await untilItWaits(price.waits, publish);
      await holdsRecords(g);
      await g.step((c) => cursors(c, both));
      for (const line of both) await g.step((c) => agreed(c, line));
      await g.commit();
      assert.equal(await endOf(publish), 'done');
      await price.commit();
    });
    await t.test(
      '6. the price before the coverage row: they stop each other',
      async () => {
        const [g, price] = [await writer(), await writer()];
        await begins(g);
        await price.step((c) => agreed(c, a.line));
        const last = g.step((c) => agreed(c, a.line));
        await untilItWaits(g.waits, last);
        const wrong = price.step((c) => cover(c, UNIT, a.line));
        assert.ok([await endOf(last), await endOf(wrong)].includes('40P01'));
        await g.undo();
        await price.undo();
      },
    );
    await runtime.end();
  });
});
