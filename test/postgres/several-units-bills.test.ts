// postgres-suite: postgres-499 (estimate 900 s)
/**
 * SEVERAL-UNITS-1, slices 2a and 2b on PostgreSQL: one press for an order with
 * several units, through the product alone. What is left out is named, a line
 * that goes takes its charge with it, and the customer stays once a unit is
 * billed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { requireCollectedUnchanged } from '../../packages/postgres-provider/src/docgen-invoiced-guard.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

import { COMPANY } from '../agent/agent-world.js';
import { put } from '../helpers/hire-corrections.js';
import { wall } from '../helpers/proof-hire-price.js';
import { relation } from '../helpers/proof-names.js';
import { HOUR, withProofWorld } from '../helpers/proof-world.js';
import {
  AHEAD_STEPS,
  INVOICE,
  openOrders,
  OPEN_STEPS,
  ORDER,
  UNIT,
} from '../helpers/several-units.js';
import { unitAhead } from '../helpers/several-units-ahead.js';
import { unitRun } from '../helpers/several-units-run.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NINE = '2027-06-01T09:00';

test('one order, one bill', { timeout: 1_200_000 }, async (t) => {
  await withProofWorld('several-units-bills', OPEN_STEPS, async (w) => {
    const s = await openOrders(w);
    const { alder, ordered, cents, invoicesOf, generate } = s;
    await w.clock('2027-05-31T09:00');
    const first = await ordered(
      [NINE, '2027-06-04T09:00'],
      [NINE, '2027-06-06T09:00'],
      ['2027-06-20T09:00', '2027-06-25T09:00'],
    );
    const [a, b, c] = first.units as [
      (typeof first.units)[0],
      (typeof first.units)[0],
      (typeof first.units)[0],
    ];
    await s.prices(a.line);
    await t.test(
      'a hand-over taken back: its line comes off, the others stay',
      async () => {
        // Put right today, by the real clock: stock is not recorded backwards.
        const hour = (n: number) => wall(Date.now() + n * HOUR);
        await w.clock(Date.now() - 2 * HOUR);
        const o = await ordered([hour(-1), hour(240)], [hour(-1), hour(240)]);
        const [x, y] = o.units as [(typeof o.units)[0], (typeof o.units)[0]];
        await w.clock(Date.now());
        await x.out();
        await w.clock(Date.now());
        await y.out();
        await w.clock(Date.now());
        await x.back();
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(
          [await cents(x.line), await cents(y.line)],
          [['9000'], []],
        );
        await w.clock(Date.now());
        const url = w.urlOf(UNIT, x.line);
        // The return first, then the hand-over itself.
        for (const what of ['return', 'hand-over']) {
          const taken = await put(
            {
              post: async (values: Record<string, string>) => {
                const answer = await fetch(url, {
                  method: 'POST',
                  redirect: 'manual',
                  headers: {
                    cookie: 'northstar-demo-actor=manager',
                    origin: url.origin,
                  },
                  body: new URLSearchParams(values),
                });
                return { status: answer.status, html: await answer.text() };
              },
            } as never,
            'never',
            undefined,
            `${UNIT}_pump`,
          );
          assert.match(await taken.press(), /data-task-result|: done/u, what);
          await w.clock(Date.now());
        }
        await w.clock(Date.now());
        await y.back();
        assert.equal(await generate(o.id), 'succeeded');
        assert.deepEqual(await cents(x.line), []);
        assert.equal((await cents(y.line)).length, 1);
        assert.match(
          await s.preview(o.id),
          /Left out: Unit 1.*never handed over/u,
        );
        const [invoice] = await invoicesOf(y.line);
        assert.equal(
          await w.issue(
            INVOICE,
            invoice!,
            new Date().toISOString().slice(0, 10),
          ),
          'succeeded',
        );
      },
    );

    await t.test(
      'a unit not handed over is named, and holds up nobody',
      async () => {
        await w.clock(NINE);
        await a.out();
        await b.out();
        await w.clock('2027-06-04T09:00');
        await a.back();
        const shown = await s.preview(first.id);
        assert.match(shown, /Total CAD 270\.00/u);
        assert.match(shown, /Left out: Unit 3\. It is not handed over yet\./u);
        assert.match(shown, /Unit 1, M-11 \| Unit rate \| 2027-06-01/u);
        assert.equal(await generate(first.id), 'succeeded');
        assert.deepEqual(
          [await cents(a.line), await cents(b.line), await cents(c.line)],
          [['27000'], [], []],
        );
        const [invoice] = await invoicesOf(a.line);
        assert.deepEqual(await s.said(invoice!), [
          'Unit 1, M-11, 1 to 4 June 2027. 3 days, counted from the hand-over on 1 Jun, 09:00: 3 x daily rate 90.00. = 270.00',
        ]);
      },
    );
    await t.test('the order shows one sum, each line its own', async () => {
      await w.clock('2027-06-06T09:00');
      await b.back();
      const whole = await s.soFar(ORDER, first.id);
      assert.ok(whole.status === 'charge', JSON.stringify(whole));
      assert.deepEqual(
        [whole.total, whole.billed, whole.unbilled],
        ['720.00', '270.00', '450.00'],
      );
      assert.match(String(whole.waits), /Left out: Unit 3\./u);
      const line = await s.soFar(UNIT, b.line);
      assert.ok(line.status === 'charge' && line.unbilled === '450.00');
      assert.match(await w.page(ORDER, first.id), /720\.00/u);
      const row = await s.soFar(ORDER, first.id, true);
      assert.ok(row.status === 'charge');
      assert.deepEqual(
        [row.unbilled, row.due?.drafts.map((d) => d.cents)],
        ['450.00', ['27000']],
      );
    });
    await t.test('a removed line takes its charge with it', async () => {
      assert.equal(await generate(first.id), 'succeeded');
      const [invoice, ...more] = await invoicesOf(a.line, b.line);
      assert.equal(more.length, 0);
      const words = await w.app.runtime.entry.run(MANAGER, (view) =>
        w.app.runtime.chargesSoFar.removalWords(view, {
          entityId: `northstar.app:entity.${UNIT}`,
          recordId: a.line,
          company: COMPANY,
        }),
      );
      assert.match(String(words), /CAD 270\.00\. That charge is taken off/u);
      assert.equal(await a.remove(), 'succeeded');
      assert.deepEqual(await cents(b.line), ['45000']);
      assert.equal((await s.said(invoice!)).length, 1);
      assert.equal(await w.issue(INVOICE, invoice!, '2027-06-06'), 'succeeded');
    });
    await t.test('one on an issued invoice stays', async () => {
      assert.match(
        await b.remove(),
        /This line cannot be archived: it is on issued order invoice OI-/u,
      );
    });
    await t.test('the customer stays once a unit is billed', async () => {
      // Customize gives nobody a button for it; the writer that sets a link
      // asks this same check.
      const { host, port, database } = w.pool.options;
      const runtime = new pg.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
      } as pg.PoolConfig);
      const to = (id: string) =>
        w.app.runtime.entry.run(MANAGER, async (view) => {
          const storage = await storageOf(runtime, view);
          const { surface, operation, query } = view.projections;
          return withTrustedRequestTransaction(
            runtime,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              withModuleRuntimeRole(client, () =>
                requireCollectedUnchanged(
                  client,
                  storage,
                  {
                    surface: surface.payload,
                    operation: operation.payload,
                    query: query.payload,
                  },
                  {
                    effectKind: 'setRelationEffect',
                    entityId: `northstar.app:entity.${ORDER}`,
                    recordId: id,
                    company: () => Promise.resolve(COMPANY),
                    columns: () => ({}),
                    relations: {},
                    linkSet: relation(`${ORDER}_customer`),
                    stage: undefined,
                    label: () => 'Customer',
                    mayOpen: () => Promise.resolve(false),
                  },
                  (_code, message) => new Error(message),
                ),
              ),
          );
        });
      await assert.rejects(
        to(first.id),
        /“Customer” cannot change: a part of this record is billed to this customer already\. Make a new record/u,
      );
      const other = await s.order(alder, 'Not billed yet');
      await to(other.id);
      await runtime.end();
    });
    await t.test('many hands and many days', (own) => unitRun(own, w, s));
  });
});

test(
  'time billed ahead: one unit back early gets its own days back',
  { timeout: 900_000 },
  () => withProofWorld('several-units-ahead', AHEAD_STEPS, unitAhead),
);
