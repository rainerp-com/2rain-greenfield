/**
 * BATCH-282: each lane that closes a part of a change for a signed-in owner
 * states the whole function again. The last text holds the rows of all of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { STAFF_KINDS_NEVER_OPENED } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { functionTexts } from '../helpers/last-function-text.js';

test('the last text of the closed parts holds the rows of every earlier one', () => {
  const rows = (sql: string) =>
    [
      ...sql
        .split(') closed(kind,part)')[0]!
        .matchAll(/\('(\w+)','(\$[^']+)'\)/gu),
    ].map(([, kind, path]) => `${kind!} ${path!}`);
  const texts = functionTexts('north_star_internal.staff_member_closed_part');
  assert.ok(texts.length > 1);
  const last = new Set(rows(texts.at(-1)!.text));
  assert.deepEqual(
    texts.flatMap(({ file, text }) =>
      rows(text)
        .filter((row) => !last.has(row))
        .map((row) => `${file}: ${row}`),
    ),
    [],
    'a part that waits for its review was opened by a later text',
  );
});

/** What each lane of BATCH-283 and BATCH-284 closed, written out here and not read from its
 * migration: a lane whose text left the tree is still asked for its rows. */
const OF_LANES: Readonly<Record<string, readonly string[]>> = {
  'SMART-LIST-1': [
    'saveListView $.**.conditions',
    'saveListView $.**.listLabel',
    'saveListView $.**.view',
    'saveListView $.**.off',
    'saveListView $.**.totals',
    'saveListView $.**.written',
    'arrangeLayout $.**.written',
  ],
  'BOOKS-REPORT-1': ['addReportRevision $.**.sourceId'],
  'TICK-ACT-1': ['addPopupActionRevision $.**.kind ? (@ == "tickedRows")'],
  'RECORD-PARTS-1': [
    'addLayoutRevision $.**.kind ? (@ == "arrangeParts")',
    'addLayoutRevision $.**.kind ? (@ == "placePart")',
    'addLayoutRevision $.**.kind ? (@ == "removePart")',
  ],
  'IMPORT-BOOKS-1': [
    'declareFileImport $.**.step',
    'declareBudget $.**.step',
    'declareOpenItemCarryIn $.**.step',
  ],
  // A view kept by a comparison; a query, a drawing and a workflow are whole
  // kinds that are never opened (below).
  'CODE-READ-1': ['saveListView $.**.conditions'],
  'CODE-SCREEN-1': ['saveListView $.**.conditions'],
  // Its answers stand behind a button, its rows in a part of a page.
  'CODE-FLOW-1': [
    'addPopupActionRevision $.**.kind ? (@ == "engineAction")',
    'addPopupActionRevision $.**.kind ? (@ == "workflowStart")',
    'saveListView $.**.conditions',
    'addLayoutRevision $.**.kind ? (@ == "arrangeParts")',
    'addLayoutRevision $.**.kind ? (@ == "placePart")',
    'addLayoutRevision $.**.kind ? (@ == "removePart")',
  ],
};

for (const [lane, closed] of Object.entries(OF_LANES))
  test(`the last text of the closed parts holds the rows of ${lane}`, () => {
    const last = functionTexts(
      'north_star_internal.staff_member_closed_part',
    ).at(-1)!.text;
    for (const row of closed) {
      const [kind, ...path] = row.split(' ');
      assert.equal(
        last.split(`('${kind!}','${path.join(' ')}')`).length,
        2,
        row,
      );
    }
  });

test('what a company writes as code is never opened in the real sign-in, by our list or by the database', () => {
  const last = functionTexts('north_star_internal.staff_kind_never_opened').at(
    -1,
  )!.text;
  // A calculation, a query and a drawing are one kind; taking one off is
  // another; a workflow, which may run them, the third.
  for (const kind of ['saveLogicBlock', 'removeCompanyRule', 'saveWorkflow']) {
    assert.ok(STAFF_KINDS_NEVER_OPENED.includes(kind), kind);
    assert.ok(last.includes(`'${kind}'`), kind);
  }
});
