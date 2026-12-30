"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-347 (estimate 334 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL (design read, D1): a value that may not change
 * is not filled in either. Old lines whose field is empty stand on a drafted
 * and on an issued invoice; they are saved for another reason, and nothing
 * else moves. Where one of the owner's rules refuses what would be filled in,
 * the save does what it did before. After a void the line is filled again.
 *
 * Jobs, their lines and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const proof_world_js_1 = require("../helpers/proof-world.js");
const starting_billed_steps_js_1 = require("../helpers/starting-billed-steps.js");
(0, node_test_1.default)('what stands on an invoice is not filled in', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('starting-billed', starting_billed_steps_js_1.SETUP, async (w) => {
    await w.books();
    const client = (0, node_crypto_1.randomUUID)();
    await w.press('custom_client_create', {
        recordId: client,
        values: {
            [`${starting_billed_steps_js_1.N}field.custom_client_name`]: 'Acme',
            [`${starting_billed_steps_js_1.N}field.custom_client_agreed_rate`]: '85',
        },
        relations: {},
    });
    const today = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const job = await w.create('custom_job', { name: 'Pump', currency: 'CAD' }, { client });
    let lines = 0;
    const line = (values = {}) => {
        lines += 1;
        return w.create(starting_billed_steps_js_1.LINES, {
            line_number: String(lines),
            item: 'Labour',
            done_on: today,
            amount: '150',
            ...values,
        }, { parent: job, client });
    };
    const bill = async () => {
        const done = await w.press('custom_job_invoice_generate', await w.onRecord('custom_job', job));
        return done.capabilityResult.documentId;
    };
    const amounts = async (invoice) => (await w.linesOf('custom_invoice', invoice)).map(({ values }) => Number(values[`${starting_billed_steps_js_1.N}field.custom_invoice_lines_amount`]));
    const read = async (id) => {
        const { values } = await w.world.read(starting_billed_steps_js_1.LINES, id);
        const rate = values[starting_billed_steps_js_1.RATE];
        return {
            rate: rate === null || rate === undefined ? null : Number(rate),
            amount: Number(values[`${starting_billed_steps_js_1.N}field.${starting_billed_steps_js_1.LINES}_amount`]),
            note: values[`${starting_billed_steps_js_1.N}field.${starting_billed_steps_js_1.LINES}_note`],
        };
    };
    const issued = await line();
    const invoice = await bill();
    strict_1.default.equal(await w.issue('custom_invoice', invoice, today), 'succeeded');
    const drafted = await line();
    const draft = await bill();
    const free = await line();
    const capped = await line({ highest_rate: '40' });
    await w.ship([starting_billed_steps_js_1.START]);
    await w.ship([starting_billed_steps_js_1.CEILING]);
    await t.test('saved for another reason, no amount moves', async () => {
        for (const [id, on] of [
            [issued, invoice],
            [drafted, draft],
        ]) {
            await w.edit(starting_billed_steps_js_1.LINES, id, { note: 'Checked' });
            strict_1.default.deepEqual(await read(id), {
                rate: null,
                amount: 150,
                note: 'Checked',
            });
            strict_1.default.deepEqual(await amounts(on), [150]);
        }
    });
    await t.test('one on no invoice is filled in', async () => {
        await w.edit(starting_billed_steps_js_1.LINES, free, { highest_rate: '90', note: 'Checked' });
        strict_1.default.equal((await read(free)).rate, 85);
    });
    await t.test('a rule of the owner refuses the value, not the save', async () => {
        await w.edit(starting_billed_steps_js_1.LINES, capped, { note: 'Checked' });
        strict_1.default.deepEqual(await read(capped), {
            rate: null,
            amount: 150,
            note: 'Checked',
        });
        // Typed by a person it is refused, as before.
        await strict_1.default.rejects(w.edit(starting_billed_steps_js_1.LINES, capped, { agreed_rate: '85' }), /above the highest rate/u);
    });
    await t.test('after a void the line is free again', async () => {
        strict_1.default.equal(await w.voided('custom_invoice', invoice), 'succeeded');
        await w.edit(starting_billed_steps_js_1.LINES, issued, { note: 'Voided', highest_rate: '90' });
        strict_1.default.equal((await read(issued)).rate, 85);
    });
}));
