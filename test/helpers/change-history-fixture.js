"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.baseAuthored = exports.shows = exports.orderTypes = exports.ITEM_TYPE = exports.PLAIN = exports.LINES = exports.ORDER = exports.NS = void 0;
exports.applyChain = applyChain;
exports.authoredWith = authoredWith;
exports.historyRelease = historyRelease;
/**
 * HISTORY-1 test fixture (rule 17: a test case only): an order with a price in
 * its own currency and lines, a second type nobody asked the list for, and the
 * built-in items, whose page lists its changes too.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
exports.NS = 'northstar.app';
exports.ORDER = `${exports.NS}:entity.custom_order`;
exports.LINES = `${exports.NS}:entity.custom_order_lines`;
exports.PLAIN = `${exports.NS}:entity.custom_plain`;
exports.ITEM_TYPE = `${exports.NS}:entity.item`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const orderTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Price', type: 'money', currency: stored },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.ORDER,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Quantity', type: 'decimal', scale: 2 },
            { label: 'Unit price', type: 'money', currency: stored },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Plain',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
];
exports.orderTypes = orderTypes;
const shows = (entity, show = true) => ({
    kind: 'declareChangeHistory',
    entity,
    show,
});
exports.shows = shows;
const baseAuthored = () => JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
exports.baseAuthored = baseAuthored;
function applyChain(chain, from = (0, exports.baseAuthored)()) {
    return (0, index_js_1.applyCustomizationPatches)(from, chain.map((patch) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    }));
}
function authoredWith(chain) {
    const applied = applyChain(chain);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
/** The compiled application, ready to install. */
function historyRelease(chain = [...(0, exports.orderTypes)(), (0, exports.shows)(exports.ORDER), (0, exports.shows)(exports.ITEM_TYPE)]) {
    const authored = authoredWith(chain);
    authored.package = (0, exports.baseAuthored)().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
