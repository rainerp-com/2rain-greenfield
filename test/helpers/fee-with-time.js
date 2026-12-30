"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DELIVERY = void 0;
exports.feeWorld = feeWorld;
/**
 * FEE-AT-28-1: hires whose rule also has a fee charged once, billed press by
 * press as their own page does it, and what stands on their invoices.
 *
 * Hires, tools and rooms are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const hire_invoices_js_1 = require("./hire-invoices.js");
const rate_hires_js_1 = require("./rate-hires.js");
exports.DELIVERY = 'Delivery';
async function feeWorld(w, prices) {
    for (const [type, plan, amounts] of prices) {
        const on = await w.hire(type, '2026-05-04T10:00', 2);
        const shown = await on.post({
            ...(0, rate_hires_js_1.controls)(await on.get(true), 'name="priceAmount0"', `name="pricePlan" value="${plan}"`),
            ...Object.fromEntries(amounts.map((amount, k) => [`priceAmount${String(k)}`, amount])),
            priceFrom: '2026-01-01',
        });
        const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
    }
    await (0, hire_invoices_js_1.publishedEarlier)(w);
    const books = await (0, hire_invoices_js_1.hireInvoices)(w);
    /** The charges that stand, the fee first. */
    const standing = async (on) => (await w.pool.query(`SELECT l.line_id::text AS line, s.document_id::text AS invoice, l.component_id AS component, l.cents::text AS cents,
                to_char(l.period_start AT TIME ZONE 'America/Edmonton','YYYY-MM-DD') AS from,
                to_char(l.period_end AT TIME ZONE 'America/Edmonton','YYYY-MM-DD') AS to
           FROM platform.billing_charge_lines l
           JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
           JOIN platform.open_item_supplied_lines p USING (tenant_id,environment_id,line_id)
          WHERE s.service_record=$1 AND p.released_at IS NULL
          ORDER BY l.component_id, l.period_start`, [on.recordId])).rows;
    /** Of each invoice, in the order of its days, the component and the cents. */
    const bills = async (on) => {
        const invoices = new Map();
        for (const l of await standing(on))
            invoices.set(l.invoice, [
                ...(invoices.get(l.invoice) ?? []),
                `${l.component} ${l.cents}`,
            ]);
        return [...invoices.values()].sort((a, b) => a.length === b.length
            ? a.join() < b.join()
                ? -1
                : 1
            : b.length - a.length);
    };
    /** Pressed until nothing is due. */
    const press = async (on) => {
        for (let k = 0; !/Nothing new to charge\./u.test(await on.generate()); k++)
            strict_1.default.ok(k < 6, 'a press that never ends');
        return bills(on);
    };
    return { books, standing, bills, press };
}
