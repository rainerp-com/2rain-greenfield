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
  declaresRecordFacts,
  moveConditionProblem,
  RECORD_FACT_OPERATION_READER,
} from '../../packages/canonical-model/src/move-condition.js';
import { LINE_COST_OPERATION_READER } from '../../packages/canonical-model/src/line-stock.js';
import { partsReads } from '../../packages/canonical-model/src/record-fact.js';
import {
  mutualWaitProblem,
  mutualWaits,
  pairWaits,
} from '../../packages/canonical-model/src/record-hold.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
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
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { composeReturnedUnit } from '../helpers/returned-unit-setup.js';
import { hireSteps } from '../helpers/line-own-stages.js';
import {
  companyInitial,
  composeSteps,
  entity,
  link,
  normalized,
  recordType,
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

test('lines with stages of their own are asked for those, as before a condition could look through a line', () => {
  for (const hireHasStages of [true, false]) {
    const { authored } = composeSteps(hireSteps(hireHasStages));
    // Taken from 2d55460ef, before PARTS-BY-SECTION-1.
    assert.deepEqual(
      compiledOf(authored).flatMap((one) => one.c),
      [
        {
          kind: 'linkedHereIn',
          relationId: relation('custom_hires_lines_machine'),
          sourceEntityId: entity('custom_hires_lines'),
          sourceStateFieldId: `${NS}:derived_state_field.machine.custom_hires_lines`,
          stateIds: [`${NS}:state.custom_hires_lines_back`],
          whenNone: 'allow',
          readQueryId: `${NS}:query.custom_hires_lines_get`,
          otherwise: 'refuse',
        },
      ],
      'an approved condition on the stage of a line compiles to other bytes',
    );
    assert.ok(
      !postingOperationReaderFloors(authored).includes(
        LINE_COST_OPERATION_READER,
      ),
      'an old design asks for a newer reader',
    );
  }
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
  // Provisional numbers: GREEN-TAG-1's three stand above this one until the
  // join puts it on top, so the floor is asked for, not the number alone.
  assert.ok(declaresRecordFacts(definition));
  assert.ok(
    Math.max(...postingOperationReaderFloors(definition)) >=
      RECORD_FACT_OPERATION_READER,
  );
  assert.ok(
    !declaresRecordFacts(normalized(bare.authored)),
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
    'Close and Return unit to service on Jobs is refused while a Visits record that links to it is not Finished or Cancelled. Which ones is told only to a person who may read them. A Jobs that no Visits record links to is not affected. An archived one is not looked at. With more than 500 that are not archived it is refused. This is looked at when the action is made: a Visits record can still be added or reopened afterwards.',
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

/** What the owner reads when these changes come after the company's own. */
const after = (...changes: readonly unknown[]) =>
  applyCustomizationPatches(full.base, [
    ...bare.changes.map((one) => one.patch),
    ...changes.map(member),
  ]);
const refusedAs = (outcome: ReturnType<typeof after>, why: string) => {
  assert.equal(outcome.status, 'refused', why);
  return (outcome as { message: string }).message;
};

test('a recorded design in which many wait for themselves is applied again and compiled; the change that brings it is refused', () => {
  const chain = [
    ...bare.changes.map((one) => one.patch),
    member({
      kind: 'addLinkedStep',
      entity: entity(VISIT),
      action: 'Finish',
      link: relation(`${VISIT}_job`),
      operation: `${NS}:operation.${job}_action_close`,
    }),
    member({
      ...FACT_RULES.close,
      requires: { ...FACT_RULES.close.requires, states: ['Finished'] },
    }),
  ];
  const apply = (recorded: boolean) =>
    applyCustomizationPatches(
      full.base,
      chain,
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      recorded,
    );
  const saved = apply(false);
  assert.equal(saved.status, 'refused');
  assert.match(
    (saved as { message: string }).message,
    /could ever do “Finish”/u,
  );
  const again = apply(true);
  assert.ok(
    again.status === 'applied',
    `the company is locked out of Customize: ${JSON.stringify(again)}`,
  );
  assert.deepEqual(pairWaits(again.authored), []);
  assert.equal(mutualWaits(again.authored).length, 1);
});

test('a job that waits for every visit, and a visit that closes the job, are refused in either order', async () => {
  const everyVisit = {
    ...FACT_RULES.close,
    requires: { ...FACT_RULES.close.requires, states: ['Finished'] },
  };
  const closes = {
    kind: 'addLinkedStep',
    entity: entity(VISIT),
    action: 'Finish',
    link: relation(`${VISIT}_job`),
    operation: `${NS}:operation.${job}_action_close`,
  };
  const why = 'two visits could never be finished, and it was accepted';
  const said = refusedAs(after(everyVisit, closes), why);
  assert.equal(
    said,
    '“Finish” on Visits also does “Close” on the linked Jobs, and “Close” on Jobs waits until every Visits record that links to it is Finished. With two open Visits records, neither could ever do “Finish”. Leave the linked step off and do “Close” by hand, or let the rule only warn if it is not live yet.',
  );
  assert.equal(refusedAs(after(closes, everyVisit), why), said);
  // "Cancelled" ticked too does not finish either of them.
  assert.match(
    refusedAs(after(closes, FACT_RULES.close), why),
    /With two open Visits records, neither could ever do “Finish”/u,
  );
  // A rule that only warns stops nobody.
  assert.equal(
    after(closes, { ...everyVisit, otherwise: 'warn' }).status,
    'applied',
  );
  // The form and the assistant write the same rule, so they read the same.
  const target = targets.guardMoves!.find((t) => t.entityId === entity(job))!;
  const formed = {
    kind: 'guardMove',
    entity: entity(job),
    action: 'Close',
    requires: ownWorkSubmission(target, {
      requires: 'linkedHereIn',
      linkedHere: relation(`${VISIT}_job`),
      [`stage:${stage('finished')}`]: 'on',
      whenNone: 'allow',
    } as never),
  };
  assert.equal(refusedAs(after(closes, formed), why), said);
  const drafted = await assistant({
    kind: 'guardMove',
    entity: entity(job),
    action: target.moves.find((m) => m.label === 'Close')!.operationId,
    linkedHereIn: {
      link: relation(`${VISIT}_job`),
      states: [stage('finished')],
      whenNone: 'allow',
    },
  });
  assert.ok('status' in drafted && drafted.status === 'parsed');
  assert.equal(refusedAs(after(closes, drafted.patch), why), said);
  // The compiler, whatever wrote the design.
  const stepped = after(closes);
  const ruled = after(everyVisit);
  assert.ok(stepped.status === 'applied' && ruled.status === 'applied');
  const tampered = structuredClone(stepped.authored) as unknown as Row;
  const machineOf = (of: unknown) =>
    ((of as Row).stateMachines as Row[]).find((m) =>
      String(m.machineId).endsWith(`machine.${job}`),
    )!;
  for (const move of machineOf(tampered).transitions as Row[]) {
    const conditions = (machineOf(ruled.authored).transitions as Row[]).find(
      (one) => one.transitionId === move.transitionId,
    )?.conditions;
    if (conditions) move.conditions = conditions;
  }
  tampered.package = full.base.package;
  assert.match(
    mutualWaitProblem(tampered)?.rule ?? 'accepted',
    /neither could ever do “Finish”/u,
  );
  // BATCH-262: it is asked of the change that is saved. The compiler judges
  // recorded changes at every compile, and one of those locks nobody out.
  assert.doesNotThrow(() =>
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      tampered as never,
      customPermissionBindings(tampered as never),
    ),
  );
});

/** A record type with stages of its own, for the designs of review round 2. */
const staged = (
  label: string,
  states: readonly string[],
  moves: readonly (readonly [string, string, string, boolean?])[],
  links: readonly unknown[] = [],
) => [
  recordType(label, [{ label: 'Name', type: 'text', required: true }]),
  ...links,
  {
    kind: 'declareLifecycle',
    entity: entity(`custom_${label.toLowerCase()}`),
    initial: states[0],
    states: states.map((state) => ({ label: state })),
    transitions: moves.map(([name, from, to, cancels]) => ({
      label: name,
      from,
      to,
      ...(cancels ? { cancels: true } : {}),
    })),
  },
];
const action = (of: string, name: string) =>
  `${NS}:operation.${of}_action_${name}`;

test('a stage that is come out of again does not help two begun visits to finish', () => {
  const calls = (again: boolean) =>
    staged(
      'Calls',
      ['Planned', 'Started', 'Finished', 'Cancelled'],
      [
        ['Start', 'Planned', 'Started'],
        ['Finish', 'Started', 'Finished'],
        ['Cancel', 'Planned', 'Cancelled', true],
        ['Call off', 'Started', 'Cancelled', true],
        ...(again ? ([['Plan again', 'Cancelled', 'Planned']] as const) : []),
      ],
      [link(entity('custom_calls'), 'Job', entity(job))],
    );
  const rule = {
    kind: 'guardMove',
    entity: entity(job),
    action: 'Close',
    requires: {
      kind: 'linkedHereIn',
      link: relation('custom_calls_job'),
      states: ['Finished', 'Cancelled'],
      whenNone: 'allow',
    },
  };
  const closes = {
    kind: 'addLinkedStep',
    entity: entity('custom_calls'),
    action: 'Finish',
    link: relation('custom_calls_job'),
    operation: action(job, 'close'),
  };
  const why =
    'two begun visits could never be finished, because one can be planned again';
  for (const again of [true, false])
    for (const order of [
      [rule, closes],
      [closes, rule],
    ])
      assert.match(
        refusedAs(after(...calls(again), ...order), why),
        /^“Finish” on Calls also does “Close” on the linked Jobs, and “Close” on Jobs waits until every Calls record that links to it is Finished or Cancelled\. With two open Calls records, neither could ever do “Finish”\./u,
      );
  for (const one of [
    [rule],
    [closes],
    [closes, { ...rule, otherwise: 'warn' }],
  ])
    assert.equal(after(...calls(true), ...one).status, 'applied');
});

test('a machine that goes round, free, in repair and free again, does not help two begun repairs', () => {
  const fixes = relation('custom_fixes_machine');
  const design = [
    ...staged(
      'Machines',
      ['Free', 'In repair'],
      [
        ['Take in', 'Free', 'In repair'],
        ['Give back', 'In repair', 'Free'],
      ],
    ),
    ...staged(
      'Fixes',
      ['Planned', 'Begun', 'Closed'],
      [
        ['Begin', 'Planned', 'Begun'],
        ['Close', 'Begun', 'Closed'],
      ],
      [link(entity('custom_fixes'), 'Machine', entity('custom_machines'))],
    ),
  ];
  const step = (own: string, does: string) => ({
    kind: 'addLinkedStep',
    entity: entity('custom_fixes'),
    action: own,
    link: fixes,
    operation: action('custom_machines', does),
  });
  const [begin, close] = [step('Begin', 'take_in'), step('Close', 'give_back')];
  const rule = (...states: string[]) => ({
    kind: 'guardMove',
    entity: entity('custom_machines'),
    action: 'Give back',
    requires: {
      kind: 'linkedHereIn',
      link: fixes,
      states,
      whenNone: 'allow',
    },
  });
  const why = 'two begun repairs of one machine could never be closed';
  for (const all of [rule('Closed'), rule('Planned', 'Closed')])
    for (const order of [
      [begin, close, all],
      [all, begin, close],
      [begin, all, close],
    ])
      assert.match(
        refusedAs(after(...design, ...order), why),
        /^“Close” on Fixes also does “Give back” on the linked Machines, and “Give back” on Machines waits until every Fixes record that links to it is (?:Planned or )?Closed\. With two open Fixes records, neither could ever do “Close”\./u,
      );
  // The last repair is closed, and then somebody gives the machine back.
  assert.equal(
    after(...design, begin, rule('Planned', 'Closed')).status,
    'applied',
  );
});

/** Every order in which these can be sent. */
const orders = <T>(of: readonly T[]): T[][] =>
  of.length < 2
    ? [[...of]]
    : of.flatMap((one, i) =>
        orders([...of.slice(0, i), ...of.slice(i + 1)]).map((rest) => [
          one,
          ...rest,
        ]),
      );

/** The same changes on a design that is applied once. */
const onto = (...design: readonly unknown[]) => {
  const start = after(...design);
  assert.ok(start.status === 'applied');
  return (rules: readonly unknown[]) =>
    applyCustomizationPatches(start.authored as never, rules.map(member));
};

/** Saved one after another, as a person does: the first that is refused, or
 * the last. What was so before a change is not held against it. */
const inTurn = (
  sent: ReturnType<typeof onto>,
  order: readonly unknown[],
): ReturnType<ReturnType<typeof onto>> => {
  for (let saved = 1; saved < order.length; saved += 1) {
    const outcome = sent(order.slice(0, saved));
    if (outcome.status !== 'applied') return outcome;
  }
  return sent(order);
};

test('a rule on the action itself does not hide that two can never finish', () => {
  const why = 'nobody could ever finish one of two, and it was accepted';
  interface Case {
    readonly one: string;
    readonly many: readonly string[];
    readonly moves: Parameters<typeof staged>[2];
    /** The action on the many: its name, what it does, and only while. */
    readonly does: readonly [name: string, operation: string, stage: string];
    readonly waits: readonly [move: string, state: string];
    readonly to: string;
  }
  const cases: Record<string, Case> = {
    // Pay the bill, and its order is closed; only while the order is open.
    Bills: {
      one: 'Orders',
      many: ['Draft', 'Paid'],
      moves: [
        ['Close', 'Open', 'Closed'],
        ['Reopen', 'Closed', 'Open'],
      ],
      does: ['Pay', 'close', 'Open'],
      waits: ['Close', 'Paid'],
      to: 'Open',
    },
    Deliveries: {
      one: 'Orders',
      many: ['Planned', 'Delivered'],
      moves: [
        ['Pack', 'Open', 'Packed'],
        ['Complete', 'Packed', 'Complete'],
      ],
      does: ['Deliver', 'complete', 'Packed'],
      waits: ['Complete', 'Delivered'],
      to: 'Open',
    },
    Repairs: {
      one: 'Machines',
      many: ['Begun', 'Finished'],
      moves: [
        ['Take in', 'Free', 'In shop'],
        ['Give back', 'In shop', 'Free'],
      ],
      does: ['Finish', 'give_back', 'In shop'],
      waits: ['Give back', 'Finished'],
      to: 'Free',
    },
  };
  for (const [label, { one, many, moves, does, waits, to }] of Object.entries(
    cases,
  )) {
    const [of, whole] = [
      `custom_${label.toLowerCase()}`,
      `custom_${one.toLowerCase()}`,
    ];
    const by = relation(`${of}_${one.toLowerCase()}`);
    const design = [
      ...staged(
        one,
        [...new Set([to, ...moves.flatMap(([, a, b]) => [a, b])])],
        moves,
      ),
      ...staged(
        label,
        many,
        [[does[0], many[0]!, many[1]!]],
        [link(entity(of), one, entity(whole))],
      ),
    ];
    const sent = onto(...design);
    const step = {
      kind: 'addLinkedStep',
      entity: entity(of),
      action: does[0],
      link: by,
      operation: action(whole, does[1]),
    };
    const every = {
      kind: 'guardMove',
      entity: entity(whole),
      action: waits[0],
      requires: {
        kind: 'linkedHereIn',
        link: by,
        states: [waits[1]],
        whenNone: 'allow',
      },
    };
    const only = (empty: Row = {}) => ({
      kind: 'guardMove',
      entity: entity(of),
      action: does[0],
      requires: { kind: 'linkedIn', link: by, states: [does[2]], ...empty },
    });
    for (const own of [only(), only({ whenEmpty: 'allow' })])
      for (const order of orders([step, every, own]))
        assert.match(
          refusedAs(inTurn(sent, order), `${label}: ${why}`),
          new RegExp(`neither could ever do “${does[0]}”`, 'u'),
        );
    // Beside only one of the other two it stays allowed.
    for (const two of [
      [step, only()],
      [every, only()],
    ])
      assert.equal(sent(two).status, 'applied', label);
  }
  // The visits of a job, with the company's own types.
  const visits = [
    {
      kind: 'addLinkedStep',
      entity: entity(VISIT),
      action: 'Finish',
      link: relation(`${VISIT}_job`),
      operation: action(job, 'close'),
    },
    {
      ...FACT_RULES.close,
      requires: { ...FACT_RULES.close.requires, states: ['Finished'] },
    },
    {
      kind: 'guardMove',
      entity: entity(VISIT),
      action: 'Finish',
      requires: {
        kind: 'linkedIn',
        link: relation(`${VISIT}_job`),
        states: ['Open'],
      },
    },
  ];
  const visited = onto();
  for (const order of orders(visits))
    assert.match(
      refusedAs(inTurn(visited, order), `Visits: ${why}`),
      /“Finish” on Visits also does “Close” on the linked Jobs, .*neither could ever do “Finish”/u,
    );
  // A whole and its parts, of one type.
  const by = relation('custom_works_part_of');
  const works = [
    ...staged(
      'Works',
      ['New', 'Running', 'Finished'],
      [
        ['Start', 'New', 'Running'],
        ['Finish', 'Running', 'Finished'],
      ],
    ),
    link(entity('custom_works'), 'Part of', entity('custom_works'), false),
  ];
  const guard = (requires: Row) => ({
    kind: 'guardMove',
    entity: entity('custom_works'),
    action: 'Finish',
    requires: { link: by, ...requires },
  });
  const parts = [
    {
      kind: 'addLinkedStep',
      entity: entity('custom_works'),
      action: 'Finish',
      link: by,
      operation: action('custom_works', 'finish'),
    },
    guard({ kind: 'linkedHereIn', states: ['Finished'], whenNone: 'allow' }),
    guard({ kind: 'linkedIn', states: ['Running'], whenEmpty: 'allow' }),
  ];
  const worked = onto(...works);
  for (const order of orders(parts))
    assert.match(
      refusedAs(inTurn(worked, order), `Works: ${why}`),
      /neither could ever do “Finish”/u,
    );
});

test('a whole that waits for its parts and parts that wait for the whole are refused in either order', () => {
  const partOf = link(entity(job), 'Part of', entity(job), false);
  const down = {
    kind: 'guardMove',
    entity: entity(job),
    action: 'Close',
    requires: {
      kind: 'linkedHereIn',
      link: relation(`${job}_part_of`),
      states: ['Closed'],
      whenNone: 'allow',
    },
  };
  const up = {
    ...down,
    requires: {
      kind: 'linkedIn',
      link: relation(`${job}_part_of`),
      states: ['Closed'],
      whenEmpty: 'allow',
    },
  };
  const why = 'a part and its whole wait for each other, and it was accepted';
  const said = refusedAs(after(partOf, down, up), why);
  assert.match(
    said,
    /^“Close” on Jobs waits until the linked Jobs is Closed\. “Close” on Jobs waits until every Jobs record that links to it is Closed\. Neither could ever be done\./u,
  );
  assert.equal(refusedAs(after(partOf, up, down), why), said);
  for (const one of [[down], [up], [down, { ...up, otherwise: 'warn' }]])
    assert.equal(after(partOf, ...one).status, 'applied');
});

test('what is left to take rests on the lines of a return too, where it has any', () => {
  const read = (of: string) => ({
    queryId: `${of}_get`,
    queryType: 'get',
    tier: 'q0',
    sourceEntityId: of,
  });
  const reads = (lines: unknown) =>
    partsReads('t:take', {
      operations: [
        {
          operationId: 't:take',
          lineStock: {
            host: { entity: 't:job', lineEntity: 't:job_lines' },
            slip: { issueOperation: 't:issue' },
            return: { returnOperation: 't:back' },
          },
        },
        {
          operationId: 't:issue',
          documentPosting: { header: { entity: 't:slip' } },
        },
        {
          operationId: 't:back',
          documentPosting: { header: { entity: 't:return' }, lines },
        },
      ],
      queries: [
        't:job_lines',
        't:slip',
        't:slip_lines',
        't:return',
        't:return_lines',
      ].map(read),
    }).figure?.map((one) => one.of);
  const whole = ['t:job_lines', 't:slip', 't:slip_lines', 't:return'];
  assert.deepEqual(reads(undefined), whole);
  assert.deepEqual(
    reads({ relation: 't:of' }),
    [...whole, 't:return_lines'],
    'a figure that rests on return lines is told without the right to read them',
  );
});
