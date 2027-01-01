/**
 * BATCH-282: each lane that closes a part of a change for a signed-in owner
 * states the whole function again. The last text holds the rows of all of them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openedKinds,
  partWaits,
  readyFormMember,
  STAFF_KINDS_NEVER_OPENED,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  closedInSets,
  OPEN_IN_A_SET,
  OPENS_BY_NAME,
} from '../helpers/closed-in-sets.js';
import {
  changesInPlace,
  functionTexts,
  lastFunctionText,
} from '../helpers/last-function-text.js';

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

/** What each lane of BATCH-283 to BATCH-285 closed, written out here and not read from its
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
  'EXPLAIN-1': ['addReportRevision $.**.explain'],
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
  'FORMULAS-1': [
    'addDerivedValue $.**.kind ? (@ == "call")',
    'addDerivedValue $.**.kind ? (@ == "choose")',
    'addDerivedValue $.**.kind ? (@ == "test")',
    'addDerivedValue $.**.kind ? (@ == "textLiteral")',
    'addDerivedValue $.**.kind ? (@ == "dateLiteral")',
    'addDerivedValue $.**.kind ? (@ == "yesNoLiteral")',
    'addDerivedValue $.**.kind ? (@ == "not")',
    'addDerivedValue $.**.kind ? (@ == "yes")',
    'addDerivedValue $.**.as',
    'addDerivedValue $.**.gives',
    'addDerivedValue $.**.emptyIs',
    'addDerivedValue $.**.rounding ? (@ == "awayFromZero")',
    'addDerivedValue $.**.rounding ? (@ == "towardZero")',
    'addValidation $.**.expression',
  ],
  'BANK-MATCH-1': [
    'declareMatching $.**.byItself',
    'guardMove $.**.kind ? (@ == "bankMatched")',
  ],
  'PAY-FILE-1': [
    'guardMove $.**.kind ? (@ == "unchangedFor")',
    'saveListView $.**.fileLayout',
    'saveListView $.**.fileOnce',
    'addDocumentTemplateRevision $.**.words',
  ],
  'TOGETHER-1': ['declareDocumentGeneration $.**.eachCustomer'],
  'OUTSIDE-1-A1': ['guardMove $.**.askedWhen'],
  'CHANGE-MUST': [
    'addRecordType $.**.olderRecords',
    'addLineTable $.**.olderRecords',
    'addField $.**.olderRecords',
    'addLink $.**.olderRecords',
  ],
  'OUTSIDE-1-A3': ['guardMove $.**.kind ? (@ == "linkedHas")'],
  'OUTSIDE-1-A4': ['guardMove $.**.kind ? (@ == "wordsAgreed")'],
  'ROUTES-3': [
    'guardMove $.**.kind ? (@ == "planHolds")',
    'declareBookingSet $.**.times',
    'declareBookingSet $.**.links',
  ],
  'OUTSIDE-1-A6': [
    'declareDocumentGeneration $.**.files',
    'declareDocumentGeneration $.**.kind ? (@ == "files")',
  ],
  'SHOP-PLAN-3': [
    'addWorkPlan $.**.afterRows',
    'addWorkPlan $.**.intoRelationId',
    'addWorkPlan $.**.passing',
    'addWorkPlan $.**.stands',
  ],
  // A view kept by a comparison; a query, a drawing and a workflow are whole
  // kinds that are never opened (below).
  'CODE-READ-1': ['saveListView $.**.conditions'],
  'CODE-SCREEN-1': ['saveListView $.**.conditions'],
  'GOODS-ODD-1': ['declareStockCosts $.**.refused'],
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
    const last = lastFunctionText(
      'north_star_internal.staff_member_closed_part',
    );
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
  const last = lastFunctionText('north_star_internal.staff_part_waits');
  for (const part of ['approvalLines', 'supplierMoney'])
    assert.equal(last.split(`('${part}',jsonb_path_exists(`).length, 2);
});

test('every closed part of a kind that a ready form writes waits inside a set too', () => {
  const taken = (names: readonly string[]) =>
    closedInSets()
      .filter(
        ({ change }) =>
          change.patches.every((one) => readyFormMember(one as never)) &&
          !partWaits(change, openedKinds(names)),
      )
      .map(({ name }) => name)
      .sort();
  assert.ok(closedInSets().length > 50, 'the parts were not read');
  assert.deepEqual(
    taken(STAFF_PARTS_OPENABLE),
    [...Object.keys(OPEN_IN_A_SET), ...Object.keys(OPENS_BY_NAME)].sort(),
    'a part is closed alone and open inside a set. Put it into onNoForm and into staff_part_waits; if a ready form writes it, on the list of closed-in-sets.ts with the reason',
  );
  assert.deepEqual(taken([]), Object.keys(OPEN_IN_A_SET).sort());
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

test('the last text that the tests read is the one that lives in the database, with every change in place', () => {
  const { routines } = JSON.parse(
    readFileSync('db/schema.snapshot.json', 'utf8'),
  ) as { routines: { schema: string; name: string; definition: string }[] };
  const body = (text: string) => /\$(\w*)\$([\s\S]*)\$\1\$/u.exec(text)![2];
  for (const name of ['staff_member_closed_part', 'staff_part_waits']) {
    const live = routines.filter(
      (one) => one.schema === 'north_star_internal' && one.name === name,
    );
    assert.equal(live.length, 1);
    assert.equal(
      body(lastFunctionText(`north_star_internal.${name}`)),
      body(live[0]!.definition),
      name,
    );
  }
  // A form nobody taught the reader is refused, never passed over.
  assert.throws(
    () =>
      changesInPlace(
        'x.y',
        "DO $$ BEGIN EXECUTE overlay(pg_get_functiondef('x.y(uuid)'::regprocedure) placing 'a' from 1); END $$;",
      ),
    /in a form nobody can read/u,
  );
});
