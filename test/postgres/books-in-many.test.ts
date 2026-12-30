// postgres-suite: postgres-866 (estimate 600 s)
/**
 * BOOKS-IN-1: a thousand entries come in from one list. Seven are wrong, each in
 * its own way, and are named; the others are posted, debit equal to credit and
 * each account what the list says; one press takes all of them back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { workbook, type Cell } from '../helpers/workbook.js';

const ENTRIES = Number(process.env.BOOKS_IN_ENTRIES ?? 1_000);

test(
  'a thousand entries, seven of them wrong, and all of them back',
  { timeout: 1_700_000 },
  async (t) => {
    await withBooksIn('books-in-many', [entriesPage()], async (w) => {
      const months = [-4, -3, -2, -1].map(firstOf);
      const rows: Cell[][] = [];
      const sums: Record<string, number> = {};
      const wrong = new Map<number, string>([
        [101, 'closed'],
        [202, 'ten'],
        [303, 'cent'],
        [404, 'missing'],
        [505, 'missing'],
        [606, 'papers'],
        [707, 'day'],
      ]);
      for (let n = 1; n <= ENTRIES; n++) {
        const kind = wrong.get(n);
        const day =
          kind === 'closed'
            ? firstOf(-6)
            : kind === 'day'
              ? '2026-02-31'
              : months[n % months.length]!.replace(
                  /..$/u,
                  String((n % 28) + 1).padStart(2, '0'),
                );
        const cents = 1_000 + n * 37;
        const legs: [string, 'D' | 'C', number][] =
          n % 3 === 0
            ? [
                ['6000', 'D', cents - 500],
                ['6100', 'D', 500],
                ['1010', 'C', cents],
              ]
            : n % 3 === 1
              ? [
                  ['1010', 'D', cents],
                  ['4000', 'C', cents],
                ]
              : [
                  ['6000', 'D', cents - 700],
                  ['6100', 'D', 700],
                  ['1000', 'C', 300],
                  ['1010', 'C', cents - 300],
                ];
        if (kind === 'ten') legs[0]![2] += 1_000;
        if (kind === 'cent') legs[0]![2] -= 1;
        if (kind === 'missing') legs[0]![0] = `90${String(n)}`;
        if (kind === 'papers') legs[0]![0] = '1100';
        for (const [account, side, amount] of legs) {
          if (!kind)
            sums[account] =
              (sums[account] ?? 0) + (side === 'D' ? amount : -amount);
          const text = (amount / 100).toFixed(2);
          rows.push([
            `E-${String(n)}`,
            day,
            `Entry ${String(n)}`,
            account,
            side === 'D' ? text : '',
            side === 'C' ? text : '',
          ]);
        }
      }
      await w.closeThrough(
        new Date(Date.parse(firstOf(-5)) - 86_400_000)
          .toISOString()
          .slice(0, 10),
      );
      const file = workbook([
        {
          name: 'Journal',
          rows: [
            ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
            ...rows,
          ],
        },
      ]);
      const took = async <T>(what: string, run: () => Promise<T>) => {
        const began = performance.now();
        const value = await run();
        t.diagnostic(
          `${what}: ${((performance.now() - began) / 1000).toFixed(0)} s`,
        );
        return value;
      };
      const read = await w.upload(JOURNAL, file, 'journal.xlsx');
      const cad = Object.fromEntries(
        [...read.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
          name!,
          'CAD',
        ]),
      );
      const page = await took('check', async () =>
        w.settle(
          JOURNAL,
          await w.postForm(JOURNAL, { ...w.columnsOf(read.html), ...cad }),
        ),
      );
      const text = words(page.html);
      assert.match(text, /993 of 1,000 can be saved/u);
      for (const one of [
        /The books are closed through/u,
        /10\.00 CAD of credit is missing/u,
        /0\.01 CAD of debit is missing/u,
        /there is no account 90404/u,
        /there is no account 90505/u,
        /account 1100 is written by invoices/u,
        /2026-02-31/u,
      ])
        assert.match(text, one);
      assert.equal(await w.entryCount(), 0);
      const done = await took('write', async () =>
        w.settle(JOURNAL, await w.pressJob(JOURNAL, page, 'begin')),
      );
      assert.match(words(done.html), /Saved: 993\. Not saved: 7\./u);
      assert.equal(await w.entryCount(), 993);
      const now = await w.balances();
      assert.deepEqual(
        now,
        Object.fromEntries(
          Object.entries(sums).map(([code, sum]) => [code, String(sum)]),
        ),
      );
      assert.equal(
        Object.values(now).reduce((sum, one) => sum + BigInt(one), 0n),
        0n,
      );
      const undo = await w.postForm(JOURNAL, {
        importAction: 'takeBack',
        importId: done.jobId,
      });
      const back = await took('taken back', async () =>
        w.settle(JOURNAL, await w.pressJob(JOURNAL, undo, 'begin')),
      );
      assert.match(words(back.html), /Taken back: 993\. Stay: 0\./u);
      assert.equal(await w.entryCount(), 1_986, 'an entry was deleted');
      for (const [code, sum] of Object.entries(await w.balances()))
        assert.equal(sum, '0', code);
    });
  },
);
