/**
 * LOST-UNIT-1B without a database: the owner composes “Report lost” from the
 * form's own choices, the application compiles, and what does not hold together
 * is refused in words while it is being saved.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  askedArguments,
  askedFields,
  wasAsked,
} from '../../apps/web/src/move-questions.js';
import { moveQuestions } from '../../apps/web/src/surface-runtime.js';
import { chargeStagesOf } from '../../packages/canonical-model/src/charge-stages.js';
import { compiledLinkedSteps } from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  slotLossesTargets,
} from '../../packages/customization/src/index.js';
import { mergedSteps } from '../../packages/canonical-model/src/merged-steps.js';
import { compileLost } from '../helpers/lost-unit-compiled.js';
import { composeLost } from '../helpers/lost-unit-design.js';
import { LOST_OF_SEVERAL } from '../helpers/lost-of-several-steps.js';
import { ORDER, UNIT } from '../helpers/several-units-steps.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const { lists, company } = compileLost();
const steps = (design: Row, action: string) =>
  (design.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find(({ label }) => label === action)!.linkedSteps as Row[];
const problem = (change: (design: Row) => void) => {
  const design = structuredClone(company.authored) as Row;
  change(design);
  return compiledLinkedSteps(mergedSteps(design) as never).problem?.rule;
};

test('“Report lost” is composed in Customize from listed steps, and compiles', () => {
  assert.deepEqual(lists['Report lost'], [
    'endLost',
    'moveBooked',
    'addLine',
    'makeSlip',
    'takeStock',
    'billTime',
    'billLines',
    'setField',
    'issueBill',
  ]);
  assert.deepEqual(lists['Undo report lost'], ['takeBack']);
  assert.equal(
    problem(() => undefined),
    undefined,
  );
});

test('a list that does not hold together is refused in words', () => {
  const report = (design: Row) => steps(design, 'Report lost');
  assert.match(
    problem((design) => {
      delete report(design)[0]!.onDay;
    })!,
    /names the date of the record that says when/u,
  );
  assert.match(
    problem((design) => {
      report(design)[0]!.onDay = `${NS}:field.${TYPES.rental}_name`;
    })!,
    /a date of the record that the action asks for/u,
  );
  assert.match(
    problem((design) => {
      report(design)[1]!.whenNothing = 'goOn';
    })!,
    /may find nothing to do/u,
  );
  assert.match(
    problem((design) => {
      delete (report(design)[2]!.addLine as Row).currency;
    })!,
    /which currency that price is in/u,
  );
  assert.match(
    problem((design) => {
      const undo = steps(design, 'Undo report lost');
      undo.push({ ...report(design)[5]!, stepId: `${NS}:linkedstep.more` });
    })!,
    /does nothing else/u,
  );
});

test('no new right: a loss and its undo ask the right to return, and nothing else is granted', () => {
  const operations = company.authored.operations as Row[];
  const right = (id: string) =>
    (
      operations.find(({ operationId }) => operationId === `${NS}:${id}`)!
        .permission as Row
    ).targetId;
  const back = right(`operation.${TYPES.rental}_unit_return`);
  for (const id of [
    `${TYPES.rental}_unit_lost`,
    `${TYPES.rental}_unit_lost_undone`,
    `${TYPES.rental}_action_report_lost`,
    `${TYPES.rental}_action_undo_report_lost`,
  ])
    assert.equal(right(`operation.${id}`), back, id);
  assert.ok(
    !(company.authored.permissions as Row[]).some(({ permissionId }) =>
      /lost/u.test(String(permissionId)),
    ),
  );
  assert.equal(slotLossesTargets(company.authored).length, 1);
});

test('the stage an action that bills the time leads to is billed, until the step is taken off', () => {
  const stages = (design: unknown) =>
    chargeStagesOf(
      ((design as Row).operations as Row[]).find(
        ({ operationId }) =>
          operationId === `${NS}:operation.${TYPES.rental}_billing_generate`,
      )!.precondition,
    )!.states.map((id) => id.slice(id.lastIndexOf('_') + 1));
  assert.deepEqual(stages(company.authored).sort(), [
    'agreed',
    'closed',
    'lost',
  ]);
  const generate = steps(company.authored as Row, 'Report lost')[5]!;
  const off = applyCustomizationPatches(
    company.authored as never,
    [
      {
        kind: 'addLinkedStep',
        entity: `${NS}:entity.${TYPES.rental}`,
        action: 'Report lost',
        operation: String(generate.operationId),
        remove: true,
      },
    ] as never,
  );
  assert.equal(off.status, 'applied', JSON.stringify(off).slice(0, 600));
  assert.deepEqual(
    stages((off as unknown as { authored: unknown }).authored).sort(),
    ['agreed', 'closed'],
  );
});

test('the page asks what an action asks, keeps what was typed, and sends a blank as nothing', () => {
  const view = {
    projections: {
      surface: {
        payload: {
          surfaces: [
            {
              fields: [
                {
                  fieldId: 'a:field.why',
                  options: [{ optionId: 'a:option.storm', label: 'Storm' }],
                },
              ],
            },
          ],
        },
      },
    },
  };
  const asks = (fields: Readonly<Record<string, string>>) =>
    ({
      effect: { kind: 'transitionStateEffect' },
      inputContract: {
        fields: Object.entries(fields).map(([fieldId, fieldKind]) => ({
          fieldId,
          fieldKind,
          required: false,
          enumOptionIds:
            fieldKind === 'enumFieldType' ? ['a:option.storm'] : [],
          bounds: { maximumLength: null, precision: 12, scale: 2 },
        })),
      },
    }) as never;
  const act = asks({
    'a:field.day': 'dateFieldType',
    'a:field.sure': 'booleanFieldType',
    'a:field.why': 'enumFieldType',
    'a:field.worth': 'moneyFieldType',
  });
  const asked = askedFields(view as never, act)!;
  assert.equal(wasAsked(asked, { recordId: 'r' }), false);
  const typed = {
    recordId: 'r"',
    expectedRevision: '3',
    idempotencyKey: 'k',
    'value:a:field.day': '2026-01-02',
    'value:a:field.sure': 'false',
    'value:a:field.why': '',
  };
  assert.equal(wasAsked(asked, typed), true);
  assert.deepEqual(askedArguments(act, asked, typed), {
    values: { 'a:field.day': '2026-01-02', 'a:field.sure': false },
  });
  const worth = (said: string) =>
    askedArguments(act, asked, { ...typed, 'value:a:field.worth': said });
  assert.deepEqual(worth('12.50'), {
    values: {
      'a:field.day': '2026-01-02',
      'a:field.sure': false,
      'a:field.worth': '12.5',
    },
  });
  assert.ok('says' in worth('a lot'), 'words were taken for an amount');
  const html = moveQuestions(
    asked,
    { operationId: 'op', label: 'Report lost' },
    typed,
    '/?a=1&b=2',
  );
  assert.match(html, /type="date" value="2026-01-02"/u);
  assert.match(html, /<option value="a:option\.storm">Storm<\/option>/u);
  assert.match(html, /value="r&quot;"/u);
  assert.match(html, /action="\/\?a=1&amp;b=2"/u);
  // A kind it cannot show leaves the page as it was.
  assert.equal(
    askedFields(view as never, asks({ 'a:field.at': 'referenceFieldType' })),
    null,
  );
});

test('one unit of several: a line does the steps of its loss on the order it belongs to, and no other step reaches there', () => {
  const several = composeLost(LOST_OF_SEVERAL);
  const list = steps(several.authored as Row, 'Report lost');
  const above = `${NS}:relation.${UNIT}_parent`;
  assert.deepEqual(
    list.map(({ relationId }) => (relationId === above ? 'order' : relationId)),
    [
      undefined,
      undefined,
      'order',
      'order',
      undefined,
      'order',
      'order',
      undefined,
      undefined,
    ],
    'the added line, the slip, the charges and the bill are the order’s',
  );
  const stages = (design: unknown) =>
    (
      (design as { billingPlans: Row[] }).billingPlans[0] as {
        bindings: { drafts: { within: { stages: { states: string[] } } } };
      }
    ).bindings.drafts.within.stages.states.map((id) =>
      id.slice(id.lastIndexOf('_') + 1),
    );
  // Its rent up to the loss is billed in the stage the loss leads to.
  assert.deepEqual(stages(several.authored).sort(), [
    'agreed',
    'closed',
    'lost',
  ]);
  const off = applyCustomizationPatches(
    several.authored as never,
    [
      {
        kind: 'addLinkedStep',
        entity: `${NS}:entity.${UNIT}`,
        action: 'Report lost',
        link: above,
        operation: String(list[5]!.operationId),
        remove: true,
      },
    ] as never,
  );
  assert.equal(off.status, 'applied', JSON.stringify(off).slice(0, 600));
  assert.deepEqual(
    stages((off as unknown as { authored: unknown }).authored).sort(),
    ['agreed', 'closed'],
  );
  const wrong = (change: (list: Row[]) => void) => {
    const design = structuredClone(several.authored) as Row;
    change(steps(design, 'Report lost'));
    return compiledLinkedSteps(mergedSteps(design) as never).problem?.rule;
  };
  // Its own fields, its stage and what it books are not a line's to change.
  assert.match(
    wrong((list) => {
      const { addLine, ...step } = list.find(({ relationId }) => relationId)!;
      assert.ok(addLine);
      list.splice(0, list.length, {
        ...step,
        operationId: `${NS}:operation.${ORDER}_update`,
        setField: {
          fieldId: `${NS}:field.${ORDER}_name`,
          value: { kind: 'fixed', value: 'x' },
        },
      });
    })!,
    /On the record it belongs to, a line only adds a line, makes a slip, bills lines or generates charges/u,
  );
  assert.match(
    wrong((list) => {
      list[0]!.relationId = above;
    })!,
    /says that one, a day, a line or an action to take back/u,
  );
});
