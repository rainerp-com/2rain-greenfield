"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readApp = exports.labourCostMember = exports.costObjectMember = exports.COST_OBJECT_LINK = exports.SET_RATE = exports.RATE_ADD = exports.RATE_READ = exports.PARTY = void 0;
exports.labourCostChain = labourCostChain;
exports.labourCostAuthored = labourCostAuthored;
exports.labourCostRelease = labourCostRelease;
/**
 * LABOUR-COST-2: the TIME-CLOCK release (Repair order and Delivery, each with
 * a time block), Repair order made a cost object (manual journals name it),
 * and pay rates declared on it through Customize, people being parties (the
 * worker a sign-in is linked to). A repair order is a test case only: every
 * block here is general.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const time_clock_fixture_js_1 = require("./time-clock-fixture.js");
const at = (local) => `${time_clock_fixture_js_1.TIME_NS}:${local}`;
exports.PARTY = at('entity.party');
exports.RATE_READ = at('permission.custom_repair_order_pay_rates');
exports.RATE_ADD = at('permission.custom_repair_order_pay_rates_add');
exports.SET_RATE = at('operation.custom_repair_order_set_rate');
exports.COST_OBJECT_LINK = at('relation.custom_journal_repair_order');
const costObjectMember = () => index_js_1.CustomizationPatchSchema.parse({
    kind: 'declareJournalCostObject',
    entityId: time_clock_fixture_js_1.repairOrderId,
    scope: 'line',
    relationId: exports.COST_OBJECT_LINK,
    operationId: at('operation.bookkeeping_draft_post'),
});
exports.costObjectMember = costObjectMember;
const labourCostMember = (worker = exports.PARTY) => index_js_1.CustomizationPatchSchema.parse({
    kind: 'declareLabourCost',
    entity: time_clock_fixture_js_1.repairOrderId,
    worker,
});
exports.labourCostMember = labourCostMember;
function labourCostChain(base) {
    return [...(0, time_clock_fixture_js_1.timeClockChain)(base), (0, exports.costObjectMember)(), (0, exports.labourCostMember)()];
}
function labourCostAuthored(base, chain = labourCostChain(base)) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
const readApp = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
exports.readApp = readApp;
const readCompiled = () => (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
let fixture;
/** The compiled release with pay rates on Repair order. */
function labourCostRelease() {
    if (!fixture) {
        const authored = labourCostAuthored((0, exports.readApp)());
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
