"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.timeClockTypes = exports.deliveryId = exports.repairOrderId = exports.TIME_NS = void 0;
exports.timeClockChain = timeClockChain;
exports.timeClockAuthored = timeClockAuthored;
exports.timeClockRelease = timeClockRelease;
exports.timeClockListsRelease = timeClockListsRelease;
exports.timeClockReleaseWithoutNumbers = timeClockReleaseWithoutNumbers;
/**
 * TIME-CLOCK slice 1: a compiled platform release on the first-party app plus
 * two Customize-built, company-owned record types that record time -- a
 * Repair order and a Delivery -- each with its own time block, and the
 * business's rules member the first block brings with it (§5.1).
 */
const without_line_numbers_js_1 = require("./without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const time_lists_js_1 = require("./time-lists.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.TIME_NS = 'northstar.app';
const at = (local) => `${exports.TIME_NS}:${local}`;
exports.repairOrderId = at('entity.custom_repair_order');
exports.deliveryId = at('entity.custom_delivery');
/** The two record types, as an owner builds them in Customize. */
exports.timeClockTypes = [
    {
        kind: 'addRecordType',
        label: 'Repair order',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Delivery',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
];
function authoredOf(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
/**
 * The Customize chain: both types, then the Repair order block as a change
 * set with its rules member, then the Delivery block alone (the release
 * already carries rules by then).
 */
function timeClockChain(base) {
    const chain = [...exports.timeClockTypes];
    for (const entityId of [exports.repairOrderId, exports.deliveryId]) {
        const drafted = (0, index_js_1.draftTimeEntries)(authoredOf(base, chain), { entityId }, chain);
        chain.push(drafted.length === 1
            ? drafted[0]
            : { kind: 'changeSet', patches: [...drafted] });
    }
    return chain;
}
/** The tenant's authored definition after the chain, on the platform package. */
function timeClockAuthored(base) {
    const authored = authoredOf(base, timeClockChain(base));
    authored.package = base.package;
    return authored;
}
const readApp = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const readCompiled = () => (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
let fixture;
/** The compiled release (the shape of booking-rule-fixture's bookingRuleRelease). */
function timeClockRelease() {
    if (!fixture) {
        const authored = timeClockAuthored(readApp());
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
/** The same with the ready list of clocked time, as one press in Customize adds
 * it: what the page “My time” was. */
function timeClockListsRelease() {
    const authored = (0, time_lists_js_1.withTimeLists)(timeClockAuthored(readApp()), ['entries']);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
}
/** The same chain before the shipped pages took lot or serial numbers, for a
 * test that measures the time clock's own, lower surface rung (LOT-SERIAL-2). */
function timeClockReleaseWithoutNumbers() {
    const authored = (0, without_line_numbers_js_1.withoutNumberInputs)(timeClockAuthored(readApp()));
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
}
/**
 * C23 ("a pinned release reaches time_apply without rules") cannot be built
 * here: the compiler refuses the definition ("Time rules are missing. Add
 * them in Customize."), and release load re-derives the storage payload's
 * `timeClockRules` from the definition bytes (TIME_CLOCK_RULES_BINDING_MISMATCH),
 * which every hash above them binds. TODO (lane): the PostgreSQL control
 * removes the member from the pinned storage projection in SQL instead.
 */
