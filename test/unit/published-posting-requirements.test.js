"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-BOOKS-SETUP-1: the owner's account setup planner reads the roles
 * of an owner-built receipt and issue from their published bindings and
 * compares them with company mapping facts for the same release. Read-only;
 * test/evidence/BUILDER-BOOKS-SETUP-1.expected-red.json names the control
 * that turns each claim red.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const published_posting_requirements_js_1 = require("../../packages/customization/src/published-posting-requirements.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const COMPANY = '00000000-0000-4000-8000-0000000000c1';
const OTHER = '00000000-0000-4000-8000-0000000000c2';
const RELEASE = '00000000-0000-4000-8000-0000000000a1';
const OLDER = '00000000-0000-4000-8000-0000000000a0';
const ASSET = '00000000-0000-4000-8000-000000000001';
const CLEARING = '00000000-0000-4000-8000-000000000002';
const COST = '00000000-0000-4000-8000-000000000003';
const role = (name) => 'northstar.ledger:role.' + name;
const RECEIPT = 'northstar.app:operation.custom_arrivals_action_receive_stock';
const ISSUE = (0, index_js_3.deriveLineStockIds)('northstar.app:entity.custom_repair_order_lines').issueOperationId;
const RETURN = (0, index_js_3.deriveLineStockIds)('northstar.app:entity.custom_repair_order_lines').returnOperationId;
function patch(input) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
}
/** An owner's priced receipt and a moving-average issue, compiled as published. */
let built;
function ownerCatalog() {
    built ??= (async () => {
        const authored = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
        const location = 'northstar.app:entity.location';
        const reference = { target: 'northstar.app:entity.item', label: 'Product' };
        const source = patch((0, index_js_1.draftLinkedDocument)(authored, location, 'Source requests', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Requested',
            reference,
            columns: [{ label: 'Unit', format: 'shortCode' }],
            stock: 'supply',
        }));
        strict_1.default.ok(source.kind === 'changeSet');
        const plan = source.patches.at(-1);
        strict_1.default.ok(plan?.kind === 'declareItemFlow');
        const setup = (0, index_js_1.applyCustomizationPatches)(authored, [source], undefined, true);
        strict_1.default.ok(setup.status === 'applied');
        const receipt = (0, index_js_1.preparePatchForRecording)(patch((0, index_js_1.draftLinkedDocument)(setup.authored, location, 'Arrivals', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Arrived',
            reference,
            columns: [{ label: 'Estimate', format: 'exactDecimal' }],
            headerReference: { target: plan.recordType, label: 'Source' },
            stock: 'receiveAgainstSupplyWithCost',
        })));
        const compiled = await (0, index_js_1.compileInSandbox)({
            acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
            base: authored,
            chain: [
                source,
                receipt,
                (0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.hostChange)()),
                (0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { costing: 'withCost' })),
            ],
            tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
        });
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled).slice(0, 1600));
        const { compiled: release } = (0, index_js_1.parseSerializedRelease)(compiled.steps.at(-1).release);
        const catalog = (0, helpers_js_1.projectionPayload)(release, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
        return { releaseId: RELEASE, operations: catalog.operations };
    })();
    return built;
}
const account = (accountId, kind, companyId = COMPANY, active = true) => ({ companyId, accountId, kindRoleId: role(kind), active });
/** Facts an owner's enrolment and designation leave, verified for RELEASE. */
const mapped = (over = {}) => ({
    companyId: COMPANY,
    releaseId: RELEASE,
    enrolment: { assetAccountId: ASSET, clearingAccountId: CLEARING },
    costOfSalesAccountId: COST,
    enabledOperationIds: [RECEIPT, ISSUE, RETURN],
    accounts: [
        account(ASSET, 'inventory_asset'),
        account(CLEARING, 'accrued_liability'),
        account(COST, 'cost_of_sales'),
    ],
    currencies: ['CAD'],
    ...over,
});
const statuses = (plan) => {
    strict_1.default.equal(plan.kind, 'setup', JSON.stringify(plan));
    return plan.kind === 'setup'
        ? plan.requirements.map((r) => [r.slot, r.status, ...r.problems])
        : [];
};
(0, node_test_1.default)('the owner-built receipt needs the asset and the receipt clearing account', async () => {
    const catalog = await ownerCatalog();
    const plan = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), {
        companyId: COMPANY,
        operationId: RECEIPT,
        currency: 'CAD',
    });
    strict_1.default.ok(plan.kind === 'setup', JSON.stringify(plan));
    strict_1.default.deepEqual(plan.requirements.map((r) => [r.roleId, r.normalSide, r.postingSide]), [
        [role('inventory_asset'), 'D', 'D'],
        [role('accrued_liability'), 'C', 'C'],
    ], 'the receipt did not read its roles from the published binding');
    strict_1.default.deepEqual(plan.currency, {
        kind: 'recordField',
        fieldId: 'northstar.app:field.custom_arrivals_currency',
    });
    strict_1.default.equal(plan.binding, 'documentStock/v5');
    strict_1.default.deepEqual(plan.findings, []);
    strict_1.default.equal(plan.ready, true, 'a complete map was not ready');
});
(0, node_test_1.default)('the owner-built issue and its return also need cost of sales', async () => {
    const catalog = await ownerCatalog();
    for (const [operationId, asset, cost] of [
        [ISSUE, 'C', 'D'],
        [RETURN, 'D', 'C'],
    ]) {
        const plan = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), {
            companyId: COMPANY,
            operationId,
        });
        strict_1.default.ok(plan.kind === 'setup', JSON.stringify(plan));
        strict_1.default.deepEqual(plan.requirements.map((r) => [r.slot, r.roleId, r.postingSide]), [
            ['inventoryAsset', role('inventory_asset'), asset],
            ['receiptClearing', role('accrued_liability'), null],
            ['costOfSales', role('cost_of_sales'), cost],
        ], 'the moving-average stock route lost a required account');
        strict_1.default.ok(plan.currency.kind === 'unavailable');
        strict_1.default.match(plan.currency.nextConnection, operationId === RETURN ? /frozen .* original issue/u : /moving-average/u, 'a return was told to read the current moving-average currency');
        strict_1.default.equal(plan.ready, true);
    }
    const without = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ costOfSalesAccountId: null }), { companyId: COMPANY, operationId: ISSUE });
    strict_1.default.deepEqual(statuses(without), [
        ['inventoryAsset', 'ready'],
        ['receiptClearing', 'ready'],
        ['costOfSales', 'missing'],
    ], 'an issue without cost of sales was not missing it');
    strict_1.default.equal(without.kind === 'setup' && without.ready, false);
});
(0, node_test_1.default)('no map, a stale map and an undesignated route are missing setup, never ready', async () => {
    const catalog = await ownerCatalog();
    const ask = { companyId: COMPANY, operationId: RECEIPT };
    const none = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, null, ask);
    strict_1.default.deepEqual(statuses(none), [
        ['inventoryAsset', 'missing'],
        ['receiptClearing', 'missing'],
    ]);
    strict_1.default.equal(none.kind === 'setup' && none.ready, false);
    const unenrolled = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ enrolment: null }), ask);
    strict_1.default.equal(unenrolled.kind === 'setup' && unenrolled.ready, false);
    const stale = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ releaseId: OLDER }), ask);
    strict_1.default.ok(stale.kind === 'setup');
    strict_1.default.deepEqual([stale.ready, stale.findings, statuses(stale)], [
        false,
        [
            {
                kind: 'staleMap',
                mappedReleaseId: OLDER,
                publishedReleaseId: RELEASE,
            },
        ],
        [
            ['inventoryAsset', 'stale'],
            ['receiptClearing', 'stale'],
        ],
    ], 'a map verified for another release satisfied the published one');
    const unrouted = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ enabledOperationIds: [ISSUE] }), ask);
    strict_1.default.ok(unrouted.kind === 'setup');
    strict_1.default.deepEqual([unrouted.ready, unrouted.findings], [
        false,
        [
            {
                kind: 'routeNotEnabled',
                establishedBy: 'stock_enable_document_books',
            },
        ],
    ], 'a receipt the company never enabled was ready');
    const currency = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), {
        ...ask,
        currency: 'EUR',
    });
    strict_1.default.equal(currency.kind === 'setup' && currency.ready, false, 'a currency the books do not know was ready');
    const unchecked = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, Object.fromEntries(Object.entries(mapped()).filter(([key]) => key !== 'currencies')), { ...ask, currency: 'CAD' });
    strict_1.default.ok(unchecked.kind === 'setup');
    strict_1.default.deepEqual([unchecked.ready, unchecked.findings], [false, [{ kind: 'currencyUnverified', currency: 'CAD' }]], 'a currency asked for and never checked was ready');
    const omitted = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, Object.fromEntries(Object.entries(mapped()).filter(([key]) => key !== 'currencies')), { ...ask, currency: 'ZZZ' });
    strict_1.default.ok(omitted.kind === 'setup');
    strict_1.default.deepEqual([omitted.ready, omitted.findings], [false, [{ kind: 'currencyUnverified', currency: 'ZZZ' }]], 'an asked currency with no currency fact was ready');
    const unmapped = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, null, {
        ...ask,
        currency: 'ZZZ',
    });
    strict_1.default.ok(unmapped.kind === 'setup' &&
        unmapped.findings.some((f) => f.kind === 'currencyUnverified'), 'an asked currency without facts was not reported unverified');
});
(0, node_test_1.default)('another company never satisfies a role', async () => {
    const catalog = await ownerCatalog();
    const ask = { companyId: COMPANY, operationId: RECEIPT };
    const foreign = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ companyId: OTHER }), ask);
    strict_1.default.ok(foreign.kind === 'setup');
    strict_1.default.deepEqual([foreign.ready, foreign.findings, statuses(foreign)], [
        false,
        [{ kind: 'wrongCompany', mappedCompanyId: OTHER }],
        [
            ['inventoryAsset', 'missing'],
            ['receiptClearing', 'missing'],
        ],
    ], "another company's map satisfied this company");
    const crossed = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({
        accounts: [
            account(ASSET, 'inventory_asset', OTHER),
            account(CLEARING, 'accrued_liability'),
            account(COST, 'cost_of_sales'),
        ],
    }), ask);
    strict_1.default.deepEqual(statuses(crossed), [
        ['inventoryAsset', 'incompatible', 'otherCompany'],
        ['receiptClearing', 'ready'],
    ], "another company's account satisfied this company");
});
(0, node_test_1.default)('a wrong, inactive, reversed or shared account is incompatible', async () => {
    const catalog = await ownerCatalog();
    const ask = { companyId: COMPANY, operationId: ISSUE };
    const wrongRole = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({
        accounts: [
            account(ASSET, 'inventory_asset'),
            account(CLEARING, 'accrued_liability'),
            account(COST, 'expense'),
        ],
    }), ask);
    strict_1.default.deepEqual(statuses(wrongRole).at(-1), ['costOfSales', 'incompatible', 'role'], 'an expense account served as cost of sales');
    const reversed = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({
        enrolment: { assetAccountId: CLEARING, clearingAccountId: ASSET },
    }), ask);
    strict_1.default.deepEqual(statuses(reversed).slice(0, 2), [
        ['inventoryAsset', 'incompatible', 'role', 'direction'],
        ['receiptClearing', 'incompatible', 'role', 'direction'],
    ], 'swapped accounts were accepted against their direction');
    const retired = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({
        accounts: [
            account(ASSET, 'inventory_asset'),
            account(CLEARING, 'accrued_liability'),
            account(COST, 'cost_of_sales', COMPANY, false),
        ],
    }), ask);
    strict_1.default.deepEqual(statuses(retired).at(-1), ['costOfSales', 'incompatible', 'inactive'], 'an inactive account was ready');
    const shared = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ costOfSalesAccountId: ASSET }), ask);
    strict_1.default.deepEqual(statuses(shared), [
        ['inventoryAsset', 'incompatible', 'shared'],
        ['receiptClearing', 'ready'],
        ['costOfSales', 'incompatible', 'role', 'shared'],
    ], 'one account served two required roles');
    const unknown = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped({ accounts: [account(ASSET, 'inventory_asset')] }), ask);
    strict_1.default.equal(statuses(unknown)[1]?.[1], 'incompatible', 'an account with no verified row was ready');
});
(0, node_test_1.default)('unsupported operations and unavailable roles are not missing setup', async () => {
    const catalog = await ownerCatalog();
    const ask = (operationId) => ({ companyId: COMPANY, operationId });
    strict_1.default.deepEqual((0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), ask('northstar.app:operation.none')), {
        kind: 'unsupported',
        operationId: 'northstar.app:operation.none',
        reason: 'notPublished',
    });
    const ops = catalog.operations;
    const plain = ops.find((op) => op.lifecycle === 'active' &&
        !('documentPosting' in op) &&
        !('stockBinding' in op));
    strict_1.default.equal((0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), ask(plain.operationId)).kind, 'unsupported');
    const receipt = ops.find((op) => op.operationId === RECEIPT);
    const block = receipt.documentPosting;
    const roles = { ...block.roles };
    delete roles.unitCost;
    delete roles.currency;
    const quantityOnly = {
        releaseId: RELEASE,
        operations: [
            {
                ...receipt,
                documentPosting: {
                    ...block,
                    bindingVersion: 'documentStock/v4',
                    costing: 'quantityOnly',
                    roles,
                },
            },
        ],
    };
    strict_1.default.deepEqual((0, published_posting_requirements_js_1.planPostingSetup)(quantityOnly, mapped(), ask(RECEIPT)), { kind: 'unsupported', operationId: RECEIPT, reason: 'quantityOnly' }, 'a quantity-only receipt asked for accounts');
    const retired = {
        releaseId: RELEASE,
        operations: [{ ...receipt, lifecycle: 'retired' }],
    };
    strict_1.default.equal((0, published_posting_requirements_js_1.planPostingSetup)(retired, mapped(), ask(RECEIPT)).kind, 'unsupported', 'a retired operation was planned');
    // A journal-shaped document names its accounts per line, not in its binding.
    const journal = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, mapped(), ask('northstar.app:operation.bookkeeping_draft_post'));
    strict_1.default.equal(journal.kind, 'unavailable', 'a journal binding that names no account was planned');
    strict_1.default.ok(journal.kind === 'unavailable' && journal.nextConnection);
});
(0, node_test_1.default)('a legacy stock binding names its own roles; a counter no setup maps is unavailable', async () => {
    const catalog = await ownerCatalog();
    const ops = catalog.operations;
    const goodsReceipt = 'northstar.app:operation.goods_receipt_post';
    const legacy = ops.find((op) => op.operationId === goodsReceipt);
    const bound = (effect, counterRole) => ({
        releaseId: RELEASE,
        operations: [
            {
                ...legacy,
                stockBinding: {
                    bindingVersion: 'stockAccounting/v1',
                    familyId: 'northstar.app:entity.goods_receipt',
                    effect,
                    assetRole: role('inventory_asset'),
                    counterRole,
                },
            },
        ],
    });
    const ask = { companyId: COMPANY, operationId: goodsReceipt };
    const receipt = (0, published_posting_requirements_js_1.planPostingSetup)(bound('receipt', role('accrued_liability')), mapped(), ask);
    strict_1.default.ok(receipt.kind === 'setup', JSON.stringify(receipt));
    strict_1.default.deepEqual([receipt.binding, receipt.ready, statuses(receipt)], [
        'stockAccounting/v1',
        true,
        [
            ['inventoryAsset', 'ready'],
            ['receiptClearing', 'ready'],
        ],
    ], 'the legacy receipt did not read its own roles');
    strict_1.default.equal((0, published_posting_requirements_js_1.planPostingSetup)(bound('receipt', role('cost_of_sales')), mapped(), ask)
        .kind, 'unsupported', 'a counter role outside the route was planned');
    const adjustment = (0, published_posting_requirements_js_1.planPostingSetup)(bound('adjustment', role('expense')), mapped(), ask);
    strict_1.default.equal(adjustment.kind, 'unsupported', 'a binding whose route does not match its operation was planned');
    const shipmentPost = 'northstar.app:operation.shipment_post';
    const shipmentOp = ops.find((op) => op.operationId === shipmentPost);
    const shipment = (0, published_posting_requirements_js_1.planPostingSetup)({
        releaseId: RELEASE,
        operations: [
            {
                ...shipmentOp,
                stockBinding: {
                    bindingVersion: 'stockAccounting/v1',
                    familyId: 'northstar.app:entity.shipment',
                    effect: 'shipment',
                    assetRole: role('inventory_asset'),
                    counterRole: role('cost_of_sales'),
                },
            },
        ],
    }, mapped({ costOfSalesAccountId: null }), { companyId: COMPANY, operationId: shipmentPost });
    strict_1.default.deepEqual(statuses(shipment).map((s) => s.slice(0, 2)), [
        ['inventoryAsset', 'ready'],
        ['receiptClearing', 'ready'],
        ['costOfSales', 'missing'],
    ], 'the legacy shipment did not ask for cost of sales');
    const posting = 'northstar.app:operation.inventory_transaction_post';
    const transaction = ops.find((op) => op.operationId === posting);
    const transfer = (0, published_posting_requirements_js_1.planPostingSetup)({
        releaseId: RELEASE,
        operations: [
            {
                ...transaction,
                stockBinding: {
                    bindingVersion: 'stockAccounting/v1',
                    familyId: 'northstar.app:entity.inventory_transaction',
                    effect: 'transfer',
                    assetRole: role('inventory_asset'),
                    counterRole: role('inventory_asset'),
                },
            },
        ],
    }, mapped(), { companyId: COMPANY, operationId: posting });
    strict_1.default.deepEqual(transfer, { kind: 'unsupported', operationId: posting, reason: 'quantityOnly' }, 'a neutral transfer, which posts no journal, asked for accounts');
    const counter = (0, published_posting_requirements_js_1.planPostingSetup)({
        releaseId: RELEASE,
        operations: [
            {
                ...transaction,
                stockBinding: {
                    bindingVersion: 'stockAccounting/v1',
                    familyId: 'northstar.app:entity.inventory_transaction',
                    effect: 'adjustment',
                    assetRole: role('inventory_asset'),
                    counterRole: role('expense'),
                },
            },
        ],
    }, mapped(), { companyId: COMPANY, operationId: posting });
    strict_1.default.equal(counter.kind, 'unavailable', 'an expense counter with no company designation was planned');
});
