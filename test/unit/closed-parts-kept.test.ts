/**
 * BATCH-282: each lane that closes a part of a change for a signed-in owner
 * states the whole function again. The last text holds the rows of all of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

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

/** What each lane of BATCH-283 and BATCH-285 closed, written out here and not read from its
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
  'GOING-OUT-1': [
    'guardMove $.**.kind ? (@ == "billsPaid")',
    'addBookingSlotTasks $.**.late',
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

/** ROLE-SHARED-2: the ticks of a role stand in two more functions that every
 * lane with a tick states again as a whole. */
for (const [name, row] of [
  ['north_star_internal.staff_part_waits', /\('(\w+)',\s*(?:held|NOT|json)/gu],
  ['north_star_internal.staff_choice_grants', /\bt \? '(\w+)'/gu],
] as const)
  test(`the last text of ${name} holds every earlier name`, () => {
    const names = (sql: string) =>
      [...sql.matchAll(row)].map(([, one]) => one!);
    const texts = functionTexts(name);
    assert.ok(texts.length > 1);
    const last = new Set(names(texts.at(-1)!.text));
    assert.ok(last.size > 5, 'the names were not read');
    assert.ok(
      last.has(name.endsWith('waits') ? 'rolePartiesAdd' : 'addParties'),
    );
    assert.deepEqual(
      texts.flatMap(({ file, text }) =>
        names(text)
          .filter((one) => !last.has(one))
          .map((one) => `${file}: ${one}`),
      ),
      [],
    );
  });

/** BATCH-285: a part that waits for a yes of its own, by its name, in the other
 * list. The next text of that function has to hold these as well. */
test('the last text of the parts that wait names those of BILL-CONTROL-1', () => {
  const last = functionTexts('north_star_internal.staff_part_waits').at(-1)!;
  for (const part of ['approvalLines', 'supplierMoney'])
    assert.equal(last.text.split(`('${part}',jsonb_path_exists(`).length, 2);
});
