"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * MADE-UNIT-1: the choice "a finished piece becomes a record of its own" as a
 * design: what is offered, what is refused, and what people read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const opened_record_schema_js_1 = require("../../packages/canonical-model/src/opened-record-schema.js");
const opened_record_js_1 = require("../../packages/canonical-model/src/opened-record.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const opened_record_js_2 = require("../../packages/customization/src/opened-record.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const finish_designs_js_1 = require("../helpers/finish-designs.js");
const made_unit_designs_js_1 = require("../helpers/made-unit-designs.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const base = (0, made_unit_designs_js_1.unitsBase)();
const change = (0, made_unit_designs_js_1.unitsChange)(base);
const made = (0, part_for_record_designs_js_1.changed)(base, change);
const floor = (a) => Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(a));
const finishOf = (a) => a.operations.find((o) => o.operationId === finish_designs_js_1.IDS.finish);
/** The design with other copies, put past the form: the compiler's own rule. */
const problem = (header, more = {}) => {
    const forged = structuredClone(made);
    const { opens } = finishOf(forged);
    Object.assign(opens, { header }, more);
    return (0, opened_record_js_1.openedRecordsProblem)((0, three_in_one_setup_js_1.normalized)(forged))?.rule ?? '';
};
const all = Object.entries(made_unit_designs_js_1.COPIES).map(([to, from]) => ({ to, from }));
const without = (to) => all.filter((pair) => pair.to !== to);
(0, node_test_1.default)('the form offers it, with what the unit is in stock already chosen', () => {
    const target = (0, made_unit_designs_js_1.pieceTarget)(base);
    strict_1.default.equal(target.piece, true);
    strict_1.default.equal(target.action, 'Put into stock');
    strict_1.default.deepEqual(target.lines, [], 'its own lines would keep it from leaving');
    const suggested = Object.fromEntries(target.header.flatMap((fill) => fill.suggested ? [[fill.id, fill.suggested]] : []));
    strict_1.default.deepEqual(suggested, Object.fromEntries(all.slice(0, 3).map(({ to, from }) => [to, from])));
    const page = (0, customize_screen_js_1.openedRecordForms)([target]);
    strict_1.default.match(page, /of the finished piece, for an item followed by unit/u);
    for (const { from } of all.slice(0, 3))
        strict_1.default.ok(page.includes(`value="${from}" selected`), from);
    strict_1.default.match(page, /Colour of the Job/u);
    // Without finished goods nothing of it is offered.
    strict_1.default.equal((0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)((0, finish_designs_js_1.finishDesign)())).some((t) => t.piece), false);
});
(0, node_test_1.default)('only a design with it needs a newer server, and nothing else changes', () => {
    strict_1.default.ok(floor(base) < opened_record_schema_js_1.FINISHED_PIECE_OPERATION_READER);
    strict_1.default.equal(floor(made), opened_record_schema_js_1.FINISHED_PIECE_OPERATION_READER);
    const { opens, ...rest } = finishOf(made);
    strict_1.default.ok(opens);
    strict_1.default.deepEqual(rest, finishOf(base));
    const [removal] = (0, index_js_1.openedRecordRemovals)((0, three_in_one_setup_js_1.normalized)(made));
    strict_1.default.deepEqual((0, part_for_record_designs_js_1.changed)(made, (0, index_js_1.draftOpenedRecordRemoval)([removal], finish_designs_js_1.IDS.finish)), base);
});
(0, node_test_1.default)('a unit that is stock is the finished piece: number, item and place', () => {
    strict_1.default.equal(problem(all), '');
    strict_1.default.match(problem(without((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`))), /needs its Name, and nothing fills it/u);
    strict_1.default.match(problem([
        ...without((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`)),
        { to: (0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`), from: (0, part_for_record_designs_js_1.field)(`${finish_designs_js_1.FINISHED}_name`) },
    ]), /Say which field of Equipment the lot or serial number of the finished piece is copied into/u);
    strict_1.default.match(problem([
        ...without((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_available_at`)),
        {
            to: (0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_available_at`),
            from: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_rents_out_at`),
        },
    ]), /its link to Location is the stock location of the finished line/u);
    // The job's own item would be another thing after the job was edited.
    strict_1.default.match(problem([
        ...without((0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_stock_item`)),
        { to: (0, part_for_record_designs_js_1.relation)(`${made_unit_designs_js_1.UNIT}_stock_item`), from: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.JOB}_makes`) },
    ]), /its link to Item is the item of the finished line/u);
    // The number in another field than the one its bookings read.
    const elsewhere = (0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_colour`);
    strict_1.default.match(problem([
        ...without((0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`)).filter(({ to }) => to !== elsewhere),
        { to: (0, part_for_record_designs_js_1.field)(`${made_unit_designs_js_1.UNIT}_name`), from: (0, part_for_record_designs_js_1.field)(`${finish_designs_js_1.FINISHED}_name`) },
        { to: elsewhere, from: (0, part_for_record_designs_js_1.field)(`${finish_designs_js_1.FINISHED}_lines_lot_or_serial_number`) },
    ]), /its Name is the lot or serial number of the finished line/u);
    // Its own lines would keep it from being archived.
    strict_1.default.match(problem(all, {
        lines: {
            toRelationId: (0, part_for_record_designs_js_1.relation)(`${finish_designs_js_1.FINISHED}_lines_parent`),
            fromRelationId: (0, part_for_record_designs_js_1.relation)(`${finish_designs_js_1.FINISHED}_lines_parent`),
            of: 'record',
            map: [{ to: 'x.y:field.a', from: 'x.y:field.b' }],
        },
    }), /starts without lines/u);
});
(0, node_test_1.default)('the approver reads who, what and how it is undone', () => {
    const text = (0, opened_record_js_2.openedRecordLines)((0, three_in_one_setup_js_1.normalized)(base), (0, three_in_one_setup_js_1.normalized)(made)).join(' ');
    strict_1.default.match(text, /When a person confirms Put into stock on a Finished goods, the same confirmation also makes one Equipment record of the finished piece/u);
    strict_1.default.match(text, /for an item followed by unit/u);
    strict_1.default.match(text, /Colour of the Jobs into Colour/u);
    strict_1.default.match(text, /taken out of stock again, the record is archived with them\. While it is booked or another record names it, they stay in stock/u);
    strict_1.default.match(text, /their own permission for every part/u);
    strict_1.default.match(text, /Nothing is posted for the record/u);
    strict_1.default.equal((0, part_for_record_designs_js_1.entity)(made_unit_designs_js_1.UNIT), 'northstar.app:entity.custom_equipment');
});
