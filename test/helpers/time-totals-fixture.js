"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readApp = exports.GET_SCOPE = exports.GET = exports.ORDER_SUB_HOURS = exports.ORDER_PARENT_LINK = exports.JOB_PERCENT = exports.JOB_PLAN = exports.JOB_HOURS = exports.ORDER_ENTRIES = exports.ORDER_HOURS = exports.JOB_LINK = exports.jobId = exports.JOB = void 0;
exports.timeTotalsPatches = timeTotalsPatches;
exports.timeTotalsChain = timeTotalsChain;
exports.timeTotalsAuthored = timeTotalsAuthored;
exports.timeTotalsRelease = timeTotalsRelease;
/**
 * TIME-TOTALS-1: the TIME-CLOCK release (Repair order and Delivery, each with
 * a time block) plus a Job that Repair orders link to, and the totals an owner
 * adds in Customize: a Repair order's "Actual hours" (hours, 1 place) and
 * "Clock entries" (count) over its clocked time, and a Job's "Actual hours"
 * that adds its repair orders' hours (seconds, rounded once); and a Repair
 * order under a Repair order (a self-link, "a phase under a phase") whose
 * "Sub-order hours" adds only its sub-orders' hours, never its own.
 *
 * A job is a test case only: every block here is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const time_clock_fixture_js_1 = require("./time-clock-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const at = (local) => `${time_clock_fixture_js_1.TIME_NS}:${local}`;
exports.JOB = 'custom_job';
exports.jobId = at('entity.custom_job');
exports.JOB_LINK = at('relation.custom_repair_order_job');
exports.ORDER_HOURS = at('field.custom_repair_order_actual_hours');
exports.ORDER_ENTRIES = at('field.custom_repair_order_clock_entries');
exports.JOB_HOURS = at('field.custom_job_actual_hours');
exports.JOB_PLAN = at('field.custom_job_planned_hours');
exports.JOB_PERCENT = at('field.custom_job_of_plan');
exports.ORDER_PARENT_LINK = at('relation.custom_repair_order_parent_order');
exports.ORDER_SUB_HOURS = at('field.custom_repair_order_sub_order_hours');
const GET = (local) => at(`query.${local}_get`);
exports.GET = GET;
const GET_SCOPE = (local) => at(`parameter.${local}_get_legal_entity_scope`);
exports.GET_SCOPE = GET_SCOPE;
const total = (entity, value) => index_js_1.CustomizationPatchSchema.parse({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind: 'total', ...value },
});
/** The Job, its link from Repair order, the self-link, and the totals. */
function timeTotalsPatches(options = {}) {
    return [
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addRecordType',
            label: 'Job',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Planned hours', type: 'decimal', scale: 2 },
            ],
        }),
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addLink',
            entity: time_clock_fixture_js_1.repairOrderId,
            label: 'Job',
            target: exports.jobId,
        }),
        total(time_clock_fixture_js_1.repairOrderId, {
            label: 'Actual hours',
            source: { kind: 'timeEntries' },
            scale: options.rollupScale ?? 1,
        }),
        total(time_clock_fixture_js_1.repairOrderId, {
            label: 'Clock entries',
            source: { kind: 'timeEntries' },
            operator: 'count',
        }),
        total(exports.jobId, {
            label: 'Actual hours',
            relationId: exports.JOB_LINK,
            aggregandFieldId: exports.ORDER_HOURS,
            maximumLines: 100,
        }),
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addLink',
            entity: time_clock_fixture_js_1.repairOrderId,
            label: 'Parent order',
            target: time_clock_fixture_js_1.repairOrderId,
        }),
        total(time_clock_fixture_js_1.repairOrderId, {
            label: 'Sub-order hours',
            relationId: exports.ORDER_PARENT_LINK,
            aggregandFieldId: exports.ORDER_HOURS,
            maximumLines: 100,
        }),
        index_js_1.CustomizationPatchSchema.parse({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: exports.jobId,
            value: {
                kind: 'derivedTotal',
                label: 'Of plan',
                scale: 1,
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: {
                        kind: 'arithmetic',
                        operator: 'divide',
                        left: { kind: 'value', label: 'Actual hours' },
                        right: { kind: 'field', fieldId: exports.JOB_PLAN },
                    },
                    right: { kind: 'decimalLiteral', value: '100' },
                },
            },
        }),
    ];
}
function timeTotalsChain(base) {
    return [...(0, time_clock_fixture_js_1.timeClockChain)(base), ...timeTotalsPatches()];
}
function timeTotalsAuthored(base, chain = timeTotalsChain(base)) {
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
/** The compiled release with the time totals. */
function timeTotalsRelease() {
    if (!fixture) {
        const authored = timeTotalsAuthored((0, exports.readApp)());
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(readCompiled(), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
