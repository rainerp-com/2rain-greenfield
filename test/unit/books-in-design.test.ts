/**
 * BOOKS-IN-1: what a company may say of a list of entries, and how an amount in
 * two columns is read. No database is needed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  FILE_IMPORT_ENTRIES_OPERATION_READER,
  fileImportDesignProblem,
  type FileImportDeclaration,
} from '../../packages/canonical-model/src/file-import.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  fileImportOffers,
  fileImportSentences,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import {
  placeOfTotal,
  sideColumn,
  sideFields,
  twoSided,
} from '../../packages/postgres-provider/src/two-sided-amount.js';
import {
  fileCard,
  fileOfWords,
  notReadAnswer,
} from '../../packages/operations-agent/src/file-plan.js';
import type {
  FileImportState,
  FileJobState,
} from '../../packages/runtime/src/record-file-import.js';
import { entriesPage } from '../helpers/books-in-designs.js';
import {
  BILL_TYPE,
  booksAuthored,
  DRAFT,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';

const f = (name: string) => `${NS}:field.bookkeeping_draft_${name}`;

test('journals take a list only with their lines and their step', () => {
  const base = booksAuthored([]);
  const offers = fileImportOffers(base).filter(
    ({ entityId }) => entityId === DRAFT,
  );
  assert.deepEqual(
    offers.map(({ step }) => step?.label),
    [
      'Post it with its lines',
      'Bring in as the balances when the books start',
      'Bring in as old books, month by month',
    ],
    'a journal is offered without being posted, or not at all',
  );
  // What the step or the ledger writes is no column.
  const columns = offers[0]!.columns.map(({ column }) => column);
  assert.ok(!columns.includes(f('line_number')));
  assert.ok(!columns.includes(f('reverse_on')));
  const design = booksAuthored([entriesPage()]);
  const [page] = design.fileImports as FileImportDeclaration[];
  assert.ok(page?.step && page.lines && page.sides && page.fixed);
  const said = (more: Partial<FileImportDeclaration>) =>
    fileImportDesignProblem(base, { ...page, ...more });
  assert.equal(said({}), null);
  assert.match(said({ lines: undefined })!, /acts on a record with its lines/u);
  assert.match(said({ same: undefined })!, /by which columns rows belong/u);
  assert.match(
    said({ same: { ...page.same!, then: 'replace' } })!,
    /not replaced by a row/u,
  );
  assert.match(
    said({ fixed: [{ column: f('kind'), value: 'nothing' }] })!,
    /has no “nothing”/u,
  );
  assert.match(
    said({
      fixed: [...page.fixed, { column: f('memo'), value: 'Same' }],
    })!,
    /said once and is no column/u,
  );
  assert.match(
    said({ sides: { amount: f('line_amount'), side: f('kind') } })!,
    /exactly two choices/u,
  );
  // A step that wants something of each record is none for its lines.
  const sentences = fileImportSentences(base, design).join(' ');
  for (const one of [
    /Every record it makes has: “Kind” Manual/u,
    /“Debit” and “Credit”, or in one column where a minus says the second/u,
    /Then each record does “Post it with its lines”/u,
    /posts the exact opposite of each on its own day/u,
    /can bring in any number of them with one yes, after reading how many there are, what they come to and a few of them as examples/u,
  ])
    assert.match(sentences, one);
  assert.doesNotMatch(sentences, /up to 100 at once|after reading every row/u);
  const floors = (source: Record<string, unknown>) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(floors(design).includes(FILE_IMPORT_ENTRIES_OPERATION_READER));
  assert.ok(!floors(base).includes(FILE_IMPORT_ENTRIES_OPERATION_READER));
  // Taken off, nothing of it stays.
  assert.equal(
    booksAuthored([
      entriesPage(),
      { kind: 'declareFileImport', entity: DRAFT, take: false },
    ]).fileImports,
    undefined,
  );
});

test('a paper with lines is issued from a list, but not one that waits for a second yes', () => {
  const issues = (chain: Record<string, unknown>[]) =>
    fileImportOffers(booksAuthored(chain)).some(
      ({ entityId, step }) => entityId === BILL_TYPE && step !== undefined,
    );
  assert.ok(issues([supplierTypes()]));
  assert.ok(
    !issues([
      supplierTypes(),
      { kind: 'requireApproval', entity: BILL_TYPE, action: 'Issue' },
    ]),
    'one yes over a list would pass the second person by',
  );
});

test('the card of taking back tells the entries of a closed month from the others', () => {
  const said = (undo: NonNullable<FileJobState['undo']>) =>
    fileCard(
      {
        stage: 'job',
        job: {
          jobId: 'j',
          name: 'may.xlsx',
          state: 'shown',
          undo: true,
          total: 7,
          done: 0,
          skipped: 0,
          failed: 0,
          rest: 0,
          madeAt: '',
        },
        undo,
      },
      'journals',
    )!.sentence;
  assert.match(
    said({
      records: 7,
      how: 'Each on its own day.',
      later: { records: 2, day: '2026-06-01', how: 'Posted on 1 June 2026.' },
      moves: [{ currency: 'CAD', total: '70' }],
    }),
    /back: 7 records\. 5 of them: Each on its own day\. 2 of them stayed because the month was closed: Posted on 1 June 2026\. Together 70 CAD is undone$/u,
  );
  // Without a step the records are archived, as before.
  assert.match(said({ records: 7 }), /What the file made is archived/u);
});

const SIDES = { amount: 'amount', side: 'side' };
const options = [
  { optionId: 'in', label: 'In' },
  { optionId: 'out', label: 'Out' },
];
const own = [
  { fieldId: 'name', label: 'Name', kind: 'textFieldType', required: true },
  {
    fieldId: 'side',
    label: 'Side',
    kind: 'enumFieldType',
    required: true,
    options,
  },
  {
    fieldId: 'amount',
    label: 'Amount',
    kind: 'moneyFieldType',
    required: true,
    currency: null,
  },
];
const fields = new Map(
  [...own, ...sideFields(own, SIDES)].map((one) => [one.fieldId, one]),
);
const read = (
  rows: string[][],
  choices: (string | null)[],
  currencies?: (string | null)[],
  problems: { at: number; column: number; reason: string }[] = [],
) =>
  twoSided(
    { headers: rows[0]!, rows: rows.slice(1), words: rows.slice(1), problems },
    choices,
    currencies,
    SIDES,
    fields,
  );

test('two columns, or one with a sign, are one amount and its choice', () => {
  const [first, second, signed] = [
    sideColumn(SIDES, 0),
    sideColumn(SIDES, 1),
    sideColumn(SIDES, 'signed'),
  ];
  assert.deepEqual(
    sideFields(own, SIDES).map(({ label, required }) => [label, required]),
    [
      ['In', false],
      ['Out', false],
      ['Amount, where a minus is Out', false],
    ],
  );
  const two = read(
    [
      ['Who', 'Got', 'Gave'],
      ['a', '5', '0.00'],
      ['b', '', '7'],
      ['c', '1', '2'],
      ['d', '0', ''],
      ['e', '-3', ''],
    ],
    ['name', first, second],
    [null, 'CAD', 'CAD'],
  )!;
  assert.deepEqual(two.rows, [
    ['a', 'In', '5'],
    ['b', 'Out', '7'],
    ['c', 'In', '1'],
    ['c', 'Out', '2'],
    ['e', 'In', '-3'],
  ]);
  assert.deepEqual(two.choices, ['name', 'side', 'amount']);
  assert.deepEqual(two.currencies, [null, null, 'CAD']);
  assert.deepEqual(two.none, [3], 'a row with nothing on either side is lost');
  assert.equal(two.problems.length, 1);
  assert.match(two.problems[0]!.reason, /belongs on the other side/u);
  assert.deepEqual(two.stops, []);
  const one = read(
    [
      ['Who', 'Sum'],
      ['a', '5.5'],
      ['b', '-7'],
    ],
    ['name', signed],
  )!;
  assert.deepEqual(one.rows, [
    ['a', 'In', '5.5'],
    ['b', 'Out', '7'],
  ]);
  // A cell nobody can read keeps its reason, and is not taken for nothing.
  const odd = read(
    [
      ['Who', 'Got', 'Gave'],
      ['a', 'x', ''],
    ],
    ['name', first, second],
    undefined,
    [{ at: 0, column: 1, reason: 'no number' }],
  )!;
  assert.deepEqual(odd.problems, [{ at: 0, column: 2, reason: 'no number' }]);
  const stops = (...choices: (string | null)[]) =>
    read(
      [
        ['A', 'B', 'C'],
        ['a', '1', '2'],
      ],
      choices,
      [null, 'CAD', 'USD'],
    )?.stops[0];
  assert.match(stops('name', first, null)!, /which column holds Out too/u);
  assert.match(stops('name', signed, first)!, /said twice/u);
  assert.match(stops('name', first, second)!, /in one currency/u);
  assert.equal(stops('name', 'side', 'amount'), undefined);
  // A total of one side is held against the column that has it.
  assert.equal(placeOfTotal(['name', first, second], SIDES, second), 2);
  assert.equal(placeOfTotal(['name', signed], SIDES, second), 1);
  assert.equal(placeOfTotal(['name', 'side', 'amount'], SIDES, first), 2);
  assert.equal(placeOfTotal(['name'], SIDES, first), -1);
});

test('moving over goes by what a type declares, under any name', () => {
  // The journals of a company that calls them something else: every name of the
  // type is another one, and nothing of the program is told.
  const renamed = JSON.parse(
    JSON.stringify(booksAuthored([])).replaceAll(
      'bookkeeping_draft',
      'custom_harbour_note',
    ),
  ) as ReturnType<typeof booksAuthored>;
  const offers = fileImportOffers(renamed).filter(
    ({ entityId, starts }) =>
      starts && entityId === `${NS}:entity.custom_harbour_note`,
  );
  assert.deepEqual(
    offers.map(({ step, starts }) => [step?.kind, starts?.title]),
    [
      [undefined, 'Entries from a file'],
      ['openBooks', 'Balances when the books start'],
      ['oldBooks', 'Old books by month'],
    ],
  );
  const months = offers[2]!.starts!;
  assert.deepEqual(
    months.columns!.map(({ label, month }) => [label, month]),
    [
      ['Month', true],
      ['Account', undefined],
      ['Debit or credit', undefined],
      ['Amount', undefined],
      [undefined, undefined],
    ],
  );
  assert.equal(
    fileImportDesignProblem(renamed, {
      ...months,
      entityId: offers[2]!.entityId,
    } as FileImportDeclaration),
    null,
  );
  // The engines, the block and the ledger's part name no type, page or company.
  for (const file of [
    'packages/postgres-provider/src/opening-balances-step.ts',
    'packages/postgres-provider/src/old-books-step.ts',
    'packages/postgres-provider/src/account-put-step.ts',
    'packages/postgres-provider/src/two-sided-amount.ts',
    'packages/postgres-provider/src/file-rows.ts',
    'packages/postgres-provider/src/file-import-jobs.ts',
    'packages/canonical-model/src/journal-row-step.ts',
    'packages/canonical-model/src/account-row-step.ts',
    'db/migrations/0444_moving_over.sql',
  ])
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /northstar\.app|bookkeeping_|custom_[a-z]|Old books by month['"`]\s*\)/u,
      `${file} names a type`,
    );
});

test('the chat asks what the whole list is, and takes no other answer', () => {
  const match = {
    stage: 'match',
    fields: [{ fieldId: 'month', label: 'Month' }],
    columns: [
      {
        header: 'Month',
        example: '2026-01',
        proposal: { kind: 'field', fieldId: 'month' },
      },
    ],
    money: [],
    rows: 3,
    missing: [],
    ways: {
      label: 'What the list has for each month',
      choices: [
        { id: 'stood', label: 'Where each account stood' },
        { id: 'moved', label: 'What moved' },
      ],
    },
  } as unknown as Extract<FileImportState, { stage: 'match' }>;
  const asked = JSON.stringify(notReadAnswer('old.xlsx', 'journals', match));
  assert.match(asked, /"way":\{"about":"What the list has for each month"/u);
  assert.match(asked, /"id":"moved"/u);
  const file = { name: 'old.xlsx', job: 'j', sheets: [] };
  const read = (way: string) =>
    fileOfWords(file as never, { way } as never, match as never);
  assert.equal(read('moved').way, 'moved');
  assert.throws(
    () => read('both'),
    /way: one of stood \(Where each account stood\)/u,
  );
});
