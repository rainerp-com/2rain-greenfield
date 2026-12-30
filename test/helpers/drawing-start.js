"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startedDrawing = startedDrawing;
const index_js_1 = require("../../packages/customization/src/index.js");
const logic_block_js_1 = require("../../packages/postgres-provider/src/logic-block.js");
const logic_block_verification_js_1 = require("../../packages/postgres-provider/src/logic-block-verification.js");
/** A drawing begun from a list as Customize begins it, with its program made
 * from its code as drafting makes it. */
async function startedDrawing(authored, surfaceId, viewLabel, change = (block) => block) {
    const { lists } = (0, index_js_1.customizationTargets)(authored);
    const list = lists.find((one) => one.surfaceId === surfaceId);
    const surface = authored.surfaces.find((one) => one.surfaceId === surfaceId);
    const view = surface.list?.views.find(({ label }) => label === viewLabel) ?? null;
    const member = (0, index_js_1.logicBlockFromForm)((0, index_js_1.drawingStart)({ surfaceId, label: list.label, columns: list.savedView.columns }, view));
    if (typeof member === 'string')
        throw new Error(member);
    const block = change(member.block);
    const check = await (0, logic_block_js_1.checkLogicBlock)(block);
    if (check.status !== 'passed')
        throw new Error((0, logic_block_js_1.logicBlockCheckIssues)(check).join(' '));
    const drafted = (0, index_js_1.draftedDrawing)(authored, {
        kind: 'saveLogicBlock',
        block: (0, logic_block_verification_js_1.withCompiledLogicBlock)(block, check),
    });
    if (drafted.status !== 'drafted')
        throw new Error(drafted.message);
    return drafted.change;
}
