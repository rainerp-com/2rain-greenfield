/**
 * FACTS-1, without a database: one table of facts, the bytes the older facts
 * had, and the two new ones drafted alike by the form and the assistant, read
 * by the approver, and refused where they cannot be asked.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  ownWorkForms,
  ownWorkSubmission,
} from '../../apps/web/src/customize-screen.js';
import { recordFactSubmission } from '../../apps/web/src/record-fact-forms.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledMoveConditions,
  CompiledMoveConditions,
  moveConditionProblem,
  RECORD_FACT_OPERATION_READER,
} from '../../packages/canonical-model/src/move-condition.js';
import { mutualWaitProblem } from '../../packages/canonical-model/src/record-hold.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import type { CustomizationTargets } from '../../packages/customization/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  draftPatchFromRequest,
  DRAFT_CUSTOMIZATION_TOOL,
  parseCustomizationPatch,
  RECORD_FACT_ELSEWHERE,
} from '../../packages/customization/src/index.js';
import {
  composeFacts,
  FACT_RULES,
  FACT_STEPS,
  PURCHASE,
  RECEIVED,
  VISIT,
  visitsStep,
} from '../helpers/record-facts-setup.js';
import { composeReturnedUnit } from '../helpers/returned-unit-setup.js';
import {
  companyInitial,
  entity,
  normalized,
  relation,
  TYPES,
} from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const full = composeFacts();
const bare = composeFacts([visitsStep]);
const targets = customizationTargets(
  normalized(bare.authored) as never,
) as CustomizationTargets;
const { job } = TYPES;
const NS = 'northstar.app';
const stage = (local: string) => `${NS}:state.${VISIT}_${local}`;
const compiledOf = (of: Row) =>
  (of.stateMachines as Row[]).flatMap((machine) =>
    (machine.transitions as Row[]).flatMap((t) => {
      const c = compiledMoveConditions(of, machine as never, t);
      return c ? [{ id: String(t.transitionId), c }] : [];
    }),
  );
const member = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.ok(result.status === 'parsed', JSON.stringify(result).slice(0, 600));
  return result.patch;
};
const issues = (change: unknown) => {
  const result = parseCustomizationPatch(change);
  assert.equal(result.status, 'invalid');
  return (result as { issues: readonly string[] }).issues;
};
const refusedBy = (change: unknown) => {
  const outcome = applyCustomizationPatches(full.base, [
    ...bare.changes.map((one) => one.patch),
    member(change),
  ]);
  assert.notEqual(outcome.status, 'applied', 'the rule was accepted');
  return JSON.stringify(outcome);
};
async function assistant(input: unknown) {
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    { name: DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  return draftPatchFromRequest(
    {
      modelId: 'record-facts-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Make the change the owner asked for',
    targets,
  );
}

test('the five older facts compile to the bytes they had before the table', () => {
  const of = compiledOf(composeReturnedUnit().authored);
  assert.deepEqual(
    [...new Set(of.flatMap((o) => o.c.map((c) => c.kind)))],
    ['notBooked', 'linkedIn', 'partsTaken', 'clocksStopped', 'linesIn'],
  );
  // Taken from the merged base, before `record-fact.ts` existed.
  assert.equal(
    createHash('sha256').update(JSON.stringify(of)).digest('hex'),
    '4af3996952bcb3a28831f01928e30c74be55b3c798b55ffb4bf25806e4831933',
    'an old design compiles to other bytes',
  );
});

test('a release carries both new facts whole, on its own reader rung', () => {
  const { compiled } = companyInitial(full);
  const text = (
    compiled as unknown as {
      application: { artifacts: { canonicalBytesBase64: string }[] };
    }
  ).application.artifacts
    .map((a) => Buffer.from(a.canonicalBytesBase64, 'base64').toString())
    .join('\n');
  // The compiled shapes, which only the operation catalog has.
  for (const compiledShape of [
    /"kind":"countedInFull"[^{}]*"remainingQueryId":/u,
    /"kind":"linkedHereIn"[^{}]*"sourceStateFieldId":/u,
  ])
    assert.ok(
      compiledShape.test(text),
      'a condition was lost on the way into the release',
    );
  const definition = normalized(full.authored);
  for (const { c } of compiledOf(definition as unknown as Row))
    assert.ok(CompiledMoveConditions.safeParse(c).success);
  assert.ok(
    postingOperationReaderFloors(definition).includes(
      RECORD_FACT_OPERATION_READER,
    ),
  );
  assert.ok(
    !postingOperationReaderFloors(normalized(bare.authored)).includes(
      RECORD_FACT_OPERATION_READER,
    ),
    'a design without the facts asks for a newer reader',
  );
});

test('the form and the assistant draft the same two rules', async () => {
  const of = (type: string) =>
    targets.guardMoves!.find((t) => t.entityId === entity(type))!;
  const html = ownWorkForms(of(job)).join('');
  assert.match(html, /Jobs waits for every Visits record/u);
  assert.match(html, /named only to a person who may read them/u);
  const same = async (
    rule: (typeof FACT_RULES)[keyof typeof FACT_RULES],
    form: Row,
    chosen: Row,
  ) => {
    const target = targets.guardMoves!.find((t) => t.entityId === rule.entity)!;
    assert.deepEqual(ownWorkSubmission(target, form as never), rule.requires);
    const drawn = ownWorkForms(target).join('');
    for (const [name, value] of Object.entries(form))
      assert.ok(
        drawn.includes(
          value === 'on'
            ? `name="${name}"`
            : `name="${name}" value="${String(value)}"`,
        ),
        `no form offers ${name}`,
      );
    const drafted = await assistant({
      kind: 'guardMove',
      entity: rule.entity,
      action: target.moves.find((m) => m.label === rule.action)!.operationId,
      ...chosen,
    });
    assert.ok(
      'status' in drafted && drafted.status === 'parsed',
      JSON.stringify(drafted).slice(0, 600),
    );
    assert.deepEqual(drafted.patch, member(rule));
  };
  await same(
    FACT_RULES.close,
    {
      requires: 'linkedHereIn',
      linkedHere: relation(`${VISIT}_job`),
      [`stage:${stage('finished')}`]: 'on',
      [`stage:${stage('cancelled')}`]: 'on',
      whenNone: 'allow',
    },
    {
      linkedHereIn: {
        link: relation(`${VISIT}_job`),
        states: [stage('finished'), stage('cancelled')],
        whenNone: 'allow',
      },
    },
  );
  await same(
    FACT_RULES.received,
    { requires: 'countedInFull', count: RECEIVED },
    { countedInFull: RECEIVED },
  );
  // Nothing chosen that is not on offer.
  for (const form of [
    { requires: 'linkedHereIn', linkedHere: relation(`${VISIT}_job`) },
    { requires: 'linkedHereIn', linkedHere: 'northstar.app:relation.other' },
    { requires: 'countedInFull', count: RECEIVED },
  ])
    assert.equal(recordFactSubmission(of(job), form), null);
  const unlisted = await assistant({
    kind: 'guardMove',
    entity: entity(job),
    action: of(job).moves[0]!.operationId,
    countedInFull: RECEIVED,
  });
  assert.ok(
    !('status' in unlisted && unlisted.status === 'parsed'),
    'the assistant drafted a count the record does not have',
  );
});

test('the approver reads what each rule waits for, and who is told', () => {
  const lines = moveConditionLines(
    normalized(bare.authored) as never,
    normalized(full.authored) as never,
  );
  const line = (start: RegExp) => lines.filter((one) => start.test(one));
  assert.deepEqual(line(/^Close and Return unit to service on Jobs/u), [
    'Close and Return unit to service on Jobs is refused while a Visits record that links to it is not Finished or Cancelled. Which ones is told only to a person who may read them. A Jobs that no Visits record links to is not affected. This is looked at when the action is made: a Visits record can still be added or reopened afterwards.',
  ]);
  assert.deepEqual(line(/^Close on Purchase orders/u), [
    'Close on Purchase orders is refused while something on its Order lines is not yet counted by Goods receipts. What is left is named only to a person who may read all that decides it. For anybody else it counts as not finished, so they cannot do this. A Purchase orders without any line is refused too.',
  ]);
  assert.match(
    line(/^Send to repair on Fleet units/u).join(),
    /warns the person, who may still confirm, while a Jobs record that links to it is not Closed\./u,
  );
});

test('a fact that cannot be asked is refused in words, and an unknown key at all', () => {
  const close = FACT_RULES.close;
  assert.match(
    refusedBy({
      ...close,
      requires: { ...close.requires, states: ['Paid'] },
    }),
    /Visits has no stage \\"Paid\\"\. Its stages are: Planned, Finished, Cancelled\./u,
  );
  assert.match(
    refusedBy({
      ...close,
      requires: { ...close.requires, link: relation(`${job}_fleet_unit`) },
    }),
    /No record type with stages links to Jobs/u,
  );
  assert.match(
    refusedBy({ ...FACT_RULES.received, entity: entity(job) }),
    /Nothing counts the lines of Jobs in that way\./u,
  );
  assert.ok(
    issues({
      ...close,
      requires: { ...close.requires, cost: 'below' },
    }).some((one) => /[Uu]nrecognized key/u.test(one)),
  );
  // No filter, paper or formula asks a fact.
  assert.equal(
    issues({
      kind: 'saveListView',
      filters: [{ kind: 'countedInFull', count: RECEIVED }],
    }).find((one) => one === RECORD_FACT_ELSEWHERE),
    RECORD_FACT_ELSEWHERE,
  );
  // The compiler refuses what Customize would not have written.
  const bent = JSON.parse(
    JSON.stringify(normalized(full.authored)).replaceAll(
      `"measureId":"${RECEIVED}","otherwise"`,
      '"measureId":"northstar.app:measure.other","otherwise"',
    ),
  ) as Row;
  const everyMachine = new Set(
    (bent.stateMachines as Row[]).map((m) => String(m.machineId)),
  );
  assert.equal(
    moveConditionProblem(bent, everyMachine)?.subject,
    `${NS}:transition.${PURCHASE}_close`,
  );
});

test('a job that waits for its visits, and visits that wait for the job, are refused together', () => {
  const back = member({
    kind: 'guardMove',
    entity: entity(VISIT),
    action: 'Finish',
    requires: {
      kind: 'linkedIn',
      link: relation(`${VISIT}_job`),
      states: ['Closed'],
    },
  });
  const strict = member({
    ...FACT_RULES.close,
    requires: { ...FACT_RULES.close.requires, states: ['Finished'] },
  });
  const outcome = applyCustomizationPatches(full.base, [
    ...bare.changes.map((one) => one.patch),
    strict,
    back,
  ]);
  assert.match(
    outcome.status === 'applied'
      ? (mutualWaitProblem(outcome.authored)?.rule ?? 'accepted')
      : JSON.stringify(outcome),
    /Neither could ever be done/u,
  );
  assert.equal(mutualWaitProblem(full.authored), null);
  assert.equal(FACT_STEPS.length, 4);
});
