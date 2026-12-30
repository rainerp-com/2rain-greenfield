"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-716 (estimate 110 s)
/**
 * MADE-COST-1, part 5, on PostgreSQL: a harbour keeps what its members never pay
 * on an account of the kind Expense, beside gifts on one of the kind Other
 * expense. One write-off type may name either; no other kind of account is
 * offered or taken, and the books hold exactly what was left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const type = (local) => `${monthly_books_world_js_1.NS}:entity.${local}`;
(0, node_test_1.default)('a write-off goes to the cost account that is named, Expense or Other expense, and to no other kind', { timeout: 700_000 }, async () => {
    const chain = [(0, write_off_designs_js_1.mooringInvoice)()];
    chain.push((0, write_off_designs_js_1.mooringPayment)(chain));
    chain.push((0, write_off_designs_js_1.neverPaid)(chain, 'northstar.openitem:credit.written_off_any_cost'));
    const off = (0, books_gaps_world_js_1.bookButton)(chain, write_off_designs_js_1.MOORING, 'writeOff', 'This is never paid');
    await (0, monthly_books_world_js_1.withMonthlyBooks)('write-off-any-cost', [...chain, off.button], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const account = async (code, role, label) => {
            const id = (0, node_crypto_1.randomUUID)();
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, id, code, `northstar.ledger:role.${role}`, label]);
            return id;
        };
        const unpaid = await account('6810', 'expense', 'Members who left');
        const gifts = await account('6960', 'other_expense', 'Gifts');
        const goods = await account('5810', 'cost_of_sales', 'Cost of berths');
        const member = await w.supplier('Member One');
        const bill = async (amount) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.${write_off_designs_js_1.MOORING}_${local}`;
            await g.done(`${write_off_designs_js_1.MOORING}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: 'Berth 7',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: (0, monthly_books_world_js_1.firstOf)(-1),
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.MOORING}_customer`]: member },
            });
            await g.done(`${write_off_designs_js_1.MOORING}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('lines_line_number')]: '1',
                    [own('lines_item')]: 'Berth',
                    [own('lines_amount')]: amount,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${write_off_designs_js_1.MOORING}_lines_parent`]: recordId },
            });
            await w.issue(write_off_designs_js_1.MOORING, recordId, undefined, agent_world_js_1.COMPANY);
            return recordId;
        };
        const at = (record) => g.at(write_off_designs_js_1.MOORING, record, off.actionId);
        const asked = (chosen) => ({
            reason: 'Gone without a word',
            day: (0, monthly_books_world_js_1.today)(),
            account: chosen,
        });
        const [first, second, third] = [
            await bill('60'),
            await bill('12.35'),
            await bill('1'),
        ];
        const before = await w.books();
        const form = await at(first).open();
        strict_1.default.match(form.html, /6810 Members who left/u);
        strict_1.default.match(form.html, /6960 Gifts/u);
        strict_1.default.doesNotMatch(form.html, /5810 Cost of berths/u);
        for (const [record, chosen] of [
            [first, unpaid],
            [second, gifts],
        ]) {
            const review = await at(record).review(asked(chosen));
            strict_1.default.equal(review.status, 200, review.text.slice(0, 800));
            const done = await at(record).yes(review, (0, node_crypto_1.randomUUID)());
            strict_1.default.match(done.text, /What was left is written off/u);
        }
        const refused = await at(third).review(asked(goods));
        strict_1.default.doesNotMatch(refused.text, /What is posted/u);
        strict_1.default.match(refused.text, /Choose an account that is in use/u);
        // 73.35 was owed; 60.00 and 12.35 are not any more, and each is a cost.
        strict_1.default.deepEqual(await w.books(), {
            ...before,
            1100: '100',
            6810: '6000',
            6960: '1235',
        });
        strict_1.default.equal((await w.documents(type(write_off_designs_js_1.LOST))).length, 2);
    });
});
