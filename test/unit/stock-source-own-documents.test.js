"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILT-IN-OUT-1: what the stock engine lists, in a company that has only the
 * application as it ships and documents of its own. What is free is offered
 * there, and every way its goods can move has a word under "What for".
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const own_stock_design_js_1 = require("../helpers/own-stock-design.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
(0, node_test_1.default)('what is free is a source of the application as it ships', () => {
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    strict_1.default.ok((0, engine_sources_js_1.engineCatalogue)(shipped).sources.has(stock_sources_js_1.STOCK_FREE_SOURCE));
});
(0, node_test_1.default)('every role under which a company’s own documents move goods has a word', () => {
    const design = (0, part_for_record_designs_js_1.withGoodsBack)((0, own_stock_design_js_1.ownStockDesign)());
    const compiled = (0, line_totals_fixture_js_1.compileRental)(design, (0, index_js_2.customPermissionBindings)(design));
    strict_1.default.ok(compiled.status === 'compiled');
    const roles = (0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget)
        .entities.find(({ entityId }) => entityId.endsWith(':entity.inventory_movement'))
        .columns.find(({ canonicalFieldId }) => canonicalFieldId?.endsWith(':field.inventory_movement_posting_role'))
        .fieldContract.enumOptionIds.map((one) => one.split(':option.inventory_posting_role_')[1]);
    for (const own of ['receive', 'issue', 'send_back', 'take_back'])
        strict_1.default.ok(roles.includes(own), `${own} is not in this design`);
    strict_1.default.deepEqual(roles.filter((role) => !stock_sources_js_1.MOVED_BY_ROLE[role]), [], 'goods move under a role that “What for” does not name');
});
