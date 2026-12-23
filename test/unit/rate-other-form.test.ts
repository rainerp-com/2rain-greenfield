/**
 * RATE-START-1 (review B3), pure: a rule with several time prices, rolled back
 * and made again under its own name in its other form (one stretch, or month by
 * month), sees the time its earlier form billed, and drops the price lists it
 * can no longer read once nothing live was charged at them. BILL-AT-CAP-1: so
 * does a rule made again with or without billing at the reached price. The
 * route itself is in test/postgres/rate-rule-remade.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_BILLING_COVERAGE,
  otherFormLines,
  usablePins,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import { at, atOnce, DAY, FOUR, HOUR, planFor } from '../helpers/rate-start.js';

test('a rule made again in its other form sees the time its earlier form billed', () => {
  const agreed = at('2026-05-04T09:00');
  const fence = { recordId: 'hire', revision: 1, cursor: '1' };
  for (const late of [0, HOUR])
    for (const eachPeriod of [false, true]) {
      const use = {
        prices: FOUR,
        agreed,
        out: agreed + late,
        back: agreed + late + 21 * DAY,
      };
      const first = atOnce({ ...use, eachPeriod });
      const line = {
        lineId: 'l',
        documentId: 'd',
        chargeSetId: 's',
        componentId: 'time_rates',
        occurrence: first.lines[0]!.occurrence,
        periodStart: new Date(agreed).toISOString(),
        periodEnd: first.lines[0]!.servicePeriodEnd,
        covers: null,
        cents: first.lines[0]!.entitlementCents,
        issued: true,
        released: false,
        // As Generate keeps it with the line.
        fence: {
          ...fence,
          ...(first.pricedAt && { pricedAt: first.pricedAt }),
        },
      };
      const own = planFor(FOUR, 'end', eachPeriod).plan;
      const other = planFor(FOUR, 'end', !eachPeriod).plan;
      assert.deepEqual(otherFormLines([line], own), []);
      assert.deepEqual(
        otherFormLines([line], other),
        [line],
        'time billed under the other form of the rule was not seen',
      );
      assert.deepEqual(
        otherFormLines([{ ...line, released: true }], other),
        [],
      );
      // A fee beside the time was never priced by a window.
      const fee = { ...line, componentId: 'fee', fence };
      assert.deepEqual(otherFormLines([fee], own), []);
      assert.deepEqual(otherFormLines([fee], other), []);

      // The pins of the earlier form stay while a line is live, and go with
      // the last one: the rule cannot read the prices they name.
      const coverage = (released: boolean) => ({
        ...EMPTY_BILLING_COVERAGE,
        termPins: first.terms,
        lines: [{ ...line, released }],
      });
      const pins = (released: boolean, tables: typeof first) =>
        usablePins(coverage(released), fence, tables.inputs.evidence.tables);
      const again = atOnce({ ...use, eachPeriod: !eachPeriod });
      assert.deepEqual(pins(false, again), first.terms);
      assert.deepEqual(pins(true, again), []);
      assert.deepEqual(pins(true, first), first.terms);
    }
});

test('a rule made again with or without billing at the reached price is another form', () => {
  const prices = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
  const reached = planFor(prices, 'days28Reached').plan;
  const ended = planFor(prices, 'days28').plan;
  const line = (more: { reached?: true }) => ({
    componentId: 'time_rates',
    released: false,
    fence: {
      recordId: 'hire',
      revision: 1,
      cursor: '1',
      pricedAt: '2026-05-04T16:00:00.000Z',
      ...more,
    },
  });
  // Its periods can be shorter than 28 days; only the mark tells them apart.
  const early = line({ reached: true }),
    late = line({});
  assert.deepEqual(otherFormLines([early, late], reached), [late]);
  assert.deepEqual(
    otherFormLines([early, late], ended),
    [early],
    'periods of the reached price are billed on by a rule without it',
  );
  assert.deepEqual(otherFormLines([{ ...early, released: true }], ended), []);
});
