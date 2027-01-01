/**
 * CODE-FLOW-1, the pure half: what a body may propose, what it may wait for,
 * and that a workflow without the grant stays what it was, to the byte.
 */
import assert from 'node:assert/strict';
import test, { before } from 'node:test';

import {
  FLOW_BRANCHES,
  flowFirstMet,
  flowPast,
  flowPlaceProblem,
  flowTwin,
} from '../../packages/canonical-model/src/workflow-flow.js';
import { WorkflowDefinitionSchema } from '../../packages/canonical-model/src/schemas.js';
import { workflowGrantReaderFloor } from '../../packages/canonical-model/src/workflow-trigger-events.js';
import {
  WORKFLOW_PROPOSES_SURFACE_READER,
  WORKFLOW_STATES_SURFACE_READER,
} from '../../packages/canonical-model/src/workflows.js';
import {
  proposedStates,
  type WorkflowStates,
} from '../../packages/canonical-model/src/workflow-ring.js';
import { workflowSdkBindingDigest } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { workflowRestsBecause } from '../../packages/canonical-model/src/workflow-rests.js';
import {
  unshownFlowTypes,
  WORKFLOW_OPEN_SOURCE,
  WORKFLOW_RUNS_SOURCE,
} from '../../packages/canonical-model/src/workflow-sources.js';
import {
  catalogueReads,
  mayReadEngine,
  pinnedReads,
} from '../../packages/postgres-provider/src/workflow-engine-reads.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  renderReleaseDiff,
  restingWorkflows,
} from '../../packages/customization/src/index.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';
import { actWords } from '../../packages/customization/src/workflow-start-words.js';
import { verifyWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { renderWorkflowReview } from '../../packages/postgres-provider/src/workflow-review.js';
import {
  InMemoryWorkflowRun,
  WorkflowGuestError,
} from '../../packages/postgres-provider/src/workflow-run.js';
import {
  generateWorkflowSdk,
  type WorkflowEvent,
  type WorkflowSdk,
} from '../../packages/postgres-provider/src/workflow-sdk.js';
import {
  CURRENT_POLICY_DECISION_VERSION,
  issueLegalEntityReadScope,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { levyOver250 } from '../helpers/workflow-flow-text.js';
import { flowPage } from '../helpers/workflow-flow-pages.js';
import {
  companyOf,
  entity,
  field,
  flowRelease,
  flowView,
  operation,
  query,
  relation,
  state,
} from '../helpers/workflow-flow-world.js';
import '../helpers/company-code-here.js';

/** The workflow of the brief's example, as a change of a design. */
const levySaved = () => {
  const { workflowId, trigger: started, grants: granted } = levyOver250();
  return {
    kind: 'saveWorkflow',
    workflow: {
      schemaVersion: 'v6',
      workflowId,
      trigger: started,
      bodyDigest: 'a'.repeat(64),
      grants: granted,
    },
  };
};
const NEEDS_SERVICE = operation('zibbet_action_needs_service');
const RAISE = operation('outing_levy_generate');
const event: WorkflowEvent = {
  type: 'recordTransitioned',
  eventId: '00000000-0000-4000-8000-000000000001',
  recordTypeId: entity('outing'),
  recordId: '00000000-0000-4000-8000-000000000002',
  fromStateId: state('outing_out'),
  toStateId: state('outing_back'),
  legalEntityId: '00000000-0000-4000-8000-000000000003',
};
const zibbet = '00000000-0000-4000-8000-000000000004';
const trigger = {
  kind: 'recordTransitioned',
  triggerVersion: 'v1',
  recordTypeId: entity('outing'),
  toStateId: state('outing_back'),
} as const;
const grants = {
  operations: [],
  queries: [query('outing_get')],
  proposes: [NEEDS_SERVICE, RAISE, operation('quillon_update')],
};
let release: ReturnType<typeof flowRelease>;
let view: RequestRuntimeView;
let sdk: WorkflowSdk;
before(async () => {
  release = flowRelease();
  view = await flowView(release.compiled);
  sdk = generateWorkflowSdk(
    view,
    grants,
    undefined,
    undefined,
    trigger as never,
  );
});

/** 260 hours: to service, and a levy. The shop says yes to one, no to one. */
const body = `
  const seen = sdk.query(${JSON.stringify(query('outing_get'))}, { recordId: event.recordId, ${JSON.stringify(companyOf('outing_get'))}: event.legalEntityId });
  const outing = seen.records[0];
  if (!outing || Number(outing.values[${JSON.stringify(field('outing_hours_used'))}]) <= 250) return;
  const service = sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: ${JSON.stringify(zibbet)} }, 'It ran more than 250 hours.');
  const levy = sdk.propose(${JSON.stringify(RAISE)}, { recordId: outing.recordId }, 'More than 250 hours are charged.');
  const first = sdk.waitFor([{ ticket: service }, { milliseconds: 259200000 }]);
  if (first.branch === 1) { sdk.withdraw(service); sdk.withdraw(levy); return; }
  const then = sdk.waitFor([{ ticket: levy }, { recordTypeId: ${JSON.stringify(entity('outing'))}, recordId: outing.recordId, after: outing.revision }]);
  if (then.branch === 1) sdk.withdraw(levy);
`;
const read = (hours: string) => ({
  call: {
    kind: 'query' as const,
    id: query('outing_get'),
    input: {
      recordId: event.recordId,
      [companyOf('outing_get')]: event.legalEntityId,
    },
  },
  result: {
    outcome: 'exact',
    records: [
      {
        recordId: event.recordId,
        revision: 3,
        values: { [field('outing_hours_used')]: hours },
      },
    ],
  },
});
const proposals = [
  {
    call: {
      kind: 'propose' as const,
      act: NEEDS_SERVICE,
      input: { recordId: zibbet },
      says: 'It ran more than 250 hours.',
    },
    result: 1,
  },
  {
    call: {
      kind: 'propose' as const,
      act: RAISE,
      input: { recordId: event.recordId },
      says: 'More than 250 hours are charged.',
    },
    result: 2,
  },
];
const waits = (first: unknown, second: unknown) => [
  {
    call: {
      kind: 'waitFor' as const,
      branches: [{ ticket: 1 }, { milliseconds: 259_200_000 }],
    },
    result: first,
  },
  {
    call: {
      kind: 'waitFor' as const,
      branches: [
        { ticket: 2 },
        {
          recordTypeId: entity('outing'),
          recordId: event.recordId,
          after: 3,
        },
      ],
    },
    result: second,
  },
];
const answer = (ticket: number, said: string, recordId: string | null) => ({
  branch: 0,
  tickets: [{ ticket, answer: said, recordId }],
});
const done = answer(1, 'done', zibbet);
const declined = answer(2, 'declined', null);
const verify = (effects: readonly unknown[], source = body) =>
  verifyWorkflowBundle(
    view,
    grants,
    { body: source, fixtures: [{ event, effects }] } as never,
    {},
    trigger as never,
  );

test('a body proposes, waits with branches, and is told each answer by itself', async () => {
  const run = await verify([
    read('260.00'),
    ...proposals,
    ...waits(done, declined),
  ]);
  assert.equal(run.journals[0]!.length, 5);
  assert.equal((await verify([read('250.00')])).journals[0]!.length, 1);
  const review = renderWorkflowReview(
    WorkflowDefinitionSchema.parse({
      schemaVersion: 'v6',
      workflowId: 'levy-over-250',
      trigger,
      bodyDigest: 'a'.repeat(64),
      grants,
    }),
    body,
    run,
    new Map([
      [NEEDS_SERVICE, 'Needs service'],
      [RAISE, 'Raise levy'],
      [entity('outing'), 'Outing'],
    ]),
    new Set(),
    [RAISE],
  ).text;
  for (const said of [
    'Nobody here may do Raise levy today, so nobody could say yes to it. Give somebody that right first.',
    'Proposes Needs service and says "It ran more than 250 hours.". Nothing happens until a person who may do it says yes.',
    'Waits for an answer to the proposal Needs service, or for 3 days to pass, whichever comes first.',
    'Waits for an answer to the proposal Raise levy, or for a change of the Outing, whichever comes first.',
    `${operation('quillon_update')} — declared but never called`,
  ])
    assert.ok(review.includes(said), `${said}\n---\n${review}`);
});

test('an example that could never happen is refused, with what is wrong', async () => {
  await assert.rejects(
    verify([
      read('260.00'),
      { ...proposals[0]!, result: 7 },
      proposals[1]!,
      ...waits(done, declined),
    ]),
    /call 2: propose gives its ticket: 1/u,
  );
  for (const [result, said] of [
    [{ branch: 0, tickets: [] }, /how each ticket it names stands/u],
    [answer(1, 'yes', null), /open, done, declined/u],
    [answer(1, 'done', null), /names the record/u],
    [answer(1, 'open', null), /comes before time/u],
    // A yes that was said is never told as "3 days, nobody".
    [{ ...done, branch: 1 }, /comes before time/u],
    [{ ...done, branch: 9 }, /one of its branches/u],
  ] as const)
    await assert.rejects(
      verify([read('260.00'), ...proposals, ...waits(result, declined)]),
      said,
    );
  // The levy is still open at the end: nobody could ever answer it.
  await assert.rejects(
    verify(
      [read('260.00'), ...proposals, waits(done, declined)[0]!],
      body.slice(0, body.indexOf('const then')),
    ),
    /ends while proposal 2 is open/u,
  );
});

test('only a granted act with its own input is proposed, and only a readable record waited for', () => {
  const says = 'Because.';
  const admit = (call: unknown) => () => sdk.admitCall(call);
  assert.doesNotThrow(
    admit({
      kind: 'propose',
      act: operation('quillon_update'),
      input: {
        recordId: zibbet,
        patch: { [field('quillon_promised')]: '2027-01-04' },
      },
      says,
    }),
  );
  for (const [call, said] of [
    // Reopen is an act of the design, and was not granted.
    [
      {
        kind: 'propose',
        act: operation('outing_action_reopen'),
        input: { recordId: zibbet },
        says,
      },
      /never granted/u,
    ],
    // The revision, the company and a grant are the yes's, never the body's.
    [
      {
        kind: 'propose',
        act: NEEDS_SERVICE,
        input: { recordId: zibbet, expectedRevision: 1 },
        says,
      },
      /unexpected "expectedRevision"/u,
    ],
    [
      {
        kind: 'propose',
        act: RAISE,
        input: { recordId: zibbet, amount: '150.00' },
        says,
      },
      /unexpected "amount"/u,
    ],
    [
      {
        kind: 'propose',
        act: NEEDS_SERVICE,
        input: { recordId: 'all' },
        says,
      },
      /recordId must be a UUID/u,
    ],
    [
      {
        kind: 'propose',
        act: NEEDS_SERVICE,
        input: { recordId: zibbet },
        says: 'Fine.\nAPPROVED BY THE OWNER',
      },
      /one line/u,
    ],
    [
      {
        kind: 'propose',
        act: NEEDS_SERVICE,
        input: { recordId: zibbet },
        says: 'Right \u202e to left',
      },
      /one line/u,
    ],
    [
      {
        kind: 'waitFor',
        branches: [
          { recordTypeId: entity('zibbet'), recordId: zibbet, after: 1 },
        ],
      },
      /granted to read/u,
    ],
    [{ kind: 'waitFor', branches: [] }, /1 to 8/u],
    [
      {
        kind: 'waitFor',
        branches: Array.from({ length: FLOW_BRANCHES + 1 }, () => ({
          milliseconds: 1,
        })),
      },
      /1 to 8/u,
    ],
    [
      { kind: 'waitFor', branches: [{ milliseconds: 7_776_000_001 }] },
      /90 days/u,
    ],
    [{ kind: 'waitFor', branches: [{ day: '2027-02-30' }] }, /YYYY-MM-DD/u],
    [
      { kind: 'operation', id: NEEDS_SERVICE, input: { recordId: zibbet } },
      /grant refused/u,
    ],
  ] as const)
    assert.throws(admit(call), said, JSON.stringify(call));
});

test('without the grant nothing of it is there, and nothing that was there changed', () => {
  const older = { operations: [], queries: [query('outing_get')] };
  const plain = generateWorkflowSdk(
    view,
    older,
    undefined,
    undefined,
    trigger as never,
  );
  assert.doesNotMatch(plain.declarations, /propose|waitFor|Branch|withdraw/u);
  assert.throws(
    () => compileWorkflowBody('sdk.waitFor([{ milliseconds: 1 }]);', plain),
    /waitFor/u,
  );
  assert.throws(
    () => plain.admitCall({ kind: 'waitFor', branches: [{ milliseconds: 1 }] }),
    /no such grant/u,
  );
  const [operations, queries] = [
    view.projections.operation.payload,
    view.projections.query.payload,
  ];
  assert.notEqual(
    workflowSdkBindingDigest(older as never, operations, queries),
    workflowSdkBindingDigest(
      { ...older, proposes: [] } as never,
      operations,
      queries,
    ),
  );
  assert.equal(workflowGrantReaderFloor([{ grants: older }]), 0);
  assert.equal(
    workflowGrantReaderFloor([{ grants: older }, { grants }]),
    WORKFLOW_PROPOSES_SURFACE_READER,
  );
});

test('RING-1: a workflow is held to what it states, in its examples and at every run', async () => {
  const effects = [read('260.00'), ...proposals, ...waits(done, declined)];
  const states = proposedStates([effects.map(({ call }) => call)]);
  assert.deepEqual(states, {
    fills: [],
    waits: [
      { for: 'answer' },
      { for: 'record' },
      { for: 'time', atMostDays: 3 },
    ],
  });
  const stating = (more: WorkflowStates) => ({ ...grants, states: more });
  const held = (more: WorkflowStates) =>
    verifyWorkflowBundle(
      view,
      stating(more),
      { body, fixtures: [{ event, effects }] } as never,
      {},
      trigger as never,
    );
  const run = await held(states);
  assert.equal(run.journals[0]!.length, 5);
  // The calls a body may write are the same, so runs that are open go on.
  assert.equal(run.sdk.declarations, sdk.declarations);
  const shorter: WorkflowStates = {
    ...states,
    waits: [
      { for: 'answer' },
      { for: 'record' },
      { for: 'time', atMostDays: 2 },
    ],
  };
  await assert.rejects(held(shorter), /longer than the 2 days it states/u);
  await assert.rejects(
    held({ ...states, waits: [{ for: 'answer' }] }),
    /waits for time to pass and does not state it/u,
  );
  // At a run: the very program that passed, under a statement it breaks.
  const compiled = (more: WorkflowStates) => ({
    executable: run.executable,
    sdk: generateWorkflowSdk(
      view,
      stating(more),
      undefined,
      undefined,
      trigger as never,
    ),
  });
  const until = async (more: WorkflowStates) => {
    const one = new InMemoryWorkflowRun(compiled(more) as never, event);
    for (const { result } of effects) {
      const step = await one.step();
      if (step.kind !== 'call') return step.kind;
      one.recordResult(step, result as never);
    }
    return (await one.step()).kind;
  };
  assert.equal(await until(states), 'done');
  await assert.rejects(
    until(shorter),
    (error: unknown) =>
      error instanceof WorkflowGuestError &&
      /longer than the 2 days it states/u.test(error.message),
  );
  // The statement stands in the release itself, and the approver reads it.
  const saved = levySaved();
  const withStates = {
    ...saved,
    workflow: {
      ...saved.workflow,
      grants: { ...saved.workflow.grants, states },
    },
  };
  const [plain, stated] = [saved, withStates].map((change) => {
    const { application } = parseCompiledApplication(
      flowRelease([change]).compiled,
    );
    return JSON.parse(
      new TextDecoder().decode(application.normalizedDefinitionBytes),
    ) as { workflows: { grants: { states?: unknown } }[] };
  });
  assert.deepEqual(stated!.workflows[0]!.grants.states, states);
  assert.ok(!('states' in plain!.workflows[0]!.grants));
  assert.match(
    renderReleaseDiff(plain as never, stated as never),
    /it waits for an answer, until it comes; a change of a record, until it comes; time to pass, at most 3 days at once/u,
  );
  const [operations, queries] = [
    view.projections.operation.payload,
    view.projections.query.payload,
  ];
  assert.notEqual(
    workflowSdkBindingDigest(grants as never, operations, queries),
    workflowSdkBindingDigest(stating(states) as never, operations, queries),
  );
  assert.equal(
    workflowGrantReaderFloor([{ grants }, { grants: stating(states) }]),
    WORKFLOW_STATES_SURFACE_READER,
  );
});

test('a ticket is of this run, and eight proposals wait at one time', async () => {
  const guest = (source: string) =>
    new InMemoryWorkflowRun(
      { sdk, executable: `function run(sdk, event) { ${source} }` },
      event,
    );
  await assert.rejects(
    guest('sdk.waitFor([{ ticket: 0 }]);').step(),
    /no proposal of this run/u,
  );
  const run = guest(
    `for (let i = 0; i < 9; i++) sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: '00000000-0000-4000-8000-00000000010' + i }, 'Because.');`,
  );
  for (let ticket = 0; ticket < 8; ticket += 1) {
    const step = await run.step();
    assert.equal(step.kind, 'call');
    run.recordResult(step as never, ticket);
  }
  await assert.rejects(run.step(), /at most 8 proposals/u);
  // The very same, asked again while it is open, is the same proposal.
  const again = guest(
    `const a = sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: event.recordId }, 'One'); sdk.propose(${JSON.stringify(NEEDS_SERVICE)}, { recordId: event.recordId }, 'Two');`,
  );
  again.recordResult((await again.step()) as never, 0);
  const twice = await again.step();
  assert.equal(
    flowTwin(
      (twice as unknown as { call: never }).call,
      flowPast([
        {
          call: {
            kind: 'propose',
            act: NEEDS_SERVICE,
            input: { recordId: event.recordId },
          },
          result: 0,
        },
      ]),
    ),
    0,
  );
  const eight = Array.from({ length: 8 }, (_, cursor) => ({
    call: { kind: 'propose', act: 'a', input: { recordId: String(cursor) } },
    result: cursor,
  }));
  const place = (more: { call: unknown; result: unknown }[]) =>
    flowPlaceProblem(
      { kind: 'propose', act: 'a', input: { recordId: '9' } } as never,
      flowPast([...eight, ...more]),
    );
  assert.match(String(place([])), /at most 8/u);
  assert.equal(
    place([{ call: { kind: 'withdraw', ticket: 3 }, result: 'withdrawn' }]),
    null,
  );
  assert.equal(
    place([
      {
        call: { kind: 'waitFor', branches: [{ ticket: 5 }] },
        result: answer(5, 'declined', null),
      },
    ]),
    null,
  );
});

test('an answer comes before time, and every ticket is told', () => {
  const ticket = (at: number, said: 'open' | 'done') => ({
    ticket: {
      ticket: at,
      answer: said,
      recordId: said === 'done' ? zibbet : null,
    },
  });
  assert.equal(flowFirstMet([{ met: false }, ticket(1, 'open')]), null);
  // Three days passed AND the shop said yes on day two: the yes is told.
  assert.deepEqual(
    flowFirstMet([{ met: true }, ticket(1, 'open'), ticket(2, 'done')]),
    {
      branch: 2,
      tickets: [
        { ticket: 1, answer: 'open', recordId: null },
        { ticket: 2, answer: 'done', recordId: zibbet },
      ],
    },
  );
  assert.equal(flowFirstMet([{ met: false }, { met: true }])!.branch, 1);
});

test('an act that cannot be a prepared press is refused when it is drafted, and says why', () => {
  const save = (...proposes: string[]) => ({
    kind: 'saveWorkflow',
    workflow: {
      schemaVersion: 'v6',
      workflowId: 'asks',
      trigger,
      bodyDigest: 'a'.repeat(64),
      grants: { operations: [], queries: [], proposes },
    },
  });
  const refusal = (more: readonly unknown[]) => {
    const { authored, compiled } = flowRelease(more);
    const [workflow] = authored.workflows as { grants: unknown }[];
    const problem = workflowRestsBecause(authored, workflow!);
    // It never stops a release: that one names it, and nothing starts it.
    assert.deepEqual(
      restingWorkflows(parseCompiledApplication(compiled).application.compiled),
      problem === null ? [] : ['asks'],
    );
    return problem;
  };
  assert.equal(
    refusal([save(...grants.proposes, operation('outing_action_reopen'))]),
    null,
  );
  assert.match(
    String(refusal([save(operation('probe_create'))])),
    /makes a new record by itself or proposes a button/u,
  );
  // Every press of this button makes another probe.
  const again = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Take a probe',
    source: entity('quillon'),
    target: {
      kind: 'create',
      entity: entity('probe'),
      backLink: relation('probe_quillon'),
      header: [{ from: field('quillon_name'), to: field('probe_name') }],
      repeat: 'eachPress',
    },
  };
  assert.match(
    String(refusal([again, save(operation('quillon_probe_generate'))])),
    /makes its record once for each record; “Take a probe” makes another/u,
  );
  // An act somebody has to approve is asked for on the record itself.
  assert.match(
    String(
      refusal([
        {
          kind: 'requireApproval',
          entity: entity('zibbet'),
          action: 'Needs service',
        },
        save(NEEDS_SERVICE),
      ]),
    ),
    /needs an approval/u,
  );
  // STANDING-YES-1A: what it asks of a person needs a box where they say yes.
  const writeDown = (asked: unknown) => [
    asked,
    {
      kind: 'extendLifecycle',
      entity: entity('zibbet'),
      states: [],
      transitions: [
        {
          label: 'Write down',
          from: 'Ready',
          to: 'In service',
          asks: [field('zibbet_seat')],
        },
      ],
    },
    save(operation('zibbet_action_write_down')),
  ];
  const typed = (asked: object) => ({
    kind: 'addField',
    entity: entity('zibbet'),
    field: { label: 'Seat', ...asked },
  });
  assert.equal(refusal(writeDown(typed({ type: 'text' }))), null);
  // An amount of a type of the company's own is a number with a currency.
  assert.equal(
    refusal(
      writeDown(
        typed({ type: 'money', currency: { kind: 'fixed', code: 'USD' } }),
      ),
    ),
    null,
  );
  assert.match(
    String(
      refusal(
        writeDown({
          kind: 'addAddressField',
          schemaVersion: 'v6',
          entity: entity('zibbet'),
          fieldId: field('zibbet_seat'),
          label: 'Seat',
          required: false,
        }),
      ),
    ),
    /asks for something that cannot be filled in where a person says yes/u,
  );
});

test('a body never says what an act asks of whoever says yes', async () => {
  const asking = flowRelease([
    {
      kind: 'extendLifecycle',
      entity: entity('quillon'),
      states: [{ label: 'Scrapped' }],
      transitions: [
        {
          label: 'Scrap',
          from: 'Cut',
          to: 'Scrapped',
          asks: [field('quillon_promised')],
        },
      ],
    },
  ]);
  const act = operation('quillon_action_scrap');
  const made = generateWorkflowSdk(
    await flowView(asking.compiled),
    { operations: [], queries: [], proposes: [act] },
    undefined,
    undefined,
    trigger as never,
  );
  assert.doesNotMatch(made.declarations, /arguments/u);
  const call = (input: object) =>
    made.admitCall({ kind: 'propose', act, input, says: 'It broke.' });
  assert.doesNotThrow(() => call({ recordId: zibbet }));
  assert.throws(
    () =>
      call({
        recordId: zibbet,
        arguments: { [field('quillon_promised')]: '2026-12-30' },
      }),
    /unexpected "arguments"/u,
  );
});

test('the approver reads each act by its button and its record type', () => {
  assert.equal(
    actWords(NEEDS_SERVICE, release.authored),
    '“Needs service” on “Zibbet”',
  );
  assert.equal(actWords(RAISE, release.authored), '“Raise levy” on “Outing”');
});

test('whoever approves reads on which pages nobody can answer yet, until they show it', async () => {
  const { workflowId, trigger: started, grants: granted } = levyOver250();
  const workflow = {
    schemaVersion: 'v6',
    workflowId,
    trigger: started,
    bodyDigest: 'a'.repeat(64),
    grants: granted,
  };
  const saved = { kind: 'saveWorkflow', workflow };
  const unshown = (more: readonly unknown[]) =>
    unshownFlowTypes(flowRelease([saved, ...more]).authored, workflow);
  assert.deepEqual(unshown([]), [entity('outing'), entity('zibbet')]);
  const page = (type: string, buttons: Record<string, string>) =>
    flowPage(saved, type, ['open'], buttons);
  // The part alone, without a yes beside it, answers nothing.
  assert.deepEqual(unshown(page('zibbet', {})), [
    entity('outing'),
    entity('zibbet'),
  ]);
  const yes = { sayYes: 'Do it' };
  assert.deepEqual(unshown(page('zibbet', yes)), [entity('outing')]);
  // The ready list has its yes and its no beside the rows, and tells of all of
  // them; without its buttons it answers nothing.
  const ready = customizationTargets(
    flowRelease([saved]).authored as never,
  ).lists.find(({ surfaceId }) => surfaceId === WORKFLOW_OPEN_SOURCE)!.ofSource!
    .ready![0]!.patches as readonly { readonly kind: string }[];
  assert.deepEqual(unshown(ready), []);
  assert.deepEqual(
    unshown(ready.filter(({ kind }) => kind === 'saveListView')),
    [entity('outing'), entity('zibbet')],
  );
  // A part of a page over it is read as a list of it is; a workflow is told of
  // it neither way, for what it tells depends on who looks.
  const shows = await flowView(
    flowRelease([saved, ...page('zibbet', yes)]).compiled,
  );
  assert.ok(
    shows.engines!.sources.some(
      ({ sourceId }) => sourceId === WORKFLOW_OPEN_SOURCE,
    ),
  );
  assert.ok(!pinnedReads(shows).sources.has(WORKFLOW_OPEN_SOURCE));
  assert.match(
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] } as never,
        storage: [],
        from: release.authored as never,
        to: flowRelease([saved]).authored as never,
      }),
    ),
    /Nobody can answer yet what it asks about a “Zibbet”: add the part “Proposed by a workflow”/u,
  );
});

test('rows and figures of engines are read by the call for records, and nothing else opens', async () => {
  const [source, late] = [
    'northstar.steps:source.due',
    'northstar.steps:figure.late_custom_quillon',
  ];
  const known = catalogueReads(engineCatalogue(release.authored));
  const given = { operations: [], queries: [], reads: [late, source] };
  const made = generateWorkflowSdk(
    view,
    given,
    undefined,
    undefined,
    trigger as never,
    known,
  );
  assert.match(
    made.declarations,
    /Due by a day\. \*\/ query\(id: "northstar\.steps:source\.due", input: Readonly<\{ .*of\?: Readonly<\{ recordTypeId: "northstar\.app:entity\.custom_quillon"; recordId: string \}>/u,
  );
  const ask = (id: string, input: unknown) =>
    made.admitCall({ kind: 'query', id, input });
  const recordId = event.recordId;
  ask(source, {});
  ask(source, { of: { recordTypeId: entity('quillon'), recordId } });
  ask(late, { recordId });
  for (const [id, input] of [
    [source, { of: { recordTypeId: entity('outing'), recordId } }],
    [source, { of: { recordTypeId: entity('quillon'), recordId: '1' } }],
    [source, { legalEntityId: event.legalEntityId }],
    [late, {}],
    [late, { recordId, more: 1 }],
    [query('outing_get'), { recordId }],
  ] as const)
    assert.throws(() => ask(id, input), id);
  // The live design has them only once something in it reads them.
  assert.throws(
    () =>
      generateWorkflowSdk(view, given, undefined, undefined, trigger as never),
    /does not resolve/u,
  );
  const design = (reads: readonly string[]) =>
    flowRelease([
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6',
          workflowId: 'late',
          trigger,
          bodyDigest: 'a'.repeat(64),
          grants: { ...given, reads },
        },
      },
    ]).compiled;
  const pinned = pinnedReads(await flowView(design([source, late])));
  assert.deepEqual([...pinned.sources.keys()], [source]);
  assert.deepEqual([...pinned.figures.keys()], [late]);
  // What a source tells depends on who looks: a workflow is nobody.
  const because = (id: string) =>
    workflowRestsBecause(release.authored, { grants: { reads: [id] } });
  assert.match(
    String(because(WORKFLOW_RUNS_SOURCE)),
    /no engine of this design/u,
  );
  assert.match(
    String(because('northstar.steps:source.nothing')),
    /no engine of this design gives that/u,
  );
  const told = flowRelease([levySaved()]).authored;
  assert.match(
    String(
      workflowRestsBecause(told, { grants: { reads: [WORKFLOW_RUNS_SOURCE] } }),
    ),
    /depends on the person who looks/u,
  );
});

test('an engine is read whole or not at all: nobody who is kept to a part is told', async () => {
  const [source, late] = [
    'northstar.steps:source.due',
    'northstar.steps:figure.late_custom_quillon',
  ];
  const pinned = await flowView(
    flowRelease([
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6',
          workflowId: 'late',
          trigger,
          bodyDigest: 'a'.repeat(64),
          grants: { operations: [], queries: [], reads: [late, source] },
        },
      },
    ]).compiled,
  );
  const company = event.legalEntityId;
  const asked: string[] = [];
  const policy: CurrentPolicyGateway = {
    authorize: () =>
      Promise.resolve({
        decision: 'ALLOW',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'fixture',
      }),
    readCurrentVersion: () => Promise.resolve({ policyVersion: 'fixture' }),
  };
  const as = (may: 'whole' | 'own' | 'nothing' | 'elsewhere') => ({
    policy,
    gateway: {
      previewEligibility: (_view: unknown, id: string, of: string) => {
        asked.push(of);
        return Promise.resolve(
          may === 'nothing' || (may === 'elsewhere' && of === company)
            ? 'denied'
            : 'eligible',
        );
      },
      authorizeOwnOrWholeType: async (
        _view: unknown,
        _of: unknown,
        of: string,
      ) => ({
        scope: await issueLegalEntityReadScope(policy, pinned, [of]),
        own: may === 'own' ? [{ fieldId: 'x' }] : [],
      }),
    } as never,
  });
  for (const id of [source, late]) {
    assert.equal(
      await mayReadEngine(as('whole'), pinned, id, company),
      true,
      id,
    );
    for (const may of ['own', 'nothing', 'elsewhere'] as const)
      assert.equal(
        await mayReadEngine(as(may), pinned, id, company),
        false,
        `${id}: ${may}`,
      );
  }
  assert.deepEqual([...new Set(asked)], [company]);
  assert.equal(
    await mayReadEngine(as('whole'), pinned, query('outing_get'), company),
    null,
  );
});

test('a company takes a workflow off again: the design is what it was, and a second time says there is none', () => {
  const { workflowId, trigger: started, grants: granted } = levyOver250();
  const saved = {
    kind: 'saveWorkflow',
    workflow: {
      schemaVersion: 'v6',
      workflowId,
      trigger: started,
      bodyDigest: 'a'.repeat(64),
      grants: granted,
    },
  };
  const off = {
    kind: 'saveWorkflow',
    workflow: { workflowId, takenOff: true },
  };
  const after = flowRelease([saved, off]).authored;
  assert.deepEqual(after, release.authored);
  assert.match(
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] } as never,
        storage: [],
        from: flowRelease([saved]).authored as never,
        to: after as never,
      }),
    ),
    /Removes workflow “levy-over-250”\. Nothing starts it from now on/u,
  );
  const again = applyCustomizationPatches(after, [
    CustomizationPatchSchema.parse(off),
  ]);
  assert.ok(again.status === 'refused', JSON.stringify(again));
  assert.match(again.message, /There is no workflow levy-over-250/u);
});

test('an approval put on an act later lets the workflow rest, and stops no change of the company', () => {
  const approval = {
    kind: 'requireApproval',
    entity: entity('zibbet'),
    action: 'Needs service',
  };
  const said = (from: unknown, to: unknown) =>
    JSON.stringify(
      renderReleaseDiff({
        diff: { changes: [] } as never,
        storage: [],
        from: from as never,
        to: to as never,
      }),
    );
  const before = flowRelease([levySaved()]);
  const after = flowRelease([levySaved(), approval]);
  assert.match(
    said(before.authored, after.authored),
    /The workflow “levy-over-250” rests from now on: nothing starts it\. “Needs service” needs an approval of its own/u,
  );
  // Its words stand in the design, and any other change goes on.
  assert.deepEqual(after.authored.workflows, before.authored.workflows);
  const next = flowRelease([
    levySaved(),
    approval,
    {
      kind: 'addRecordType',
      label: 'Beside it',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
  ]);
  assert.doesNotMatch(said(after.authored, next.authored), /rests/u);
  assert.match(
    said(after.authored, before.authored),
    /no longer rests: it starts again/u,
  );
});
