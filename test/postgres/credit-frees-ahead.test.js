"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-656 (estimate 160 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: rent of 1,000.00 and its waiver of 12 %,
 * 120.00, stand on two lines of one invoice. A credit of one line frees only
 * that line, and what is due for it now is billed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const NS = 'northstar.app:';
const CREDIT = 'custom_hire_credit';
(0, node_test_1.default)('a repeating bill of two lines', { timeout: 900_000 }, (t) => (0, credit_ahead_world_js_1.withAheadHires)('credit-frees-ahead', credit_ahead_world_js_1.AHEAD, async (w) => {
    const { issued } = (0, credit_frees_world_js_1.answering)(w.hires.app.runtime, CREDIT);
    const credit = async (on, takes, answer) => {
        const id = (0, node_crypto_1.randomUUID)();
        const field = (name) => `${NS}field.${CREDIT}_${name}`;
        await w.books.invoke(CREDIT + '_create', {
            recordId: id,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [field('name')]: 'Wrong',
                [field('currency')]: 'CAD',
                [field('document_date')]: '2026-06-02',
            },
            relations: {
                [`${NS}relation.${CREDIT}_customer`]: on.customerId,
                [`${NS}relation.${CREDIT}_invoice`]: on.invoice,
            },
        });
        for (const [k, [line, amount]] of takes.entries())
            await w.books.invoke(CREDIT + '_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field('lines_amount')]: amount,
                    [field('lines_line_number')]: String(k + 1),
                },
                relations: {
                    [`${NS}relation.${CREDIT}_lines_parent`]: id,
                    [`${NS}relation.${CREDIT}_lines_invoice_line`]: line,
                },
            });
        await issued(id, answer);
        return id;
    };
    /** What stands billed: lines a void or a credit freed are left out. */
    const standing = async (on) => {
        const lines = await on.lines();
        const { rows } = await w.hires.pool.query(`SELECT line_id::text AS id FROM platform.open_item_supplied_lines
          WHERE released_at IS NULL AND line_id = ANY($1::uuid[])`, [lines.map(({ line }) => line)]);
        return lines.filter(({ line }) => rows.some(({ id }) => id === line));
    };
    const billed = async (on) => (await standing(on)).map((line) => line.cents).sort();
    await t.test('both lines: 1,000.00 and 120.00 again', async () => {
        const on = await w.late(credit_ahead_world_js_1.AHEAD, 27);
        await credit(on, [
            [on.time.line, '1000'],
            [on.fee.line, '120'],
        ], 'bill');
        const { rowOf } = (0, ready_to_bill_js_1.readyPages)(w.hires, credit_ahead_world_js_1.AHEAD.local);
        const row = await rowOf(on);
        strict_1.default.equal(row?.title, 'Held', 'credited work is billed by a list');
        strict_1.default.match(row.says, /Invoice HI-\d+ was credited on \d+ \w+/u);
        await on.generate();
        strict_1.default.deepEqual(await billed(on), ['100000', '12000']);
        strict_1.default.match(await on.generate(), /Nothing|same|already/iu);
        strict_1.default.deepEqual(await billed(on), ['100000', '12000']);
    });
    await t.test('only the rent: the waiver stays billed', async () => {
        const on = await w.late(credit_ahead_world_js_1.AHEAD, 27);
        await credit(on, [[on.time.line, '1000']], 'bill');
        strict_1.default.deepEqual(await billed(on), ['12000']);
        await on.generate();
        strict_1.default.deepEqual(await billed(on), ['100000', '12000']);
        const lines = await standing(on);
        strict_1.default.equal(lines.find((l) => l.cents === '12000').invoice, on.invoice);
    });
    await t.test('back after 10 days: only what is due now, 700.00', async () => {
        const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
        await credit(on, [
            [on.time.line, '1000'],
            [on.fee.line, '120'],
        ], 'bill');
        await on.generate();
        strict_1.default.deepEqual(await billed(on), ['70000', '8400']);
    });
    await t.test('300.00 by the button, 700.00 by hand: 700.00 is due again, not 1,000.00', async () => {
        const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
        const { confirm } = await w.review(on);
        await confirm();
        await w.issueCredit(on);
        await credit(on, [
            [on.time.line, '700'],
            [on.fee.line, '84'],
        ], 'bill');
        await on.generate();
        strict_1.default.deepEqual(await billed(on), ['70000', '8400']);
    });
    await t.test('two periods billed, the first credited and never billed again: its credit may go', async () => {
        const on = await w.late(credit_ahead_world_js_1.AHEAD, 55, undefined, { periods: 2 });
        const lines = (await on.lines()).filter(({ invoice }) => invoice === on.invoices[0]);
        const id = await credit(on, lines.map(({ line, cents }) => [line, String(Number(cents) / 100)]), 'bill');
        strict_1.default.deepEqual(await billed(on), ['100000', '12000']);
        await w.voidUnused(id);
        strict_1.default.deepEqual(await billed(on), [
            '100000',
            '100000',
            '12000',
            '12000',
        ]);
    });
}));
