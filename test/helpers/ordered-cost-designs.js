"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.relation = exports.ORDER = exports.JOB = exports.FOR_JOB = exports.field = exports.entity = exports.changed = exports.countsByQuantity = exports.orderedPartsBase = exports.countsForAssemblies = exports.countsForJobs = exports.orderedCostBase = exports.assemblyChain = exports.stage = exports.AMOUNT = exports.FOR_ASSEMBLY = exports.SUBCONTRACT = exports.ASSEMBLY = void 0;
/**
 * SMALL-GAPS-271: work ordered from somebody else, in two trades. A repair
 * shop orders grinding for a line of a job and gets an outside bill; a maker
 * orders galvanising for an assembly by a link straight to it and gets a
 * subcontract bill. The words belong to a test case only; no database here.
 */
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
Object.defineProperty(exports, "changed", { enumerable: true, get: function () { return part_for_record_designs_js_1.changed; } });
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return part_for_record_designs_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return part_for_record_designs_js_1.field; } });
Object.defineProperty(exports, "FOR_JOB", { enumerable: true, get: function () { return part_for_record_designs_js_1.FOR_JOB; } });
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return part_for_record_designs_js_1.JOB; } });
Object.defineProperty(exports, "ORDER", { enumerable: true, get: function () { return part_for_record_designs_js_1.ORDER; } });
Object.defineProperty(exports, "relation", { enumerable: true, get: function () { return part_for_record_designs_js_1.relation; } });
exports.ASSEMBLY = 'custom_assembly';
exports.SUBCONTRACT = 'custom_subcontract_bill';
exports.FOR_ASSEMBLY = `${part_for_record_designs_js_1.ORDER}_lines_for_assembly`;
exports.AMOUNT = (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_amount`);
const stage = (local) => `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.ORDER}_${local}`;
exports.stage = stage;
/** Assemblies that collect costs, orders for them and their bill: two changes
 * on an application that has the orders. */
function assemblyChanges() {
    const bill = (0, linked_document_draft_js_1.openDocument)((0, part_for_record_designs_js_1.entity)(exports.SUBCONTRACT), 'Subcontract bill', (0, part_for_record_designs_js_1.entity)('party'), 'SC', 'debit', 'payable');
    const patches = [...bill];
    const posting = patches.pop();
    return [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Assembly',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                { kind: 'declareJournalCostObject', entityId: (0, part_for_record_designs_js_1.entity)(exports.ASSEMBLY) },
                {
                    kind: 'addLink',
                    entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`),
                    label: 'For assembly',
                    target: (0, part_for_record_designs_js_1.entity)(exports.ASSEMBLY),
                },
            ],
        },
        {
            kind: 'changeSet',
            patches: [
                ...patches,
                {
                    kind: 'addLink',
                    entity: (0, part_for_record_designs_js_1.entity)(`${exports.SUBCONTRACT}_lines`),
                    label: 'Assembly',
                    target: (0, part_for_record_designs_js_1.entity)(exports.ASSEMBLY),
                },
                {
                    kind: 'addLink',
                    entity: (0, part_for_record_designs_js_1.entity)(`${exports.SUBCONTRACT}_lines`),
                    label: 'Ordered as',
                    target: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`),
                },
                {
                    ...posting,
                    costObjectLink: (0, part_for_record_designs_js_1.relation)(`${exports.SUBCONTRACT}_lines_assembly`),
                },
            ],
        },
    ];
}
const withAssemblies = (base) => assemblyChanges().reduce(part_for_record_designs_js_1.changed, base);
/** The same from the shipped application, one saved change after the other. */
const assemblyChain = () => [
    (0, part_for_record_designs_js_1.orderDraft)(customization_fixture_js_1.firstPartyAuthored),
    ...assemblyChanges(),
];
exports.assemblyChain = assemblyChain;
/** Both trades in one application, before what is ordered counts. */
const orderedCostBase = () => withAssemblies((0, part_for_record_bills_js_1.withBills)((0, part_for_record_designs_js_1.withOrderingFor)(true)));
exports.orderedCostBase = orderedCostBase;
exports.countsForJobs = {
    kind: 'declareOrderedCost',
    entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
    link: (0, part_for_record_designs_js_1.relation)(part_for_record_designs_js_1.FOR_JOB),
    amountField: exports.AMOUNT,
    stages: [(0, exports.stage)('open')],
};
exports.countsForAssemblies = {
    ...exports.countsForJobs,
    entity: (0, part_for_record_designs_js_1.entity)(exports.ASSEMBLY),
    link: (0, part_for_record_designs_js_1.relation)(exports.FOR_ASSEMBLY),
    stages: [(0, exports.stage)('open'), (0, exports.stage)('closed')],
};
/**
 * ORDERED-PARTS-1: the same two trades billed in parts. The workshop's outside
 * bill and credit say how much of what, and a credit names the line of the
 * bill; the maker's subcontract bill has amounts only.
 */
const orderedPartsBase = () => (0, part_for_record_designs_js_1.changed)((0, part_for_record_bills_js_1.withCreditAndInvoice)((0, exports.orderedCostBase)()), {
    kind: 'changeSet',
    patches: [
        ...[part_for_record_bills_js_1.OUTSIDE, part_for_record_bills_js_1.OUTSIDE_CREDIT].flatMap((type) => [
            {
                kind: 'addField',
                entity: (0, part_for_record_designs_js_1.entity)(`${type}_lines`),
                field: { label: 'Quantity', type: 'decimal', scale: 3 },
            },
            {
                kind: 'addField',
                entity: (0, part_for_record_designs_js_1.entity)(`${type}_lines`),
                field: { label: 'Unit', type: 'text' },
            },
        ]),
        {
            kind: 'addLink',
            entity: (0, part_for_record_designs_js_1.entity)(`${part_for_record_bills_js_1.OUTSIDE_CREDIT}_lines`),
            label: 'Bill line',
            target: (0, part_for_record_designs_js_1.entity)(`${part_for_record_bills_js_1.OUTSIDE}_lines`),
        },
    ],
});
exports.orderedPartsBase = orderedPartsBase;
exports.countsByQuantity = {
    ...exports.countsForJobs,
    quantityField: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_requested`),
    unitField: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit`),
    billedQuantities: [
        (0, part_for_record_designs_js_1.field)(`${part_for_record_bills_js_1.OUTSIDE}_lines_quantity`),
        (0, part_for_record_designs_js_1.field)(`${part_for_record_bills_js_1.OUTSIDE_CREDIT}_lines_quantity`),
    ],
    billedUnits: [
        (0, part_for_record_designs_js_1.field)(`${part_for_record_bills_js_1.OUTSIDE}_lines_unit`),
        (0, part_for_record_designs_js_1.field)(`${part_for_record_bills_js_1.OUTSIDE_CREDIT}_lines_unit`),
    ],
};
