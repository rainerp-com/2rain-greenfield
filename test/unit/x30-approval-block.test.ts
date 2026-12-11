/**
 * X30-APPROVAL-BLOCK (X5, X6, X11): the Customize member puts the approval
 * block on and takes it off, on a move or on edits, first-party included; the
 * drafter emits it (fake model); the compiler binds it to its declaration and
 * refuses it on a lifecycle another writer moves; the catalog parser refuses a
 * malformed one.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import type { AppliedCustomization } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  type CustomizationPatch,
  DRAFTING_TOOL,
  draftPatchFromRequest,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  compiledApprovalBindings,
  declaresMoveApprovals,
} from '../../packages/canonical-model/src/move-approval.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { choosesKinds, kindChoice } from '../helpers/drafting-kind-choice.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_service_job`;
const lines = `${job}_lines`;
const authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;

const base = [
  {
    kind: 'addRecordType',
    label: 'Service job',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'addLineTable',
    entity: job,
    label: 'Parts',
    fields: [{ label: 'Part', type: 'text' }],
  },
  {
    kind: 'declareLifecycle',
    entity: job,
    initial: 'Scheduled',
    states: [{ label: 'Scheduled' }, { label: 'Done' }],
    transitions: [{ label: 'Complete', from: 'Scheduled', to: 'Done' }],
  },
] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- authored JSON read by shape in assertions
type Json = Record<string, any>;

function applied(patches: readonly unknown[]): Json {
  const outcome = applyCustomizationPatches(authored, [
    { kind: 'changeSet', patches: [...base, ...patches] } as never,
  ]);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  return (outcome as unknown as { authored: Json }).authored;
}

function complete(definition: Json): Json {
  return (definition.stateMachines as Json[])
    .find((machine) => machine.entity.targetId === job)!
    .transitions.find((transition: Json) => transition.label === 'Complete');
}

const permission = (definition: Json, id: string): Json =>
  (definition.permissions as Json[]).find(
    (candidate) => candidate.permissionId === id,
  )!;

test('requireApproval puts a move approval on and takes it off, reusing its permission', () => {
  const decider = `${NS}:permission.custom_service_job_approve_complete`;
  const on = applied([
    { kind: 'requireApproval', entity: job, action: 'Complete' },
  ]);
  assert.deepEqual(complete(on).approval, {
    decider: {
      kind: 'permissionReference',
      schemaVersion: 'v6',
      targetId: decider,
    },
    kind: 'moveApproval',
    schemaVersion: 'v6',
  });
  assert.equal(permission(on, decider).action, 'transition');
  assert.equal(permission(on, decider).resource.targetId, job);
  const off = applied([
    { kind: 'requireApproval', entity: job, action: 'Complete' },
    {
      kind: 'requireApproval',
      entity: job,
      action: 'Complete',
      required: false,
    },
  ]);
  assert.equal(complete(off).approval, undefined);
  assert.equal(permission(off, decider).lifecycle, 'retired');
  const again = applied([
    { kind: 'requireApproval', entity: job, action: 'Complete' },
    {
      kind: 'requireApproval',
      entity: job,
      action: 'Complete',
      required: false,
    },
    {
      kind: 'requireApproval',
      entity: job,
      action: 'Complete',
      requesterMayDecide: true,
    },
  ]);
  assert.equal(complete(again).approval.requesterMayDecide, true);
  assert.equal(permission(again, decider).lifecycle, undefined);
  assert.equal(
    (again.permissions as Json[]).filter((p) => p.permissionId === decider)
      .length,
    1,
  );
  // Taking off an approval that is not there is refused by name.
  const missing = applyCustomizationPatches(authored, [
    {
      kind: 'changeSet',
      patches: [
        ...base,
        {
          kind: 'requireApproval',
          entity: job,
          action: 'Complete',
          required: false,
        },
      ],
    } as never,
  ]);
  assert.equal(
    missing.status === 'refused' && missing.code,
    'CUSTOMIZE_TARGET_NOT_FOUND',
  );
});

test('an approved move binds only declared fields on its record (X19)', () => {
  const field = `${NS}:field.custom_service_job_name`;
  const approve = {
    kind: 'requireApproval',
    entity: job,
    action: 'Complete',
    argumentFields: [field],
  };
  const definition = normalizeApplicationPackage(applied([approve]));
  const bound = compiledApprovalBindings(definition as never);
  assert.equal(bound.problem, null);
  assert.deepEqual(
    [...bound.moves.values()].find((move) => move.argumentFieldIds)
      ?.argumentFieldIds,
    [field],
  );
  const off = {
    kind: 'requireApproval',
    entity: job,
    action: 'Complete',
    required: false,
  };
  const ordinary = applied([approve, off]);
  assert.equal(complete(ordinary).approval, undefined);
  const args = compiledApprovalBindings(
    normalizeApplicationPackage(ordinary),
  ).argumentsByOperation;
  assert.deepEqual(
    [...args.values()].find((a) => a.entityId === job)?.fieldIds,
    [field],
  );
  const again = compiledApprovalBindings(
    normalizeApplicationPackage(
      applied([
        approve,
        off,
        { kind: 'requireApproval', entity: job, action: 'Complete' },
      ]),
    ),
  );
  assert.equal(again.problem, null);
  assert.deepEqual(
    [...again.moves.values()].find((move) => move.argumentFieldIds)
      ?.argumentFieldIds,
    [field],
  );
  const foreign = normalizeApplicationPackage(
    applied([
      {
        ...approve,
        argumentFields: [`${NS}:field.custom_service_job_lines_part`],
      },
    ]),
  );
  assert.match(
    compiledApprovalBindings(foreign as never).problem?.rule ?? '',
    /its own record/u,
  );
});

test('a move cannot declare lifecycle state or infrastructure fields (ADR-0050)', () => {
  const definition = applied([]);
  const normalized = structuredClone(
    normalizeApplicationPackage(definition),
  ) as Json;
  for (const targetId of [
    `${NS}:derived_state_field.machine.custom_service_job`,
    `${NS}:field.record_id`,
    `${NS}:field.legal_entity_id`,
    `${NS}:field.revision`,
  ]) {
    complete(normalized).argumentFields = [
      { kind: 'fieldReference', schemaVersion: 'v6', targetId },
    ];
    assert.match(
      moveApprovalProblem(normalized as never)?.rule ?? '',
      /distinct writable field/u,
      `ADR-0050 compiler accepted protected move argument ${targetId}`,
    );
  }
});

test('requireApproval of changes gates a line table in its header states, never the first', () => {
  const on = applied([
    {
      kind: 'requireApproval',
      entity: lines,
      changes: true,
      whileIn: ['Done'],
    },
  ]);
  const update = (on.operations as Json[]).find(
    (operation) =>
      operation.effect.kind === 'updateRecordEffect' &&
      operation.effect.entity.targetId === lines,
  )!;
  assert.equal(update.changeApproval.kind, 'changeApproval');
  assert.deepEqual(
    update.changeApproval.whileIn.map((state: Json) => state.targetId),
    [`${NS}:state.custom_service_job_done`],
  );
  const definition = normalizeApplicationPackage(on);
  assert.ok(declaresMoveApprovals(definition));
  const bound = compiledApprovalBindings(definition as never);
  assert.equal(bound.problem, null);
  assert.deepEqual(bound.changes.get(update.operationId)?.header, {
    entityId: job,
    relationId: bound.changes.get(update.operationId)!.header.relationId,
    stateFieldId: `${NS}:derived_state_field.machine.custom_service_job`,
  });
  assert.ok(bound.changes.get(update.operationId)!.header.relationId);
  assert.equal(moveApprovalProblem(definition as never), null);
  const initial = applyCustomizationPatches(authored, [
    {
      kind: 'changeSet',
      patches: [
        ...base,
        {
          kind: 'requireApproval',
          entity: lines,
          changes: true,
          whileIn: ['Scheduled'],
        },
      ],
    } as never,
  ]);
  assert.equal(
    initial.status === 'refused' && initial.code,
    'CUSTOMIZE_TARGET_NOT_FOUND',
  );
  const off = applied([
    {
      kind: 'requireApproval',
      entity: lines,
      changes: true,
      whileIn: ['Done'],
    },
    { kind: 'requireApproval', entity: lines, changes: true, required: false },
  ]);
  assert.equal(
    (off.operations as Json[]).find(
      (operation) => operation.operationId === update.operationId,
    )!.changeApproval,
    undefined,
  );
});

test('a first-party lifecycle takes the block, and the compiler refuses it where another writer moves the record (X5)', () => {
  const order = `${NS}:entity.purchase_order`;
  const on = applied([
    { kind: 'requireApproval', entity: order, action: 'Release order' },
  ]);
  const definition = normalizeApplicationPackage(on);
  assert.ok(declaresMoveApprovals(definition));
  assert.equal(moveApprovalProblem(definition as never), null);
  // A generic move on a lifecycle a declared block also moves: refused.
  const draft = `${NS}:entity.bookkeeping_draft`;
  const blocked = normalizeApplicationPackage(
    applied([{ kind: 'requireApproval', entity: draft, action: 'Mark ready' }]),
  );
  assert.match(
    moveApprovalProblem(blocked as never)?.rule ?? '',
    /no other writer moves/u,
  );
  // A tenant lifecycle whose moves are all generic is admitted.
  assert.equal(
    moveApprovalProblem(
      normalizeApplicationPackage(
        applied([{ kind: 'requireApproval', entity: job, action: 'Complete' }]),
      ) as never,
    ),
    null,
  );
});

test('the catalog parser refuses a malformed change approval', () => {
  const update = {
    confirmation: 'none',
    effect: {
      entity: { kind: 'entityReference', schemaVersion: 'v6', targetId: job },
      kind: 'updateRecordEffect',
      schemaVersion: 'v6',
    },
    lifecycle: 'active',
    operationId: `${NS}:operation.custom_service_job_update`,
    permissionId: `${NS}:permission.custom_service_job_update`,
    precondition: { kind: 'literalBoolean', value: true },
    readBackQueryId: `${NS}:query.custom_service_job_get`,
    tier: 'o0',
  };
  const approval = {
    deciderPermissionId: `${NS}:permission.custom_service_job_approve_changes`,
    deciderResourceId: job,
    header: {
      entityId: job,
      relationId: null,
      stateFieldId: `${NS}:derived_state_field.machine.custom_service_job`,
    },
    requesterMayDecide: false,
    stateIds: [`${NS}:state.custom_service_job_done`],
  };
  const parse = (value: unknown) => {
    try {
      assertPinnedOperationDefinition(value as never);
      return 'parsed';
    } catch (error) {
      return (error as Error).name;
    }
  };
  for (const malformed of [
    { ...approval, stateIds: [] },
    { ...approval, extra: true },
    { ...approval, requesterMayDecide: 'no' },
    { ...approval, header: { ...approval.header, relationId: 7 } },
  ])
    assert.notEqual(
      parse({ ...update, changeApproval: malformed }),
      'parsed',
      JSON.stringify(malformed),
    );
  assert.notEqual(
    parse({
      ...update,
      effect: { ...update.effect, kind: 'archiveRecordEffect' },
      changeApproval: approval,
    }),
    'parsed',
  );
});

function scripted(turns: readonly unknown[]): DraftingModel {
  let index = 0;
  return {
    modelId: 'scripted',
    next(request) {
      if (choosesKinds(request))
        return Promise.resolve(kindChoice(turns.slice(index)));
      const toolInput = turns[index];
      index += 1;
      return Promise.resolve({
        text: '',
        toolCalls:
          toolInput === undefined
            ? []
            : [
                {
                  id: `call-${index}`,
                  input: toolInput,
                  name: DRAFTING_TOOL.name,
                },
              ],
      } as never);
    },
  };
}

test('the drafter emits requireApproval on, on edits, and off (fake model, rule 12)', async () => {
  const targets = {
    choiceFields: [],
    lists: [],
    recordTypes: [
      { entityId: job, label: 'Service job', tenantAuthored: true },
    ],
  };
  for (const [request, patch] of [
    [
      'Completing a service job needs a manager to approve it first',
      { kind: 'requireApproval', entity: job, action: 'Complete' },
    ],
    [
      'Once a service job is Done, any change to its parts needs approval',
      {
        kind: 'requireApproval',
        entity: lines,
        changes: true,
        whileIn: ['Done'],
      },
    ],
    [
      'Completing a service job no longer needs approval',
      {
        kind: 'requireApproval',
        entity: job,
        action: 'Complete',
        required: false,
      },
    ],
  ] as const)
    assert.deepEqual(
      await draftPatchFromRequest(scripted([patch]), request, targets),
      { patch, status: 'parsed' },
      request,
    );
  // A draft naming both a move and changes is refused at parse.
  const both = await draftPatchFromRequest(
    scripted([
      {
        kind: 'requireApproval',
        entity: job,
        action: 'Complete',
        changes: true,
        whileIn: ['Done'],
      },
    ]),
    'approve everything',
    targets,
  );
  assert.notEqual(both.status, 'parsed');
  assert.match(DRAFTING_TOOL.description, /requireApproval/u);
});

// SDG-S19: the approval block on a BUILT-IN move mints `<entity>_approve_<action>`
// under the first-party local name, so it is not a tenant id. The chain declared
// it and must hand the compiler its evaluator binding: exactly this action, id
// and record type (the identity the current-policy evaluator decides by). A
// decider the base release already declares (the purchase order's Release) is
// bound once, by the release's own registry.
const appAuthoredPath = 'apps/web/release/app.authored.json';
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  appAuthoredPath,
  `${NS}:package.application`,
);
const parent = parseCompiledApplication(
  JSON.parse(
    readFileSync('apps/web/release/app.compiled.json', 'utf8'),
  ) as unknown,
).application;

function builtInApproval(chain: readonly unknown[]) {
  const patches = chain as readonly CustomizationPatch[];
  const outcome = applyCustomizationPatches(authored, patches);
  assert.equal(outcome.status, 'applied', JSON.stringify(outcome));
  const compiled = compileCustomizationCandidate({
    acknowledgement,
    base: authored,
    chain: patches,
    parent,
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 90_000,
    },
  });
  return {
    bindings: (outcome as AppliedCustomization).permissionBindings,
    codes:
      compiled.status === 'compiled' ? 'compiled' : JSON.stringify(compiled),
    definition: normalizeApplicationPackage(
      (outcome as unknown as { authored: Json }).authored,
    ),
  };
}

test('an approval on a built-in move binds its decider to that record type (SDG-S19)', () => {
  const order = `${NS}:entity.purchase_order`;
  const decider = `${NS}:permission.purchase_order_approve_cancel_order`;
  const cancel = {
    kind: 'requireApproval',
    entity: order,
    action: 'Cancel order',
  };
  const on = builtInApproval([cancel]);
  assert.deepEqual(
    on.bindings,
    [{ action: 'transition', permissionId: decider, resource: order }],
    'SDG-S19: the built-in decider is bound to exactly its transition permission on the purchase order',
  );
  assert.equal(
    on.codes,
    'compiled',
    'SDG-S19: a built-in move approval compiles',
  );
  assert.deepEqual(
    [...compiledApprovalBindings(on.definition as never).moves.values()].map(
      (move) => [move.deciderPermissionId, move.deciderResourceId],
    ),
    [[decider, order]],
  );
  // Taken off, the retired decider stays declared and stays bound.
  const off = builtInApproval([cancel, { ...cancel, required: false }]);
  assert.deepEqual(off.bindings, on.bindings);
  assert.equal(
    off.codes,
    'compiled',
    'SDG-S19: a retired built-in decider compiles',
  );
});

test('a decider the base release declares keeps its one binding (SDG-S19)', () => {
  const order = `${NS}:entity.purchase_order`;
  const release = builtInApproval([
    { kind: 'requireApproval', entity: order, action: 'Release order' },
  ]);
  assert.deepEqual(
    release.bindings,
    [],
    'SDG-S19: a decider the base release declares is not bound a second time',
  );
  assert.equal(
    release.codes,
    'compiled',
    'SDG-S19: the purchase order Release approval compiles on its release binding',
  );
});

test('the sale order Confirm approval is bound, and refused as a capability move (SDG-S19)', () => {
  const order = `${NS}:entity.sales_order`;
  const confirm = builtInApproval([
    { kind: 'requireApproval', entity: order, action: 'Confirm order' },
  ]);
  assert.deepEqual(
    confirm.bindings,
    [
      {
        action: 'transition',
        permissionId: `${NS}:permission.sales_order_approve_confirm_order`,
        resource: order,
      },
    ],
    'SDG-S19: the sale order Confirm decider is bound to its own transition permission',
  );
  // Confirm is performed by the receivables capability (credit check), which
  // consumes no move decision: the compiler refuses the block there (X5), and
  // no longer for an unbound permission. Admitting it is a design fork.
  assert.doesNotMatch(confirm.codes, /COMPILER_PERMISSION_EVALUATOR_UNBOUND/u);
  assert.match(
    confirm.codes,
    /An action that needs an approval is performed by an active generic move\./u,
  );
});
