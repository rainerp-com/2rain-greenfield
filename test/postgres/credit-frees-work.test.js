"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-595 (estimate 200 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, for clocked hours and shares of an agreed
 * price: whatever a void frees, a credit "billed again" frees, and nothing is
 * billed twice when that credit is voided.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const said = (run) => run.then(() => 'done', (error) => error.sentence ?? error.message);
(0, node_test_1.default)('hours and shares of a price', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('credit-frees-work', billed_stands_fixture_js_1.STANDS_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
    const { issued } = (0, credit_frees_world_js_1.answering)(w.app.runtime, billed_stands_fixture_js_1.CREDIT);
    const opened = async (...asked) => {
        const one = await o.repair(...asked);
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        return one;
    };
    /** All of a bill taken back, line by line, billed again. */
    const credited = async (bill, answer) => {
        const id = await w.create(billed_stands_fixture_js_1.CREDIT, { name: 'Credit', currency: 'CAD', document_date: (0, proof2_make_deal_js_1.day)() }, { customer: o.customer, invoice: bill });
        for (const [k, line] of (await w.linesOf(`${proof2_make_contract_js_1.BILL}_lines`, bill)).entries())
            await w.create(`${billed_stands_fixture_js_1.CREDIT}_lines`, {
                line_number: String(k + 1),
                item: 'Back',
                amount: String(Number(line.values[(0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_lines_amount`)])),
            }, { parent: id, invoice_line: line.recordId });
        const words = await said(issued(id, answer));
        return { id, words };
    };
    const voidCredit = async (id) => said(w.press(`${billed_stands_fixture_js_1.CREDIT}_action_void`, await w.onRecord(billed_stands_fixture_js_1.CREDIT, id, {})));
    const live = async (record) => (await w.pool.query(`SELECT 1 FROM platform.open_item_supplied_lines
            WHERE released_at IS NULL AND sources @> $1::jsonb`, [JSON.stringify([{ recordId: record }])])).rowCount;
    await t.test('hours: 128.00 again, with what was clocked since', async () => {
        const { id } = await opened('Hours', []);
        await o.clocked(id, 120);
        const first = await o.issue((await o.billTime(id)).documentId);
        strict_1.default.equal(await o.draftTotal(first), '128.00');
        const credit = await credited(first, 'bill');
        strict_1.default.equal(credit.words, 'done');
        await o.clocked(id, 60);
        const again = (await o.billTime(id)).documentId;
        strict_1.default.equal(await o.draftTotal(again), '192.00', 'the hours were not free');
        await o.issue(again);
        // Three hours are on the new bill, two of them on the credited one.
        strict_1.default.match(await voidCredit(credit.id), /would be billed twice/u);
        strict_1.default.equal(await o.voidSaid(again), 'done');
        strict_1.default.equal(await voidCredit(credit.id), 'done');
        const rest = (await o.billTime(id)).documentId;
        strict_1.default.equal(await o.draftTotal(rest), '64.00', 'hours billed twice');
    });
    await t.test('hours: the button and the void of the credit at once', async () => {
        for (let k = 0; k < 4; k += 1) {
            const { id } = await opened(`Hours ${String(k)}`, []);
            await o.clocked(id, 120);
            const bill = await o.issue((await o.billTime(id)).documentId);
            const credit = await credited(bill, 'bill');
            // More is clocked, so the new line has another key than the old one.
            await o.clocked(id, 60);
            const [undone] = await Promise.allSettled([
                voidCredit(credit.id),
                o.billTime(id),
            ]);
            const total = (await w.pool.query(`SELECT coalesce(sum(jsonb_array_length(jsonb_path_query_array(sources, '$[0].entries.keyvalue()'))),0)::text AS hours
               FROM platform.open_item_supplied_lines
              WHERE released_at IS NULL AND sources @> $1::jsonb`, [JSON.stringify([{ recordId: id }])])).rows[0].hours;
            strict_1.default.ok(Number(total) <= 2, `hours stand on two bills: ${total} ${JSON.stringify(undone)}`);
        }
    });
    await t.test('hours: two credits voided one after the other, with one entry more on the second bill', async () => {
        const { id } = await opened('Two credits', []);
        await o.clocked(id, 120);
        const first = await o.issue((await o.billTime(id)).documentId);
        const one = await credited(first, 'bill');
        await o.clocked(id, 60);
        const second = await o.issue((await o.billTime(id)).documentId);
        strict_1.default.equal(await o.draftTotal(second), '192.00');
        const two = await credited(second, 'bill');
        strict_1.default.equal(two.words, 'done');
        strict_1.default.equal(await voidCredit(one.id), 'done');
        strict_1.default.match(await voidCredit(two.id), /would be billed twice/u, 'two hours stand on two bills');
        strict_1.default.equal(await o.draftTotal((await o.billTime(id)).documentId), '64.00');
    });
    await t.test('shares: the last one is free again; an earlier one waits', async () => {
        const one = await opened('Shares', [], '1000');
        const first = await o.issue((await o.billAgreed(one, '40')).documentId);
        const rest = await o.issue((await o.billAgreed(one, '100')).documentId);
        const early = await credited(first, 'bill');
        strict_1.default.match(early.words, /^A later part of the agreed price of .+ is billed on .+\. Parts are taken back last first/u, 'an earlier share was freed under a later one');
        const late = await credited(rest, 'bill');
        strict_1.default.equal(late.words, 'done');
        const again = (await o.billAgreed(one, '100')).documentId;
        strict_1.default.equal(await o.draftTotal(again), '600.00');
        await o.issue(again);
        strict_1.default.match(await voidCredit(late.id), /would be billed twice/u);
        strict_1.default.equal(await live(one.line), 2);
    });
    await t.test('credited whole and free: the repair can be cancelled either way', async () => {
        const { id } = await opened('Cancelled', ['182']);
        const bill = await o.issue((await o.billCosts(id)).documentId);
        strict_1.default.equal((await credited(bill, 'bill')).words, 'done');
        strict_1.default.equal(await o.draftTotal((await o.billCosts(id)).documentId), '182.00');
    });
}));
