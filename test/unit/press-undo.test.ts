/**
 * START-UNDO-1: which presses can be undone, in the words an owner reads, by
 * the one check that Customize and the compiler share.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { documentGenerationsOf } from '../../packages/canonical-model/src/index.js';
import {
  boundTakeBacks,
  pressUndoneWords,
  takeBackProblem,
  TAKE_BACK_SURFACE_READER,
} from '../../packages/canonical-model/src/press-undo.js';
import { pressUndoForms } from '../../apps/web/src/customize-press-undo-form.js';
import { draftDocumentGenerationFromInput } from '../../packages/customization/src/document-generation-draft.js';
import {
  draftPressUndo,
  pressUndoTargets,
} from '../../packages/customization/src/press-undo-draft.js';
import {
  applyFollows,
  id,
  type Json,
} from '../helpers/record-follows-fixture.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import {
  button,
  op,
  starts,
  type,
  UNDO,
  undo,
  undos,
} from '../helpers/start-undo-fixture.js';

const before = starts();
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

test('what can be undone is said, and what cannot is refused in words', () => {
  assert.equal(refusal(undo('quote', 'quote_job_generate')), 'applied');
  assert.match(
    refusal(undo('quote', 'phase_job_generate')),
    /Choose a button of Quote that makes records/u,
  );
  assert.match(
    refusal(undo('hire', 'hire_action_start_hire')),
    /“Start hire” changes the stage of the Hire\. Choose the action that leads straight back/u,
  );
  assert.match(
    refusal(undo('hire', 'hire_action_start_hire', 'hire_action_end')),
    /Choose the action that leads straight back/u,
  );
  assert.match(
    refusal(
      undo('hire', 'hire_action_back_to_quote', 'hire_action_start_hire'),
    ),
    /“Back to quote” makes no records/u,
  );
  assert.match(
    refusal(undo('quote', 'quote_job_generate', 'quote_action_back_to_draft')),
    /does not change the stage of the Quote/u,
  );
  assert.match(
    refusal(
      button('Buy again', 'job', 'purchase', { repeat: 'eachPress' }),
      undo('job', 'job_purchase_generate'),
    ),
    /which press made which is not kept/u,
  );
  // A purchase has no stage that is marked as called off.
  assert.match(
    refusal(
      button('Buy', 'job', 'purchase'),
      undo('job', 'job_purchase_generate'),
    ),
    /No action calls a Purchase off/u,
  );
  assert.match(
    refusal(
      undo('quote', 'quote_job_generate'),
      undo('quote', 'quote_job_generate', undefined, 'Undo it again'),
    ),
    /already has a button that undoes “Start jobs”/u,
  );
});

test('an action that does more than make records is not offered', () => {
  const more = [
    {
      kind: 'addField',
      entity: id('entity', 'hire'),
      field: { label: 'Started', type: 'date' },
    },
    {
      kind: 'addLinkedStep',
      entity: id('entity', 'hire'),
      action: 'Start hire',
      operation: op('hire_update'),
      setField: {
        fieldId: id('field', 'hire_started'),
        value: { kind: 'today' },
      },
    },
  ];
  assert.match(
    refusal(
      ...more,
      undo('hire', 'hire_action_start_hire', 'hire_action_back_to_quote'),
    ),
    /“Start hire” does more than make records/u,
  );
});

test('an action that also holds stock is refused in words, and not offered', () => {
  const order = ent('repair_order');
  const used = op('repair_order_action_parts_used');
  const reopen = op('repair_order_action_reopen');
  const at = (hold: Json) =>
    applyChain([
      hostChange(),
      lineStockMember({ noun: 'parts' }, hold),
      type('Follow up'),
      {
        kind: 'addLink',
        entity: ent('follow_up'),
        label: 'Job',
        target: order,
      },
      {
        kind: 'declareLifecycle',
        entity: ent('follow_up'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Dropped', role: 'blocked' }],
        transitions: [
          { label: 'Drop', from: 'Open', to: 'Dropped', cancels: true },
        ],
      },
      {
        ...button('Make follow up', 'repair_order', 'follow_up'),
        target: {
          kind: 'create',
          entity: ent('follow_up'),
          backLink: rel('follow_up_job'),
          header: [
            { from: fld('repair_order_name'), to: fld('follow_up_name') },
          ],
          repeat: 'eachPress',
        },
      },
      {
        kind: 'addLinkedStep',
        entity: order,
        action: 'Parts used',
        operation: op('repair_order_follow_up_generate'),
      },
    ]);
  const drawn = (hold: Json) => {
    const result = at(hold);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    return (result as unknown as { authored: Json }).authored;
  };
  const why = (def: Json) =>
    takeBackProblem(def, {
      schemaVersion: 'v6',
      operationId: '',
      label: 'Undo',
      sourceEntityId: order,
      target: {
        kind: 'takeBack',
        pressOperationId: used,
        backOperationId: reopen,
      },
    } as never);
  const plain = drawn({});
  assert.equal(why(plain), null);
  assert.ok(pressUndoTargets(plain).some((one) => one.press === used));
  const holding = drawn({
    hold: {
      on: [used],
      releaseOn: ['cancel', 'invoice', 'reopen'].map((one) =>
        op(`repair_order_action_${one}`),
      ),
    },
  });
  assert.match(
    why(holding) ?? '',
    /^“Parts used” also holds stock for the Repair order, and an undo cannot let that go\./u,
  );
  assert.ok(!pressUndoTargets(holding).some((one) => one.press === used));
});

test('the form, the assistant and the change are one', () => {
  const targets = pressUndoTargets(authored());
  assert.deepEqual(
    targets.map(({ entityLabel, pressLabel, backs }) => [
      entityLabel,
      pressLabel,
      backs.map(({ label }) => label).join(),
    ]),
    [
      ['Delivery', 'Plan check', ''],
      ['Hire', 'Plan delivery', ''],
      ['Hire', 'Plan pickup', ''],
      ['Hire', 'Start hire', 'Back to quote'],
      ['Intake', 'Fix each fault', ''],
      ['Phase', 'Start job', ''],
      ['Quote', 'Start jobs', ''],
    ],
  );
  const press = op('hire_action_start_hire');
  const drafted = draftPressUndo(targets, 'Undo this start', { press });
  assert.deepEqual(drafted.target, {
    kind: 'takeBack',
    press,
    back: op('hire_action_back_to_quote'),
  });
  assert.deepEqual(
    draftDocumentGenerationFromInput(
      { pressUndos: targets },
      {
        kind: 'declareDocumentGeneration',
        label: 'Undo this start',
        undo: { press },
      },
    ),
    drafted,
  );
  assert.throws(
    () => draftPressUndo(targets, 'Undo', { press: op('hire_action_end') }),
    /Choose a listed press to undo/u,
  );
  const html = pressUndoForms(targets);
  assert.match(html, /Undo what “Start jobs” on Quote made/u);
  assert.match(html, /Each “Job” is called off by “Cancel” or “Stop”\./u);
});

test('no right is added; a design without the button keeps its bytes', () => {
  const plain = authored();
  const undone = authored(...undos());
  const rights = (def: Json) =>
    (def.permissions as { permissionId: string }[]).map((p) => p.permissionId);
  assert.deepEqual(rights(undone), rights(plain));
  const generations = documentGenerationsOf(plain as never);
  assert.deepEqual(boundTakeBacks(plain, generations), generations);
});

test('the release names what it calls off and asks for its reader', () => {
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
  assert.equal(surfaceOf(authored(...undos())), TAKE_BACK_SURFACE_READER);
  assert.ok(surfaceOf(authored()) < TAKE_BACK_SURFACE_READER);
  const def = authored(...undos());
  const [hire] = boundTakeBacks(
    def,
    documentGenerationsOf(def as never).filter(
      (one) => one.operationId === UNDO.hire,
    ),
  );
  assert.deepEqual((hire!.target as { made: unknown }).made, [
    ...['delivery', 'pickup', 'check'].map((type) => ({
      entityId: id('entity', type),
      callOffOperationIds: [
        op(`${type}_action_cancel`),
        op(`${type}_action_stop`),
      ],
    })),
  ]);
});

test('the history says why', () => {
  assert.equal(
    pressUndoneWords('{"reason":"wrong day","records":["x"]}'),
    'Took back what a press made: wrong day',
  );
  assert.equal(pressUndoneWords('?'), 'Took back what a press made');
});
