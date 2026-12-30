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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-PRICE-1 in Customize: "a bill at another price than the goods came in
 * at" is one more choice of `declareStockCosts`, offered only on a bill that is
 * compared with arrivals, also when that bill adds its costs to stock already.
 * The compiler refuses it anywhere else, the approver reads what it does, and a
 * design without it has no byte of it. And the words a person reads.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const bill_price_words_js_1 = require("../../packages/postgres-provider/src/bill-price-words.js");
const document_stock_back_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-back-cost.js");
const document_stock_part_return_js_1 = require("../../packages/postgres-provider/src/document-stock-part-return.js");
const inventory_valuation_js_1 = require("../../packages/postgres-provider/src/inventory-valuation.js");
const bill_price_design_js_1 = require("../helpers/bill-price-design.js");
const rows = (a, key) => (a[key] ?? []);
const costs = { kind: 'declareStockCosts', entity: bill_price_design_js_1.BILLS };
const priced = { ...costs, billPrice: true };
const apply = (base, patch) => {
    const parsed = customization.parseCustomizationPatch(patch);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return customization.applyCustomizationPatches(base, [
        parsed.patch,
    ]);
};
const said = (result) => {
    strict_1.default.equal(result.status, 'refused');
    return result.message;
};
const bindings = (a) => rows(a, 'operations').flatMap((op) => (op.stockCost ? [op.stockCost] : []));
const base = (0, bill_price_design_js_1.withJobs)();
const plain = (0, bill_price_design_js_1.billPriceDesign)(false);
const chosen = (0, bill_price_design_js_1.billPriceDesign)();
(0, node_test_1.default)('the choice is one key on Add, now or later, and never twice', () => {
    strict_1.default.deepEqual(bindings(chosen), [
        {
            bindingVersion: 'stockCost/v1',
            act: 'add',
            entityId: bill_price_design_js_1.BILLS,
            billPrice: 'followsGoods',
        },
        { bindingVersion: 'stockCost/v1', act: 'undo', entityId: bill_price_design_js_1.BILLS },
    ]);
    const later = apply(plain, priced);
    strict_1.default.equal(later.status, 'applied');
    strict_1.default.deepEqual(later.authored, chosen);
    strict_1.default.match(said(apply(chosen, priced)), /already follows the goods/u);
    strict_1.default.match(said(apply(chosen, costs)), /already adds its costs to stock/u);
});
(0, node_test_1.default)('without it a design says nothing new and asks for no newer reader', () => {
    strict_1.default.doesNotMatch(JSON.stringify(plain), /billPrice/u);
    const readers = (a) => (0, index_js_1.postingOperationReaderFloors)(a);
    strict_1.default.ok(readers(plain).includes(index_js_1.STOCK_COST_OPERATION_READER));
    strict_1.default.ok(!readers(plain).includes(index_js_1.BILL_PRICE_OPERATION_READER));
    strict_1.default.ok(readers(chosen).includes(index_js_1.BILL_PRICE_OPERATION_READER));
});
(0, node_test_1.default)('only a bill compared with arrivals takes it: Customize and the compiler', () => {
    const other = customization.draftSupplierSettlement(base, 'Other bill', {
        target: 'northstar.app:entity.party',
        prefix: 'OB',
        paymentLabel: 'Money out',
        paymentPrefix: 'MO',
        applicationLabel: 'Pay a bill',
    });
    const withOther = apply(base, other).authored;
    const entity = 'northstar.app:entity.custom_other_bill';
    strict_1.default.match(said(apply(withOther, { ...priced, entity })), /only on a supplier bill whose lines are compared with what arrived\. Other bill is not one\./u);
    const problem = (change) => {
        const pkg = structuredClone((0, index_js_1.normalizeApplicationPackage)(structuredClone(chosen)));
        const [add, undo] = bindings(pkg);
        change(add, undo);
        return (0, index_js_1.stockCostDeclarationProblem)(pkg);
    };
    strict_1.default.equal(problem(() => undefined), null);
    strict_1.default.match(problem((add, undo) => {
        undo.billPrice = add.billPrice;
    }).rule, /only on “Add”/u);
    const unmatched = structuredClone((0, index_js_1.normalizeApplicationPackage)(structuredClone(chosen)));
    for (const rule of rows(unmatched, 'openItemPostings'))
        delete rule.receiptComparison;
    strict_1.default.match((0, index_js_1.stockCostDeclarationProblem)(unmatched).rule, /compared with what arrived/u);
});
(0, node_test_1.default)('the form offers both ways on such a bill, and the drafter writes the same member', () => {
    const offers = (a) => customization.changeKindOffers(index_js_2.stockCostsKind, customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(structuredClone(a))));
    strict_1.default.deepEqual(offers(chosen), []);
    const label = (offer) => index_js_2.stockCostsKind.builder.offerLabel(offer);
    strict_1.default.deepEqual(offers(base).map(label), [
        'Supplier bills',
        'Supplier bills, also at another price than the goods came in at: the difference follows the goods',
    ]);
    const [only] = offers(plain);
    strict_1.default.deepEqual(customization.changeKindFormInput(index_js_2.stockCostsKind, only, {}), priced);
    strict_1.default.deepEqual(index_js_2.stockCostsKind.drafter.input.parse(priced), priced);
});
(0, node_test_1.default)('the approver reads what such a bill does, also when it is added later', () => {
    const say = (from, to) => customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(structuredClone(from)),
        to: (0, index_js_1.normalizeApplicationPackage)(structuredClone(to)),
        storage: [],
    }).text;
    const sentence = /A Supplier bills may say another price than its goods came in at.*goes to cost of sales, on the record they were taken for\..*Only a person who holds the right “Add Supplier bills costs to stock”.*for anybody else it stays refused\./u;
    strict_1.default.match(say(base, chosen), sentence);
    strict_1.default.match(say(plain, chosen), sentence);
    strict_1.default.doesNotMatch(say(plain, chosen), /can move an amount an issued/u);
    strict_1.default.doesNotMatch(say(base, plain), /another price/u);
});
(0, node_test_1.default)('every refusal has its sentence, and none names a cost', () => {
    for (const code of [
        'notBooked',
        'goodsBack',
        'noCostOfSales',
        'recordUnavailable',
        'stockLeftSince',
        'mergedSince',
        'voidLeavesLess',
        'beforeGoods: 2026-12-01 2026-12-03',
        'belowZero: 2026-12-01',
        'beforeBill: 2026-12-05 Supplier bills SB-1',
        'beforeVoid: 2026-12-05 Supplier bills SB-1',
    ]) {
        const words = (0, index_js_1.billPriceSentence)('billPrice.' + code);
        strict_1.default.ok(words, code);
        strict_1.default.doesNotMatch(words, /undefined|CAD|\d\.\d\d/u);
    }
    strict_1.default.equal((0, index_js_1.billPriceSentence)('billPrice.unknown'), null);
    strict_1.default.equal((0, index_js_1.billPriceSentence)('stockCost.taxed'), null);
});
(0, node_test_1.default)('a line says both prices, the difference and where it goes', () => {
    const line = {
        item: 'i',
        quantity: '10.000000000',
        unit: 'EA',
        receivedPrice: '12.000000',
        billPrice: '13',
        amount: '1000',
        stocked: '750',
        gone: [
            { entity: 'e', record: 'a', amount: '200' },
            { entity: null, record: null, amount: '50' },
        ],
    };
    const say = (more = {}) => (0, bill_price_words_js_1.priceDifferenceSentence)({ ...line, ...more }, 'Pump', 'CAD', 2, () => 'Job 7');
    strict_1.default.equal(say(), 'Pump: 10 EA, received at CAD 12.00 each, billed at CAD 13.00. The difference is CAD 10.00 more: CAD 7.50 goes to the goods still in stock, CAD 2.50 goes to cost of sales, for goods already gone (CAD 2.00 on Job 7).');
    strict_1.default.equal(say({ billPrice: '11.5', amount: '-500', stocked: '-500', gone: [] }), 'Pump: 10 EA, received at CAD 12.00 each, billed at CAD 11.50. The difference is CAD 5.00 less: CAD 5.00 comes off the goods still in stock.');
});
(0, node_test_1.default)('of an arrival billed in part what is not billed goes back first', () => {
    const line = (partBilled) => ({
        id: 'line',
        quantity: '10',
        returned: '6',
        own: null,
        position: partBilled ? { partBilled } : {},
    });
    const typed = (quantity) => [
        { id: 'own', revision: '1', line: 'line', quantity },
    ];
    strict_1.default.throws(() => (0, document_stock_part_return_js_1.chooseReturnLines)([line(true)], typed('7'), document_stock_part_return_js_1.SEND_BACK_WORDS), /Only 4 of this line are not billed yet, and what is not billed goes back first\. Send back 4 on this return, and the rest of the 7, which is billed, on another return after it\./u);
    strict_1.default.throws(() => (0, document_stock_part_return_js_1.chooseReturnLines)([line()], typed('7'), document_stock_part_return_js_1.SEND_BACK_WORDS), /Only 4 of this line can still be sent back, not 7\./u);
    strict_1.default.equal((0, document_stock_part_return_js_1.chooseReturnLines)([line(true)], typed('4'), document_stock_part_return_js_1.SEND_BACK_WORDS).rows[0]
        .quantity, '4');
    // 4 of 10 at 12.00 not billed: 48.00; 4 of 10 billed at 13.00: 52.00.
    const position = { goneUnits: '0', goneMinor: '0' };
    strict_1.default.equal((0, document_stock_back_cost_js_1.backMinor)({
        ...position,
        billed: false,
        units: '4',
        minor: '4800',
        unitMinorN: '1200',
        unitMinorD: '1',
    }, (0, inventory_valuation_js_1.fraction)(4n)), 4800n);
    strict_1.default.equal((0, document_stock_back_cost_js_1.backMinor)({ ...position, billed: true, units: '10', minor: '13000' }, (0, inventory_valuation_js_1.fraction)(4n)), 5200n);
});
