"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.selfLinkPatches = exports.ORDER_SUB_HOURS = exports.VISIT_SUB_HOURS = exports.SELF_LINK = exports.nestedPatches = exports.materialsPatches = exports.ORDER_PLANNED_HOURS = exports.ORDER_MATERIAL_COST = exports.VISIT_MATERIAL_COST = exports.m = exports.MATERIALS_PARENT = exports.MATERIALS = void 0;
exports.projectAuthored = projectAuthored;
/**
 * ROLLUPS-S1: a total of totals. A "Work order" (the project) with "Visit"
 * records that link to it (the phases); each visit has a "Materials" line
 * table and its own total of material cost; the work order adds its visits'
 * totals. Every block is general (rule 17): project/phase, job/visit,
 * contract/change order.
 */
const filtered_aggregates_fixture_js_1 = require("./filtered-aggregates-fixture.js");
exports.MATERIALS = `${filtered_aggregates_fixture_js_1.NS}:entity.custom_visit_lines`;
exports.MATERIALS_PARENT = `${filtered_aggregates_fixture_js_1.NS}:relation.custom_visit_lines_parent`;
const m = (local) => `${filtered_aggregates_fixture_js_1.NS}:field.custom_visit_lines_${local}`;
exports.m = m;
exports.VISIT_MATERIAL_COST = (0, filtered_aggregates_fixture_js_1.v)('material_cost');
exports.ORDER_MATERIAL_COST = (0, filtered_aggregates_fixture_js_1.o)('material_cost');
exports.ORDER_PLANNED_HOURS = (0, filtered_aggregates_fixture_js_1.o)('planned_hours');
exports.materialsPatches = [
    {
        kind: 'addLineTable',
        entity: filtered_aggregates_fixture_js_1.VISIT,
        label: 'Materials',
        fields: [
            { label: 'Item', type: 'text', required: true },
            { label: 'Cost', type: 'decimal', scale: 2, required: true },
            { label: 'Used on', type: 'date', required: true },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.VISIT,
        value: {
            kind: 'total',
            label: 'Material cost',
            relationId: exports.MATERIALS_PARENT,
            aggregandFieldId: (0, exports.m)('cost'),
        },
    },
];
/** The total of totals, and a plain link total beside it. */
exports.nestedPatches = [
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.ORDER,
        value: {
            kind: 'total',
            label: 'Material cost',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            aggregandFieldId: exports.VISIT_MATERIAL_COST,
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.ORDER,
        value: {
            kind: 'total',
            label: 'Planned hours',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
        },
    },
];
function projectAuthored(options = {}) {
    return (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        aggregates: false,
        patches: [
            ...exports.materialsPatches,
            ...(options.nested === false ? [] : exports.nestedPatches),
            ...(options.extra ?? []),
        ],
    });
}
/** Fix round 1: a phase under an optional parent phase (a self-link). */
exports.SELF_LINK = `${filtered_aggregates_fixture_js_1.NS}:relation.custom_visit_parent_visit`;
exports.VISIT_SUB_HOURS = (0, filtered_aggregates_fixture_js_1.v)('sub_visit_hours');
exports.ORDER_SUB_HOURS = (0, filtered_aggregates_fixture_js_1.o)('sub_visit_hours');
const selfLinkPatches = (maximumLines) => [
    { kind: 'addLink', entity: filtered_aggregates_fixture_js_1.VISIT, label: 'Parent visit', target: filtered_aggregates_fixture_js_1.VISIT },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.VISIT,
        value: {
            kind: 'total',
            label: 'Sub visit hours',
            relationId: exports.SELF_LINK,
            aggregandFieldId: (0, filtered_aggregates_fixture_js_1.v)('hours'),
            ...(maximumLines ? { maximumLines } : {}),
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: filtered_aggregates_fixture_js_1.ORDER,
        value: {
            kind: 'total',
            label: 'Sub visit hours',
            relationId: filtered_aggregates_fixture_js_1.LINK,
            aggregandFieldId: exports.VISIT_SUB_HOURS,
            ...(maximumLines ? { maximumLines } : {}),
        },
    },
];
exports.selfLinkPatches = selfLinkPatches;
