"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HELD_STEPS = void 0;
exports.savedSteps = savedSteps;
const node_crypto_1 = require("node:crypto");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const LINES = `${part_for_record_designs_js_1.JOB}_lines`;
/** BATCH-273: the steps of a person whose lines need a worked-out quantity. */
function savedSteps(w) {
    const add = async (job, k, [item, fixed, each], 
    /** The first digit of its ID. */
    digit) => (await w.world.create(LINES, {
        line_number: String(k),
        description: 'Part',
        fixed,
        each_set: each ?? '0',
    }, { parent: job, product: item }, ...(digit ? [digit + (0, node_crypto_1.randomUUID)().slice(1)] : []))).recordId;
    const job = async (name, parts, ...moves) => {
        const { recordId } = await w.world.create(part_for_record_designs_js_1.JOB, { name, sets: '1' }, { customer: w.customer, location: w.main });
        const lines = [];
        for (const [k, part] of parts.entries())
            lines.push(await add(recordId, k + 1, part));
        for (const move of moves)
            await w.move(part_for_record_designs_js_1.JOB, recordId, move);
        return { recordId, lines };
    };
    const change = async (type, recordId, values) => w.succeeded(await w.world.invoke(`${type}_update`, {
        recordId,
        expectedRevision: (await w.world.read(type, recordId)).revision,
        patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, part_for_record_designs_js_1.field)(`${type}_${k}`), v])),
    }));
    const held = async (...lines) => {
        const found = [];
        for (const line of lines)
            found.push(await w.heldFor(line));
        return found;
    };
    return { add, job, change, held };
}
/** Deposits held for a project, which `STANDS_STEPS` leaves out. */
exports.HELD_STEPS = proof2_make_contract_js_1.CONTRACT_STEPS.filter(({ name }) => name === 'Deposits held for a project');
