// postgres-suite: postgres-485 (estimate 212 s)
/**
 * OUTSIDE-1-B3, the money: what “Try it” says the time of a chosen thing comes to
 * is what the bills of that very thing add up to, whichever price is the closest.
 * Random times, always the same ones (`TRY_PRICE_SEED` takes others). Record types
 * are made up here and  by no code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { HOUR, withHires } from '../helpers/rate-hires.js';
import { amountText, billOf } from '../helpers/try-price-world.js';
import {
  CAVILS,
  THING_OPTIONS,
  THING_TYPES,
} from '../helpers/try-things-design.js';
import { openThings } from '../helpers/try-things-world.js';

let seed = Number(process.env.TRY_PRICE_SEED ?? 20261231);
const upTo = (most: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % most;
};

test(
  'OUTSIDE-1-B3: the answer for a chosen thing is its bill, to the cent',
  { timeout: 1_200_000 },
  (t) =>
    withHires(
      'try-things-bills',
      THING_TYPES,
      false,
      async (w) => {
        const things = await openThings(w);
        const { told, plain, seven, big, bare } = things;
        const { gold, own } = await things.prices();
        await t.test(
          'any thing, customer and time: the answer is the bill',
          async () => {
            let day = 20;
            // One for each price that can be the closest.
            for (const [customer, ones] of [
              ['', [plain, seven, big, bare]],
              [gold, [plain, bare]],
              [own, [plain, seven]],
            ] as const)
              for (const one of ones) {
                const length = (1 + upTo(24 * 20)) * HOUR;
                // Each is out once at a time: 28 days lie between two, and 20 are the most.
                const from = `2026-${String(6 + Math.floor(day / 28)).padStart(2, '0')}-${String(1 + (day % 28)).padStart(2, '0')}T09:00`;
                day += 14;
                const said = await told(CAVILS, one, length, customer, from);
                const cents = await billOf(w, CAVILS, {
                  starts: from,
                  length,
                  party: customer || undefined,
                  unit: one,
                });
                assert.ok(cents > 0);
                assert.equal(said, amountText(cents), `${one} ${customer}`);
              }
          },
        );
      },
      { installed: true, ...THING_OPTIONS },
    ),
);
