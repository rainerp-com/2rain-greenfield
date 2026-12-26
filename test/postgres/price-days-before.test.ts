// postgres-suite: postgres-596 (estimate 200 s)
/**
 * PRICE-DAYS-1 on PostgreSQL: a rule approved before the owner's decision of
 * 25 December 2026 (a month from the day it began, a part of it by the time
 * used) goes on as it was billed, to the cent and by bytes, and a rule made
 * again the new way never gives what is billed a difference. The rule is
 * compiled into the release, as one recorded earlier is.
 *
 * Agreements are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import {
  withBillingDraftsWorld,
  type BillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';
import { ENDS, STARTS, ZONE } from '../helpers/role-binding-fixture.js';

const at = (civil: string) => ({
  schemaVersion: 'northstar.date-time-value/v1',
  civil,
  zone: ZONE,
});
const plan = {
  schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
  pricingWindow: 'month',
};
const BEFORE = {
  plan,
  time: { rates: { month: 'daily' }, combination: { rule: 'prorate' } },
};
const NOW = {
  plan: { ...plan, pricingWindow: 'calendarMonth' },
  time: {
    rates: { month: 'daily' },
    partial: { month: 'prorate' },
    partialBy: 'startedDays',
  },
};

test(
  'PRICE-DAYS-1: a rule approved before bills on as it did, and one made again bills nothing anew',
  { timeout: 1_200_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'price-days-before',
      {
        member: true,
        posting: true,
        lines: [
          { componentId: 'time', roleId: 'northstar.ledger:role.revenue' },
        ],
        terms: BEFORE,
      },
      { daily: '930' },
      async (w: BillingDraftsWorld) => {
        /** 11 June to 1 August 2026, over by now. */
        const agreement = async (name: string) => {
          const one = await w.service(name);
          await w.updateAgreement(one.hire.recordId, {
            [STARTS]: at('2026-06-11T00:00'),
            [ENDS]: at('2026-08-01T00:00'),
          });
          return one;
        };
        type One = Awaited<ReturnType<typeof agreement>>;
        const amounts = async (one: One) =>
          (await one.lines()).map((line) => Number(line.amount)).sort();
        const issued = async (one: One, total: string) => {
          const [line] = await one.lines();
          await w.dateNote(line!.note);
          assert.equal(await w.issue(line!.note, total), 'succeeded');
        };
        const [kept, drafted] = [
          await agreement('Kept'),
          await agreement('Drafted'),
        ];
        await t.test('billed as before: 620.00 and 940.00', async () => {
          const { quote } = await w.readQuote(kept.hire.recordId);
          const replayed = replayBillingQuote(
            quote as unknown as Parameters<typeof replayBillingQuote>[0],
          );
          assert.deepEqual(
            JSON.parse(JSON.stringify(replayed.lines)),
            quote.lines,
          );
          for (const one of [kept, drafted]) {
            for (let press = 0; press < 3; press += 1)
              assert.equal(await w.generate(one.hire.recordId), 'succeeded');
            assert.deepEqual(await amounts(one), [620, 940]);
          }
          await issued(kept, '1560');
          assert.equal(await w.generate(kept.hire.recordId), 'succeeded');
          assert.deepEqual(await amounts(kept), [620, 940]);
        });
        await t.test(
          'made again by the calendar: what is issued is refused in words, a draft is made anew',
          async () => {
            await w.activateOptions({ terms: NOW });
            await w.publishRates();
            assert.match(
              await w.generate(kept.hire.recordId),
              /billed under an earlier form of this rule .*which priced it another way/u,
            );
            assert.deepEqual(await amounts(kept), [620, 940]);
            for (let press = 0; press < 3; press += 1)
              assert.equal(
                await w.generate(drafted.hire.recordId),
                'succeeded',
              );
            assert.deepEqual(await amounts(drafted), [620, 930]);
          },
        );
        await t.test('voided, it is billed once by the calendar', async () => {
          const [line] = await kept.lines();
          assert.equal(await w.voidNote(line!.note), 'succeeded');
          for (let press = 0; press < 3; press += 1)
            assert.equal(await w.generate(kept.hire.recordId), 'succeeded');
          assert.ok((await amounts(kept)).includes(930));
        });
      },
    );
  },
);
