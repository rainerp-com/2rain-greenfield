/**
 * COMPANY-RULES-1 slice 2, without a database: what a rule may answer, when it
 * fails and when it only waits, what a yes holds, and that a rule's move never
 * makes the pressed record have the other one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import {
  raisedSentence,
  ruleSentences,
} from '../../apps/web/src/company-rule-words.js';
import {
  CANONICALIZATION_PROFILE_VERSION,
  canonicalizeAndHash,
  CONTENT_HASH_ALGORITHM,
  parseNormalizedApplicationPackageJson,
  STEP_CATALOG,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { PostgresImmutableReleaseRepository } from '../../packages/postgres-provider/src/release-repository.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  askRules,
  COMPANY_RULE_LIMITS,
  COMPANY_RULE_SLOTS,
  readRules,
  requireSameRuleInputs,
  rulesOnMove,
} from '../../packages/postgres-provider/src/company-rule-press.js';
import {
  stepDoes,
  stepOutcome,
  type StepDoes,
} from '../../packages/canonical-model/src/record-hold.js';
import { linkedMoveLine } from '../../apps/web/src/linked-step-review.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import {
  LOGIC_BLOCK_EVALUATION_SLOTS,
  LogicBlockEvaluationSlots,
  runLogicBlockIsolate,
  type LogicBlockRun,
} from '../../packages/postgres-provider/src/logic-block-runtime.js';
import {
  finishedLinks,
  holdLinks,
  stepOf,
} from '../../packages/postgres-provider/src/record-holds.js';
import {
  COMPANY_RULE_SENTENCES,
  entriesOfList,
  withSteps,
} from '../../packages/runtime/src/company-rules.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  cleaningRuleBlock,
  HIRE,
  HIRE_LOADER,
  hireAuthored,
  hireRelease,
  HOURS,
  NEEDS_SERVICE,
  RETURNED,
  RETURNED_OP,
  type Row,
} from '../helpers/company-rule-fixture.js';
import '../helpers/company-code-here.js';

const fields = (hireAuthored().fields as Row[]).filter(
  (field) => (field.entity as Row).targetId === HIRE,
);
const compiled = (change: Parameters<typeof cleaningRuleBlock>[0] = {}) => {
  const block = cleaningRuleBlock(change);
  return {
    ...block,
    compiled: { executable: compileLogicBlock(block as never).executable },
  } as unknown as LogicBlockDefinition;
};
const block = compiled();
const rulesOf = (...blocks: readonly LogicBlockDefinition[]) =>
  rulesOnMove({ logicBlocks: blocks, fields } as never, HIRE, RETURNED);
const read = (hours: unknown, rules = rulesOf(block)) =>
  readRules(rules, { revision: 3, values: { [HOURS]: hours } });
const steps = ['service', 'charge'].map(
  (port) => `northstar.app:linkedstep.rule_${port}`,
);
const done = (output: unknown): LogicBlockRun => ({
  kind: 'done',
  output: JSON.stringify(output),
});

test('249 and 250 hours answer no to both steps and 251 answers yes, from the stored figure', async () => {
  for (const [hours, yes] of [
    ['249.0', false],
    ['250.0', false],
    ['251.0', true],
  ] as const) {
    const asked = await askRules(read(hours), { tenant: 't' });
    assert.deepEqual(
      asked.answers,
      Object.fromEntries(steps.map((step) => [step, yes])),
      hours,
    );
    assert.equal(asked.revision, 3);
    assert.equal(asked.failed, undefined);
    assert.deepEqual(asked.rules, [
      {
        logicBlockId: 'cleaning-rule',
        label: 'Cleaning rule',
        read: [{ label: 'Hours used', value: hours.slice(0, 3) }],
      },
    ]);
  }
});

test('an engine that returns anything but the declared yes or no, breaks, runs on or gives two answers fails, and no step is offered', async () => {
  let turn = 0;
  const engines: readonly [string, () => Promise<LogicBlockRun>][] = [
    ['an amount', async () => done({ service: true, charge: 150 })],
    [
      'one answer more',
      async () => done({ service: true, charge: true, post: true }),
    ],
    ['one answer less', async () => done({ service: true })],
    ['a list of steps', async () => done(['charge'])],
    ['too long', async () => ({ kind: 'time-limit' })],
    ['too much work', async () => ({ kind: 'cpu-limit' })],
    ['broken', async () => ({ kind: 'execution-failed' })],
    [
      'two answers',
      async () => done({ service: true, charge: (turn += 1) % 2 === 0 }),
    ],
  ];
  for (const [what, execute] of engines) {
    const asked = await askRules(read('251'), { tenant: 't', execute });
    assert.equal(asked.failed, true, what);
    assert.deepEqual(
      asked.answers,
      Object.fromEntries(steps.map((step) => [step, false])),
      `${what}: a step is offered`,
    );
  }
});

test('one rule that fails takes every rule’s steps with it; two rules are asked in the order of their positions', async () => {
  const second = {
    ...block,
    logicBlockId: 'a-second-rule',
    label: 'Second',
    uses: [
      {
        ...block.uses![0]!,
        proposes: {
          ...block.uses![0]!.proposes!,
          position: 2,
          steps: block.uses![0]!.proposes!.steps.map(({ port, step }) => ({
            port,
            step: { ...step, stepId: `${step.stepId}_two` },
          })),
        },
      },
    ],
  } as LogicBlockDefinition;
  const rules = rulesOf(second, block);
  assert.deepEqual(
    rules.map((one) => one.block.label),
    ['Cleaning rule', 'Second'],
  );
  const asked = await askRules(read('251', rules), { tenant: 't' });
  assert.deepEqual(Object.values(asked.answers), [true, true, true, true]);
  let runs = 0;
  const failed = await askRules(read('251', rules), {
    tenant: 't',
    execute: async () =>
      (runs += 1) > 2
        ? { kind: 'execution-failed' }
        : done({ service: true, charge: true }),
  });
  assert.equal(failed.failed, true);
  assert.deepEqual(Object.values(failed.answers), [false, false, false, false]);
});

test('an empty or unreadable field stops and is named; it is no failure of the rule', () => {
  for (const [value, why] of [
    [null, 'which needs a value'],
    [undefined, 'which needs a value'],
    ['251.55', 'which has more than 1 decimal places'],
  ] as const)
    assert.throws(
      () => read(value),
      (error: Error) => {
        assert.equal(error.name, 'CompanyRuleStop');
        assert.ok(
          error.message.startsWith(
            `“Cleaning rule” reads Hours used, ${why}. Nothing was done.`,
          ),
          error.message,
        );
        return true;
      },
    );
});

test('rules have places of their own; a full or slow server says to press again, never to go on without the rule', async () => {
  assert.deepEqual(
    { ...COMPANY_RULE_LIMITS },
    { perTenant: 1, process: 4, waiting: 2, waitMs: 5000 },
  );
  assert.notEqual(COMPANY_RULE_SLOTS, LOGIC_BLOCK_EVALUATION_SLOTS);
  const busy = { message: COMPANY_RULE_SENTENCES.busy };
  const slots = new LogicBlockEvaluationSlots({
    perTenant: 1,
    process: 4,
    waiting: 0,
    waitMs: 50,
  });
  const release = await slots.acquire('t');
  await assert.rejects(askRules(read('251'), { tenant: 't', slots }), busy);
  // Another customer is not kept waiting by this one.
  assert.equal(
    (await askRules(read('251'), { tenant: 'other', slots })).failed,
    undefined,
  );
  release!();
  // An engine that does not start is the server's fault, not the rule's.
  const ended = await runLogicBlockIsolate(block.compiled!.executable, '{}', {
    engine: 'file:///there/is/no/engine.js',
  });
  assert.deepEqual(ended, { kind: 'not-started' });
  for (const execute of [
    async () => ended,
    async (): Promise<LogicBlockRun> => {
      throw new Error('Logic block isolate startup expired');
    },
  ])
    await assert.rejects(
      askRules(read('251'), { tenant: 't', slots, execute }),
      busy,
      'a server that cannot start the engine offers the action without the rule',
    );
  // A rule that itself runs too long is another thing: it failed.
  const endless = compiled({
    block: {
      body: 'if (input.hours > 90000) { while (true) { /* never ends */ } } const over = input.hours > 2500; return { service: over, charge: over };',
    },
  });
  assert.equal(
    (await askRules(read('9001', rulesOf(endless)), { tenant: 't', slots }))
      .failed,
    true,
  );
  assert.deepEqual(
    await runLogicBlockIsolate(
      endless.compiled!.executable,
      '{"hours":90010}',
      {
        instructionBudget: Number.MAX_SAFE_INTEGER,
        wallMs: 50,
      },
    ),
    { kind: 'time-limit' },
  );
  // Past the time for all rules of one press; the place is held to its end.
  let finish: (run: LogicBlockRun) => void = () => undefined;
  const slow = askRules(read('251'), {
    tenant: 't',
    slots,
    budgetMs: 30,
    execute: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  });
  await assert.rejects(slow, busy);
  assert.equal(slots.active('t'), 1, 'a run that goes on gave its place back');
  finish({ kind: 'execution-failed' });
  await new Promise((resolve) => setImmediate(resolve));
  finish({ kind: 'execution-failed' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(slots.active('t'), 0);
});

test('what the rule read is compared with what is stored after the action’s own write', () => {
  const rules = rulesOf(block);
  const { inputs } = read('249.0', rules);
  assert.doesNotThrow(() =>
    requireSameRuleInputs(rules, inputs, { [HOURS]: '249.0' }),
  );
  for (const [stored, bound] of [
    [{ [HOURS]: '251.0' }, inputs],
    [{}, inputs],
    [{ [HOURS]: '249.0' }, undefined],
  ] as const)
    assert.throws(() => requireSameRuleInputs(rules, bound, stored), {
      name: 'CompanyRuleStop',
      message: COMPANY_RULE_SENTENCES.inside('Cleaning rule', 'Hours used'),
    });
});

test('a yes holds every step of the list in its order, and only a rule’s step may be left out', () => {
  const rule = { logicBlockId: 'cleaning-rule', port: 'service' };
  const step = (stepId: string, ruled: boolean) =>
    ({ stepId, ...(ruled ? { rule } : {}) }) as never;
  const [own, asked] = ['northstar.app:step.own', 'northstar.app:step.rule'];
  const list = [step(own, false), step(asked, true)];
  const runs = (stepId: string) => ({
    stepId,
    targetRecordId: '7f0c3c57-6c5b-4a3e-9d6f-0b8f6f4a1c11',
    targetRevision: 1,
    expect: 'run',
  });
  const no = (stepId: string) => ({ stepId, expect: 'notProposed' });
  assert.ok(entriesOfList(list, [runs(own), no(asked)]));
  assert.ok(entriesOfList(list, [runs(own), runs(asked)]));
  for (const [what, told] of [
    ['an own step left out', [no(own), no(asked)]],
    ['a step that is not told', [runs(own)]],
    ['another order', [no(asked), runs(own)]],
    ['a step twice', [runs(own), runs(own)]],
    ['a step that is not there', [runs(own), no('northstar.app:step.gone')]],
    ['more than a no', [runs(own), { ...no(asked), targetRevision: 1 }]],
  ] as const)
    assert.equal(entriesOfList(list, told), null, what);
  const definition = { effect: { linkedSteps: list, toStateId: 'x' } };
  assert.equal(
    withSteps(definition, () => true),
    definition,
  );
  assert.deepEqual(
    withSteps(definition, () => false),
    { effect: { toStateId: 'x' } },
  );
});

test('a rule’s move into a stage that stops bookings never takes the other record, and nothing counts on it', () => {
  const application = parseCompiledApplication(
    hireRelease(hireAuthored([{ kind: 'saveLogicBlock', block }])),
  ).application;
  const payload = application.compiled.stagedArtifacts
    .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
    .filter((text) => text.includes('"operations":['))
    .map((text) => JSON.parse(text) as { operations?: Row[] })
    .find((one) =>
      one.operations?.some(
        (op) => op.operationId === RETURNED_OP && op.inputContract,
      ),
    );
  assert.ok(payload, 'the compiled operations were not found');
  const catalog = [...parsePinnedOperationCatalog(payload)];
  const moveOf = (operationId: string) =>
    catalog.find((op) => op.operationId === operationId) as never as {
      readonly effect: Row & { linkedSteps?: Row[]; toStateId: string };
    };
  const service = moveOf(NEEDS_SERVICE);
  // The loader can be booked, but not in service.
  catalog.push({
    operationId: 'northstar.app:operation.hold',
    lifecycle: 'active',
    effect: { kind: 'registeredCapabilityEffect', capability: {} },
    booking: {
      resourceEntity: (service.effect.entity as Row).targetId,
      resourceBlocks: {
        fieldId: service.effect.stateFieldId,
        values: [service.effect.toStateId],
      },
    },
  } as never);
  const returned = moveOf(RETURNED_OP);
  const does = (source: unknown) =>
    stepOf(catalog, source as never, HIRE_LOADER, service.effect as never).does;
  assert.equal(does(returned), 'asked', 'a rule’s move takes the other record');
  assert.deepEqual(holdLinks(catalog), []);
  // The same step as the action's own takes it, as before.
  const own = {
    ...returned,
    effect: {
      ...returned.effect,
      linkedSteps: returned.effect.linkedSteps!.map((step) => {
        const bare = { ...step };
        delete bare.rule;
        return bare;
      }),
    },
  };
  assert.equal(does(own), 'keeps');
  const other = catalog.map((op) => (op === (returned as never) ? own : op));
  assert.equal(holdLinks(other as never).length, 1);
  assert.deepEqual(finishedLinks(catalog, returned.effect as never), []);
});

test('a step a rule asks for is its own move or already done, wherever the record stands; an action’s own steps are what they were', () => {
  const stopped = new Set(['service', 'repair']);
  const edge = { from: 'ready', to: 'service' };
  const at = (does: StepDoes, state: string, has: boolean, others: boolean) =>
    stepOutcome(does, edge, stopped, { state, has, had: has, others });
  for (const has of [false, true])
    for (const others of [false, true])
      for (const [state, expected] of [
        ['ready', others ? 'held' : 'move'],
        ['service', 'alreadyMoved'],
        ['hired', 'wrongState'],
        ['repair', 'wrongState'],
      ] as const)
        assert.equal(
          at('asked', state, has, others),
          expected,
          `${state}, has ${String(has)}, others ${String(others)}`,
        );
  assert.equal(stepDoes({ ...edge, asked: true }, false, stopped), 'asked');
  assert.equal(stepDoes({ ...edge, asked: true }, true, stopped), 'asked');
  assert.equal(stepDoes(edge, false, stopped), 'keeps');
  assert.equal(at('lets', 'hired', false, false), 'free');
  assert.equal(at('lets', 'repair', true, false), 'elsewhere');
  // The words name the unit, where it stands, and where the rule wants it.
  assert.equal(
    linkedMoveLine(
      {
        kind: 'move',
        stepId: 's',
        operationId: 'o',
        targetEntityId: 'e',
        targetRecordId: 'r',
        outcome: 'wrongState',
        asked: true,
        fromStateId: 'Ready',
        toStateId: 'In service',
        currentStateId: 'On hire',
        heldBy: [{ entityId: 'h', recordId: null }],
      },
      {
        step: 'Needs service',
        target: 'Loader',
        targetName: '7',
        state: String,
        heldBy: [null],
      },
    ),
    'A rule asks to move Loader 7 from Ready to In service (Needs service), but it is On hire, and another record you cannot see still holds it. Nothing is done: finish that first, or ask whoever manages Customize to change the rule.',
  );
});

test('the words: what the rule read and asks for, and what an earlier press made', () => {
  const asked = {
    revision: 1,
    inputs: {},
    rules: [
      {
        logicBlockId: 'cleaning-rule',
        label: 'Cleaning rule',
        read: [{ label: 'Hours used', value: '251' }],
      },
    ],
    answers: { a: true, b: false },
  };
  const rule = { logicBlockId: 'cleaning-rule' };
  const list = [
    { stepId: 'a', label: 'Needs service', rule },
    { stepId: 'b', label: 'Raise cleaning charge', rule },
    { stepId: 'c', label: 'Make follow up' },
  ];
  assert.equal(
    ruleSentences({ asked }, list, []),
    'Cleaning rule (Hours used 251): asks for “Needs service”.',
  );
  assert.equal(
    ruleSentences({ asked: { ...asked, answers: {} } }, list, []),
    'Cleaning rule (Hours used 251): nothing to add.',
  );
  assert.equal(ruleSentences({}, list, []), '');
  const raised = {
    stepId: 'b',
    button: 'Raise cleaning charge',
    asked: true,
    record: 'Extra charge EC-12',
    figures: [{ label: 'Price', there: '150.00', now: '150.00' }],
  };
  assert.equal(
    raisedSentence(raised, false),
    'Extra charge EC-12 (Price 150.00) from an earlier press still stands. No other one is made.',
  );
  // Somebody who may not open it reads only that one stands.
  assert.equal(
    raisedSentence(
      { ...raised, asked: false, record: null, figures: [] },
      false,
    ),
    'The rule does not ask for “Raise cleaning charge” now, but a record that “Raise cleaning charge” made at an earlier press still stands. You may not open it, so its figures are not shown.',
  );
});

test('a release whose rule asks for a step this server does not list is not admitted, whoever compiled it', async (t) => {
  const { compiled, normalizedDefinitionBytes: bytes } =
    parseCompiledApplication(
      hireRelease(hireAuthored([{ kind: 'saveLogicBlock', block }])),
    ).application;
  const tenantId = '10000000-0000-4000-8000-000000000001';
  const environmentId = '20000000-0000-4000-8000-000000000002';
  const principalId = '30000000-0000-4000-8000-000000000003';
  const identity = {
    tenantId,
    environmentId,
    principalId,
    sessionId: '40000000-0000-4000-8000-000000000004',
  };
  const context = await new AuthenticatedRequestEntryAdapter(
    async () => identity as never,
  ).enter({ headers: {} });
  const definition = parseNormalizedApplicationPackageJson(bytes);
  const revision = {
    canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
    contentHash: canonicalizeAndHash(definition).contentHash,
    createdAt: '2026-12-24T00:00:00.000Z',
    createdBy: principalId,
    desiredState: bytes,
    hashAlgorithm: CONTENT_HASH_ALGORITHM,
    languageVersion: definition.languageVersion,
    normalizationProfileVersion: definition.normalizationProfileVersion,
    parentRevisionId: null,
    provenance: 'firstParty',
    revisionId: '50000000-0000-4000-8000-000000000005',
    schemaVersion: definition.schemaVersion,
    tenantId,
  };
  const reached = 'the release was admitted';
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error(reached);
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  t.mock.method(repository, 'getAppPackageRevision', async () => revision);
  const stage = () =>
    repository.stageTenantReleaseCandidate(context, {
      appPackageRevisionId: revision.revisionId,
      compiledRelease: compiled,
      createdBy: principalId,
      environmentId,
      releaseId: '60000000-0000-4000-8000-000000000006',
      tenantId,
    } as never);
  await assert.rejects(stage(), { message: reached });
  // A server whose list no longer has the kind that this release was made with.
  const entry = STEP_CATALOG.move as { proposable?: true };
  delete entry.proposable;
  try {
    await assert.rejects(stage(), {
      code: 'COMPANY_RULE_NOT_ADMITTED',
      message: /A company rule can ask for two kinds of step/u,
    });
  } finally {
    entry.proposable = true;
  }
});
