// postgres-suite: postgres-319 (estimate 300 s)
/**
 * REPEAT-BILL-1 on PostgreSQL (review round 1, B1): 250.00 a month for each unit,
 * and the quantity changes on the way. What was invoiced never changes and is
 * never billed again, by the daily run, by "Prepare what is due" and by Generate
 * charges on the record, and the run goes on by itself. All amounts written out.
 *
 * Units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  controls,
  HOUR,
  UNITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'month',
  rule: 'Time rates',
  units: ['month'],
  prices: ['250'],
} as const;
const NS = 'northstar.app:';
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;
/** 1 January to the end of June; the clocks move in between. */
const HALF_YEAR = 181 - 1 / 24;
const day = (month: number) => `2026-0${String(month)}-01`;
const month = (k: number, cents: string) => [day(k), day(k + 1), cents];

test(
  'REPEAT-BILL-1: a changed quantity counts from the first month that is not invoiced',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills-quantity',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        const books = await hireInvoices({ app, pool, world });
        const priced = await hire(UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        assert.equal(
          (await priced.post(controls(shown.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const p = await preparing({ app, pool });
        type On = Awaited<ReturnType<typeof hire>>;
        const cents = async (on: On) =>
          (await p.standing(on.recordId)).map((l) => [l.from, l.to, l.cents]);
        const units = async (on: On, quantity: string) => {
          const done = await world.invoke(`${UNITS.local}_update`, {
            recordId: on.recordId,
            expectedRevision: (await world.read(UNITS.local, on.recordId))
              .revision,
            patch: { [`${NS}field.${UNITS.local}_units`]: quantity },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** The invoice of one month, issued on the first of the next. */
        const issue = async (on: On, k: number, total: string) => {
          const line = (await p.standing(on.recordId)).find(
            (l) => l.from === day(k),
          );
          assert.ok(line, `month ${String(k)} has no draft to issue`);
          await books.issue(line, day(k + 1), total);
          return line;
        };
        try {
          const ann = await p.owner();
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const reason = async (on: On) =>
            JSON.stringify(await p.itemsOf(scheduleId, on.recordId));
          /** Two months at two units, prepared and invoiced. */
          const invoiced = async () => {
            const on = await hire(UNITS, '2026-01-01T00:00', HALF_YEAR);
            await on.elapsed(since('2026-03-01'));
            await p.run(scheduleId);
            assert.deepEqual(await cents(on), [
              month(1, '50000'),
              month(2, '50000'),
            ]);
            await issue(on, 1, '500');
            await issue(on, 2, '500');
            return on;
          };

          await t.test(
            'two units become three: 500, 500, 750, 750, 750, 750, by the run alone',
            async () => {
              const on = await invoiced();
              await units(on, '3');
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              assert.deepEqual(
                await cents(on),
                [month(1, '50000'), month(2, '50000'), month(3, '75000')],
                `invoiced months are billed again: ${await reason(on)}`,
              );
              await issue(on, 3, '750');
              for (const at of ['2026-05-01', '2026-06-01', '2026-07-01']) {
                await on.elapsed(since(at));
                await p.run(scheduleId);
              }
              assert.deepEqual(
                await cents(on),
                [
                  month(1, '50000'),
                  month(2, '50000'),
                  ...[3, 4, 5, 6].map((k) => month(k, '75000')),
                ],
                `the record is not prepared any more: ${await reason(on)}`,
              );
            },
          );

          await t.test(
            'fewer units, and back, while the draft lies there: the draft is made again, what was invoiced stands',
            async () => {
              const on = await invoiced();
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              for (const [quantity, march] of [
                ['1', '25000'],
                ['4', '100000'],
                ['2', '50000'],
                ['1', '25000'],
              ] as const) {
                await units(on, quantity);
                await p.run(scheduleId);
                assert.deepEqual(
                  await cents(on),
                  [month(1, '50000'), month(2, '50000'), month(3, march)],
                  `the draft keeps an old quantity: ${await reason(on)}`,
                );
              }
              await issue(on, 3, '250');
              await units(on, '2');
              await on.elapsed(since('2026-05-01'));
              await p.run(scheduleId);
              assert.deepEqual((await cents(on)).at(-1), month(4, '50000'));
            },
          );

          await t.test(
            'by “Prepare what is due” and by Generate charges on the record: the same amounts',
            async () => {
              const [page, record] = [await invoiced(), await invoiced()];
              for (const on of [page, record]) await units(on, '3');
              await record.elapsed(since('2026-04-01'));
              const generated = await record.generate();
              assert.match(generated, /750\.00/u);
              assert.doesNotMatch(generated, /1,?250\.00/u);
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                `${NS}surface.${HIRE_INVOICE}_list`,
              );
              url.searchParams.set(
                `${NS}parameter.${HIRE_INVOICE}_list_legal_entity_scope`,
                COMPANY,
              );
              url.searchParams.set('check', '1');
              const done = await fetch(url, {
                method: 'POST',
                headers: {
                  cookie: 'northstar-demo-actor=manager',
                  origin: url.origin,
                },
                body: new URLSearchParams({
                  checkPress: 'prepare',
                  checkKey: randomUUID(),
                }),
              });
              const said = words(await done.text());
              assert.equal(done.status, 200, said.slice(-900));
              for (const on of [page, record])
                assert.deepEqual(
                  await cents(on),
                  [month(1, '50000'), month(2, '50000'), month(3, '75000')],
                  said.slice(0, 900),
                );
            },
          );

          await t.test(
            'a voided February is billed again once, for the two it was invoiced for, and the review says so',
            async () => {
              const on = await invoiced();
              await units(on, '3');
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              await issue(on, 3, '750');
              const february = (await p.standing(on.recordId)).find(
                (l) => l.from === day(2),
              )!;
              await books.voidInvoice(february.invoice);
              await p.run(scheduleId);
              assert.deepEqual(
                await cents(on),
                [month(1, '50000'), month(3, '75000')],
                'the run bills a voided invoice again',
              );
              const said = await on.generate();
              assert.match(
                said,
                /2026-02-01 to 2026-02-28: charged for 2, the quantity it was invoiced for before, not for 3, the quantity now\./u,
              );
              const all = [
                month(1, '50000'),
                month(2, '50000'),
                month(3, '75000'),
              ];
              assert.deepEqual(await cents(on), all);
              await on.elapsed(since('2026-05-01'));
              await p.run(scheduleId);
              assert.deepEqual(await cents(on), [...all, month(4, '75000')]);
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
        prepared: [UNITS.local],
      },
    );
  },
);

test(
  'REPEAT-BILL-1: units added under the cheapest of several rates stop every way of billing, in words',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills-added',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        const books = await hireInvoices({ app, pool, world });
        const priced = await hire(UNITS, '2026-01-01T00:00', 2);
        // 100.00 a day, 400.00 a week, 1,000.00 for 28 days; billed every week.
        const shown = await review(priced, ['100', '400', '1000']);
        assert.equal(
          (await priced.post(controls(shown.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const p = await preparing({ app, pool });
        const units = async (recordId: string, quantity: string) => {
          const done = await world.invoke(`${UNITS.local}_update`, {
            recordId,
            expectedRevision: (await world.read(UNITS.local, recordId))
              .revision,
            patch: { [`${NS}field.${UNITS.local}_units`]: quantity },
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        try {
          const ann = await p.owner();
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const on = await hire(UNITS, '2026-01-01T00:00', 60);
          await units(on.recordId, '1');
          const amounts = async (recordId: string) =>
            (await p.standing(recordId)).map((l) => l.cents);
          await on.elapsed(since('2026-01-22'));
          await p.run(scheduleId);
          for (const [k, line] of (await p.standing(on.recordId)).entries())
            await books.issue(line, '2026-01-22', ['400', '400', '200'][k]!);
          const invoiced = ['40000', '40000', '20000'];
          assert.deepEqual(await amounts(on.recordId), invoiced);
          await units(on.recordId, '3');
          await on.elapsed(since('2026-01-29'));
          const STOPPED =
            /invoiced for 1 until 21 Jan and has 3 now\..*make a record of its own for the added ones/u;

          await t.test(
            'the run, “Prepare what is due” and Generate charges say it and draft nothing',
            async () => {
              await p.run(scheduleId);
              const item = (await p.itemsOf(scheduleId, on.recordId)).at(-1);
              assert.match(
                `${String(item?.state)}: ${String(item?.reason)}`,
                STOPPED,
                'the added units are billed too little without a word',
              );
              const url = new URL('/', app.baseUrl);
              url.searchParams.set(
                'surface',
                `${NS}surface.${HIRE_INVOICE}_list`,
              );
              url.searchParams.set(
                `${NS}parameter.${HIRE_INVOICE}_list_legal_entity_scope`,
                COMPANY,
              );
              url.searchParams.set('check', '1');
              const pressed = await fetch(url, {
                method: 'POST',
                headers: {
                  cookie: 'northstar-demo-actor=manager',
                  origin: url.origin,
                },
                body: new URLSearchParams({
                  checkPress: 'prepare',
                  checkKey: randomUUID(),
                }),
              });
              assert.match(words(await pressed.text()), STOPPED);
              await assert.rejects(on.generate(), STOPPED);
              assert.deepEqual(await amounts(on.recordId), invoiced);
            },
          );

          await t.test(
            'the way it names works: the first goes on at its own price, the added ones from their own first day',
            async () => {
              await units(on.recordId, '1');
              const added = await hire(UNITS, '2026-01-22T00:00', 30);
              await units(added.recordId, '2');
              await on.elapsed(since('2026-01-29'));
              await p.run(scheduleId);
              assert.deepEqual(await amounts(on.recordId), invoiced);
              assert.deepEqual(await amounts(added.recordId), ['80000']);
              // From the 28 days on, the first one is charged again.
              await on.elapsed(since('2026-02-05'));
              await p.run(scheduleId);
              assert.deepEqual((await amounts(on.recordId)).length, 4);
              assert.deepEqual(await amounts(added.recordId), [
                '80000',
                '80000',
              ]);
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: {
          unit: 'day',
          also: ['week', 'fourWeek'],
          schedule: 'days7',
        },
        prepared: [UNITS.local],
      },
    );
  },
);
