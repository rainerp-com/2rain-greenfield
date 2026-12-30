"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-648 (estimate 230 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
// BILL-ACCOUNT-1 beside BILL-PRICE-1: a bill compared with what arrived clears
// the goods that wait. Such a line has no account to choose.
(0, node_test_1.default)('a line that clears goods that came in takes no account a person says', async () => {
    const design = (0, bill_price_design_js_1.billPriceDesign)();
    await (0, bill_price_world_js_1.withBillPrice)('line-accounts-goods', async (w) => {
        await w.account('6000', 'expense');
        const lot = await w.lot(await w.item('Filters'), '10', '12');
        const line = { quantity: '10', price: '12', amount: '120' };
        const says = await w.draftBill(lot, [{ ...line, account: '6000' }]);
        await strict_1.default.rejects(w.confirm(says, w.operation.issueBill), /they are booked where those goods wait, and no account is chosen for them/u, 'goods went to an account a person picked');
        const silent = await w.draftBill(lot, [line]);
        strict_1.default.deepEqual(await w.changed(() => w.confirm(silent, w.operation.issueBill)), { accrued_liability: 12000, payable: -12000 });
    }, (0, bill_price_design_js_1.billPriceApplication)((0, part_for_record_designs_js_1.changed)(design, {
        kind: 'declareOpenItemPosting',
        entity: bill_price_design_js_1.BILLS,
        defaultRoleId: 'northstar.ledger:role.expense',
        allowedRoleIds: ['northstar.ledger:role.expense'],
        lineAccounts: true,
    })));
});
