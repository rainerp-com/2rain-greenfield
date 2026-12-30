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
  differenceWords,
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

void test('of a credit only what is known is said, and five pairs by name', () => {
  const ids = Array.from({ length: 7 }, (_, n) => `c${String(n)}`);
  const names = new Map(ids.map((id, n) => [id, `Pier ${String(n)}`]));
  const paper = { seller: 'c0', buyer: 'c1', number: 'I-1', billNumber: 'B-1' };
  const answer = {
    currency: 'CAD',
    from: '2026-01-01',
    through: '2026-12-31',
    owed: [],
    unset: [],
    linked: [],
    unread: ids.slice(1).map((id) => ['c0', id]),
    gone: ['Berth charge'],
    goods: {
      held: '0.00',
      lost: '0.00',
      left: [
        { ...paper, why: 'credited', sold: '400.00', bought: '0.00' },
        { ...paper, why: 'credited', sold: '0.00', bought: '70.00' },
        { ...paper, why: 'credited', sold: '80.00', bought: '60.00' },
      ],
      loose: [
        { seller: 'c0', buyer: 'c1', side: 'buyer', amount: '400.00' },
        { seller: 'c0', buyer: 'c1', side: 'seller', amount: '30.00' },
        { seller: 'c0', buyer: 'c2', side: 'buyer', amount: '-9.00' },
      ],
      standing: { lost: [], stocked: [], twice: [] },
    },
  } as never;
  const words = differenceWords(answer, { names } as never).join('\n');
  const NO_KIND = /No kind of invoice becomes a bill in another company now/u;
  assert.doesNotMatch(words, NO_KIND);
  assert.match(
    differenceWords(
      { ...(answer as object), noKind: true } as never,
      {
        names,
      } as never,
    ).join('\n'),
    NO_KIND,
  );
  assert.match(words, /Pier 0 to Pier 5 and 1 more\. If/u);
  assert.doesNotMatch(words, /[^\d]0\.00/u);
  for (const said of [
    /so sales are too low by 400\.00\./u,
    /so costs are too low by 70\.00\./u,
    /so sales are too low by 80\.00 and costs by 60\.00\./u,
    /Papers of the kind “Berth charge” .*Nothing of them is taken out/u,
    /Pier 1 has 400\.00 CAD of credits from Pier 0.*no bill the two companies share.*costs are too low/u,
    /Pier 0 has 30\.00 CAD of credits to Pier 1.*no invoice the two companies share.*sales are too low/u,
    /Pier 2 took back 9\.00 CAD of credits from Pier 0.*costs are too high/u,
  ])
    assert.match(words, said);
  const says = differenceRows(answer, { names } as never).map((row) =>
    ['first_says', 'second_says', 'difference'].map(
      (end) =>
        Object.entries(row).find(([id]) => id.endsWith(end))?.[1] ?? null,
    ),
  );
  assert.deepEqual(says, [
    ['400.00', null, null],
    [null, '70.00', null],
    ['80.00', '60.00', '20.00'],
    [null, '400.00', null],
    ['30.00', null, null],
    [null, '-9.00', null],
  ]);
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
