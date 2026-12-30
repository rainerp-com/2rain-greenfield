"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unitsDesign = exports.pieceTarget = exports.COPIES = exports.REPAIR = exports.UNIT = void 0;
exports.unitsBase = unitsBase;
exports.unitsChange = unitsChange;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_designs_js_1 = require("./finish-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
/**
 * MADE-UNIT-1: jobs that make something, and the records the company keeps of
 * its own units ("Equipment"), which are booked and are stock. A unit says which
 * finish and which job it came from, when, and what the job says of it. A
 * "Repair" names a unit. All of these words are this test's own data.
 */
exports.UNIT = 'custom_equipment';
exports.REPAIR = 'custom_repair';
const add = (base, patches) => patches.reduce((release, patch) => (0, part_for_record_designs_js_1.changed)(release, patch), base);
const text = (of, label) => ({
    kind: 'addField',
    entity: (0, part_for_record_designs_js_1.entity)(of),
    field: { label, type: 'text' },
});
const linkTo = (of, label, to) => ({
    kind: 'addLink',
    entity: (0, part_for_record_designs_js_1.entity)(of),
    label,
    target: (0, part_for_record_designs_js_1.entity)(to),
});
/** Everything but the choice itself. */
function unitsBase() {
    const jobs = add((0, finish_designs_js_1.finishBase)(), [
        text(part_for_record_designs_js_1.JOB, 'Colour'),
        linkTo(part_for_record_designs_js_1.JOB, 'Rents out at', 'location'),
        {
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB) },
            fieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_promised_at`),
            label: 'Promised at',
            required: false,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        },
    ]);
    const making = (0, part_for_record_designs_js_1.changed)(jobs, (0, finish_designs_js_1.finishChange)(jobs));
    const booking = (0, index_js_1.draftStockedBooking)(making, 'Visit', {
        record: 'Equipment',
        itemLink: 'Stock item',
        homeLink: 'Available at',
        outLink: 'Out at',
    });
    strict_1.default.ok(booking);
    return add(making, [
        booking,
        linkTo(exports.UNIT, 'Finish', finish_designs_js_1.FINISHED),
        linkTo(exports.UNIT, 'Job', part_for_record_designs_js_1.JOB),
        text(exports.UNIT, 'Colour'),
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(exports.UNIT),
            field: { label: 'Made on', type: 'date' },
        },
        {
            kind: 'addField',
            entity: (0, part_for_record_designs_js_1.entity)(exports.UNIT),
            field: { label: 'Promised', type: 'date' },
        },
        {
            kind: 'addRecordType',
            label: 'Repair',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        linkTo(exports.REPAIR, 'Unit', exports.UNIT),
    ]);
}
/** Where each part of the unit comes from. */
exports.COPIES = {
    [(0, part_for_record_designs_js_1.field)(`${exports.UNIT}_name`)]: (0, part_for_record_designs_js_1.field)(`${finish_designs_js_1.FINISHED}_lines_lot_or_serial_number`),
    [(0, part_for_record_designs_js_1.relation)(`${exports.UNIT}_stock_item`)]: (0, part_for_record_designs_js_1.relation)(`${finish_designs_js_1.FINISHED}_lines_item`),
    [(0, part_for_record_designs_js_1.relation)(`${exports.UNIT}_available_at`)]: (0, part_for_record_designs_js_1.relation)(`${finish_designs_js_1.FINISHED}_lines_stock_location`),
    [(0, part_for_record_designs_js_1.relation)(`${exports.UNIT}_out_at`)]: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_rents_out_at`),
    [(0, part_for_record_designs_js_1.relation)(`${exports.UNIT}_job`)]: (0, part_for_record_designs_js_1.relation)(`${finish_designs_js_1.FINISHED}_made_on`),
    [(0, part_for_record_designs_js_1.field)(`${exports.UNIT}_made_on`)]: (0, part_for_record_designs_js_1.field)(`${finish_designs_js_1.FINISHED}_finished_at`),
    [(0, part_for_record_designs_js_1.field)(`${exports.UNIT}_promised`)]: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_promised_at`),
    [(0, part_for_record_designs_js_1.field)(`${exports.UNIT}_colour`)]: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_colour`),
};
const pieceTarget = (base) => (0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)(base)).find((t) => t.operation === finish_designs_js_1.IDS.finish && t.opens.id === (0, part_for_record_designs_js_1.entity)(exports.UNIT));
exports.pieceTarget = pieceTarget;
/** The choice, as the form and the assistant draft it. */
function unitsChange(base, copies = exports.COPIES) {
    const targets = (0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)(base));
    return (0, index_js_1.draftOpenedRecord)(targets, finish_designs_js_1.IDS.finish, {
        record: (0, part_for_record_designs_js_1.entity)(exports.UNIT),
        link: (0, part_for_record_designs_js_1.relation)(`${exports.UNIT}_finish`),
        copies: Object.entries(copies).map(([to, from]) => ({ to, from })),
    });
}
const unitsDesign = () => {
    const base = unitsBase();
    return (0, part_for_record_designs_js_1.changed)(base, unitsChange(base));
};
exports.unitsDesign = unitsDesign;
