/**
 * GOING-OUT-1 in Customize: "only when it is paid" on an action, from the form,
 * from the assistant and as the approver reads it; what cannot be asked is
 * refused in words; and "goes out after its booked end" on a booking role.
 * Orders, jobs and tents are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billsPaidSubmission,
  HELD_TICK,
} from '../../apps/web/src/bills-paid-form.js';
import { billsPaidForms } from '../../apps/web/src/customize-screen.js';
import {
  compileBillsPaid,
  letGoStageProblem,
  type BillsPaidDeclaration,
} from '../../packages/canonical-model/src/bills-paid.js';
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
import {
  BILL,
  HELD,
  HIRE_STEPS,
  JOB,
  PRICE_STEPS,
} from '../helpers/money-asks-design.js';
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

test('OUTSIDE-1-A1: asked only of some, it stands on every action into the stage and not on who lets one go', () => {
  const askedWhen = {
    kind: 'required',
    schemaVersion: 'v6',
    operand: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: REASON,
      select: 'value',
    },
  };
  const some = { ...rule({ letThrough: through }), askedWhen };
  const those = (design: Row) =>
    movesOf(design).map((move) =>
      ((move.conditions ?? []) as Row[]).map((c) => c.askedWhen !== undefined),
    );
  assert.deepEqual(those(applied(some)), [
    [true],
    [],
    [],
    [true],
    [false, false],
  ]);
  // Said later it is the same change, and taken off it is as it was.
  const later = applied(rule({ letThrough: through }), some);
  assert.deepEqual(movesOf(later), movesOf(applied(some)));
  assert.deepEqual(
    movesOf(applied(some, { ...some, askedWhen: null })),
    movesOf(asked),
  );
  // Another rule than the one that stands is no change of when it is asked.
  assert.match(
    refusedAs(rule(), { ...rule({ share: '50' }), askedWhen }),
    /already/u,
  );
});

/** An action into the stage “Let go unpaid” leads to. */
const goOn = (from = 'Open', to = 'Let go') => ({
  kind: 'extendLifecycle',
  entity: TYPE,
  states: [],
  transitions: [{ label: 'Go on site', from, to }],
});
const ruleOf = (design: Row) =>
  (movesOf(design)[0]!.conditions as BillsPaidDeclaration[])[0]!;
const LET_GO = `${NS}state.${ORDER}_let_go`;
const free = (design: Row, asks = ruleOf(design)) =>
  compileBillsPaid(design, TYPE, asks)!.atOut!.letThroughStateIds;
/** The design with the rule, changed by hand as no form would. */
const changed = (change: (design: Row, moves: Row[]) => void) => {
  const design = structuredClone(asked);
  change(design, movesOf(design));
  return design;
};

test('a stage is free of the question only while nothing else leads to it', () => {
  assert.deepEqual(free(asked), [LET_GO]);
  const into = (label: string, more: Row = {}) =>
    changed((_, moves) => {
      const own = moves.find((move) => move.label === label)!;
      moves.push({ ...own, transitionId: `${NS}x`, label: 'Go on site' });
      const copy = moves.at(-1)!;
      copy.toState = structuredClone(
        moves.find((move) => move.label === 'Let go unpaid')!.toState,
      );
      copy.conditions = [];
      Object.assign(copy, more);
    });
  assert.deepEqual(free(into('Open')), [], 'an everyday action leads there');
  assert.deepEqual(
    free(
      into('Open', { conditions: [{ kind: 'billsPaid', otherwise: 'warn' }] }),
    ),
    [LET_GO],
    'another one that lets a record go in the same way',
  );
  for (const less of [{ share: '50' }, { held: ['some:kind'] }])
    assert.deepEqual(
      free(
        into('Open', {
          conditions: [{ kind: 'billsPaid', otherwise: 'warn', ...less }],
        }),
      ),
      [],
      'its yes was to less than the rule asks',
    );
  const move = movesOf(asked).find((one) => one.label === 'Let go unpaid')!;
  // An engine takes the same step, and asks nobody.
  const engine = (more: Row, effect: Row = {}) =>
    changed((design) => {
      (design.operations as Row[]).push({
        operationId: `${NS}operation.engine`,
        label: 'Post it',
        effect: { kind: 'registeredCapabilityEffect', ...effect },
        ...more,
      });
    });
  for (const design of [
    engine({}, { transitions: [{ targetId: move.transitionId }] }),
    engine({
      documentPosting: { header: { entity: TYPE }, state: { to: LET_GO } },
    }),
    engine({
      openItem: { item: { entityId: TYPE, states: { open: LET_GO } } },
    }),
    // A customer's own answer runs no question of the action.
    changed((design) => {
      const own = (design.operations as Row[]).find(
        (op) => op.label === 'Let go unpaid',
      )!;
      design.customerLinks = [
        { purpose: { kind: 'decide', approveOperationId: own.operationId } },
      ];
    }),
    // Every new record, and one that is imported, begins in the first stage.
    changed((design) => {
      const machine = (design.stateMachines as Row[]).find(
        (m) => (m.entity as Row).targetId === TYPE,
      )!;
      machine.initialState = structuredClone(move.toState);
    }),
  ]) {
    assert.deepEqual(free(design), []);
    assert.ok(letGoStageProblem(design), 'and it is said');
  }
  assert.equal(letGoStageProblem(asked), null);
});

test('no other action may lead to the stage of the one that lets go', async () => {
  const why =
    /“Let go unpaid” lets a .* go unpaid and leads to “Let go”, and so does “Go on site”, which asks nobody\..*Let “Let go unpaid” lead to a stage of its own/u;
  const letsGo = rule({ letThrough: through });
  // Whichever comes last.
  assert.match(refusedAs(goOn(), letsGo), why);
  assert.match(refusedAs(letsGo, goOn()), why);
  assert.match(refusedAs(letsGo, goOn('Draft')), why);
  // Where nothing is asked at the hand-over, the stage says nothing.
  applied(rule({ letThrough: through, atOut: undefined }), goOn());
  // And one that leads back to where every record begins.
  assert.match(
    refusedAs(
      {
        kind: 'extendLifecycle',
        entity: TYPE,
        states: [],
        transitions: [{ label: 'Back unpaid', from: 'Open', to: 'Draft' }],
      },
      rule({ letThrough: { action: 'Back unpaid', reason: REASON } }),
    ),
    /leads to “Draft”, where every new .* begins/u,
  );
  // What the assistant drafts is the same change, and is refused the same.
  const shared = customizationTargets(
    normalizeApplicationPackage(applied(goOn()) as never) as never,
  ) as CustomizationTargets;
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: TYPE,
        action: operationOf('Open'),
        billsPaid: {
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
    'Open an order only when it is paid',
    shared,
  );
  assert.ok('status' in drafted && drafted.status === 'parsed');
  assert.match(refusedAs(goOn(), drafted.patch), why);
});

test('held money counts by the kinds that are ticked', () => {
  const kind = entity(HELD);
  const offered = (steps: readonly Step[]) =>
    (
      customizationTargets(
        normalizeApplicationPackage(
          composeSteps(steps).authored as never,
        ) as never,
      ) as CustomizationTargets
    ).guardMoves!.find((one) => one.entityId === entity(JOB))!;
  const stages: Step = {
    name: 'The stages of a job',
    draft: () => ({
      kind: 'declareLifecycle',
      entity: entity(JOB),
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Ready' }],
      transitions: [{ label: 'Make ready', from: 'Draft', to: 'Ready' }],
    }),
  };
  const box = (steps: readonly Step[]) =>
    /<input type="checkbox" name="held:[^"]*custom_deposits_held" value="yes"( checked)?> Deposits held/u.exec(
      billsPaidForms(offered(steps))[0]!,
    );
  // A security that comes back is no part of the price: not ticked.
  const loose = [...HIRE_STEPS, stages];
  assert.ok(box(loose) && !box(loose)![1]);
  assert.equal(box([...PRICE_STEPS, stages])![1], ' checked');
  const target = offered(loose);
  const ticked = { requires: 'billsPaid', [HELD_TICK + kind]: 'yes' };
  const wanted = { kind: 'billsPaid', held: [kind] };
  assert.deepEqual(billsPaidSubmission(target, ticked), wanted);
  // Another kind stands first since the form was opened, or this one is gone:
  // the tick stays with the kind that was ticked.
  const now = (held: NonNullable<typeof target.billsPaid>['held']) => ({
    ...target,
    billsPaid: { ...target.billsPaid!, held },
  });
  const other = { entityId: 'a:other', label: 'Bonds', partOfPrice: false };
  assert.deepEqual(
    billsPaidSubmission(now([other, ...target.billsPaid!.held]), ticked),
    wanted,
  );
  assert.deepEqual(billsPaidSubmission(now([other]), ticked), wanted);
  assert.deepEqual(billsPaidSubmission(target, { requires: 'billsPaid' }), {
    kind: 'billsPaid',
  });
  const ruled = (held?: string[]) => {
    const step: Step = {
      name: 'only when it is paid',
      draft: () => ({
        kind: 'guardMove',
        entity: entity(JOB),
        action: 'Make ready',
        requires: { kind: 'billsPaid', ...(held ? { held } : {}) },
      }),
    };
    return moveConditionLines(
      normalizeApplicationPackage(
        composeSteps(loose).authored as never,
      ) as never,
      normalizeApplicationPackage(
        composeSteps([...loose, step]).authored as never,
      ) as never,
    ).join('\n');
  };
  assert.match(
    ruled([kind]),
    /Money held for the record as Deposits held counts as paid/u,
  );
  assert.match(ruled(), /Money held for it as Deposits held does not count/u);
  assert.throws(() => ruled([entity(BILL)]), /Only money that is held for/u);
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
  assert.match(
    lines,
    /not while the .* stands where “Let go unpaid” brought it\. One that “Let go unpaid” brought there before this rule was made goes out without the question too/u,
  );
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
