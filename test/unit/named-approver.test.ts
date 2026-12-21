/**
 * OWNER-APPROVER-1: the owner names who approves (a staff role of the
 * application) on `requireApproval`, also to change only who approves; the
 * compiled approval carries it and the catalog reader checks it closed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { compiledApprovalBindings } from '../../packages/canonical-model/src/move-approval.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const NS = 'northstar.app';
const job = `${NS}:entity.custom_service_job`;
const decider = `${NS}:permission.custom_service_job_approve_complete`;
const authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- authored JSON read by shape in assertions
type Json = Record<string, any>;

const base = [
  {
    kind: 'addRecordType',
    label: 'Service job',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'declareLifecycle',
    entity: job,
    initial: 'Scheduled',
    states: [{ label: 'Scheduled' }, { label: 'Done' }],
    transitions: [{ label: 'Complete', from: 'Scheduled', to: 'Done' }],
  },
  { kind: 'requireApproval', entity: job, action: 'Complete' },
];
const role = (roleKey: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label: `Role ${roleKey}`,
    applicationPermissions: [decider],
  },
});
const name = (roleKey: string, extra: Record<string, unknown> = {}) => ({
  kind: 'requireApproval',
  entity: job,
  action: 'Complete',
  approver: { kind: 'role', roleKey },
  ...extra,
});

function outcome(...patches: readonly unknown[]) {
  return applyCustomizationPatches(authored, [
    { kind: 'changeSet', patches: base } as never,
    ...(patches as never[]),
  ]) as unknown as { status: string; authored: Json; message?: string };
}
const complete = (definition: Json): Json =>
  (definition.stateMachines as Json[])
    .find((machine) => machine.entity.targetId === job)!
    .transitions.find((transition: Json) => transition.label === 'Complete');

test('the owner names a staff role as the approver, and changes it; only the approver may differ', () => {
  const named = outcome(role('job-desk'), name('job-desk'));
  assert.equal(named.status, 'applied', JSON.stringify(named));
  assert.deepEqual(complete(named.authored).approval.approver, {
    kind: 'role',
    roleKey: 'job-desk',
  });
  const bound = compiledApprovalBindings(
    normalizeApplicationPackage(named.authored as never) as never,
  );
  assert.equal(bound.problem, null);
  assert.deepEqual(
    [...bound.moves.values()].map((move) => move.approver),
    [{ kind: 'role', roleKey: 'job-desk' }],
  );
  const changed = outcome(
    role('job-desk'),
    name('job-desk'),
    role('job-lead'),
    name('job-lead'),
  );
  assert.equal(changed.status, 'applied', JSON.stringify(changed));
  assert.equal(
    complete(changed.authored).approval.approver.roleKey,
    'job-lead',
  );
  assert.equal(complete(changed.authored).approval.decider.targetId, decider);
  // Anything else still means "take it off first".
  assert.equal(
    outcome(role('job-desk'), name('job-desk', { requesterMayDecide: true }))
      .status,
    'unsupported',
  );
  // A role the application does not declare is refused by name.
  const unknown = outcome(name('nobody'));
  assert.notEqual(unknown.status, 'applied');
  assert.match(JSON.stringify(unknown), /no staff role nobody/u);
  // No approver: the approval is as before.
  assert.equal(outcome().status, 'applied');
  assert.equal(complete(outcome().authored).approval.approver, undefined);
});

test('a definition naming a role it does not declare does not bind', () => {
  const named = outcome(role('job-desk'), name('job-desk'));
  const forged = structuredClone(named.authored);
  complete(forged).approval.approver.roleKey = 'elsewhere';
  assert.match(
    compiledApprovalBindings(
      normalizeApplicationPackage(forged as never) as never,
    ).problem?.rule ?? '',
    /named approver is a staff role of this application/u,
  );
});

test('the catalog reader takes a named role and refuses any other approver shape', () => {
  const move = {
    confirmation: 'none',
    effect: {
      approval: {
        approver: { kind: 'role', roleKey: 'job-desk' },
        deciderPermissionId: decider,
        deciderResourceId: job,
        requesterMayDecide: false,
      },
      entity: { kind: 'entityReference', schemaVersion: 'v6', targetId: job },
      fromStateId: `${NS}:state.custom_service_job_scheduled`,
      kind: 'transitionStateEffect',
      schemaVersion: 'v6',
      stateFieldId: `${NS}:derived_state_field.machine.custom_service_job`,
      toStateId: `${NS}:state.custom_service_job_done`,
      transition: {
        kind: 'transitionReference',
        schemaVersion: 'v6',
        targetId: `${NS}:transition.custom_service_job_complete`,
      },
    },
    lifecycle: 'active',
    operationId: `${NS}:operation.custom_service_job_action_complete`,
    permissionId: `${NS}:permission.custom_service_job_transition`,
    precondition: { kind: 'literalBoolean', value: true },
    readBackQueryId: `${NS}:query.custom_service_job_get`,
    tier: 'o0',
  };
  const parse = (approver: unknown) => {
    try {
      assertPinnedOperationDefinition({
        ...move,
        effect: {
          ...move.effect,
          approval: { ...move.effect.approval, approver },
        },
      } as never);
      return 'parsed';
    } catch (error) {
      return (error as Error).message;
    }
  };
  assert.equal(parse({ kind: 'role', roleKey: 'job-desk' }), 'parsed');
  for (const malformed of [
    { kind: 'person', principalId: '00000000-0000-4000-8000-000000000000' },
    { kind: 'role', roleKey: 'job-desk', extra: true },
    { kind: 'role', roleKey: 'Not A Key' },
    'job-desk',
  ])
    assert.notEqual(parse(malformed), 'parsed', JSON.stringify(malformed));
});
