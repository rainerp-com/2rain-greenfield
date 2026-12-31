// postgres-suite: postgres-976 (estimate 120 s)
/**
 * BATCH-304: "Try it" where the rule says what ends an amount that repeats
 * (TIME-PRICE-1). Nobody saved it, so nothing is back and no day is written:
 * the agreed end stands, and the answer is the bill of the same dates.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import { DAY, withHires, type HireRule } from '../helpers/rate-hires.js';
import { UNTIL_ALL, weekly } from '../helpers/time-price-hires.js';
import {
  amountText,
  askerOf,
  billOf,
  lineFor,
  linesOf,
  pagesThatAsk,
  publishAll,
} from '../helpers/try-price-world.js';

const N = 'northstar.app:';
const UNTIL_FIRST: HireRule = {
  ...UNTIL_ALL,
  local: 'custom_kite_loans',
  label: 'Kite loans',
  tools: 'Kites',
  rule: 'Kites weekly',
  prices: ['7'],
  drafted: weekly('firstBack'),
};
const LAST_DAY: HireRule = {
  ...UNTIL_ALL,
  local: 'custom_tent_loans',
  label: 'Tent loans',
  tools: 'Tents',
  rule: 'Tents weekly',
  prices: ['9'],
  drafted: (authored, rule) => {
    const day: CustomizationPatch = {
      kind: 'addField',
      entity: `${N}entity.custom_tent_loans`,
      field: { label: 'Last day', type: 'date' },
    } as never;
    const withDay = applyCustomizationPatches(
      authored as never,
      [day],
      undefined,
      true,
    );
    assert.ok(withDay.status === 'applied', JSON.stringify(withDay));
    const drafted = weekly(undefined, `${N}field.custom_tent_loans_last_day`)(
      withDay.authored as never,
      rule,
    );
    return {
      kind: 'changeSet',
      patches: [
        day,
        ...(drafted.kind === 'changeSet' ? drafted.patches : [drafted]),
      ],
    } as CustomizationPatch;
  },
};
const TYPES = [UNTIL_ALL, UNTIL_FIRST, LAST_DAY];
const FROM = '2026-05-04T09:00';

test('what would end it later does not keep its price back', (t) =>
  withHires(
    'try-price-ends',
    TYPES,
    false,
    async (w) => {
      const ask = askerOf(w);
      await publishAll(
        w,
        TYPES.map((one) => [one, one.rule, one.prices] as const),
      );
      await hireInvoices(w);
      for (const [type, cents] of [
        [UNTIL_ALL, 1000],
        [UNTIL_FIRST, 1400],
        [LAST_DAY, 1800],
      ] as const)
        await t.test(type.rule, async () => {
          assert.deepEqual(
            linesOf(await ask(type, [lineFor(FROM, 14 * DAY)])).map(
              (told) => told.split(' | ')[0],
            ),
            [amountText(cents)],
            'BATCH-304 no price where the rule says what ends it',
          );
          assert.equal(
            await billOf(w, type, { starts: FROM, length: 14 * DAY }),
            cents,
          );
        });
    },
    { installed: true, last: pagesThatAsk(TYPES) },
  ));
