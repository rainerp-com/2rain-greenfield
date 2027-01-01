// postgres-suite: postgres-690 (estimate 200 s)
/**
 * BOOKS-START-1 beside CURRENCY-1 and PARTNER-CODES-1: a set takes in only what
 * can be told exactly before its yes. Books in CAD take no list of balances in
 * USD, given or typed, and no papers in USD, and it says so before anything is
 * done; on their own page such papers say the rate before their yes. And a list
 * of a set names things as the job itself finds them: by the code of the partner
 * in the same row too. Everything is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { INVOICE } from '../helpers/move-in-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';
import {
  A_GARDEN,
  BULB_OF_INVOICE,
} from '../helpers/ready-set-lists-garden.js';
import { withLists } from '../helpers/ready-set-lists-world.js';

const typed = (money: string, holds = '') => ({
  day: '2026-01-15',
  money,
  ...Object.fromEntries(
    [
      ['1010', 'Bank', 'cash', holds],
      ['1100', 'Customers', 'receivable', ''],
      ['3000', 'Owner', 'owner_equity', ''],
      ['3900', 'Opening balance equity', 'opening_balance', ''],
    ].flatMap((row, at) =>
      ['code', 'name', 'kind', 'holds'].map((id, column) => [
        `accounts.${String(at)}.${id}`,
        row[column]!,
      ]),
    ),
  ),
});
const HEAD = ['Customer', 'Number', 'Date', 'Due date', 'Amount left'];
const inUsd = Object.fromEntries(
  [1, 2, 3, 4, 5, 6].map((at) => [`currency-${String(at)}`, 'USD']),
);

test(
  'a set takes in only what can be told exactly before its yes',
  { timeout: 900_000 },
  async (t) =>
    withLists(
      'ready-set-lists-home',
      async (w) => {
        const aspen = await w.party('C-01', 'Aspen');
        const at = w.set();
        /** Given to the set, which then has it by its name. */
        const took = async (
          which: string,
          rows: readonly (readonly string[])[],
          more: Readonly<Record<string, string>> = {},
        ) => {
          const page = await w.give(at, await at.open(), which, rows, more);
          assert.match(
            page.html,
            /name="setStage" value="save"/u,
            page.text.slice(0, 1500),
          );
        };
        const nothing = async () => {
          assert.equal(await w.firstDay(), null);
          assert.deepEqual(await w.chart(), []);
          assert.deepEqual(await w.net(), {});
        };

        await t.test('typed balances in another currency', async () => {
          await at.save(await at.open(), typed('USD', '5000.00'));
          const review = await at.save(await at.open(), {}, 'review');
          assert.match(
            review.text,
            /This list is in USD\. For now, balances and old months can be brought in only in CAD/u,
            'typed USD balances lost the CAD refusal',
          );
          assert.equal(review.status, 422, review.text.slice(0, 2500));
          await nothing();
        });

        await t.test('a list of balances in another currency', async () => {
          await at.save(await at.open(), typed('CAD'));
          await took(
            'balances',
            [
              ['Account', 'Debit', 'Credit'],
              ['1010', '5,000.00', ''],
              ['3000', '', '5,000.00'],
            ],
            inUsd,
          );
          const review = await at.save(await at.open(), {}, 'review');
          assert.match(
            review.text,
            /This list is in USD\. For now, balances/u,
            'uploaded USD balances lost the CAD refusal',
          );
          assert.equal(review.status, 422, review.text.slice(0, 2500));
          await nothing();
        });

        await t.test('papers in another currency', async () => {
          await took(
            'papers|Customer inv',
            [HEAD, ['Aspen', 'USD-1', '2025-11-20', '2025-12-20', '1000.00']],
            inUsd,
          );
          const review = await at.save(await at.open(), {}, 'review');
          assert.match(
            review.text,
            /These papers are in USD, and your books are kept in CAD/u,
            'USD papers lost the CAD refusal',
          );
          assert.equal(review.status, 422, review.text.slice(0, 2500));
          await nothing();
        });

        await t.test(
          'behind a real sign-in it waits for its word',
          async () => {
            // BATCH-304: which currency the books have is not told before the yes.
            const { pool } = w;
            await openStockDifferences(pool, false, 'openPapersHome');
            const shut = await at.save(await at.open(), {}, 'review');
            assert.doesNotMatch(
              shut.text,
              /your books are kept in CAD/u,
              'BATCH-304 the currency of the books was told before the yes',
            );
            await openStockDifferences(pool, true, 'openPapersHome');
            const open = await at.save(await at.open(), {}, 'review');
            assert.match(
              shut.text,
              /Which currency your books are kept in is not told here yet/u,
              'a signed-in review lost the closed currency refusal',
            );
            assert.equal(shut.status, 422, shut.text.slice(0, 2500));
            assert.match(open.text, /your books are kept in CAD/u);
            await nothing();
          },
        );

        await t.test('a thing by the code of the partner', async () => {
          const { recordId: bulb } = await w.world.create('custom_bulb', {
            name: 'Rosetta',
          });
          await w.world.create(
            'custom_tag',
            { mark: '4712' },
            { grower: aspen, bulb },
          );
          // The last column is the link that this company added.
          const named = {
            'column-6': BULB_OF_INVOICE,
          };
          const papers = (code: string) => [
            [...HEAD, 'Bulb'],
            ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00', code],
          ];
          // No list of balances any more, and papers in the money of the books.
          const form = (await at.open()).form('save');
          const dropped = await at.press({
            ...form,
            [`drop:${/data-ready-set-list="(balances:[^"]*)"/u.exec((await at.open()).html)![1]!}`]:
              'yes',
            setThen: 'stay',
          });
          assert.equal(dropped.status, 200, dropped.text.slice(0, 500));
          await took('papers|Customer inv', papers('4711'), named);
          const wrong = await at.save(await at.open(), {}, 'review');
          assert.equal(wrong.status, 422, wrong.text.slice(0, 2500));
          assert.match(wrong.text, /Row 2, Bulb: /u, wrong.text.slice(0, 2500));
          await took('papers|Customer inv', papers('4712'), named);
          const review = await at.save(await at.open(), {}, 'review');
          assert.equal(review.status, 200, review.text.slice(0, 2500));
          const done = await w.toEnd(at, await at.yes(review));
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 900),
          );
          assert.deepEqual(await w.net(), { '1100': 120000, '3900': -120000 });
          const [{ id }] = (await w.asOwner<{ id: string }>(
            "SELECT record_id AS id FROM platform.open_item_carry_ins WHERE legacy_number='INV-71'",
          )) as [{ id: string }];
          // The invoice names the bulb that Aspen calls 4712.
          assert.match((await w.record(INVOICE, id)).text, /Rosetta/u);
        });

        await t.test('on their own page the rate is read first', async () => {
          await useOtherCurrencies(w.pool, COMPANY, {
            USD: [['2026-01-14', '1.37']],
          });
          const page = await w.brought(
            INVOICE,
            [HEAD, ['Aspen', 'USD-1', '2025-11-20', '2025-12-20', '1000.00']],
            inUsd,
          );
          assert.match(
            page.text,
            /USD 1,?000\.00 at 1\.37 of 2026-01-14: CAD 1,?370\.00/u,
            page.text.slice(0, 2500),
          );
        });
      },
      A_GARDEN,
    ),
);
