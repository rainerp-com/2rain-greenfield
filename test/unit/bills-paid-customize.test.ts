/**
 * GOING-OUT-1 in Customize: "only when it is paid" on an action, from the form,
 * from the assistant and as the approver reads it; what cannot be asked is
 * refused in words; and "goes out after its booked end" on a booking role.
 * Orders, jobs and tents are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { billsPaidSubmission } from '../../apps/web/src/bills-paid-form.js';
import { billsPaidForms } from '../../apps/web/src/customize-screen.js';
import { compileBillsPaid } from '../../packages/canonical-model/src/bills-paid.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  applyGuardMove,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  draftSlotDates,
  draftSlotLate,
  parseCustomizationPatch,
  preparePatchForRecording,
  slotDatesTargets,
  slotLateTargets,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  letThroughParts,
  OVER,
  REASON,
} from '../helpers/credit-limit-design.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { HIRE_STEPS, JOB } from '../helpers/money-asks-design.js';
import { entity } from '../helpers/proof-names.js';
import {
  NS,
  ORDER,
  takenOrderChange,
} from '../helpers/taken-billing-fixture.js';
import { composeSteps, type Step } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const TYPE = `${NS}entity.${ORDER}`;
const member = (change: unknown) => {
  const parsed = parseCustomizationPatch(change);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return preparePatchForRecording(parsed.patch);
};
const rule = (over: Row = {}, action = 'Open') => ({
  kind: 'guardMove',
  entity: TYPE,
  action,
  requires: { kind: 'billsPaid', atOut: true, ...over },
});
const after = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(
    firstPartyAuthored,
    [
      takenOrderChange(),
      ...letThroughParts,
      // One that may be let go stands in a stage of its own.
      {
        kind: 'extendLifecycle',
        entity: TYPE,
        states: [{ label: 'Let go' }],
        transitions: [{ label: 'Let go unpaid', from: 'Draft', to: 'Let go' }],
      },
      ...changes,
    ].map(member),
  );
const applied = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const refusedAs = (...changes: readonly unknown[]) => {
  const outcome = after(...changes);
  assert.notEqual(outcome.status, 'applied', 'the rule was accepted');
  return (outcome as { message: string }).message;
};
const movesOf = (design: Row) =>
  (design.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === TYPE,
  )!.transitions as Row[];
const through = { action: 'Let go unpaid', reason: REASON };
const plain = applied();
const asked = applied(rule({ letThrough: through }));
const before = normalizeApplicationPackage(plain as never);
const targets = customizationTargets(before as never) as CustomizationTargets;
const target = targets.guardMoves!.find((t) => t.entityId === TYPE)!;

const operationOf = (label: string) =>
  target.moves.find((move) => move.label === label)!.operationId;

test('every action into the stage asks, and the one that is named lets one go', () => {
  assert.deepEqual(
    movesOf(asked).map((move) => [
      move.label,
      ((move.conditions ?? []) as Row[]).map((c) => [
        c.kind,
        c.otherwise,
        c.atOut,
      ]),
    ]),
    [
      ['Open', [['billsPaid', 'refuse', true]]],
      ['Close', []],
      ['Cancel', []],
      // It leads to the same stage: nobody goes around the rule by it.
      [OVER, [['billsPaid', 'refuse', true]]],
      [
        'Let go unpaid',
        [
          ['billsPaid', 'warn', undefined],
          ['textGiven', 'refuse', undefined],
        ],
      ],
    ],
  );
  const [condition] = movesOf(asked)[0]!.conditions as never[];
  assert.deepEqual(
    compileBillsPaid(asked, TYPE, condition!)!.atOut,
    { letThroughStateIds: [`${NS}state.${ORDER}_let_go`] },
    'only the stage it was let go into is not asked again',
  );
});

test('the form, the assistant and the approver say the same', async () => {
  const [form] = billsPaidForms(target);
  assert.match(form!, /only when it is paid/u);
  assert.match(form!, /name="share"/u);
  const change = {
    ...rule({ share: '50', letThrough: through }),
  };
  assert.deepEqual(
    billsPaidSubmission(target, {
      requires: 'billsPaid',
      share: '50',
      atOut: 'yes',
      letThrough: operationOf('Let go unpaid'),
      reason: REASON,
    }),
    change.requires,
  );
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: TYPE,
        action: operationOf('Open'),
        billsPaid: {
          share: '50',
          atOut: true,
          letThrough: { action: operationOf('Let go unpaid'), reason: REASON },
        },
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'bills-paid-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Open an order only when half of it is paid',
    targets,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 600),
  );
  assert.deepEqual(drafted.patch, member(change));
  const lines = moveConditionLines(
    before as never,
    normalizeApplicationPackage(applied(change) as never) as never,
  ).join('\n');
  assert.match(lines, /is refused until 50 %/u);
  assert.match(lines, /Who may do it is a right of its own/u);
});

test('what cannot be asked is refused in words', () => {
  for (const share of ['0', '100', '120', 'half'])
    assert.match(
      refusedAs(rule({ share })),
      /percentage above 0 and below 100/u,
    );
  assert.match(
    refusedAs(rule({ letThrough: { action: 'Open', reason: REASON } })),
    /Name another action of/u,
  );
  // The stage would not tell afterwards which one was let go.
  assert.match(
    refusedAs(rule({ letThrough: { action: OVER, reason: REASON } })),
    /Let “Open over the limit” lead to a stage of its own/u,
  );
  assert.match(
    refusedAs(rule(), rule()),
    /already looks at whether its bills/u,
  );
  const design = structuredClone(plain);
  const own = movesOf(design);
  own.at(-1)!.permission = structuredClone(own[0]!.permission);
  assert.match(
    (
      applyGuardMove(
        design as never,
        member(rule({ letThrough: through })) as never,
      ) as { readonly message: string } | null
    )?.message ?? 'accepted',
    /Name an action with a right of its own/u,
  );
});

const slotOf = <T extends { readonly slotId: string }>(all: readonly T[]) =>
  all.find((one) => one.slotId.includes(JOB))!;
const dates: Step = {
  name: 'The dates can be changed',
  draft: (authored) => {
    const offers = slotDatesTargets(authored);
    return draftSlotDates(offers, {
      action: 'allowDates',
      slotId: slotOf(offers).slotId,
    });
  },
};
const late: Step = {
  name: 'It goes out after its booked end',
  draft: (authored) => {
    const offers = slotLateTargets(authored);
    return draftSlotLate(offers, {
      action: 'allowLate',
      slotId: slotOf(slotDatesTargets(authored)).slotId,
    });
  },
};

test('a role goes out after its booked end only where its dates may change', () => {
  assert.throws(() => composeSteps([...HIRE_STEPS, late]));
  const design = composeSteps([...HIRE_STEPS, dates, late]).authored;
  const marked = (design.operations as Row[]).filter(
    (op) => (op.booking as Row | undefined)?.lateEnd === true,
  );
  assert.deepEqual(marked.map((op) => (op.booking as Row).operation).sort(), [
    'hold',
    'start',
  ]);
  assert.ok(marked.every((op) => JSON.stringify(op).includes(entity(JOB))));
});
