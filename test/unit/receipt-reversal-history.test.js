"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const receipt_issue_reversal_js_1 = require("../../packages/postgres-provider/src/receipt-issue-reversal.js");
const receipt_reversal_history_js_1 = require("../../packages/postgres-provider/src/receipt-reversal-history.js");
const id = (n) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const company = id(0xc0);
const record = id(0xb1);
const entity = 'acme.app:entity.bill';
const claimId = id(0xa1);
const grant = id(0xa2);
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
    claimId,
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
const line = (n, over) => ({
    entryId: issueEntry,
    lineNumber: n,
    accountId: clearing,
    roleId: 'northstar.ledger:role.accrued_liability',
    qualifier: null,
    side: 'D',
    amountMinor: '1250',
    dimensionSetId: null,
    currencyCode: 'CAD',
    ...over,
});
// The shape the statement returns: two bill lines split one receipt and a
// third clears another, exactly as the issue stored them.
function stored() {
    return {
        isolation: 'read committed',
        claims: [
            {
                claimId,
                companyId: company,
                entityId: entity,
                recordId: record,
                reasonCode: 'openItem.issue',
                grantId: grant,
                releaseId: id(0xf1),
                originalEntryId: null,
                inputsDigest: 'a'.repeat(64),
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
            line(1, {}),
            line(2, {
                accountId: payable,
                roleId: 'northstar.ledger:role.payable',
                side: 'C',
            }),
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
function fake(result) {
    const calls = [];
    const client = {
        query: async (sql, values) => {
            calls.push({ sql, values });
            return { rows: result, rowCount: result.length };
        },
    };
    return { client, calls };
}
function refuses(edit, code, message) {
    const row = stored();
    edit(row);
    strict_1.default.throws(() => (0, receipt_reversal_history_js_1.readReversalHistory)(target, [row]), code, message);
}
(0, node_test_1.default)('the stored history feeds the planner with exactly the scoped rows', async () => {
    const { client, calls } = fake([stored()]);
    const plan = await (0, receipt_reversal_history_js_1.planStoredReceiptReversal)(client, target);
    strict_1.default.equal(calls.length, 1, 'the history took more than one snapshot');
    strict_1.default.equal(calls[0].sql, receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL);
    strict_1.default.deepEqual(calls[0].values, [company, entity, record]);
    const history = (0, receipt_reversal_history_js_1.readReversalHistory)(target, [stored()]);
    strict_1.default.equal(plan.reversalDigest, (0, receipt_issue_reversal_js_1.planReceiptIssueReversal)(history).reversalDigest);
    strict_1.default.equal(plan.issueEntryId, issueEntry);
    strict_1.default.equal(plan.netCostMinor, '1250');
    strict_1.default.deepEqual(plan.allocations.map((a) => [
        a.reversalOf,
        a.quantity,
        a.clearingMinor,
        a.receiptLineNumber,
    ]), [
        [id(0x501), '-1.25', '-333', 2],
        [id(0x502), '-2.5', '-667', 2],
        [id(0x503), '-0.000000000000000001', '-250', 4],
    ], 'the stored splits did not reach the plan exactly');
    strict_1.default.deepEqual(plan.legs.map((l) => [l.originalLine, l.accountId, l.side, l.amountMinor]), [
        [1, clearing, 'C', '1250'],
        [2, payable, 'D', '1250'],
    ], 'the stored journal did not reach the plan exactly');
    // The planner, not the reader, still refuses stored rows that disagree.
    const varied = stored();
    varied.settlements[0].priceVarianceMinor = '1';
    varied.settlements[0].lineCostMinor = '334';
    await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(fake([varied]).client, target), /RECEIPT_REVERSAL_EXACT_REQUIRED/u);
    const approved = plan.reversalDigest;
    await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(fake([stored()]).client, target, 'b'.repeat(64)), /RECEIPT_REVERSAL_PLAN_STALE/u, 'ignored the approved digest');
    strict_1.default.equal((await (0, receipt_reversal_history_js_1.planStoredReceiptReversal)(fake([stored()]).client, target, approved))
        .reversalDigest, approved);
});
(0, node_test_1.default)('the statement returns exactly the columns and keys the reader parses', () => {
    const sql = receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL;
    const select = sql.slice(sql.lastIndexOf('\nSELECT '));
    const aliases = [...select.matchAll(/ AS (\w+)(?:,|$)/gu)].map((m) => m[1]);
    const row = stored();
    strict_1.default.deepEqual(aliases.sort(), Object.keys(row).sort(), 'a column the reader needs is not selected');
    const objects = [
        ...select.matchAll(/jsonb_build_object\(([\s\S]*?)\)\s+ORDER BY[\s\S]*?AS (\w+)/gu),
    ];
    strict_1.default.equal(objects.length, 6, 'a row set is not built as one object per stored row');
    for (const [, body, column] of objects) {
        const keys = [...body.matchAll(/'(\w+)',/gu)].map((m) => m[1]);
        const sample = row[column][0];
        strict_1.default.deepEqual(keys.sort(), Object.keys(sample).sort(), `the ${column} keys differ from the reader`);
    }
});
(0, node_test_1.default)('every table in the history read is scoped to the trusted tenant, environment and company', () => {
    const sql = receipt_reversal_history_js_1.RECEIPT_REVERSAL_HISTORY_SQL;
    const reads = [...sql.matchAll(/FROM platform\.(\w+) (\w+)/gu)].map((m) => [
        m[1],
        m[2],
    ]);
    strict_1.default.deepEqual(reads.map(([table]) => table).sort(), [
        'bill_clearing_claims',
        'bill_clearing_settlements',
        'bill_clearing_settlements',
        'ledger_entries',
        'ledger_entries',
        'ledger_lines',
        'open_item_post_dispositions',
        'stock_clearing_entitlements',
    ], 'the history read a different set of tables');
    for (const [table, alias] of reads)
        strict_1.default.ok(sql.includes(`(${alias}.tenant_id,${alias}.environment_id,${alias}.company_id)=(ctx.t,ctx.e,$1::uuid)`), `an unscoped read of ${table}`);
    strict_1.default.match(sql, /north_star_internal\.trusted_tenant_id\(\) AS t/u);
    strict_1.default.match(sql, /north_star_internal\.trusted_environment_id\(\) AS e/u);
    strict_1.default.doesNotMatch(sql, /\bJOIN\b/iu, 'a join can silently drop history rows');
    strict_1.default.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|GRANT|FOR UPDATE|FOR SHARE)\b/iu);
    strict_1.default.match(sql, /s\.reversal_of IN \(/u, 'an undo row under another claim was not read');
    strict_1.default.match(sql, /\(v\.source_type_id,v\.record_id,v\.reason_code\)=\(\$2::text,\$3::uuid,'openItem\.void'\)/u, 'a posted void journal was not read');
    strict_1.default.match(sql, /trim_scale\(s\.quantity\)::text/u);
    strict_1.default.match(sql, /SELECT current_setting\('transaction_isolation'\) AS isolation,/u, 'the isolation level was not read from the session');
    // The claim and disposition are identified by the record, never by a guess.
    for (const alias of ['c', 'd'])
        strict_1.default.ok(sql.includes(`(${alias}.entity_id,${alias}.record_id)=($2::text,$3::uuid)`), `the ${alias} read is not bound to the bill`);
});
(0, node_test_1.default)('the history read refuses previous voids, missing and ambiguous identities and defaults', async () => {
    for (const level of ['repeatable read', 'serializable', undefined])
        refuses((r) => void (r.isolation = level), /HISTORY_FRESH_READ_REQUIRED/u, 'read history from a snapshot older than the lock');
    refuses((r) => void (r.voided = 1), /HISTORY_ALREADY_REVERSED/u, 'planned over a posted void journal');
    refuses((r) => r.claims.push({
        ...r.claims[0],
        claimId: id(0xa9),
        reasonCode: 'openItem.void',
        originalEntryId: issueEntry,
    }), /HISTORY_ALREADY_REVERSED/u, 'planned over a void claim');
    refuses((r) => r.dispositions.push({
        ...r.dispositions[0],
        reasonCode: 'openItem.void',
        grantId: id(0xa8),
    }), /HISTORY_ALREADY_REVERSED/u, 'planned over a void disposition');
    refuses((r) => r.settlements.push(settlement(9, {
        claimId: id(0xa9),
        reversalOf: id(0x501),
        quantity: '-1.25',
        clearingMinor: '-333',
        lineCostMinor: '-333',
    })), /HISTORY_ALREADY_REVERSED/u, 'planned over an undo row under another claim');
    refuses((r) => (r.claims = []), /HISTORY_ISSUE_MISSING/u, 'planned without an issue claim');
    refuses((r) => (r.dispositions = []), /HISTORY_ISSUE_MISSING/u, 'planned without a disposition');
    refuses((r) => r.claims.push({ ...r.claims[0], claimId: id(0xa7) }), /HISTORY_AMBIGUOUS/u, 'chose between two issue claims');
    refuses((r) => (r.entries = []), /HISTORY_POSTING_MISSING/u, 'planned without the issue journal');
    refuses((r) => r.entries.push({ ...r.entries[0], entryId: id(0xe2) }), /HISTORY_AMBIGUOUS/u, 'chose between two journals');
    refuses((r) => (r.lines = []), /HISTORY_POSTING_MISSING/u, 'planned without journal lines');
    refuses((r) => (r.lines[1].entryId = id(0xe2)), /HISTORY_AMBIGUOUS/u, 'mixed lines of another journal');
    refuses((r) => (r.lines[1].currencyCode = 'USD'), /HISTORY_AMBIGUOUS/u, 'mixed a line in another currency');
    refuses((r) => (r.settlements = []), /HISTORY_SETTLEMENTS_MISSING/u, 'planned without settlements');
    refuses((r) => r.entitlements.pop(), /HISTORY_ENTITLEMENT_MISSING/u, 'lost a receipt entitlement');
    refuses((r) => r.entitlements.push({ ...r.entitlements[0], movementId: id(0x699) }), /HISTORY_ENTITLEMENT_MISSING/u, 'accepted an unreferenced receipt entitlement');
    refuses((r) => (r.entitlements[1] = { ...r.entitlements[0] }), /HISTORY_ENTITLEMENT_MISSING/u, 'accepted a repeated receipt entitlement');
    // No defaults: absent, empty or mistyped columns refuse.
    refuses((r) => delete r.settlements[0].reversalOf, /HISTORY_INVALID/u, 'defaulted an absent reversal_of');
    refuses((r) => delete r.dispositions[0].notPosted, /HISTORY_INVALID/u, 'defaulted an absent not_posted');
    refuses((r) => (r.lines[0].amountMinor = 1250), /HISTORY_INVALID/u, 'coerced a numeric amount');
    refuses((r) => (r.settlements[0].quantity = ''), /HISTORY_INVALID/u, 'accepted an empty quantity');
    refuses((r) => (r.entries[0].ruleVersion = '1'), /HISTORY_INVALID/u, 'coerced a text rule version');
    refuses((r) => (r.lines[0].side = 'X'), /HISTORY_INVALID/u, 'accepted an unknown side');
    refuses((r) => (r.claims = null), /HISTORY_INVALID/u, 'accepted a missing claim set');
    strict_1.default.throws(() => (0, receipt_reversal_history_js_1.readReversalHistory)(target, []), /HISTORY_INVALID/u);
    strict_1.default.throws(() => (0, receipt_reversal_history_js_1.readReversalHistory)(target, [stored(), stored()]), /HISTORY_INVALID/u);
    const { client, calls } = fake([stored()]);
    await strict_1.default.rejects((0, receipt_reversal_history_js_1.planStoredReceiptReversal)(client, { ...target, recordId: 'not-a-uuid' }), /HISTORY_INVALID/u, 'queried with an invalid identity');
    strict_1.default.equal(calls.length, 0, 'queried with an invalid identity');
});
