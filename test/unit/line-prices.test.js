"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICE-LIST-ANY-1: what Customize offers, refuses and says where a line that
 * is there starts from a price, and what the release of it holds.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const buying_orders_js_1 = require("../../packages/canonical-model/src/buying-orders.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const starting_prices_js_1 = require("../../packages/postgres-provider/src/starting-prices.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const derived_value_admission_js_1 = require("../../packages/postgres-provider/src/derived-value-admission.js");
const starting_value_offers_js_1 = require("../../packages/customization/src/starting-value-offers.js");
const buying_orders_js_2 = require("../helpers/buying-orders.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const refused = (authored, patch) => {
    const applied = (0, index_js_2.applyCustomizationPatches)(authored, [(0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(patch))], undefined, true);
    strict_1.default.notEqual(applied.status, 'applied');
    return JSON.stringify(applied);
};
const orders = line_prices_fixture_js_1.PRICE_SETUP.reduce((design, step) => (0, part_for_record_designs_js_1.changed)(design, step.draft()), customization_fixture_js_1.firstPartyAuthored);
const compile = (authored) => (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
(0, node_test_1.default)('the price of a line is offered with what it asks', () => {
    const offer = (0, starting_value_offers_js_1.startingValueOffers)(orders).find(({ fieldId }) => fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`));
    const { prices } = offer;
    strict_1.default.deepEqual(prices?.sources.map(({ value }) => value), [
        `priceLists ${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`)}`,
        `supplierPrices ${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`)}`,
    ]);
    strict_1.default.deepEqual(prices.quantities, [
        { value: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_quantity`), label: 'Quantity' },
    ]);
    strict_1.default.deepEqual(prices.parties, [
        { value: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_customer`), label: 'Customer of Orders' },
    ]);
    strict_1.default.deepEqual(prices.days, [
        { value: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_order_date`), label: 'Order date of Orders' },
    ]);
    strict_1.default.equal(prices.lastPaid, false);
});
(0, node_test_1.default)('a line that is there starts from the price lists, and compiles', () => {
    const priced = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(orders, line_prices_fixture_js_1.orderPrice), (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' }));
    compile(priced);
    const [rule] = (0, starting_value_schema_js_1.startingValues)(priced.resolvedValues);
    strict_1.default.equal(rule.fieldId, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`));
    for (const name of ['price', 'amount'])
        strict_1.default.equal(priced.fields.find((one) => one.fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_${name}`)).presence, 'optional', name);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(priced))).includes(starting_value_schema_js_1.PRICED_START_OPERATION_READER));
});
(0, node_test_1.default)('what does not hold together is refused in words', () => {
    const say = (more) => refused(orders, { ...line_prices_fixture_js_1.orderPrice, ...more });
    strict_1.default.match(say({ quantityField: undefined }), /Choose the quantity/u);
    strict_1.default.match(say({ whose: undefined }), /whose price it is: the customer/u);
    strict_1.default.match(say({ day: undefined }), /which day counts/u);
    strict_1.default.match(say({ percent: '10' }), /taken as it is/u);
    strict_1.default.match(say({ lastPrice: 'yes' }), /belongs to what a supplier asks/u);
    strict_1.default.match(say({
        from: `supplierPrices ${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`)}`,
        lastPrice: 'yes',
    }), /count as on order/u);
});
(0, node_test_1.default)('a field that keeps every place of a price is offered and made', () => {
    const offer = (0, starting_value_offers_js_1.startingValueOffers)(orders).find(({ fieldId }) => fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`));
    strict_1.default.equal(offer.prices.keepsPlaces, 2);
    const priced = (0, part_for_record_designs_js_1.changed)(orders, { ...line_prices_fixture_js_1.orderPrice, places: 'all' });
    const exact = (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price_exact`);
    strict_1.default.equal((0, starting_value_schema_js_1.startingValues)(priced.resolvedValues)[0]
        .fieldId, exact);
    // The typed price stays what it was, and the amount is made of the exact one.
    const amount = (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' });
    amount.value.expression.right.fieldId = exact;
    compile((0, part_for_record_designs_js_1.changed)(priced, amount));
});
const PRICE = (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`);
const EXACT = (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price_exact`);
/** What tells the exact price: itself, both notes and the amount made of it. */
const TELLS = [
    EXACT,
    `${EXACT}_comes_from`,
    `${EXACT}_looked_up`,
    (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_amount`),
];
const exactPrice = { ...line_prices_fixture_js_1.orderPrice, places: 'all' };
const exactAmount = () => {
    const amount = (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' });
    amount.value.expression.right.fieldId = EXACT;
    return amount;
};
/** Orders with technicians, who read the lines and write none. */
const withTechnicians = () => {
    const { kind, role } = (0, role_reads_fixture_js_1.technicianRole)(orders, ['party', 'item', 'price_list', 'price_list_entry']
        .concat('price_list_assignment')
        .map((one) => (0, role_reads_fixture_js_1.permission)(`${one}_read`)));
    return (0, part_for_record_designs_js_1.changed)(orders, {
        kind,
        role: {
            ...role,
            // Who writes a line has to see its price.
            applicationPermissions: role.applicationPermissions.filter((id) => !id.startsWith((0, role_reads_fixture_js_1.permission)(line_prices_fixture_js_1.LINES)) || id.endsWith('_read')),
        },
    });
};
/** What the technician does not see, in the release every door reads. */
const kept = (design) => ((0, role_reads_js_1.compiledRoleReads)((0, index_js_1.normalizeApplicationPackage)(structuredClone(design))) ?? [])
    .filter((one) => one.entityId === (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.LINES))
    .flatMap(({ hiddenFieldIds }) => hiddenFieldIds);
const holds = (all, some) => some.filter((id) => all.includes(id));
(0, node_test_1.default)('the exact price is hidden with the price, whichever came first', () => {
    const first = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(withTechnicians(), exactPrice), exactAmount()), (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES, PRICE));
    strict_1.default.deepEqual(holds(kept(first), [PRICE, ...TELLS]), [PRICE, ...TELLS]);
    compile(first);
    // What leaves by itself and would name it stops the hiding, as for the price.
    for (const part of [
        'documentTemplateRevisions',
        'documentEmails',
        'customerLinks',
        'workflows',
    ])
        strict_1.default.match(String((0, role_reads_js_1.roleReadsProblem)({
            ...first,
            [part]: [{ label: 'Slip', shows: { fieldId: EXACT } }],
        })?.rule), /“Price” cannot be hidden from “Technician”: .*“Price exact”/u, part);
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(first), null);
    const then = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(withTechnicians(), (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES, PRICE)), exactPrice), exactAmount());
    strict_1.default.deepEqual(holds(kept(then), [PRICE, ...TELLS]), [PRICE, ...TELLS]);
    // Given back, both are seen again.
    const back = (0, part_for_record_designs_js_1.changed)(first, (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES));
    strict_1.default.deepEqual(holds(kept(back), [PRICE, ...TELLS]), []);
});
(0, node_test_1.default)('the exact price stays hidden with the price while its rule is off', () => {
    const live = (0, part_for_record_designs_js_1.changed)(withTechnicians(), exactPrice);
    const off = (0, part_for_record_designs_js_1.changed)(live, {
        kind: 'declareStartingValue',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.LINES),
        fieldId: EXACT,
        remove: 'yes',
    });
    const hidden = (0, part_for_record_designs_js_1.changed)(off, (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES, PRICE));
    const three = TELLS.slice(0, 3);
    strict_1.default.deepEqual(holds(kept(hidden), three), three);
    const again = (0, part_for_record_designs_js_1.changed)(hidden, exactPrice);
    strict_1.default.deepEqual(holds(kept(again), three), three);
    compile(again);
});
(0, node_test_1.default)('the approver reads what an amount made of the old price does', () => {
    const amount = (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' });
    const before = (0, part_for_record_designs_js_1.changed)(orders, amount);
    const words = (0, starting_value_offers_js_1.startingValueChangeSentences)(before, (0, part_for_record_designs_js_1.changed)(before, exactPrice)).join('\n');
    strict_1.default.match(words, /“Amount” is still made of “Price”: .*stays empty until its formula uses “Price exact”/u);
    strict_1.default.doesNotMatch((0, starting_value_offers_js_1.startingValueChangeSentences)(orders, (0, part_for_record_designs_js_1.changed)(orders, exactPrice)).join(), /still made of/u);
});
(0, node_test_1.default)('where the price is off a page, the exact one and its notes are too', () => {
    const kept = (0, part_for_record_designs_js_1.changed)(withTechnicians(), (0, role_reads_fixture_js_1.hide)(line_prices_fixture_js_1.LINES, PRICE));
    const table = (design) => design.surfaces.find((one) => one.surfaceId === `northstar.app:surface.${line_prices_fixture_js_1.ORDERS}_detail`).composition.children[0];
    const before = table(kept).columns.length;
    table(kept).columns = table(kept).columns.filter((column) => column.field !== PRICE);
    strict_1.default.equal(table(kept).columns.length, before - 1);
    const priced = (0, part_for_record_designs_js_1.changed)(kept, exactPrice);
    strict_1.default.deepEqual(table(priced).columns.filter(({ field: id }) => TELLS.includes(id)), table(kept).columns.filter(({ field: id }) => TELLS.includes(id)));
    // It stands in one place: beside the price, in the form of an order's lines.
    const places = priced.surfaces.filter((one) => JSON.stringify(one).includes(`"${EXACT}`));
    strict_1.default.deepEqual(places.map((one) => one.surfaceId), [`northstar.app:surface.${line_prices_fixture_js_1.ORDERS}_form`]);
    compile(priced);
    const words = (0, starting_value_offers_js_1.startingValueChangeSentences)(kept, priced).join('\n');
    strict_1.default.match(words, /“Price exact” is hidden from every role from which “Price” is hidden, now or later \(“Technician”\)/u);
    strict_1.default.match(words, /“Price” had to be filled in until now; it may be empty/u);
    strict_1.default.equal(priced.fields.find((one) => one.fieldId === PRICE).presence, 'optional');
});
(0, node_test_1.default)('a price has more places than its field: empty and said, never rounded', () => {
    const rule = {
        names: { source: 'Price lists' },
        decimal: { precision: 18, scale: 2 },
    };
    const at = (value) => (0, starting_prices_js_1.startingPriceOf)(rule, { value, basis: 'A' });
    strict_1.default.deepEqual(at('9.500000'), { value: '9.5', basis: 'A' });
    strict_1.default.equal(at('0.125').value, null);
    strict_1.default.match(String(at('0.125').basis), /0\.125, more decimal places/u);
});
(0, node_test_1.default)('a refusal over a price tells neither the figure nor its list', () => {
    const rule = {
        names: { source: 'Price lists' },
        decimal: { precision: 18, scale: 2 },
    };
    const refused = (0, starting_prices_js_1.mustBeFilled)((0, starting_prices_js_1.startingPriceOf)(rule, { value: '0.125', basis: 'Price list “W”' }));
    strict_1.default.doesNotMatch(refused, /0\.125|“W”/u, 'a refusal tells a price that may be hidden');
    strict_1.default.equal(refused, 'The price has more decimal places than this field keeps, and this field must be filled. Type the value yourself.');
    strict_1.default.equal((0, starting_prices_js_1.mustBeFilled)({ basis: 'No price in CAD' }), 'No price in CAD, and this field must be filled. Type the value yourself.');
});
(0, node_test_1.default)('what every company shares starts from no price', () => {
    const shared = line_prices_fixture_js_1.PRICE_SETUP.reduce((design, step) => (0, part_for_record_designs_js_1.changed)(design, JSON.parse(JSON.stringify(step.draft()).replaceAll('entityOwned', 'tenantShared'))), customization_fixture_js_1.firstPartyAuthored);
    strict_1.default.match(refused(shared, line_prices_fixture_js_1.orderPrice), /shared by all companies/u);
});
(0, node_test_1.default)('the approver reads what a price does, and only what can be done today', () => {
    const words = (0, starting_value_offers_js_1.startingValueChangeSentences)(orders, (0, part_for_record_designs_js_1.changed)(orders, line_prices_fixture_js_1.orderPrice)).join('\n');
    for (const said of [
        /closest price in the price lists/u,
        /one without a price stays without it/u,
        /asked again when the quantity is changed/u,
        /never rounded: “Price” keeps 2 decimal places/u,
        /Nothing is converted/u,
    ])
        strict_1.default.match(words, said);
    strict_1.default.doesNotMatch(words, /or the customer is changed/u);
});
(0, node_test_1.default)('the currency of a priced record is fixed with the rule', () => {
    const fixed = (design) => (design.createOnlyFields ?? []).filter((one) => one.fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_currency`));
    strict_1.default.deepEqual(fixed(orders), []);
    const priced = (0, part_for_record_designs_js_1.changed)(orders, line_prices_fixture_js_1.orderPrice);
    strict_1.default.equal(fixed(priced)[0].keepsSaved, true);
    // A currency that may be left empty names none.
    const loose = structuredClone(orders);
    loose.fields.find((one) => one.fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_currency`)).presence = 'optional';
    strict_1.default.match(refused(loose, line_prices_fixture_js_1.orderPrice), /must be filled in/u);
});
(0, node_test_1.default)('a typed amount is worked out over saved records only where it says so', () => {
    const entries = (more) => (0, derived_value_admission_js_1.changedStoredComputations)(orders, (0, part_for_record_designs_js_1.changed)(orders, (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', more)));
    strict_1.default.deepEqual(entries({}), [(0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.LINES)]);
    strict_1.default.deepEqual(entries({ savedRecords: 'keep' }), []);
    const marked = (0, part_for_record_designs_js_1.changed)(orders, (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.LINES, 'quantity', { savedRecords: 'keep' }));
    // It may end again; another formula, which leaves worked-out amounts of the
    // old one, may not go live over them.
    strict_1.default.deepEqual((0, derived_value_admission_js_1.changedStoredComputations)(marked, orders), []);
    const other = structuredClone(marked);
    other.derivedDecimals.find((one) => one.fieldId === (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_amount`)).expression = { kind: 'field', fieldId: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_price`) };
    strict_1.default.deepEqual((0, derived_value_admission_js_1.changedStoredComputations)(marked, other), [(0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.LINES)]);
});
(0, node_test_1.default)('supplier prices: one record type, made with the first rule', () => {
    const buying = (0, buying_orders_js_2.withBuying)();
    strict_1.default.ok((0, buying_orders_js_1.buyingOrdersDeclared)(buying)?.amount);
    const priced = (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(buying, buying_orders_js_2.SUPPLIER_PRICED), buying_orders_js_2.AMOUNT_WORKED_OUT);
    strict_1.default.ok(priced.entities.some((one) => one.entityId === (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.SUPPLIER_PRICES)));
    // The line works its amount out: the buying list no longer writes it.
    strict_1.default.equal((0, buying_orders_js_1.buyingOrdersDeclared)(priced)?.amount, undefined);
    compile(priced);
});
const role = (reads) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: 'clerk',
        label: 'Clerk',
        applicationPermissions: reads.map((local) => `northstar.app:permission.${local}`),
    },
});
(0, node_test_1.default)('a role that reads the line and not the lists stops the rule', () => {
    const lines = [`${line_prices_fixture_js_1.LINES}_read`, `${line_prices_fixture_js_1.ORDERS}_read`, 'party_read', 'item_read'];
    strict_1.default.match(refused((0, part_for_record_designs_js_1.changed)(orders, role(lines)), line_prices_fixture_js_1.orderPrice), /must be able to see/u);
    const lists = ['price_list', 'price_list_entry', 'price_list_assignment'];
    (0, part_for_record_designs_js_1.changed)((0, part_for_record_designs_js_1.changed)(orders, role([...lines, ...lists.map((one) => `${one}_read`)])), line_prices_fixture_js_1.orderPrice);
});
(0, node_test_1.default)('who sees only their own orders is told no last price of others', () => {
    const design = structuredClone((0, buying_orders_js_2.withBuying)());
    design.roleReads = [
        {
            schemaVersion: 'v6',
            roleKey: 'admin',
            entityId: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
            ownRelationId: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_supplier`),
        },
    ];
    strict_1.default.match(refused(design, buying_orders_js_2.SUPPLIER_PRICED), /tell it somebody else’s/u);
});
(0, node_test_1.default)('the closest price is one text, with and without a list', () => {
    const at = {
        live: () => 'TRUE',
        column: (_, id) => id,
        table: () => 'x',
        key: () => 'id',
        link: (id) => id,
    };
    const rows = { optimisticRevision: { column: 'rev' } };
    const sql = (0, starting_prices_js_1.rankedPriceSql)({
        sql: at,
        rows,
        valueFieldId: 'price',
        minimumFieldId: 'minimum',
        isItem: 'TRUE',
        quantity: '5',
        dated: { asOf: 'today', range: { fromFieldId: 'f', toFieldId: 't' } },
    });
    strict_1.default.match(sql, /ORDER BY r\.minimum DESC, r\.f DESC NULLS LAST/u);
    strict_1.default.doesNotMatch(sql, / t\./u);
});
