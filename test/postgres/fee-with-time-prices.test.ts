// postgres-suite: postgres-799 (estimate 260 s)
/**
 * FEE-AT-28-1 on PostgreSQL, the two cases the review of its code named: a fee
 * for each unit of a quantity that changes after the invoice, and a price of the
 * fee agreed anew while the first month stands on a draft.
 *
 * Units, vans and hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  pricePlan,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { feeWorld } from '../helpers/fee-with-time.js';
import { confirm, named } from '../helpers/price-kind.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  UNITS,
  withHires,
  type HireRule,
} from '../helpers/rate-hires.js';
import { ZONE } from '../helpers/hire-design.js';

const NS = 'northstar.app:';
const UNIT_FEE = 'Unit fee';
const VANS = {
  local: 'custom_vans',
  label: 'Vans',
  tools: 'Keys',
  kinds: 'Sizes',
  schedule: 'calendarMonth',
  rule: 'Van rent',
  units: ['month'],
  prices: ['250'],
  fee: 'Van set up',
  feeWithTime: true,
} as const satisfies HireRule;
/** A fee for each unit of the order's quantity. */
const perUnit = () => {
  const plan = pricePlan({
    name: UNIT_FEE,
    unit: 'atStart',
    schedule: 'withTime',
    currency: 'CAD',
  });
  const own = (kind: string, local: string) =>
    `${NS}${kind}.${UNITS.local}_${local}`;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: {
          ...plan,
          components: plan.components.map((c) => ({ ...c, perQuantity: true })),
        },
      },
      {
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        binding: 'unit_fee',
        plan: { id: UNIT_FEE, version: '1' },
        billedType: `${NS}entity.${UNITS.local}`,
        roles: {
          customer: own('relation', 'customer'),
          currency: own('field', 'currency'),
          start: own('field', 'starts_at'),
          end: own('field', 'ends_at'),
          quantity: own('field', 'units'),
          zone: ZONE,
        },
        source: { kind: 'agreedInterval' },
        drafts: {
          documentType: NS + 'entity.custom_hire_invoice',
          wordsField: NS + 'field.custom_hire_invoice_lines_item',
        },
      },
    ],
  } as unknown as CustomizationPatch;
};
/** Days from 1 January 2026 to a day, at ten in the morning. */
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'FEE-AT-28-1: for each unit, and at a price agreed anew: once, and the right amount',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'fee-with-time-prices',
      [VANS],
      false,
      async (w) => {
        const { app, pool, world, hire } = w;
        const f = await feeWorld(w, [
          [VANS, VANS.rule, VANS.prices],
          [VANS, VANS.fee, ['30']],
          [UNITS as never, 'Unit rates', ['250']],
          [UNITS as never, UNIT_FEE, ['30']],
        ]);

        const agreedOnTestClock = async () => {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            const { rowCount } = await client.query(
              `UPDATE platform.billing_rate_tables t SET published_at=c.instant
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant`,
            );
            assert.equal(rowCount, 1);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };

        await t.test(
          'two units: 500.00 and 60.00; three and then one: the fee stays 60.00',
          async () => {
            const on = await hire(UNITS, '2026-01-01T00:00', 181 - 1 / 24);
            const quantity = async (units: string) => {
              const done = await world.invoke(`${UNITS.local}_update`, {
                recordId: on.recordId,
                expectedRevision: (await world.read(UNITS.local, on.recordId))
                  .revision,
                patch: { [`${NS}field.${UNITS.local}_units`]: units },
              });
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const first = ['unit_fee 6000', 'unit_rates 50000'];
            await on.elapsed(since('2026-02-01'));
            assert.deepEqual(await f.press(on), [first]);
            await on.issue();
            await quantity('3');
            await on.elapsed(since('2026-03-01'));
            assert.deepEqual(
              await f.press(on),
              [first, ['unit_rates 75000']],
              'the fee follows a quantity it was not invoiced for',
            );
            await on.issue();
            await quantity('1');
            await on.elapsed(since('2026-04-01'));
            assert.deepEqual(await f.press(on), [
              first,
              ['unit_rates 25000'],
              ['unit_rates 75000'],
            ]);
          },
        );

        await t.test(
          'a fee of 30.00 agreed at 40.00 while January is a draft: with February billed too, 40.00 once',
          async () => {
            const p = await preparing({ app, pool });
            try {
              const ann = await p.owner();
              const { scheduleId } = await p.setUp(ann, VANS.local);
              const on = await hire(VANS, '2026-01-01T00:00', 181 - 1 / 24);
              on.next.kind = await named(w, 'sizes', 'Small');
              await on.out(null);
              const drafted = async () =>
                (await f.standing(on)).map((l) => `${l.component} ${l.cents}`);
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              assert.deepEqual(await drafted(), [
                'van_rent 25000',
                'van_set_up 3000',
              ]);
              const shown = await on.post({
                ...controls(
                  await on.get(true),
                  'name="priceAmount0"',
                  `name="pricePlan" value="${VANS.fee}"`,
                  'name="priceKind" value="record"',
                ),
                priceAmount0: '40',
              });
              await confirm(on, shown);
              // Published before the next run, on the clock of the test; a price
              // that billed something keeps the moment it was published.
              await agreedOnTestClock();
              await on.elapsed(since('2026-03-01') + DAY);
              await p.run(scheduleId);
              await p.run(scheduleId);
              assert.deepEqual(
                await drafted(),
                ['van_rent 25000', 'van_rent 25000', 'van_set_up 4000'],
                'the fee is billed twice, or at its old price',
              );
              assert.equal(
                new Set((await f.standing(on)).map((l) => l.invoice)).size,
                2,
                'the fee has an invoice of its own',
              );
            } finally {
              await p.close();
            }
          },
        );

        await t.test(
          'two rules with prices of their own on one bill: it is issued, and not once one of the two was agreed anew',
          async () => {
            const month = async () => {
              const on = await hire(VANS, '2026-01-01T00:00', 181 - 1 / 24);
              on.next.kind = await named(w, 'sizes', 'Small');
              await on.out(null);
              await on.elapsed(since('2026-02-01'));
              assert.deepEqual(await f.press(on), [
                ['van_rent 25000', 'van_set_up 3000'],
              ]);
              return on;
            };
            await assert.doesNotReject(
              (await month()).issue(),
              'TWO-PRICED-RULES-1 a bill with a line of each cannot be issued',
            );
            for (const [plan, amount, then] of [
              [VANS.fee, '40', ['van_rent 25000', 'van_set_up 4000']],
              [VANS.rule, '200', ['van_rent 20000', 'van_set_up 3000']],
            ] as const) {
              const on = await month();
              const shown = await on.post({
                ...controls(
                  await on.get(true),
                  'name="priceAmount0"',
                  `name="pricePlan" value="${plan}"`,
                  'name="priceKind" value="record"',
                ),
                priceAmount0: amount,
              });
              await confirm(on, shown);
              await agreedOnTestClock();
              await assert.rejects(
                on.issue(),
                /openItem\.lineSourceChanged/u,
                `TWO-PRICED-RULES-1 the draft went out at the price before of ${plan}`,
              );
              assert.deepEqual(await f.press(on), [then]);
              await on.issue();
            }
          },
        );

        t.diagnostic(await databaseSize(pool));
      },
      {
        onTestClock: true,
        prepared: [VANS.local],
        unitRates: { unit: 'month', also: [], schedule: 'calendarMonth' },
        more: [perUnit()],
      },
    );
  },
);
