/**
 * PAY-FILE-1 in Customize, without a database: a layout as a person writes it in
 * the form, the same drafted by the assistant, what the approver reads, and a
 * rule on a changed field where the field is hidden from who is told.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordFactForms } from '../../apps/web/src/record-fact-forms.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  fileActOf,
  type FileLayout,
} from '../../packages/canonical-model/src/file-layout.js';
import {
  ISSUE_ASKS_ALL,
  moveConditionProblem,
} from '../../packages/canonical-model/src/move-condition.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { FIELD_CHANGED_OPERATION_READER } from '../../packages/canonical-model/src/field-changed.js';
import { filedTypes } from '../../packages/canonical-model/src/files-source.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  LAYOUT_FORM,
  LayoutTextError,
  layoutFromForm,
  layoutToForm,
} from '../../packages/customization/src/file-layout-text.js';
import { guardMoveTargets } from '../../packages/customization/src/guard-move.js';
import {
  draftedRecordFact,
  recordFactOffers,
} from '../../packages/customization/src/record-fact-draft.js';
import {
  bankControl,
  PARTY_ACCOUNT,
  PAYMENT_TYPE,
} from '../helpers/bank-file-designs.js';
import { compares, money, own } from '../helpers/asked-when-design.js';
import { BILL } from '../helpers/bill-control-designs.js';
import {
  booksAuthored,
  booksChain,
  supplierTypes,
  type Json,
} from '../helpers/monthly-books-designs.js';
import {
  changedAccount,
  fileControl,
  fixedLayout,
  keptFiles,
  PAID_TO,
  REED,
  reedDues,
  semicolonLayout,
} from '../helpers/pay-file-designs.js';

const COLUMNS = [
  { columnId: 'x.app:c.who', label: 'Who' },
  { columnId: 'x.app:c.owed', label: 'Owed, in all' },
  { columnId: 'x.app:c.twice', label: 'Name' },
  { columnId: 'x.app:c.again', label: 'name' },
];
const written = `"B, ""1""", 8 wide
number of the record, 5 wide, zeros
[Who], 20 wide, left, cut, may be empty
[owed, IN ALL], 10 wide, zeros, right`;

test('a layout is written one place on a line, and comes back as it was written', () => {
  const form = {
    [LAYOUT_FORM.each]: written,
    [LAYOUT_FORM.last]:
      'sum [Owed, in all], 12 wide\ndigits [Who] first 8 keep 10, 10 wide, zeros\ncount of multiples, 3 wide',
    [LAYOUT_FORM.amounts]: 'smallest',
    [LAYOUT_FORM.records]: '2',
    [LAYOUT_FORM.before]: 'number of the row, 2 wide',
    [LAYOUT_FORM.empty]: 'zero',
    [LAYOUT_FORM.multiple]: '10',
    [LAYOUT_FORM.character]: '9',
  };
  const layout = layoutFromForm(form, COLUMNS)!;
  assert.deepEqual(layout.each, [
    { kind: 'text', text: 'B, "1"', width: 8 },
    { kind: 'recordNumber', width: 5, fill: 'zero' },
    {
      kind: 'column',
      column: 'x.app:c.who',
      width: 20,
      side: 'left',
      cut: true,
      mayBeEmpty: true,
    },
    {
      kind: 'column',
      column: 'x.app:c.owed',
      width: 10,
      fill: 'zero',
      side: 'right',
    },
  ]);
  assert.deepEqual(layout.last?.[1], {
    kind: 'digitSum',
    column: 'x.app:c.who',
    first: 8,
    keep: 10,
    width: 10,
    fill: 'zero',
  });
  assert.deepEqual(layout.fillRows, { multiple: 10, character: '9' });
  assert.deepEqual(
    layoutFromForm(layoutToForm(layout, COLUMNS), COLUMNS),
    layout,
  );
  for (const own of [fixedLayout(), semicolonLayout()] as FileLayout[]) {
    const names = own.each.flatMap((one) =>
      one.kind === 'column'
        ? [{ columnId: one.column, label: one.column.split('list_').at(-1)! }]
        : [],
    );
    assert.deepEqual(layoutFromForm(layoutToForm(own, names), names), own);
  }
  assert.equal(layoutFromForm({}, COLUMNS), undefined);
});

test('a line nobody understands is named, and a name two columns have is none', () => {
  const said = (text: string) => {
    try {
      layoutFromForm({ [LAYOUT_FORM.each]: text }, COLUMNS);
    } catch (error) {
      assert.ok(error instanceof LayoutTextError);
      return error.message;
    }
    return '';
  };
  assert.match(said('[Gone]'), /this view shows no column “Gone”/u);
  assert.match(said('[Name]'), /more than one column is called “Name”/u);
  assert.match(said('[Who], wide 3'), /“wide 3” is not understood/u);
  assert.match(said('[Who], 3 wide, 4 wide'), /said twice/u);
  assert.match(said('count of records, cut'), /only a column can be cut/u);
  assert.match(said('Who'), /no place of a file/u);
  // Which column it is stays clear when it is shown again.
  const twice = layoutFromForm(
    { [LAYOUT_FORM.each]: '[x.app:c.again], 3 wide' },
    COLUMNS,
  )!;
  assert.equal(
    layoutToForm(twice, COLUMNS)[LAYOUT_FORM.each],
    '[x.app:c.again], 3 wide',
  );
});

test('the form of a saved view drafts the layout with the columns it shows', () => {
  const kept = keptFiles()[0]!;
  const columns = kept.columns as string[];
  const names = columns.map((columnId) => ({
    columnId,
    label: columnId.split('_list_')[1]!,
  }));
  const form = {
    kind: 'saveListView',
    surface: String(kept.surface),
    label: 'Kept file',
    fileDates: 'YYYYMMDD',
    fileOnce: 'on',
    ...Object.fromEntries(
      names.flatMap(({ columnId, label }, at) => [
        [`view_column_${String(at + 1)}`, columnId],
        [`view_column_label_${String(at + 1)}`, label],
        [`view_position_${String(at + 1)}`, String(at + 1)],
      ]),
    ),
    ...layoutToForm(fixedLayout() as unknown as FileLayout, names),
  };
  const patch = patchFromForm(form as never) as Json;
  assert.deepEqual(patch.fileLayout, fixedLayout());
  assert.equal(patch.fileOnce, true);
  assert.equal(
    booksChain([...bankControl(), patch]).status,
    'applied',
    JSON.stringify(patch),
  );
  // Without a word about a layout nothing of it is drafted.
  const plain = patchFromForm({
    ...form,
    fileOnce: '',
    [LAYOUT_FORM.first]: '',
    [LAYOUT_FORM.each]: '',
    [LAYOUT_FORM.last]: '',
  } as never) as Json;
  assert.ok(!('fileLayout' in plain) && !('fileOnce' in plain));
});

test('a file nobody could make, or that is no file, is refused when it is drafted', () => {
  const refused = (more: Json) => {
    const done = booksChain([
      ...bankControl(),
      { ...keptFiles()[0]!, label: 'Other', ...more },
    ]) as { status: string; message?: string };
    assert.equal(done.status, 'refused');
    return done.message!;
  };
  assert.match(
    refused({ fileDates: undefined }),
    /Say how the file writes a day/u,
  );
  assert.match(
    refused({ fileOnce: undefined }),
    /A running number needs files that are kept/u,
  );
  assert.match(
    refused({ columns: (keptFiles()[0]!.columns as string[]).slice(1) }),
    /a column that this view does not show/u,
  );
});

test('the right is that of the press that posts, else the right to change', () => {
  const design = booksAuthored([...bankControl(), ...reedDues()]);
  assert.match(
    fileActOf(design, PAYMENT_TYPE)!.operationId,
    /office_payment_action_issue$/u,
  );
  assert.match(fileActOf(design, REED)!.operationId, /reed_dues_update$/u);
  assert.equal(fileActOf(design, `${REED}_gone`), null);
});

test('a company that adds none of it has none of it', () => {
  const without = booksAuthored(bankControl());
  assert.deepEqual(filedTypes(without), []);
  assert.doesNotMatch(
    JSON.stringify(without),
    /unchangedFor|fileOnce|"layout":\{"amounts|"once":true/u,
  );
  const full = booksAuthored(fileControl());
  assert.deepEqual(
    filedTypes(full)
      .map(({ entityId }) => entityId)
      .sort(),
    [PAYMENT_TYPE, REED].sort(),
  );
  // Taken off again, the view is gone and nothing else is changed.
  const kept = keptFiles()[0]!;
  const off = booksAuthored([
    ...bankControl(),
    kept,
    {
      ...kept,
      fileDates: undefined,
      fileLayout: undefined,
      fileOnce: undefined,
      view: 'northstar.app:list_view.custom_custom_office_payment_list_kept_file',
      off: true,
    },
  ]);
  assert.deepEqual(filedTypes(off), []);
});

test('who changed a field is told also to who may not read it, and only that', () => {
  // The role that pays does not see the account: the rule may stand beside it.
  assert.equal(
    booksChain([...bankControl(), changedAccount()]).status,
    'applied',
  );
  // Any other condition on a hidden field would tell something of it.
  const own = bankControl();
  const hide = own.find(({ kind }) => kind === 'declareRoleReads')!;
  const asked = booksChain([
    ...own,
    ...reedDues(),
    {
      kind: 'guardMove',
      entity: REED,
      action: 'Cut it',
      requires: {
        kind: 'textGiven',
        field: `${REED.replace('entity', 'field')}_meadow`,
      },
    },
    {
      ...hide,
      entity: REED,
      hiddenFields: [`${REED.replace('entity', 'field')}_meadow`],
    },
  ]);
  assert.equal(asked.status, 'refused');
});

test('it is offered for every action, and on Issue of a document of the books nothing else is', () => {
  const design = booksAuthored(bankControl());
  const target = guardMoveTargets(design as never).find(
    ({ entityId }) => entityId === PAYMENT_TYPE,
  )!;
  assert.deepEqual(
    target.moves.map(({ label }) => label),
    ['Issue'],
  );
  assert.deepEqual(
    [...new Set(recordFactForms(target).map(({ requires }) => requires))],
    ['unchangedFor'],
  );
  assert.deepEqual(
    draftedRecordFact(
      { unchangedFor: { link: PAID_TO, field: 'bank account', days: 14 } },
      recordFactOffers(design, PAYMENT_TYPE),
    ),
    { kind: 'unchangedFor', link: PAID_TO, field: 'bank account', days: 14 },
  );
  assert.throws(
    () =>
      draftedRecordFact(
        { unchangedFor: { field: PARTY_ACCOUNT, days: 14 } },
        recordFactOffers(design, PAYMENT_TYPE),
      ),
    /Name a field that a person fills in/u,
  );
  const status = (requires: Json, entity = PAYMENT_TYPE) =>
    booksChain([
      ...bankControl(),
      { kind: 'guardMove', entity, action: 'Issue', requires },
    ]) as { status: string; message?: string };
  assert.match(
    status({ kind: 'linkedActive', link: PAID_TO }).message!,
    /moved by the system/u,
  );
  assert.match(
    status({ kind: 'unchangedFor', field: 'Balance', days: 3 }).message!,
    /has no field “Balance” that a person fills in/u,
  );
  assert.equal(
    status({ kind: 'unchangedFor', field: 'Document date', days: 3 }, BILL)
      .status,
    'applied',
  );
  assert.ok(
    Object.values(OPERATION_READER_RUNGS).includes(
      FIELD_CHANGED_OPERATION_READER,
    ),
  );
  assert.ok(booksAuthored([supplierTypes()]));
});

test('where the books issue the document it is asked of every one, never only of some', () => {
  // "The bank details unchanged for 30 days, only above CAD 5,000."
  const askedWhen = compares(
    own('custom_office_payment_amount'),
    'greaterThan',
    money('5000'),
  );
  const rule = changedAccount('refuse', 30);
  const some = { ...rule, askedWhen };
  const said = (...patches: readonly Json[]) =>
    (booksChain([...bankControl(), ...patches]) as { message?: string })
      .message ?? '';
  // Said at once, and of a rule that stands there already.
  const all = /ask this of every one, so it cannot be asked only of some/u;
  assert.match(said(some), all);
  assert.match(said(rule, some), all);
  // And of a design that holds it, however it came there.
  const design = structuredClone(
    booksAuthored([...bankControl(), rule]),
  ) as unknown as { stateMachines: { transitions: Json[] }[] };
  const problem = () =>
    moveConditionProblem(design, guardableMachineIds(design as never))?.rule;
  assert.equal(problem(), undefined);
  for (const { transitions } of design.stateMachines)
    for (const move of transitions)
      for (const one of (move.conditions ?? []) as Json[])
        if (one.kind === 'unchangedFor') one.askedWhen = askedWhen;
  assert.equal(problem(), ISSUE_ASKS_ALL);
});
