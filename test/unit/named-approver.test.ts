/**
 * OWNER-APPROVER-1: the owner names who approves (a staff role of the
 * application) on `requireApproval`, also to change only who approves; the
 * compiled approval carries it and the catalog reader checks it closed.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import {
  applyCustomizationPatches,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { changeKindEffects } from '../../packages/customization/src/change-member.js';
import { customizeChangeTitle } from '../../packages/postgres-provider/src/change-title.js';
import {
  approvalDeciderSentence,
  approvalFormOffered,
} from '../../packages/runtime/src/record-approvals.js';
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
    companyOwnership: 'entityOwned',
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
  const again = outcome(role('job-desk'), name('job-desk'), name('job-desk'));
  assert.match(JSON.stringify(again), /already the approver/u);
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

const read = `${NS}:permission.custom_service_job_read`;
const update = `${NS}:permission.custom_service_job_update`;
const editsRight = `${NS}:permission.custom_service_job_approve_changes`;
const roleWith = (
  roleKey: string,
  label: string,
  applicationPermissions: readonly string[],
) => ({
  kind: 'saveStaffRole',
  role: { roleKey, label, applicationPermissions },
});
const edits = {
  kind: 'requireApproval',
  entity: job,
  changes: true,
  whileIn: ['Done'],
};
const normalized = (...patches: readonly unknown[]) => {
  const applied = outcome(...patches);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return normalizeApplicationPackage(applied.authored as never) as never;
};

test('an approver nobody could ever be does not compile, on any later release either', () => {
  const problem = (...patches: readonly unknown[]) =>
    moveApprovalProblem(normalized(...patches))?.rule ?? null;
  const able = roleWith('job-desk', 'Job desk', [decider, read]);
  assert.equal(problem(able, name('job-desk')), null);
  // The Approve right, the view, and for edits the right to edit.
  assert.match(
    problem(roleWith('job-desk', 'Job desk', [read]), name('job-desk'))!,
    /“Job desk” is named as the approver of “Service job” but may not “Approve Complete”/u,
  );
  assert.match(
    problem(roleWith('job-desk', 'Job desk', [decider]), name('job-desk'))!,
    /may not .*custom_service_job_read/u,
  );
  const approver = { kind: 'role', roleKey: 'job-desk' };
  const editors = [editsRight, read];
  assert.match(
    problem(edits, roleWith('job-desk', 'Job desk', editors), {
      ...edits,
      approver,
    })!,
    /may not .*custom_service_job_update/u,
  );
  assert.equal(
    problem(edits, roleWith('job-desk', 'Job desk', [...editors, update]), {
      ...edits,
      approver,
    }),
    null,
  );
  // A later role change that takes the right away is caught by that release.
  assert.match(
    problem(able, name('job-desk'), roleWith('job-desk', 'Job desk', [read]))!,
    /may not “Approve Complete”/u,
  );
  // “All permissions” does not hold a right given by name only.
  assert.equal(problem(name('admin')), null);
  const named = structuredClone(outcome(name('admin')).authored);
  for (const permission of named.permissions as Json[])
    if (permission.permissionId === decider) permission.byNameOnly = true;
  assert.match(
    moveApprovalProblem(normalizeApplicationPackage(named as never) as never)
      ?.rule ?? '',
    /may not “Approve Complete”/u,
  );
  // A type shared between companies: roles are given per company.
  const shared = structuredClone(outcome(able, name('job-desk')).authored);
  for (const entity of shared.entities as Json[])
    if (entity.entityId === job) entity.companyOwnership = 'tenantShared';
  assert.match(
    moveApprovalProblem(normalizeApplicationPackage(shared as never) as never)
      ?.rule ?? '',
    /shared between companies/u,
  );
});

test('the design reviewer reads who approves, put on, changed and taken off', () => {
  const desk = roleWith('job-desk', 'Job desk', [decider, read]);
  const lead = roleWith('job-lead', 'Job lead', [decider, read]);
  const said = (before: readonly unknown[], after: readonly unknown[]) => {
    const { text } = renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalized(...before),
      storage: [],
      to: normalized(...after),
    });
    assert.doesNotMatch(
      text,
      /No change a person would see/u,
      'OWNER-APPROVER-1 render: a change of who approves reads as nothing',
    );
    return text;
  };
  const off = { ...base[2], required: false };
  const on = [desk, lead, name('job-desk')];
  assert.match(
    said(on, [...on, name('job-lead')]),
    /Service job "Complete": decided by the staff role "Job lead" \(was the staff role "Job desk"\)\. Only people given that role/u,
  );
  assert.match(
    said([desk, lead], on),
    /"Complete": decided by the staff role "Job desk" \(was anyone who may "Approve Complete"\)/u,
  );
  assert.match(
    said(on, [desk, lead]),
    /no longer decided by the staff role "Job desk" only; anyone who may "Approve Complete" decides/u,
  );
  assert.match(
    said([off], []),
    /"Complete": now needs an approval, decided by anyone who may "Approve Complete"/u,
  );
  assert.match(
    said([], [off]),
    /"Complete": no longer needs an approval \(was decided by anyone who may "Approve Complete"\)/u,
  );
  assert.match(
    said([], [off, { ...base[2], requesterMayDecide: true }]),
    /the person who asked may now decide their own request/u,
  );
  assert.match(
    said(
      [desk, off],
      [desk, off, { ...name('job-desk'), requesterMayDecide: true }],
    ),
    /The person who asked may also decide it, if they hold that role\./u,
  );
  assert.match(
    said([], [edits]),
    /Service job edits: now needs an approval while in "Done"/u,
  );
  assert.deepEqual(changeKindEffects('requireApproval'), [
    'permission',
    'lifecycle',
  ]);
  assert.equal(
    customizeChangeTitle(name('job-desk')),
    'Approval of Complete: who approves',
  );
  assert.equal(customizeChangeTitle(edits), 'Approval of edits: now needed');
});

test('the form is offered for a waiting or a lapsed request, never for an approval that stands', () => {
  const offered = (request: Parameters<typeof approvalFormOffered>[0]) =>
    approvalFormOffered({ viewerMayDecide: true, ...request });
  assert.equal(offered({ status: 'PENDING' }), true);
  assert.equal(offered({ status: 'APPROVED' }), false);
  assert.equal(offered({ status: 'APPROVED', lapsed: 'decider' }), true);
  assert.equal(offered({ status: 'APPROVED', lapsed: 'another' }), true);
  // The release moved on: it is asked for again, never replaced.
  assert.equal(offered({ status: 'APPROVED', lapsed: 'release' }), false);
  assert.equal(offered({ status: 'CONSUMED' }), false);
  assert.equal(
    approvalFormOffered({ status: 'APPROVED', lapsed: 'decider' }),
    false,
  );
});

test('a request’s history says who decides and who did', () => {
  const asked = { requestedBy: 'a', decidedBy: null, companyName: 'North' };
  const stuck = (
    because: 'earlier' | 'asker' | 'empty' | 'other',
    names?: readonly string[],
  ) =>
    approvalDeciderSentence({
      ...asked,
      status: 'PENDING',
      approver: {
        label: 'Job desk',
        deciders: [],
        nobody: { because, ...(names ? { names } : {}) },
      },
    });
  assert.equal(
    stuck('empty'),
    'Nobody can approve this now: no one in North holds “Job desk”. Give it to someone other than the person who asked.',
  );
  assert.equal(
    stuck('asker'),
    'Nobody can approve this now: the only person in North who holds “Job desk” is the one who asked. Give “Job desk” to someone else.',
  );
  assert.equal(
    stuck('earlier', ['Ana', 'Bo']),
    'Nobody can approve this now: Ana and Bo hold “Job desk” from before it could approve this. Give it to them again. Or name another role as the approver in Customize.',
  );
  // BATCH-254: "someone else is in the role" is said only of a role somebody
  // is in; an empty role says that someone else holds the right.
  const lapsed = (because: 'earlier' | 'empty', names?: readonly string[]) =>
    approvalDeciderSentence({
      ...asked,
      status: 'APPROVED',
      lapsed: 'another',
      approver: {
        label: 'Job desk',
        deciders: [],
        nobody: { because, ...(names && { names }) },
      },
    });
  assert.equal(
    lapsed('empty'),
    'This approval no longer counts: someone else holds the right to approve now, so the owner alone is not enough. Nobody can approve this now: no one in North holds “Job desk”. Give it to someone other than the person who asked.',
    'the page says somebody is in an empty role',
  );
  assert.match(
    lapsed('earlier', ['Ana'])!,
    /someone else is in the role that approves now, .*Ana holds “Job desk” from before/u,
  );
  assert.equal(
    stuck('other'),
    'Nobody can approve this now. Name another role as the approver in Customize.',
  );
  assert.equal(
    approvalDeciderSentence({
      ...asked,
      status: 'CONSUMED',
      decidedBy: 'a',
      soleOwnerDecision: {
        departures: [
          {
            person: 'b',
            name: 'Ana',
            how: 'deactivated',
            by: 'a',
            byName: 'Olive',
            at: '2026-12-20T10:00:00Z',
          },
        ],
      },
    }),
    'Approved by the person who asked; nobody else checked it. Lost the right to approve in the last 30 days: Ana (deactivated by Olive, 2026-12-20).',
  );
  assert.equal(
    approvalDeciderSentence({ ...asked, status: 'PENDING' }),
    null,
    'an approval with no named approver says nothing new',
  );
});
