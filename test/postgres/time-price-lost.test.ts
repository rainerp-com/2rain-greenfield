// postgres-suite: postgres-876 (estimate 220 s)
/**
 * TIME-PRICE-1 on PostgreSQL: an order with two amounts that repeat, 5.00 until
 * all its things are back and 2.00 until the first is, beside a button that
 * bills its lines. A thing that is lost ends them like one that is back, and
 * the bill says so; and while such an amount stands on a draft, what the lines
 * of the order still have to be billed goes on being told. Orders and pumps are
 * the names of the test's types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';

import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LOST_OF_SEVERAL,
  planVisit,
  reportOneLost,
} from '../helpers/lost-of-several-steps.js';
import { lostOfSeveral } from '../helpers/lost-of-several.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import {
  at,
  entity,
  field,
  relation,
  when,
  withProofWorld,
  ZONE,
  type Json,
} from '../helpers/proof-world.js';
import {
  INVOICE,
  ORDER,
  orderDates,
  price,
} from '../helpers/several-units-steps.js';
import { weekly } from '../helpers/time-price-hires.js';

/** Reporting a loss bills nothing by itself here. */
const BILLS = reportOneLost.filter(({ name }) =>
  /: (?:Generate charges|Bill losses|Issue)$/u.test(name),
);
const amount = (name: string, kind: 'allBack' | 'firstBack') => ({
  name,
  draft: (authored: Json) =>
    weekly(kind)(authored, {
      record: entity(ORDER),
      name,
      unit: 'atStart',
      schedule: 'end',
      currency: 'CAD',
      customer: relation(`${ORDER}_customer`),
      currencyField: field(`${ORDER}_currency`),
      start: field(`${ORDER}_from`),
      end: field(`${ORDER}_until`),
      zone: ZONE,
      invoice:
        name === 'Lockers'
          ? { newLabel: 'Order invoice', prefix: 'OI' }
          : { target: entity(INVOICE) },
    }),
});
const STEPS = LOST_OF_SEVERAL.filter(
  (step) => !BILLS.includes(step) && !planVisit.includes(step),
).flatMap((step) =>
  // In place of a price a day for each unit.
  step.name === price.name
    ? [orderDates, amount('Lockers', 'allBack'), amount('Watch', 'firstBack')]
    : [step],
);

test('what is lost, and what is not billed yet', { timeout: 900_000 }, (t) =>
  withProofWorld('time-price-lost', STEPS, async (w) => {
    assert.equal(BILLS.length, 3);
    const s = await lostOfSeveral(w, '', '20', async (id) => {
      await w.publish(ORDER, id, 'Lockers', { price: '5' });
      await w.publish(ORDER, id, 'Watch', { price: '2' });
    });
    /** Stock is recorded at the real time, so all of it happened these days. */
    const day = (days: number) => wall(days).slice(0, 10);
    const instant = (days: number) => new Date(at(wall(days))).toISOString();
    const now = () => w.clock(Date.now());
    const start = wall(-5);
    const order = async () => {
      const one = await s.out(
        start,
        [wall(5), wall(5)],
        undefined,
        {},
        {},
        {
          from: when(start),
          until: when(wall(20)),
        },
      );
      await now();
      return one;
    };
    const reader = w.app.runtime.unbilledLines;
    const read = <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
      w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        run,
      );
    const button = (
      w.authored().documentGenerations as DocumentGenerationDeclaration[]
    ).find(
      ({ sourceEntityId, target }) =>
        sourceEntityId === entity(ORDER) && target.kind === 'bill',
    )!;
    const unbilled = (id: string) =>
      read((view) => reader.lines(view, COMPANY, button, id));
    /** Of a draft whose Issue was refused: whether each record moved. */
    const moved = (invoice: string) =>
      read(async (view) =>
        (
          await reader.sources(
            view,
            COMPANY,
            { entityId: entity(INVOICE), recordId: invoice },
            true,
          )
        ).records.map(({ recordId, parts }) => [
          recordId,
          parts.some(({ changed }) => changed),
        ]),
      );
    /** The draft with the charges of the order itself, and its words. */
    const charged = async (id: string) => {
      assert.equal(await w.generate(ORDER, id), 'succeeded');
      const found = await w.charges(id, INVOICE);
      const of = (component: string) =>
        found.filter((c) => c.component === component).map((c) => c.cents);
      return {
        lockers: of('lockers'),
        watch: of('watch'),
        invoice: found.at(-1)!.invoice,
        words: (await w.linesOf(INVOICE, found.at(-1)!.invoice))
          .map(({ values }) => String(values[field(`${INVOICE}_lines_item`)]))
          .join('\n'),
      };
    };

    await t.test('the first is lost, the last is back', async () => {
      const one = await order();
      const [a, b] = one.units;
      await s.report(a!.line, day(-3));
      await now();
      await b!.back(instant(-2));
      const { lockers, watch, words } = await charged(one.id);
      assert.deepEqual([lockers, watch], [['500'], ['200']]);
      assert.match(words, /Ended on [^\n]*, when the first of 2 was lost\./u);
      assert.match(words, /Ended on [^\n]*, when the last of 2 was back\./u);
    });

    await t.test('the last is lost, and still to bill', async () => {
      const one = await order();
      const [a, b] = one.units;
      await a!.back(instant(-3));
      await s.report(b!.line, day(-2));
      const loss = { status: 'open', amount: 'CAD 9400.00' };
      assert.deepEqual(await unbilled(one.id), loss);
      const { lockers, watch, words, invoice } = await charged(one.id);
      assert.deepEqual([lockers, watch], [['500'], ['200']]);
      assert.match(words, /Ended on [^\n]*, when the last of 2 was lost\./u);
      assert.match(words, /Ended on [^\n]*, when the first of 2 was back\./u);
      // Two ends stand on the draft now; the loss is told as before.
      assert.deepEqual(await unbilled(one.id), loss);
      assert.deepEqual(await moved(invoice), [[one.id, false]]);
      const noSources = { records: [], typed: false, readdressed: false };
      for (const [company, entityId] of [
        [randomUUID(), entity(INVOICE)],
        [COMPANY, entity(ORDER)],
      ] as const)
        assert.deepEqual(
          await read((view) =>
            reader.sources(
              view,
              company,
              { entityId, recordId: invoice },
              true,
            ),
          ),
          noSources,
          'an invoice showed the sources of another company or type',
        );
      // Found after all: it is out again, so 5.00 a week goes on.
      await s.undo(b!.line);
      await now();
      assert.match(
        String(await w.issue(INVOICE, invoice, day(0))),
        /openItem\./u,
      );
      assert.deepEqual(await moved(invoice), [[one.id, true]]);
    });
  }),
);
