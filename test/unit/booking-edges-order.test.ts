/**
 * BOOKING-EDGES-1, review round 1 (B1): the order in which an owner makes two
 * changes decides nothing. A rule on a move and a linked step on the same move
 * give one design; a step taken off leaves the rule; and a design in which two
 * records wait for each other is refused when drafted and when compiled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { diffSemanticModels } from '../../packages/compiler/src/index.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import { linkableMove } from '../../packages/canonical-model/src/linked-step.js';
import { compiledMoveConditions } from '../../packages/canonical-model/src/move-condition.js';
import { renderCustomizeScreen } from '../../apps/web/src/customize-screen.js';
import {
  applyCustomizationPatches,
  createChainApplier,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import {
  askedByBlock,
  bookingRuleTargets,
  draftResourceStatusChange,
  proposesToKeep,
} from '../../packages/customization/src/booking-rules.js';
import {
  linkedStepTargets,
  liveMoveSteps,
} from '../../packages/customization/src/linked-step.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import { POSTING_RULE_LINKED_STEP_REFUSAL } from '../../packages/canonical-model/src/posting-rule.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/normalize.js';
import { bindProgress } from '../../packages/canonical-model/src/progress.js';
import { linkedStepProblem } from '../../packages/compiler/src/linked-step-admission.js';
import {
  ordinaryMove,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  compiled,
  olderDesigns,
  shippedNow,
} from '../helpers/older-designs.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
// Read inside each test: a design that cannot be made is that test's failure.
const composed = composeThreeInOne;
const chain = () => composed().changes.map((change) => change.patch);
const apply = (...more: unknown[]) =>
  applyCustomizationPatches(composed().base, [
    ...chain(),
    ...(more as CustomizationPatch[]),
  ]);
const authored = (outcome: ReturnType<typeof apply>) => {
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 400),
  );
  return (outcome as { authored: Row }).authored;
};

const JOB = `${NS}:entity.${TYPES.job}`;
const UNIT = `${NS}:entity.${TYPES.unit}`;
const UNIT_LINK = `${NS}:relation.${TYPES.job}_fleet_unit`;
/** Every job move, with what it still waits for once compiled. */
const waitsOf = (of: Row) => {
  const machine = (of.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === JOB,
  )!;
  return Object.fromEntries(
    (machine.transitions as Row[]).map((t) => [
      t.label,
      compiledMoveConditions(of, machine as never, t)?.length ?? 0,
    ]),
  );
};
const placed = (name: string) =>
  composed().changes.findIndex((change) => change.name === name);
const RULE_AT = () =>
  placed('A job does not close while its unit is in repair');
const STEP_AT = () => placed('Take unit in moves the unit too');
const GIVE = 'Return unit to service';
const closeRule = () => chain()[RULE_AT()]!;
/** The same changes, with this rule before the two linked steps. */
const ruleFirst = (rule: unknown) => {
  const rest = chain().filter((_, index) => index !== RULE_AT());
  return applyCustomizationPatches(composed().base, [
    ...rest.slice(0, STEP_AT()),
    rule as CustomizationPatch,
    ...rest.slice(STEP_AT()),
  ]);
};

test('a rule on a move and a linked step on it give the same design, whichever came first', () => {
  const first = authored(ruleFirst(closeRule()));
  assert.equal(
    waitsOf(first)[GIVE],
    0,
    'the job waits for the unit it alone can bring back',
  );
  assert.deepEqual(waitsOf(first), waitsOf(composed().authored));
  assert.deepEqual(waitsOf(first), {
    Open: 0,
    Close: 1,
    Cancel: 0,
    'Take unit in': 0,
    [GIVE]: 0,
  });
  assert.deepEqual(first.stateMachines, composed().authored.stateMachines);
});

test('taking the step off keeps the owner’s rule on that move, and says so', () => {
  const off = authored(
    apply({ kind: 'addLinkedStep', entity: JOB, action: GIVE, remove: true }),
  );
  assert.equal(
    waitsOf(off)[GIVE],
    1,
    'the rule was dropped with the step: the job closes while its unit is in repair',
  );
  assert.deepEqual(
    moveConditionLines(composed().authored as never, off as never),
    [
      `Close and ${GIVE} on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected.`,
    ],
  );
  const without = authored(
    applyCustomizationPatches(composed().base, chain().slice(0, RULE_AT())),
  );
  assert.deepEqual(
    moveConditionLines(without as never, composed().authored as never),
    [
      `Close on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected. ${GIVE} on Jobs does not wait: its own linked step makes the Fleet units Available, unless another record still holds it. If that step is taken off, it waits too.`,
    ],
  );
});

test('a rule that stops the giving-back move itself is refused in either order, naming both changes', () => {
  const always = {
    kind: 'guardMove',
    entity: JOB,
    action: 'Close',
    requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
  } as unknown as CustomizationPatch;
  const said = (outcome: ReturnType<typeof apply>) => {
    assert.equal(outcome.status, 'refused', 'a dead end was accepted');
    return (outcome as { message: string }).message;
  };
  const after = said(apply(always));
  // The rule first: the change that says a unit in repair cannot be booked
  // completes the dead end, and is the one refused.
  const steps = chain().slice(
    STEP_AT(),
    placed('A unit in repair cannot be booked') + 1,
  );
  const before = chain().slice(0, STEP_AT());
  assert.equal(
    said(
      applyCustomizationPatches(composed().base, [...before, always, ...steps]),
    ),
    after,
  );
  assert.equal(
    after,
    `“${GIVE}” on Jobs waits until the linked Fleet units is Available, but the linked step of “${GIVE}” on Jobs is what lets the Fleet units go from In repair. Neither could ever be done. Make the rule leave out a record with no Fleet units linked: then it does not stop the action that brings the Fleet units there itself. If that rule is live already, leave the linked step off “${GIVE}” instead.`,
  );
});

/** A dead end as it would stand, had nobody looked when it was drafted: the
 * older kind of rule on Return itself, or a new one on an earlier action. */
const deadEnd = (rule: 'older' | 'newer') => {
  if (rule === 'older') {
    const tampered = structuredClone(composed().authored);
    tampered.formulaRules = authored(
      applyCustomizationPatches(composed().base, [
        ...chain().slice(0, STEP_AT()),
        {
          kind: 'guardMove',
          entity: JOB,
          action: 'Close',
          requires: {
            kind: 'linkedIn',
            link: UNIT_LINK,
            states: ['Available'],
          },
        },
      ]),
    ).formulaRules;
    return tampered;
  }
  const step = { kind: 'addLinkedStep', entity: JOB };
  const tampered = authored(
    apply(
      {
        kind: 'extendLifecycle',
        entity: JOB,
        states: [{ label: 'Ready', role: 'inProgress' }],
        transitions: [
          { label: 'Mark ready', from: 'Unit in repair', to: 'Ready' },
          { label: 'Return later', from: 'Ready', to: 'Closed' },
        ],
      },
      { ...step, action: GIVE, remove: true },
      {
        ...step,
        action: 'Return later',
        link: UNIT_LINK,
        operation: `${NS}:operation.${TYPES.unit}_action_back_in_service`,
      },
    ),
  );
  const moves = (tampered.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === JOB,
  )!.transitions as Row[];
  const of = (label: string) => moves.find((one) => one.label === label)!;
  assert.ok(of('Close').conditions);
  of('Mark ready').conditions = structuredClone(of('Close').conditions);
  tampered.package = composed().base.package;
  return tampered;
};
const compile = (design: Row) => () =>
  nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    design,
    customPermissionBindings(design),
  );

test('the compiler refuses the dead end too, whatever wrote it; one that could be live before is not in the way of other changes', () => {
  assert.throws(
    compile(deadEnd('newer')),
    /waits until the linked Fleet units is Available, but the linked step of “Return later” on Jobs/u,
    'the compiler accepted a design in which two records wait for each other',
  );
  // Only the older kind of rule waits: a company may have it live, from
  // before a record had its unit, and every change compiles its whole design.
  const older = deadEnd('older');
  assert.doesNotThrow(
    compile(older),
    'a live design blocks every other change',
  );
  const base = { ...older, package: composed().base.package };
  const other = applyCustomizationPatches(base, [
    {
      kind: 'addField',
      entity: `${NS}:entity.${TYPES.unit}`,
      field: { label: 'Colour', type: 'text' },
    } as unknown as CustomizationPatch,
  ]);
  assert.equal(
    other.status,
    'applied',
    `a live design blocks every other change: ${JSON.stringify(other).slice(0, 300)}`,
  );
});

test('no design is refused because of who has a unit: a plain undo is accepted, and has nothing', () => {
  authored(
    apply({
      kind: 'extendLifecycle',
      entity: JOB,
      states: [],
      transitions: [
        { label: 'Repair again', from: 'Closed', to: 'Unit in repair' },
      ],
    }),
  );
});

test('a move the runtime does in place of a step’s own is one the compiler admits, and the other way round', () => {
  // With a line table that moves, beside the company's own types.
  const lines = `${NS}:entity.${TYPES.rental}_lines`;
  const design = authored(
    apply(
      {
        kind: 'addLineTable',
        entity: `${NS}:entity.${TYPES.rental}`,
        label: 'Machines',
        fields: [{ label: 'Note', type: 'text' }],
      },
      {
        kind: 'declareLifecycle',
        entity: lines,
        initial: 'Planned',
        states: [
          { label: 'Planned', role: 'draft' },
          { label: 'With customer', role: 'inProgress' },
        ],
        transitions: [
          { label: 'Hand over', from: 'Planned', to: 'With customer' },
        ],
      },
    ),
  );
  // Installed as the application's own release, as the company itself is.
  design.package = composed().base.package;
  const app = (
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      design,
      customPermissionBindings(design),
    ) as unknown as {
      applications: { artifacts: { canonicalBytesBase64: string }[] }[];
    }
  ).applications.at(-1)!;
  const payload = app.artifacts
    .map(({ canonicalBytesBase64: bytes }) =>
      Buffer.from(bytes, 'base64').toString('utf8'),
    )
    .find((text) => text.includes('"kind":"operationCatalogPayload"'))!;
  const catalog = parsePinnedOperationCatalog(JSON.parse(payload) as never);
  // As the compiler reads it: normalized, with its own list of the moves
  // that record progress.
  const read = normalizeApplicationPackage(design);
  const progress = bindProgress(read);
  assert.equal(progress.status, 'bound');
  const recording = new Set(
    progress.status === 'bound' ? progress.operations.keys() : [],
  );
  type Revision = Parameters<typeof linkedStepProblem>[0];
  const NEEDS_STORAGE = 'A linked step needs stored record types.';
  /** What the compiler says of a step that does this move, up to the rules
   * about company and ownership, which the two moves of one type share. */
  const compiler = (
    operationId: string,
    type: string,
    extra: Row = {},
    records = recording.has(operationId),
  ) => {
    const revision = {
      ...read,
      stateMachines: [
        ...(read.stateMachines as unknown as Row[]),
        {
          entity: { targetId: 't:entity.holder' },
          transitions: [
            {
              transitionId: 't:transition.holder',
              linkedSteps: [
                {
                  stepId: 't:step.holder',
                  operationKind: 'move',
                  operationId,
                  relationId: 't:relation.holder',
                },
              ],
            },
          ],
        },
      ],
      relations: [
        ...(read.relations as unknown as Row[]),
        {
          relationId: 't:relation.holder',
          ownership: 'reference',
          sourceEntity: { targetId: 't:entity.holder' },
          targetEntity: { targetId: type },
        },
      ],
      operations: [
        ...(read.operations as unknown as Row[]).map((one) =>
          one.operationId === operationId ? { ...one, ...extra } : one,
        ),
        {
          operationId: 't:operation.holder',
          confirmation: 'humanRequired',
          effect: {
            kind: 'transitionStateEffect',
            transition: { targetId: 't:transition.holder' },
          },
        },
      ],
    } as unknown as Revision;
    const rule = linkedStepProblem(revision, undefined, {
      progressOperationIds: new Set(records ? [operationId] : []),
      revision,
    })?.rule;
    // One that waits for an approval is admitted as a step of its own, whose
    // review asks for it; in place of another it is left to a person.
    return linkableMove(revision as never, operationId, type)?.needsApproval
      ? 'needs an approval'
      : rule === NEEDS_STORAGE
        ? null
        : (rule ?? 'no answer');
  };
  let admitted = 0;
  let refused = 0;
  for (const operation of catalog) {
    if (
      operation.lifecycle !== 'active' ||
      operation.effect.kind !== 'transitionStateEffect'
    )
      continue;
    const rule = compiler(
      operation.operationId,
      operation.effect.entity.targetId,
    );
    if (
      // Asked where the step runs (`linkedMoveBypassesRule`), of every way.
      rule === POSTING_RULE_LINKED_STEP_REFUSAL ||
      // True of the whole type, so of the step's own move before this one.
      rule?.includes('customers sign or decide')
    )
      continue;
    assert.equal(
      ordinaryMove(operation),
      rule === null,
      `${operation.operationId}: the compiler says ${String(rule)}`,
    );
    if (rule === null) admitted += 1;
    else refused += 1;
  }
  assert.ok(admitted > 3 && refused > 3, `${admitted} and ${refused}`);
  // What the company has none of: each binding, on a move both admit.
  const unit = `${NS}:entity.${TYPES.unit}`;
  const plain = catalog.find((one) =>
    one.operationId.endsWith(`${TYPES.unit}_action_back_in_service`),
  )!;
  const both = (extra: Row, records = false) => [
    ordinaryMove({
      ...plain,
      ...extra,
      ...(records ? { progress: {} } : {}),
    } as never),
    compiler(plain.operationId, unit, extra, records) === null,
  ];
  assert.deepEqual(both({}), [true, true]);
  assert.deepEqual(both({}, true), [false, false]);
  for (const key of [
    'booking',
    'changeApproval',
    'custody',
    'documentPosting',
    'stagedChangeWriter',
    'stockBinding',
  ])
    assert.deepEqual(both({ [key]: {} }), [false, false], key);
  assert.deepEqual(both({ confirmation: 'none' }), [false, false]);
});

/** The company with a stage in which a unit waits for its repair, and a job
 * that fetches it from there: the step first, then the list. */
const NEEDS = 'Needs repair';
const FETCHING = [
  {
    kind: 'extendLifecycle',
    entity: UNIT,
    states: [{ label: NEEDS, role: 'attention' }],
    transitions: [
      { label: 'Report a fault', from: 'Available', to: NEEDS },
      { label: 'Fetch for repair', from: NEEDS, to: 'In repair' },
    ],
  },
  {
    kind: 'extendLifecycle',
    entity: JOB,
    states: [{ label: 'Fetched', role: 'inProgress' }],
    transitions: [
      { label: 'Fetch unit', from: 'Open', to: 'Fetched' },
      { label: 'Bring back', from: 'Fetched', to: 'Closed' },
    ],
  },
  step('Bring back', 'back_in_service'),
] as unknown as CustomizationPatch[];
function step(action: string, move: string, keeps = false) {
  return {
    kind: 'addLinkedStep',
    entity: JOB,
    action,
    link: UNIT_LINK,
    operation: `${NS}:operation.${TYPES.unit}_action_${move}`,
    ...(keeps ? { keeps: true } : {}),
  } as unknown as CustomizationPatch;
}
const stage = (local: string) => `${NS}:state.${TYPES.unit}_${local}`;
const LIST = ['needs_repair', 'in_repair'].map(stage);
/** The list the company has now, exchanged for this one. */
const list = (
  of: Row,
  values: readonly string[],
  steps?: Parameters<typeof draftResourceStatusChange>[3],
) => {
  const offers = bookingRuleTargets(of as never);
  const { fieldId } = offers.blocks.find((b) => b.resourceEntity === UNIT)!
    .current!.predicate!;
  return {
    kind: 'changeSet',
    patches: draftResourceStatusChange(
      offers,
      UNIT,
      { fieldId, values: [...values] },
      steps,
    ),
  } as unknown as CustomizationPatch;
};
/** As a change that is being saved, not one that is replayed. */
const save = (...more: readonly unknown[]) =>
  applyCustomizationPatches(
    composed().base,
    [...chain(), ...(more as CustomizationPatch[])],
    undefined,
    true,
  );
/** As the service applies recorded changes before every save: each one in its
 * turn the last, with the link check on, and told that it is recorded. */
const replayed = (...more: readonly unknown[]) => {
  const patches = [...chain(), ...(more as CustomizationPatch[])];
  const { base } = composed();
  const applier = createChainApplier();
  let last: ReturnType<typeof save> | undefined;
  for (let length = 1; length <= patches.length; length += 1) {
    last = applyCustomizationPatches(
      base,
      patches.slice(0, length),
      undefined,
      true,
      undefined,
      applier,
      undefined,
      true,
    );
    if (last.status !== 'applied') return last;
  }
  return last!;
};
const stepsOf = (of: Row) =>
  (
    (of.stateMachines as Row[]).find((m) => (m.entity as Row).targetId === JOB)!
      .transitions as Row[]
  ).map((t) => [t.label, t.linkedSteps ?? null]);
const reads = (from: Row, to: Row) => {
  const [a, b] = [from, to].map((of) =>
    normalizeApplicationPackage(
      structuredClone({ ...of, package: composed().base.package }) as never,
    ),
  );
  return renderReleaseDiff({
    diff: { changes: diffSemanticModels(a!, b!) } as never,
    from: a as never,
    storage: [],
    to: b as never,
  }).text;
};

test('the stages that stop bookings and a step between them give the same design in either order, with the owner’s answer', () => {
  for (const keeps of [true, false]) {
    const answer = [
      { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps },
    ];
    const stepFirst = authored(
      apply(...FETCHING, step('Fetch unit', 'fetch_for_repair')),
    );
    const listLast = authored(
      save(
        ...FETCHING,
        step('Fetch unit', 'fetch_for_repair'),
        list(stepFirst, LIST, answer),
      ),
    );
    const before = authored(apply(...FETCHING));
    const listFirst = authored(
      save(
        ...FETCHING,
        list(before, LIST),
        step('Fetch unit', 'fetch_for_repair', keeps),
      ),
    );
    assert.deepEqual(
      stepsOf(listLast),
      stepsOf(listFirst),
      'the order of two changes decides whether a repair has its unit',
    );
    assert.equal(
      liveMoveSteps(listLast).find((s) => s.action === 'Fetch unit')!.keeps,
      keeps,
    );
    // The approver reads the job, its action and the answer.
    const told = reads(stepFirst, listLast);
    assert.ok(
      told.includes(
        `“Fetch unit” on Jobs (it also does “Fetch for repair” on the Fleet units): ${
          keeps
            ? 'After this the jobs still has the fleet units: the fleet units cannot be booked until the jobs lets it go.'
            : 'After this the jobs no longer has the fleet units: it passes it on as it stands, for whoever may bring it back.'
        } This counts from the next time somebody does it.`,
      ),
      `the approver does not read what the list changes: ${told}`,
    );
    // Steps the list does not touch are not named.
    assert.doesNotMatch(told, /“Bring back” on Jobs/u);
    // A plan or another list later carries the answer on, and it can be changed.
    const kept = draftResourceStatusChange(
      bookingRuleTargets(listLast as never),
      UNIT,
      {
        fieldId: bookingRuleTargets(listLast as never).blocks[0]!.current!
          .predicate!.fieldId,
        values: LIST,
      },
    );
    assert.deepEqual(kept.at(-1)!.choices?.steps, answer);
    // Taken off the list again, the job takes the unit by itself, and the
    // approver reads that too.
    const narrower = authored(
      save(
        ...FETCHING,
        step('Fetch unit', 'fetch_for_repair'),
        list(stepFirst, LIST, answer),
        list(listLast, [stage('in_repair')]),
      ),
    );
    assert.match(
      reads(listLast, narrower),
      /“Fetch unit” on Jobs \(it also does “Fetch for repair” on the Fleet units\): it now takes the fleet units, which cannot be booked until the jobs lets it go\./u,
    );
  }
});

test('a list that leaves the meaning of a step in use open is refused by name, whoever wrote it; a live one is in nobody’s way', () => {
  const inUse = [...FETCHING, step('Fetch unit', 'fetch_for_repair')];
  const now = authored(apply(...inUse));
  const said =
    /“Fetch unit” on Jobs \(it also does “Fetch for repair” on the Fleet units\)\. It goes between two stages in which Fleet units cannot be booked\. Say yes or no for it\. After this, does this record still have the Fleet units\?/u;
  assert.throws(() => list(now, LIST), said);
  // Written past the form and the assistant: refused where it is saved.
  const answered = list(now, LIST, [
    { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps: true },
  ]) as unknown as { patches: { choices: Row | null }[] };
  const silent = structuredClone(answered);
  delete silent.patches.at(-1)!.choices!.steps;
  const refused = save(...inUse, silent);
  assert.equal(refused.status, 'refused', 'nobody was asked');
  assert.match((refused as { message: string }).message, said);
  // The same change live from before it asked: applied again as every save
  // does first (`#reproduce`: the check on, each recorded change in its turn
  // the last), and the company's next change goes through.
  const live = authored(replayed(...inUse, silent));
  assert.equal(
    liveMoveSteps(live).find((s) => s.action === 'Fetch unit')!.keeps,
    false,
  );
  authored(
    save(...inUse, silent, {
      kind: 'addRecordType',
      label: 'Notes',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
  );
  // Another link of the same action is another step: it asks for itself.
  assert.throws(
    () =>
      list(now, LIST, [
        {
          entity: JOB,
          action: 'Fetch unit',
          link: `${NS}:relation.${TYPES.job}_customer`,
          keeps: true,
        },
      ]),
    /“Fetch unit” does not go between two of the stages/u,
    'an answer about another link was taken for this step',
  );
  // An answer about an action that does not ask is refused, too.
  assert.throws(
    () =>
      list(now, LIST, [
        { entity: JOB, action: 'Fetch unit', link: UNIT_LINK, keeps: true },
        { entity: JOB, action: 'Bring back', link: UNIT_LINK, keeps: true },
      ]),
    /“Bring back” does not go between two of the stages/u,
  );
});

/** A unit with a third stage, and a job that takes it in, paints it and gives
 * it back: three actions, each with a step. */
const PAINT = 'In paint';
const PAINTING = [
  {
    kind: 'extendLifecycle',
    entity: UNIT,
    states: [
      { label: NEEDS, role: 'attention' },
      { label: PAINT, role: 'attention' },
    ],
    transitions: [
      { label: 'Report a fault', from: 'Available', to: NEEDS },
      { label: 'Fetch for repair', from: NEEDS, to: 'In repair' },
      { label: 'Paint', from: 'In repair', to: PAINT },
      { label: 'Paint is dry', from: PAINT, to: 'Available' },
    ],
  },
  {
    kind: 'extendLifecycle',
    entity: JOB,
    states: [
      { label: 'Fetched', role: 'inProgress' },
      { label: 'Painting', role: 'inProgress' },
    ],
    transitions: [
      { label: 'Fetch unit', from: 'Open', to: 'Fetched' },
      { label: 'To paint', from: 'Fetched', to: 'Painting' },
      { label: 'Finish', from: 'Painting', to: 'Closed' },
    ],
  },
] as unknown as CustomizationPatch[];
/** In the order a job does them. */
const DONE = [
  { action: 'Fetch unit', move: 'fetch_for_repair', from: 'needs_repair' },
  { action: 'To paint', move: 'paint', from: 'in_repair', to: 'in_paint' },
  { action: 'Finish', move: 'paint_is_dry', from: 'in_paint' },
] as const;
/** What the page asks when this is submitted: the action, and the answer that
 * is ticked before the owner touches it; and what it says of that answer. */
const asksFor = async (of: Row, submission: Record<string, string>) => {
  const { html } = await renderCustomizeScreen(
    {
      status: () =>
        Promise.resolve({
          rollbackAvailable: false,
          activeChain: [],
          activeFence: 2,
          upgrades: [],
          upgradeRefusal: null,
          activeReleaseId: 'r',
          activeReleaseRoot: 'a'.repeat(64),
          patches: [],
        }),
      targets: () => Promise.resolve(customizationTargets(of as never)),
      draft: () => Promise.resolve({ status: 'refused', message: 'stop here' }),
    } as unknown as Parameters<typeof renderCustomizeScreen>[0],
    '/?customize',
    { action: 'draft', ...submission },
  );
  return Object.fromEntries(
    [
      ...html.matchAll(
        /<fieldset[^>]*data-linked-step-keeps[^>]*>.*?<\/fieldset>/gsu,
      ),
    ].map(([part]) => [
      /<legend>(.*?) on Jobs:/u.exec(part)?.[1] ?? 'the step',
      {
        ticked: /value="(yes|no)" checked/u.exec(part)?.[1],
        noLater: part.includes('No later action'),
      },
    ]),
  );
};
const listForm = (of: Row, values: readonly string[]) => ({
  kind: 'declareResourceBlock',
  resourceEntity: UNIT,
  statusField: bookingRuleTargets(of as never).blocks.find(
    (b) => b.resourceEntity === UNIT,
  )!.current!.predicate!.fieldId,
  ...Object.fromEntries(values.map((value) => [`status:${value}`, 'on'])),
});
const YES = { ticked: 'yes', noLater: false };
const NO = { ticked: 'no', noLater: true };

test('the proposal looks at the list being chosen: the steps first and the list last, a list made longer, and a last action', async () => {
  const steps = DONE.map(({ action, move }) => step(action, move));
  const inUse = authored(apply(...PAINTING, ...steps));
  const ALL = ['needs_repair', 'in_repair', 'in_paint'].map(stage);
  assert.deepEqual(
    await asksFor(inUse, listForm(inUse, ALL)),
    { 'Fetch unit': YES, 'To paint': YES },
    'with the list last, the page proposes that a job at work has nothing',
  );
  // One stage more than today: “Finish” starts in the very stage added.
  assert.deepEqual(
    await asksFor(inUse, listForm(inUse, ['in_repair', 'in_paint'].map(stage))),
    { 'To paint': YES },
    'with one stage added, the page proposes that a job at work has nothing',
  );
  // A job whose last action moves the unit never brings it back.
  const last = authored(apply(...PAINTING, ...steps.slice(0, 2)));
  assert.deepEqual(await asksFor(last, listForm(last, ALL)), {
    'Fetch unit': YES,
    'To paint': NO,
  });
});

/** What the page reads for its questions: which steps are asked about, and
 * the answer it proposes for each (the page itself is above). */
const listAsks = (of: Row, values: readonly string[]) => {
  const block = bookingRuleTargets(of as never).blocks.find(
    (b) => b.resourceEntity === UNIT,
  )!;
  const chosen = {
    fieldId: block.current!.predicate!.fieldId,
    values: [...values] as [string, ...string[]],
  };
  return Object.fromEntries(
    askedByBlock(block, chosen).map((one) => [
      one.action,
      proposesToKeep(one, chosen) ? 'yes' : 'no',
    ]),
  );
};
const stepAsks = (of: Row, { action, move }: (typeof DONE)[number]) => {
  const offer = linkedStepTargets(of).find((one) => one.entityId === JOB)!;
  const one = offer.steps.find(
    (s) =>
      s.link === UNIT_LINK &&
      s.operation === `${NS}:operation.${TYPES.unit}_action_${move}`,
  )!;
  return one.asksKeeps
    ? {
        [action]: offer.moves
          .find((m) => m.action === action)!
          .movesLater?.includes(one.link!)
          ? 'yes'
          : 'no',
      }
    : {};
};

test('in every order of three steps and their list, what is proposed is what the later actions do', () => {
  const ALL = ['needs_repair', 'in_repair', 'in_paint'];
  let orders = 0;
  const go = (
    done: readonly number[],
    made: readonly CustomizationPatch[],
    now: Row,
  ) => {
    if (done.length === 4) {
      orders += 1;
      return;
    }
    for (const next of [0, 1, 2, 3].filter((n) => !done.includes(n))) {
      // Worked out here from the three actions themselves, not from the design.
      const stops = next === 3 || done.includes(3) ? ALL : ['in_repair'];
      const inPlace = [...done, next].filter((n) => n < 3);
      const between = (n: number) =>
        n < 2 && stops.includes(DONE[n]!.from) && stops.length === 3;
      const proposal = (n: number) =>
        inPlace.some((m) => m > n && stops.includes(DONE[m]!.from));
      const asked = (next === 3 ? inPlace : [next]).filter(between);
      const change = DONE[next];
      const page = change
        ? stepAsks(now, change)
        : listAsks(now, ALL.map(stage));
      const order = [...done, next].join(' ');
      assert.deepEqual(
        page,
        Object.fromEntries(
          asked.map((n) => [DONE[n]!.action, proposal(n) ? 'yes' : 'no']),
        ),
        `order ${order}: the page proposes what no action does`,
      );
      const patch = change
        ? step(
            change.action,
            change.move,
            asked.includes(next) && proposal(next),
          )
        : list(
            now,
            ALL.map(stage),
            asked.map((n) => ({
              entity: JOB,
              action: DONE[n]!.action,
              link: UNIT_LINK,
              keeps: proposal(n),
            })),
          );
      // The list takes a rule of the company off, so it is saved after all of
      // its changes; a step is saved on the design as it stands.
      go(
        [...done, next],
        [...made, patch],
        authored(
          change
            ? applyCustomizationPatches(now as never, [patch], undefined, true)
            : save(...PAINTING, ...made, patch),
        ),
      );
    }
  };
  go([], [], authored(apply(...PAINTING)));
  assert.equal(orders, 24);
});

test('changes recorded in batch 259 compile again to the same releases, and one of each company is refused when it is saved', () => {
  const { shipped, ...companies } = olderDesigns();
  for (const { changes, offending } of Object.values(companies)) {
    const chain = changes.map(({ change }) => change);
    const recorded = compiled(chain, { recorded: true });
    assert.ok(
      recorded.status === 'compiled',
      `a recorded change is refused: ${JSON.stringify(recorded)}`,
    );
    if (shipped === shippedNow())
      assert.deepEqual(
        recorded.steps.map((step) => step.release.releaseRoot),
        changes.map(({ releaseRoot }) => releaseRoot),
      );
    // Saved today, each before it is accepted and that one is not.
    const saved = compiled(chain);
    assert.equal(saved.status, 'refused');
    assert.equal((saved as { patchIndex?: number }).patchIndex, offending);
    // The next change is asked about itself, not about the recorded ones.
    const next = compiled(chain, {
      startAt: chain.length - 1,
      tip: recorded.steps.at(-2)!.release,
    });
    assert.equal(
      next.status,
      chain.length - 1 === offending ? 'refused' : 'compiled',
      JSON.stringify(next).slice(0, 400),
    );
  }
});
