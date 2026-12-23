/**
 * BOOKING-EDGES-1, review round 1 (B1): the order in which an owner makes two
 * changes decides nothing. A rule on a move and a linked step on the same move
 * give one design; a step taken off leaves the rule; and a design in which two
 * records wait for each other is refused when drafted and when compiled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { linkableMove } from '../../packages/canonical-model/src/linked-step.js';
import { compiledMoveConditions } from '../../packages/canonical-model/src/move-condition.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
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
  };
  const said = (outcome: ReturnType<typeof apply>) => {
    assert.equal(outcome.status, 'refused', 'a dead end was accepted');
    return (outcome as { message: string }).message;
  };
  const after = said(apply(always));
  assert.equal(said(ruleFirst(always)), after);
  assert.equal(
    after,
    `“${GIVE}” on Jobs waits until the linked Fleet units is Available, but the linked step of “${GIVE}” on Jobs is what lets the Fleet units go from In repair. Neither could ever be done. Make the rule leave out a record with no Fleet units linked: then it does not stop the action that brings the Fleet units there itself. If that rule is live already, leave the linked step off “${GIVE}” instead.`,
  );
});

test('the compiler refuses the dead end too, whatever wrote it', () => {
  // The rule as it would stand, had nobody looked when it was drafted.
  const always = authored(
    applyCustomizationPatches(composed().base, [
      ...chain().slice(0, STEP_AT()),
      {
        kind: 'guardMove',
        entity: JOB,
        action: 'Close',
        requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
      },
    ]),
  );
  const tampered = structuredClone(composed().authored);
  tampered.formulaRules = always.formulaRules;
  assert.throws(
    () =>
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        tampered,
        customPermissionBindings(tampered),
      ),
    /“Return unit to service” on Jobs waits until the linked Fleet units is Available, but/u,
    'the compiler accepted a design in which two records wait for each other',
  );
});

test('an undo that takes the unit again goes with its step in one change; without it nobody could tell when a job holds, and it is refused', () => {
  const reopen = {
    kind: 'extendLifecycle',
    entity: JOB,
    states: [],
    transitions: [
      { label: 'Repair again', from: 'Closed', to: 'Unit in repair' },
    ],
  };
  const again = {
    kind: 'addLinkedStep',
    entity: JOB,
    action: 'Repair again',
    link: UNIT_LINK,
    operation: `${NS}:operation.${TYPES.unit}_action_send_to_repair`,
  };
  const both = authored(apply(reopen, again));
  const alone = apply(reopen);
  assert.equal(alone.status, 'refused', 'the stage was guessed');
  const sentence =
    'A record of Jobs in Unit in repair could hold its Fleet units or not: after “Take unit in” it does, after “Repair again” it does not. Nobody could tell which. Change “Repair again” on Jobs: give it, in the same change, a linked step that moves the Fleet units too, or let it lead to a stage of its own.';
  assert.equal((alone as { message: string }).message, sentence);
  // The compiler too, whatever wrote it: the same design without the step.
  const tampered = structuredClone(both);
  tampered.package = composed().base.package;
  const move = (tampered.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((one) => one.label === 'Repair again')!;
  assert.ok(move.linkedSteps);
  delete move.linkedSteps;
  assert.throws(
    () =>
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        tampered,
        customPermissionBindings(tampered),
      ),
    /Nobody could tell which\. Change “Repair again” on Jobs/u,
    'the compiler accepted a stage nobody could tell',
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
