/**
 * TOGETHER-1, without a database: when several companies can be read as one,
 * which lists can place their accounts, what a company chooses on the form and
 * changes there again, and what an approver reads of a bill over several
 * companies. Every type here is made up by the test.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineSourceIndex,
  engineCatalogue,
} from '../../packages/canonical-model/src/engine-sources.js';
import { openPapersOf } from '../../packages/canonical-model/src/open-item-history.js';
import {
  sharedLineLists,
  TOGETHER_LINES_SOURCE,
  TOGETHER_SOURCE,
  togetherSources,
} from '../../packages/canonical-model/src/together-sources.js';
import {
  differenceRows,
  sumOf,
} from '../../packages/postgres-provider/src/together-source-read.js';
import { companyNamesAnd } from '../../packages/postgres-provider/src/together-words.js';
import {
  baseAuthored,
  booksAuthored,
} from '../helpers/monthly-books-designs.js';
import { placesType, togetherReport } from '../helpers/together-designs.js';

type Json = Record<string, unknown>;
const field = (label: string, type = 'text', required = true) => ({
  label,
  type,
  required,
  ...(type === 'choice' && { options: ['Boats', 'Ropes'] }),
});
const type = (label: string, ...fields: Json[]): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const labels = (...changes: Json[]) =>
  [...sharedLineLists(booksAuthored(changes as never)).values()].map(
    ({ label }) => label,
  );

void test('a company that has no such list is offered nothing', () => {
  const plain = baseAuthored();
  assert.deepEqual(togetherSources(plain), []);
  assert.equal(engineSourceIndex(plain).of(TOGETHER_SOURCE), undefined);
});

void test('any own list of an account and a line will do, and no other', () => {
  assert.deepEqual(labels(placesType()), [
    'Tide mark: “Number” stands on “Stands on”',
    'Tide mark: “Stands on” stands on “Number”',
  ]);
  // The line may be a choice; then only the text can be the account.
  assert.deepEqual(
    labels(type('Berth place', field('Number'), field('Line', 'choice'))),
    ['Berth place: “Number” stands on “Line”'],
  );
  // One of the two left empty would place an account on nothing.
  assert.deepEqual(
    labels(type('Half', field('Number'), field('Line', 'text', false))),
    [],
  );
  assert.deepEqual(
    labels(type('More', field('Number'), field('Line'), field('Third'))),
    [],
  );
});

void test('its sources are well formed, and a report names its list once', () => {
  const made = booksAuthored([placesType()] as never);
  const { problems, sources } = engineCatalogue(made);
  assert.deepEqual(problems, []);
  assert.equal(sources.get(TOGETHER_LINES_SOURCE)?.companies, 'several');
  const report = togetherReport([placesType()], 'income_together', {
    label: 'As one',
  });
  assert.match(JSON.stringify(report), /shared_lines/u);
  assert.throws(
    () =>
      togetherReport([placesType()], 'income_together', {
        label: 'As one',
        chosen0: '',
      }),
    /Say first: “Accounts stand on the shared lines of”/u,
  );
});

void test('what papers had open on a day: a withdrawn one until its day', () => {
  const item = (recordId: string, total: bigint, from: string, gone?: string) =>
    ({
      key: `t/${recordId}`,
      entityId: 't',
      recordId,
      partyId: 'p',
      partyTitle: 'P',
      label: 'T',
      number: recordId.toUpperCase(),
      side: 'debit',
      currency: 'CAD',
      dueDate: null,
      total,
      from,
      withdrawn: gone ?? null,
    }) as const;
  const history = {
    scale: 2,
    applications: [],
    items: [
      item('a', 314_00n, '2026-03-02'),
      item('b', 50_00n, '2026-02-10', '2026-03-05'),
      item('c', 9_99n, '2026-03-03'),
    ],
  };
  const both = new Set(['a', 'b']);
  assert.deepEqual(
    [...openPapersOf(history, '2026-03-04', both).values()].map(
      ({ number, amount }) => [number, amount],
    ),
    [
      ['A', '314.00'],
      ['B', '50.00'],
    ],
  );
});

void test('the whole difference has a row wherever the papers do not add up to it', () => {
  const names = new Map([
    ['n', 'North'],
    ['s', 'South'],
  ]);
  const rows = (owedByBuyer: string) =>
    differenceRows(
      {
        currency: 'CAD',
        owed: [],
        unset: [],
        goods: null,
        linked: [
          {
            seller: 'n',
            buyer: 's',
            taken: owedByBuyer,
            owedToSeller: '300.00',
            owedByBuyer,
            difference: '1.00',
            papers: [
              {
                invoice: { number: 'A', open: '10.00' },
                bill: { number: 'B', open: '0' },
              },
            ],
          },
        ],
      } as never,
      { names } as never,
    ).length;
  // 10.00 of a paper, and 14.00 in all: a credit names no paper.
  assert.equal(rows('286.00'), 2);
  assert.equal(rows('290.00'), 1);
});

void test('amounts add up to the cent, and two companies of one name stay two', () => {
  assert.equal(sumOf('0.10', '0.20'), '0.30');
  assert.equal(sumOf('-512.50', '500.00'), '-12.50');
  assert.equal(sumOf('9007199254740993.01', '0.01'), '9007199254740993.02');
  assert.deepEqual(
    [
      ...companyNamesAnd([
        { id: '1', name: 'Pier', code: 'P1' },
        { id: '2', name: 'Pier', code: 'P2' },
        { id: '3', name: 'Quay', code: 'Q' },
      ]).values(),
    ],
    ['Pier (P1)', 'Pier (P2)', 'Quay'],
  );
});
