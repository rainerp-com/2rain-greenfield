"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * READ-RIGHT-1: one function names the query that reads a record of a type,
 * and so the right "may this person read this record" asks for. A booked type
 * has a second single-record query that asks the bookings right.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const workflow_asked_js_1 = require("../../packages/postgres-provider/src/workflow-asked.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_read_query_js_1 = require("../../packages/canonical-model/src/record-read-query.js");
const move_approvals_js_1 = require("../../packages/compiler/src/move-approvals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const record_labels_js_1 = require("../../packages/postgres-provider/src/record-labels.js");
const approval_linked_step_js_1 = require("../../packages/runtime/src/approval-linked-step.js");
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const record_read_state_js_1 = require("../../packages/runtime/src/record-read-state.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const read_right_fixture_js_1 = require("../helpers/read-right-fixture.js");
const booked = (0, read_right_fixture_js_1.bookedLinesAuthored)();
const queriesOf = (authored) => authored.queries;
(0, node_test_1.default)('the query that reads a booked record is its own, wherever its bookings query stands', () => {
    strict_1.default.ok(queriesOf(booked).some(({ queryId }) => queryId === read_right_fixture_js_1.VISIT_BOOKING_DETAIL), 'the calendar gave the visit no bookings query, so this proves nothing');
    for (const queries of [
        queriesOf(booked),
        [...queriesOf(booked)].reverse(),
        [...queriesOf(booked)].sort((a, b) => (a.queryId < b.queryId ? -1 : 1)),
    ])
        strict_1.default.equal((0, record_read_query_js_1.recordReadQuery)({ ...booked, queries }, linked_move_fixture_js_1.visitId)?.['queryId'], read_right_fixture_js_1.VISIT_GET, 'another query of the type was taken for its read');
});
(0, node_test_1.default)('a type with no such query has none: no create and two queries, two creates that disagree, a retired read', () => {
    const operations = booked.operations;
    const create = operations.find(({ operationId }) => operationId === 'northstar.app:operation.custom_visit_create');
    const without = operations.filter((row) => row !== create);
    const read = (change) => (0, record_read_query_js_1.recordReadQuery)({ ...booked, ...change }, linked_move_fixture_js_1.visitId);
    strict_1.default.equal(read({ operations: without }), undefined);
    strict_1.default.equal(read({
        operations: [
            ...operations,
            { ...create, readBack: { targetId: read_right_fixture_js_1.VISIT_BOOKING_DETAIL } },
        ],
    }), undefined);
    strict_1.default.equal(read({
        queries: queriesOf(booked).map((row) => row.queryId === read_right_fixture_js_1.VISIT_GET ? { ...row, lifecycle: 'retired' } : row),
    }), undefined, 'the bookings query was taken where the read is retired');
});
(0, node_test_1.default)('every type of the application is read by the query spelled <type>_get, which the pages spell out', () => {
    // The places that spell the ID (named in the record) are right only while
    // this holds, for the platform's types and for those Customize makes.
    for (const { entityId } of booked.entities)
        strict_1.default.equal((0, record_read_query_js_1.recordReadQuery)(booked, entityId)?.['queryId'], `${entityId.replace(':entity.', ':query.')}_get`);
});
const denied = (queryId) => new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(queryId, {
    release: { releaseId: 'r', contentHash: 'h' },
});
/** A person with the bookings right alone: only the bookings query answers. */
const bookingsOnly = () => {
    const asked = [];
    const queries = {
        invoke: async (_view, request) => {
            asked.push(request.queryId);
            if (request.queryId !== read_right_fixture_js_1.VISIT_BOOKING_DETAIL)
                throw denied(request.queryId);
            return { outcome: 'exact', records: [{ recordId: 'v-1' }] };
        },
        previewEligibility: async (_view, queryId) => {
            asked.push(queryId);
            return queryId === read_right_fixture_js_1.VISIT_BOOKING_DETAIL ? 'eligible' : 'ineligible';
        },
    };
    return { asked, queries: queries };
};
const view = (0, read_right_fixture_js_1.pinnedViewOf)((0, read_right_fixture_js_1.readRightRelease)());
(0, node_test_1.default)('a compiled release: the read is asked, never the bookings query, for a record and for one not written yet', async () => {
    for (const recordId of ['v-1', null]) {
        const { asked, queries } = bookingsOnly();
        strict_1.default.equal(await (0, record_read_state_js_1.recordReadState)(queries, view, {
            recordType: linked_move_fixture_js_1.visitId,
            recordId,
            companyId: 'c-1',
        }), 'policy', 'the bookings right was taken for the right to read the visit');
        strict_1.default.deepEqual(asked, [read_right_fixture_js_1.VISIT_GET]);
    }
    // A workflow step on a visit asks the same.
    const { asked, queries } = bookingsOnly();
    strict_1.default.equal(await (0, workflow_asked_js_1.workflowStepReadState)(view, queries, {
        operationId: 'northstar.app:operation.custom_visit_update',
        companyId: 'c-1',
        input: { recordId: 'v-1' },
    }), 'policy');
    strict_1.default.deepEqual(asked, [read_right_fixture_js_1.VISIT_GET]);
});
(0, node_test_1.default)('a type nothing reads: nothing is asked, nobody approves, and the words do not say try again', async () => {
    const operation = view.projections.operation.payload;
    const none = {
        ...view,
        projections: {
            ...view.projections,
            operation: {
                payload: {
                    ...operation,
                    operations: operation.operations.filter(({ operationId }) => operationId !== 'northstar.app:operation.custom_visit_create'),
                },
            },
        },
    };
    const { asked, queries } = bookingsOnly();
    strict_1.default.equal((0, record_read_state_js_1.pinnedRecordReadQuery)(none, linked_move_fixture_js_1.visitId)?.queryId, undefined, 'another query was asked in its place');
    strict_1.default.equal(await (0, record_read_state_js_1.recordReadState)(queries, none, {
        recordType: linked_move_fixture_js_1.visitId,
        recordId: 'v-1',
        companyId: 'c-1',
    }), 'undeclared');
    strict_1.default.deepEqual(asked, [], 'another query was asked in its place');
    const sentence = (0, record_approvals_js_1.approvalReadSentence)({ status: 'PENDING', readRefused: 'undeclared' }, true);
    strict_1.default.match(sentence, /nobody can approve this request/u);
    strict_1.default.match(sentence, /Trying again does not help/u);
    strict_1.default.match((0, approval_linked_step_js_1.approvalStepRefusal)([{ access: 'undeclared' }]), /nobody can approve it/u);
});
(0, node_test_1.default)('the approver reads who can change it, only where a right is what is missing', () => {
    const form = (readRefused, status = 'PENDING') => (0, surface_composition_js_1.recordApprovalForm)([], {
        approvalId: 'a',
        operationId: read_right_fixture_js_1.lineUpdateOp,
        status,
        valuesHidden: true,
        readRefused,
    });
    strict_1.default.ok(form('policy').includes(record_approvals_js_1.APPROVAL_READ_CHANGE_SENTENCE));
    strict_1.default.match(form('policy'), /value="DECLINED"/u);
    for (const html of [
        form('unavailable'),
        form('undeclared'),
        form('policy', 'APPROVED'),
    ])
        strict_1.default.ok(!html.includes(record_approvals_js_1.APPROVAL_READ_CHANGE_SENTENCE));
    for (const why of ['policy', 'unavailable', 'undeclared'])
        strict_1.default.doesNotMatch(form(why), /value="APPROVED"/u);
});
const LINES = 'northstar.app:permission.custom_visit_lines';
const role = (...extra) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: 'dispatcher',
        label: 'Dispatcher',
        applicationPermissions: [
            read_right_fixture_js_1.APPROVE_LINES,
            `${LINES}_read`,
            `${LINES}_update`,
            ...extra,
        ],
    },
});
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
/** The role saved while anyone may approve, then named as the approver. */
const naming = (...extra) => {
    const open = (0, read_right_fixture_js_1.change)(booked, [(0, read_right_fixture_js_1.approveLineChanges)()]);
    const saved = (0, read_right_fixture_js_1.change)(open, [role(...extra)]);
    return {
        live: normalized(saved),
        named: normalized((0, read_right_fixture_js_1.change)(saved, [(0, read_right_fixture_js_1.approveLineChanges)('dispatcher')])),
    };
};
(0, node_test_1.default)('a named approver who holds the bookings right but not the read is refused when the design is saved', () => {
    const { live, named } = naming(read_right_fixture_js_1.VISIT_BOOKINGS);
    strict_1.default.match((0, move_approvals_js_1.newNamedApproverProblem)(live, named)?.rule ??
        'a role that may not read the visit was accepted as its approver', /^The staff role “Dispatcher” is named as the approver of “Visit” but may not “[^”]+” \(northstar\.app:permission\.custom_visit_read\), so nobody could approve\./u);
});
(0, node_test_1.default)('a named approver who may read the record is accepted without the bookings right', () => {
    const { live, named } = naming(read_right_fixture_js_1.VISIT_READ);
    strict_1.default.equal((0, move_approvals_js_1.moveApprovalProblem)(named), null);
    strict_1.default.equal((0, move_approvals_js_1.newNamedApproverProblem)(live, named), null);
    strict_1.default.deepEqual((0, move_approvals_js_1.approversWithoutRead)(live), []);
});
(0, node_test_1.default)('a live design: Customize names the role that may approve but not read, and what to add', () => {
    const { live } = naming(read_right_fixture_js_1.VISIT_BOOKINGS);
    const [found, ...more] = (0, move_approvals_js_1.approversWithoutRead)(live);
    strict_1.default.deepEqual(more, []);
    strict_1.default.deepEqual(found.entityIds, [linked_move_fixture_js_1.visitId], 'the types it names');
    strict_1.default.match(found.sentence, /^The staff role “Dispatcher” holds “Approve line changes” on “Visit” but may not read a “Visit”, so people who have only this role cannot approve: what they are asked waits\. Add “[^”]+” \(northstar\.app:permission\.custom_visit_read\) to the role, then give it again/u);
});
(0, node_test_1.default)('a type nothing reads: the assistant’s change takes the approval off, the form does not offer it', () => {
    const approved = (0, read_right_fixture_js_1.change)(booked, [linked_move_fixture_js_1.approveSendOut]);
    const nothingReads = {
        ...approved,
        operations: approved.operations.filter(({ operationId }) => operationId !== 'northstar.app:operation.custom_visit_create'),
    };
    const offered = (authored) => (0, index_js_2.moveApprovalTargets)(normalized(authored)).some(({ entity }) => entity === linked_move_fixture_js_1.visitId);
    strict_1.default.ok(offered(approved));
    strict_1.default.ok(!offered(nothingReads));
    const off = (0, read_right_fixture_js_1.change)(nothingReads, [
        { ...linked_move_fixture_js_1.approveSendOut, required: false },
    ]);
    strict_1.default.ok(JSON.stringify(nothingReads.stateMachines).includes('"approval"'));
    strict_1.default.ok(!JSON.stringify(off.stateMachines).includes('"approval"'));
    strict_1.default.match(record_approvals_js_1.APPROVAL_READ_UNDECLARED_SENTENCE, /ask the assistant/u);
    strict_1.default.match(approval_linked_step_js_1.APPROVAL_STEP_READ_UNDECLARED_SENTENCE, /ask the assistant/u);
});
(0, node_test_1.default)('a booked record is named by its own read, not "a record with no title"', async () => {
    const asked = [];
    const gateway = {
        invoke: async (_view, request) => {
            asked.push(request.queryId);
            return {
                outcome: 'exact',
                records: [
                    {
                        recordId: 'v-1',
                        values: { 'northstar.app:field.custom_visit_name': 'North yard' },
                    },
                ],
            };
        },
    };
    const labels = await (0, record_labels_js_1.readRecordLabels)(gateway, view, linked_move_fixture_js_1.visitId, ['v-1'], 'c-1');
    strict_1.default.equal(labels.get('v-1'), 'North yard');
    strict_1.default.deepEqual(asked, [read_right_fixture_js_1.VISIT_GET]);
});
(0, node_test_1.default)('the stricter rule is asked only where a change is saved, never where a recorded one is compiled', () => {
    // Every save, review, approval and platform upgrade compiles the recorded
    // changes again: what the compiler asks, it asks of them.
    const calling = (name) => (0, node_fs_1.globSync)(['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts'])
        .filter((path) => name.test((0, node_fs_1.readFileSync)(path, 'utf8')))
        .sort();
    strict_1.default.deepEqual(calling(/\bnewNamedApproverProblem\(/u), [
        'packages/compiler/src/move-approvals.ts',
        'packages/customization/src/move-approval-draft.ts',
        'packages/postgres-provider/src/customization-service.ts',
    ]);
    strict_1.default.deepEqual(calling(/\bmoveApprovalProblem\(/u), [
        'packages/compiler/src/compiler.ts',
        'packages/compiler/src/move-approvals.ts',
        'packages/customization/src/move-approval-draft.ts',
    ]);
});
