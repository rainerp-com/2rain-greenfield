"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.works = works;
exports.markedFree = markedFree;
exports.onOurOwn = onOurOwn;
/**
 * PROOF-2, SCENARIOS-REPAIR.md S7 and S12, over `proof2-repair-own-steps.ts`:
 * a job on a machine of our own, and a job marked free of charge, with the
 * bill buttons really pressed. Every figure is the scenario's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof2_repair_own_steps_js_1 = require("./proof2-repair-own-steps.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const STOCK = (0, index_js_1.deriveLineStockIds)((0, proof_names_js_1.entity)(proof2_repair_own_steps_js_1.OWN_LINE));
const SLIP = `${proof2_repair_own_steps_js_1.OWN_LINE}_stock_slip`;
const local = (operationId) => operationId.split(':operation.')[1];
const PARTS = `${proof2_repair_own_steps_js_1.OWN}_job_invoice_generate`;
const HOURS = `${proof2_repair_own_steps_js_1.OWN}_job_invoice_time_generate`;
/** The works of this company, once its stock accounts name their two moves. */
async function works(w) {
    await w.stockAccounts(local(STOCK.issueOperationId), '5000');
    await w.stockAccounts(local(STOCK.returnOperationId), '5000');
    let rated = false;
    /** A work with so many filters at 18.00 and so long at 64.00 an hour, taken
     * and clocked; twenty filters at 7.50 were bought for it. */
    const made = async (name, needed, minutes, values, customer) => {
        const filter = await w.item(`Filter ${name}`);
        await w.buy(filter, '20', '7.5');
        const id = await w.create(proof2_repair_own_steps_js_1.OWN, { name, currency: 'CAD', hour_price: '64', ...values }, { location: w.main, ...(customer && { customer }) });
        await w.create(proof2_repair_own_steps_js_1.OWN_LINE, {
            line_number: '1',
            description: 'Filter',
            needed,
            normal_price: '18',
        }, { parent: id, product: filter });
        const slip = (await w.press(local(STOCK.takeOperationId), { recordId: id }))
            .readBack.recordId;
        await w.post(local(STOCK.issueOperationId), slip);
        // Pay rates are kept for each kind of record: one for the works too.
        if (!rated)
            await w.payRate(id, '30', undefined, proof2_repair_own_steps_js_1.OWN);
        rated = true;
        await w.clocked(id, minutes, proof2_repair_own_steps_js_1.OWN);
        return { id, filter, slip };
    };
    const cost = async (id) => {
        const page = await w.recordPage(proof2_repair_own_steps_js_1.OWN, id);
        return {
            parts: /Other cost Cost CAD [\d,.]+ ([\d,.]+)/u.exec(page)?.[1] ?? page,
            labour: /Labour \(not posted\) CAD ([\d,.]+)/u.exec(page)?.[1] ?? page,
        };
    };
    /** Both bill buttons: what each says, and the draft they made. */
    const bill = async (id) => {
        const said = [];
        let draft = null;
        for (const button of [PARTS, HOURS]) {
            const { answer, words } = await w
                .press(button, await w.onRecord(proof2_repair_own_steps_js_1.OWN, id))
                .then((done) => {
                const { documentId, notes } = done.capabilityResult;
                return { answer: documentId, words: (notes ?? []).join(' ') };
            }, (error) => ({ answer: null, words: error.message }));
            draft = answer ?? draft;
            said.push(words);
        }
        return { said, draft };
    };
    const putBack = async (slip, quantity) => {
        const [line] = await w.world.list(`${proof_names_js_1.N}query.${SLIP}_lines_list`, {
            parentScope: {
                recordId: slip,
                relationId: (0, proof_names_js_1.relation)(`${SLIP}_lines_parent`),
            },
        });
        const back = await w.press(local(STOCK.putBackOperationId), {
            recordId: slip,
            quantities: [{ lineId: line.recordId, quantity }],
            sendAgain: false,
        });
        await w.post(local(STOCK.returnOperationId), back.readBack.recordId);
    };
    return { made, cost, bill, putBack };
}
const invoices = async (w) => (await w.all(proof_jobs_js_1.BILL)).length;
/** S12 with the mark on the job. */
async function markedFree(w, own) {
    const owed = await w.owed();
    const before = await invoices(w);
    const { id, filter } = await own.made('S12 free', '3', 120, { free_of_charge: '1' }, w.customer);
    const { said, draft } = await own.bill(id);
    strict_1.default.equal(draft, null, 'a free job was billed');
    strict_1.default.equal(await invoices(w), before);
    strict_1.default.equal(await w.owed(), owed);
    strict_1.default.equal(await w.shelf(filter), '17 / 127.50');
    strict_1.default.deepEqual(await own.cost(id), { parts: '22.50', labour: '60.00' });
    strict_1.default.match(said.join(' '), /Filter on S12 free is 0\.00 and was not billed\. Nothing new to bill .*1 time entry comes to 0\.00 and was not billed\./u);
    // Undo: the mark taken off before anything is billed.
    await w.edit(proof2_repair_own_steps_js_1.OWN, id, { free_of_charge: null });
    const after = await own.bill(id);
    strict_1.default.ok(after.draft, after.said.join(' | '));
    strict_1.default.equal(await w.totalOf(proof_jobs_js_1.BILL, after.draft), '182.00');
}
/** S7 on a machine of our own: no customer, a cost, and no invoice. */
async function onOurOwn(w, own) {
    const before = await invoices(w);
    const { id, filter, slip } = await own.made('S7 ours', '1', 60, {
        for: `${proof_names_js_1.N}option.${proof2_repair_own_steps_js_1.OWN}_for_ourselves`,
    });
    strict_1.default.deepEqual(await own.cost(id), { parts: '7.50', labour: '30.00' });
    const { said, draft } = await own.bill(id);
    strict_1.default.equal(draft, null, 'a job on our own machine was billed');
    for (const one of said)
        strict_1.default.match(one, /has no customer or currency to bill\./u);
    strict_1.default.equal(await invoices(w), before);
    // Undo: the filter back on the shelf.
    await own.putBack(slip, '1');
    strict_1.default.equal(await w.shelf(filter), '20 / 150.00');
}
