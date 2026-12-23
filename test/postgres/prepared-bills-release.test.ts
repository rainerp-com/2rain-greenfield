// postgres-suite: postgres-226 (estimate 150 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, over releases: prices published and a period issued
 * BEFORE the change is added stay as they are, the next period is prepared after
 * it, and nothing is after it was taken off or rolled back. And a quantity changed
 * after two invoiced months stops the run in words.
 *
 * Units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import { preparing } from '../helpers/prepared-bills.js';
import { controls, HOUR, UNITS, withHires } from '../helpers/rate-hires.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'month',
  rule: 'Time rates',
  units: ['month'],
  prices: ['250'],
} as const;
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;
/** 1 January to the end of June; the clocks move in between. */
const HALF_YEAR = 181 - 1 / 24;
const month = (k: number, cents: string) => [
  `2026-0${String(k)}-01`,
  `2026-0${String(k + 1)}-01`,
  cents,
];

test(
  'REPEAT-BILL-1: added to a live price rule, taken off and rolled back',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills-release',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review, change, rollback }) => {
        const books = await hireInvoices({ app, pool, world });
        const priced = await hire(UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        assert.equal(
          (await priced.post(controls(shown.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const prepare = (how: 'whenDue' | 'no') =>
          change([
            {
              kind: 'declarePreparedBills',
              entity: `northstar.app:entity.${UNITS.local}`,
              prepare: how,
            } as CustomizationPatch,
          ]);
        const p = await preparing({ app, pool });
        try {
          // Two units at 250.00 a month.
          const on = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
          await on.elapsed(since('2026-02-01'));
          await on.generate();
          const [january] = await p.standing(on.recordId);
          assert.equal(january!.cents, '50000');
          await books.issue(january!, '2026-02-01', '500');
          const ann = await p.owner();

          await t.test(
            'before it is added nothing can be set up, and the page is not there',
            async () => {
              await assert.rejects(
                p.setUp(ann, UNITS.local),
                /no longer prepared by themselves/u,
              );
              const generates = await p.view(async (view) =>
                app.runtime.preparedBills.generatesFor(
                  view,
                  'northstar.app:entity.custom_hire_invoice',
                ),
              );
              assert.deepEqual(generates, []);
            },
          );

          await prepare('whenDue');
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const cents = async () =>
            (await p.standing(on.recordId)).map((l) => [l.from, l.to, l.cents]);
          await t.test(
            'the price published before it stands, and February is prepared at it',
            async () => {
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              assert.deepEqual(
                await cents(),
                [month(1, '50000'), month(2, '50000')],
                'the price published before is lost: ' +
                  JSON.stringify(await p.itemsOf(scheduleId)),
              );
            },
          );

          await t.test(
            'the quantity changes after January and February were invoiced: said in words, nothing billed again',
            async () => {
              const [, february] = await p.standing(on.recordId);
              assert.ok(february, 'February has no draft to issue');
              await books.issue(february, '2026-03-01', '500');
              const done = await world.invoke(`${UNITS.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(UNITS.local, on.recordId))
                  .revision,
                patch: {
                  [`northstar.app:field.${UNITS.local}_units`]: '3',
                },
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              assert.deepEqual(
                await cents(),
                [month(1, '50000'), month(2, '50000')],
                'invoiced months are billed again at the new quantity',
              );
              assert.match(
                (await p.itemsOf(scheduleId, on.recordId)).at(-1)!.reason!,
                /The quantity changed after a period was invoiced/u,
              );
            },
          );

          const next = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
          await t.test(
            'taken off: the run refuses in words and drafts nothing; what stands stays',
            async () => {
              await prepare('no');
              await next.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              assert.deepEqual(await p.standing(next.recordId), []);
              assert.equal((await cents()).length, 2, 'what stood is gone');
              const { rows } = await pool.query<{ outcome: unknown }>(
                'SELECT outcome FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key DESC LIMIT 1',
                [scheduleId],
              );
              assert.match(
                JSON.stringify(rows[0]!.outcome),
                /no longer prepared by themselves/u,
              );
            },
          );

          await t.test(
            'rolled back to the release before: it is prepared again, at the same price',
            async () => {
              await rollback();
              await p.run(scheduleId);
              assert.deepEqual(
                (await p.standing(next.recordId)).map((l) => l.cents),
                ['50000'],
                'the price is lost after a rollback: ' +
                  JSON.stringify(await p.itemsOf(scheduleId, next.recordId)),
              );
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
      },
    );
  },
);
