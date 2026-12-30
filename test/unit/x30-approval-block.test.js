"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X30-APPROVAL-BLOCK (X5, X6, X11): the Customize member puts the approval
 * block on and takes it off, on a move or on edits, first-party included; the
 * drafter emits it (fake model); the compiler binds it to its declaration and
 * refuses it on a lifecycle another writer moves; the catalog parser refuses a
 * malformed one.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const NS = 'northstar.app';
const job = `${NS}:entity.custom_service_job`;
const lines = `${job}_lines`;
const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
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
];
function applied(patches) {
    const outcome = (0, index_js_1.applyCustomizationPatches)(authored, [
        { kind: 'changeSet', patches: [...base, ...patches] },
    ]);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome.authored;
}
function complete(definition) {
    return definition.stateMachines
        .find((machine) => machine.entity.targetId === job)
        .transitions.find((transition) => transition.label === 'Complete');
}
const permission = (definition, id) => definition.permissions.find((candidate) => candidate.permissionId === id);
(0, node_test_1.default)('requireApproval puts a move approval on and takes it off, reusing its permission', () => {
    const decider = `${NS}:permission.custom_service_job_approve_complete`;
    const on = applied([
        { kind: 'requireApproval', entity: job, action: 'Complete' },
    ]);
    strict_1.default.deepEqual(complete(on).approval, {
        decider: {
            kind: 'permissionReference',
            schemaVersion: 'v6',
            targetId: decider,
        },
        kind: 'moveApproval',
        schemaVersion: 'v6',
    });
    strict_1.default.equal(permission(on, decider).action, 'transition');
    strict_1.default.equal(permission(on, decider).resource.targetId, job);
    const off = applied([
        { kind: 'requireApproval', entity: job, action: 'Complete' },
        {
            kind: 'requireApproval',
            entity: job,
            action: 'Complete',
            required: false,
        },
    ]);
    strict_1.default.equal(complete(off).approval, undefined);
    strict_1.default.equal(permission(off, decider).lifecycle, 'retired');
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
    strict_1.default.equal(complete(again).approval.requesterMayDecide, true);
    strict_1.default.equal(permission(again, decider).lifecycle, undefined);
    strict_1.default.equal(again.permissions.filter((p) => p.permissionId === decider)
        .length, 1);
    // Taking off an approval that is not there is refused by name.
    const missing = (0, index_js_1.applyCustomizationPatches)(authored, [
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
        },
    ]);
    strict_1.default.equal(missing.status === 'refused' && missing.code, 'CUSTOMIZE_TARGET_NOT_FOUND');
});
(0, node_test_1.default)('an approved move binds only declared fields on its record (X19)', () => {
    const field = `${NS}:field.custom_service_job_name`;
    const approve = {
        kind: 'requireApproval',
        entity: job,
        action: 'Complete',
        argumentFields: [field],
    };
    const definition = (0, index_js_2.normalizeApplicationPackage)(applied([approve]));
    const bound = (0, move_approval_js_1.compiledApprovalBindings)(definition);
    strict_1.default.equal(bound.problem, null);
    strict_1.default.deepEqual([...bound.moves.values()].find((move) => move.argumentFieldIds)
        ?.argumentFieldIds, [field]);
    const off = {
        kind: 'requireApproval',
        entity: job,
        action: 'Complete',
        required: false,
    };
    const ordinary = applied([approve, off]);
    strict_1.default.equal(complete(ordinary).approval, undefined);
    const args = (0, move_approval_js_1.compiledApprovalBindings)((0, index_js_2.normalizeApplicationPackage)(ordinary)).argumentsByOperation;
    strict_1.default.deepEqual([...args.values()].find((a) => a.entityId === job)?.fieldIds, [field]);
    const again = (0, move_approval_js_1.compiledApprovalBindings)((0, index_js_2.normalizeApplicationPackage)(applied([
        approve,
        off,
        { kind: 'requireApproval', entity: job, action: 'Complete' },
    ])));
    strict_1.default.equal(again.problem, null);
    strict_1.default.deepEqual([...again.moves.values()].find((move) => move.argumentFieldIds)
        ?.argumentFieldIds, [field]);
    const foreign = (0, index_js_2.normalizeApplicationPackage)(applied([
        {
            ...approve,
            argumentFields: [`${NS}:field.custom_service_job_lines_part`],
        },
    ]));
    strict_1.default.match((0, move_approval_js_1.compiledApprovalBindings)(foreign).problem?.rule ?? '', /its own record/u);
});
(0, node_test_1.default)('a move cannot declare lifecycle state or infrastructure fields (ADR-0050)', () => {
    const definition = applied([]);
    const normalized = structuredClone((0, index_js_2.normalizeApplicationPackage)(definition));
    for (const targetId of [
        `${NS}:derived_state_field.machine.custom_service_job`,
        `${NS}:field.record_id`,
        `${NS}:field.legal_entity_id`,
        `${NS}:field.revision`,
    ]) {
        complete(normalized).argumentFields = [
            { kind: 'fieldReference', schemaVersion: 'v6', targetId },
        ];
        strict_1.default.match((0, move_approvals_js_1.moveApprovalProblem)(normalized)?.rule ?? '', /distinct writable field/u, `ADR-0050 compiler accepted protected move argument ${targetId}`);
    }
});
(0, node_test_1.default)('requireApproval of changes gates a line table in its header states, never the first', () => {
    const on = applied([
        {
            kind: 'requireApproval',
            entity: lines,
            changes: true,
            whileIn: ['Done'],
        },
    ]);
    const update = on.operations.find((operation) => operation.effect.kind === 'updateRecordEffect' &&
        operation.effect.entity.targetId === lines);
    strict_1.default.equal(update.changeApproval.kind, 'changeApproval');
    strict_1.default.deepEqual(update.changeApproval.whileIn.map((state) => state.targetId), [`${NS}:state.custom_service_job_done`]);
    const definition = (0, index_js_2.normalizeApplicationPackage)(on);
    strict_1.default.ok((0, move_approval_js_1.declaresMoveApprovals)(definition));
    const bound = (0, move_approval_js_1.compiledApprovalBindings)(definition);
    strict_1.default.equal(bound.problem, null);
    strict_1.default.deepEqual(bound.changes.get(update.operationId)?.header, {
        entityId: job,
        relationId: bound.changes.get(update.operationId).header.relationId,
        stateFieldId: `${NS}:derived_state_field.machine.custom_service_job`,
    });
    strict_1.default.ok(bound.changes.get(update.operationId).header.relationId);
    strict_1.default.equal((0, move_approvals_js_1.moveApprovalProblem)(definition), null);
    const initial = (0, index_js_1.applyCustomizationPatches)(authored, [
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
        },
    ]);
    strict_1.default.equal(initial.status === 'refused' && initial.code, 'CUSTOMIZE_TARGET_NOT_FOUND');
    const off = applied([
        {
            kind: 'requireApproval',
            entity: lines,
            changes: true,
            whileIn: ['Done'],
        },
        { kind: 'requireApproval', entity: lines, changes: true, required: false },
    ]);
    strict_1.default.equal(off.operations.find((operation) => operation.operationId === update.operationId).changeApproval, undefined);
});
(0, node_test_1.default)('a first-party lifecycle takes the block, and the compiler refuses it where another writer moves the record (X5)', () => {
    const order = `${NS}:entity.purchase_order`;
    const on = applied([
        { kind: 'requireApproval', entity: order, action: 'Release order' },
    ]);
    const definition = (0, index_js_2.normalizeApplicationPackage)(on);
    strict_1.default.ok((0, move_approval_js_1.declaresMoveApprovals)(definition));
    strict_1.default.equal((0, move_approvals_js_1.moveApprovalProblem)(definition), null);
    // A generic move on a lifecycle a declared block also moves: refused.
    const draft = `${NS}:entity.bookkeeping_draft`;
    const blocked = (0, index_js_2.normalizeApplicationPackage)(applied([{ kind: 'requireApproval', entity: draft, action: 'Mark ready' }]));
    strict_1.default.match((0, move_approvals_js_1.moveApprovalProblem)(blocked)?.rule ?? '', /no other writer moves/u);
    // A tenant lifecycle whose moves are all generic is admitted.
    strict_1.default.equal((0, move_approvals_js_1.moveApprovalProblem)((0, index_js_2.normalizeApplicationPackage)(applied([{ kind: 'requireApproval', entity: job, action: 'Complete' }]))), null);
});
(0, node_test_1.default)('the catalog parser refuses a malformed change approval', () => {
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
    const parse = (value) => {
        try {
            (0, semantic_operation_gateway_js_1.assertPinnedOperationDefinition)(value);
            return 'parsed';
        }
        catch (error) {
            return error.name;
        }
    };
    for (const malformed of [
        { ...approval, stateIds: [] },
        { ...approval, extra: true },
        { ...approval, requesterMayDecide: 'no' },
        { ...approval, header: { ...approval.header, relationId: 7 } },
    ])
        strict_1.default.notEqual(parse({ ...update, changeApproval: malformed }), 'parsed', JSON.stringify(malformed));
    strict_1.default.notEqual(parse({
        ...update,
        effect: { ...update.effect, kind: 'archiveRecordEffect' },
        changeApproval: approval,
    }), 'parsed');
});
function scripted(turns) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(turns.slice(index)));
            const toolInput = turns[index];
            index += 1;
            return Promise.resolve({
                text: '',
                toolCalls: toolInput === undefined
                    ? []
                    : [
                        {
                            id: `call-${index}`,
                            input: toolInput,
                            name: index_js_1.DRAFTING_TOOL.name,
                        },
                    ],
            });
        },
    };
}
(0, node_test_1.default)('the drafter emits requireApproval on, on edits, and off (fake model, rule 12)', async () => {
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
    ])
        strict_1.default.deepEqual(await (0, index_js_1.draftPatchFromRequest)(scripted([patch]), request, targets), { patch, status: 'parsed' }, request);
    // A draft naming both a move and changes is refused at parse.
    const both = await (0, index_js_1.draftPatchFromRequest)(scripted([
        {
            kind: 'requireApproval',
            entity: job,
            action: 'Complete',
            changes: true,
            whileIn: ['Done'],
        },
    ]), 'approve everything', targets);
    strict_1.default.notEqual(both.status, 'parsed');
    strict_1.default.match(index_js_1.DRAFTING_TOOL.description, /requireApproval/u);
});
