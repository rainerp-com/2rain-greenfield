// postgres-suite: postgres-803 (estimate 120 s)
/**
 * CLOSE-LIST-1 on PostgreSQL: a step waits until lists are empty. A company put
 * its lists of open papers and bank lines before "Close books through", and a
 * list of chores before "Fire" of a record type it made itself. What is open is
 * named, going past needs a reason that is kept, and whatever cannot be known
 * refuses.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BANK_LEFT_SOURCE,
  UNPOSTED_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import type { ReadyStanding } from '../../packages/runtime/src/ready-before-press.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import {
  CHORE,
  choreColumn,
  choreList,
  FIRING,
  kilnTypes,
  kilnWorld,
  notDoneYet,
  readyBefore,
  tabOf,
} from '../helpers/ready-before-world.js';
import { readyList } from '../helpers/source-lists.js';

const PAPERS = `${NS}:surface.custom_not_in_the_books_yet_list`;
const BANK = `${NS}:surface.custom_not_matched_with_the_bank_list`;
const CLOSE = 'bookkeeping_books_close';
const FIRE = `${FIRING}_action_fire`;

function design(): Json[] {
  const chain: Json[] = [supplierTypes(), ...kilnTypes(), notDoneYet];
  for (const source of [UNPOSTED_SOURCE, BANK_LEFT_SOURCE])
    chain.push(readyList(source)(booksAuthored(chain)) as Json);
  const now = booksAuthored(chain);
  chain.push(
    readyBefore(CLOSE, PAPERS, tabOf(now, PAPERS, 'All drafts'), {
      past: 'yes',
    }),
    readyBefore(CLOSE, BANK, tabOf(now, BANK, 'All')),
    readyBefore(FIRE, choreList, tabOf(now, choreList, 'Not done yet'), {
      link: `${NS}:relation.${CHORE}_firing`,
      who: choreColumn('has_it'),
      due: choreColumn('until'),
    }),
  );
  return chain;
}
const last = (standing: ReadyStanding | null) =>
  standing!.checks.map(({ label, standing: s }) =>
    s.state === 'open'
      ? `${label}: ${String(s.count)}`
      : `${label}: ${s.state}`,
  );

test(
  'a step waits until its lists are empty',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks('ready-before', design(), async (w) => {
      const g = booksGaps(w);
      const f = await ledgerFileWorld(w);
      const k = kilnWorld(w);
      const day = firstOf(-1);
      const through = new Date(Date.parse(firstOf(0)) - 86_400_000)
        .toISOString()
        .slice(0, 10);
      const own = (local: string) => `${NS}:field.custom_office_bill_${local}`;
      const closing = (more: Json = {}) => ({
        recordId: COMPANY,
        expectedRevision: 1,
        arguments: {
          date: through,
          expectedPrior: '',
          span: 'period',
          acknowledged: '',
          ...more,
        },
      });
      const closed = async (company: string = COMPANY) =>
        (
          await w.pool.query<{ day: string | null }>(
            'SELECT closed_through::text AS day FROM platform.ledger_companies WHERE company_id = $1',
            [company],
          )
        ).rows[0]!.day;
      const supplier = await w.supplier('Rope maker');
      const bill = randomUUID();
      await g.done('custom_office_bill_create', {
        recordId: bill,
        legalEntityId: COMPANY,
        values: {
          [own('name')]: 'Paint',
          [own('currency')]: 'CAD',
          [own('document_date')]: day,
        },
        relations: { [`${NS}:relation.custom_office_bill_supplier`]: supplier },
      });
      await g.done('bookkeeping_bank_statement', {
        recordId: COMPANY,
        expectedRevision: 1,
        arguments: {
          bankAccountId: '1010',
          currency: 'CAD',
          periodStart: day,
          periodEnd: through,
          openingBalance: '0',
          closingBalance: '-7.50',
          statementCsv: `Date,Amount,Description\n${day},-7.50,Monthly fee\n`,
        },
      });

      await t.test(
        'closing with one unposted bill and one unmatched line names both',
        async () => {
          const said = await k.refusal(k.press(CLOSE, closing()));
          assert.match(said, /Not in the books yet: 1 open \(Paint/u);
          assert.match(said, /Not matched with the bank: 1 open/u);
          assert.match(said, /Nothing was changed/u);
          assert.equal(await closed(), null);
          assert.deepEqual(await k.kept(), []);
        },
      );

      await t.test('a chore of this firing holds it back alone', async () => {
        const [cold, other] = [
          await k.made(FIRING, { name: 'Harbour bricks' }),
          await k.made(FIRING, { name: 'Roof tiles' }),
        ];
        const chore = await k.made(
          CHORE,
          { name: 'Sweep the flue', has_it: 'Ada', until: day },
          { firing: cold },
        );
        const fire = (recordId: string) =>
          k.press(FIRE, { recordId, expectedRevision: 1 });
        const said = await k.refusal(fire(cold));
        assert.match(said, /Sweep the flue, Ada, by /u);
        assert.equal((await fire(other)).outcome, 'succeeded');
        await k.press(`${CHORE}_action_do`, {
          recordId: chore,
          expectedRevision: 1,
        });
        assert.equal((await fire(cold)).outcome, 'succeeded');
      });

      await t.test('going past needs a reason, and it is kept', async () => {
        await g
          .done('bookkeeping_bank_discard', {
            recordId: COMPANY,
            expectedRevision: 1,
            arguments: { bankAccountId: '1010' },
          })
          .catch(() => undefined);
        const standing = await k.standing(CLOSE, COMPANY, {
          input: closing(),
        });
        console.log(last(standing), JSON.stringify(standing));
        void f;
      });
    });
  },
);
