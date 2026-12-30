"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.madeCostDesign = exports.withButtons = exports.COST_LINES = exports.LINES = exports.COST_LINE = exports.SETUP = exports.WORK = void 0;
exports.clockedJobs = clockedJobs;
/**
 * MADE-COST-1: the jobs of finish-designs.ts whose people clock on them, with
 * cost rates for a kind of work, and with hours, an amount an hour, a
 * percentage and an amount of the job itself in the cost of what they make.
 * Names are test cases only.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_designs_js_1 = require("./finish-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.WORK = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_work`);
exports.SETUP = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_setup_cost`);
const COST_LINE = (suffix) => `northstar.app:cost_line.${part_for_record_designs_js_1.JOB}_${suffix}`;
exports.COST_LINE = COST_LINE;
exports.LINES = {
    parts: 'parts',
    hours: (0, exports.COST_LINE)('hours'),
    overhead: (0, exports.COST_LINE)('per_hour'),
    percent: (0, exports.COST_LINE)('percent'),
    setup: (0, exports.COST_LINE)(`field_${part_for_record_designs_js_1.JOB}_setup_cost`),
};
exports.COST_LINES = {
    kind: 'declareCostLines',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
    hours: 'yes',
    perHour: 'Overhead',
    percent: 'Small material',
    percentOf: ['parts'],
    fields: [exports.SETUP],
};
/** As a saved change: the buttons it brings are written into it. */
const withButtons = (authored, patch) => (0, part_for_record_designs_js_1.changed)(authored, (0, index_js_1.withEngineButtons)(patch, authored, (0, part_for_record_designs_js_1.changed)(authored, patch)));
exports.withButtons = withButtons;
/** The jobs with clocked hours and rates of work, and no cost line yet. */
function clockedJobs(application) {
    let design = (0, finish_designs_js_1.finishDesign)(application);
    for (const patch of [
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            field: {
                label: 'Work',
                type: 'choice',
                options: ['Welding', 'Helping'],
            },
        },
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            field: { label: 'Setup cost', type: 'decimal', scale: 2 },
        },
    ])
        design = (0, part_for_record_designs_js_1.changed)(design, patch);
    const clocks = (0, index_js_1.draftTimeEntries)(design, { entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB) });
    design = (0, part_for_record_designs_js_1.changed)(design, clocks.length === 1 ? clocks[0] : { kind: 'changeSet', patches: clocks });
    return (0, part_for_record_designs_js_1.changed)(design, {
        kind: 'declareLabourCost',
        entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
        worker: (0, part_for_record_designs_js_1.entity)('party'),
        forWork: 'yes',
        by: [exports.WORK],
    });
}
const madeCostDesign = (application) => (0, exports.withButtons)(clockedJobs(application), exports.COST_LINES);
exports.madeCostDesign = madeCostDesign;
