"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const receipt_issue_review_js_1 = require("../../packages/postgres-provider/src/receipt-issue-review.js");
const stored_charge_preview_js_1 = require("../../packages/postgres-provider/src/stored-charge-preview.js");
const staff_charge_sources_js_1 = require("../../packages/postgres-provider/src/staff-charge-sources.js");
const charge_base_distribution_js_1 = require("../../packages/postgres-provider/src/charge-base-distribution.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const source = {
    deliveryLineId: 'delivery-1',
    orderLineId: 'order-1',
    movementId: 'movement-1',
    currency: 'CAD',
    unit: 'each',
    entitlement: { quantity: '3', amountMinor: 10000n },
    settlements: [],
};
const order = {
    lineId: 'order-1',
    currency: 'CAD',
    unit: 'each',
    unitPrice: '36',
};
const delivery = { lineId: 'delivery-1', currency: 'CAD', unitCost: '33.333' };
function line(lineId) {
    return {
        lineId,
        unit: 'each',
        quantity: '1',
        unitPrice: '33.333',
        amountMinor: 3333n,
        order,
        delivery,
    };
}
const input = {
    matchId: 'northstar.app:match.custom_document',
    version: 1,
    currency: 'CAD',
    moneyScale: 2,
    priceBasis: 'deliveryCostElseOrder',
    deliveryDeclared: true,
    twoWayClasses: [],
    tolerance: {
        revision: 1,
        pricePercent: '0',
        lineAbsoluteMinor: 0n,
        documentAbsoluteMinor: 0n,
        absoluteCurrency: 'CAD',
        holdFavourable: true,
    },
    lines: [line('a')],
};
function evaluate(lines = input.lines, movement = source) {
    const result = (0, index_js_1.matchClearingVariance)({ ...input, lines }, [movement]);
    strict_1.default.ok(result.ok, result.ok ? '' : result.message);
    return result;
}
function refuse(sources, lines = input.lines) {
    const result = (0, index_js_1.matchClearingVariance)({ ...input, lines }, sources);
    strict_1.default.ok(!result.ok);
    return result.code;
}
(0, node_test_1.default)('clearing: five units at CAD 4 match one posted movement', () => {
    const result = evaluate([
        {
            ...line('a'),
            quantity: '5',
            unitPrice: '4',
            amountMinor: 2000n,
            delivery: { ...delivery, unitCost: '4' },
        },
    ], { ...source, entitlement: { quantity: '5', amountMinor: 2000n } });
    strict_1.default.equal(result.outcome, 'within');
    strict_1.default.equal(result.lines[0].clearingMovementId, 'movement-1');
    strict_1.default.equal(result.expectedTotalMinor, 2000n);
    strict_1.default.equal(result.totalVarianceMinor, 0n);
});
(0, node_test_1.default)('clearing: remaining cents follow line IDs regardless of input order', () => {
    const result = evaluate([line('b'), line('c'), line('a')]);
    strict_1.default.deepEqual(result.lines.map((l) => [l.lineId, l.expectedMinor]), [
        ['a', 3333n],
        ['b', 3334n],
        ['c', 3333n],
    ]);
    strict_1.default.equal(result.expectedTotalMinor, 10000n);
    strict_1.default.equal(result.totalVarianceMinor, -1n);
    strict_1.default.deepEqual(evaluate([line('a'), line('b'), line('c')]), result);
});
(0, node_test_1.default)('clearing: absolute limits use relief while percentage uses frozen cost', () => {
    const result = evaluate([line('a'), line('b')]);
    strict_1.default.equal(result.outcome, 'held');
    strict_1.default.deepEqual(result.lines[1].held, ['lineAbsolute']);
    strict_1.default.deepEqual(result.documentHeld, ['documentAbsolute']);
    // A price change below one cent leaves the rounded amount unchanged.
    const repriced = evaluate([{ ...line('a'), unitPrice: '33.334' }]);
    strict_1.default.equal(repriced.totalVarianceMinor, 0n);
    strict_1.default.deepEqual(repriced.lines[0].held, ['pricePercent']);
});
(0, node_test_1.default)('clearing: a void restores the stored share', () => {
    const first = { quantity: '1', clearingMinor: 3333n, live: true };
    const second = { quantity: '1', clearingMinor: 3334n, live: true };
    const remaining = (live) => evaluate(input.lines, {
        ...source,
        settlements: [first, { ...second, live }],
    });
    strict_1.default.equal(remaining(true).expectedTotalMinor, 3333n);
    strict_1.default.equal(remaining(false).expectedTotalMinor, 3334n);
});
(0, node_test_1.default)('clearing: the digest binds each source identity', () => {
    const original = evaluate().varianceDigest;
    strict_1.default.notEqual(evaluate(input.lines, { ...source, movementId: 'movement-2' })
        .varianceDigest, original);
    strict_1.default.notEqual(evaluate([{ ...line('a'), delivery: { ...delivery, lineId: 'delivery-2' } }], { ...source, deliveryLineId: 'delivery-2' }).varianceDigest, original);
    strict_1.default.notEqual(evaluate([{ ...line('a'), order: { ...order, lineId: 'order-2' } }], {
        ...source,
        orderLineId: 'order-2',
    }).varianceDigest, original);
});
(0, node_test_1.default)('clearing: delivery and order must identify the same source', () => {
    strict_1.default.equal(refuse([]), 'MATCH_SOURCE_REQUIRED');
    strict_1.default.equal(refuse([{ ...source, deliveryLineId: 'delivery-2' }]), 'MATCH_SOURCE_REQUIRED');
    strict_1.default.equal(refuse([{ ...source, orderLineId: 'order-2' }]), 'MATCH_SOURCE_REQUIRED');
});
(0, node_test_1.default)('clearing: unit and currency must match the movement', () => {
    strict_1.default.equal(refuse([{ ...source, unit: 'case' }]), 'MATCH_UNIT_MISMATCH');
    strict_1.default.equal(refuse([{ ...source, currency: 'USD' }]), 'MATCH_CURRENCY_MISMATCH');
});
(0, node_test_1.default)('clearing: combined quantities cannot overdraw an open movement', () => {
    const partial = {
        ...source,
        settlements: [{ quantity: '2', clearingMinor: 6667n, live: true }],
    };
    strict_1.default.equal(refuse([partial], [line('a'), line('b')]), 'MATCH_QUANTITY_OVER_CAP');
    strict_1.default.equal(refuse([partial], [{ ...line('a'), quantity: '2', amountMinor: 6667n }]), 'MATCH_QUANTITY_OVER_CAP');
});
(0, node_test_1.default)('clearing: reject ambiguous movement and delivery identities', () => {
    strict_1.default.equal(refuse([source, { ...source, deliveryLineId: 'other' }]), 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refuse([source, { ...source, movementId: 'other' }]), 'MATCH_INPUT_INVALID');
    for (const field of ['orderLineId', 'deliveryLineId', 'movementId'])
        strict_1.default.equal(refuse([{ ...source, [field]: '' }]), 'MATCH_INPUT_INVALID');
});
(0, node_test_1.default)('clearing: reject invalid balances and zero quantities before splitting', () => {
    strict_1.default.equal(refuse([
        {
            ...source,
            settlements: [{ quantity: '3', clearingMinor: 1n, live: true }],
        },
    ]), 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refuse([source], [{ ...line('a'), quantity: '0', amountMinor: 0n }]), 'MATCH_INPUT_INVALID');
    strict_1.default.equal(refuse([source], [{ ...line('a'), remainingQuantity: '0' }]), 'MATCH_QUANTITY_OVER_CAP');
});
(0, node_test_1.default)('clearing: a revision of zero permits only the unedited company setting', () => {
    const defaults = {
        ...input.tolerance,
        revision: 0,
        lineAbsoluteMinor: null,
        documentAbsoluteMinor: null,
        absoluteCurrency: null,
    };
    const check = (tolerance) => (0, index_js_1.matchClearingVariance)({ ...input, tolerance }, [source]);
    const result = check(defaults);
    strict_1.default.ok(result.ok);
    const edited = check({ ...defaults, revision: 1 });
    strict_1.default.ok(edited.ok);
    strict_1.default.notEqual(result.varianceDigest, edited.varianceDigest);
    for (const change of [
        { pricePercent: null },
        { holdFavourable: false },
        { lineAbsoluteMinor: 1n },
        { documentAbsoluteMinor: 1n },
        { absoluteCurrency: 'CAD' },
        { revision: -1 },
    ]) {
        const invalid = check({ ...defaults, ...change });
        strict_1.default.ok(!invalid.ok);
        strict_1.default.equal(invalid.code, 'MATCH_INPUT_INVALID');
    }
});
(0, node_test_1.default)('clearing: order-only charges stay separate from posted deliveries', () => {
    const service = {
        ...line('s'),
        lineClass: 'service',
        delivery: null,
        unitPrice: '36',
        amountMinor: 3600n,
    };
    const mixed = {
        ...input,
        twoWayClasses: ['service'],
        lines: [service, line('a')],
    };
    const result = (0, index_js_1.matchClearingVariance)(mixed, [source]);
    strict_1.default.ok(result.ok);
    strict_1.default.equal(result.lines[1].clearingMovementId, undefined);
    strict_1.default.equal(result.expectedTotalMinor, 6933n);
    strict_1.default.equal((0, index_js_1.matchClearingVariance)({ ...mixed, lines: [{ ...service, delivery }] }, [
        source,
    ]).ok, false);
    strict_1.default.equal((0, index_js_1.matchClearingVariance)({ ...input, deliveryDeclared: false }, [source]).ok, false);
});
(0, node_test_1.default)('clearing: the last fraction may draw zero money and close the quantity', () => {
    const open = {
        ...source,
        entitlement: { quantity: '10', amountMinor: 500n },
        settlements: [{ quantity: '9.99', clearingMinor: 500n, live: true }],
    };
    const result = evaluate([
        {
            ...line('a'),
            quantity: '0.01',
            unitPrice: '0.5',
            amountMinor: 1n,
            delivery: { ...delivery, unitCost: '0.5' },
        },
    ], open);
    strict_1.default.equal(result.expectedTotalMinor, 0n);
    strict_1.default.equal(result.totalVarianceMinor, 1n);
    strict_1.default.deepEqual(result.lines[0].held, ['lineAbsolute']);
});
(0, node_test_1.default)('clearing: the running balance is separate for each movement', () => {
    const second = {
        ...source,
        movementId: 'm2',
        deliveryLineId: 'd2',
        entitlement: { quantity: '1', amountMinor: 3332n },
    };
    const result = (0, index_js_1.matchClearingVariance)({
        ...input,
        lines: [
            line('a'),
            { ...line('b'), delivery: { ...delivery, lineId: 'd2' } },
            line('c'),
        ],
    }, [second, source]);
    strict_1.default.ok(result.ok);
    strict_1.default.deepEqual(result.lines.map((l) => [l.expectedMinor, l.clearingMovementId]), [
        [3333n, 'movement-1'],
        [3332n, 'm2'],
        [3334n, 'movement-1'],
    ]);
    strict_1.default.deepEqual(result.documentHeld, ['documentAbsolute']);
});
(0, node_test_1.default)('base distribution follows original receipt credits and nets only the price difference', () => {
    const first = {
        movementId: source.movementId,
        clearingAccountId: 'original',
        entryId: 'first',
        lineNumber: 2,
    };
    const second = {
        ...first,
        movementId: 'm2',
        entryId: 'next',
        lineNumber: 4,
        clearingAccountId: 'another',
    };
    const other = {
        ...source,
        movementId: second.movementId,
        deliveryLineId: 'd2',
        entitlement: { quantity: '1', amountMinor: 3332n },
    };
    const match = (0, index_js_1.matchClearingVariance)({
        ...input,
        lines: [
            line('c'),
            { ...line('b'), delivery: { ...delivery, lineId: 'd2' } },
            line('a'),
        ],
    }, [other, source]);
    strict_1.default.ok(match.ok);
    strict_1.default.equal(match.outcome, 'held');
    const result = (0, charge_base_distribution_js_1.chargeBaseDistribution)(match, [second, first]);
    strict_1.default.deepEqual(result.shares, [
        { ...first, lineId: 'a', clearingMinor: 3333n, priceVarianceMinor: 0n },
        { ...second, lineId: 'b', clearingMinor: 3332n, priceVarianceMinor: 1n },
        { ...first, lineId: 'c', clearingMinor: 3334n, priceVarianceMinor: -1n },
    ], 'base shares lost original credits or residual cents');
    strict_1.default.deepEqual(result.clearingDebits, [
        { accountId: 'original', amountMinor: 6667n },
        { accountId: 'another', amountMinor: 3332n },
    ], 'clearing debits mixed accounts or dropped a share');
    strict_1.default.equal(result.priceVariance, null, 'zero net difference kept a variance leg');
    strict_1.default.equal(result.baseMinor, 9999n);
    const same = (0, charge_base_distribution_js_1.chargeBaseDistribution)(match, [
        first,
        { ...second, clearingAccountId: 'original' },
    ]);
    strict_1.default.deepEqual(same.clearingDebits, [{ accountId: 'original', amountMinor: 9999n }], 'different movements on one account stayed separate');
    strict_1.default.throws(() => (0, charge_base_distribution_js_1.chargeBaseDistribution)(match, [first]), /MATCH_DELIVERY_UNAVAILABLE/u, 'missing original credit silently dropped a line');
    const lower = (0, charge_base_distribution_js_1.chargeBaseDistribution)(evaluate([line('a'), line('b'), line('c')]), [first]);
    strict_1.default.deepEqual(lower.priceVariance, { side: 'C', amountMinor: 1n }, 'favourable variance lost the credit or its magnitude');
    strict_1.default.equal(lower.baseMinor, 9999n, 'base replaced by receipt cost');
    const higher = (0, charge_base_distribution_js_1.chargeBaseDistribution)(evaluate([line('a')], {
        ...source,
        entitlement: { quantity: '3', amountMinor: 1n },
    }), [first]);
    strict_1.default.deepEqual(higher.clearingDebits, [], 'zero relief created a clearing debit');
    strict_1.default.deepEqual(higher.priceVariance, { side: 'D', amountMinor: 3333n }, 'positive difference failed to debit variance');
    strict_1.default.equal(higher.baseMinor, 3333n);
});
(0, node_test_1.default)('charge amount warnings use only the amount visible in both reads', () => {
    const shown = { values: { amount: '25' } };
    const withheld = { ...shown, withheldFieldIds: ['amount'] };
    strict_1.default.deepEqual((0, staff_charge_sources_js_1.visibleChargeAmount)('amount', shown, shown), {
        amount: '25',
    });
    strict_1.default.deepEqual((0, staff_charge_sources_js_1.visibleChargeAmount)('amount', shown, withheld), {}, 'used a withheld selection amount');
    strict_1.default.deepEqual((0, staff_charge_sources_js_1.visibleChargeAmount)('amount', withheld, shown), {}, 'used a withheld record amount');
    strict_1.default.deepEqual((0, staff_charge_sources_js_1.visibleChargeAmount)('amount', shown, { values: { amount: '20' } }), {}, 'used inconsistent amounts');
    strict_1.default.deepEqual((0, staff_charge_sources_js_1.visibleChargeAmount)('amount', shown, { values: {} }), {}, 'used an absent selection amount');
});
(0, node_test_1.default)('a locked receipt comparison identifies the draft, release, source records and original credits', () => {
    const row = {
        recordId: 'bill',
        entityId: 'entity',
        revision: 1,
        values: { supplier: 'party' },
    };
    const credit = {
        movement_id: 'm1',
        clearing_account_id: 'clearing',
        units: '5',
        cents: '2000',
    };
    const share = {
        lineId: 'line',
        movementId: 'm1',
        entryId: 'journal',
        lineNumber: 2,
        clearingAccountId: 'clearing',
        clearingMinor: 500n,
        priceVarianceMinor: -1n,
    };
    const base = {
        tenant: 'tenant',
        environment: 'test',
        companyId: 'company',
        releaseId: 'release',
        pointerId: 'pointer',
        fence: 1,
        charge: row,
        lines: [{ ...row, recordId: 'line' }],
        orders: [{ ...row, recordId: 'order' }],
        orderLines: [{ ...row, recordId: 'origin' }],
        receipts: [{ ...row, recordId: 'delivered' }],
        varianceDigest: 'variance',
        outcome: 'held',
        currency: 'CAD',
        minorScale: 2,
        credits: [credit, { ...credit, movement_id: 'm2' }],
        shares: [share, { ...share, lineId: 'next', movementId: 'm2' }],
    };
    const digest = (0, stored_charge_preview_js_1.receiptComparisonDigest)(base);
    const changed = (delta) => (0, stored_charge_preview_js_1.receiptComparisonDigest)({ ...base, ...delta });
    strict_1.default.match(digest, /^[0-9a-f]{64}$/u);
    strict_1.default.equal(digest, changed({ credits: [...base.credits].reverse() }), 'lock order changed the comparison');
    for (const key of [
        'tenant',
        'environment',
        'companyId',
        'releaseId',
        'pointerId',
        'varianceDigest',
        'currency',
    ])
        strict_1.default.notEqual(digest, changed({ [key]: 'other' }), 'ignored ' + key);
    for (const key of ['fence', 'minorScale'])
        strict_1.default.notEqual(digest, changed({ [key]: 3 }), 'ignored ' + key);
    strict_1.default.notEqual(digest, changed({ outcome: 'within' }), 'ignored a hold');
    strict_1.default.notEqual(digest, changed({ charge: { ...row, values: { supplier: 'else' } } }), 'ignored the supplier');
    for (const key of ['lines', 'orders', 'orderLines', 'receipts'])
        strict_1.default.notEqual(digest, changed({ [key]: [{ ...base[key][0], revision: 2 }] }), 'ignored ' + key);
    for (const key of [
        'movement_id',
        'clearing_account_id',
        'units',
        'cents',
    ])
        strict_1.default.notEqual(digest, changed({ credits: [{ ...credit, [key]: 'other' }, base.credits[1]] }), 'ignored balance ' + key);
    for (const [key, value] of Object.entries({
        lineId: 'b',
        movementId: 'm3',
        entryId: 'other',
        lineNumber: 4,
        clearingAccountId: 'different',
        clearingMinor: 501n,
        priceVarianceMinor: 0n,
    }))
        strict_1.default.notEqual(digest, changed({ shares: [{ ...share, [key]: value }, base.shares[1]] }), 'ignored share ' + key);
});
(0, node_test_1.default)('receipt issue reviews require exact unheld lines and matching book facts', () => {
    const row = {
        ...line('a'),
        unitPrice: '4',
        amountMinor: 400n,
        delivery: { ...delivery, unitCost: '4' },
    };
    const result = evaluate([row, { ...row, lineId: 'b' }], {
        ...source,
        entitlement: { quantity: '2', amountMinor: 800n },
    });
    strict_1.default.equal(result.outcome, 'within');
    const checked = {
        ...result,
        comparisonDigest: 'comparison',
        issueOperationId: 'issue',
        supplierId: 'supplier',
        baseDistribution: {
            ...(0, charge_base_distribution_js_1.chargeBaseDistribution)(result, [
                {
                    movementId: source.movementId,
                    entryId: 'entry',
                    lineNumber: 2,
                    clearingAccountId: 'original',
                },
            ]),
            currency: 'CAD',
            minorScale: 2,
        },
        sourceLines: ['a', 'b'].map((lineId) => ({
            lineId,
            revision: 1,
            productId: lineId,
            orderLineId: 'order',
            receiptLineId: 'receipt',
        })),
    };
    const first = { id: 'a', item: 'a', receipt: 'receipt', amount: '400' };
    const second = { ...first, id: 'b', item: 'b' };
    const facts = [second, first];
    strict_1.default.deepEqual((0, receipt_issue_review_js_1.receiptIssueLines)(checked, facts).map((x) => [
        x.lineId,
        x.originalEntryId,
        x.amountMinor,
    ]), [
        ['a', 'entry', '400'],
        ['b', 'entry', '400'],
    ]);
    for (const delta of [
        { outcome: 'held' },
        { documentHeld: ['documentAbsolute'] },
    ])
        strict_1.default.throws(() => (0, receipt_issue_review_js_1.receiptIssueLines)({ ...checked, ...delta }, facts), /RECEIPT_ISSUE_HELD/u, 'accepted a held comparison');
    for (const rows of [
        [second],
        [...facts, first],
        [first, first],
        [second, { ...first, item: 'other' }],
        [second, { ...first, receipt: 'other' }],
        [second, { ...first, amount: '401' }],
    ])
        strict_1.default.throws(() => (0, receipt_issue_review_js_1.receiptIssueLines)(checked, rows), /RECEIPT_ISSUE_LINES_CHANGED/u, 'accepted inconsistent posting facts');
    const swapped = checked.baseDistribution.shares.map((s) => ({
        ...s,
        movementId: 'other',
    }));
    strict_1.default.throws(() => (0, receipt_issue_review_js_1.receiptIssueLines)({
        ...checked,
        baseDistribution: { ...checked.baseDistribution, shares: swapped },
    }, facts), /RECEIPT_ISSUE_LINES_CHANGED/u, 'accepted a different movement');
    const offsets = result.lines.map((l, i) => ({
        ...l,
        varianceMinor: i ? 1n : -1n,
        chargedMinor: i ? 401n : 399n,
    }));
    strict_1.default.throws(() => (0, receipt_issue_review_js_1.receiptIssueLines)({ ...checked, lines: offsets }, [
        { ...first, amount: '399' },
        { ...second, amount: '401' },
    ]), /RECEIPT_ISSUE_EXACT_REQUIRED/u, 'netted opposing price differences');
    strict_1.default.throws(() => (0, receipt_issue_review_js_1.receiptIssueLines)({ ...checked, expectedTotalMinor: 799n }, facts), /RECEIPT_ISSUE_UNBALANCED/u, 'accepted an unbalanced review');
});
(0, node_test_1.default)('SQL and comparison must identify every cleared bill line exactly once', () => {
    const a = {
        lineId: 'a',
        movementId: 'm',
        quantity: '2',
        amountMinor: '800',
        clearingAccountId: 'original',
        originalEntryId: 'receipt',
        originalLine: 2,
    };
    const b = { ...a, lineId: 'b', quantity: '3', amountMinor: '1200' };
    const lines = [a, b];
    (0, receipt_issue_review_js_1.verifyDraftSplits)(lines, [b, a]);
    for (const bad of [
        [],
        [a],
        [b, b],
        [a, a, b],
        [a, b, { ...b, lineId: 'c' }],
    ]) {
        strict_1.default.throws(() => (0, receipt_issue_review_js_1.verifyDraftSplits)(lines, bad), /RECEIPT_ISSUE_SPLITS_CHANGED/u, 'accepted a different line set');
    }
    for (const bad of [[], [a, a]]) {
        strict_1.default.throws(() => (0, receipt_issue_review_js_1.verifyDraftSplits)(bad, bad.slice(0, 1)), /RECEIPT_ISSUE_SPLITS_CHANGED/u, 'accepted an invalid comparison');
    }
    for (const [key, value] of Object.entries({
        movementId: 'other',
        quantity: '1',
        amountMinor: '801',
        clearingAccountId: 'other',
        originalEntryId: 'other',
        originalLine: 4,
    }))
        strict_1.default.throws(() => (0, receipt_issue_review_js_1.verifyDraftSplits)(lines, [{ ...a, [key]: value }, b]), /RECEIPT_ISSUE_SPLITS_CHANGED/u, 'accepted changed split ' + key);
    strict_1.default.throws(() => (0, receipt_issue_review_js_1.verifyDraftSplits)(lines, [
        { ...b, lineId: 'a' },
        { ...a, lineId: 'b' },
    ]), /RECEIPT_ISSUE_SPLITS_CHANGED/u, 'accepted swapped allocations');
});
