/**
 * WORKFLOW-ACTIONS-1: one generic automation rule (trigger -> ordered actions
 * over published operations), checked by compileAutomationRules and run by
 * AutomationRuleRunner, proven on two unrelated owner-built applications:
 *
 *  - a service desk: when a Job is approved, reserve the required parts,
 *    order whatever is missing and assign a technician (one unit);
 *  - a hire desk: when a Booking is confirmed, ask a manager, then raise the
 *    invoice from the booking and stamp it (step by step); two days before a
 *    Booking starts, create its preparation checklist (a date trigger, run as
 *    the service role the owner named).
 *
 * Both catalogs are read from registered operation definitions through
 * automationCatalogOperations, the same reader a pinned release goes through.
 * The ports are an in-memory transactional store: a unit that throws keeps
 * nothing, and a dispatch replays its receipt per idempotency key.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyAutomationRuleDraft,
  automationRuleSentence,
  AUTOMATION_RULE_DRAFTER_GUIDANCE,
  automationRuleDrafterJsonSchema,
  AUTOMATION_RULE_VERSION,
  compileAutomationRules,
  SaveAutomationRuleDraftSchema,
  type AutomationCatalog,
  type AutomationRuleInput as AutomationRule,
  type CompiledAutomationRule,
} from '../../packages/customization/src/automation-rule.js';
import {
  automationCatalogOperations,
  AutomationRuleRunner,
  automationStepKey,
  type AutomationAuditEntry,
  type AutomationJson,
  type AutomationOccurrence,
  type AutomationPendingDecision,
  type AutomationPorts,
  type AutomationRun,
  type AutomationUnit,
} from '../../packages/runtime/src/automation-rule-runner.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const OWNER = '00000000-0000-4000-8000-00000000a001';
const CLERK = '00000000-0000-4000-8000-00000000a002';
const MANAGER = '00000000-0000-4000-8000-00000000a003';
const SCHEDULER = '00000000-0000-4000-8000-00000000a004';

// ---------------------------------------------------------------------------
// Registered operation definitions (only the keys the catalog reader reads).
// ---------------------------------------------------------------------------

type FieldKind =
  'textFieldType' | 'quantityFieldType' | 'dateFieldType' | 'moneyFieldType';
function contract(
  fields: readonly [string, FieldKind, boolean][],
  relations: readonly [string, boolean][] = [],
) {
  return {
    closedArgumentKeys: [],
    fields: fields.map(([fieldId, fieldKind, required]) => ({
      fieldId,
      fieldKind,
      required,
    })),
    relationInputs: relations.map(([relationId, required]) => ({
      relationId,
      required,
    })),
  };
}
function transition(
  id: string,
  label: string,
  entity: string,
  to: string,
  linked?: string,
) {
  return {
    operationId: id,
    label,
    permissionId: `${id}.permission`,
    lifecycle: 'active',
    inputContract: contract([]),
    effect: {
      kind: 'transitionStateEffect',
      entity: { targetId: entity },
      toStateId: to,
      ...(linked ? { linkedSteps: [{ operationId: linked }] } : {}),
    },
  } as unknown as RegisteredOperationDefinition;
}
function create(
  id: string,
  label: string,
  entity: string,
  fields: readonly [string, FieldKind, boolean][],
  relations: readonly [string, boolean][] = [],
) {
  return {
    operationId: id,
    label,
    permissionId: `${id}.permission`,
    lifecycle: 'active',
    inputContract: contract(fields, relations),
    effect: { kind: 'createRecordEffect', entity: { targetId: entity } },
  } as unknown as RegisteredOperationDefinition;
}
function update(
  id: string,
  label: string,
  entity: string,
  fields: readonly [string, FieldKind, boolean][],
  relations: readonly [string, boolean][] = [],
) {
  return {
    operationId: id,
    label,
    permissionId: `${id}.permission`,
    lifecycle: 'active',
    inputContract: contract(fields, relations),
    effect: { kind: 'updateRecordEffect', entity: { targetId: entity } },
  } as unknown as RegisteredOperationDefinition;
}
function capability(
  id: string,
  label: string,
  fields: readonly [string, FieldKind, boolean][],
  relations: readonly [string, boolean][],
  moves: readonly [string, string][] = [],
) {
  return {
    operationId: id,
    label,
    permissionId: `${id}.permission`,
    lifecycle: 'active',
    inputContract: contract(fields, relations),
    effect: {
      kind: 'registeredCapabilityEffect',
      moves: moves.map(([entityId, toStateId]) => ({ entityId, toStateId })),
    },
  } as unknown as RegisteredOperationDefinition;
}

// App 1: a service desk.
const S = 'acme.desk';
const JOB = `${S}:entity.custom_job`;
const DESK_OPERATIONS = [
  transition(
    `${S}:operation.job_approve`,
    'Approve job',
    JOB,
    `${S}:state.approved`,
  ),
  capability(
    `${S}:operation.parts_reserve`,
    'Reserve parts',
    [[`${S}:field.custom_parts_qty`, 'quantityFieldType', true]],
    [[`${S}:relation.custom_job`, true]],
  ),
  create(
    `${S}:operation.order_create`,
    'Order missing parts',
    `${S}:entity.custom_order`,
    [[`${S}:field.custom_order_qty`, 'quantityFieldType', true]],
    [[`${S}:relation.custom_order_job`, true]],
  ),
  capability(
    `${S}:operation.technician_assign`,
    'Assign a technician',
    [],
    [[`${S}:relation.custom_assignment_job`, true]],
  ),
  update(`${S}:operation.job_update`, 'Change job', JOB, [
    [`${S}:field.custom_note`, 'textFieldType', false],
  ]),
];
const DESK: AutomationCatalog = {
  recordTypes: [
    {
      recordTypeId: JOB,
      label: 'Job',
      stateIds: [`${S}:state.open`, `${S}:state.approved`],
      fields: [
        {
          fieldId: `${S}:field.custom_parts_qty`,
          label: 'Parts',
          kind: 'quantity',
        },
        { fieldId: `${S}:field.custom_note`, label: 'Note', kind: 'text' },
        { fieldId: `${S}:field.custom_due`, label: 'Due', kind: 'date' },
      ],
    },
    {
      recordTypeId: `${S}:entity.custom_order`,
      label: 'Order',
      stateIds: [],
      fields: [],
    },
  ],
  operations: automationCatalogOperations(DESK_OPERATIONS),
  roles: [{ roleKey: 'supervisor', label: 'Supervisor' }],
};
const DESK_RULE: AutomationRule = {
  schemaVersion: AUTOMATION_RULE_VERSION,
  ruleId: 'job-approved',
  label: 'Job approved',
  trigger: {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: JOB,
    toStateId: `${S}:state.approved`,
  },
  actions: [
    {
      kind: 'operation',
      stepId: 'reserve',
      operationId: `${S}:operation.parts_reserve`,
      inputs: [
        {
          key: `${S}:relation.custom_job`,
          value: { from: 'trigger', field: 'recordId' },
        },
        {
          key: `${S}:field.custom_parts_qty`,
          value: { from: 'trigger', field: `${S}:field.custom_parts_qty` },
        },
      ],
    },
    {
      kind: 'operation',
      stepId: 'order',
      operationId: `${S}:operation.order_create`,
      inputs: [
        {
          key: `${S}:relation.custom_order_job`,
          value: { from: 'trigger', field: 'recordId' },
        },
        {
          key: `${S}:field.custom_order_qty`,
          value: { from: 'value', value: 2 },
        },
      ],
    },
    {
      kind: 'operation',
      stepId: 'assign',
      operationId: `${S}:operation.technician_assign`,
      inputs: [
        {
          key: `${S}:relation.custom_assignment_job`,
          value: { from: 'trigger', field: 'recordId' },
        },
      ],
    },
  ],
  execution: 'atomic',
  runAs: { kind: 'triggeringPerson' },
};

// App 2: a hire desk.
const H = 'acme.hire';
const BOOKING = `${H}:entity.custom_booking`;
const HIRE_OPERATIONS = [
  transition(
    `${H}:operation.booking_confirm`,
    'Confirm booking',
    BOOKING,
    `${H}:state.confirmed`,
  ),
  create(
    `${H}:operation.invoice_from_booking`,
    'Raise invoice from booking',
    `${H}:entity.custom_invoice`,
    [[`${H}:field.custom_amount`, 'moneyFieldType', true]],
    [[`${H}:relation.custom_invoice_booking`, true]],
  ),
  update(
    `${H}:operation.booking_update`,
    'Change booking',
    BOOKING,
    [[`${H}:field.custom_note`, 'textFieldType', false]],
    [[`${H}:relation.custom_booking_invoice`, false]],
  ),
  create(
    `${H}:operation.checklist_create`,
    'Create preparation checklist',
    `${H}:entity.custom_checklist`,
    [],
    [[`${H}:relation.custom_checklist_booking`, true]],
  ),
];
const HIRE: AutomationCatalog = {
  recordTypes: [
    {
      recordTypeId: BOOKING,
      label: 'Booking',
      stateIds: [`${H}:state.draft`, `${H}:state.confirmed`],
      fields: [
        { fieldId: `${H}:field.custom_total`, label: 'Total', kind: 'money' },
        {
          fieldId: `${H}:relation.custom_booking_invoice`,
          label: 'Invoice',
          kind: 'recordId',
        },
        { fieldId: `${H}:field.custom_starts`, label: 'Starts', kind: 'date' },
      ],
    },
  ],
  operations: automationCatalogOperations(HIRE_OPERATIONS),
  roles: [
    { roleKey: 'manager', label: 'Manager' },
    { roleKey: 'scheduler', label: 'Scheduler' },
  ],
};
const HIRE_CONFIRMED: AutomationRule = {
  schemaVersion: AUTOMATION_RULE_VERSION,
  ruleId: 'booking-confirmed',
  label: 'Booking confirmed',
  trigger: {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: BOOKING,
    toStateId: `${H}:state.confirmed`,
  },
  actions: [
    {
      kind: 'requestApproval',
      stepId: 'check',
      roleKey: 'manager',
      label: 'Invoice now?',
    },
    {
      kind: 'operation',
      stepId: 'invoice',
      operationId: `${H}:operation.invoice_from_booking`,
      inputs: [
        {
          key: `${H}:relation.custom_invoice_booking`,
          value: { from: 'trigger', field: 'recordId' },
        },
        {
          key: `${H}:field.custom_amount`,
          value: { from: 'trigger', field: `${H}:field.custom_total` },
        },
      ],
    },
    {
      kind: 'setField',
      stepId: 'stamp',
      fieldId: `${H}:relation.custom_booking_invoice`,
      value: { from: 'step', stepId: 'invoice', field: 'recordId' },
    },
  ],
  execution: 'stepByStep',
  runAs: { kind: 'triggeringPerson' },
};
const HIRE_REMINDER: AutomationRule = {
  schemaVersion: AUTOMATION_RULE_VERSION,
  ruleId: 'booking-prepare',
  label: 'Prepare booking',
  trigger: {
    kind: 'scheduledOnField',
    triggerVersion: 'v1',
    recordTypeId: BOOKING,
    fieldId: `${H}:field.custom_starts`,
    fieldContract: {
      logicalType: 'date',
      zoneSource: 'companyBusinessCalendar',
    },
    offset: { direction: 'before', amount: 2, unit: 'civilDays' },
  },
  actions: [
    {
      kind: 'operation',
      stepId: 'checklist',
      operationId: `${H}:operation.checklist_create`,
      inputs: [
        {
          key: `${H}:relation.custom_checklist_booking`,
          value: { from: 'trigger', field: 'recordId' },
        },
      ],
    },
  ],
  execution: 'atomic',
  runAs: { kind: 'serviceRole', roleKey: 'scheduler' },
};

// ---------------------------------------------------------------------------
// In-memory transactional ports.
// ---------------------------------------------------------------------------

interface State {
  runs: Record<string, AutomationRun>;
  decisions: Record<string, AutomationPendingDecision>;
  audit: AutomationAuditEntry[];
  receipts: Record<string, Readonly<Record<string, AutomationJson>>>;
  applied: {
    operationId: string;
    principalId: string;
    input: Record<string, AutomationJson>;
  }[];
}

function memory(options: {
  grants: Record<string, readonly string[]>;
  refuse?: Set<string>;
  roles?: Record<string, readonly string[]>;
  serviceRoles?: Record<string, string>;
}) {
  let state: State = {
    runs: {},
    decisions: {},
    audit: [],
    receipts: {},
    applied: [],
  };
  let dispatches = 0;
  let ids = 0;
  const ports: AutomationPorts = {
    async unit(work) {
      const draft = structuredClone(state);
      const unit: AutomationUnit = {
        findRun: async (ruleId, eventId) =>
          Object.values(draft.runs).find(
            (r) => r.ruleId === ruleId && r.eventId === eventId,
          ) ?? null,
        readRun: async (runId) => draft.runs[runId] ?? null,
        saveRun: async (run) => {
          draft.runs[run.runId] = structuredClone(run);
        },
        readDecision: async (runId, stepId) =>
          draft.decisions[`${runId}/${stepId}`] ?? null,
        saveDecision: async (decision) => {
          draft.decisions[`${decision.runId}/${decision.stepId}`] = {
            ...decision,
          };
        },
        audit: async (entry) => {
          draft.audit.push(entry);
        },
        dispatch: async (request) => {
          dispatches += 1;
          const receipt = draft.receipts[request.idempotencyKey];
          if (receipt) return { outcome: 'succeeded', output: receipt };
          if (options.refuse?.has(request.operationId))
            return { outcome: 'refused', reason: 'operation-refused' };
          const output = {
            recordId: `rec-${request.idempotencyKey.slice(0, 8)}`,
          };
          draft.receipts[request.idempotencyKey] = output;
          draft.applied.push({
            operationId: request.operationId,
            principalId: request.principalId,
            input: { ...request.input },
          });
          return { outcome: 'succeeded', output };
        },
      };
      const result = await work(unit);
      state = draft;
      return result;
    },
    authorize: async ({ principalId, permissionId, legalEntityId }) =>
      legalEntityId === COMPANY &&
      (options.grants[principalId] ?? []).includes(permissionId),
    serviceRolePrincipal: async (roleKey) =>
      options.serviceRoles?.[roleKey] ?? null,
    holdsRole: async (principalId, roleKey) =>
      (options.roles?.[principalId] ?? []).includes(roleKey),
    newRunId: () => `run-${++ids}`,
  };
  return {
    ports,
    get state() {
      return state;
    },
    get dispatches() {
      return dispatches;
    },
  };
}

function compiled(
  rules: readonly AutomationRule[],
  catalog: AutomationCatalog,
) {
  const result = compileAutomationRules(rules, catalog);
  assert.equal(result.status, 'compiled', JSON.stringify(result));
  return (result as { rules: readonly CompiledAutomationRule[] }).rules;
}

const allOf = (catalog: AutomationCatalog) =>
  catalog.operations.map((o) => o.permissionId);

function jobApproved(
  causedBy: string | null,
  eventId = 'evt-1',
): AutomationOccurrence {
  return {
    ruleId: 'job-approved',
    eventId,
    recordTypeId: JOB,
    recordId: 'job-1',
    legalEntityId: COMPANY,
    causedBy,
    record: { [`${S}:field.custom_parts_qty`]: 3 },
  };
}

// ---------------------------------------------------------------------------

test('both applications compile, and the preview says what runs and as whom', () => {
  const desk = compiled([DESK_RULE], DESK);
  assert.deepEqual(
    desk[0]!.steps.map((step) => step.stepId),
    ['reserve', 'order', 'assign'],
  );
  const hire = compiled([HIRE_CONFIRMED, HIRE_REMINDER], HIRE);
  const stamp = hire[0]!.steps[2]!;
  assert.equal(stamp.kind, 'operation');
  assert.equal(
    stamp.kind === 'operation' && stamp.operationId,
    `${H}:operation.booking_update`,
  );
  assert.equal(
    automationRuleSentence(DESK_RULE, DESK),
    `When a Job moves to ${S}:state.approved: Reserve parts, then Order missing parts, then Assign a technician. Runs all as one unit (all or nothing), as the person who caused it, with their own permissions.`,
  );
  assert.equal(
    automationRuleSentence(HIRE_REMINDER, HIRE),
    "2 days before a Booking's Starts: Create preparation checklist. Runs all as one unit (all or nothing), as the Scheduler role.",
  );
});

test('the catalog reader offers each published operation with its inputs and effects', () => {
  const [approve, reserve, order] = DESK.operations;
  assert.deepEqual(approve!.effects, [
    { kind: 'transition', recordTypeId: JOB, toStateId: `${S}:state.approved` },
  ]);
  assert.deepEqual(
    reserve!.inputs.map(({ key }) => key),
    [`${S}:field.custom_parts_qty`, `${S}:relation.custom_job`],
  );
  assert.deepEqual(order!.outputs, [{ field: 'recordId', kind: 'recordId' }]);
  // A confirmed move's linked step brings the linked operation's effects.
  const [, linked] = automationCatalogOperations([
    DESK_OPERATIONS[0]!,
    transition(
      `${S}:operation.with_step`,
      'Close',
      JOB,
      `${S}:state.open`,
      `${S}:operation.job_approve`,
    ),
  ]);
  assert.deepEqual(
    linked!.effects.map(
      (effect) => effect.kind === 'transition' && effect.toStateId,
    ),
    [`${S}:state.open`, `${S}:state.approved`],
  );
});

test('compile refuses, in one sentence each, what the runner could not do safely', () => {
  const refused = (rule: unknown, catalog: AutomationCatalog = DESK) => {
    const result = compileAutomationRules([rule], catalog);
    assert.equal(result.status, 'refused');
    return result.status === 'refused'
      ? result.refusals.map(({ code }) => code)
      : [];
  };
  const action = DESK_RULE.actions[0]!;
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      actions: [{ ...action, operationId: `${S}:operation.nowhere` }],
    }),
    ['UNKNOWN_OPERATION'],
  );
  assert.deepEqual(
    refused({ ...DESK_RULE, actions: [{ ...action, inputs: [] }] }),
    ['MISSING_INPUT', 'MISSING_INPUT'],
  );
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      actions: [
        {
          ...action,
          inputs: [
            action.kind === 'operation' ? action.inputs[0]! : null,
            {
              key: `${S}:field.custom_parts_qty`,
              value: { from: 'trigger', field: `${S}:field.custom_note` },
            },
          ],
        },
      ],
    }),
    ['TYPE_MISMATCH'],
  );
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      actions: [
        {
          ...action,
          inputs: [
            {
              key: `${S}:relation.custom_job`,
              value: { from: 'step', stepId: 'later', field: 'recordId' },
            },
            {
              key: `${S}:field.custom_parts_qty`,
              value: { from: 'value', value: 1 },
            },
          ],
        },
      ],
    }),
    ['FORWARD_STEP'],
  );
  assert.deepEqual(
    refused({ ...HIRE_REMINDER, runAs: { kind: 'triggeringPerson' } }, HIRE),
    ['DATE_TRIGGER_NEEDS_SERVICE_ROLE'],
  );
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      runAs: { kind: 'serviceRole', roleKey: 'supervisor' },
    }),
    ['SERVICE_ROLE_NEEDS_DATE_TRIGGER'],
  );
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      actions: [
        action,
        {
          kind: 'requestApproval',
          stepId: 'ok',
          roleKey: 'nobody',
          label: 'Go?',
        },
      ],
    }),
    ['UNKNOWN_ROLE', 'APPROVAL_INSIDE_UNIT'],
  );
  assert.deepEqual(
    refused({
      ...DESK_RULE,
      actions: [
        {
          kind: 'setField',
          stepId: 'due',
          fieldId: `${S}:field.custom_due`,
          value: { from: 'value', value: '2027-01-01' },
        },
      ],
    }),
    ['NO_UPDATE_OPERATION'],
  );
});

test('a rule loop is refused at compile time', () => {
  // A: when a Job is approved, change its note. B: when its note changes,
  // approve it again. Neither alone loops; together they would not end.
  const a: AutomationRule = {
    ...DESK_RULE,
    ruleId: 'a-note',
    actions: [
      {
        kind: 'setField',
        stepId: 'note',
        fieldId: `${S}:field.custom_note`,
        value: { from: 'value', value: 'approved' },
      },
    ],
  };
  const b: AutomationRule = {
    ...DESK_RULE,
    ruleId: 'b-approve',
    trigger: {
      kind: 'fieldChanged',
      triggerVersion: 'v1',
      recordTypeId: JOB,
      fieldId: `${S}:field.custom_note`,
    },
    actions: [
      {
        kind: 'operation',
        stepId: 'approve',
        operationId: `${S}:operation.job_approve`,
        inputs: [
          { key: 'recordId', value: { from: 'trigger', field: 'recordId' } },
        ],
      },
    ],
  };
  compiled([a], DESK);
  compiled([b], DESK);
  const result = compileAutomationRules([a, b], DESK);
  assert.equal(result.status, 'refused', 'rule loop accepted');
  assert.deepEqual(
    result.status === 'refused' &&
      result.refusals.map(({ code, sentence }) => [code, sentence]),
    [
      [
        'RULE_LOOP',
        'These rules would start each other without end: a-note → b-approve → a-note.',
      ],
    ],
  );
  // A rule that starts itself through startRule is a loop too.
  const self = {
    ...DESK_RULE,
    ruleId: 'self',
    trigger: { kind: 'ruleStarted', triggerVersion: 'v1', recordTypeId: JOB },
    execution: 'stepByStep',
    actions: [{ kind: 'startRule', stepId: 'again', ruleId: 'self' }],
  };
  const looped = compileAutomationRules([self], DESK);
  assert.equal(
    looped.status === 'refused' && looped.refusals[0]!.code,
    'RULE_LOOP',
  );
});

test('an atomic rule that fails at a later step keeps nothing', async () => {
  const store = memory({
    grants: { [CLERK]: allOf(DESK) },
    refuse: new Set([`${S}:operation.order_create`]),
  });
  const runner = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    store.ports,
  );
  const result = await runner.start(jobApproved(CLERK));
  assert.equal(result.status, 'started');
  const run = result.status === 'started' ? result.run : null;
  assert.equal(run?.status, 'FAILED');
  assert.deepEqual(run?.failure, {
    stepId: 'order',
    reason: 'operation-refused',
  });
  assert.deepEqual(
    store.state.applied,
    [],
    'atomic rule left a partial result',
  );
  assert.deepEqual(Object.keys(store.state.receipts), []);
  assert.deepEqual(
    store.state.audit.map(({ event, stepId }) => [event, stepId]),
    [
      ['started', null],
      ['stepRefused', 'order'],
      ['failed', 'order'],
    ],
  );
});

test('a step the triggering person may not do is refused, and nothing runs with borrowed authority', async () => {
  const assign = `${S}:operation.technician_assign.permission`;
  const store = memory({
    grants: {
      [CLERK]: allOf(DESK).filter((permission) => permission !== assign),
      [OWNER]: allOf(DESK),
    },
  });
  const runner = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    store.ports,
  );
  const denied = await runner.start(jobApproved(CLERK));
  assert.equal(
    denied.status === 'started' && denied.run.status,
    'FAILED',
    'ran without the permission',
  );
  assert.deepEqual(denied.status === 'started' && denied.run.failure, {
    stepId: 'assign',
    reason: 'permission-refused',
  });
  assert.equal(
    store.state.applied.length,
    0,
    'atomic rule left a partial result',
  );
  const allowed = await runner.start(jobApproved(OWNER, 'evt-2'));
  assert.equal(allowed.status === 'started' && allowed.run.status, 'COMPLETED');
  assert.deepEqual(
    store.state.applied.map(({ operationId, principalId }) => [
      operationId.split('.').pop(),
      principalId,
    ]),
    [
      ['parts_reserve', OWNER],
      ['order_create', OWNER],
      ['technician_assign', OWNER],
    ],
  );
  // The reserve step got its quantity from the triggering record.
  assert.equal(store.state.applied[0]!.input[`${S}:field.custom_parts_qty`], 3);
  // No person: a person-caused trigger never falls back to another authority.
  assert.deepEqual(await runner.start(jobApproved(null, 'evt-3')), {
    status: 'refused',
    reason: 'no-triggering-person',
  });
});

test('a date trigger delivered twice runs once, as the named service role only', async () => {
  const occurrence: AutomationOccurrence = {
    ruleId: 'booking-prepare',
    eventId: 'booking-1:starts:2027-03-01',
    recordTypeId: BOOKING,
    recordId: 'booking-1',
    legalEntityId: COMPANY,
    causedBy: null,
    record: {},
  };
  const unassigned = memory({ grants: { [SCHEDULER]: allOf(HIRE) } });
  const plans = compiled([HIRE_CONFIRMED, HIRE_REMINDER], HIRE);
  assert.deepEqual(
    await new AutomationRuleRunner(plans, unassigned.ports).start(occurrence),
    {
      status: 'refused',
      reason: 'service-role-unassigned',
    },
  );
  const store = memory({
    grants: { [SCHEDULER]: allOf(HIRE) },
    serviceRoles: { scheduler: SCHEDULER },
  });
  const runner = new AutomationRuleRunner(plans, store.ports);
  const first = await runner.start(occurrence);
  const second = await runner.start(occurrence);
  assert.equal(first.status === 'started' && first.run.status, 'COMPLETED');
  assert.equal(second.status, 'alreadyRan', 'date trigger fired twice');
  assert.equal(store.state.applied.length, 1, 'date trigger fired twice');
  assert.equal(store.state.applied[0]!.principalId, SCHEDULER);
  // A person cannot deliver a service-role rule's trigger.
  assert.deepEqual(
    await runner.start({ ...occurrence, eventId: 'x', causedBy: CLERK }),
    {
      status: 'refused',
      reason: 'service-role-for-a-person',
    },
  );
});

test('a step-by-step rule waits for a role decision, records who decided, and retries a failed step', async () => {
  const update = `${H}:operation.booking_update`;
  const refuse = new Set([update]);
  const store = memory({
    grants: { [CLERK]: allOf(HIRE) },
    roles: { [MANAGER]: ['manager'] },
    refuse,
  });
  const runner = new AutomationRuleRunner(
    compiled([HIRE_CONFIRMED, HIRE_REMINDER], HIRE),
    store.ports,
  );
  const started = await runner.start({
    ruleId: 'booking-confirmed',
    eventId: 'evt-b1',
    recordTypeId: BOOKING,
    recordId: 'booking-1',
    legalEntityId: COMPANY,
    causedBy: CLERK,
    record: { [`${H}:field.custom_total`]: '120.00' },
  });
  assert.equal(started.status === 'started' && started.run.status, 'WAITING');
  const runId = started.status === 'started' ? started.run.runId : '';
  await assert.rejects(
    runner.decide(runId, 'check', CLERK, 'approved'),
    /does not hold the deciding role/,
  );
  const afterDecision = await runner.decide(
    runId,
    'check',
    MANAGER,
    'approved',
  );
  assert.equal(store.state.decisions[`${runId}/check`]!.decidedBy, MANAGER);
  // The invoice step committed on its own; the stamp step failed.
  assert.equal(afterDecision.status, 'FAILED');
  assert.deepEqual(afterDecision.failure, {
    stepId: 'stamp',
    reason: 'operation-refused',
  });
  assert.deepEqual(
    store.state.applied.map(({ operationId }) => operationId),
    [`${H}:operation.invoice_from_booking`],
  );
  refuse.clear();
  const retried = await runner.retry(runId);
  assert.equal(retried.status, 'COMPLETED');
  assert.deepEqual(
    store.state.applied.map(({ operationId }) => operationId),
    [`${H}:operation.invoice_from_booking`, update],
  );
  // The stamp wrote the invoice the earlier step created.
  const invoiceKey = automationStepKey(
    'booking-confirmed',
    'evt-b1',
    'invoice',
  );
  assert.equal(
    store.state.applied[1]!.input[`${H}:relation.custom_booking_invoice`],
    store.state.receipts[invoiceKey]!.recordId,
  );
  assert.deepEqual(
    store.state.audit.map(({ event, stepId, principalId }) => [
      event,
      stepId,
      principalId,
    ]),
    [
      ['started', null, CLERK],
      ['waiting', 'check', CLERK],
      ['decided', 'check', MANAGER],
      ['stepDone', 'invoice', CLERK],
      ['stepRefused', 'stamp', CLERK],
      ['failed', 'stamp', CLERK],
      ['retried', 'stamp', CLERK],
      ['stepDone', 'stamp', CLERK],
      ['completed', null, CLERK],
    ],
  );
  // Replaying the whole occurrence does nothing more.
  const replay = await runner.start({
    ...(started.status === 'started'
      ? started.run.occurrence
      : jobApproved(CLERK)),
  });
  assert.equal(replay.status, 'alreadyRan', 'occurrence ran twice');
  assert.equal(store.state.applied.length, 2);
});

test('a declined decision stops the run with nothing done', async () => {
  const store = memory({
    grants: { [CLERK]: allOf(HIRE) },
    roles: { [MANAGER]: ['manager'] },
  });
  const runner = new AutomationRuleRunner(
    compiled([HIRE_CONFIRMED], HIRE),
    store.ports,
  );
  const started = await runner.start({
    ruleId: 'booking-confirmed',
    eventId: 'evt-d',
    recordTypeId: BOOKING,
    recordId: 'booking-2',
    legalEntityId: COMPANY,
    causedBy: CLERK,
    record: { [`${H}:field.custom_total`]: '50.00' },
  });
  const runId = started.status === 'started' ? started.run.runId : '';
  const declined = await runner.decide(runId, 'check', MANAGER, 'declined');
  assert.equal(declined.status, 'DECLINED');
  assert.deepEqual(store.state.applied, []);
  await assert.rejects(
    runner.decide(runId, 'check', MANAGER, 'approved'),
    /no pending decision/,
  );
});

test('start another rule runs it after the starting step commits, as the same person', async () => {
  const follow: AutomationRule = {
    ...DESK_RULE,
    ruleId: 'job-follow',
    label: 'Follow up',
    trigger: { kind: 'ruleStarted', triggerVersion: 'v1', recordTypeId: JOB },
    actions: [DESK_RULE.actions[2]!],
  };
  const lead: AutomationRule = {
    ...DESK_RULE,
    execution: 'stepByStep',
    actions: [
      DESK_RULE.actions[0]!,
      { kind: 'startRule', stepId: 'next', ruleId: 'job-follow' },
    ],
  };
  const store = memory({ grants: { [CLERK]: allOf(DESK) } });
  const runner = new AutomationRuleRunner(
    compiled([lead, follow], DESK),
    store.ports,
  );
  const result = await runner.start(jobApproved(CLERK));
  assert.equal(result.status === 'started' && result.run.status, 'COMPLETED');
  assert.deepEqual(
    store.state.applied.map(({ operationId, principalId }) => [
      operationId.split('.').pop(),
      principalId,
    ]),
    [
      ['parts_reserve', CLERK],
      ['technician_assign', CLERK],
    ],
  );
  assert.equal(
    Object.values(store.state.runs).filter((run) => run.ruleId === 'job-follow')
      .length,
    1,
  );
});

test('the form and the assistant produce the same change through one schema', () => {
  const formChange = { kind: 'saveAutomationRule', rule: DESK_RULE };
  const drafted = JSON.parse(JSON.stringify(formChange)) as unknown;
  const parsed = SaveAutomationRuleDraftSchema.parse(drafted);
  assert.deepEqual(parsed, formChange);
  const saved = applyAutomationRuleDraft([], parsed);
  assert.deepEqual(saved, [DESK_RULE]);
  assert.deepEqual(
    applyAutomationRuleDraft(saved, {
      kind: 'saveAutomationRule',
      ruleId: 'job-approved',
      remove: true,
    }),
    [],
  );
  // The drafter's tool is generated from the same schema; the guidance names
  // no industry and adds no exception.
  const schema = JSON.stringify(automationRuleDrafterJsonSchema());
  for (const member of [
    'recordTransitioned',
    'scheduledOnField',
    'conditionOnRecord',
    'fieldChanged',
    'startRule',
    'requestApproval',
    'setField',
    'atomic',
    'stepByStep',
    'serviceRole',
  ])
    assert.ok(schema.includes(member), member);
  assert.match(AUTOMATION_RULE_DRAFTER_GUIDANCE, /saveAutomationRule/);
  assert.throws(() =>
    SaveAutomationRuleDraftSchema.parse({
      ...formChange,
      rule: { ...DESK_RULE, actions: [] },
    }),
  );
});
