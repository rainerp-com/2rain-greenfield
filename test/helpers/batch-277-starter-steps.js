"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NEW_CHOICES = exports.wholeStarter = exports.SITES = exports.BUYING = exports.SALES = void 0;
/**
 * BATCH-277: the ready-made company with every step taken (STARTER-2), and the
 * new choices of the other pieces beside it: a bill at another price, prices of
 * the lists, a link that starts by itself, the name behind a link on a paper,
 * and things asked for by kind. Drafts only, as the forms of Customize make them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const document_template_draft_js_1 = require("../../packages/customization/src/document-template-draft.js");
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const kind_count_steps_js_1 = require("./kind-count-steps.js");
const link_start_fixture_js_1 = require("./link-start-fixture.js");
const paper_names_design_js_1 = require("./paper-names-design.js");
const starter_rounds_js_1 = require("./starter-rounds.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.SALES = 'custom_sales_orders';
exports.BUYING = 'custom_purchase_orders';
exports.SITES = 'custom_sites';
const price = (order, from, whose) => ({
    kind: 'declareStartingValue',
    entity: (0, three_in_one_setup_js_1.entity)(`${order}_lines`),
    fieldId: (0, three_in_one_setup_js_1.field)(`${order}_lines_unit_price`),
    from: `${from} ${(0, three_in_one_setup_js_1.relation)(`${order}_lines_product`)}`,
    quantityField: (0, three_in_one_setup_js_1.field)(`${order}_lines_ordered`),
    whose: (0, three_in_one_setup_js_1.relation)(`${order}_${whose}`),
    day: 'today',
});
/** Every round of the starter, as its page drafts it. */
const wholeStarter = () => {
    const shop = (0, starter_rounds_js_1.company)(index_js_1.DISTRIBUTION_STARTER);
    const rounds = [];
    for (let open = shop.ticked(); open.length; open = shop.ticked()) {
        const drafted = shop.draft(open.map((step) => ({ step: step.id, ...step.names })));
        strict_1.default.ok(!('refusal' in drafted), JSON.stringify(drafted));
        shop.put(drafted.change);
        rounds.push({
            name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
            draft: () => drafted.change,
        });
    }
    // Customers take a link once a field of the company's own is live on them.
    return [
        ...rounds,
        { name: 'A field of a customer', draft: () => link_start_fixture_js_1.CUSTOMER_FIELD },
    ];
};
exports.wholeStarter = wholeStarter;
exports.NEW_CHOICES = [
    {
        name: 'A bill may say another price than the goods came in at',
        draft: () => ({
            kind: 'declareStockCosts',
            entity: (0, three_in_one_setup_js_1.entity)('custom_supplier_bills'),
            billPrice: true,
        }),
    },
    {
        name: 'What is sold and bought starts from its own price',
        draft: () => (0, three_in_one_setup_js_1.set)([
            price(exports.SALES, 'priceLists', 'customer'),
            price(exports.BUYING, 'supplierPrices', 'supplier'),
        ]),
    },
    {
        name: 'Sites, and the usual one of a customer',
        draft: () => (0, three_in_one_setup_js_1.set)([
            // Customers are shared by every company, so their sites are too.
            {
                kind: 'addRecordType',
                label: 'Sites',
                companyOwnership: 'tenantShared',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)('party'), 'Usual site', (0, three_in_one_setup_js_1.entity)(exports.SITES), false),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(exports.SALES), 'Site', (0, three_in_one_setup_js_1.entity)(exports.SITES), false),
        ]),
    },
    {
        name: 'An order starts from the usual site of its customer',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, three_in_one_setup_js_1.entity)(exports.SALES),
            fieldId: (0, three_in_one_setup_js_1.relation)(`${exports.SALES}_site`),
            from: `${(0, three_in_one_setup_js_1.relation)(`${exports.SALES}_customer`)} ${(0, three_in_one_setup_js_1.relation)('custom_party_usual_site')}`,
        }),
    },
    ...kind_count_steps_js_1.JIG_STEPS,
    {
        name: 'A paper that names the customer and the site',
        draft: (authored) => (0, document_template_draft_js_1.draftDocumentTemplate)((0, paper_names_design_js_1.paperTargets)(authored), {
            kind: 'addDocumentTemplateRevision',
            entity: (0, three_in_one_setup_js_1.entity)(exports.SALES),
            templateEdit: {
                label: 'Way bill',
                documentKind: 'workOrder',
                identityField: (0, three_in_one_setup_js_1.field)(`${exports.SALES}_name`),
                fields: [
                    (0, three_in_one_setup_js_1.field)(`${exports.SALES}_name`),
                    (0, paper_names_design_js_1.via)((0, three_in_one_setup_js_1.relation)(`${exports.SALES}_customer`), (0, three_in_one_setup_js_1.field)('party_name')),
                    (0, paper_names_design_js_1.via)((0, three_in_one_setup_js_1.relation)(`${exports.SALES}_site`), (0, three_in_one_setup_js_1.field)(`${exports.SITES}_name`)),
                ],
                format: { currency: 'CAD' },
            },
        }),
    },
];
