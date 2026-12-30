"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const receipt_issue_reversal_js_1 = require("../../packages/postgres-provider/src/receipt-issue-reversal.js");
const company = '00000000-0000-4000-8000-0000000000c0';
const record = '00000000-0000-4000-8000-0000000000b1';
const entity = 'acme.app:entity.bill';
const claimId = '00000000-0000-4000-8000-0000000000a1';
const grant = '00000000-0000-4000-8000-0000000000a2';
const issueEntry = '00000000-0000-4000-8000-0000000000e1';
const clearing = '00000000-0000-4000-8000-00000000ac01';
const payable = '00000000-0000-4000-8000-00000000ac02';
const digest = 'a'.repeat(64);
const settlement = (n, over) => ({
    settlementId: `00000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}`,
    companyId: company,
    claimId,
    movementId: 'm-1',
    billLineId: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, '0')}`,
    currencyCode: 'CAD',
    quantity: '1',
    clearingMinor: '0',
    lineCostMinor: '0',
    priceVarianceMinor: '0',
    taxVarianceMinor: '0',
    reversalOf: null,
    ...over,
});
// One bill: two lines split one receipt unevenly (333 + 667 of movement m-1)
// and a third line clears a second receipt entry (m-2), 250 cents.
function history() {
    return {
        target: {
            companyId: company,
            entityId: entity,
            recordId: record,
            currencyCode: 'CAD',
        },
        claims: [
            {
                claimId,
                companyId: company,
                entityId: entity,
                recordId: record,
                reasonCode: 'openItem.issue',
                grantId: grant,
                releaseId: 'release-1',
                originalEntryId: null,
                inputsDigest: digest,
            },
        ],
        dispositions: [
            {
                companyId: company,
                entityId: entity,
                recordId: record,
                reasonCode: 'openItem.issue',
                grantId: grant,
                entryId: issueEntry,
                currencyCode: 'CAD',
                notPosted: null,
            },
        ],
        journal: {
            entryId: issueEntry,
            companyId: company,
            currencyCode: 'CAD',
            entryKind: 'posting',
            reasonCode: 'openItem.issue',
            sourceTypeId: entity,
            recordId: record,
            ruleId: 'rule-1',
            ruleVersion: 1,
            inputsDigest: digest,
            lines: [
                {
                    lineNumber: 2,
                    accountId: payable,
                    roleId: 'northstar.ledger:role.payable',
                    qualifier: null,
                    side: 'C',
                    amountMinor: '1250',
                    dimensionSetId: null,
                },
                {
                    lineNumber: 1,
                    accountId: clearing,
                    roleId: 'northstar.ledger:role.accrued_liability',
                    qualifier: null,
                    side: 'D',
                    amountMinor: '1250',
                    dimensionSetId: null,
                },
            ],
        },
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
                movementId: 'm-2',
                quantity: '0.000000000000000001',
                clearingMinor: '250',
                lineCostMinor: '250',
            }),
        ],
        entitlements: [
            {
                movementId: 'm-1',
                companyId: company,
                currencyCode: 'CAD',
                clearingAccountId: clearing,
                receiptEntryId: 'r-entry-1',
                receiptLineNumber: 2,
            },
            {
                movementId: 'm-2',
                companyId: company,
                currencyCode: 'CAD',
                clearingAccountId: clearing,
                receiptEntryId: 'r-entry-2',
                receiptLineNumber: 4,
            },
        ],
    };
}
function refuses(edit, code, message) {
    strict_1.default.throws(() => (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(edit(history())), code, message);
}
const withSettlement = (i, over) => (h) => ({
    ...h,
    settlements: h.settlements.map((s, j) => (j === i ? { ...s, ...over } : s)),
});
const withLine = (n, over) => (h) => ({
    ...h,
    journal: {
        ...h.journal,
        lines: h.journal.lines.map((l) => l.lineNumber === n ? { ...l, ...over } : l),
    },
});
(0, node_test_1.default)('a void plan mirrors the stored issue journal and negates each split exactly', () => {
    const plan = (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(history());
    strict_1.default.equal(plan.issueEntryId, issueEntry);
    strict_1.default.equal(plan.netCostMinor, '1250');
    strict_1.default.deepEqual(plan.legs.map((l) => [
        l.originalLine,
        l.accountId,
        l.side,
        l.amountMinor,
        l.roleId,
    ]), [
        [1, clearing, 'C', '1250', 'northstar.ledger:role.accrued_liability'],
        [2, payable, 'D', '1250', 'northstar.ledger:role.payable'],
    ], 'the void lost a mirrored issue leg');
    // Split receipts stay one allocation per stored line, never merged by movement.
    strict_1.default.deepEqual(plan.allocations.map((a) => [
        a.reversalOf.slice(-2),
        a.movementId,
        a.quantity,
        a.clearingMinor,
        a.lineCostMinor,
        a.receiptEntryId,
        a.receiptLineNumber,
    ]), [
        ['01', 'm-1', '-1.25', '-333', '-333', 'r-entry-1', 2],
        ['02', 'm-1', '-2.5', '-667', '-667', 'r-entry-1', 2],
        ['03', 'm-2', '-0.000000000000000001', '-250', '-250', 'r-entry-2', 4],
    ], 'split receipts were not negated line by line');
    strict_1.default.ok(plan.allocations.every((a) => a.priceVarianceMinor === '0' && a.taxVarianceMinor === '0'));
    strict_1.default.match(plan.reversalDigest, /^[0-9a-f]{64}$/u);
    // Row order of the inputs never changes the plan.
    const shuffled = history();
    const again = (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)({
        ...shuffled,
        settlements: [...shuffled.settlements].reverse(),
        entitlements: [...shuffled.entitlements].reverse(),
    });
    strict_1.default.equal(again.reversalDigest, plan.reversalDigest);
});
(0, node_test_1.default)('a void plan refuses altered terms in the stored issue', () => {
    refuses(withLine(1, { amountMinor: '1251' }), /RECEIPT_REVERSAL_JOURNAL_UNBALANCED/u, 'accepted an unbalanced original');
    refuses((h) => withLine(2, { amountMinor: '1251' })(withLine(1, { amountMinor: '1251' })(h)), /RECEIPT_REVERSAL_CLEARING_CHANGED/u, 'accepted a journal that differs from the stored splits');
    refuses(withSettlement(0, { clearingMinor: '334', lineCostMinor: '334' }), /RECEIPT_REVERSAL_CLEARING_CHANGED/u, 'accepted a changed split amount');
    refuses(withLine(1, { accountId: payable }), /RECEIPT_REVERSAL_CLEARING_CHANGED/u, 'accepted a different clearing account');
    refuses(withLine(2, { accountId: clearing }), /RECEIPT_REVERSAL_PAYABLE_CHANGED/u, 'accepted a payable posted to the clearing account');
    refuses((h) => ({
        ...h,
        entitlements: h.entitlements.map((e) => ({
            ...e,
            clearingAccountId: payable,
        })),
    }), /RECEIPT_REVERSAL_CLEARING_CHANGED/u, 'accepted a receipt credited to another account');
    refuses(withSettlement(0, { priceVarianceMinor: '1', lineCostMinor: '334' }), /RECEIPT_REVERSAL_EXACT_REQUIRED/u, 'accepted a varied line');
    refuses(withSettlement(0, { lineCostMinor: '334' }), /RECEIPT_REVERSAL_SETTLEMENT_INVALID/u, 'accepted inconsistent stored cost');
    refuses(withSettlement(0, { quantity: '0' }), /RECEIPT_REVERSAL_SETTLEMENT_INVALID/u, 'accepted an empty quantity');
    refuses(withSettlement(0, { quantity: '1e3' }), /RECEIPT_REVERSAL_SETTLEMENT_INVALID/u, 'accepted a non-decimal quantity');
    refuses(withSettlement(0, { currencyCode: 'USD' }), /RECEIPT_REVERSAL_CURRENCY_CHANGED/u, 'accepted a changed currency');
    refuses((h) => ({ ...h, target: { ...h.target, currencyCode: 'USD' } }), /RECEIPT_REVERSAL_DISPOSITION_MISMATCH/u, 'accepted a different void currency');
    refuses((h) => ({ ...h, journal: { ...h.journal, currencyCode: 'USD' } }), /RECEIPT_REVERSAL_JOURNAL_MISMATCH/u, 'accepted a journal in another currency');
    refuses((h) => ({
        ...h,
        entitlements: h.entitlements.map((e) => ({ ...e, currencyCode: 'USD' })),
    }), /RECEIPT_REVERSAL_ENTITLEMENT_UNAVAILABLE/u, 'accepted a receipt in another currency');
    for (const [field, value] of [
        ['inputsDigest', 'b'.repeat(64)],
        ['recordId', 'other'],
        ['sourceTypeId', 'other'],
        ['reasonCode', 'openItem.void'],
        ['entryKind', 'manual'],
        ['entryId', 'other'],
        ['companyId', 'other'],
    ])
        refuses((h) => ({ ...h, journal: { ...h.journal, [field]: value } }), /RECEIPT_REVERSAL_JOURNAL_MISMATCH/u, `accepted a journal with another ${field}`);
    refuses((h) => ({
        ...h,
        dispositions: h.dispositions.map((d) => ({ ...d, grantId: 'other' })),
    }), /RECEIPT_REVERSAL_DISPOSITION_MISMATCH/u, 'accepted another grant');
    // The target and journal are untouched: only the stored rows name another bill.
    refuses((h) => ({
        ...h,
        claims: h.claims.map((c) => ({ ...c, recordId: 'other' })),
    }), /RECEIPT_REVERSAL_IDENTITY_CHANGED/u, 'accepted an issue claim for another bill');
    refuses((h) => ({
        ...h,
        dispositions: h.dispositions.map((d) => ({ ...d, entityId: 'other' })),
    }), /RECEIPT_REVERSAL_IDENTITY_CHANGED/u, 'accepted a posting of another record type');
    refuses((h) => ({ ...h, target: { ...h.target, recordId: 'other' } }), /RECEIPT_REVERSAL_IDENTITY_CHANGED/u, 'accepted another record');
    refuses((h) => ({ ...h, target: { ...h.target, companyId: 'other' } }), /RECEIPT_REVERSAL_IDENTITY_CHANGED/u, 'accepted another company');
    refuses(withSettlement(2, { movementId: 'm-3' }), /RECEIPT_REVERSAL_ENTITLEMENT_UNAVAILABLE/u, 'accepted an unknown receipt movement');
    refuses((h) => ({
        ...h,
        entitlements: [
            ...h.entitlements,
            { ...h.entitlements[0], movementId: 'm-9', receiptLineNumber: 6 },
        ],
    }), /RECEIPT_REVERSAL_ENTITLEMENT_UNAVAILABLE/u, 'accepted an unreferenced receipt');
    refuses((h) => ({
        ...h,
        entitlements: h.entitlements.map((e) => ({
            ...e,
            receiptEntryId: 'r-entry-1',
            receiptLineNumber: 2,
        })),
    }), /RECEIPT_REVERSAL_ENTITLEMENT_DUPLICATE/u, 'accepted two movements on one receipt line');
});
(0, node_test_1.default)('offsetting split changes cannot pass as the original terms', () => {
    // Both totals are unchanged; only per-line exactness against the stored
    // history can tell. The plan must carry the stored values, never totals.
    const h = history();
    const swapped = withSettlement(1, {
        clearingMinor: '666',
        lineCostMinor: '666',
    })(withSettlement(0, { clearingMinor: '334', lineCostMinor: '334' })(h));
    const plan = (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(swapped);
    strict_1.default.deepEqual(plan.allocations.map((a) => a.clearingMinor), ['-334', '-666', '-250'], 'the plan repriced a split instead of negating its stored value');
    strict_1.default.notEqual(plan.reversalDigest, (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(h).reversalDigest, 'a different split history produced the same approved plan');
    strict_1.default.throws(() => (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)({
        ...swapped,
        expectedDigest: (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(h).reversalDigest,
    }), /RECEIPT_REVERSAL_PLAN_STALE/u, 'accepted an approval for different splits');
});
(0, node_test_1.default)('a void plan refuses incomplete, mixed, duplicate, stale and repeated history', () => {
    refuses((h) => ({ ...h, settlements: h.settlements.slice(1) }), /RECEIPT_REVERSAL_CLEARING_CHANGED/u, 'accepted a missing split');
    refuses((h) => ({ ...h, settlements: [] }), /RECEIPT_REVERSAL_SETTLEMENTS_INCOMPLETE/u, 'accepted no splits');
    refuses((h) => ({
        ...h,
        settlements: [
            ...h.settlements,
            { ...h.settlements[0], settlementId: 'x' },
        ],
    }), /RECEIPT_REVERSAL_SETTLEMENT_DUPLICATE/u, 'accepted a repeated bill line');
    refuses((h) => ({
        ...h,
        settlements: [
            ...h.settlements,
            { ...h.settlements[0], billLineId: 'y' },
        ],
    }), /RECEIPT_REVERSAL_SETTLEMENT_DUPLICATE/u, 'accepted a repeated settlement');
    refuses(withSettlement(0, { claimId: 'other' }), /RECEIPT_REVERSAL_SETTLEMENTS_MIXED/u, 'accepted a split from another claim');
    refuses(withSettlement(0, { companyId: 'other' }), /RECEIPT_REVERSAL_SETTLEMENTS_MIXED/u, 'accepted a split from another company');
    refuses((h) => ({ ...h, entitlements: [...h.entitlements, h.entitlements[0]] }), /RECEIPT_REVERSAL_ENTITLEMENT_DUPLICATE/u, 'accepted a repeated receipt');
    refuses((h) => ({
        ...h,
        journal: {
            ...h.journal,
            lines: [...h.journal.lines, h.journal.lines[0]],
        },
    }), /RECEIPT_REVERSAL_JOURNAL_MISMATCH/u, 'accepted a repeated journal line');
    refuses((h) => ({ ...h, claims: [] }), /RECEIPT_REVERSAL_ISSUE_REQUIRED/u, 'planned a void without an issue claim');
    refuses((h) => ({ ...h, dispositions: [] }), /RECEIPT_REVERSAL_ISSUE_REQUIRED/u, 'planned a void without an issue posting');
    refuses((h) => ({
        ...h,
        claims: [...h.claims, { ...h.claims[0], claimId: 'twin' }],
    }), /RECEIPT_REVERSAL_ISSUE_REQUIRED/u, 'accepted two issue claims');
    refuses((h) => ({
        ...h,
        dispositions: h.dispositions.map((d) => ({
            ...d,
            entryId: null,
            notPosted: 'zeroTotal',
        })),
    }), /RECEIPT_REVERSAL_POSTING_REQUIRED/u, 'planned a journal void for an unposted issue');
    refuses((h) => ({
        ...h,
        claims: h.claims.map((c) => ({ ...c, originalEntryId: issueEntry })),
    }), /RECEIPT_REVERSAL_IDENTITY_CHANGED/u, 'accepted a void claim as the issue');
    // Already reversed: any void claim, void disposition or undo row.
    refuses((h) => ({
        ...h,
        claims: [
            ...h.claims,
            {
                ...h.claims[0],
                claimId: 'void',
                reasonCode: 'openItem.void',
                grantId: 'g2',
                originalEntryId: issueEntry,
            },
        ],
    }), /RECEIPT_REVERSAL_ALREADY_REVERSED/u, 'planned a second void claim');
    refuses((h) => ({
        ...h,
        dispositions: [
            ...h.dispositions,
            {
                ...h.dispositions[0],
                reasonCode: 'openItem.void',
                grantId: 'g2',
                entryId: 'void-entry',
            },
        ],
    }), /RECEIPT_REVERSAL_ALREADY_REVERSED/u, 'planned a void after a posted void');
    refuses((h) => ({
        ...h,
        settlements: [
            ...h.settlements,
            settlement(9, {
                reversalOf: h.settlements[0].settlementId,
                quantity: '-1.25',
                clearingMinor: '-333',
                lineCostMinor: '-333',
            }),
        ],
    }), /RECEIPT_REVERSAL_ALREADY_REVERSED/u, 'planned a void over an existing undo row');
    const approved = (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(history()).reversalDigest;
    strict_1.default.equal((0, receipt_issue_reversal_js_1.planReceiptIssueReversal)({ ...history(), expectedDigest: approved })
        .reversalDigest, approved);
    refuses((h) => ({
        ...withSettlement(0, { quantity: '1.26' })(h),
        expectedDigest: approved,
    }), /RECEIPT_REVERSAL_PLAN_STALE/u, 'accepted a stale approved plan');
});
