"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.REEDS = void 0;
exports.waysOfBuying = waysOfBuying;
/**
 * BILL-FIRST-1: the two ways of buying in a business of made-up names: its
 * orders, arrivals and bills are called otherwise, and so are their fields.
 * Test data only: no step is written for it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const combined_business_js_1 = require("./combined-business.js");
const starter_rounds_js_1 = require("./starter-rounds.js");
const NAMES = {
    'purchase-orders': {
        name: 'Reed wishes',
        header: { type: 'party', label: 'Grower' },
        lines: 'Bundles',
        quantity: 'Wished',
        columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Rate', format: 'exactDecimal' },
            { label: 'Sum', format: 'money' },
        ],
        item: 'Reed',
    },
    'goods-receipts': {
        name: 'Reed carts',
        header: { step: 'purchase-orders', label: 'Reed wish' },
        lines: 'Bundles in',
        quantity: 'Counted',
        item: 'Kind of reed',
    },
    'supplier-bills': {
        name: 'Grower notes',
        prefix: 'GN',
        compare: { step: 'purchase-orders', account: 'Grower', price: 'Rate' },
    },
};
exports.REEDS = {
    id: 'reeds',
    label: 'Reeds',
    description: 'Reeds in.',
    on: 'location',
    steps: [
        ...index_js_2.DISTRIBUTION_STARTER.steps
            .filter(({ id }) => id in NAMES)
            .map((step) => ({ ...step, ...NAMES[step.id] })),
        ...(0, index_js_2.billFirstSteps)({
            buy: {
                step: 'purchase-orders',
                name: 'Reed wishes',
                supplier: 'Grower',
                item: 'Reed',
                quantity: 'Wished',
                price: 'Rate',
                amount: 'Sum',
            },
            receive: {
                step: 'goods-receipts',
                name: 'Reed carts',
                order: 'Reed wish',
                item: 'Kind of reed',
                quantity: 'Counted',
            },
            bill: { step: 'supplier-bills', name: 'Grower notes' },
            paper: { name: 'Grower letters' },
            loose: {
                arrivals: 'Reeds brought along',
                bills: 'Notes for reeds brought',
                prefix: 'NRB',
            },
        }),
    ],
};
/** That business with both ways of buying, as its installed application. */
function waysOfBuying() {
    const shop = (0, starter_rounds_js_1.company)(exports.REEDS);
    const take = (...ids) => {
        const set = shop.draft(ids.map((id) => ({
            step: id,
            ...(0, index_js_1.starterNames)(exports.REEDS.steps.find((step) => step.id === id)),
        })));
        strict_1.default.ok('change' in set, JSON.stringify(set));
        shop.put(set.change);
    };
    take('purchase-orders');
    take('goods-receipts');
    take('supplier-bills');
    take('supplier-papers');
    take('bill-first', 'no-orders');
    take('paper-once');
    const authored = structuredClone(shop.design());
    authored.package = (0, starter_rounds_js_1.shippedDesign)().package;
    return {
        authored,
        compiled: (0, combined_business_js_1.installableRelease)(shop.changes.map(({ change }) => change)),
    };
}
