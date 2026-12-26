/**
 * X3-GUARDED-MOVES binder and admission: a guard binds every move into the
 * state it gates (A3), never a write as well, only on a machine the generic
 * writer alone moves (A2, per exact machine), compares a linked state with
 * one of its declared states (A8), reads governed file evidence (A9) and is
 * TRUE-only (A1).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindLiteralValidation,
  hasTransitionGuards,
} from '../../packages/canonical-model/src/formula-validation-bindings.js';
import { VALIDATION_NODE_VERSION as schemaVersion } from '../../packages/canonical-model/src/formula-validation.js';
import type { FormulaValidationRule } from '../../packages/canonical-model/src/formula-validation-schema.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { observeValidationRefusals } from '../../packages/runtime/src/formula-validation.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_job`;
const qc = `${NS}:entity.custom_qc`;
const proof = `${NS}:field.custom_job_proof`;
const photo = `${NS}:field.custom_job_photo`;
const qcState = `${NS}:derived_state_field.machine.custom_qc_lifecycle`;
const jobState = `${NS}:derived_state_field.machine.custom_job_lifecycle`;
const link = `${NS}:relation.custom_job_qc`;
const ship = `${NS}:operation.custom_job_action_ship`;
const shipAlias = `${NS}:operation.custom_job_action_ship_now`;
const deliver = `${NS}:operation.custom_job_action_deliver`;
const update = `${NS}:operation.custom_job_update`;
const ref = (targetId: string) => ({ targetId });
const state = (stateId: string) => ({ stateId, label: stateId });
const transition = (transitionId: string, from: string, to: string) => ({
  transitionId,
  fromState: ref(from),
  toState: ref(to),
});
const operation = (operationId: string, effect: object, tier = 'o0') => ({
  operationId,
  lifecycle: 'active',
  tier,
  effect,
  permission: ref(`${NS}:permission.custom_job_edit`),
});
const move = (transitionId: string) => ({
  kind: 'transitionStateEffect',
  transition: ref(transitionId),
});
const SHIP = `${NS}:transition.custom_job_ship`;
const DELIVER = `${NS}:transition.custom_job_deliver`;

function revision(extra: { aliases?: boolean; o1Alias?: boolean } = {}) {
  return {
    languageVersion: 'v6',
    package: { namespace: NS },
    entities: [
      { entityId: job, lifecycle: 'active', companyOwnership: 'entityOwned' },
      { entityId: qc, lifecycle: 'active', companyOwnership: 'entityOwned' },
    ],
    relations: [
      {
        relationId: link,
        lifecycle: 'active',
        cardinality: 'manyToOne',
        sourceEntity: ref(job),
        targetEntity: ref(qc),
      },
    ],
    fields: [
      {
        fieldId: proof,
        lifecycle: 'active',
        entity: ref(job),
        classification: 'internal',
        fieldType: { kind: 'textFieldType' },
      },
      {
        fieldId: qcState,
        lifecycle: 'active',
        entity: ref(qc),
        classification: 'internal',
        fieldType: { kind: 'enumFieldType', options: [] },
      },
      {
        fieldId: jobState,
        lifecycle: 'active',
        entity: ref(job),
        classification: 'internal',
        fieldType: { kind: 'enumFieldType', options: [] },
      },
    ],
    queries: [
      {
        queryId: `${NS}:query.custom_qc_get`,
        lifecycle: 'active',
        tier: 'q0',
        queryType: 'get',
        filter: { kind: 'booleanPredicate', value: true },
        legalEntityScope: { cardinality: 'exactlyOne' },
        sourceEntity: ref(qc),
        permission: ref(`${NS}:permission.custom_qc_read`),
        selections: [{ field: ref(qcState) }],
      },
    ],
    stateMachines: [
      {
        machineId: `${NS}:machine.custom_job_lifecycle`,
        lifecycle: 'active',
        entity: ref(job),
        stateField: { fieldId: jobState },
        states: ['Open', 'Shipped', 'Delivered'].map(state),
        transitions: [
          transition(SHIP, 'Open', 'Shipped'),
          transition(DELIVER, 'Shipped', 'Delivered'),
        ],
      },
      {
        machineId: `${NS}:machine.custom_qc_lifecycle`,
        lifecycle: 'active',
        entity: ref(qc),
        stateField: { fieldId: qcState },
        states: ['Pending', 'Passed', 'Failed'].map(state),
        transitions: [],
      },
    ],
    operations: [
      operation(ship, move(SHIP)),
      operation(deliver, move(DELIVER)),
      operation(update, { kind: 'updateRecordEffect', entity: ref(job) }),
      ...(extra.aliases
        ? [operation(shipAlias, move(SHIP), extra.o1Alias ? 'o1' : 'o0')]
        : []),
    ],
    documentFields: [
      {
        schemaVersion,
        type: 'files',
        entityId: job,
        fieldId: photo,
        label: 'Delivery photo',
        maxCount: 3,
        required: false,
        allowedCategoryIds: [],
      },
    ],
  } as unknown as Parameters<typeof bindLiteralValidation>[1];
}

const field = (fieldId: string) =>
  ({ schemaVersion, kind: 'field', fieldId, select: 'value' }) as const;
const linkedQc = {
  schemaVersion,
  kind: 'path',
  relationIds: [link],
  fieldId: qcState,
} as const;
const text = (value: string) =>
  ({
    schemaVersion,
    kind: 'literal',
    scalar: { kind: 'text', value },
  }) as const;

function rule(
  boundOperationIds: string[],
  predicate: FormulaValidationRule['predicate'],
  fieldAnchors: string[] = [proof],
): FormulaValidationRule {
  return {
    kind: 'validationRule',
    schemaVersion,
    ruleId: `${NS}:rule.custom_job_guard`,
    targetId: job,
    boundOperationIds,
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
    absence: { kind: 'validationThreeValued', schemaVersion },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'Not yet.',
    fieldAnchors,
    predicate,
  };
}
const proofRequired = {
  schemaVersion,
  kind: 'required',
  operand: field(proof),
} as const;

test('X3 A3: a guard binds every move into the guarded state, aliases included', () => {
  const aliased = revision({ aliases: true });
  const partial = bindLiteralValidation(rule([ship], proofRequired), aliased);
  assert.equal(partial.status, 'refused', 'an alias of Ship stays unguarded');
  assert.match(
    (partial as { message: string }).message,
    /every action that moves the record into the guarded state/u,
  );
  assert.equal(
    bindLiteralValidation(rule([ship, shipAlias], proofRequired), aliased)
      .status,
    'bound',
  );
  // An o1 alias can never be bound (o0 only), so the guard is refused.
  assert.equal(
    bindLiteralValidation(
      rule([ship, shipAlias], proofRequired),
      revision({ aliases: true, o1Alias: true }),
    ).status,
    'refused',
  );
});

test('X3: a guard binds moves only, never a write as well, and only its own type’s moves', () => {
  assert.equal(
    bindLiteralValidation(rule([ship, update], proofRequired), revision())
      .status,
    'refused',
  );
  const foreign = {
    ...rule([ship], proofRequired),
    targetId: qc,
    fieldAnchors: [qcState],
    predicate: {
      schemaVersion,
      kind: 'comparison',
      operator: 'equal',
      left: field(qcState),
      right: text('Passed'),
    },
  } as FormulaValidationRule;
  assert.equal(bindLiteralValidation(foreign, revision()).status, 'refused');
});

test('X3 A8: a linked state equals one of its declared states, on either side, anchored on the link', () => {
  for (const [left, right] of [
    [linkedQc, text('Passed')],
    [text('Passed'), linkedQc],
  ] as const) {
    const bound = bindLiteralValidation(
      rule(
        [ship],
        { schemaVersion, kind: 'comparison', operator: 'equal', left, right },
        [link],
      ),
      revision(),
    );
    assert.equal(bound.status, 'bound', JSON.stringify(bound));
    if (bound.status !== 'bound') continue;
    assert.equal(bound.binding.resultPolicy, 'trueOnly');
    assert.deepEqual(
      bound.binding.paths?.map(({ fieldId }) => fieldId),
      [qcState],
    );
  }
  const undeclared = bindLiteralValidation(
    rule(
      [ship],
      {
        schemaVersion,
        kind: 'comparison',
        operator: 'equal',
        left: linkedQc,
        right: text('Approved'),
      },
      [link],
    ),
    revision(),
  );
  assert.equal(undeclared.status, 'refused', 'an undeclared state is refused');
  const ordered = bindLiteralValidation(
    rule(
      [ship],
      {
        schemaVersion,
        kind: 'comparison',
        operator: 'lessThan',
        left: linkedQc,
        right: text('Passed'),
      },
      [link],
    ),
    revision(),
  );
  assert.equal(ordered.status, 'refused', 'a state is not ordered');
  // A write rule bound to edits alone never sees another linked state
  // (FACTS-OF-DATES-1: an edit changes no link), so it is refused.
  assert.equal(
    bindLiteralValidation(
      rule(
        [update],
        {
          schemaVersion,
          kind: 'comparison',
          operator: 'equal',
          left: linkedQc,
          right: text('Passed'),
        },
        [link],
      ),
      revision(),
    ).status,
    'refused',
  );
});

test('X3 A9: required on a governed files field is evidence, in a guard only', () => {
  const evidence = {
    schemaVersion,
    kind: 'required',
    operand: field(photo),
  } as const;
  const bound = bindLiteralValidation(
    rule([deliver], evidence, [photo]),
    revision(),
  );
  assert.equal(bound.status, 'bound', JSON.stringify(bound));
  if (bound.status === 'bound')
    assert.deepEqual(
      bound.binding.evidence?.map(({ fieldId }) => fieldId),
      [photo],
    );
  assert.equal(
    bindLiteralValidation(rule([update], evidence, [photo]), revision()).status,
    'refused',
    'a write rule cannot read file evidence',
  );
});

test('X3 A1: a guard admits only TRUE; a write rule still admits unknown', () => {
  const comparison = {
    schemaVersion,
    kind: 'comparison',
    operator: 'equal',
    left: linkedQc,
    right: text('Passed'),
  } as const;
  const guard = bindLiteralValidation(
    rule([ship], comparison, [link]),
    revision(),
  );
  assert.ok(guard.status === 'bound');
  const decide = (
    pathValues: Record<string, Record<string, unknown> | null>,
    binding = guard.binding,
  ) =>
    observeValidationRefusals([binding], {
      operationId: ship,
      businessDate: null,
      values: {},
      pathValues,
    }).length;
  assert.equal(decide({ [link]: { [qcState]: 'Passed' } }), 0);
  assert.equal(decide({ [link]: { [qcState]: 'Failed' } }), 1);
  assert.equal(decide({ [link]: null }), 1, 'an empty link refuses (unknown)');
  assert.equal(decide({ [link]: { [qcState]: null } }), 1);
  assert.equal(decide({}), 1, 'an unreadable link refuses');
  const threeValued = { ...guard.binding };
  delete (threeValued as { resultPolicy?: string }).resultPolicy;
  assert.equal(
    decide({ [link]: null }, threeValued),
    0,
    'without the policy, unknown admits (write semantics, unchanged)',
  );
  // Evidence: present admits, absent or unread refuses.
  const evidence = bindLiteralValidation(
    rule(
      [deliver],
      { schemaVersion, kind: 'required', operand: field(photo) },
      [photo],
    ),
    revision(),
  );
  assert.ok(evidence.status === 'bound');
  const withEvidence = (value?: boolean) =>
    observeValidationRefusals([evidence.binding], {
      operationId: deliver,
      businessDate: null,
      values: {},
      ...(value === undefined ? {} : { evidence: { [photo]: value } }),
    }).length;
  assert.deepEqual(
    [withEvidence(true), withEvidence(false), withEvidence()],
    [0, 1, 1],
  );
});

test('X3 A2: guard admission is per exact machine and excludes kernel-moved machines', () => {
  const base = revision() as unknown as Parameters<
    typeof guardableMachineIds
  >[0] & { stateMachines: object[]; operations: object[] };
  assert.ok(
    guardableMachineIds(base).has(`${NS}:machine.custom_job_lifecycle`),
  );
  // A sibling machine on the same record type with a non-generic edge is
  // refused by itself and does not borrow the other machine's admission.
  const mixed = {
    ...base,
    stateMachines: [
      ...base.stateMachines,
      {
        machineId: `${NS}:machine.custom_job_billing`,
        lifecycle: 'active',
        entity: ref(job),
        stateField: { fieldId: `${NS}:derived_state_field.machine.b` },
        states: ['A', 'B'].map(state),
        transitions: [transition(`${NS}:transition.custom_job_bill`, 'A', 'B')],
      },
    ],
  };
  const guardable = guardableMachineIds(mixed);
  assert.ok(guardable.has(`${NS}:machine.custom_job_lifecycle`));
  assert.equal(guardable.has(`${NS}:machine.custom_job_billing`), false);
  // A kernel-moved machine is never guardable, whatever generic moves it has.
  const kernel = {
    ...base,
    stateMachines: base.stateMachines.map((machine) => ({
      ...machine,
      machineId: `${NS}:machine.purchase_order_lifecycle`,
    })),
  };
  assert.equal(guardableMachineIds(kernel).size, 0);
});

test('X3 A11: a definition with a guard needs the transition-guard reader', () => {
  const guarded = {
    ...revision(),
    formulaRules: [rule([ship], proofRequired)],
  };
  assert.equal(hasTransitionGuards(guarded), true);
  assert.equal(
    hasTransitionGuards({
      ...revision(),
      formulaRules: [rule([update], proofRequired)],
    }),
    false,
  );
});

test('X3 A11: a guarded release consumes its rules at the transition-guard reader, whatever rides along', async () => {
  const { operationConsumesRules } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  const guarded = {
    transitionGuards: true,
    lineTransitions: true,
    otherFeature: true,
  };
  assert.equal(
    operationConsumesRules({ ...guarded, operationFloor: 17 }),
    true,
  );
  // FLOOR-EQUALITY-AUDIT: the floor never decides it (a stale floor is
  // refused by the floor check itself, not by dropping the rule demand).
  assert.equal(
    operationConsumesRules({ ...guarded, operationFloor: 16 }),
    true,
    'FLOOR-EQUALITY a stale floor still demands the rules',
  );
});

test('FLOOR-EQUALITY-AUDIT (a): guards above a higher rung still demand the rule projection', async () => {
  const { operationConsumesRules } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  // A synthetic higher rung (booking classes, date maths) lifts the floor
  // above the guard reader; the guards still consume their rules, so a
  // release with NO rule projection is refused at serving.
  for (const operationFloor of [17, 18, 40])
    assert.equal(
      operationConsumesRules({
        transitionGuards: true,
        lineTransitions: false,
        otherFeature: true,
        operationFloor,
      }),
      true,
      'FLOOR-EQUALITY guards above a higher rung',
    );
});

test('FLOOR-EQUALITY-AUDIT (b): a guarded projection with no guard binding is refused, whatever rides along', async () => {
  const { transitionGuardBindingMissing } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  const definition = {
    ...revision(),
    formulaRules: [rule([ship], proofRequired)],
  };
  // A projection present but empty, or carrying only a write rule.
  for (const rules of [[], [rule([update], proofRequired)]])
    assert.equal(
      transitionGuardBindingMissing({
        definition,
        rules,
        transitionGuards: true,
      }),
      true,
      'FLOOR-EQUALITY guard binding missing',
    );
  assert.equal(
    transitionGuardBindingMissing({
      definition,
      rules: [rule([ship], proofRequired)],
      transitionGuards: true,
    }),
    false,
  );
});

test('FLOOR-EQUALITY-AUDIT (c): a class-booking release with no rules and no guards is still admitted', async () => {
  const { operationConsumesRules, transitionGuardBindingMissing } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  for (const operationFloor of [17, 40])
    assert.equal(
      operationConsumesRules({
        transitionGuards: false,
        lineTransitions: false,
        otherFeature: true,
        operationFloor,
      }),
      false,
    );
  assert.equal(
    transitionGuardBindingMissing({
      definition: revision(),
      rules: [],
      transitionGuards: false,
    }),
    false,
  );
});
