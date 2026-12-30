"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OWNER-APPROVER-1: the owner names who approves (a staff role of the
 * application) on `requireApproval`, also to change only who approves; the
 * compiled approval carries it and the catalog reader checks it closed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const change_member_js_1 = require("../../packages/customization/src/change-member.js");
const change_title_js_1 = require("../../packages/postgres-provider/src/change-title.js");
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const NS = 'northstar.app';
const job = `${NS}:entity.custom_service_job`;
const decider = `${NS}:permission.custom_service_job_approve_complete`;
const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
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
const role = (roleKey) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label: `Role ${roleKey}`,
        applicationPermissions: [decider],
    },
});
const name = (roleKey, extra = {}) => ({
    kind: 'requireApproval',
    entity: job,
    action: 'Complete',
    approver: { kind: 'role', roleKey },
    ...extra,
});
function outcome(...patches) {
    return (0, index_js_1.applyCustomizationPatches)(authored, [
        { kind: 'changeSet', patches: base },
        ...patches,
    ]);
}
const complete = (definition) => definition.stateMachines
    .find((machine) => machine.entity.targetId === job)
    .transitions.find((transition) => transition.label === 'Complete');
(0, node_test_1.default)('the owner names a staff role as the approver, and changes it; only the approver may differ', () => {
    const named = outcome(role('job-desk'), name('job-desk'));
    strict_1.default.equal(named.status, 'applied', JSON.stringify(named));
    strict_1.default.deepEqual(complete(named.authored).approval.approver, {
        kind: 'role',
        roleKey: 'job-desk',
    });
    const bound = (0, move_approval_js_1.compiledApprovalBindings)((0, index_js_2.normalizeApplicationPackage)(named.authored));
    strict_1.default.equal(bound.problem, null);
    strict_1.default.deepEqual([...bound.moves.values()].map((move) => move.approver), [{ kind: 'role', roleKey: 'job-desk' }]);
    const changed = outcome(role('job-desk'), name('job-desk'), role('job-lead'), name('job-lead'));
    strict_1.default.equal(changed.status, 'applied', JSON.stringify(changed));
    strict_1.default.equal(complete(changed.authored).approval.approver.roleKey, 'job-lead');
    strict_1.default.equal(complete(changed.authored).approval.decider.targetId, decider);
    // Anything else still means "take it off first".
    strict_1.default.equal(outcome(role('job-desk'), name('job-desk', { requesterMayDecide: true }))
        .status, 'unsupported');
    const again = outcome(role('job-desk'), name('job-desk'), name('job-desk'));
    strict_1.default.match(JSON.stringify(again), /already the approver/u);
    // A role the application does not declare is refused by name.
    const unknown = outcome(name('nobody'));
    strict_1.default.notEqual(unknown.status, 'applied');
    strict_1.default.match(JSON.stringify(unknown), /no staff role nobody/u);
    // No approver: the approval is as before.
    strict_1.default.equal(outcome().status, 'applied');
    strict_1.default.equal(complete(outcome().authored).approval.approver, undefined);
});
(0, node_test_1.default)('a definition naming a role it does not declare does not bind', () => {
    const named = outcome(role('job-desk'), name('job-desk'));
    const forged = structuredClone(named.authored);
    complete(forged).approval.approver.roleKey = 'elsewhere';
    strict_1.default.match((0, move_approval_js_1.compiledApprovalBindings)((0, index_js_2.normalizeApplicationPackage)(forged)).problem?.rule ?? '', /named approver is a staff role of this application/u);
});
(0, node_test_1.default)('the catalog reader takes a named role and refuses any other approver shape', () => {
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
    const parse = (approver) => {
        try {
            (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)({
                ...move,
                effect: {
                    ...move.effect,
                    approval: { ...move.effect.approval, approver },
                },
            });
            return 'parsed';
        }
        catch (error) {
            return error.message;
        }
    };
    strict_1.default.equal(parse({ kind: 'role', roleKey: 'job-desk' }), 'parsed');
    for (const malformed of [
        { kind: 'person', principalId: '00000000-0000-4000-8000-000000000000' },
        { kind: 'role', roleKey: 'job-desk', extra: true },
        { kind: 'role', roleKey: 'Not A Key' },
        'job-desk',
    ])
        strict_1.default.notEqual(parse(malformed), 'parsed', JSON.stringify(malformed));
});
const read = `${NS}:permission.custom_service_job_read`;
const update = `${NS}:permission.custom_service_job_update`;
const editsRight = `${NS}:permission.custom_service_job_approve_changes`;
const roleWith = (roleKey, label, applicationPermissions) => ({
    kind: 'saveStaffRole',
    role: { roleKey, label, applicationPermissions },
});
const edits = {
    kind: 'requireApproval',
    entity: job,
    changes: true,
    whileIn: ['Done'],
};
const normalized = (...patches) => {
    const applied = outcome(...patches);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return (0, index_js_2.normalizeApplicationPackage)(applied.authored);
};
(0, node_test_1.default)('an approver nobody could ever be does not compile, on any later release either', () => {
    const problem = (...patches) => (0, move_approvals_js_1.moveApprovalProblem)(normalized(...patches))?.rule ?? null;
    const able = roleWith('job-desk', 'Job desk', [decider, read]);
    strict_1.default.equal(problem(able, name('job-desk')), null);
    // The Approve right, the view, and for edits the right to edit.
    strict_1.default.match(problem(roleWith('job-desk', 'Job desk', [read]), name('job-desk')), /“Job desk” is named as the approver of “Service job” but may not “Approve Complete”/u);
    strict_1.default.match(problem(roleWith('job-desk', 'Job desk', [decider]), name('job-desk')), /may not .*custom_service_job_read/u);
    const approver = { kind: 'role', roleKey: 'job-desk' };
    const editors = [editsRight, read];
    strict_1.default.match(problem(edits, roleWith('job-desk', 'Job desk', editors), {
        ...edits,
        approver,
    }), /may not .*custom_service_job_update/u);
    strict_1.default.equal(problem(edits, roleWith('job-desk', 'Job desk', [...editors, update]), {
        ...edits,
        approver,
    }), null);
    // A later role change that takes the right away is caught by that release.
    strict_1.default.match(problem(able, name('job-desk'), roleWith('job-desk', 'Job desk', [read])), /may not “Approve Complete”/u);
    // “All permissions” does not hold a right given by name only.
    strict_1.default.equal(problem(name('admin')), null);
    const named = structuredClone(outcome(name('admin')).authored);
    for (const permission of named.permissions)
        if (permission.permissionId === decider)
            permission.byNameOnly = true;
    strict_1.default.match((0, move_approvals_js_1.moveApprovalProblem)((0, index_js_2.normalizeApplicationPackage)(named))
        ?.rule ?? '', /may not “Approve Complete”/u);
    // A type shared between companies: roles are given per company.
    const shared = structuredClone(outcome(able, name('job-desk')).authored);
    for (const entity of shared.entities)
        if (entity.entityId === job)
            entity.companyOwnership = 'tenantShared';
    strict_1.default.match((0, move_approvals_js_1.moveApprovalProblem)((0, index_js_2.normalizeApplicationPackage)(shared))
        ?.rule ?? '', /shared between companies/u);
});
(0, node_test_1.default)('the design reviewer reads who approves, put on, changed and taken off', () => {
    const desk = roleWith('job-desk', 'Job desk', [decider, read]);
    const lead = roleWith('job-lead', 'Job lead', [decider, read]);
    const said = (before, after) => {
        const { text } = (0, index_js_1.renderReleaseDiff)({
            diff: { changes: [] },
            from: normalized(...before),
            storage: [],
            to: normalized(...after),
        });
        strict_1.default.doesNotMatch(text, /No change a person would see/u, 'OWNER-APPROVER-1 render: a change of who approves reads as nothing');
        return text;
    };
    const off = { ...base[2], required: false };
    const on = [desk, lead, name('job-desk')];
    strict_1.default.match(said(on, [...on, name('job-lead')]), /Service job "Complete": decided by the staff role "Job lead" \(was the staff role "Job desk"\)\. Only people given that role/u);
    strict_1.default.match(said([desk, lead], on), /"Complete": decided by the staff role "Job desk" \(was anyone who may "Approve Complete"\)/u);
    strict_1.default.match(said(on, [desk, lead]), /no longer decided by the staff role "Job desk" only; anyone who may "Approve Complete" decides/u);
    strict_1.default.match(said([off], []), /"Complete": now needs an approval, decided by anyone who may "Approve Complete"/u);
    strict_1.default.match(said([], [off]), /"Complete": no longer needs an approval \(was decided by anyone who may "Approve Complete"\)/u);
    strict_1.default.match(said([], [off, { ...base[2], requesterMayDecide: true }]), /the person who asked may now decide their own request/u);
    strict_1.default.match(said([desk, off], [desk, off, { ...name('job-desk'), requesterMayDecide: true }]), /The person who asked may also decide it, if they hold that role\./u);
    strict_1.default.match(said([], [edits]), /Service job edits: now needs an approval while in "Done"/u);
    strict_1.default.deepEqual((0, change_member_js_1.changeKindEffects)('requireApproval'), [
        'permission',
        'lifecycle',
    ]);
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(name('job-desk')), 'Approval of Complete: who approves');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(edits), 'Approval of edits: now needed');
});
(0, node_test_1.default)('the form is offered for a waiting or a lapsed request, never for an approval that stands', () => {
    const offered = (request) => (0, record_approvals_js_1.approvalFormOffered)({ viewerMayDecide: true, ...request });
    strict_1.default.equal(offered({ status: 'PENDING' }), true);
    strict_1.default.equal(offered({ status: 'APPROVED' }), false);
    strict_1.default.equal(offered({ status: 'APPROVED', lapsed: 'decider' }), true);
    strict_1.default.equal(offered({ status: 'APPROVED', lapsed: 'another' }), true);
    // The release moved on: it is asked for again, never replaced.
    strict_1.default.equal(offered({ status: 'APPROVED', lapsed: 'release' }), false);
    strict_1.default.equal(offered({ status: 'CONSUMED' }), false);
    strict_1.default.equal((0, record_approvals_js_1.approvalFormOffered)({ status: 'APPROVED', lapsed: 'decider' }), false);
});
(0, node_test_1.default)('a request’s history says who decides and who did', () => {
    const asked = { requestedBy: 'a', decidedBy: null, companyName: 'North' };
    const stuck = (because, names) => (0, record_approvals_js_1.approvalDeciderSentence)({
        ...asked,
        status: 'PENDING',
        approver: {
            label: 'Job desk',
            deciders: [],
            nobody: { because, ...(names ? { names } : {}) },
        },
    });
    strict_1.default.equal(stuck('empty'), 'Nobody can approve this now: no one in North holds “Job desk”. Give it to someone other than the person who asked.');
    strict_1.default.equal(stuck('asker'), 'Nobody can approve this now: the only person in North who holds “Job desk” is the one who asked. Give “Job desk” to someone else.');
    strict_1.default.equal(stuck('earlier', ['Ana', 'Bo']), 'Nobody can approve this now: Ana and Bo hold “Job desk” from before it could approve this. Give it to them again. Or name another role as the approver in Customize.');
    // BATCH-254: "someone else is in the role" is said only of a role somebody
    // is in; an empty role says that someone else holds the right.
    const lapsed = (because, names) => (0, record_approvals_js_1.approvalDeciderSentence)({
        ...asked,
        status: 'APPROVED',
        lapsed: 'another',
        approver: {
            label: 'Job desk',
            deciders: [],
            nobody: { because, ...(names && { names }) },
        },
    });
    strict_1.default.equal(lapsed('empty'), 'This approval no longer counts: someone else holds the right to approve now, so the owner alone is not enough. Nobody can approve this now: no one in North holds “Job desk”. Give it to someone other than the person who asked.', 'the page says somebody is in an empty role');
    strict_1.default.match(lapsed('earlier', ['Ana']), /someone else is in the role that approves now, .*Ana holds “Job desk” from before/u);
    strict_1.default.equal(stuck('other'), 'Nobody can approve this now. Name another role as the approver in Customize.');
    strict_1.default.equal((0, record_approvals_js_1.approvalDeciderSentence)({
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
    }), 'Approved by the person who asked; nobody else checked it. Lost the right to approve in the last 30 days: Ana (deactivated by Olive, 2026-12-20).');
    strict_1.default.equal((0, record_approvals_js_1.approvalDeciderSentence)({ ...asked, status: 'PENDING' }), null, 'an approval with no named approver says nothing new');
});
