"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SUPPLIER-CREDIT-1 without a database: the cents of a part, what a credit for
 * goods sent back must be, the two Customize changes rebuilt from what was
 * stored, and the words of every refusal.
 */
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_stock_back_cost_js_1 = require("../../packages/postgres-provider/src/document-stock-back-cost.js");
const inventory_valuation_js_1 = require("../../packages/postgres-provider/src/inventory-valuation.js");
const supplier_credit_words_js_1 = require("../../packages/postgres-provider/src/supplier-credit-words.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
const design = (0, supplier_credit_design_js_1.supplierCreditDesign)();
const credit = 'northstar.app:entity.custom_supplier_credit';
/** Parts of `units` worth `minor` cents, taken one after another. */
const parts = (start, quantities) => {
    let units = 0;
    let minor = 0n;
    return quantities.map((quantity) => {
        const cents = (0, document_stock_back_cost_js_1.backMinor)({ ...start, goneUnits: String(units), goneMinor: String(minor) }, (0, inventory_valuation_js_1.exact)(quantity));
        units += Number(quantity);
        minor += cents;
        return Number(cents);
    });
};
(0, node_test_1.default)('the parts of a return never lose or make a cent', () => {
    // Billed: 3 at 3.3333 is 10.00.
    const billed = { billed: true, units: '3', minor: '1000' };
    strict_1.default.deepEqual(parts(billed, ['1', '1', '1']), [333, 334, 333]);
    strict_1.default.deepEqual(parts(billed, ['2', '1']), [667, 333]);
    // Not billed: 2 at 1.335 is 2.67; the bill for the one that stays is 1.34.
    const open = {
        billed: false,
        units: '2',
        minor: '267',
        unitMinorN: '1335',
        unitMinorD: '10',
    };
    strict_1.default.deepEqual(parts(open, ['1']), [133]);
    strict_1.default.deepEqual(parts(open, ['1', '1']), [133, 134]);
    strict_1.default.throws(() => parts(billed, ['4']), /More is stated/u);
    strict_1.default.throws(() => parts(billed, ['0']), /More is stated/u);
});
/** The design with one thing changed: bound, or the sentence it is refused by. */
const bound = (change = () => undefined) => {
    const app = structuredClone((0, index_js_1.normalizeApplicationPackage)(structuredClone(design.authored)));
    const item = app.openItems.find((i) => i.entityId === credit);
    change(app, item);
    const result = (0, index_js_1.bindOpenItems)(app);
    return result.status === 'bound' ? 'bound' : JSON.stringify(result);
};
(0, node_test_1.default)('a credit for goods sent back is exactly that, on Price difference, with tax only beside its bill', () => {
    strict_1.default.equal(bound(), 'bound');
    const refusedBy = (words, change) => strict_1.default.match(bound(change), words);
    const mapping = (app) => app.openItemPostings.find((p) => p.openItemEntityId === credit);
    refusedBy(/a required link to one return/u, (_, item) => {
        item.returned.returnRelationId =
            'northstar.app:relation.custom_supplier_credit_supplier';
    });
    refusedBy(/and a quantity/u, (_, item) => {
        item.returned.quantityFieldId =
            'northstar.app:field.custom_supplier_credit_lines_amount';
    });
    for (const taxed of [credit, design.bills])
        refusedBy(/have sales tax together or not at all/u, (app) => {
            app.documentTaxes = [{ entityId: taxed }];
        });
    // Another account beside, or instead of, Price difference.
    refusedBy(/no other account|may not|Price difference/u, (app) => {
        const role = mapping(app).counterRole;
        role.allowedRoleIds = [supplier_credit_design_js_1.PRICE_DIFFERENCE, 'northstar.ledger:role.expense'];
    });
});
(0, node_test_1.default)('an ordinary bill or credit may not name Price difference', () => {
    const plain = 'northstar.app:entity.custom_agreed_credit';
    for (const entity of [plain, design.bills])
        strict_1.default.notEqual(bound((app) => {
            const rule = app.openItemPostings.find((p) => p.openItemEntityId === entity);
            rule.counterRole = {
                defaultRoleId: supplier_credit_design_js_1.PRICE_DIFFERENCE,
                allowedRoleIds: [supplier_credit_design_js_1.PRICE_DIFFERENCE],
            };
        }), 'bound', entity);
});
(0, node_test_1.default)('both changes are read back from what was stored, and only as they were', () => {
    const [goodsBack, , note] = design.patches.slice(-3);
    const before = (0, supplier_credit_design_js_1.supplierCreditDesign)('starter').authored;
    strict_1.default.deepEqual((0, index_js_2.savedRecordAdditions)(before, goodsBack), {
        target: design.arrivals,
        boxes: { goodsBack: { label: supplier_credit_design_js_1.NAMES.sent, againLabel: supplier_credit_design_js_1.NAMES.again } },
    });
    const changed = structuredClone(goodsBack);
    changed.patches.pop();
    strict_1.default.equal((0, index_js_2.savedRecordAdditions)(before, changed), undefined);
    const back = (0, supplier_credit_design_js_1.supplierCreditDesign)('goodsBack').authored;
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(back, note), true);
    // Offered once, on the arrivals only.
    const offer = (authored, entity) => (0, index_js_2.recordAdditionOffers)(authored, entity)?.goodsBack?.state;
    strict_1.default.equal(offer(before, design.arrivals), 'offered');
    strict_1.default.equal(offer(back, design.arrivals), 'present');
    strict_1.default.notEqual(offer(before, design.bills), 'offered');
    strict_1.default.equal((0, index_js_2.draftRecordAdditions)(back, design.arrivals, {
        goodsBack: { label: 'Again', againLabel: 'And again' },
    }), null);
});
(0, node_test_1.default)('both rights are given by name only; no other right is made or changed', () => {
    const rights = (authored) => new Map(authored.permissions.map((p) => [String(p.permissionId), p]));
    const before = rights((0, supplier_credit_design_js_1.supplierCreditDesign)('starter').authored);
    const added = [...rights((0, supplier_credit_design_js_1.supplierCreditDesign)('goodsBack').authored)].filter(([id, right]) => {
        const was = before.get(id);
        if (was)
            strict_1.default.deepEqual(right, was, id);
        return !was;
    });
    strict_1.default.deepEqual(added
        .filter(([, right]) => right.byNameOnly === true)
        .map(([id]) => id.split('.').at(-1)), [
        'custom_sent_back_to_supplier_action_move_goods',
        'custom_taken_in_again_action_move_goods',
    ], 'a role that holds every permission may send goods back');
});
(0, node_test_1.default)('every refusal is a sentence that names no code', () => {
    const said = (message) => (0, supplier_credit_words_js_1.supplierCreditRefusal)(new Error(message));
    strict_1.default.equal(said('ledger.closedBooks'), undefined);
    for (const key of [
        'taxed',
        'returnMissing',
        'lineOfAnotherReturn',
        'nothingWaits',
        'stockNotInBooks',
        'lineTwice',
        'supplierDiffers',
        'currencyDiffers',
        'beforeReturn',
        'quantityMissing',
        'amountMissing',
        'accountMissing',
        'accountInactive',
        'notInBooks',
        'exceedsDue',
        'voidUnavailable',
        'neverHeardOf',
        'moreThanReturned: 4 5',
    ]) {
        const words = said('supplierCredit.' + key);
        strict_1.default.match(words, /^[A-Z].*\.$/u, key);
        strict_1.default.doesNotMatch(words, /supplierCredit|undefined/u, key);
    }
    strict_1.default.match(said('supplierCredit.accountMissing'), /use Put account to add one of the kind purchase_price_variance/u);
    strict_1.default.match(said('supplierCredit.moreThanReturned: 0 1'), /credited or back in stock already/u);
    // BATCH-258: entering the credit does not free the bill; only the goods do.
    const stays = said('billClaim.goodsReturned');
    strict_1.default.match(stays, /so the bill stays as it is/u);
    strict_1.default.match(stays, /credit note for those goods corrects it/u);
    strict_1.default.match(stays, /Only when all of them are taken in again/u);
    strict_1.default.match(stays, /void that credit first/u);
    strict_1.default.match(said('supplierCredit.stockNotInBooks'), /does not keep its stock in the books.*ordinary credit note/u);
});
(0, node_test_1.default)('BATCH-258: going to a design without the return is refused in words while a credit is expected', () => {
    const refused = (n) => (0, customization_service_js_1.stockUnitsOut)(Object.assign(new Error('stock.creditsWaiting'), { detail: n }));
    strict_1.default.equal(refused('1')?.code, 'CUSTOMIZE_SUPPLIER_CREDITS_WAITING');
    strict_1.default.match(refused('1').message, /1 return waits for the supplier’s credit.*Enter the credit for the goods sent back, or take the goods in again, then try again\./u);
    strict_1.default.match(refused('2').message, /2 returns wait .* show them\./u);
    strict_1.default.equal(refused('0'), null);
});
(0, node_test_1.default)('BILL-FIRST-1: goods of an order never go back uncounted', () => {
    const model = (0, index_js_1.normalizeApplicationPackage)((0, supplier_credit_design_js_1.supplierCreditDesign)('goodsBack').authored);
    strict_1.default.equal((0, index_js_1.bindProgress)(model).status, 'bound');
    const uncounted = structuredClone(model);
    const all = uncounted.progressLinks.length;
    uncounted.progressLinks = uncounted.progressLinks.filter((link) => !/sent_back|came_again|again/u.test(link.targetHeaderType));
    strict_1.default.ok(uncounted.progressLinks.length < all);
    strict_1.default.match(JSON.stringify((0, index_js_1.bindProgress)(uncounted)), /count against the order line/u);
});
