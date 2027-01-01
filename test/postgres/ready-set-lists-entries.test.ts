// postgres-suite: postgres-800 (estimate 170 s)
/**
 * BOOKS-START-1, slice 3: a set of a company's own that brings in ordinary
 * entries, alone and beside balances, over books that somebody began by hand.
 * What its own lists brought in never holds it, also halfway and in a later run;
 * an invoice of the company's own does, and only that one is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ReadySet } from '../../packages/canonical-model/src/ready-set.js';
import { COMPANY } from '../agent/agent-world.js';
import { JOURNAL, pageStep } from '../helpers/moving-over-world.js';
import { dayByHand, ownInvoice } from '../helpers/ready-set-lists-own.js';
import {
  LISTS_ID,
  saved,
  withLists,
} from '../helpers/ready-set-lists-world.js';

const step = (
  stepId: string,
  label: string,
  act: 'openBooks' | 'postJournal',
): ReadySet['steps'][number] => ({
  stepId,
  label,
  act,
  lists: true,
  answers: [],
});
const WITH_ENTRIES = {
  setId: LISTS_ID.replace('open_with_lists', 'with_entries'),
  label: 'Balances and entries of the old books',
  about: 'What the old books of a yard hold, and what came after.',
  status: 'active',
  questions: [],
  steps: [
    step('balances', 'Balances', 'openBooks'),
    step('entries', 'Entries', 'postJournal'),
  ],
} satisfies ReadySet;
const BALANCES = [
  ['Account', 'Debit', 'Credit'],
  ['1010', '5,000.00', ''],
  ['3000', '', '5,000.00'],
];
const ENTRIES = [
  ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
  ['1', '2026-01-16', 'Rent', '6000', '350.00', ''],
  ['1', '2026-01-16', 'Rent', '1010', '', '350.00'],
  ['2', '2026-01-17', 'Sales', '1010', '120.00', ''],
  ['2', '2026-01-17', 'Sales', '4000', '', '120.00'],
];
const POSTED = { '1010': -23000, '4000': -12000, '6000': 35000 };
const BOTH = { '1010': 477000, '3000': -500000, '4000': -12000, '6000': 35000 };

test(
  'the entries a set brought in are no reason to keep it',
  { timeout: 600_000 },
  async (t) =>
    withLists(
      'ready-set-lists-entries',
      async (w) => {
        const aspen = await w.party('C-01', 'Aspen');
        const at = w.set(undefined, COMPANY, WITH_ENTRIES.setId);
        await dayByHand(w, '2026-01-15');
        for (const [code, kind, label] of [
          ['1010', 'cash', 'Bank'],
          ['1100', 'receivable', 'Customers'],
          ['3000', 'owner_equity', 'Owner'],
          ['3900', 'opening_balance', 'Opening balance equity'],
          ['4000', 'revenue', 'Sales'],
          ['6000', 'expense', 'Rent'],
        ] as const)
          await w.put(code, kind, label);
        const begin = async (
          lists: Readonly<Record<string, readonly (readonly string[])[]>>,
        ) => {
          for (const [which, rows] of Object.entries(lists))
            await w.give(at, await at.open(), which, rows);
          const review = await at.save(await at.open(), {}, 'review');
          assert.equal(review.status, 200, review.text.slice(0, 2500));
          const done = await w.toEnd(at, await at.yes(review));
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 900),
          );
        };
        const goesWhole = async () => {
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 200, asked.text.slice(0, 2500));
          const gone = await w.toEnd(at, await at.yesBack(asked));
          assert.match(gone.text, /taken back/iu, gone.text.slice(0, 1500));
          assert.deepEqual(await w.net(), {});
        };

        await t.test('entries alone go back whole', async () => {
          await begin({ entries: ENTRIES });
          assert.deepEqual(await w.net(), POSTED);
          await goesWhole();
        });

        await t.test('entries and balances, in a later run', async () => {
          await begin({ balances: BALANCES, entries: ENTRIES });
          assert.deepEqual(await w.net(), BOTH);
          await goesWhole();
        });

        await t.test('beside an own invoice only that is named', async () => {
          await begin({ balances: BALANCES, entries: ENTRIES });
          await ownInvoice(w, aspen);
          const now = { ...BOTH, '1100': 9999, '4000': -21999 };
          assert.deepEqual(await w.net(), now);
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 422, asked.text.slice(0, 2500));
          assert.match(
            asked.text,
            /In the books stands what does not go with this: journal entry \d+ of 2026-01-20\. This company/u,
            asked.text.slice(0, 2500),
          );
          assert.doesNotMatch(asked.text, /Yes, take it back/u);
          assert.deepEqual(await w.net(), now);
        });
      },
      // Entries are what a list of journals is when none is there yet.
      [pageStep(JOURNAL)],
      [saved(WITH_ENTRIES)],
    ),
);
