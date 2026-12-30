"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAY_OF = exports.STATE = exports.reportStep = exports.targetOn = exports.LINES = void 0;
/**
 * REPORT-OPENS-1, without a database: orders with several units (SEVERAL-UNITS-1), billed by
 * Generate charges onto one invoice, and reports of those invoices. "Pump" is
 * only an example of what is out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const customize_report_js_1 = require("../../apps/web/src/customize-report.js");
const proof_names_js_1 = require("./proof-names.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
exports.LINES = `${several_units_steps_js_1.INVOICE}_lines`;
const targetOn = (authored, type) => {
    const target = (0, report_revision_js_1.reportTargets)((0, catalog_definition_js_1.catalogDefinition)(authored)).find((one) => one.source.entityId === (0, proof_names_js_1.entity)(type));
    strict_1.default.ok(target, `no report is offered on ${type}`);
    return target;
};
exports.targetOn = targetOn;
/** A report by the labels its form shows. */
const reportStep = (choice) => ({
    name: choice.name,
    draft: (authored) => {
        const target = (0, exports.targetOn)(authored, choice.on);
        const pick = (from, label) => {
            const found = from.find((one) => one.label === label);
            strict_1.default.ok(found, `${label} is not offered: ${from.map((one) => one.label).join(', ')}`);
            return found.value;
        };
        return (0, report_revision_js_1.draftReport)(target, choice.name, {
            ...(target.grain === 'line' && { grain: 'line' }),
            dimensions: choice.groups.map((g) => pick((0, customize_report_js_1.dimensionChoices)(target, ''), g)),
            measures: choice.sums.map((m) => pick((0, customize_report_js_1.measureChoices)(target), m)),
            filters: choice.filters ?? [],
            outputs: [{ kind: 'table' }, { kind: 'csv' }],
            ...choice.more,
        });
    },
});
exports.reportStep = reportStep;
exports.STATE = `${proof_names_js_1.N}derived_state_field.machine.${several_units_steps_js_1.INVOICE}`;
exports.DAY_OF = (0, proof_names_js_1.field)(`${several_units_steps_js_1.INVOICE}_document_date`);
