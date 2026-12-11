/**
 * BUDGET-1 (record half; GL-CLOSE-FX design note §4 M-BUDGET, design read
 * amendment 21): a budget is a declared Books record that never posts.
 * Amounts are exact to the cent; Approved and Superseded budgets are frozen;
 * seeing, editing and approving a budget are separate permissions; a tenant
 * can require approval on Approve with the X30 block.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { capabilityChildren } from '../../packages/domain/src/app/capability-children.js';
import {
  BOOKKEEPING_NAMESPACE,
  BUDGET_FISCAL_YEARS,
  BUDGET_PERIODS,
  bookkeepingBudgetIds,
  bookkeepingModuleDefinition,
} from '../../packages/domain/src/bookkeeping/index.js';
import {
  LEGAL_ENTITY_FAMILY_MAP_V1,
  LEGAL_ENTITY_RELATION_SEMANTICS_V1,
} from '../../packages/domain/src/inventory/contracts.js';
import { evaluateRegisteredOperationPrecondition } from '../../packages/runtime/src/semantic-operation-gateway.js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- declarations read by shape
type Json = Record<string, any>;

const NS = 'northstar.app';
const books = bookkeepingModuleDefinition(BOOKKEEPING_NAMESPACE, {
  entityId: `${BOOKKEEPING_NAMESPACE}:entity.legal_entity`,
  getQueryId: `${BOOKKEEPING_NAMESPACE}:query.legal_entity_get`,
}) as Json;
const ids = bookkeepingBudgetIds(BOOKKEEPING_NAMESPACE);
const budgetEntities = new Set(Object.values(ids.entityIds));
const budgetOperations = (books.operations as Json[]).filter((operation) =>
  String(operation.operationId).includes(':operation.bookkeeping_budget'),
);
const fieldOf = (fieldId: string): Json =>
  (books.fields as Json[]).find((field) => field.fieldId === fieldId)!;

test('BUDGET-1: a budget and its lines are declared Books records, owned by one company', () => {
  const entities = (books.entities as Json[]).map((entity) => entity.entityId);
  for (const entityId of budgetEntities)
    assert.ok(entities.includes(entityId), entityId);
  const relation = (books.relations as Json[]).find(
    (candidate) => candidate.relationId === ids.relationId,
  )!;
  assert.equal(relation.ownership, 'parentScopedChild');
  assert.equal(relation.required, true);
  assert.equal(relation.targetEntity.targetId, ids.entityIds.budget);
  const families = LEGAL_ENTITY_FAMILY_MAP_V1.map((rule) => rule.familyId);
  assert.ok(families.includes('bookkeeping_budget' as never));
  assert.ok(families.includes('bookkeeping_budget_line' as never));
  assert.ok(
    LEGAL_ENTITY_RELATION_SEMANTICS_V1.some(
      (rule) =>
        rule.sourceFamilyId === ('bookkeeping_budget_line' as never) &&
        rule.targetFamilyId === ('bookkeeping_budget' as never) &&
        rule.semantics === 'sameEntity',
    ),
  );
  // Every read is scoped to exactly one company.
  for (const query of books.queries as Json[])
    if (budgetEntities.has(query.sourceEntity.targetId))
      assert.equal(query.legalEntityScope.cardinality, 'exactlyOne');
});

test('BUDGET-1: amounts are exact to the cent and periods are 1-12 of the fiscal year', () => {
  const amount = fieldOf(ids.fieldIds.lineAmount).fieldType;
  assert.equal(amount.kind, 'exactDecimalFieldType');
  assert.equal(amount.scale, 2, 'a budget amount is not exact to the cent');
  assert.equal(amount.precision, 18);
  const period = fieldOf(ids.fieldIds.linePeriod).fieldType;
  assert.equal(period.kind, 'enumFieldType');
  assert.deepEqual(
    (period.options as Json[]).map((option) => option.label),
    BUDGET_PERIODS.map((value) => `Period ${String(value)}`),
  );
  assert.equal(fieldOf(ids.fieldIds.lineCostObject).presence, 'optional');
});

test('BUDGET-1: the fiscal year is one of 2000-2099 and a budget carries no currency of its own', () => {
  const year = fieldOf(ids.fieldIds.fiscalYear).fieldType;
  assert.equal(year.kind, 'enumFieldType');
  const labels = (year.options as Json[]).map((option) => option.label);
  assert.equal(labels[0], '2000', 'the first fiscal year is not 2000');
  assert.equal(labels.at(-1), '2099', 'the last fiscal year is not 2099');
  assert.deepEqual(labels, BUDGET_FISCAL_YEARS.map(String));
  // Amounts are in the company's home currency (design §4 M-BUDGET, D10):
  // no budget field is a currency a person could set to something else.
  for (const field of books.fields as Json[])
    if (budgetEntities.has(field.entity.targetId))
      assert.ok(
        !/currency/iu.test(`${String(field.fieldId)} ${String(field.label)}`),
        `${String(field.fieldId)} is a budget currency`,
      );
});

test("BUDGET-1: a budget's page shows its lines and adds and removes them while Draft; both lists keep saved views", () => {
  const surfaces = (composedApplicationDefinition() as Json).surfaces as Json[];
  const surface = (local: string) =>
    surfaces.find((value) => value.surfaceId === `${NS}:surface.${local}`)!;
  const detail = surface('bookkeeping_budget_detail');
  assert.ok(
    (detail.slots as Json[]).some((slot) => slot.slot === 'childTables'),
    "the budget's page has no child table",
  );
  const children = detail.composition.children as Json[];
  assert.deepEqual(
    children.map((child) => [
      child.query.targetId,
      child.parent.relationId,
      child.parent.ownership,
    ]),
    [
      [
        `${NS}:query.bookkeeping_budget_line_list`,
        `${NS}:relation.bookkeeping_budget_line_budget`,
        'parentScopedChild',
      ],
    ],
    "the budget's page does not carry its lines",
  );
  const draft = `${NS}:state.bookkeeping_budget_state_draft`;
  const actions = detail.composition.actions as Json[];
  assert.deepEqual(
    actions.map((action) => [
      action.label,
      action.steps.map((step: Json) => step.operation.targetId),
      action.conditions.map((condition: Json) => condition.compare),
    ]),
    [
      ['Add line', [`${NS}:operation.bookkeeping_budget_line_create`], [draft]],
      [
        'Remove line',
        [`${NS}:operation.bookkeeping_budget_line_archive`],
        [draft],
      ],
    ],
  );
  for (const local of [
    'bookkeeping_budget_list',
    'bookkeeping_budget_line_list',
  ]) {
    const list = surface(local);
    assert.ok(
      (list.slots as Json[]).some((slot) => slot.slot === 'savedViews'),
      `${local} has no saved views`,
    );
    assert.ok((list.list.views as Json[]).length > 0, local);
  }
  assert.deepEqual(
    (surface('bookkeeping_budget_list').list.views as Json[]).map(
      (view) => view.label,
    ),
    ['All', 'Draft', 'Approved', 'Superseded'],
  );
});

test('BUDGET-1: budgets never post -- no budget operation reaches a capability or the posting block (I13)', () => {
  assert.equal(budgetOperations.length, 10);
  for (const operation of budgetOperations) {
    assert.ok(
      [
        'createRecordEffect',
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
        'transitionStateEffect',
      ].includes(operation.effect.kind),
      `${String(operation.operationId)} has effect ${String(operation.effect.kind)}`,
    );
    assert.equal(operation.documentPosting, undefined);
    assert.notEqual(operation.tier, 'o1');
  }
  // The same holds in the composed release a tenant installs.
  const composed = composedApplicationDefinition() as Json;
  for (const operation of composed.operations as Json[]) {
    const target = String(operation.effect?.entity?.targetId ?? '');
    const transition = String(operation.effect?.transition?.targetId ?? '');
    if (
      target.includes('entity.bookkeeping_budget') ||
      transition.includes('transition.bookkeeping_budget')
    ) {
      assert.notEqual(operation.effect.kind, 'registeredCapabilityEffect');
      assert.equal(operation.documentPosting, undefined);
    }
  }
  // The assistant reads a budget's lines when it moves one.
  assert.deepEqual(capabilityChildren('bookkeeping_budget_approve'), [
    {
      query: 'bookkeeping_budget_line_list',
      relation: 'bookkeeping_budget_line_budget',
      scope: 'parentScope',
    },
  ]);
});

test('BUDGET-1: an Approved or Superseded budget is frozen; Approve and Supersede move one way', () => {
  const evaluate = (operation: Json, state: string) =>
    evaluateRegisteredOperationPrecondition(
      operation.precondition as Parameters<
        typeof evaluateRegisteredOperationPrecondition
      >[0],
      { [ids.stateFieldId]: state } as Parameters<
        typeof evaluateRegisteredOperationPrecondition
      >[1],
    ).outcome;
  for (const action of ['create', 'update', 'archive', 'restore']) {
    const operation = budgetOperations.find(
      (candidate) =>
        candidate.operationId ===
        `${BOOKKEEPING_NAMESPACE}:operation.bookkeeping_budget_${action}`,
    )!;
    assert.equal(evaluate(operation, ids.stateIds.draft), 'holds', action);
    assert.equal(
      evaluate(operation, ids.stateIds.approved),
      'refused',
      `${action} is admitted on an Approved budget`,
    );
    assert.equal(
      evaluate(operation, ids.stateIds.superseded),
      'refused',
      `${action} is admitted on a Superseded budget`,
    );
  }
  // Lines declare no guard of their own: the parent-scoped relation carries
  // the budget's guard down to them.
  for (const operation of budgetOperations)
    if (String(operation.operationId).includes('bookkeeping_budget_line_'))
      assert.equal(operation.precondition, undefined);
  const machine = (books.stateMachines as Json[]).find(
    (candidate) => candidate.machineId === ids.machineId,
  )!;
  assert.deepEqual(
    (machine.transitions as Json[]).map((transition) => [
      transition.fromState.targetId,
      transition.toState.targetId,
    ]),
    [
      [ids.stateIds.draft, ids.stateIds.approved],
      [ids.stateIds.approved, ids.stateIds.superseded],
    ],
  );
  assert.equal(
    (machine.states as Json[]).find(
      (state) => state.stateId === ids.stateIds.superseded,
    )!.terminal,
    true,
  );
});

test('BUDGET-1: seeing, editing and approving a budget are separate permissions', () => {
  const permissionOf = (local: string) =>
    budgetOperations.find(
      (operation) =>
        operation.operationId ===
        `${BOOKKEEPING_NAMESPACE}:operation.bookkeeping_budget_${local}`,
    )!.permission.targetId as string;
  const update = permissionOf('update');
  const approve = permissionOf('approve');
  const lineUpdate = permissionOf('line_update');
  assert.equal(
    new Set([update, approve, lineUpdate]).size,
    3,
    'approving a budget shares a permission with editing it',
  );
  assert.equal(
    new Set(budgetOperations.map((operation) => operation.permission.targetId))
      .size,
    budgetOperations.length,
  );
  const reads = new Set(
    (books.queries as Json[])
      .filter((query) => budgetEntities.has(query.sourceEntity.targetId))
      .map((query) => query.permission.targetId as string),
  );
  assert.deepEqual([...reads].sort(), [
    `${BOOKKEEPING_NAMESPACE}:permission.bookkeeping_budget_line_read`,
    `${BOOKKEEPING_NAMESPACE}:permission.bookkeeping_budget_read`,
  ]);
  for (const read of reads) {
    assert.ok(!budgetOperations.some((op) => op.permission.targetId === read));
  }
  // Each permission is bound to the current-policy evaluator in the release.
  const bindings = JSON.parse(
    readFileSync('apps/web/release/current-policy-bindings.json', 'utf8'),
  ) as { packages: Record<string, { permissionId: string }[]> };
  const bound = new Set(
    bindings.packages[`${NS}:package.application`]!.map(
      (binding) => binding.permissionId,
    ),
  );
  for (const permission of books.permissions as Json[])
    if (String(permission.permissionId).includes('bookkeeping_budget'))
      assert.ok(
        bound.has(
          String(permission.permissionId).replace(BOOKKEEPING_NAMESPACE, NS),
        ),
        String(permission.permissionId),
      );
});

test('BUDGET-1: a tenant can require approval on Approve with the X30 block', () => {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const outcome = applyCustomizationPatches(authored, [
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'requireApproval',
          entity: `${NS}:entity.bookkeeping_budget`,
          action: 'Approve',
        },
      ],
    } as never,
  ]);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  const definition = normalizeApplicationPackage(
    (outcome as unknown as { authored: Json }).authored,
  );
  assert.equal(moveApprovalProblem(definition as never), null);
});
