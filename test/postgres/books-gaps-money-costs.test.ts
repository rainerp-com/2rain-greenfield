// postgres-suite: postgres-871 (estimate 60 s)
/**
 * BANK-RULES-1: money is moved between two own accounts also in a company whose journal
 * lines name what they cost. The Post of such a journal takes only a yes that comes from
 * the server's own review, and one yes of the person covers it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps, cellsOf } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { harbour, LOG, LOG_COSTS } from '../helpers/row-rule-designs.js';

test(
  'money is moved where the lines of a journal name what they cost',
  { timeout: 600_000 },
  async () => {
    const chain = [...harbour, LOG_COSTS];
    const move = bookButton(chain, LOG, 'moveMoney', 'Bring money to the till');
    await withMonthlyBooks(
      'books-gaps-money-costs',
      [...chain, move.button],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const day = firstOf(-1);
        const record = randomUUID();
        await g.done(`${LOG}_create`, {
          recordId: record,
          legalEntityId: COMPANY,
          relations: {},
          values: { [`northstar.app:field.${LOG}_place`]: 'North pier 7' },
        });
        await f.write(COMPANY, firstOf(-2), [
          ['1010', 'D', 100_000],
          ['3000', 'C', 100_000],
        ]);
        const at = g.at(LOG, record, move.actionId);
        const review = await at.review({
          company: COMPANY,
          from: '1010',
          to: '1000',
          amount: '400',
          currency: 'CAD',
          day,
          words: '',
        });
        assert.equal(review.status, 200, review.text.slice(0, 600));
        assert.deepEqual(cellsOf(review.html).slice(-2), [
          ['1000 Till', '400.00', ''],
          ['1010 Bank', '', '400.00'],
        ]);
        const key = randomUUID();
        const done = await at.yes(review, key);
        assert.match(
          done.text,
          /The money is booked/u,
          done.text.slice(0, 600),
        );
        await at.yes(review, key);
        assert.deepEqual((await g.entries()).slice(1), [
          `2 ${day} manual 1000D40000 1010C40000`,
        ]);
      },
    );
  },
);
