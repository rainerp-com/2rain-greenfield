"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-250A fix (review M2-a, M2-b, M2-c, M2-d; rulings): only a policy
 * denial of the record's read is "may not read"; any other read failure
 * refuses Approve with its own sentence and never names the owner; the owner
 * is named only where the owner can approve this request; a waiting
 * workflow step hides its summary and inputs and refuses the yes, before the
 * database is asked, where the read gateway refuses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const record_read_state_js_1 = require("../../packages/runtime/src/record-read-state.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const workflow_asked_js_1 = require("../../packages/postgres-provider/src/workflow-asked.js");
const GET = 'northstar.app:query.custom_pay_note_get';
const TYPE = 'northstar.app:entity.custom_pay_note';
const query = { queryId: GET };
const scoped = {
    queryId: GET,
    legalEntityScope: { operand: { parameterId: 'company' } },
};
const target = (companyId = null) => ({
    recordType: TYPE,
    recordId: 'rec-1',
    companyId,
});
const gateway = (invoke) => ({ invoke });
(0, node_test_1.default)('review M2-c: only a policy denial of the read is "may not read"', async () => {
    const denied = gateway(async () => {
        throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(GET, {
            release: { releaseId: 'r', contentHash: 'h' },
        });
    });
    const notFound = gateway(async () => ({ outcome: 'not-found', records: [] }));
    const other = gateway(async () => ({
        outcome: 'exact',
        records: [{ recordId: 'rec-2' }],
    }));
    const exact = gateway(async () => ({
        outcome: 'exact',
        records: [{ recordId: 'rec-1' }],
    }));
    const view = {};
    strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(exact, view, query, target()), 'read');
    strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(denied, view, query, target()), 'policy');
    for (const [queries, q, at, what] of [
        [notFound, query, target(), 'a record that was not returned'],
        [other, query, target(), 'another record returned'],
        [undefined, query, target(), 'a view of another person'],
        [exact, scoped, target(null), 'a company-scoped read with no company'],
        [exact, undefined, target(), 'a record type with no get query'],
    ])
        strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(queries, view, q, at), 'unavailable', `${what} was taken for a policy denial`);
    // A record not written yet asks the type's read: refused is policy.
    const eligibility = (answer) => ({
        invoke: exact.invoke,
        previewEligibility: async () => answer,
    });
    const create = { ...target(), recordId: null };
    strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(eligibility('eligible'), view, query, create), 'read');
    strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(eligibility('ineligible'), view, query, create), 'policy');
    strict_1.default.equal(await (0, record_read_state_js_1.readStateOf)(exact, view, query, create), 'unavailable');
});
(0, node_test_1.default)('review M2-a, M2-c: the sentence names the owner only where the owner can approve, and a failed read never does', () => {
    const pending = { status: 'PENDING' };
    const approved = { status: 'APPROVED' };
    strict_1.default.equal((0, record_approvals_js_1.approvalReadSentence)({ ...pending, readRefused: 'policy' }, true), record_approvals_js_1.APPROVAL_READ_REQUIRED_SENTENCE);
    const selfBarred = (0, record_approvals_js_1.approvalReadSentence)({ ...pending, readRefused: 'policy' }, false);
    strict_1.default.doesNotMatch(selfBarred, /owner/u, 'the page says the owner can approve a request the owner may have made and may not decide');
    strict_1.default.match(selfBarred, /Another person who may read the record/u);
    for (const mayDecide of [true, false]) {
        const failed = (0, record_approvals_js_1.approvalReadSentence)({ ...pending, readRefused: 'unavailable' }, mayDecide);
        strict_1.default.match(failed, /could not be read just now/u);
        strict_1.default.match(failed, /Try again/u);
        strict_1.default.doesNotMatch(failed, /owner|may not read/u, 'a read that failed for another reason was called "may not read" or sent to the owner');
        // SOURCES-MORE-1: nobody declines what they may not read either, so no
        // Decline is mentioned, whatever the request's state.
        for (const readRefused of ['policy', 'unavailable'])
            for (const state of [pending, approved])
                strict_1.default.doesNotMatch((0, record_approvals_js_1.approvalReadSentence)({ ...state, readRefused }, mayDecide), /decline/iu, 'a request was offered a Decline it does not have');
    }
    strict_1.default.doesNotMatch((0, record_approvals_js_1.approvalReadSentence)({ ...approved, readRefused: 'policy' }, false), /owner/u);
});
/** One waiting step, and how a person may read it (`written`, `asRead`). */
const waiting = {
    run_id: '00000000-0000-4000-8000-000000000001',
    release_id: '00000000-0000-4000-8000-000000000004',
    cursor: 0,
    fence: '7',
    digest: 'a'.repeat(64),
    workflow_id: 'raise-pay',
    company_id: '00000000-0000-4000-8000-000000000002',
    act: 'northstar.app:operation.custom_pay_note_update',
    record_type: TYPE,
    record_id: '00000000-0000-4000-8000-000000000003',
    input: {
        recordId: 'rec-1',
        patch: {
            'northstar.app:field.custom_pay_note_rate': '42',
            'northstar.app:field.custom_pay_note_note': 'New',
        },
    },
    says: 'Raise Ben to 42/h',
    status: 'open',
    asked_at: new Date('2026-12-01T10:00:00Z'),
    reads: [],
};
const KEY = `${waiting.run_id}.0`;
const askedAs = (decided, reads) => (0, workflow_asked_js_1.createAsked)({
    rows: () => Promise.resolve([waiting]),
    decide: (_view, _row, decision) => {
        decided.push(decision);
        return Promise.resolve(true);
    },
    writes: () => TYPE,
    mayRead: () => Promise.resolve(true),
    readStep: (_view, { input }) => Promise.resolve({ input }),
    written: () => Promise.resolve('read'),
    mayReadRests: () => Promise.resolve(true),
    ...reads,
});
(0, node_test_1.default)('review M2-b, M2-d: a waiting workflow step hides its summary and inputs and refuses the yes where the read gateway refuses', async () => {
    const decided = [];
    for (const state of ['policy', 'unavailable', 'undeclared']) {
        const asked = askedAs(decided, { written: () => Promise.resolve(state) });
        const said = await asked.decide(null, KEY, 'APPROVED', waiting.digest);
        strict_1.default.deepEqual(decided, [], `Approve reached the worker on a ${state} read`);
        strict_1.default.equal(said?.status, 'withheld');
        strict_1.default.equal((await asked.open(null, {}))[0]?.says, null, 'the step summary was shown');
        const read = await asked.read(null, KEY);
        strict_1.default.equal(read?.status, 'withheld');
        strict_1.default.doesNotMatch(JSON.stringify(read), /42/u, 'the step inputs were shown');
    }
    const readable = askedAs(decided, {});
    strict_1.default.equal((await readable.open(null, {}))[0].says, waiting.says);
    // What was read is what is agreed to: no other digest, and none left out.
    for (const digest of ['b'.repeat(64), undefined])
        strict_1.default.equal((await readable.decide(null, KEY, 'APPROVED', digest))?.status, 'changed');
    strict_1.default.deepEqual(decided, []);
    await readable.decide(null, KEY, 'APPROVED', waiting.digest);
    strict_1.default.deepEqual(decided, ['APPROVED']);
    // A no is never refused for want of the read.
    await askedAs(decided, { written: () => Promise.resolve('policy') }).decide(null, KEY, 'DECLINED');
    strict_1.default.deepEqual(decided, ['APPROVED', 'DECLINED']);
});
(0, node_test_1.default)('READ-SCOPE-1: a waiting step with a value this person may not see has neither that value, a summary nor a yes; somebody else’s is not there', async () => {
    const decided = [];
    const unseen = askedAs(decided, {
        readStep: () => Promise.resolve({
            input: { recordId: 'rec-1', patch: { note: 'New' } },
            withheldFieldIds: ['rate'],
        }),
    });
    await unseen.decide(null, KEY, 'APPROVED', waiting.digest);
    strict_1.default.deepEqual(decided, [], 'an unseen value was approved');
    strict_1.default.doesNotMatch(JSON.stringify([await unseen.open(null, {}), await unseen.read(null, KEY)]), /42/u);
    await unseen.decide(null, KEY, 'DECLINED');
    strict_1.default.deepEqual(decided, ['DECLINED']);
    // Neither the step nor the record that started it may be somebody else's.
    for (const reads of [
        { readStep: () => Promise.resolve(null) },
        { mayRead: () => Promise.resolve(false) },
    ]) {
        const none = askedAs(decided, reads);
        for (const decision of ['APPROVED', 'DECLINED'])
            strict_1.default.equal(await none.decide(null, KEY, decision, waiting.digest), null);
        strict_1.default.deepEqual(await none.open(null, {}), []);
        strict_1.default.equal(await none.told(null, KEY), null);
    }
    strict_1.default.deepEqual(decided, ['DECLINED'], 'somebody else’s was decided');
});
(0, node_test_1.default)('CODE-FLOW-1: a step whose run read what this person may not see has no words and no yes', async () => {
    const decided = [];
    const asked = askedAs(decided, {
        mayReadRests: () => Promise.resolve(false),
    });
    strict_1.default.equal((await asked.open(null, {}))[0]?.says, null);
    strict_1.default.equal((await asked.decide(null, KEY, 'APPROVED', waiting.digest))?.status, 'withheld');
    strict_1.default.deepEqual(decided, []);
});
