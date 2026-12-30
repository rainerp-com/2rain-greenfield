"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.narrowScreensRelease = narrowScreensRelease;
/**
 * NARROW-SCREENS-1: one release holding the work a person does standing up,
 * every piece made through the Customize members other packets built:
 * a record with lines whose parts leave stock (line-stock-fixture), clocking
 * in and out on it (time-clock-fixture), and a unit handed over and returned
 * (linked-step-fixture, booking-rule-fixture). The names are test data only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
function narrowScreensRelease() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (chain) => {
        const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
        return result.authored;
    };
    const { before } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    const chain = [
        ...before,
        (0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.hostChange)()),
        (0, line_stock_fixture_js_1.parse)((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { costing: 'withCost' })),
    ];
    const clock = (0, index_js_1.draftTimeEntries)(apply(chain), { entityId: (0, line_stock_fixture_js_1.ent)('repair_order') }, chain);
    chain.push({
        kind: 'changeSet',
        patches: [...clock],
    });
    const authored = apply(chain);
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
