"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-609 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: a section without a work order of its own is
 * started, finished and billed, and its margin is its own. It starts because a
 * line for it stands on an open work order, wherever that is.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const parts_by_section_js_1 = require("../helpers/parts-by-section.js");
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
(0, node_test_1.default)('a section on a shared work order is started, finished and billed', (t) => (0, proof2_make_open_js_1.withMakeWorld)('parts-by-section-billed', parts_by_section_js_1.SECTION_BILL_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    const { project, line, parts } = (0, parts_by_section_js_1.sectionWorld)(w);
    const bracket = await w.item('BRACKET');
    await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await project('Stairs');
    const section = async (name, agreed) => {
        const id = await w.create(proof2_make_build_js_1.SECTION, { name, currency: 'CAD' }, { project: p, customer: w.customer });
        const price = await w.create(parts_by_section_js_1.SECTION_PRICE, { line_number: '1', what: name, agreed }, { parent: id });
        return { id, price };
    };
    const frame = await section('Frame', '900');
    const gate = await section('Gate', '600');
    // The one work order names the frame; the gate has none of its own.
    const job = await w.job('W-1', [], {}, { project: p, main_section: frame.id }, false);
    const start = async (id) => w.tried(`${proof2_make_build_js_1.SECTION}_action_start_work`, await w.onRecord(proof2_make_build_js_1.SECTION, id));
    await t.test('before its work order is open the gate does not start, and says why', async () => {
        strict_1.default.match(await start(gate.id), /MODULE_TRANSITION_GUARD_REFUSED/u);
        await line(job.id, 1, bracket, '3', frame.id);
        await line(job.id, 2, bracket, '1', gate.id);
        strict_1.default.match(await start(gate.id), /W-1 .*Draft|Draft/u);
    });
    await t.test('once it is open the gate starts, and a section no line names does not', async () => {
        await w.move(proof2_make_build_js_1.JOB, job.id, 'open');
        strict_1.default.equal(await start(gate.id), 'succeeded');
        const none = await section('Rail', '100');
        strict_1.default.match(await start(none.id), /MODULE_TRANSITION_GUARD_REFUSED/u);
    });
    await t.test('the gate is finished and billed: 600.00 less its own 7.25 is 592.75', async () => {
        await w.take(job.id);
        await w.move(proof2_make_build_js_1.SECTION, gate.id, 'finish');
        const bill = (await w.press(`${proof2_make_build_js_1.SECTION}_customer_invoices_generate`, {
            ...(await w.onRecord(proof2_make_build_js_1.SECTION, gate.id)),
            shares: [{ lineId: gate.price, upTo: '100' }],
        })).capabilityResult;
        await w.edit(proof2_make_build_js_1.TYPES.invoice, bill.documentId, {
            document_date: (0, proof2_make_world_js_1.day)(),
        });
        await w.posted(`${proof2_make_build_js_1.TYPES.invoice}_action_issue`, bill.documentId);
        strict_1.default.match(await w.page(proof2_make_build_js_1.SECTION, gate.id), /Parts of its lines All cost Margin CAD 600\.00 0\.00 7\.25 7\.25 592\.75/u);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.SECTION, frame.id), ['21.75']);
        strict_1.default.deepEqual(await parts(proof2_make_build_js_1.JOB, job.id), ['29.00']);
    });
}));
