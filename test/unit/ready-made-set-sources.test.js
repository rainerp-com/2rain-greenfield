"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILT-IN-OUT-1: what the engines tell every block (search over everything,
 * reports from the books and from stock, open bills, what is owed) is told in a
 * company that has the ready-made set of orders, arrivals and bills, which is
 * its own records and nothing else. The frozen design of before is only what it
 * is compared with: nothing it was told may be missing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const read = (path) => JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
const before = read('test/fixtures/orders-design/app.authored.json');
const shipped = read('apps/web/release/app.authored.json');
const engineButtons = (design) => new Set((0, popup_actions_js_1.allPopupOptions)(design).flatMap(({ engine }) => engine ? [engine.kind] : []));
(0, node_test_1.default)('no engine source and no engine button went with the built-in orders', () => {
    const was = [...(0, index_js_1.engineCatalogue)(before).sources.keys()];
    strict_1.default.ok(was.length > 5);
    const wasButtons = [...engineButtons(before)];
    strict_1.default.ok(wasButtons.length > 1);
    for (const [name, design] of [
        ['as it ships', shipped],
        ['with the ready-made set', (0, bill_price_design_js_1.billPriceDesign)()],
    ]) {
        const now = (0, index_js_1.engineCatalogue)(design);
        strict_1.default.deepEqual(now.problems, [], name);
        strict_1.default.deepEqual(was.filter((id) => !now.sources.has(id)), [], `${name}: an engine tells less than before`);
        const buttons = engineButtons(design);
        strict_1.default.deepEqual(wasButtons.filter((kind) => !buttons.has(kind)), [], `${name}: an engine offers less than before`);
    }
});
(0, node_test_1.default)('the open bills, what is owed and what a bill was made from are told of the ready-made set', () => {
    const { sources } = (0, index_js_1.engineCatalogue)((0, bill_price_design_js_1.billPriceDesign)());
    for (const id of [
        'northstar.documents:source.open',
        'northstar.origin:source.raised_from',
        'northstar.outstanding:source.taken_and_owed',
        'northstar.outstanding:source.credit_expected',
        'northstar.costing:source.invoiced',
    ])
        strict_1.default.ok(sources.has(id), id);
});
