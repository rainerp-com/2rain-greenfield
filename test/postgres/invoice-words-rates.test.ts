// postgres-suite: postgres-257 (estimate 100 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, Generate charges under a rule with several
 * prices (hour, day, week, 28 days): the button writes which rates it used,
 * never what is hired. So the words a person typed stay only while the hire is
 * as it was in everything they could have described.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
  exchange: true,
} as const;
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;
const NS = 'northstar.app:';
const ITEM = `${NS}field.${HIRE_INVOICE}_lines_item`;
const notKept = (words: string) =>
  `Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “${words}”. Read the new words, and type yours again if they still fit.`;

test(
  'INVOICE-WORDS-1: under a rule of several prices typed words never stay beside another machine',
  { timeout: 900_000 },
  (t) =>
    withHires(
      'invoice-words-rates',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        assert.equal(
          (await priced.post(controls(shown.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const { standing } = readyPages({ app, pool }, HIRES.local);
        const update = async (
          local: string,
          recordId: string,
          patch: Record<string, string>,
        ) => {
          await books.invoke(`${local}_update`, {
            recordId,
            expectedRevision: await books.revision(local, recordId),
            patch,
          });
        };
        /** A hire of "Loader 7", its first four weeks drafted `at` that time. */
        const loader = async (at = REACHED) => {
          const on = await hire(HIRES, AGREED, 90);
          const { recordId } = on;
          const rename = (name: string) =>
            update(HIRES.local, recordId, {
              [`${NS}field.${HIRES.local}_name`]: name,
            });
          await rename('Loader 7');
          const back = await on.out(null);
          await on.elapsed(at);
          const press = async () => {
            const result = await world.invoke(
              `${HIRES.local}_billing_generate`,
              {
                recordId,
                expectedRevision: await books.revision(HIRES.local, recordId),
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return (
              (
                result.capabilityResult as
                  { notes?: readonly string[] } | undefined
              )?.notes ?? []
            );
          };
          const now = async () => {
            const [only, ...rest] = await standing(on);
            assert.deepEqual(rest, []);
            const { values } = await world.read(
              `${HIRE_INVOICE}_lines`,
              only!.line,
            );
            return { ...only!, says: String(values[ITEM]) };
          };
          const type = async (words: string) =>
            update(`${HIRE_INVOICE}_lines`, (await now()).line, {
              [ITEM]: words,
            });
          assert.deepEqual(await press(), []);
          const first = await now();
          assert.equal(first.cents, '100000');
          assert.match(first.says, /4-week rate/u);
          return { ...on, back, rename, press, now, type, rates: first.says };
        };

        // The record names another machine, at the same dates and prices.
        const named = await loader();
        await named.type('Loader 7, first four weeks');
        const typed = await named.now();
        // The form saved as it was: the line is drafted again, the words stay.
        await named.rename('Loader 7');
        assert.deepEqual(await named.press(), []);
        const same = await named.now();
        assert.notEqual(same.line, typed.line, 'it is drafted again');
        assert.equal(same.says, 'Loader 7, first four weeks');
        await named.rename('Loader 8');
        assert.deepEqual(await named.press(), [
          notKept('Loader 7, first four weeks'),
        ]);
        const other = await named.now();
        assert.deepEqual([other.says, other.cents], [named.rates, '100000']);

        // Another machine handed over for it, the hire itself untouched.
        const swapped = await loader();
        await swapped.type('Loader 7, serial 1');
        await swapped.back.exchange(DAY);
        await swapped.elapsed(REACHED);
        assert.deepEqual(await swapped.press(), [
          notKept('Loader 7, serial 1'),
        ]);
        const after = await swapped.now();
        assert.equal(after.cents, '100000');
        assert.doesNotMatch(after.says, /Loader/u);

        // It only comes back: its use changed, what is billed did not.
        const returned = await loader(28 * DAY);
        await returned.type('Loader 7, back in time');
        const out = await returned.now();
        await returned.back(28 * DAY);
        assert.deepEqual(await returned.press(), []);
        const back = await returned.now();
        assert.notEqual(back.line, out.line, 'it is drafted again');
        assert.deepEqual(
          [back.says, back.cents],
          ['Loader 7, back in time', '100000'],
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    ),
);
