"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.partForRecordBooks = partForRecordBooks;
const index_js_1 = require("../../packages/customization/src/index.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
__exportStar(require("./part-for-record-bills.js"), exports);
/** Enrols the company's books, then what a person does with them. */
async function partForRecordBooks(w, pool) {
    const books = await (0, builder_stock_books_js_1.enrolBuilderBooks)(pool, [...w.scope], false, 'receive');
    for (const [code, role] of [
        ['2000', 'payable'],
        ['6000', 'expense'],
        ['1100', 'receivable'],
        ['4000', 'revenue'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...w.scope, code, 'northstar.ledger:role.' + role]);
    const stock = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.JOB}_lines`));
    await books.enable(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`);
    await books.enable(stock.issueOperationId);
    /** What each account holds, debit less credit. */
    const ledger = async () => Object.fromEntries((await pool.query(`SELECT a.account_code AS code,
                  (sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)/100.0)::numeric(12,2)::text AS net
             FROM platform.ledger_lines l
             JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3)
            GROUP BY 1 ORDER BY 1`, w.scope)).rows.map((r) => [r.code, r.net]));
    /** One bill of one line, still in draft. */
    const drafted = async (type, values, links, total, currency = 'CAD') => {
        const { recordId } = await w.world.create(type, { name: 'Bill', currency, document_date: (0, part_for_record_designs_js_1.companyDay)() }, type === part_for_record_bills_js_1.JOB_INVOICE
            ? { customer: w.customer }
            : { supplier: w.supplier });
        await w.world.create(`${type}_lines`, { line_number: '1', amount: total, ...values }, { parent: recordId, ...links });
        return recordId;
    };
    /** The same, reviewed and confirmed as its page does it. */
    const issue = async (type, ...line) => w.posted(`${part_for_record_designs_js_1.ns}operation.${type}_action_issue`, await drafted(type, ...line));
    return { books, ledger, drafted, issue };
}
