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
  automationCapabilityInserts,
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
  AutomationRunConflict,
  automationStepKey,
  AUTOMATION_MAX_CHAIN_DEPTH,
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
      bounds: { maximumLength: null, precision: null, scale: null },
      enumOptionIds: [],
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
  operations: automationCatalogOperations(DESK_OPERATIONS, {
    // Reserving and assigning write engine tables only (capabilityInserts
    // reads `none` for such a capability); nothing else is assumed.
    capabilityInserts: () => ({ kind: 'none' }),
  }),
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
    chainDepth: number;
    input: Record<string, AutomationJson>;
  }[];
  records: Record<string, Record<string, AutomationJson>>;
}

const SEEDED_RECORDS: State['records'] = {
  'job-1': { [`${S}:field.custom_parts_qty`]: '3' },
  'booking-1': { [`${H}:field.custom_total`]: '120.00' },
  'booking-2': { [`${H}:field.custom_total`]: '50.00' },
};

function memory(options: {
  grants: Record<string, readonly string[]>;
  refuse?: Set<string>;
  roles?: Record<string, readonly string[]>;
  serviceRoles?: Record<string, string>;
  /** Throw a plain Error from the next dispatch of these operations. */
  crashOn?: Set<string>;
}) {
  let state: State = {
    runs: {},
    decisions: {},
    audit: [],
    receipts: {},
    applied: [],
    records: structuredClone(SEEDED_RECORDS),
  };
  let dispatches = 0;
  let ids = 0;
  /** The process "dies" right after this many more units commit. */
  let dieAfter: number | null = null;
  const ports: AutomationPorts = {
    async unit(work) {
      const draft = structuredClone(state);
      const inserted: AutomationRun[] = [];
      const unit: AutomationUnit = {
        findRun: async (ruleId, eventId) =>
          Object.values(draft.runs).find(
            (r) => r.ruleId === ruleId && r.eventId === eventId,
          ) ?? null,
        readRun: async (runId) => draft.runs[runId] ?? null,
        insertRun: async (run) => {
          if (
            Object.values(draft.runs).some(
              (r) => r.ruleId === run.ruleId && r.eventId === run.eventId,
            )
          )
            throw new AutomationRunConflict(run.ruleId, run.eventId);
          inserted.push(run);
          draft.runs[run.runId] = structuredClone(run);
        },
        saveRun: async (run) => {
          if (!draft.runs[run.runId]) throw new Error('saveRun of a new run');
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
        startRefusalRecorded: async (ruleId, eventId) =>
          draft.audit.some(
            (e) =>
              e.event === 'startRefused' &&
              e.ruleId === ruleId &&
              e.eventId === eventId,
          ),
        readRecord: async ({ recordId }) =>
          draft.records[recordId] ? { ...draft.records[recordId] } : null,
        holdsRole: async (principalId, roleKey) =>
          (options.roles?.[principalId] ?? []).includes(roleKey),
        dispatch: async (request) => {
          dispatches += 1;
          const receipt = draft.receipts[request.idempotencyKey];
          if (receipt) return { outcome: 'succeeded', output: receipt };
          if (options.crashOn?.has(request.operationId)) {
            options.crashOn.delete(request.operationId);
            throw new Error('connection terminated unexpectedly');
          }
          if (options.refuse?.has(request.operationId))
            return { outcome: 'refused', reason: 'operation-refused' };
          const output = {
            recordId: `rec-${request.idempotencyKey.slice(0, 8)}`,
          };
          draft.receipts[request.idempotencyKey] = output;
          draft.applied.push({
            operationId: request.operationId,
            principalId: request.principalId,
            chainDepth: request.chainDepth,
            input: { ...request.input },
          });
          return { outcome: 'succeeded', output };
        },
      };
      const result = await work(unit);
      // The unique key on (rule, eventId), checked again when committing.
      for (const run of inserted)
        if (
          Object.values(state.runs).some(
            (r) => r.ruleId === run.ruleId && r.eventId === run.eventId,
          )
        )
          throw new AutomationRunConflict(run.ruleId, run.eventId);
      state = draft;
      if (dieAfter !== null && --dieAfter < 0) {
        dieAfter = null;
        throw new Error('the process died');
      }
      return result;
    },
    authorize: async ({ principalId, permissionId, legalEntityId }) =>
      legalEntityId === COMPANY &&
      (options.grants[principalId] ?? []).includes(permissionId),
    serviceRolePrincipal: async (roleKey) =>
      options.serviceRoles?.[roleKey] ?? null,
    newRunId: () => `run-${++ids}`,
  };
  return {
    ports,
    get state() {
      return state;
    },
    set records(value: State['records']) {
      state = { ...state, records: value };
    },
    get dispatches() {
      return dispatches;
    },
    dieAfterUnits(n: number) {
      dieAfter = n;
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
    record: { [`${S}:field.custom_parts_qty`]: '3' },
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
  assert.equal(
    store.state.applied[0]!.input[`${S}:field.custom_parts_qty`],
    '3',
  );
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
    roles: { [MANAGER]: ['manager'], [CLERK]: ['manager'] },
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
  // The clerk caused the run; even holding the manager role (granted below
  // for this check), they never decide their own approval.
  await assert.rejects(
    runner.decide(runId, 'check', CLERK, 'approved'),
    /never decides their own approval/,
    'decided their own approval',
  );
  await assert.rejects(
    runner.decide(runId, 'check', OWNER, 'approved'),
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

// ---------------------------------------------------------------------------
// Review fixes (REVISE 241a878b): one test per silent defect.
// ---------------------------------------------------------------------------

test('review 1: an interrupted run is resumed on redelivery, and an infrastructure failure is recorded and retryable', async () => {
  const store = memory({ grants: { [CLERK]: allOf(DESK) } });
  const runner = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    store.ports,
  );
  // The process dies right after the run is stored, before any step.
  store.dieAfterUnits(0);
  await assert.rejects(runner.start(jobApproved(CLERK)), /the process died/);
  assert.equal(Object.values(store.state.runs)[0]!.status, 'RUNNING');
  assert.equal(store.state.applied.length, 0);
  // The feed redelivers the same occurrence: the run is resumed, not lost.
  const redelivered = await runner.start(jobApproved(CLERK));
  assert.equal(redelivered.status, 'resumed', 'interrupted run lost');
  assert.equal(
    redelivered.status === 'resumed' && redelivered.run.status,
    'COMPLETED',
    'interrupted run lost',
  );
  assert.equal(store.state.applied.length, 3, 'interrupted run lost');
  // Once more: nothing is done twice.
  assert.equal((await runner.start(jobApproved(CLERK))).status, 'alreadyRan');
  assert.equal(store.state.applied.length, 3);

  // A dispatch that throws a plain error (a dropped connection) marks the
  // run FAILED with an infrastructure reason, rethrows, and can be retried.
  const crashing = memory({
    grants: { [CLERK]: allOf(DESK) },
    crashOn: new Set([`${S}:operation.order_create`]),
  });
  const second = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    crashing.ports,
  );
  await assert.rejects(
    second.start(jobApproved(CLERK)),
    /connection terminated/,
  );
  const failed = Object.values(crashing.state.runs)[0]!;
  assert.equal(failed.status, 'FAILED', 'infrastructure failure left RUNNING');
  assert.match(
    failed.failure!.reason,
    /^infrastructure: connection terminated/,
  );
  assert.equal(
    crashing.state.applied.length,
    0,
    'atomic rule left a partial result',
  );
  assert.deepEqual(
    crashing.state.audit.map(({ event }) => event),
    ['started', 'stepRefused', 'failed'],
  );
  const retried = await second.retry(failed.runId);
  assert.equal(retried.status, 'COMPLETED');
  assert.equal(crashing.state.applied.length, 3);
});

test('review 2: the loop check sees capability operations, including create a document from a source', () => {
  // Two "Raise" buttons (docgen capability operations): each creates the
  // other's record type (capabilityInserts: its generated target and lines).
  const ORDER = `${S}:entity.custom_order`;
  const raise = (id: string, label: string) =>
    ({
      operationId: id,
      label,
      permissionId: `${id}.permission`,
      lifecycle: 'active',
      inputContract: contract([]),
      effect: {
        kind: 'registeredCapabilityEffect',
        capability: { targetId: 'northstar.docgen:capability.generate' },
      },
    }) as unknown as RegisteredOperationDefinition;
  const definitions = [
    raise(`${S}:operation.raise_order`, 'Raise order'),
    raise(`${S}:operation.raise_job`, 'Raise job'),
    capability(`${S}:operation.mystery`, 'Mystery', [], []),
  ];
  const creates: Record<string, string[]> = {
    [`${S}:operation.raise_order`]: [ORDER],
    [`${S}:operation.raise_job`]: [JOB],
  };
  const catalog: AutomationCatalog = {
    ...DESK,
    recordTypes: DESK.recordTypes,
    operations: automationCatalogOperations(definitions, {
      capabilityInserts: (definition) =>
        creates[definition.operationId]
          ? { kind: 'entities', ids: creates[definition.operationId]! }
          : { kind: 'unknown' },
    }),
  };
  const press = (ruleId: string, on: string, operationId: string) => ({
    schemaVersion: AUTOMATION_RULE_VERSION,
    ruleId,
    label: ruleId,
    trigger: { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId: on },
    actions: [
      {
        kind: 'operation',
        stepId: 'press',
        operationId,
        inputs: [
          { key: 'recordId', value: { from: 'trigger', field: 'recordId' } },
        ],
      },
    ],
    execution: 'atomic',
    runAs: { kind: 'triggeringPerson' },
  });
  // raise_* act on a record? They are capabilities: no recordId input.
  const a = {
    ...press('a-job', JOB, `${S}:operation.raise_order`),
    actions: [
      {
        kind: 'operation',
        stepId: 'press',
        operationId: `${S}:operation.raise_order`,
        inputs: [],
      },
    ],
  };
  const b = {
    ...press('b-order', ORDER, `${S}:operation.raise_job`),
    actions: [
      {
        kind: 'operation',
        stepId: 'press',
        operationId: `${S}:operation.raise_job`,
        inputs: [],
      },
    ],
  };
  compiled([a] as never, catalog);
  compiled([b] as never, catalog);
  const both = compileAutomationRules([a, b], catalog);
  assert.equal(both.status, 'refused', 'rule loop accepted');
  assert.equal(
    both.status === 'refused' && both.refusals[0]!.sentence,
    'These rules would start each other without end: a-job → b-order → a-job.',
  );
  // A capability whose creations are unknown fires every trigger: it cannot
  // be pressed by a rule on a record it might create.
  const c = {
    ...a,
    ruleId: 'c-mystery',
    actions: [
      {
        kind: 'operation',
        stepId: 'press',
        operationId: `${S}:operation.mystery`,
        inputs: [],
      },
    ],
  };
  const unknown = compileAutomationRules([c], catalog);
  assert.equal(unknown.status, 'refused', 'rule loop accepted');

  assert.deepEqual(catalog.operations[0]!.effects, [
    { kind: 'create', recordTypeId: ORDER },
  ]);
  assert.deepEqual(catalog.operations[2]!.effects, [{ kind: 'unknown' }]);

  // A transition that also takes fields writes them: a field trigger on one
  // of them is fired by it.
  const [stamp] = automationCatalogOperations([
    {
      ...transition(
        `${S}:operation.job_stamp`,
        'Stamp',
        JOB,
        `${S}:state.approved`,
      ),
      inputContract: contract([
        [`${S}:field.custom_note`, 'textFieldType', true],
      ]),
    } as unknown as RegisteredOperationDefinition,
  ]);
  assert.deepEqual(stamp!.effects[1], {
    kind: 'update',
    recordTypeId: JOB,
    fieldIds: [`${S}:field.custom_note`],
  });
});

test('review 2b: a chain past the run-time bound is refused and audited', async () => {
  const store = memory({ grants: { [CLERK]: allOf(DESK) } });
  const runner = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    store.ports,
  );
  const deep = {
    ...jobApproved(CLERK, 'evt-deep'),
    chainDepth: AUTOMATION_MAX_CHAIN_DEPTH + 1,
  };
  const refused = await runner.start(deep);
  assert.equal(store.state.applied.length, 0, 'chain ran past its bound');
  assert.deepEqual(refused, { status: 'refused', reason: 'chain-too-deep' });
  assert.deepEqual(
    store.state.audit.map(({ event, detail }) => [event, detail]),
    [['startRefused', 'chain-too-deep']],
  );
  // Each dispatched step stamps the next depth on the changes it causes.
  await runner.start(jobApproved(CLERK, 'evt-shallow'));
  assert.deepEqual(
    store.state.applied.map(({ chainDepth }) => chainDepth),
    [1, 1, 1],
  );
});

test('review 3: quantities and amounts are mapped only in the same unit and currency', () => {
  const qty = `${S}:field.custom_parts_qty`;
  const withFacts = (
    input: Record<string, unknown>,
    field: Record<string, unknown>,
  ): AutomationCatalog => ({
    ...DESK,
    recordTypes: DESK.recordTypes.map((type) =>
      type.recordTypeId === JOB
        ? {
            ...type,
            fields: [
              ...type.fields.map((f) =>
                f.fieldId === qty ? { ...f, ...field } : f,
              ),
              {
                fieldId: `${S}:field.custom_hours`,
                label: 'Hours',
                kind: 'decimal',
              },
              {
                fieldId: `${S}:field.custom_cur`,
                label: 'Currency',
                kind: 'text',
              },
            ],
          }
        : type,
    ),
    operations: DESK.operations.map((op) =>
      op.operationId === `${S}:operation.parts_reserve`
        ? {
            ...op,
            inputs: op.inputs.map((i) =>
              i.key === qty ? { ...i, ...input } : i,
            ),
          }
        : op,
    ),
  });
  const codes = (catalog: AutomationCatalog, rule: unknown = DESK_RULE) => {
    const result = compileAutomationRules([rule], catalog);
    return result.status === 'refused'
      ? result.refusals.map((r) => r.code)
      : [];
  };
  // Hours into minutes.
  assert.deepEqual(
    codes(withFacts({ baseUnit: 'unit.minute' }, { baseUnit: 'unit.hour' })),
    ['UNIT_MISMATCH'],
    'hours mapped into minutes',
  );
  // Fewer decimals.
  assert.deepEqual(
    codes(withFacts({ baseUnit: 'u', scale: 0 }, { baseUnit: 'u', scale: 2 })),
    ['FEWER_DECIMALS'],
  );
  // Same unit and decimals: compiles.
  assert.deepEqual(
    codes(withFacts({ baseUnit: 'u', scale: 2 }, { baseUnit: 'u', scale: 2 })),
    [],
  );
  // A bare decimal never becomes a quantity in a unit.
  const fromHours = {
    ...DESK_RULE,
    actions: [
      {
        ...DESK_RULE.actions[0]!,
        inputs: [
          (DESK_RULE.actions[0] as { inputs: unknown[] }).inputs[0],
          {
            key: qty,
            value: { from: 'trigger', field: `${S}:field.custom_hours` },
          },
        ],
      },
    ],
  };
  assert.deepEqual(codes(withFacts({ baseUnit: 'u' }, {}), fromHours), [
    'TYPE_MISMATCH',
  ]);
  // Amounts: CAD into USD, a stored currency without its currency mapped.
  const money = (
    input: Record<string, unknown>,
    field: Record<string, unknown>,
  ) => withFacts({ kind: 'money', ...input }, { kind: 'money', ...field });
  assert.deepEqual(
    codes(
      money(
        { currency: { kind: 'fixed', code: 'USD' } },
        { currency: { kind: 'fixed', code: 'CAD' } },
      ),
    ),
    ['CURRENCY_MISMATCH'],
    'CAD mapped into USD',
  );
  assert.deepEqual(
    codes(money({ currency: { kind: 'fixed', code: 'USD' } }, {})),
    ['CURRENCY_MISMATCH'],
  );
  assert.deepEqual(
    codes(
      money(
        { currency: { kind: 'stored', fieldId: `${S}:field.custom_cur_in` } },
        { currency: { kind: 'stored', fieldId: `${S}:field.custom_cur` } },
      ),
    ),
    ['CURRENCY_MISMATCH'],
  );
  // Typed values are checked now, not when the step runs.
  const typed = (value: unknown) => ({
    ...DESK_RULE,
    actions: [
      DESK_RULE.actions[0]!,
      {
        ...DESK_RULE.actions[1]!,
        inputs: [
          (DESK_RULE.actions[1] as { inputs: unknown[] }).inputs[0],
          {
            key: `${S}:field.custom_order_qty`,
            value: { from: 'value', value },
          },
        ],
      },
      DESK_RULE.actions[2]!,
    ],
  });
  assert.deepEqual(codes(DESK, typed('1.5')), []);
  assert.deepEqual(codes(DESK, typed('one')), ['BAD_LITERAL']);
  assert.throws(() => compileAutomationRules([typed(0.1)], DESK), /int/i);
});

test('review 4: a started rule is stored with the step that starts it, and a refused start fails that step', async () => {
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
  // Units: store the run, read it, reserve, next. Die right after "next".
  store.dieAfterUnits(3);
  await assert.rejects(runner.start(jobApproved(CLERK)), /the process died/);
  const child = Object.values(store.state.runs).find(
    (r) => r.ruleId === 'job-follow',
  );
  assert.ok(child, 'started rule lost');
  assert.equal(child.status, 'RUNNING');
  assert.equal(child.principalId, CLERK);
  assert.equal(child.chainDepth, 1);
  // Crash recovery resumes both (the parent saw the error after its step
  // committed and recorded it): the parent completes, the child runs once.
  for (const run of Object.values(store.state.runs))
    if (run.status === 'RUNNING' || run.status === 'FAILED')
      await runner.retry(run.runId);
  assert.deepEqual(
    Object.values(store.state.runs).map((r) => [r.ruleId, r.status]),
    [
      ['job-approved', 'COMPLETED'],
      ['job-follow', 'COMPLETED'],
    ],
  );
  assert.deepEqual(
    store.state.applied.map(({ operationId }) => operationId.split('.').pop()),
    ['parts_reserve', 'technician_assign'],
  );

  // A start that cannot be made (past the chain bound) fails the step, on
  // the record, instead of completing the parent silently.
  const deepStore = memory({ grants: { [CLERK]: allOf(DESK) } });
  const deepRunner = new AutomationRuleRunner(
    compiled([lead, follow], DESK),
    deepStore.ports,
  );
  const parent = await deepRunner.start({
    ...jobApproved(CLERK, 'evt-deep'),
    chainDepth: AUTOMATION_MAX_CHAIN_DEPTH,
  });
  assert.equal(
    parent.status === 'started' && parent.run.status,
    'FAILED',
    'refused start left no trace',
  );
  assert.deepEqual(parent.status === 'started' && parent.run.failure, {
    stepId: 'next',
    reason: 'start-refused: chain-too-deep',
  });
});

test('review 5: a step reads the triggering record as it is when the step runs', async () => {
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
    eventId: 'evt-fresh',
    recordTypeId: BOOKING,
    recordId: 'booking-1',
    legalEntityId: COMPANY,
    causedBy: CLERK,
    record: { [`${H}:field.custom_total`]: '120.00' },
  });
  const runId = started.status === 'started' ? started.run.runId : '';
  // While the decision is pending, the clerk lowers the total.
  store.records = {
    ...store.state.records,
    'booking-1': { [`${H}:field.custom_total`]: '40.00' },
  };
  await runner.decide(runId, 'check', MANAGER, 'approved');
  assert.equal(
    store.state.applied[0]!.input[`${H}:field.custom_amount`],
    '40.00',
    'step used the value from when the trigger fired',
  );
  // A record gone (or no longer visible to the run's person) fails the step.
  const gone = memory({ grants: { [CLERK]: allOf(DESK) } });
  gone.records = {};
  const goneRun = await new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    gone.ports,
  ).start(jobApproved(CLERK));
  assert.deepEqual(goneRun.status === 'started' && goneRun.run.failure, {
    stepId: 'reserve',
    reason: 'record-not-found',
  });
});

test('review 6: two concurrent deliveries make one run', async () => {
  const store = memory({ grants: { [CLERK]: allOf(DESK) } });
  // Both deliveries looked before either stored: the second insert meets
  // the unique key and is answered as a replay.
  const runner = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    store.ports,
  );
  await runner.start(jobApproved(CLERK));
  let blind = true;
  const racing: AutomationPorts = {
    ...store.ports,
    unit: (work) =>
      store.ports.unit((unit) => {
        const look = blind;
        blind = false;
        return work(look ? { ...unit, findRun: async () => null } : unit);
      }),
  };
  const late = await new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    racing,
  ).start(jobApproved(CLERK));
  assert.equal(late.status, 'alreadyRan', 'occurrence ran twice');
  assert.equal(Object.keys(store.state.runs).length, 1, 'occurrence ran twice');
  assert.equal(store.state.applied.length, 3);
  // Truly concurrent: both start together.
  const together = memory({ grants: { [CLERK]: allOf(DESK) } });
  const both = new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    together.ports,
  );
  const results = await Promise.all([
    both.start(jobApproved(CLERK, 'evt-c')),
    both.start(jobApproved(CLERK, 'evt-c')),
  ]);
  assert.equal(
    Object.keys(together.state.runs).length,
    1,
    'occurrence ran twice',
  );
  assert.equal(together.state.applied.length, 3, 'occurrence ran twice');
  assert.ok(results.some((r) => r.status === 'started'));
});

test('review 7 and 8: decisions are checked in the deciding unit; refused starts are audited once', async () => {
  // 8: a date rule whose service role was never assigned is on the record.
  const store = memory({ grants: { [SCHEDULER]: allOf(HIRE) } });
  const runner = new AutomationRuleRunner(
    compiled([HIRE_REMINDER], HIRE),
    store.ports,
  );
  const occurrence: AutomationOccurrence = {
    ruleId: 'booking-prepare',
    eventId: 'booking-1:starts:2027-03-01',
    recordTypeId: BOOKING,
    recordId: 'booking-1',
    legalEntityId: COMPANY,
    causedBy: null,
    record: {},
  };
  await runner.start(occurrence);
  await runner.start(occurrence);
  assert.deepEqual(
    store.state.audit.map(({ event, detail, recordId }) => [
      event,
      detail,
      recordId,
    ]),
    [['startRefused', 'service-role-unassigned', 'booking-1']],
    'refused start left no trace',
  );
  // 7: a role revoked before the deciding unit decides nothing.
  const roles: Record<string, string[]> = { [MANAGER]: ['manager'] };
  const hire = memory({ grants: { [CLERK]: allOf(HIRE) }, roles });
  const hireRunner = new AutomationRuleRunner(
    compiled([HIRE_CONFIRMED], HIRE),
    hire.ports,
  );
  const started = await hireRunner.start({
    ruleId: 'booking-confirmed',
    eventId: 'evt-r',
    recordTypeId: BOOKING,
    recordId: 'booking-1',
    legalEntityId: COMPANY,
    causedBy: CLERK,
    record: {},
  });
  roles[MANAGER] = [];
  const runId = started.status === 'started' ? started.run.runId : '';
  await assert.rejects(
    hireRunner.decide(runId, 'check', MANAGER, 'approved'),
    /does not hold the deciding role/,
  );
  assert.equal(hire.state.decisions[`${runId}/check`]!.decision, null);
});

test('announced issues: optional inputs, cancel after a rule change, and the preview of a later decision', async () => {
  // An empty trigger field mapped to an optional input is left out.
  const noteRule: AutomationRule = {
    ...DESK_RULE,
    ruleId: 'job-note',
    actions: [
      {
        kind: 'operation',
        stepId: 'note',
        operationId: `${S}:operation.job_update`,
        inputs: [
          { key: 'recordId', value: { from: 'trigger', field: 'recordId' } },
          {
            key: `${S}:field.custom_note`,
            value: { from: 'trigger', field: `${S}:field.custom_note` },
          },
        ],
      },
    ],
  };
  const store = memory({ grants: { [CLERK]: allOf(DESK) } });
  const runner = new AutomationRuleRunner(
    compiled([noteRule], DESK),
    store.ports,
  );
  const done = await runner.start({
    ...jobApproved(CLERK),
    ruleId: 'job-note',
  });
  assert.equal(done.status === 'started' && done.run.status, 'COMPLETED');
  assert.deepEqual(Object.keys(store.state.applied[0]!.input), ['recordId']);
  // A failed run whose rule changed can be cancelled (retry refuses it).
  const failing = memory({
    grants: { [CLERK]: allOf(DESK) },
    refuse: new Set([`${S}:operation.order_create`]),
  });
  const before = await new AutomationRuleRunner(
    compiled([DESK_RULE], DESK),
    failing.ports,
  ).start(jobApproved(CLERK));
  const changed = new AutomationRuleRunner(
    compiled([{ ...DESK_RULE, label: 'Job approved (v2)' }], DESK),
    failing.ports,
  );
  const runId = before.status === 'started' ? before.run.runId : '';
  await assert.rejects(changed.retry(runId), /rule changed/);
  await assert.rejects(changed.cancel(runId, MANAGER), /own people/);
  assert.equal((await changed.cancel(runId, CLERK)).status, 'CANCELLED');
  assert.equal(failing.state.audit.at(-1)!.event, 'cancelled');
  // The preview says a later decline keeps the earlier steps.
  assert.match(
    automationRuleSentence(
      {
        ...HIRE_CONFIRMED,
        actions: [HIRE_CONFIRMED.actions[1]!, HIRE_CONFIRMED.actions[0]!],
      },
      HIRE,
    ),
    /later decision is declined, the steps already done stay done/,
  );
});

test('review 2a: the release reader gives a Raise button its target and lines, and an unlisted capability stays unknown', () => {
  const ORDER = `${S}:entity.custom_order`;
  const LINE = `${S}:entity.custom_order_line`;
  const op = (operationId: string, targetId: string) => ({
    operationId,
    effect: { kind: 'registeredCapabilityEffect', capability: { targetId } },
    readBack: { targetId: `${operationId}.read` },
  });
  const revision = {
    operations: [
      op(`${S}:operation.raise_order`, 'northstar.docgen:capability.generate'),
      op(`${S}:operation.clock_in`, 'northstar.time:capability.entries'),
      op(`${S}:operation.vendor`, 'acme.vendor:capability.anything'),
    ],
    relations: [
      {
        relationId: `${S}:relation.custom_line_order`,
        ownership: 'parentScopedChild',
        sourceEntity: { targetId: LINE },
        targetEntity: { targetId: ORDER },
      },
    ],
    entities: [],
    permissions: [],
    queries: [],
    documentGenerations: [
      {
        operationId: `${S}:operation.raise_order`,
        target: { kind: 'create', entityId: ORDER },
      },
    ],
  } as unknown as Parameters<typeof automationCapabilityInserts>[0];
  const inserts = automationCapabilityInserts(revision);
  assert.deepEqual(inserts({ operationId: `${S}:operation.raise_order` }), {
    kind: 'entities',
    ids: [ORDER, LINE],
  });
  assert.deepEqual(inserts({ operationId: `${S}:operation.clock_in` }), {
    kind: 'none',
  });
  assert.deepEqual(inserts({ operationId: `${S}:operation.vendor` }), {
    kind: 'unknown',
  });
  assert.deepEqual(inserts({ operationId: `${S}:operation.absent` }), {
    kind: 'unknown',
  });
});
