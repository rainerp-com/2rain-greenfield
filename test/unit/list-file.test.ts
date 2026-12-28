import assert from 'node:assert/strict';
import test from 'node:test';

import {
  declaredListCsv,
  NO_RECORD,
  startsFormula,
  viewOf,
  declaredListParameters,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import {
  fileDay,
  LIST_FILE_DATES,
  LIST_FILE_SURFACE_READER,
  surfacesWriteFiles,
  writesFile,
} from '../../packages/canonical-model/src/list-file.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { textOfPayment } from '../../packages/canonical-model/src/link-start.js';
import {
  APPROVED_ISSUE_OPERATION_READER,
  declaresApprovedIssue,
} from '../../packages/canonical-model/src/move-approval.js';
import {
  OPERATION_READER_RUNGS,
  SURFACE_READER_RUNGS,
} from '../../packages/canonical-model/src/reader-rungs.js';
import { SOURCE_LIST_SURFACE_READER } from '../../packages/canonical-model/src/source-list.js';
import {
  bankControl,
  bankFile,
  FILE_VIEW,
  PAY_TO,
  PAYMENTS,
} from '../helpers/bank-file-designs.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';

// BILL-CONTROL-1, point 4: a saved view of any list is a file.
const design = booksAuthored(bankControl());
const list = (design.surfaces as Json[]).find((s) => s.surfaceId === PAYMENTS)!
  .list as Parameters<typeof declaredListCsv>[0];

test('a day is written as chosen; an amount, a moment and a text stay as they are', () => {
  assert.deepEqual(
    LIST_FILE_DATES.map((form) => fileDay('2026-03-09', form)),
    [
      '2026-03-09',
      '20260309',
      '09.03.2026',
      '09/03/2026',
      '09-03-2026',
      '09032026',
      '03/09/2026',
    ],
  );
  for (const same of ['12.50', '2026-03-09T10:00:00Z', 'x 2026-03-09', ''])
    assert.equal(fileDay(same, 'DD/MM/YYYY'), same);
});

test('another program reads the file as it is: no mark before it, numbers and days bare; only a text that could start a formula keeps its quote', () => {
  const f = (local: string) => `${NS}:field.custom_office_payment_${local}`;
  const records = [
    {
      recordId: 'x',
      values: {
        [PAY_TO]: '=1+1',
        [f('amount')]: '12.50',
        [f('currency')]: 'CAD',
        [f('document_date')]: '2026-03-09',
        [f('name')]: 'Run, one',
      },
    },
  ] as never;
  assert.equal(
    declaredListCsv(list, records, (_r, _f, value) => String(value), FILE_VIEW),
    'Pay to account,Amount,Currency,Document date,Name\r\n' +
      `'=1+1,12.50,CAD,09.03.2026,"Run, one"\r\n`,
  );
  const less = [
    { recordId: 'y', values: { [PAY_TO]: '-12.5', [f('name')]: '+46 1' } },
  ] as never;
  assert.match(
    declaredListCsv(list, less, (_r, _f, value) => String(value), FILE_VIEW),
    /\r\n-12\.5,,,,'\+46 1\r\n$/u,
  );
  assert.deepEqual(
    ['=1', '+46 1', '-x', '@a', '-12.5', '12', 'a'].filter(startsFormula),
    ['=1', '+46 1', '-x', '@a'],
  );
  // Every other view, and a list without one, is as it was.
  assert.match(
    declaredListCsv(list, less, (_r, _f, value) => String(value), null),
    /^\uFEFF/u,
  );
  assert.match(
    declaredListCsv(list, records, (_r, _f, value) => String(value), null),
    /2026-03-09/u,
  );
  assert.ok(writesFile(list, FILE_VIEW));
  assert.ok(
    !writesFile(list, `${NS}:list_view.custom_office_payment_list_all`),
  );
});

test('an address keeps a list to a hundred records at most, and to nothing that is no record', () => {
  const id = (n: number) =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const at = (query: string) =>
    readDeclaredListState(list, new URL(`http://x/?${query}`));
  assert.deepEqual(at(`only=${id(1)},${id(2)},${id(1)},nonsense`).only, [
    id(1),
    id(2),
  ]);
  // Kept to nothing that is there: nothing, and never the whole list.
  for (const none of ['only=nonsense', 'only=', 'onlyTicked=yes'])
    assert.deepEqual(at(none).only, [NO_RECORD], none);
  assert.equal(at('view=all').only, undefined);
  assert.equal(
    at(`only=${Array.from({ length: 150 }, (_, n) => id(n)).join(',')}`).only
      ?.length,
    100,
  );
  const ticked = at(`onlyTicked=yes&recordId=${id(3)}&tick_${id(4)}=2`);
  assert.deepEqual(ticked.only, [id(3), id(4)]);
  assert.equal(
    declaredListParameters(ticked, new URLSearchParams()).get('only'),
    `${id(3)},${id(4)}`,
  );
  assert.equal(
    declaredListParameters(ticked, new URLSearchParams(), {
      only: undefined,
    }).get('only'),
    null,
  );
});

test('a form of a day nobody offers is no choice, and an older runtime refuses such a view', () => {
  assert.throws(() =>
    booksAuthored([...bankControl().slice(0, -5), bankFile('D.M.YY')]),
  );
  assert.ok(surfacesWriteFiles(design.surfaces as Json[]));
  assert.ok(
    !surfacesWriteFiles(booksAuthored([supplierTypes()]).surfaces as Json[]),
  );
  assert.ok(LIST_FILE_SURFACE_READER > SOURCE_LIST_SURFACE_READER);
  assert.ok(
    Object.values(SURFACE_READER_RUNGS).includes(LIST_FILE_SURFACE_READER),
  );
  // The same of a bill that waits for a yes, or a line that is compared.
  assert.ok(declaresApprovedIssue(design));
  assert.ok(!declaresApprovedIssue(booksAuthored([supplierTypes()])));
  assert.ok(
    Object.values(OPERATION_READER_RUNGS).includes(
      APPROVED_ISSUE_OPERATION_READER,
    ),
  );
});

test('only a line of text a company added to a payment starts by itself, no amount and no bill', () => {
  const model = normalizeApplicationPackage(design);
  const payment = `${NS}:entity.custom_office_payment`;
  const f = (local: string) => `${NS}:field.custom_office_payment_${local}`;
  assert.ok(textOfPayment(model, payment, PAY_TO));
  for (const no of ['amount', 'number', 'name', 'currency'])
    assert.equal(textOfPayment(model, payment, f(no)), no === 'name', no);
  assert.ok(
    !textOfPayment(
      model,
      `${NS}:entity.custom_office_bill`,
      `${NS}:field.custom_office_bill_name`,
    ),
  );
});

test('a view that keeps rows out keeps out none of what one press made', () => {
  const narrow = {
    ...list,
    views: list.views.map((view) =>
      view.viewId === FILE_VIEW
        ? {
            ...view,
            open: true,
            filters: [{ field: `${NS}:field.x`, value: 'open' }],
            conditions: { kind: 'none' },
          }
        : view,
    ),
  } as unknown as typeof list;
  const only = ['00000000-0000-4000-8000-000000000001'];
  const all = viewOf(narrow, { only }, FILE_VIEW)!;
  assert.deepEqual(all.filters, []);
  assert.ok(!('open' in all) && !('conditions' in all));
  assert.deepEqual(all.file, viewOf(narrow, {}, FILE_VIEW)!.file);
  assert.equal(viewOf(narrow, {}, FILE_VIEW)!.filters.length, 1);
});
