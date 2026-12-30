"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.moverOf = exports.moving = void 0;
exports.movingDraft = movingDraft;
exports.movingButton = movingButton;
/**
 * BATCH-279 (test cases only, no business word in code): the button that moves
 * lines (LINES-MOVE-1) on the two trades of LINES-FOLLOW-1.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const line_move_draft_js_1 = require("../../packages/customization/src/line-move-draft.js");
const lines_mover_js_1 = require("./lines-mover.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
/** What the form of Customize sends for lines of this type. */
function movingDraft(design, record, lines) {
    const targets = (0, line_move_draft_js_1.lineMoveTargets)((0, three_in_one_setup_js_1.normalized)(design));
    const own = targets.find((one) => one.entity === record && one.lines === lines);
    strict_1.default.ok(own, `lines of ${record} are not offered`);
    return (0, line_move_draft_js_1.draftLineMove)(targets, 'Move chosen lines', {
        lines: own.lines,
        whenStates: own.stages.map((stage) => stage.id),
    });
}
/** The design with that button on a record type. */
const moving = (design, type) => (0, part_for_record_designs_js_1.changed)(design, movingDraft(design, (0, part_for_record_designs_js_1.entity)(type), (0, part_for_record_designs_js_1.relation)(`${type}_lines_parent`)));
exports.moving = moving;
/** The action of that button. */
function movingButton(authored, type) {
    const found = authored.operations.find(({ operationId }) => new RegExp(`${type}_move_.*_generate$`, 'u').test(operationId));
    strict_1.default.ok(found, 'no such button');
    return found.operationId;
}
/** Reads what the button does, then says yes to exactly that. */
const moverOf = (w, authored, type) => (0, lines_mover_js_1.linesMover)(w.runtime, movingButton(authored, type), async (id) => (await w.world.read(type, id)).revision);
exports.moverOf = moverOf;
