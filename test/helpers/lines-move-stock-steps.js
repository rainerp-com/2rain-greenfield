"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_MOVE_STEPS = exports.MOVE_TASKS = void 0;
/**
 * LINES-MOVE-1: the workshop of PROOF-2, whose parts are held when a work
 * order opens and cost it when they are taken, with a link of each part to
 * its task and the button that moves tasks. Every step is a change of
 * Customize; nothing of it is known to the program.
 */
const line_move_draft_js_1 = require("../../packages/customization/src/line-move-draft.js");
const made_plan_js_1 = require("./made-plan.js");
const proof2_make_build_js_1 = require("./proof2-make-build.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.MOVE_TASKS = 'custom_jobs_move_jobs_tasks_generate';
exports.STOCK_MOVE_STEPS = [
    ...proof2_make_build_js_1.BUILD_STEPS,
    {
        name: 'What a work order is planned to cost is kept when it opens',
        draft: () => made_plan_js_1.KEEPING,
    },
    {
        name: 'A part names its task',
        draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_build_js_1.PART), 'For task', (0, proof_names_js_1.entity)(proof2_make_build_js_1.TASK), false),
    },
    {
        name: 'Tasks go to another work order',
        draft: (authored) => {
            const targets = (0, line_move_draft_js_1.lineMoveTargets)((0, three_in_one_setup_js_1.normalized)(authored));
            const tasks = targets.find((one) => one.entity === (0, proof_names_js_1.entity)(proof2_make_build_js_1.JOB) &&
                one.lines === (0, proof_names_js_1.relation)(`${proof2_make_build_js_1.TASK}_parent`));
            return (0, line_move_draft_js_1.draftLineMove)(targets, 'Move chosen lines', {
                lines: tasks.lines,
                whenStates: tasks.stages.map((stage) => stage.id),
            });
        },
    },
];
