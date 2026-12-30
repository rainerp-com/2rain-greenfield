"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const receipt_reversal_history_js_1 = require("../../packages/postgres-provider/src/receipt-reversal-history.js");
const receipt_reversal_stage_js_1 = require("../../packages/postgres-provider/src/receipt-reversal-stage.js");
const receipt_issue_reversal_js_1 = require("../../packages/postgres-provider/src/receipt-issue-reversal.js");
const receipt_reversal_history_js_2 = require("../../packages/postgres-provider/src/receipt-reversal-history.js");
const id = (n) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const company = id(0xc0);
const record = id(0xb1);
const entity = 'acme.app:entity.bill';
const issueClaim = id(0xa1);
const issueGrant = id(0xa2);
const voidClaim = id(0xa5);
const voidGrant = id(0xa6);
const issueEntry = id(0xe1);
const clearing = id(0xac01);
const payable = id(0xac02);
const target = {
    companyId: company,
    entityId: entity,
    recordId: record,
    currencyCode: 'CAD',
};
const settlement = (n, over = {}) => ({
    settlementId: id(0x500 + n),
    companyId: company,
    claimId: issueClaim,
    movementId: id(0x601),
    billLineId: id(0x100 + n),
    currencyCode: 'CAD',
    quantity: '1',
    clearingMinor: '0',
    lineCostMinor: '0',
    priceVarianceMinor: '0',
    taxVarianceMinor: '0',
    reversalOf: null,
    ...over,
});
const voidHeader = (over = {}) => ({
    claimId: voidClaim,
    companyId: company,
    entityId: entity,
    recordId: record,
    reasonCode: 'openItem.void',
    grantId: voidGrant,
    releaseId: id(0xf2),
    originalEntryId: issueEntry,
    inputsDigest: 'c'.repeat(64),
    ...over,
});
// Two lines split one receipt, a third clears another, and a fourth is a
// zero-cent share of the first receipt that a void must still negate.
function history() {
    return {
        isolation: 'read committed',
        claims: [
            {
                claimId: issueClaim,
                companyId: company,
                entityId: entity,
                recordId: record,
                reasonCode: 'openItem.issue',
                grantId: issueGrant,
                releaseId: id(0xf1),
                originalEntryId: null,
                inputsDigest: 'a'.repeat(64),
            },
            voidHeader(),
        ],
        dispositions: [
            {
                companyId: company,
                entityId: entity,
                recordId: record,
                reasonCode: 'openItem.issue',
                grantId: issueGrant,
                entryId: issueEntry,
                currencyCode: 'CAD',
                notPosted: null,
            },
        ],
        entries: [
            {
                entryId: issueEntry,
                companyId: company,
                currencyCode: 'CAD',
                entryKind: 'posting',
                reasonCode: 'openItem.issue',
                sourceTypeId: entity,
                recordId: record,
                ruleId: 'rule-1',
                ruleVersion: 1,
                inputsDigest: 'a'.repeat(64),
            },
        ],
        lines: [
            {
                entryId: issueEntry,
                lineNumber: 1,
                accountId: clearing,
                roleId: 'northstar.ledger:role.accrued_liability',
                qualifier: null,
                side: 'D',
                amountMinor: '1250',
                dimensionSetId: null,
                currencyCode: 'CAD',
            },
            {
                entryId: issueEntry,
                lineNumber: 2,
                accountId: payable,
                roleId: 'northstar.ledger:role.payable',
                qualifier: null,
                side: 'C',
                amountMinor: '1250',
                dimensionSetId: null,
                currencyCode: 'CAD',
            },
        ],
        voided: 0,
        settlements: [
            settlement(1, {
                quantity: '1.25',
                clearingMinor: '333',
                lineCostMinor: '333',
            }),
            settlement(2, {
                quantity: '2.5',
                clearingMinor: '667',
                lineCostMinor: '667',
            }),
            settlement(3, {
                movementId: id(0x602),
                quantity: '0.000000000000000001',
                clearingMinor: '250',
                lineCostMinor: '250',
            }),
            settlement(4, { quantity: '0.5' }),
        ],
        entitlements: [
            {
                movementId: id(0x601),
                companyId: company,
                currencyCode: 'CAD',
                clearingAccountId: clearing,
                receiptEntryId: id(0xe801),
                receiptLineNumber: 2,
            },
            {
                movementId: id(0x602),
                companyId: company,
                currencyCode: 'CAD',
                clearingAccountId: clearing,
                receiptEntryId: id(0xe802),
                receiptLineNumber: 4,
            },
        ],
    };
}
const claimRow = (over = {}) => ({
    claimId: voidClaim,
    entityId: entity,
    recordId: record,
    reasonCode: 'openItem.void',
    grantId: voidGrant,
    releaseId: id(0xf2),
    originalEntryId: issueEntry,
    fresh: true,
    staged: 0,
    granted: 1,
    ...over,
});
const neg = (v) => (v === '0' ? '0' : `-${String(v)}`);
const approved = () => {
    const h = history();
    h.claims = h.claims.slice(0, 1);
    return (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)((0, receipt_reversal_history_js_2.readReversalHistory)(target, [h]))
        .reversalDigest;
};
function fake(db) {
    const calls = [];
    const client = {
        query: async (sql, values) => {
            calls.push({ sql, values });
            if (sql === receipt_reversal_stage_js_1.RECEIPT_REVERSAL_CLAIM_SQL)
                return { rows: db.claim };
            if (sql === receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL)
                return { rows: [db.history] };
            if (sql === receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL) {
                const [, claim, original, ids] = values;
                const originals = db.history.settlements.filter((s) => s.claimId === original &&
                    s.reversalOf === null &&
                    ids.includes(s.settlementId));
                const rows = originals.map((o) => ({
                    reversalOf: o.settlementId,
                    claimId: claim,
                    billLineId: o.billLineId,
                    movementId: o.movementId,
                    currencyCode: o.currencyCode,
                    quantity: neg(o.quantity),
                    clearingMinor: neg(o.clearingMinor),
                    lineCostMinor: neg(o.lineCostMinor),
                    priceVarianceMinor: neg(o.priceVarianceMinor),
                    taxVarianceMinor: neg(o.taxVarianceMinor),
                }));
                return { rows: db.stored ? db.stored(rows) : rows };
            }
            throw new Error('unexpected statement');
        },
    };
    return { client, calls };
}
const request = (over = {}) => ({
    target,
    voidClaimId: voidClaim,
    voidGrantId: voidGrant,
    expectedDigest: approved(),
    ...over,
});
async function refuses(db, code, message, over = {}) {
    const { client, calls } = fake({
        claim: [claimRow()],
        history: history(),
        ...db,
    });
    await strict_1.default.rejects((0, receipt_reversal_stage_js_1.stageReceiptReversal)(client, request(over)), code, message);
    strict_1.default.ok(!calls.some((c) => c.sql === receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL) ||
        /STAGE_CHANGED/u.test(String(code)), `staged after refusing: ${message}`);
}
(0, node_test_1.default)('a fresh void claim stages each stored settlement negated exactly once', async () => {
    const { client, calls } = fake({ claim: [claimRow()], history: history() });
    const result = await (0, receipt_reversal_stage_js_1.stageReceiptReversal)(client, request());
    strict_1.default.deepEqual(calls.map((c) => c.sql), [
        receipt_reversal_stage_js_1.RECEIPT_REVERSAL_CLAIM_SQL,
        receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL,
        receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL,
    ]);
    strict_1.default.deepEqual(calls[0].values, [company, voidClaim]);
    strict_1.default.deepEqual(calls[1].values, [company, entity, record]);
    strict_1.default.deepEqual(calls[2].values, [
        company,
        voidClaim,
        issueClaim,
        [id(0x501), id(0x502), id(0x503), id(0x504)],
    ], 'the database was not asked to negate every original exactly once');
    strict_1.default.equal(result.staged, 4, 'a zero-cent share was dropped');
    strict_1.default.equal(result.plan.reversalDigest, approved());
    strict_1.default.deepEqual(result.plan.allocations.map((a) => [
        a.reversalOf,
        a.quantity,
        a.clearingMinor,
    ]), [
        [id(0x501), '-1.25', '-333'],
        [id(0x502), '-2.5', '-667'],
        [id(0x503), '-0.000000000000000001', '-250'],
        [id(0x504), '-0.5', '0'],
    ]);
});
(0, node_test_1.default)('the stage statements negate stored rows in the database and stay scoped', () => {
    const sql = receipt_reversal_stage_js_1.RECEIPT_REVERSAL_STAGE_SQL;
    for (const column of [
        'quantity',
        'clearing_minor',
        'line_cost_minor',
        'price_variance_minor',
        'tax_variance_minor',
    ])
        strict_1.default.ok(sql.includes(`-o.${column}`), `the database did not negate ${column}`);
    strict_1.default.match(sql, /o\.claim_id=\$3::uuid AND o\.reversal_of IS NULL/u, 'the stage read an undo row as an original');
    strict_1.default.match(sql, /o\.settlement_id=ANY\(\$4::uuid\[\]\)/u);
    strict_1.default.match(sql, /\(o\.tenant_id,o\.environment_id,o\.company_id\)=\(ctx\.t,ctx\.e,\$1::uuid\)/u, 'an unscoped original read');
    strict_1.default.doesNotMatch(sql, /\$5/u, 'the stage accepted caller-supplied amounts');
    const claim = receipt_reversal_stage_js_1.RECEIPT_REVERSAL_CLAIM_SQL;
    strict_1.default.match(claim, /\(c\.tenant_id,c\.environment_id,c\.company_id\)=\(ctx\.t,ctx\.e,\$1::uuid\)/u, 'an unscoped claim read');
    strict_1.default.match(claim, /c\.claimed_xact=pg_current_xact_id\(\) AS fresh/u, 'the claim was not required fresh');
    strict_1.default.match(claim, /g\.consumed_xact=pg_current_xact_id\(\)/u, 'the grant was not required consumed here');
    strict_1.default.match(claim, /g\.capability_id='northstar\.openitem:capability\.open_item_void'/u, 'accepted another capability grant');
    strict_1.default.match(claim, /g\.release_id=c\.release_id/u);
    strict_1.default.match(claim, /g\.input->>'recordId'=c\.record_id::text/u, 'accepted a grant for another record');
    strict_1.default.match(claim, /\(g\.tenant_id,g\.environment_id,g\.grant_id\)=\(ctx\.t,ctx\.e,c\.grant_id\)/u);
});
(0, node_test_1.default)('staging refuses absent, stale, mismatched, reused and repeated claims and grants', async () => {
    await refuses({ claim: [] }, /STAGE_CLAIM_ABSENT/u, 'staged without a void claim');
    await refuses({ claim: [claimRow({ fresh: false })] }, /STAGE_CLAIM_STALE/u, 'staged under a committed void claim');
    await refuses({
        claim: [
            claimRow({ reasonCode: 'openItem.issue', originalEntryId: null }),
        ],
    }, /STAGE_CLAIM_MISMATCH/u, 'staged under an issue claim');
    await refuses({ claim: [claimRow({ recordId: id(0xb2) })] }, /STAGE_CLAIM_MISMATCH/u, 'staged a void for another bill');
    await refuses({ claim: [claimRow({ entityId: 'other' })] }, /STAGE_CLAIM_MISMATCH/u, 'staged a void for another record type');
    await refuses({ claim: [claimRow({ granted: 0 })] }, /STAGE_GRANT_MISMATCH/u, 'staged without a consumed void grant');
    await refuses({ claim: [claimRow()] }, /STAGE_GRANT_MISMATCH/u, 'staged under another grant', { voidGrantId: id(0xa7) });
    await refuses({ claim: [claimRow({ staged: 4 })] }, /STAGE_ALREADY_STAGED/u, 'staged a void twice');
    {
        const h = history();
        h.claims[1] = voidHeader({ originalEntryId: id(0xe2) });
        await refuses({ claim: [claimRow({ originalEntryId: id(0xe2) })], history: h }, /STAGE_ENTRY_MISMATCH/u, 'staged a void of another journal entry');
    }
    {
        const h = history();
        h.claims[1] = voidHeader({ grantId: issueGrant });
        await refuses({ claim: [claimRow({ grantId: issueGrant })], history: h }, /STAGE_GRANT_MISMATCH/u, 'staged a void under the issue grant', { voidGrantId: issueGrant });
    }
    {
        const h = history();
        h.claims = h.claims.slice(0, 1);
        await refuses({ history: h }, /STAGE_CLAIM_ABSENT/u, 'staged with a void claim the history cannot see');
    }
    await refuses({}, /RECEIPT_REVERSAL_PLAN_STALE/u, 'staged a plan the approver did not see', { expectedDigest: 'b'.repeat(64) });
    await refuses({}, /STAGE_INVALID/u, 'staged without an approved digest', {
        expectedDigest: '',
    });
    await refuses({}, /STAGE_INVALID/u, 'staged for an invalid company', {
        target: { ...target, companyId: 'x' },
    });
});
(0, node_test_1.default)('staging refuses prior voids and any database row that differs from the plan', async () => {
    {
        const h = history();
        h.voided = 1;
        await refuses({ history: h }, /HISTORY_ALREADY_REVERSED/u, 'staged after a posted void journal');
    }
    {
        const h = history();
        h.settlements.push(settlement(9, {
            claimId: id(0xa9),
            reversalOf: id(0x501),
            quantity: '-1.25',
            clearingMinor: '-333',
            lineCostMinor: '-333',
        }));
        await refuses({ history: h }, /HISTORY_ALREADY_REVERSED/u, 'staged over an existing undo row');
    }
    {
        const h = history();
        h.dispositions.push({
            ...h.dispositions[0],
            reasonCode: 'openItem.void',
            grantId: voidGrant,
        });
        await refuses({ history: h }, /HISTORY_ALREADY_REVERSED/u, 'staged after a void disposition');
    }
    {
        const h = history();
        h.isolation = 'repeatable read';
        await refuses({ history: h }, /HISTORY_FRESH_READ_REQUIRED/u, 'staged from a stale snapshot');
    }
    await refuses({ stored: (rows) => rows.slice(1) }, /STAGE_STAGE_CHANGED/u, 'accepted a dropped original');
    await refuses({ stored: (rows) => rows.filter((r) => r.clearingMinor !== '0') }, /STAGE_STAGE_CHANGED/u, 'accepted a dropped zero-cent share');
    await refuses({ stored: (rows) => [...rows, rows[0]] }, /STAGE_STAGE_CHANGED/u, 'accepted a repeated original');
    await refuses({
        stored: (rows) => rows.map((r, i) => i === 0 ? { ...r, clearingMinor: '-334', lineCostMinor: '-334' } : r),
    }, /STAGE_STAGE_CHANGED/u, 'accepted a repriced original');
    await refuses({
        stored: (rows) => rows.map((r, i) => (i === 1 ? { ...r, quantity: '-2.6' } : r)),
    }, /STAGE_STAGE_CHANGED/u, 'accepted a changed quantity');
    await refuses({
        stored: (rows) => rows.map((r, i) => (i === 2 ? { ...r, movementId: id(0x601) } : r)),
    }, /STAGE_STAGE_CHANGED/u, 'accepted a changed receipt movement');
    await refuses({
        stored: (rows) => rows.map((r, i) => (i === 3 ? { ...r, claimId: id(0xa9) } : r)),
    }, /STAGE_STAGE_CHANGED/u, 'accepted a row staged under another claim');
});
