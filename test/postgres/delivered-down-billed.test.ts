// postgres-suite: postgres-326 (estimate 120 s)
/**
 * BATCH-266: DELIVER-UNIT-1 beside PAUSE-RENT-1 and FEE-28-1. A delivery starts
 * the hire, the unit is down for a while, the 28-day price is reached early,
 * and a pick-up ends the hire. 100/400/1,000 for a day, a week and 28 days,
 * 12 % on top, worked out by hand in the join review.
 *
 * Hires, tools and deliveries are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  controls,
  DAY,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['100', '400', '1000'],
  percentages: ['Waiver'],
  downTime: true,
} as const satisfies HireRule;
const HOUR = DAY / 24;
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();

/** A job whose Complete also does one step on the hire it names. */
const job = (label: string, verb: 'start' | 'return'): CustomizationPatch => {
  const entity = `${NS}entity.custom_${label.toLowerCase()}`;
  return {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
      },
      {
        kind: 'addLink',
        entity,
        label: 'Visit',
        target: `${NS}entity.${TYPE.local}`,
      },
      {
        kind: 'declareLifecycle',
        entity,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
      },
      {
        kind: 'addLinkedStep',
        entity,
        action: 'Complete',
        link: `${NS}relation.custom_${label.toLowerCase()}_visit`,
        operation: `${NS}operation.${TYPE.local}_tools_${verb}`,
      },
    ],
  } as unknown as CustomizationPatch;
};

test(
  'BATCH-266: a delivery starts the rent and a pick-up ends it; the days it was down are charged by nobody',
  { timeout: 600_000 },
  async (t) => {
    await withHires(
      'delivered-down-billed',
      [TYPE],
      false,
      async ({ hire, review, pool, world }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const steps = pauseSteps({ pool, world }, TYPE);
        const jobs = jobsWorld(world, pool);
        const press = async (type: 'delivery' | 'pickup', on: Hire) =>
          (await jobs.job(type, on.recordId)).press();
        const priced = await hire(TYPE, START, 50);
        const done = await priced.post(
          controls(
            (await review(priced, [...TYPE.prices, '12'])).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const cents = async (on: Hire) =>
          (await on.lines())
            .map((line) => Number(line.cents))
            .sort((a, b) => a - b);
        /** Booked, and out by the delivery job at the agreed start. */
        const delivered = async () => {
          const on = await hire(TYPE, START, 50);
          await on.book();
          await on.elapsed(0);
          await press('delivery', on);
          return on;
        };

        await t.test(
          'down days 3 to 6, billed early on day 18, back on day 40: 1,600.00 and 192.00, no day twice',
          async () => {
            const on = await delivered();
            await on.elapsed(17 * DAY);
            await steps.down(on, at(3), at(6));
            assert.match(await on.generate(), /are not due yet/u);
            assert.deepEqual(await cents(on), [], 'billed before its price');
            // The 16th charged day has begun.
            await on.elapsed(18 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(await cents(on), [12000, 100000]);
            await on.issue();
            await on.elapsed(40 * DAY);
            await press('pickup', on);
            await on.generate();
            // 37 charged days: 1,000.00, 400.00 and two days.
            assert.deepEqual(
              await cents(on),
              [7200, 12000, 60000, 100000],
              'the last bill is not 600.00 and 72.00',
            );
          },
        );

        await t.test(
          'down days 4 to 9 entered after the bill, back on day 19: 224.00 to credit, and nothing billed again',
          async () => {
            const on = await delivered();
            await on.elapsed(17 * DAY);
            await on.generate();
            assert.deepEqual(await cents(on), [12000, 100000]);
            await on.issue();
            await on.elapsed(19 * DAY);
            await steps.down(on, at(4), at(9));
            await press('pickup', on);
            // 14 charged days, 800.00 and 96.00, of 1,120.00.
            assert.match(
              await on.generate(),
              /Billed 224\.00 \(with its percentages\) more than the time costs, because some of it is not charged\. No later bill can take it off, so credit it\./u,
            );
            assert.deepEqual(await cents(on), [12000, 100000]);
          },
        );
      },
      {
        onTestClock: true,
        more: [job('Delivery', 'start'), job('Pickup', 'return')],
      },
    );
  },
);
