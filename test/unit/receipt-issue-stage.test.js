"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const receipt_issue_stage_js_1 = require("../../packages/postgres-provider/src/receipt-issue-stage.js");
const digest = 'a'.repeat(64);
const target = {
    releaseId: '00000000-0000-4000-8000-000000000001',
    pointerId: '00000000-0000-4000-8000-000000000002',
    fence: 7,
    companyId: '00000000-0000-4000-8000-000000000003',
    entityId: 'tenant.entity.bill',
    operationId: 'tenant.operation.bill_issue',
    recordId: '00000000-0000-4000-8000-000000000004',
    expectedRevision: 2,
    expectedReviewDigest: digest,
    claimId: '00000000-0000-4000-8000-000000000005',
    grantId: '00000000-0000-4000-8000-000000000006',
};
const lines = [
    { lineId: 'l1', movementId: 'm1', quantity: '2', amountMinor: '800' },
    { lineId: 'l2', movementId: 'm1', quantity: '3', amountMinor: '1200' },
];
const plan = {
    companyId: target.companyId,
    releaseId: target.releaseId,
    entityId: target.entityId,
    operationId: target.operationId,
    recordId: target.recordId,
    expectedRevision: target.expectedRevision,
    lines,
    legs: [
        { side: 'D', accountId: 'clearing', amountMinor: '2000' },
        { side: 'C', accountId: 'payable', amountMinor: '2000' },
    ],
    reviewDigest: digest,
};
const claimRow = {
    release_id: target.releaseId,
    entity_id: target.entityId,
    record_id: target.recordId,
    reason_code: 'openItem.issue',
    grant_id: target.grantId,
    original_entry_id: null,
    current: true,
    staged: false,
};
function harness(opts = {}) {
    const queries = [];
    const reviews = [];
    const client = {
        async query(sql, params) {
            queries.push({ sql, params });
            if (sql.includes('platform.bill_clearing_claims'))
                return {
                    rows: opts.claim === null ? [] : [{ ...claimRow, ...opts.claim }],
                };
            if (sql.includes('bill_stage_issue_splits'))
                return { rows: opts.staged ? opts.staged() : [{ staged: 2 }] };
            throw new Error('unexpected query ' + sql);
        },
    };
    const review = async (_, t) => {
        reviews.push(t);
        if (t.expectedReviewDigest !== plan.reviewDigest)
            throw new Error('RECEIPT_ISSUE_REVIEW_STALE');
        return { ...plan, ...opts.reviewed };
    };
    const run = (overrides = {}) => (0, receipt_issue_stage_js_1.stageReceiptIssueWith)(review, client, {
        ...target,
        ...overrides,
    });
    const stageCalls = () => queries.filter((q) => q.sql.includes('bill_stage_issue_splits'));
    return { run, queries, reviews, stageCalls };
}
(0, node_test_1.default)('a reviewed bill stages its rebuilt plan against the fresh claim', async () => {
    const h = harness();
    const result = await h.run();
    strict_1.default.equal(result.staged, 2);
    strict_1.default.equal(result.claimId, target.claimId);
    strict_1.default.equal(h.reviews.length, 1);
    strict_1.default.equal(h.reviews[0].expectedReviewDigest, digest, 'did not forward the approved review digest');
    strict_1.default.ok(!('claimId' in h.reviews[0]) && !('grantId' in h.reviews[0]));
    const [call] = h.stageCalls();
    strict_1.default.ok(call, 'never staged the reviewed bill');
    strict_1.default.deepEqual(call.params.slice(0, 2), [target.companyId, target.claimId]);
    strict_1.default.deepEqual(JSON.parse(call.params[2]), plan, 'staged something other than the rebuilt plan');
    strict_1.default.equal(h.queries.length, 2);
    strict_1.default.ok(!h.queries.some((q) => /\b(INSERT|UPDATE|DELETE|GRANT|COMMIT|ROLLBACK|BEGIN)\b/u.test(q.sql)), 'the helper wrote or ended the transaction itself');
});
(0, node_test_1.default)('a missing or altered review digest stages nothing', async () => {
    for (const expectedReviewDigest of [
        undefined,
        '',
        'A'.repeat(64),
        'a'.repeat(63),
    ]) {
        const h = harness();
        await strict_1.default.rejects(h.run({ expectedReviewDigest }), /RECEIPT_ISSUE_REVIEW_REQUIRED/u, 'reviewed without a required digest');
        strict_1.default.equal(h.reviews.length, 0, 'reviewed without a required digest');
        strict_1.default.equal(h.queries.length, 0, 'reviewed without a required digest');
    }
    const altered = harness();
    await strict_1.default.rejects(altered.run({ expectedReviewDigest: 'b'.repeat(64) }), /RECEIPT_ISSUE_REVIEW_STALE/u, 'staged against an altered review digest');
    strict_1.default.equal(altered.stageCalls().length, 0, 'staged against an altered review digest');
    // A reviewer that returns a different digest must still be refused here.
    const drifted = harness({ reviewed: { reviewDigest: 'c'.repeat(64) } });
    await strict_1.default.rejects(drifted.run(), /RECEIPT_ISSUE_REVIEW_STALE/u, 'staged a plan whose digest drifted from the approval');
    strict_1.default.equal(drifted.stageCalls().length, 0);
    const elsewhere = harness({ reviewed: { recordId: 'other' } });
    await strict_1.default.rejects(elsewhere.run(), /RECEIPT_ISSUE_REVIEW_STALE/u, 'staged a review of a different draft');
});
(0, node_test_1.default)('a claim that differs from the reviewed bill stages nothing', async () => {
    const cases = [
        [null, /RECEIPT_ISSUE_CLAIM_MISSING/u, 'staged without an issue claim'],
        [
            { current: false },
            /RECEIPT_ISSUE_CLAIM_TRANSACTION/u,
            'staged a claim from another transaction',
        ],
        [{ staged: true }, /RECEIPT_ISSUE_CLAIM_STAGED/u, 'staged a claim twice'],
        [
            { reason_code: 'openItem.void' },
            /RECEIPT_ISSUE_CLAIM_REASON/u,
            'staged a void claim as an issue',
        ],
        [
            { original_entry_id: 'e' },
            /RECEIPT_ISSUE_CLAIM_REASON/u,
            'staged a void claim as an issue',
        ],
        [
            { release_id: 'other' },
            /RECEIPT_ISSUE_CLAIM_RELEASE/u,
            'staged a claim from another release',
        ],
        [
            { record_id: 'other' },
            /RECEIPT_ISSUE_CLAIM_DRAFT/u,
            'staged a claim for another draft',
        ],
        [
            { entity_id: 'other' },
            /RECEIPT_ISSUE_CLAIM_DRAFT/u,
            'staged a claim for another draft',
        ],
        [
            { grant_id: 'other' },
            /RECEIPT_ISSUE_CLAIM_APPROVAL/u,
            'staged a claim under another approval',
        ],
    ];
    for (const [claim, reason, message] of cases) {
        const h = harness({ claim });
        await strict_1.default.rejects(h.run(), reason, message);
        strict_1.default.equal(h.stageCalls().length, 0, message);
    }
    const h = harness();
    await h.run();
    const [lookup] = h.queries;
    strict_1.default.deepEqual(lookup.params, [target.companyId, target.claimId]);
    strict_1.default.match(lookup.sql, /trusted_tenant_id\(\)/u);
    strict_1.default.match(lookup.sql, /pg_current_xact_id\(\)/u);
});
(0, node_test_1.default)('a failed or miscounted staging is refused', async () => {
    const failing = harness({
        staged: () => {
            throw new Error('billClaim.reviewLineChanged');
        },
    });
    await strict_1.default.rejects(failing.run(), /billClaim\.reviewLineChanged/u, 'swallowed a staging failure');
    for (const rows of [
        [],
        [{ staged: 1 }],
        [{ staged: 3 }],
        [{ staged: '2' }],
        [{ staged: 2 }, { staged: 2 }],
    ]) {
        const h = harness({ staged: () => rows });
        await strict_1.default.rejects(h.run(), /RECEIPT_ISSUE_STAGE_COUNT/u, 'accepted a staged count other than the reviewed lines');
    }
});
