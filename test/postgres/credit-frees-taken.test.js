"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-617 (estimate 150 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, for deliveries: 7 taken at 5.00 were billed at
 * 35.00 and credited whole because of a wrong price. "Bill it again" bills what
 * is still out, once; goods that are all back are not asked about.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_frees_world_js_1 = require("../helpers/credit-frees-world.js");
const taken_billing_fixture_js_1 = require("../helpers/taken-billing-fixture.js");
const taken_credit_world_js_1 = require("../helpers/taken-credit-world.js");
(0, node_test_1.default)('deliveries billed again after a whole credit', { timeout: 900_000 }, (t) => (0, taken_credit_world_js_1.withCreditedBills)('credit-frees-taken', async (company) => {
    const { pool, billLines, runtime, scope, confirm, partBack, press, refusal, shown, issue, net, credit, voided, billedSeven, take, } = company;
    const { review, issued } = (0, credit_frees_world_js_1.answering)(runtime, taken_credit_world_js_1.CREDIT, scope[2]);
    const amounts = async (sold) => {
        const { documentId } = await press(sold.id);
        return {
            bill: documentId,
            lines: (await shown(documentId)).map(([, amount]) => amount).sort(),
        };
    };
    await t.test('the whole amount: 35.00 again, once', async () => {
        const sold = await billedSeven('Order 1');
        const before = await net();
        await issued(await credit(sold.bill, sold.billLine, '35'), 'bill');
        const again = await amounts(sold);
        strict_1.default.deepEqual(again.lines, ['35.00'], 'the delivery was not free');
        await issue(again.bill, '35');
        strict_1.default.equal(await net(), before);
        strict_1.default.match(await refusal(press(sold.id)), /Nothing new to bill/u);
    });
    await t.test('all 7 credited by quantity while they are out: billed again too', async () => {
        const sold = await billedSeven('Order 2');
        await issued(await credit(sold.bill, sold.billLine, '35', '7'), 'bill');
        strict_1.default.deepEqual((await amounts(sold)).lines, ['35.00']);
    });
    await t.test('2 came back, all is credited: the 5 still out are due', async () => {
        const sold = await billedSeven('Order 3');
        await partBack(sold.id, sold.slip, '2');
        const all = await credit(sold.bill, sold.billLine, '35');
        await issued(all, 'bill');
        await take(sold, '3');
        const again = await amounts(sold);
        strict_1.default.deepEqual(again.lines, ['15.00', '25.00']);
        // The credit cannot go while the 7 are billed again.
        strict_1.default.match(await refusal(voided(taken_credit_world_js_1.CREDIT, all)), /creditVoidBilledAgain|billed twice/u);
        await issue(again.bill, '40');
        await voided(taken_billing_fixture_js_1.BILL, again.bill);
        strict_1.default.equal(await refusal(voided(taken_credit_world_js_1.CREDIT, all)), 'accepted');
    });
    await t.test('goods that are all back: nothing is asked, and nothing is due', async () => {
        const sold = await billedSeven('Order 4');
        await partBack(sold.id, sold.slip, '7');
        const back = await credit(sold.bill, sold.billLine, '35', '7');
        await review(back, 'ask');
        await confirm(taken_credit_world_js_1.issueCredit, back);
        strict_1.default.match(await refusal(press(sold.id)), /Nothing/u);
        // Sent again they are billed, and the credit cannot be voided any more.
        await take(sold, '3');
        strict_1.default.deepEqual((await amounts(sold)).lines, ['15.00']);
        strict_1.default.notEqual(await refusal(voided(taken_credit_world_js_1.CREDIT, back)), 'accepted');
    });
    await t.test('Issue of the new draft beside the void of the credit, both ways round: no deadlock, billed once', async () => {
        const deadlocks = async () => Number((await pool.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n);
        const waiting = async (count) => {
            for (let turn = 0; turn < 400; turn += 1) {
                const { rows } = await pool.query("SELECT count(*)::integer AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
                if (rows[0].n >= count)
                    return;
                await new Promise((resolve) => setTimeout(resolve, 25));
            }
            strict_1.default.fail(`${String(count)} never waited`);
        };
        const before = await deadlocks();
        for (const issueFirst of [true, false]) {
            const sold = await billedSeven(`Order X${String(issueFirst)}`);
            const all = await credit(sold.bill, sold.billLine, '35');
            await issued(all, 'bill');
            const again = await amounts(sold);
            const [line] = await billLines(again.bill);
            // The key of the order line is held until both wait in their turn.
            const holder = await pool.connect();
            const presses = [
                () => refusal(issue(again.bill, '35')),
                () => refusal(voided(taken_credit_world_js_1.CREDIT, all)),
            ];
            if (!issueFirst)
                presses.reverse();
            const both = [];
            try {
                await holder.query('BEGIN');
                await holder.query(`SELECT pg_advisory_xact_lock(hashtextextended('northstar.openitem.origin:' || tenant_id || ':' || environment_id || ':' || origin_line_id, 0))
               FROM platform.open_item_supplied_lines WHERE line_id=$1`, [line.id]);
                both.push(presses[0]());
                await waiting(1);
                both.push(presses[1]());
                await waiting(2);
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
            const answers = await Promise.all(both);
            if (!issueFirst)
                answers.reverse();
            // The draft bills the goods again, so the void waits for it to go.
            strict_1.default.equal(answers[0], 'accepted', answers.join(' | '));
            strict_1.default.match(answers[1], /creditVoidBilledAgain|billed twice/u);
            strict_1.default.doesNotMatch(answers.join(' '), /deadlock|40P01/iu);
            // The void sees the draft either way, and never lets both stand.
            const { rows } = await pool.query(`SELECT 1 FROM platform.open_item_supplied_lines
            WHERE origin_line_id=$1 AND released_at IS NULL`, [sold.lines[0]]);
            strict_1.default.equal(rows.length, 1, 'the goods stand on two bills');
        }
        await new Promise((resolve) => setTimeout(resolve, 1_200));
        strict_1.default.equal(await deadlocks(), before, 'one of the two was ended');
    });
}));
