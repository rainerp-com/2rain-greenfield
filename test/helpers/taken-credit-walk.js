"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.walkOrder = walkOrder;
/**
 * BILL-TAKEN-1: one order of the generated walk (`taken-credit-model.ts`) on
 * PostgreSQL, held against the plain model after every turn. QUANTITY-1 walks
 * the same way and compares figures in `each`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const taken_billing_fixture_js_1 = require("./taken-billing-fixture.js");
const taken_credit_world_js_1 = require("./taken-credit-world.js");
const taken_credit_model_js_1 = require("./taken-credit-model.js");
async function walkOrder(company, seed, name, counts, answers, length = 16, each) {
    const { pool, scope, table, link, confirm, order, partBack, press, editLine, billLines, issue, credit, voided, take, } = company;
    const sold = await order(name, [
        { quantity: '10', price: '5', total: '50', perSlip: '1' },
    ]);
    const slips = [];
    const credits = [];
    let model = {
        ordered: 10,
        slips: [],
        claims: [],
        credits: [],
    };
    /** The same facts, read from the database, in the model's shape. */
    const stored = async () => {
        const claims = await pool.query(`SELECT p.parent AS slip, trim_scale(s.quantity)::text AS quantity, s.issued_at IS NOT NULL AS issued,
                      s.item_id::text AS item, s.line_id::text AS line
                 FROM platform.open_item_supplied_lines s
                 JOIN (SELECT record_id, ${link(`${taken_credit_world_js_1.SLIP}_lines_parent`)}::text AS parent FROM ${table(`${taken_credit_world_js_1.SLIP}_lines`)}) p
                   ON p.record_id = s.quantity_line_id
                WHERE s.tenant_id=$1 AND s.origin_line_id=$2 AND s.released_at IS NULL`, [scope[0], sold.lines[0]]);
        const freed = await pool.query(`SELECT credit_id::text AS credit FROM platform.open_item_credited_claims c
                JOIN platform.open_item_supplied_lines s USING (tenant_id, environment_id, line_id)
               WHERE c.tenant_id=$1 AND s.origin_line_id=$2 AND c.released_at IS NULL`, [scope[0], sold.lines[0]]);
        return { claims: claims.rows, credits: freed.rows };
    };
    const shape = (m) => ({
        claims: m.claims
            .filter((c) => c.live)
            .map((c) => `${String(c.slip)}:${String(c.quantity)}:${c.issued ? 'issued' : 'draft'}`)
            .sort(),
        credits: m.credits.filter((c) => c.live).length,
    });
    const now = async () => {
        const { claims, credits: freed } = await stored();
        return {
            claims: claims
                .map((c) => `${String(slips.indexOf(c.slip))}:${c.quantity}:${c.issued ? 'issued' : 'draft'}`)
                .sort(),
            credits: freed.length,
        };
    };
    const run = async (step) => {
        const { claims } = await stored();
        const claimOf = (slip) => claims.find((c) => c.slip === slips[slip]);
        const act = async () => {
            switch (step.kind) {
                case 'ship':
                    slips.push(await take(sold, String(step.quantity)));
                    return;
                case 'back':
                    return partBack(sold.id, slips[step.slip], String(step.quantity));
                case 'press':
                    return press(sold.id);
                case 'issue': {
                    const bill = claims.find((c) => !c.issued).item;
                    const total = (await billLines(bill)).reduce((n, l) => n + Number(l.amount), 0);
                    return issue(bill, String(total));
                }
                case 'credit': {
                    const { item, line } = claimOf(step.slip);
                    const id = await credit(item, line, String(step.quantity * 5), String(step.quantity));
                    await confirm(taken_credit_world_js_1.issueCredit, id);
                    credits[step.at] = id;
                    return;
                }
                case 'voidCredit':
                    return voided(taken_credit_world_js_1.CREDIT, credits[step.credit]);
                case 'voidBill':
                    return voided(taken_billing_fixture_js_1.BILL, claimOf(step.slip).item);
                case 'edit':
                    return editLine(sold.lines[0], {
                        requested: String(step.ordered),
                        charge: String(step.ordered * 5),
                    });
            }
        };
        try {
            await act();
            return true;
        }
        catch (error) {
            answers.add(error.message.replace(/\d+/gu, '#').slice(0, 90));
            return false;
        }
    };
    for (const steps of seed === 'stand-in'
        ? (0, taken_credit_model_js_1.standIn)(() => model)
        : (0, taken_credit_model_js_1.walk)(seed, length, () => model)) {
        const results = await Promise.all(steps.map(run));
        const at = await now();
        counts.steps += steps.length;
        counts.refused += results.filter((ok) => !ok).length;
        if (steps.length > 1)
            counts.pairs += 1;
        const possible = (0, taken_credit_model_js_1.afterwards)(model, steps, results);
        const reached = possible.find((m) => JSON.stringify(shape(m)) === JSON.stringify(at));
        strict_1.default.ok(reached, `what is stored is not what the model allows: ${name}, ${JSON.stringify(steps)} ${JSON.stringify(results)} from ${JSON.stringify(model)}: stored ${JSON.stringify(at)}, model ${JSON.stringify(possible.map(shape))}`);
        const last = model;
        const before = model.claims.length;
        model = reached;
        strict_1.default.ok((0, taken_credit_model_js_1.neverAbove)(model), `${name}: more is billed than was out, after ${JSON.stringify(steps)}`);
        // Whenever something new is drafted, never more is claimed than is out.
        if (steps.length === 1 && reached.claims.length > before)
            strict_1.default.ok((0, taken_credit_model_js_1.billable)(model), `${name}: more is billed than is out`);
        await each?.(sold.id, model, steps, last, results);
    }
}
