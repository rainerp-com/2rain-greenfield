"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stockMoves = stockMoves;
/** LINES-MOVE-1: the workshop of PROOF-2 with the button that moves tasks:
 * read what a move does, then say yes to exactly that; and what is held. */
const lines_mover_js_1 = require("./lines-mover.js");
const lines_move_stock_steps_js_1 = require("./lines-move-stock-steps.js");
const proof2_make_build_js_1 = require("./proof2-make-build.js");
const proof_names_js_1 = require("./proof-names.js");
function stockMoves(w) {
    const { review, confirm, move } = (0, lines_mover_js_1.linesMover)(w.app.runtime, `${proof_names_js_1.N}operation.${lines_move_stock_steps_js_1.MOVE_TASKS}`, (id) => w.revision(proof2_make_build_js_1.JOB, id));
    const task = (job, n, what) => w.create(proof2_make_build_js_1.TASK, { line_number: String(n), task: what }, { parent: job });
    const part = (job, n, product, needed, of) => w.create(proof2_make_build_js_1.PART, {
        line_number: String(n),
        description: `Part ${String(n)}`,
        needed,
        charge: '0',
    }, { parent: job, product, for_task: of });
    /** What is held for a record: "line quantity", and for all together. */
    const held = async (id) => (await w.world.list(`${proof_names_js_1.N}query.reservation_list`, {}))
        .filter(({ values }) => values[(0, proof_names_js_1.field)('reservation_held_for_record')] === id &&
        ['active', 'partially_consumed'].some((state) => String(values[(0, proof_names_js_1.field)('reservation_state')]).endsWith(state)))
        .map(({ values }) => ({
        line: String(values[(0, proof_names_js_1.field)('reservation_held_for_line')]),
        quantity: Number(values[(0, proof_names_js_1.field)('reservation_quantity')]),
    }));
    const heldSum = async (id) => (await held(id)).reduce((sum, one) => sum + one.quantity, 0);
    /** The record that this name was given, whatever it is called in the list. */
    const named = async (name) => (await w.world.list(`${proof_names_js_1.N}query.${proof2_make_build_js_1.JOB}_list`, {})).find(({ values }) => values[(0, proof_names_js_1.field)(`${proof2_make_build_js_1.JOB}_name`)] === name)?.recordId;
    return { review, confirm, move, task, part, held, heldSum, named };
}
