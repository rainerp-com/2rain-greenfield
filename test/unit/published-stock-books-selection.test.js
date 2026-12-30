"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-STOCK-SELECTION-1: a review of an owner's explicit account
 * selections for a published stock operation, judged against the real
 * `previewStockBooksChoices` (run here over a fake client that answers its
 * three reads). Only a review: nothing is defaulted, assigned or written.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const published_stock_books_facts_js_1 = require("../../packages/postgres-provider/src/published-stock-books-facts.js");
const published_stock_books_choices_js_1 = require("../../packages/postgres-provider/src/published-stock-books-choices.js");
const published_stock_books_selection_js_1 = require("../../packages/postgres-provider/src/published-stock-books-selection.js");
const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const SPENT = '00000000-0000-4000-8000-000000000004';
const role = (name) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';
const receipt = {
    operationId: RECEIPT,
    lifecycle: 'active',
    documentPosting: {
        bindingVersion: 'documentStock/v5',
        engine: 'northstar.inventory:capability.posting',
        header: { entity: 'northstar.app:entity.custom_arrivals' },
        lines: { relation: 'northstar.app:relation.custom_arrivals_lines_parent' },
        state: {
            field: 'northstar.app:field.custom_arrivals_state',
            from: 'northstar.app:state.custom_arrivals_ready',
            to: 'northstar.app:state.custom_arrivals_received',
        },
        roles: {
            effectiveAt: 'northstar.app:field.custom_arrivals_received_at',
            quantity: 'northstar.app:field.custom_arrivals_lines_arrived',
            unit: 'northstar.app:field.custom_arrivals_lines_unit',
            item: 'northstar.app:relation.custom_arrivals_lines_product',
            location: 'northstar.app:relation.custom_arrivals_location',
            costObject: 'northstar.app:relation.custom_arrivals_source',
            unitCost: 'northstar.app:field.custom_arrivals_lines_unit_cost',
            currency: 'northstar.app:field.custom_arrivals_currency',
        },
        options: {},
        effect: 'receive',
        costing: 'actual',
    },
};
const candidate = (id, kind, over = {}) => ({
    accountId: id,
    companyId: COMPANY,
    roleId: role(kind),
    accountCode: kind === 'inventory_asset' ? '1200' : '2100',
    label: kind,
    origin: false,
    unbalanced: false,
    live: false,
    ...over,
});
/** The company's stored mapping (unenrolled unless `enrolled`) and its
 * active candidate rows, served to the real preview's own SQL. */
function database(enrolled, candidates, assetActive = true) {
    const asked = [];
    const facts = {
        scoped: true,
        enrolment: enrolled
            ? { assetAccountId: ASSET, clearingAccountId: CLEARING }
            : null,
        cost_account: null,
        routes: [],
        accounts: enrolled
            ? [
                {
                    companyId: COMPANY,
                    accountId: ASSET,
                    kindRoleId: role('inventory_asset'),
                    active: assetActive,
                },
                {
                    companyId: COMPANY,
                    accountId: CLEARING,
                    kindRoleId: role('accrued_liability'),
                    active: true,
                },
            ]
            : [],
        currencies: ['CAD'],
    };
    const client = {
        query: (sql, values) => {
            asked.push({ sql, values });
            if (sql === published_stock_books_facts_js_1.STOCK_BOOKS_FACTS_SQL)
                return Promise.resolve({ rows: [facts] });
            if (sql === published_stock_books_choices_js_1.STOCK_BOOKS_CATALOG_SQL)
                return Promise.resolve({ rows: [{ operations: [receipt] }] });
            if (sql === published_stock_books_choices_js_1.STOCK_BOOKS_CANDIDATES_SQL)
                return Promise.resolve({ rows: candidates });
            return Promise.reject(new Error('unexpected query'));
        },
    };
    return { asked, client };
}
const ask = (selections) => ({
    companyId: COMPANY,
    releaseId: RELEASE,
    operationId: RECEIPT,
    selections,
});
const OPEN = [
    candidate(ASSET, 'inventory_asset'),
    candidate(CLEARING, 'accrued_liability'),
];
(0, node_test_1.default)('explicit eligible selections are valid, and the review only reads', async () => {
    const db = database(false, OPEN);
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(db.client, ask([
        { slot: 'inventoryAsset', accountId: ASSET },
        { slot: 'receiptClearing', accountId: CLEARING },
    ]));
    strict_1.default.ok(review.kind === 'selectionReview', JSON.stringify(review));
    strict_1.default.deepEqual([review.reviewOnly, review.selectionsValid, review.problems], [true, true, []]);
    strict_1.default.deepEqual(review.slots.map((s) => [
        s.slot,
        s.state,
        s.accountId,
        s.selected,
        s.verdict,
    ]), [
        ['inventoryAsset', 'choose', null, ASSET, 'selected'],
        ['receiptClearing', 'choose', null, CLEARING, 'selected'],
    ], 'the review changed a slot or its mapping');
    // The preview's own reads only; a selected ID never reaches the database.
    strict_1.default.deepEqual(db.asked.map((a) => a.sql), [
        published_stock_books_facts_js_1.STOCK_BOOKS_FACTS_SQL,
        published_stock_books_choices_js_1.STOCK_BOOKS_CATALOG_SQL,
        published_stock_books_choices_js_1.STOCK_BOOKS_CANDIDATES_SQL,
    ]);
    strict_1.default.ok(db.asked.every((a) => a.values.every((v) => v !== ASSET && v !== CLEARING)), 'a selection was sent to the database');
    strict_1.default.ok(review.slots.every((s) => s.notChecked.length > 0), 'the enrolment preconditions were dropped');
});
(0, node_test_1.default)('an only candidate is never chosen for the owner', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, OPEN).client, ask([]));
    strict_1.default.ok(review.kind === 'selectionReview');
    strict_1.default.equal(review.selectionsValid, false);
    strict_1.default.deepEqual(review.problems, [
        { kind: 'missingSelection', slot: 'inventoryAsset' },
        { kind: 'missingSelection', slot: 'receiptClearing' },
    ]);
    strict_1.default.ok(review.slots.every((s) => s.selected === null && s.accountId === null));
});
(0, node_test_1.default)('unknown, repeated, wrong-role and conflicting selections are refused', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, OPEN).client, ask([
        { slot: 'costOfSales', accountId: ASSET },
        { slot: 'bank', accountId: ASSET },
        { slot: 'inventoryAsset', accountId: CLEARING },
        { slot: 'inventoryAsset', accountId: ASSET },
        { slot: 'receiptClearing', accountId: CLEARING },
    ]));
    strict_1.default.ok(review.kind === 'selectionReview');
    strict_1.default.equal(review.selectionsValid, false);
    strict_1.default.deepEqual(review.problems, [
        // The receipt needs no cost of sales: that slot is unknown here.
        { kind: 'unknownSlot', slot: 'costOfSales' },
        { kind: 'unknownSlot', slot: 'bank' },
        { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
        {
            kind: 'accountSelectedTwice',
            accountId: CLEARING,
            slots: ['inventoryAsset', 'receiptClearing'],
        },
        // A clearing account is not an inventory asset candidate.
        { kind: 'notCandidate', slot: 'inventoryAsset', accountId: CLEARING },
    ]);
    strict_1.default.deepEqual(review.slots.map((s) => s.verdict), ['refused', 'refused']);
});
(0, node_test_1.default)('a blocked or absent account is refused with its reason', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, [
        candidate(ASSET, 'inventory_asset', { origin: true }),
        candidate(CLEARING, 'accrued_liability'),
    ]).client, ask([
        { slot: 'inventoryAsset', accountId: ASSET },
        { slot: 'receiptClearing', accountId: SPENT },
    ]));
    strict_1.default.ok(review.kind === 'selectionReview');
    strict_1.default.deepEqual(review.problems, [
        {
            kind: 'blockedCandidate',
            slot: 'inventoryAsset',
            accountId: ASSET,
            reasons: ['originAccount'],
        },
        { kind: 'notCandidate', slot: 'receiptClearing', accountId: SPENT },
    ]);
});
(0, node_test_1.default)('an assigned slot is immutable, and with no selection stays fixed', async () => {
    const fixed = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(true, []).client, ask([]));
    strict_1.default.ok(fixed.kind === 'selectionReview');
    strict_1.default.deepEqual([
        fixed.selectionsValid,
        fixed.slots.map((s) => [s.state, s.accountId, s.verdict]),
    ], [
        true,
        [
            ['fixed', ASSET, 'fixed'],
            ['fixed', CLEARING, 'fixed'],
        ],
    ]);
    const replaced = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(true, []).client, ask([{ slot: 'inventoryAsset', accountId: SPENT }]));
    strict_1.default.ok(replaced.kind === 'selectionReview');
    strict_1.default.deepEqual(replaced.problems, [
        { kind: 'slotNotOpen', slot: 'inventoryAsset', state: 'fixed' },
    ]);
    strict_1.default.deepEqual(replaced.slots.map((s) => s.accountId), [ASSET, CLEARING], 'a selection replaced an assignment');
});
(0, node_test_1.default)('an unsupported operation is passed through, never reviewed', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, OPEN).client, {
        ...ask([{ slot: 'inventoryAsset', accountId: ASSET }]),
        operationId: 'northstar.app:operation.not_published',
    });
    strict_1.default.notEqual(review.kind, 'selectionReview');
});
(0, node_test_1.default)('two selections of an open slot must not endorse the first account', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, [...OPEN, candidate(SPENT, 'inventory_asset')]).client, ask([
        { slot: 'inventoryAsset', accountId: ASSET },
        { slot: 'inventoryAsset', accountId: SPENT },
        { slot: 'receiptClearing', accountId: CLEARING },
    ]));
    strict_1.default.ok(review.kind === 'selectionReview');
    strict_1.default.deepEqual(review.problems, [
        { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
    ]);
    strict_1.default.equal(review.selectionsValid, false);
    strict_1.default.equal(review.slots.find((s) => s.slot === 'inventoryAsset')?.verdict, 'refused');
});
(0, node_test_1.default)('an inactive fixed account prevents a valid selection review', async () => {
    const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(true, [], false).client, ask([]));
    strict_1.default.ok(review.kind === 'selectionReview');
    const slot = review.slots.find((s) => s.slot === 'inventoryAsset');
    strict_1.default.ok(slot);
    strict_1.default.deepEqual(slot.problems, ['inactive']);
    strict_1.default.equal(slot.state, 'fixedIncompatible');
    strict_1.default.equal(review.selectionsValid, false);
    strict_1.default.equal(slot.verdict, 'refused');
});
(0, node_test_1.default)('a conflicting account on a repeated slot refuses both slots in either order', async () => {
    for (const ids of [
        [ASSET, CLEARING],
        [CLEARING, ASSET],
    ]) {
        const review = await (0, published_stock_books_selection_js_1.reviewStockBooksSelection)(database(false, OPEN).client, ask([
            ...ids.map((accountId) => ({ slot: 'inventoryAsset', accountId })),
            { slot: 'receiptClearing', accountId: CLEARING },
        ]));
        strict_1.default.ok(review.kind === 'selectionReview');
        strict_1.default.equal(review.selectionsValid, false);
        strict_1.default.deepEqual(review.slots.map((s) => s.verdict), ['refused', 'refused']);
        strict_1.default.equal(review.slots[0].selected, null);
        strict_1.default.deepEqual(review.problems, [
            { kind: 'slotSelectedTwice', slot: 'inventoryAsset' },
            {
                kind: 'accountSelectedTwice',
                accountId: CLEARING,
                slots: ['inventoryAsset', 'receiptClearing'],
            },
            { kind: 'notCandidate', slot: 'inventoryAsset', accountId: CLEARING },
        ]);
    }
});
