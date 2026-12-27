/**
 * LINES-MOVE-1: which lines a button may move, in the words an owner reads, by
 * the one check that Customize and the compiler share.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineMoveForms,
  lineMoveSubmission,
} from '../../apps/web/src/customize-line-move-form.js';
import { documentGenerationsOf } from '../../packages/canonical-model/src/index.js';
import {
  boundLineMoves,
  linesMovedWords,
  lineMoveSentence,
  LINE_MOVE_SURFACE_READER,
  type LineMoveDeclaration,
} from '../../packages/canonical-model/src/line-move.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { draftDocumentGenerationFromInput } from '../../packages/customization/src/document-generation-draft.js';
import {
  draftLineMove,
  lineMoveTargets,
} from '../../packages/customization/src/line-move-draft.js';
import { relationLabels } from '../../packages/customization/src/relation-labels.js';
import {
  linesMoveTypes,
  moveButton,
  moveGoods,
  PARTS,
  STAGE,
  TASK,
} from '../helpers/lines-move-fixture.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { moveChange } from '../helpers/lines-move-change.js';
import {
  applyFollows,
  id,
  type Json,
} from '../helpers/record-follows-fixture.js';
import {
  entity,
  JOB,
  ownJobs,
  relation,
  shop,
  TASK as JOB_TASK,
} from '../helpers/role-reads-fixture.js';

const before = linesMoveTypes();
const refusal = (...more: readonly Json[]) => {
  const result = applyFollows([...before, ...more]);
  return result.status === 'applied'
    ? 'applied'
    : (result as { message: string }).message;
};
const authored = (...more: readonly Json[]) => {
  const result = applyFollows([...before, ...more]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Json }).authored;
};
const gate = (...stages: readonly string[]) => ({
  ...moveButton(),
  gate: { states: stages.map((one) => id('state', `work_order_${one}`)) },
});

test('what can be moved is said, and what cannot is refused in words', () => {
  assert.equal(refusal(moveButton()), 'applied');
  assert.match(
    refusal(moveButton({ lines: id('relation', `${STAGE}_lines_parent`) })),
    /Choose a line table of Work order to move\./u,
  );
  assert.match(
    refusal(moveButton({ along: undefined })),
    /Parts name a line of Tasks by “Tasks”\. Let them go along, so nothing is left behind\./u,
  );
  const open = moveButton();
  delete open.gate;
  assert.match(
    refusal(open),
    /Choose the stages of Work order in which its lines may be moved\./u,
  );
  assert.match(
    refusal(gate('open', 'done')),
    /The lines of Work order cannot be edited in “Done”/u,
  );
  assert.match(
    refusal(moveButton({ same: [id('field', `${TASK}_task`)] })),
    /Choose fields and links of Work order itself\./u,
  );
  assert.match(
    refusal(moveButton(), { ...moveButton(), label: 'Move them again' }),
    /Work order already has a button that moves these lines\./u,
  );
});

test('the form, the assistant and the change are one', () => {
  const targets = lineMoveTargets(authored());
  assert.deepEqual(
    targets.map(({ entityLabel, linesLabel, along }) => [
      entityLabel,
      linesLabel,
      along.map(({ label }) => label).join(),
    ]),
    [
      ['Work order', 'Tasks', 'Parts'],
      ['Work order', 'Parts', ''],
      ['Stage of work', 'Tasks', ''],
      ['Delivery', 'Order lines', ''],
    ],
  );
  const submitted = lineMoveSubmission({
    moveLines: id('relation', `${TASK}_parent`),
    [`moveIn:${id('state', 'work_order_open')}`]: '1',
    [`moveIn:${id('state', 'work_order_under_way')}`]: '1',
    [`moveSame:${id('relation', 'work_order_unit')}`]: '1',
  });
  const drafted = draftLineMove(targets, 'Move chosen lines', submitted);
  assert.deepEqual(drafted, moveButton());
  assert.deepEqual(
    draftDocumentGenerationFromInput(
      { lineMoves: targets },
      {
        kind: 'declareDocumentGeneration',
        label: 'Move chosen lines',
        moveLines: submitted,
      },
    ),
    drafted,
  );
  assert.throws(
    () =>
      draftLineMove(targets, 'Move', {
        lines: id('relation', `${PARTS}_task`),
      }),
    /Choose listed lines to move/u,
  );
  const html = lineMoveForms(targets);
  assert.match(html, /Move chosen Tasks of Work order/u);
  assert.match(html, /Its Parts, by “Task”, go along\./u);
  assert.match(html, /Both have the same \(Customer always\)/u);
});

test('what both must agree in is worked out, customer and all', () => {
  const def = authored(moveButton(), moveGoods);
  const bound = boundLineMoves(def, documentGenerationsOf(def as never));
  assert.deepEqual(
    bound.map(({ target }) => (target as { agreeIds?: unknown }).agreeIds),
    [
      [
        id('relation', 'work_order_customer'),
        id('relation', 'work_order_unit'),
      ],
      [id('relation', 'delivery_customer')],
    ],
  );
  const said = lineMoveSentence(
    def,
    documentGenerationsOf(def as never)[0] as LineMoveDeclaration,
    relationLabels(def),
  );
  for (const words of [
    '“Move chosen lines” on “Work order” moves the lines a person ticks in Tasks to another Work order, or into a new one.',
    'Its Parts, by “Task”, go along with each line.',
    'Both have to be in “Open” or “Under way”.',
    'have the same Customer, Unit',
    'Nobody gets a new right.',
  ])
    assert.ok(said.includes(words), said);
});

test('a role kept to its own records and this button exclude each other', () => {
  const button = (def: unknown) =>
    moveChange(def, entity(JOB), relation(`${JOB_TASK}_parent`), ['open']);
  assert.match(shop(button, ownJobs).said ?? '', /cannot be kept to its own/u);
  assert.match(shop(ownJobs, button).said ?? '', /its own/u);
});

test('no right is added; a design without the button keeps its bytes', () => {
  const plain = authored();
  const moved = authored(moveButton(), moveGoods);
  const rights = (def: Json) =>
    (def.permissions as { permissionId: string }[]).map((p) => p.permissionId);
  assert.deepEqual(rights(moved), rights(plain));
  const generations = documentGenerationsOf(plain as never);
  assert.deepEqual(boundLineMoves(plain, generations), generations);
});

test('the release asks for its reader', () => {
  const surfaceOf = (def: Json) => {
    const compiled = compileRental(
      def as never,
      customPermissionBindings(def as never),
    );
    assert.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    return compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  };
  assert.equal(surfaceOf(authored(moveButton())), LINE_MOVE_SURFACE_READER);
  assert.ok(surfaceOf(authored()) < LINE_MOVE_SURFACE_READER);
});

test('the history of both says what went where', () => {
  const kept = (side: string, back = false) =>
    JSON.stringify({
      side,
      other: 'x',
      names: ['Tasks 4', 'Tasks 5'],
      ...(back && { back }),
    });
  const named = () => 'W-2';
  assert.equal(
    linesMovedWords(kept('from'), named),
    '2 lines went to W-2: Tasks 4, Tasks 5',
  );
  assert.equal(
    linesMovedWords(kept('to', true), named),
    'Took back a move: 2 lines came from W-2: Tasks 4, Tasks 5',
  );
  assert.equal(linesMovedWords('?', named), '0 lines went to another record');
});
