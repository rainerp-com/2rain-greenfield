"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-196 (estimate 430 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: goods and shares after "do not bill it again".
 * Such a line is billed for whatever would bill it, and 0.00 for whatever
 * gives back. By hand, at 20.00 each: 10 are 200.00, the 5 more 100.00, and
 * the 7 still out 140.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const let_go_shares_js_1 = require("../helpers/let-go-shares.js");
const let_go_js_1 = require("../helpers/let-go.js");
const postgres_js_1 = require("../helpers/postgres.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
const TWENTY = { quantity: '15', price: '20', total: '300', perSlip: '10' };
(0, node_test_1.default)('goods that came back after "do not bill it again"', { timeout: 900_000 }, () => (0, taken_credit_world_js_1.withCreditedBills)('money-asks-let-go-parts', async (w) => {
    const amounts = async (bill) => (await w.billLines(bill)).map((line) => line.amount).sort();
    const tenBilled = async (name) => {
        const sold = await w.order(name, [TWENTY]);
        const slip = await w.ship(sold.id);
        const bill = (await w.press(sold.id)).documentId;
        strict_1.default.deepEqual(await amounts(bill), ['200.00']);
        await w.issue(bill, '200');
        return { ...sold, slip, bill };
    };
    // The same without the void waits for a credit, as ever.
    const stands = await tenBilled('Stands');
    await w.partBack(stands.id, stands.slip, '3');
    await w.take(stands, '5');
    strict_1.default.match(await w.refusal(w.press(stands.id)), /so no more of this line is billed yet/u);
    const sold = await tenBilled('Let go');
    await (0, let_go_js_1.letGo)(w.world, taken_billing_fixture_js_1.BILL, sold.bill);
    strict_1.default.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);
    await w.partBack(sold.id, sold.slip, '3');
    await w.take(sold, '5');
    const notes = (await w.pageNotes(sold.id)).join(' ');
    strict_1.default.doesNotMatch(notes, /credit/iu, 'the page asks for a credit');
    const more = await w.press(sold.id);
    strict_1.default.deepEqual(await amounts(more.documentId), ['100.00']);
    strict_1.default.match(more.notes.join(' '), let_go_js_1.NOTHING_TO_CREDIT);
    strict_1.default.doesNotMatch(more.notes.join(' '), /charges? for them|Void/u);
    await w.issue(more.documentId, '100');
    strict_1.default.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);
    // Taken back: the 7 that are out, once; 240.00 in all.
    await (0, let_go_js_1.billAgain)(w.world, taken_billing_fixture_js_1.BILL, sold.bill);
    const after = await w.press(sold.id);
    strict_1.default.deepEqual(await amounts(after.documentId), ['140.00']);
    await w.issue(after.documentId, '140');
    strict_1.default.match(await w.refusal(w.press(sold.id)), /Nothing new to bill/u);
}));
(0, node_test_1.default)('a share and its deposit after "do not bill it again"', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('money-asks-let-go-shares', async ({ connection, pool }) => {
    const runtime = await (0, let_go_shares_js_1.startOn)(connection, 'money-asks-let-go-shares', [
        (0, billed_shares_fixture_js_1.types)(),
        (0, billed_shares_fixture_js_1.shares)(),
    ]);
    try {
        const w = await (0, billed_shares_world_js_1.sharesWorld)(runtime, pool, String(connection.database));
        const job = await w.project('Hall', [['Frame', '1000', '300']]);
        const first = (await w.press(job, ['40'])).documentId;
        strict_1.default.deepEqual((await w.billed(first)).map((l) => l[1]), ['400.00']);
        strict_1.default.equal(await w.issue(first, '400'), 'succeeded');
        strict_1.default.match(await w.page(job.id), /deposit to take off this bill CAD 120\.00/u);
        await (0, let_go_js_1.letGo)(w.world, 'custom_invoice', first);
        const page = await w.page(job.id);
        strict_1.default.doesNotMatch(page, /to take off this bill|Show open balances/u);
        strict_1.default.match(page, let_go_js_1.NOTHING_TO_CREDIT);
        strict_1.default.match(page, /CAD 120\.00 of the deposit is free, to be used on another bill or given back/u);
        // The rest is 600.00 with the other 180.00; nothing is billed twice.
        const rest = (await w.press(job, ['100'])).documentId;
        strict_1.default.deepEqual((await w.billed(rest)).map((l) => l[1]), ['600.00']);
        strict_1.default.equal(await w.issue(rest, '600'), 'succeeded');
        strict_1.default.match(await w.page(job.id), /deposit to take off this bill CAD 180\.00/u);
        strict_1.default.notEqual(await w.said(w.press(job, ['100'])), 'done');
        // BATCH-273: the 40 % is a share before the one that stands, so it is
        // freed after it, as a void of it would be.
        strict_1.default.match(await (0, let_go_js_1.billAgain)(w.world, 'custom_invoice', first).then(() => 'done', (error) => error.sentence ?? String(error)), /^A later part of the agreed price of Hall is billed on .+\. Parts are taken back last first: void that one before this is billed again/u, '“Bill it again” freed a share while a later share of the same price stands');
        strict_1.default.notEqual(await w.said(w.press(job, ['100'])), 'done');
        await (0, let_go_js_1.voided)(w.world, 'custom_invoice', rest);
        await (0, let_go_js_1.billAgain)(w.world, 'custom_invoice', first);
        const again = (await w.press(job, ['100'])).documentId;
        strict_1.default.deepEqual((await w.billed(again)).map((l) => l[1]), ['1000.00']);
        strict_1.default.match(await w.page(job.id), /At most 0 % more|Nothing is left to bill/u);
    }
    finally {
        await runtime.close();
    }
}));
