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
 * CUSTOMER-TERMS-1: the days themselves, and the change in Customize that
 * offers them: where, what it adds, its refusals and sentences, and that the
 * form and the assistant propose the same.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const due_terms_js_1 = require("../../packages/canonical-model/src/due-terms.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const due_terms_offers_js_1 = require("../../packages/customization/src/due-terms-offers.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const { authored: plain } = (0, three_in_one_setup_js_1.composeSteps)(move_in_design_js_1.MOVE_IN_STEPS.slice(0, -2));
const apply = (base, ...patches) => customization.applyCustomizationPatches(base, patches.map((p) => customization.CustomizationPatchSchema.parse(p)), undefined, true);
const applied = (base, ...patches) => {
    const result = apply(base, ...patches);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const refused = (base, patch) => {
    const result = apply(base, patch);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.code, 'CUSTOMIZE_DUE_TERMS_INVALID');
    return String(result.message);
};
const says = (local, more = {}) => ({
    kind: 'declareDueTerms',
    entity: (0, three_in_one_setup_js_1.entity)(local),
    companyDays: '30',
    ...more,
});
const itemOf = (def, local) => def.openItems.find((i) => i.entityId === (0, three_in_one_setup_js_1.entity)(local));
const termsOf = (def, local) => itemOf(def, local).dueTerms;
(0, node_test_1.default)('a day is counted from the document date', () => {
    const days = (count) => ({ kind: 'days', days: count });
    const month = { kind: 'endOfNextMonth' };
    for (const [from, answer, due] of [
        ['2026-06-03', days(30), '2026-07-03'],
        ['2026-06-03', days(14), '2026-06-17'],
        ['2026-06-03', days(45), '2026-07-18'],
        ['2026-06-03', days(0), '2026-06-03'],
        ['2026-12-31', days(1), '2027-01-01'],
        ['2026-06-03', month, '2026-07-31'],
        ['2026-01-31', month, '2026-02-28'],
        ['2028-01-31', month, '2028-02-29'],
        ['2026-11-30', month, '2026-12-31'],
        ['2026-12-01', month, '2027-01-31'],
    ])
        strict_1.default.equal((0, due_terms_js_1.dueDateOf)(from, answer), due);
});
(0, node_test_1.default)('nothing filled in is no answer, 0 is one, and two answers are none', () => {
    strict_1.default.deepEqual((0, due_terms_js_1.readDueAnswer)(null, null), { status: 'none' });
    strict_1.default.deepEqual((0, due_terms_js_1.readDueAnswer)(null, false), { status: 'none' });
    strict_1.default.deepEqual((0, due_terms_js_1.readDueAnswer)(0, null), {
        status: 'said',
        answer: { kind: 'days', days: 0 },
    });
    strict_1.default.equal((0, due_terms_js_1.readDueAnswer)('14', true).status, 'both');
    for (const bad of ['-1', '3651', '99999'])
        strict_1.default.equal((0, due_terms_js_1.readDueAnswer)(bad, null).status, 'range', bad);
});
(0, node_test_1.default)('today: an invoice cannot start with the days of its customer', () => {
    const rate = { label: 'Agreed days', type: 'number' };
    const invoice = (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE);
    const fielded = applied(plain, { kind: 'addField', entity: 'northstar.app:entity.party', field: rate }, { kind: 'addField', entity: invoice, field: rate });
    const link = itemOf(fielded, move_in_design_js_1.INVOICE).counterpartyRelationId;
    const result = apply(fielded, {
        kind: 'declareStartingValue',
        entity: invoice,
        fieldId: `northstar.app:field.${move_in_design_js_1.INVOICE}_agreed_days`,
        from: `${link} northstar.app:field.custom_party_agreed_days`,
    });
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.match(String(result.message), /made from what is billed; let the field start on the record that is billed/u);
});
(0, node_test_1.default)('it brings its own fields, on a built-in customer too', () => {
    const live = applied(plain, says(move_in_design_js_1.INVOICE));
    const terms = termsOf(live, move_in_design_js_1.INVOICE);
    strict_1.default.equal(terms.counterparty.entityId, 'northstar.app:entity.party');
    strict_1.default.deepEqual(terms.company, { kind: 'days', days: 30 });
    const labels = live.fields
        .filter((f) => [
        terms.counterparty.daysFieldId,
        terms.counterparty.endOfNextMonthFieldId,
        itemOf(live, move_in_design_js_1.INVOICE).dueDateFieldId,
    ].includes(String(f.fieldId)))
        .map((f) => f.label)
        .sort();
    strict_1.default.deepEqual(labels, [
        'Days to pay',
        'Due at the end of the next month',
        'Due date',
    ]);
    // Bills use the same two of the one record type.
    const both = applied(live, says(move_in_design_js_1.BILL, { companyDays: undefined, companyEnd: 'yes' }));
    strict_1.default.deepEqual(termsOf(both, move_in_design_js_1.BILL).counterparty, {
        ...terms.counterparty,
        name: 'Supplier',
    });
    strict_1.default.equal(terms.counterparty.name, 'Customer');
    strict_1.default.match((0, due_terms_offers_js_1.dueTermsSentences)(plain, live).join(' '), /“Payment terms”, which the ready-made Customer has already, is not read\./u);
    // Only Issue of that type carries it, and an older runtime refuses it.
    const revision = (0, index_js_1.normalizeApplicationPackage)(live);
    const bound = (0, open_item_js_1.bindOpenItems)(revision);
    strict_1.default.ok(bound.status === 'bound');
    const carrying = [...bound.binding.operations].filter(([, one]) => 'dueTerms' in one);
    strict_1.default.deepEqual(carrying.map(([id]) => id), [`northstar.app:operation.${move_in_design_js_1.INVOICE}_action_issue`]);
    strict_1.default.ok((0, due_terms_js_1.declaresDueTerms)(revision));
    strict_1.default.ok(!(0, due_terms_js_1.declaresDueTerms)((0, index_js_1.normalizeApplicationPackage)(plain)));
});
(0, node_test_1.default)('naming it again changes it, and it can be taken off', () => {
    const live = applied(plain, says(move_in_design_js_1.INVOICE));
    strict_1.default.match(refused(live, says(move_in_design_js_1.INVOICE)), /already due this way/u);
    const fields = live.fields.length;
    const more = applied(live, says(move_in_design_js_1.INVOICE, { companyDays: '45' }));
    strict_1.default.equal(more.fields.length, fields);
    strict_1.default.match((0, due_terms_offers_js_1.dueTermsSentences)(live, more).join('\n'), /now gets its “Due date” when it is issued\..*else the company \(45 days for every company here\)\. Before: .*\(30 days for every company here\)\./u);
    const off = applied(more, {
        kind: 'declareDueTerms',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE),
        remove: 'yes',
    });
    strict_1.default.equal(itemOf(off, move_in_design_js_1.INVOICE).dueTerms, undefined);
    strict_1.default.ok(itemOf(off, move_in_design_js_1.INVOICE).dueDateFieldId);
    strict_1.default.match((0, due_terms_offers_js_1.dueTermsSentences)(more, off).join('\n'), /no longer gets a due date.*Those issued keep theirs/u);
});
(0, node_test_1.default)('what cannot be is refused in words', () => {
    for (const [patch, words] of [
        [says(move_in_design_js_1.INVOICE, { companyEnd: 'yes' }), /one of the two/u],
        [says(move_in_design_js_1.INVOICE, { companyDays: undefined }), /one of the two/u],
        [says(move_in_design_js_1.INVOICE, { companyDays: '3651' }), /At most 3650/u],
        [
            says('custom_customer_credits'),
            /A credit note, a deposit or money paid back has no days to pay/u,
        ],
        [says('custom_customer_payments'), /has no days to pay/u],
        [
            says(move_in_design_js_1.INVOICE, { partyDays: 'northstar.app:field.party_name' }),
            /whole-number field/u,
        ],
        [
            says(move_in_design_js_1.INVOICE, { orders: ['northstar.app:entity.party new'] }),
            /listed records/u,
        ],
        [
            { kind: 'declareDueTerms', entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE), remove: 'yes' },
            /no days to pay to take off/u,
        ],
    ])
        strict_1.default.match(refused(plain, patch), words);
    const offered = (0, due_terms_offers_js_1.dueTermsOffers)(plain).map((o) => o.entityId);
    strict_1.default.ok(offered.includes((0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE)));
    strict_1.default.ok(offered.includes((0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL)));
    strict_1.default.ok(!offered.some((id) => /credit|payment/u.test(id)), offered.join());
});
(0, node_test_1.default)('an order is asked before the customer', () => {
    const offer = (0, due_terms_offers_js_1.dueTermsOffers)(plain).find((o) => o.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE));
    strict_1.default.ok(offer.orders.length, 'no record this is made from is offered');
    const live = applied(plain, says(move_in_design_js_1.INVOICE, { orders: [offer.orders[0].value] }));
    const terms = termsOf(live, move_in_design_js_1.INVOICE);
    strict_1.default.equal(terms.orders?.length, 1);
    strict_1.default.match((0, due_terms_js_1.dueOrderWords)(terms), /^the date typed on the draft itself, else the .+ it is made from, else the Customer, else the company \(30 days for every company here\)$/u);
});
(0, node_test_1.default)('the form and the assistant propose the same; it waits for its own review', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(plain));
    const offers = customization.changeKindOffers(index_js_2.dueTermsKind, targets);
    const offer = offers.find((o) => o.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE));
    const input = customization.changeKindFormInput(index_js_2.dueTermsKind, offer, {
        companyDays: '30',
    });
    strict_1.default.deepEqual(input, says(move_in_design_js_1.INVOICE, { orders: [] }));
    const [built] = customization.changeKindMembers(index_js_2.dueTermsKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareDueTerms'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-due-terms',
        next() {
            const answer = answers.shift();
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(answers.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Invoices are due after 30 days unless the customer has other days', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.ok(staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareDueTerms'));
});
