"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-804 (estimate 240 s)
/**
 * APPROVED-AMOUNT-1, the next steps and the lines: a bill is made only from the
 * amount that was approved, by the button that collects records and by the one
 * that bills a record's lines; and no writer of a line changes the total its
 * record was approved by. Invented names and amounts. Controls:
 * test/evidence/APPROVED-AMOUNT-1.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const approved_amount_js_1 = require("../../packages/postgres-provider/src/approved-amount.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approved_amount_design_js_1 = require("../helpers/approved-amount-design.js");
const approved_amount_world_js_1 = require("../helpers/approved-amount-world.js");
const CLIENT = 'custom_client';
const INVOICE = 'custom_invoice';
const NOW = /^MODULE_APPROVED_AMOUNT_KEPT: Approved at 980\.00 by Lea Lead, now 1,020\.00\. Nothing was made from it\. Take the approval back and ask for it again\./u;
(0, node_test_1.default)('a bill is made from the amount that was approved, and no line changes it', { timeout: 1_200_000 }, async (t) => {
    await (0, approved_amount_world_js_1.withApprovedAmounts)('approved-amount-billing', async (company) => {
        const { make, at, edit, press, approve, before, world, manager } = company;
        const client = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke(`${CLIENT}_create`, {
            recordId: client,
            values: { [`northstar.app:field.${CLIENT}_name`]: 'Ruben Oak' },
            relations: {},
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        const invoice = () => make(INVOICE, {
            name: 'I',
            currency: 'CAD',
            period_from: '2026-03-01',
            period_to: '2026-03-31',
        }, { client });
        await t.test('the button that collects records', async () => {
            const entry = async () => {
                const id = await make(approved_amount_design_js_1.TIME, {
                    name: 'Weld',
                    currency: 'CAD',
                    hours: '10',
                    rate: '98',
                    worked_on: '2026-03-10',
                }, { client });
                await approve(`${approved_amount_design_js_1.TIME}_action_approve`, approved_amount_design_js_1.TIME, id);
                strict_1.default.equal(Number(await at(approved_amount_design_js_1.TIME, id, 'fee')), 980);
                return id;
            };
            const collect = `${INVOICE}_collect_generate`;
            const id = await entry();
            strict_1.default.match(await edit(approved_amount_design_js_1.TIME, id, { rate: '102' }), new RegExp(`^${approved_amount_design_js_1.KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'));
            strict_1.default.equal(await press(collect, INVOICE, await invoice()), 'succeeded');
            const changed = await entry();
            await before(approved_amount_design_js_1.TIME, changed, 'rate', '102');
            await before(approved_amount_design_js_1.TIME, changed, 'fee', '1020');
            strict_1.default.match(await press(collect, INVOICE, await invoice()), NOW, 'APPROVED-AMOUNT-1 collect: 1,020.00 was billed on an approval of 980.00');
        });
        const job = async () => {
            const id = await make(approved_amount_design_js_1.JOB, { name: 'J', currency: 'CAD' }, { client });
            const line = await make(approved_amount_design_js_1.LINE, { line_number: '1', item: 'Weld', price: '980' }, { parent: id });
            await approve(`${approved_amount_design_js_1.JOB}_action_approve`, approved_amount_design_js_1.JOB, id);
            return { id, line };
        };
        await t.test('the button that bills lines', async () => {
            const bill = `${approved_amount_design_js_1.JOB}_invoice_generate`;
            strict_1.default.equal(await press(bill, approved_amount_design_js_1.JOB, (await job()).id), 'succeeded');
            const { id, line } = await job();
            await before(approved_amount_design_js_1.LINE, line, 'price', '1020');
            strict_1.default.match(await press(bill, approved_amount_design_js_1.JOB, id), NOW, 'APPROVED-AMOUNT-1 bill: 1,020.00 was billed on an approval of 980.00');
        });
        await t.test('a line in, changed, off, or moved', async () => {
            const { id, line } = await job();
            // Every door is shut already: the lines are edited in the first stage.
            strict_1.default.notEqual(await edit(approved_amount_design_js_1.LINE, line, { price: '1020' }), 'succeeded');
            strict_1.default.notEqual(await press(`${approved_amount_design_js_1.LINE}_archive`, approved_amount_design_js_1.LINE, line), 'succeeded');
            await strict_1.default.rejects(make(approved_amount_design_js_1.LINE, { line_number: '2', item: 'X', price: '40' }, { parent: id }));
            strict_1.default.equal(Number(await at(approved_amount_design_js_1.JOB, id, 'total')), 980);
            // And whoever writes a line past that, the writers themselves ask.
            const other = await make(approved_amount_design_js_1.JOB, { name: 'O', currency: 'CAD' }, { client });
            const stray = await make(approved_amount_design_js_1.LINE, { line_number: '1', item: 'Y', price: '40' }, { parent: other });
            const table = (0, storage_js_1.physicalNameFor)('table', (0, approved_amount_design_js_1.entity)(approved_amount_design_js_1.LINE));
            const price = (0, storage_js_1.physicalNameFor)('column', `northstar.app:field.${approved_amount_design_js_1.LINE}_price`);
            const write = (of, 
            /** Its record is this column of the line. */
            sql, values) => manager(async (view) => {
                const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
                return (0, request_context_js_1.withTrustedRequestTransaction)(company.runtimePool, context, async (db) => {
                    const storage = await (0, module_runtime_interpreter_js_1.loadPinnedStorageTarget)(db, { view, context }, () => undefined);
                    await (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(db, async () => {
                        const kept = await (0, approved_amount_js_1.keepApprovedAmount)(db, { view, storage }, storage.entities.find(({ entityId }) => entityId === (0, approved_amount_design_js_1.entity)(approved_amount_design_js_1.LINE)), { ...of, company: agent_world_js_1.COMPANY });
                        const { rowCount } = await db.query(sql(storage.relations.find((one) => one.relationId === (0, approved_amount_design_js_1.relation)(`${approved_amount_design_js_1.LINE}_parent`)).relationColumn.physicalName), [...values]);
                        strict_1.default.equal(rowCount, 1);
                        await kept();
                    });
                });
            }).then(() => 'written', (error) => String(error.code ?? error));
            strict_1.default.equal(await write({ recordId: line }, () => `UPDATE north_star_module.${table} SET ${price} = 1020 WHERE record_id = $1`, [line]), approved_amount_design_js_1.KEPT, 'APPROVED-AMOUNT-1 line: a line took a job from 980.00 to 1,020.00');
            strict_1.default.equal(await write({ recordId: line }, () => `UPDATE north_star_module.${table} SET archived_at = clock_timestamp() WHERE record_id = $1`, [line]), approved_amount_design_js_1.KEPT);
            strict_1.default.equal(await write({ recordId: stray, into: id }, (parent) => `UPDATE north_star_module.${table} SET ${parent} = $2 WHERE record_id = $1`, [stray, id]), approved_amount_design_js_1.KEPT, 'APPROVED-AMOUNT-1 line in: a line that joined an approved job was not asked about');
            // A line of a job that is not approved is nobody's business.
            strict_1.default.equal(await write({ recordId: stray }, () => `UPDATE north_star_module.${table} SET ${price} = 50 WHERE record_id = $1`, [stray]), 'written');
        });
    }, approved_amount_design_js_1.billing);
});
