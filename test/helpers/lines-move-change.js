"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moveChange = void 0;
/** LINES-MOVE-1: the change that adds the button, for tests with and without a
 * database. */
const line_move_draft_js_1 = require("../../packages/customization/src/line-move-draft.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
/** The change that adds the button, drafted as its form does; by default in
 * every stage in which the lines can be edited. */
const moveChange = (authored, record, lines, stages) => {
    const targets = (0, line_move_draft_js_1.lineMoveTargets)((0, three_in_one_setup_js_1.normalized)(authored));
    const one = targets.find((t) => t.entity === record && t.lines === lines);
    if (!one)
        throw new Error(`no lines to move on ${record}`);
    return (0, line_move_draft_js_1.draftLineMove)(targets, 'Move chosen lines', {
        lines,
        whenStates: one.stages
            .map(({ id }) => id)
            .filter((id) => !stages || stages.some((s) => id.endsWith(`_${s}`))),
    });
};
exports.moveChange = moveChange;
