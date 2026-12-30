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
 * BUY-FROM-LIST-1: the declaration "the Buying worklist orders into this", its
 * refusals, its sentences, the form and the drafter, and what is proposed.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const buying_figures_js_1 = require("../../packages/postgres-provider/src/buying-figures.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_buying_orders_js_1 = require("../../packages/customization/src/apply/declare-buying-orders.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const plain = (0, buying_orders_js_1.withoutBuying)();
const ordering = (0, buying_orders_js_1.withBuying)();
const listOf = (authored) => authored.surfaces.find((s) => String(s.surfaceId).endsWith(':surface.item_buying_list')).list;
const refused = (authored, patch) => {
    const applied = customization.applyCustomizationPatches(authored, [customization.CustomizationPatchSchema.parse(patch)], undefined, true);
    strict_1.default.equal(applied.status, 'refused', JSON.stringify(applied).slice(0, 200));
    const { code, message } = applied;
    strict_1.default.equal(code, 'CUSTOMIZE_BUYING_ORDERS_INVALID');
    return message;
};
(0, node_test_1.default)('what is proposed: up to the minimum, less what will be there and what is ordered', () => {
    // The brief's own numbers: minimum 10, on hand 3, on order 4.
    const at = (projected, drafted = '0', upTo = null) => (0, index_js_1.proposedQuantity)({ minimum: '10', upTo, projected, drafted });
    strict_1.default.equal(at('7'), '3');
    strict_1.default.equal(at('3'), '7', 'without the open order');
    strict_1.default.equal(at('7', '3'), '0', 'a draft for the 3 stands already');
    strict_1.default.equal(at('7', '5'), '0', 'never below zero');
    strict_1.default.equal(at('7', '0', '25'), '18', 'up to its level');
    strict_1.default.equal(at('7', '0', '8'), '3', 'a level under the minimum');
    strict_1.default.equal(at('-4'), '14', 'more is promised than there is');
    const short = { minimum: null, upTo: null, drafted: '0' };
    strict_1.default.equal((0, index_js_1.proposedQuantity)({ ...short, projected: '-4' }), '4');
    strict_1.default.equal((0, index_js_1.proposedQuantity)({ ...short, projected: '2' }), '0');
    // A company's percentage of a level can have more places than a quantity.
    strict_1.default.equal((0, index_js_1.proposedQuantity)({ ...short, minimum: '3.3333333333', projected: '0' }), '3.333333334');
    strict_1.default.equal((0, index_js_1.proposedQuantity)({
        minimum: '10.000000000000000000',
        upTo: null,
        projected: '7.000000000000000000',
        drafted: '0',
    }), '3');
});
(0, node_test_1.default)('a quantity in another unit is counted exactly, or not at all', () => {
    strict_1.default.equal((0, index_js_1.inOwnUnit)('1', { times: '12', per: '1' }), '12');
    strict_1.default.equal((0, index_js_1.inOwnUnit)('0.5', { times: '12', per: '1' }), '6');
    strict_1.default.equal((0, index_js_1.inOwnUnit)('10', { times: '1', per: '4' }), '2.5');
    strict_1.default.equal((0, index_js_1.inOwnUnit)('7', { times: '1', per: '12' }), null, 'never rounded');
});
// An item that is gone: `buying-orders-counting` on PostgreSQL. The list reads
// every row or none, so there are no rows behind it any more.
(0, node_test_1.default)('what is said of a price that is not there', () => {
    const known = {
        supplierId: 'a',
        last: null,
        currency: null,
        placeId: null,
    };
    strict_1.default.equal((0, buying_figures_js_1.noPriceWords)(undefined), 'No price from this supplier yet');
    for (const noPrice of ['otherUnit', 'notShown'])
        strict_1.default.doesNotMatch((0, buying_figures_js_1.noPriceWords)({ ...known, noPrice }), /yet/u);
});
(0, node_test_1.default)('the amount is quantity times price, rounded once to cents, half to even', () => {
    strict_1.default.equal((0, index_js_1.orderLineAmount)('3', '2.5'), '7.50');
    strict_1.default.equal((0, index_js_1.orderLineAmount)('3', '0.335'), '1.00');
    strict_1.default.equal((0, index_js_1.orderLineAmount)('1', '0.125'), '0.12');
    strict_1.default.equal((0, index_js_1.orderLineAmount)('1', '0.135'), '0.14');
    // PRICE-LIST-ANY-1: as a line that works its amount out itself rounds it.
    strict_1.default.equal((0, index_js_1.orderLineAmount)('1', '0.125', true), '0.13');
    strict_1.default.equal((0, index_js_1.orderLineAmount)('120', '2.2', true), '264.00');
    strict_1.default.equal((0, index_js_1.orderLineAmount)('0.333333333', '1.000000000000000001'), '0.33');
});
(0, node_test_1.default)('one key on the Buying worklist, and nothing without it', () => {
    strict_1.default.equal((0, index_js_1.buyingOrdersOf)(plain), null);
    strict_1.default.equal('ordersInto' in listOf(plain), false);
    const into = (0, index_js_1.buyingOrdersOf)((0, index_js_1.normalizeApplicationPackage)(ordering));
    strict_1.default.equal(into.flow.direction, 'supply');
    strict_1.default.deepEqual(listOf(ordering).ordersInto, {
        figure: (0, index_js_1.itemFlowsOf)(plain)[0].figureId,
        supplier: buying_orders_js_1.BUYING.supplier,
        place: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_location`),
        name: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_name`),
        currency: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_currency`),
        expected: buying_orders_js_1.EXPECTED,
        lineNumber: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_line_number`),
        description: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_description`),
        unit: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit`),
        price: buying_orders_js_1.BUYING.price,
        amount: buying_orders_js_1.BUYING.lineAmount,
    });
    // Nothing else moves, and it goes away without a trace.
    const { ordersInto, ...rest } = listOf(ordering);
    strict_1.default.ok(ordersInto);
    const dated = (0, part_for_record_designs_js_1.changed)(plain, buying_orders_js_1.EXPECTED_FIELD);
    strict_1.default.deepEqual(rest, listOf(dated));
    const off = (0, part_for_record_designs_js_1.changed)(ordering, {
        kind: buying_orders_js_1.BUYING.kind,
        entity: buying_orders_js_1.BUYING.entity,
        ordering: 'no',
    });
    strict_1.default.deepEqual(off, dated);
});
(0, node_test_1.default)('what it refuses, each in words', () => {
    strict_1.default.match(refused(customization_fixture_js_1.firstPartyAuthored, buying_orders_js_1.BUYING), /whose lines count as on order/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL) }), /whose lines count as on order/u);
    strict_1.default.match(refused(plain, {
        ...buying_orders_js_1.BUYING,
        entity: 'northstar.app:entity.purchase_order',
    }), /Choose a record type you built/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, supplier: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_location`) }), /names its supplier/u);
    const { supplier, ...nobody } = buying_orders_js_1.BUYING;
    strict_1.default.ok(supplier);
    strict_1.default.match(refused(plain, nobody), /names its supplier/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, price: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`) }), /for the price of one/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, lineAmount: buying_orders_js_1.BUYING.price }), /two decimal places/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, price: buying_orders_js_1.BUYING.lineAmount }), /Choose a price of its own/u);
    const { price, lineAmount, ...unpriced } = buying_orders_js_1.BUYING;
    strict_1.default.ok(price && lineAmount);
    strict_1.default.match(refused(plain, unpriced), /“Unit rate”, “Amount” must be filled in and nothing on the list gives it/u);
    strict_1.default.match(refused(plain, { ...buying_orders_js_1.BUYING, ordering: 'no' }), /nothing to take off/u);
    strict_1.default.match(refused(ordering, { ...buying_orders_js_1.BUYING, expected: buying_orders_js_1.EXPECTED }), /in this way already/u);
    // Two kinds of order would each not see the other's drafts.
    const label = 'Other orders';
    const second = (0, part_for_record_designs_js_1.changed)(ordering, customization.draftLinkedDocument(ordering, (0, part_for_record_designs_js_1.entity)('location'), label, 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        headerReference: { label: 'Supplier', target: (0, part_for_record_designs_js_1.entity)('party') },
        reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
        stock: 'supply',
    }));
    strict_1.default.match(refused(second, {
        kind: buying_orders_js_1.BUYING.kind,
        entity: (0, part_for_record_designs_js_1.entity)('custom_other_orders'),
        ordering: 'fromList',
        supplier: (0, part_for_record_designs_js_1.relation)('custom_other_orders_supplier'),
    }), /orders into Orders already\. Take that off first/u);
});
(0, node_test_1.default)('the approver reads what it does, and that it adds no permission', () => {
    const said = (0, declare_buying_orders_js_1.buyingOrdersSentences)(plain, ordering);
    strict_1.default.equal(said.length, 4);
    strict_1.default.match(said[0], /one draft “Orders” for each supplier.*nothing is sent/u);
    strict_1.default.match(said[2], /“Unit rate” starts with the price of the last “Orders”/u);
    strict_1.default.match(said[3], /No permission is added/u);
    strict_1.default.deepEqual((0, declare_buying_orders_js_1.buyingOrdersSentences)(ordering, ordering), []);
    strict_1.default.deepEqual((0, declare_buying_orders_js_1.buyingOrdersSentences)(ordering, plain), [
        'The Buying worklist no longer makes a “Orders”. What was made stays.',
    ]);
    for (const key of ['permissions', 'operations'])
        strict_1.default.deepEqual(ordering[key], (0, part_for_record_designs_js_1.changed)(plain, buying_orders_js_1.EXPECTED_FIELD)[key]);
});
(0, node_test_1.default)('the form and the drafter propose the same change', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(plain);
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.buyingOrdersKind, targets);
    strict_1.default.deepEqual(offers.map((o) => o.label), ['Orders']);
    const { kind, entity: type, ...choices } = buying_orders_js_1.BUYING;
    strict_1.default.ok(kind && type);
    const input = customization.changeKindFormInput(index_js_2.buyingOrdersKind, offers[0], {
        ...choices,
        expected: '',
    });
    strict_1.default.deepEqual(input, buying_orders_js_1.BUYING);
    const [built] = customization.changeKindMembers(index_js_2.buyingOrdersKind, input, targets);
    const scored = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === 'BL01');
    let step = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareBuyingOrders'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'scripted',
        next() {
            const answer = answers[step++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, scored.request, targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.ok(scored.expect.outcome === 'buyingOrders');
    strict_1.default.equal((0, build_eval_cases_js_1.dueDraftProblem)(scored.expect, result.patch), null);
});
