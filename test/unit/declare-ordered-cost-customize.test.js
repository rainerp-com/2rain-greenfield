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
 * SMALL-GAPS-271, REPAIR S33: "Ordered cost" in Customize. What it offers,
 * what it refuses in words, what the approver reads, the compiled block, and
 * the words on the page. `ordered-cost` places real orders on a database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_ordered_js_1 = require("../../apps/web/src/record-ordered.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ordered_cost_js_1 = require("../../packages/canonical-model/src/ordered-cost.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const record_ordered_read_js_1 = require("../../packages/postgres-provider/src/record-ordered-read.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const helpers_js_1 = require("../compiler/helpers.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_ordered_cost_js_1 = require("../../packages/customization/src/apply/declare-ordered-cost.js");
const index_js_3 = require("../../packages/customization/src/change-kinds/index.js");
const ordered_cost_designs_js_1 = require("../helpers/ordered-cost-designs.js");
const base = (0, ordered_cost_designs_js_1.orderedCostBase)();
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const targetsOf = (authored) => customization.customizationTargets(normalized(authored));
const refusal = (patch, on = base) => {
    const result = customization.applyCustomizationPatches(on, [
        customization.CustomizationPatchSchema.parse(patch),
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result.status === 'refused' ? result.message : '';
};
const both = (0, ordered_cost_designs_js_1.changed)((0, ordered_cost_designs_js_1.changed)(base, ordered_cost_designs_js_1.countsForJobs), ordered_cost_designs_js_1.countsForAssemblies);
(0, node_test_1.default)('it is offered for a record that collects costs, by the links whose bill can take its place', () => {
    const offers = targetsOf(base).orderedCostOffers;
    strict_1.default.deepEqual(offers.map((offer) => [offer.entityId, offer.link, offer.counts]), [
        [(0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ASSEMBLY), (0, ordered_cost_designs_js_1.relation)(ordered_cost_designs_js_1.FOR_ASSEMBLY), false],
        [(0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.JOB), ordered_cost_designs_js_1.countsForJobs.link, false],
    ]);
    strict_1.default.deepEqual(offers[0].amounts, [{ value: ordered_cost_designs_js_1.AMOUNT, label: 'Amount' }]);
    strict_1.default.deepEqual(offers[0].stages.map(({ label }) => label), ['Draft', 'Open', 'Closed', 'Cancelled']);
    strict_1.default.equal(targetsOf(both).orderedCostOffers[0].counts, true);
});
(0, node_test_1.default)('each trade is resolved to its own order, link and bill', () => {
    const [jobs, assemblies] = (0, ordered_cost_js_1.bindOrderedCosts)(both);
    strict_1.default.equal(jobs.recordLine.entityId, (0, ordered_cost_designs_js_1.entity)(`${ordered_cost_designs_js_1.JOB}_lines`));
    strict_1.default.deepEqual(jobs.bills.map((bill) => bill.entityId), [(0, ordered_cost_designs_js_1.entity)('custom_outside_bill')]);
    strict_1.default.equal(assemblies.recordLine, undefined);
    strict_1.default.deepEqual(assemblies.bills.map((bill) => bill.entityId), [(0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.SUBCONTRACT)]);
    strict_1.default.equal(jobs.orderEntityId, (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER));
    strict_1.default.equal(jobs.item.relationId, (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_lines_product`));
});
(0, node_test_1.default)('what cannot hold is refused in words, on the form and in the compiler', () => {
    strict_1.default.equal(refusal({ ...ordered_cost_designs_js_1.countsForJobs, stages: [] }), 'Choose the amount of an ordered line and the stages of the order at which it counts.');
    strict_1.default.equal(refusal({
        ...ordered_cost_designs_js_1.countsForJobs,
        amountField: (0, ordered_cost_designs_js_1.field)(`${ordered_cost_designs_js_1.ORDER}_lines_unit_rate`),
    }), 'Choose the amount of a line of Orders: a number with two decimal places.');
    strict_1.default.equal(refusal({ ...ordered_cost_designs_js_1.countsForJobs, link: (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.ORDER}_lines_parent`) }), 'Choose a link from the lines of an order to Jobs, or to a line of it.');
    strict_1.default.match(refusal({ ...ordered_cost_designs_js_1.countsForJobs, entity: (0, ordered_cost_designs_js_1.entity)('custom_arrivals') }), /^Arrivals does not collect costs yet\./u);
    strict_1.default.equal(refusal({ ...ordered_cost_designs_js_1.countsForJobs }, both), 'What is ordered counts in this way already.');
    strict_1.default.equal(refusal({ ...ordered_cost_designs_js_1.countsForJobs, remove: 'yes' }), 'Nothing ordered counts by this link, so there is nothing to take off.');
    // Without a bill that names the ordered line the work would count twice.
    const unbilled = structuredClone(both);
    unbilled.relations = unbilled.relations.filter(({ relationId }) => relationId !== (0, ordered_cost_designs_js_1.relation)(`${ordered_cost_designs_js_1.SUBCONTRACT}_lines_ordered_as`));
    strict_1.default.match((0, ordered_cost_js_1.orderedCostProblem)(unbilled).message, /^No bill can take the place of what is ordered: .* the work would count twice once it is billed\.$/u);
});
(0, node_test_1.default)('the approver reads what it shows, who sees it, and that it is taken off', () => {
    const [said] = (0, declare_ordered_cost_js_1.orderedCostSentences)(base, (0, ordered_cost_designs_js_1.changed)(base, ordered_cost_designs_js_1.countsForJobs));
    strict_1.default.equal(said, 'A page of Jobs shows, beside the posted cost, what is ordered for the record and not billed: “Amount” of every line of Orders whose “For Jobs” names it, while the order is Open. An issued Outside bill whose line names the ordered line and the record takes the place of what it bills; when that is void, it bills nothing. The ordered amount less what is billed still counts, never below zero. No supplier’s credit gives anything back to what is ordered: none has lines with a link to the line of a bill and the record as their cost. What is left counts until a person takes the order out of Open: nobody else knows that nothing more comes. Goods kept in stock are left out: they cost the record when they are taken. It is shown under its own name, is never posted and changes no margin. Only who may read the orders, the bills and the posted cost sees it.');
    const off = (0, ordered_cost_designs_js_1.changed)(both, { ...ordered_cost_designs_js_1.countsForAssemblies, remove: 'yes' });
    strict_1.default.deepEqual((0, declare_ordered_cost_js_1.orderedCostSentences)(both, off), [
        'A page of Assembly no longer shows what is ordered on Orders and not billed. No posted cost changes.',
    ]);
    strict_1.default.equal((0, declare_ordered_cost_js_1.orderedCostSentences)(both, both).length, 0);
    // Changing the stages says it whole again.
    strict_1.default.match((0, declare_ordered_cost_js_1.orderedCostSentences)(both, (0, ordered_cost_designs_js_1.changed)(both, { ...ordered_cost_designs_js_1.countsForJobs, stages: [(0, ordered_cost_designs_js_1.stage)('closed')] }))[0], /while the order is Closed\./u);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = targetsOf(base);
    const offers = customization.changeKindOffers(index_js_3.orderedCostKind, targets);
    const offer = offers.find((one) => one.link === ordered_cost_designs_js_1.countsForJobs.link);
    const input = customization.changeKindFormInput(index_js_3.orderedCostKind, offer, {
        amountField: ordered_cost_designs_js_1.countsForJobs.amountField,
        [`stages:${(0, ordered_cost_designs_js_1.stage)('open')}`]: 'yes',
    });
    strict_1.default.deepEqual(input, {
        ...ordered_cost_designs_js_1.countsForJobs,
        billedQuantities: [],
        billedUnits: [],
    });
    const [built] = customization.changeKindMembers(index_js_3.orderedCostKind, input, targets);
    let asked = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOrderedCost'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'declare-ordered-cost',
        next: () => {
            const answer = answers[(asked += 1) - 1];
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'Show the grinding we ordered in the cost of the job', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
    strict_1.default.deepEqual(drafted.patch, built);
});
const line = {
    orderEntityId: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER),
    orderId: 'o',
    order: 'Order 1',
    line: 'Grinding',
    currency: 'CAD',
    amount: '120.00',
};
const ready = {
    status: 'ready',
    totals: [{ currency: 'CAD', amount: '120.00' }],
    lines: [line],
    billed: [],
    stocked: 0,
    withoutAmount: 0,
    billedElsewhere: 0,
    creditsAside: 0,
    stages: [{ orderEntityId: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER), stateIds: [(0, ordered_cost_designs_js_1.stage)('open')] }],
};
const posted = (cost) => ({
    status: 'available',
    totals: cost ? [{ currency: 'CAD', cost }] : [],
});
(0, node_test_1.default)('posted and ordered are never one figure without a name, and nothing is told without the posted cost', () => {
    const ordered = (0, record_ordered_js_1.orderedWords)(ready, posted());
    strict_1.default.deepEqual(ordered.rows, [['CAD', '0.00', '120.00', '120.00']]);
    strict_1.default.deepEqual(ordered.open.map(({ words }) => words), ['Grinding, Order 1: 120.00 CAD']);
    const billed = (0, record_ordered_js_1.orderedWords)({
        ...ready,
        totals: [{ currency: 'CAD', amount: '10.00' }],
        lines: [{ ...line, amount: '10.00' }],
        billed: [{ ...line, billed: '110.00', rest: '10.00' }],
    }, posted('110.00'));
    strict_1.default.deepEqual(billed.rows, [['CAD', '110.00', '10.00', '120.00']]);
    strict_1.default.ok(billed.notes.includes('Grinding, Order 1: ordered 120.00, billed 110.00 CAD. The other 10.00 still counts as ordered.'));
    for (const [answer, cost] of [
        [ready, { status: 'withheld' }],
        [{ status: 'withheld' }, posted('5.00')],
        [{ status: 'tooMany' }, posted('5.00')],
    ]) {
        const hidden = (0, record_ordered_js_1.orderedWords)(answer, cost);
        strict_1.default.deepEqual([hidden.rows, hidden.open], [[], []]);
        strict_1.default.doesNotMatch(hidden.notes.join(' '), /\d/u, 'a hidden cost was told by what is ordered');
    }
});
const NOTHING_LEFT = 'Nothing is ordered for this record that is not billed.';
const told = (more, cost) => (0, record_ordered_js_1.orderedWords)({ ...ready, totals: [], lines: [], ...more }, posted(cost));
(0, node_test_1.default)('a bill for a part never reads as if nothing more were to come', () => {
    const half = told({
        totals: [{ currency: 'CAD', amount: '60.00' }],
        lines: [{ ...line, amount: '60.00' }],
        billed: [{ ...line, billed: '60.00', rest: '60.00' }],
    }, '60.00');
    strict_1.default.deepEqual(half.rows, [['CAD', '60.00', '60.00', '120.00']]);
    strict_1.default.deepEqual(half.notes, [
        'What is ordered is not posted and is in no margin on this page. An issued bill takes the place of what it bills.',
        'What is left counts while the order is Open. Only a person knows that nothing more comes, and ends it by moving the order out of Open, for example by closing it.',
        'Grinding, Order 1: ordered 120.00, billed 60.00 CAD. The other 60.00 still counts as ordered.',
    ], 'the page says that nothing is to come while 60.00 may be');
    for (const billed of ['120.00', '135.00'])
        strict_1.default.equal(told({ billed: [{ ...line, billed, rest: '0.00' }] }, billed).notes[0], NOTHING_LEFT);
    strict_1.default.deepEqual(told({}).notes, [NOTHING_LEFT]);
    // Billed in dollars of another country: no amount is made up for it.
    const other = {
        ...line,
        billed: '0.00',
        rest: '0.00',
        otherCurrency: true,
    };
    strict_1.default.deepEqual(told({ billed: [other] }).notes, [
        'Grinding, Order 1: ordered 120.00 CAD, billed in another currency, so the two are not compared. The bill counts, what was ordered no longer does.',
    ]);
});
(0, node_test_1.default)('what the page cannot count is said, and never that nothing is ordered', () => {
    strict_1.default.deepEqual(told({ withoutAmount: 1 }).notes, [
        '1 ordered line has no amount and is not counted here.',
    ]);
    strict_1.default.deepEqual(told({ stocked: 2 }).notes, [
        '2 ordered lines of goods kept in stock are not counted here: they cost this record when they are taken.',
    ]);
});
const parts = (0, ordered_cost_designs_js_1.orderedPartsBase)();
const byQuantity = (0, ordered_cost_designs_js_1.changed)(parts, ordered_cost_designs_js_1.countsByQuantity);
(0, node_test_1.default)('without the right to one list the figure is made of, or with only their own of it, nothing is read and nothing told', async () => {
    // The credits a figure leaves out are a part of it like the bills.
    const authored = byQuantity;
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), {
        ...authored,
        package: {
            ...authored.package,
            provenance: 'firstParty',
        },
    }, customization.customPermissionBindings(authored))).application;
    const pinned = (familyId, family) => {
        const payload = (0, helpers_js_1.projectionPayload)(compiled, family);
        return {
            familyId,
            payload,
            payloadSchemaVersion: String(payload.schemaVersion),
        };
    };
    const view = {
        projections: {
            query: pinned(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog),
            surface: pinned(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest),
        },
    };
    const [bound] = (0, ordered_cost_js_1.bindOrderedCosts)(normalized(authored));
    const listOf = (id) => id.replace(':entity.', ':query.') + '_list';
    const list = listOf(bound.bills[0].lineEntityId);
    const credits = listOf(bound.credits[0].lineEntityId);
    const told = async (refused, own) => {
        let reads = 0;
        const answer = await (0, record_ordered_read_js_1.recordOrderedRead)({
            previewEligibility: (_view, queryId) => Promise.resolve(queryId === refused ? 'denied' : 'eligible'),
            previewOwnRecordsOnly: (_view, queryId) => Promise.resolve(queryId === own),
            invoke: () => {
                reads += 1;
                return Promise.reject(new Error('read'));
            },
        })(view, 'company', {
            entityId: bound.entityId,
            recordId: 'record',
        });
        return { answer, read: reads > 0 };
    };
    const nothing = { answer: { status: 'withheld' }, read: false };
    // With every right the lines are asked for.
    strict_1.default.equal((await told(null, null)).read, true);
    strict_1.default.deepEqual(await told(list, null), nothing, 'what is ordered was looked up for somebody who may not read the bills');
    strict_1.default.deepEqual(await told(null, list), nothing, 'somebody who sees only their own bills was told a part as the whole');
    strict_1.default.deepEqual([await told(credits, null), await told(null, credits)], [nothing, nothing], 'somebody who may not read every credit was told what they leave out');
});
const cad = line_stock_js_1.decimalUnits;
const part = (amount, quantity = null) => ({
    amount: cad(amount),
    quantity: quantity === null ? null : cad(quantity),
});
(0, node_test_1.default)('what is still to come goes by quantity, or by the amounts, never by a mix', () => {
    const rest = (amount, quantity, parts) => (0, ordered_cost_js_1.stillOrdered)(cad(amount), quantity === null ? null : cad(quantity), parts)
        .rest;
    // 10 at 12.00: half billed at 13.00, all of it, more than all of it.
    strict_1.default.equal(rest('120', '10', []), cad('120'));
    strict_1.default.equal(rest('120', '10', [part('65', '5')]), cad('60'));
    strict_1.default.equal(rest('120', '10', [part('130', '10')]), 0n);
    strict_1.default.equal(rest('120', '10', [part('100', '10')]), 0n);
    strict_1.default.equal(rest('120', '10', [part('156', '12')]), 0n);
    // One line without a quantity: the amounts for all of it.
    strict_1.default.equal(rest('120', '10', [part('65', '5'), part('10')]), cad('45'));
    strict_1.default.equal(rest('120', null, [part('65', '5')]), cad('55'));
    strict_1.default.equal(rest('120', '0', [part('65', '5')]), cad('55'));
    // By the amounts, never below zero, and never more than was ordered.
    strict_1.default.equal(rest('120', null, [part('60')]), cad('60'));
    strict_1.default.equal(rest('120', null, [part('60'), part('75')]), 0n);
    strict_1.default.equal(rest('120', null, [part('-20')]), cad('120'));
    strict_1.default.equal(rest('120', '10', [part('-13', '-1')]), cad('120'));
    // Whole cents, half to even: 100.00 for 3, and 0.05 for 2.
    strict_1.default.equal(rest('100', '3', [part('33.33', '1')]), cad('66.67'));
    strict_1.default.equal(rest('0.05', '2', [part('0.02', '1')]), cad('0.02'));
    strict_1.default.equal(rest('0.07', '2', [part('0.04', '1')]), cad('0.04'));
    // An ordered line that takes something off.
    strict_1.default.equal(rest('-10', null, [part('-4')]), cad('-6'));
    strict_1.default.equal(rest('-10', '2', [part('-5', '1')]), cad('-5'));
});
(0, node_test_1.default)('the quantities and units are the owner’s own choice, all four or none', () => {
    const offer = targetsOf(parts).orderedCostOffers.find(({ link }) => link === ordered_cost_designs_js_1.countsForJobs.link);
    const labels = (choices) => choices.map(({ label }) => label);
    // No money, and no price with more places than a quantity has.
    strict_1.default.deepEqual(labels(offer.quantities), ['Requested']);
    strict_1.default.deepEqual(labels(offer.billedQuantities), [
        'Outside bill: Quantity',
        'Outside credit: Quantity',
    ]);
    strict_1.default.ok(labels(offer.billedUnits).includes('Outside bill: Unit'));
    // No bill of an assembly says how much: nothing to choose.
    const none = targetsOf(parts).orderedCostOffers.find(({ link }) => link === ordered_cost_designs_js_1.countsForAssemblies.link);
    strict_1.default.deepEqual([none.quantities, none.units, none.billedQuantities, none.billedUnits], [[], [], [], []]);
    const form = customization.changeKindFormInput(index_js_3.orderedCostKind, offer, {
        amountField: ordered_cost_designs_js_1.AMOUNT,
        [`stages:${(0, ordered_cost_designs_js_1.stage)('open')}`]: 'yes',
        quantityField: ordered_cost_designs_js_1.countsByQuantity.quantityField,
        unitField: ordered_cost_designs_js_1.countsByQuantity.unitField,
        ...Object.fromEntries([
            ...ordered_cost_designs_js_1.countsByQuantity.billedQuantities.map((id) => `billedQuantities:${id}`),
            ...ordered_cost_designs_js_1.countsByQuantity.billedUnits.map((id) => `billedUnits:${id}`),
        ].map((name) => [name, 'yes'])),
    });
    strict_1.default.deepEqual(form, ordered_cost_designs_js_1.countsByQuantity);
    const all = /^To go by quantity, choose the quantity and the unit of an ordered line,/u;
    const { unitField, ...unitless } = ordered_cost_designs_js_1.countsByQuantity;
    strict_1.default.ok(unitField);
    strict_1.default.match(refusal(unitless, parts), all);
    strict_1.default.match(refusal({ ...ordered_cost_designs_js_1.countsByQuantity, billedUnits: [] }, parts), all);
    strict_1.default.match(refusal({
        ...ordered_cost_designs_js_1.countsByQuantity,
        billedUnits: [
            (0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_unit'),
            (0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_item'),
        ],
    }, parts), all);
    strict_1.default.match(refusal({ ...ordered_cost_designs_js_1.countsByQuantity, quantityField: ordered_cost_designs_js_1.AMOUNT }, parts), /^Choose the quantity of a line of Orders and its unit:/u);
    strict_1.default.match(refusal({
        ...ordered_cost_designs_js_1.countsByQuantity,
        billedQuantities: [(0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_amount')],
        billedUnits: [(0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_unit')],
    }, parts), /^Choose one quantity with its unit for each bill or credit:/u, 'an amount of money was taken for a quantity');
    strict_1.default.match(refusal({
        ...ordered_cost_designs_js_1.countsByQuantity,
        billedQuantities: [(0, ordered_cost_designs_js_1.field)('custom_outside_credit_lines_quantity')],
        billedUnits: [(0, ordered_cost_designs_js_1.field)('custom_outside_credit_lines_unit')],
    }, parts), /^Choose the quantity of a bill’s line too/u);
});
(0, node_test_1.default)('each bill and credit is bound with its own quantity and link, and an older reader refuses it', () => {
    const [bound] = (0, ordered_cost_js_1.bindOrderedCosts)(byQuantity);
    strict_1.default.deepEqual(bound.bills[0].quantity, {
        fieldId: (0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_quantity'),
        unitFieldId: (0, ordered_cost_designs_js_1.field)('custom_outside_bill_lines_unit'),
    });
    const [credit] = bound.credits;
    strict_1.default.deepEqual(credit.quantity, {
        fieldId: (0, ordered_cost_designs_js_1.field)('custom_outside_credit_lines_quantity'),
        unitFieldId: (0, ordered_cost_designs_js_1.field)('custom_outside_credit_lines_unit'),
    });
    strict_1.default.deepEqual(credit.billRelations, [
        {
            relationId: (0, ordered_cost_designs_js_1.relation)('custom_outside_credit_lines_bill_line'),
            lineEntityId: (0, ordered_cost_designs_js_1.entity)('custom_outside_bill_lines'),
        },
    ]);
    strict_1.default.equal((0, ordered_cost_js_1.orderedPartsDeclared)(byQuantity), true);
    // Without a credit or a quantity the release is the one it was.
    strict_1.default.equal((0, ordered_cost_js_1.orderedPartsDeclared)(both), false);
    strict_1.default.ok((0, ordered_cost_js_1.bindOrderedCosts)(both).every((one) => !('credits' in one)));
    strict_1.default.equal((0, ordered_cost_js_1.orderedPartsDeclared)(base), false);
});
(0, node_test_1.default)('the approver reads how a part billed counts, and which credit gives back', () => {
    const [said] = (0, declare_ordered_cost_js_1.orderedCostSentences)(parts, byQuantity);
    strict_1.default.match(said, /An issued Outside bill whose line names the ordered line and the record takes the place of what it bills; when that is void, it bills nothing\. Where the ordered line and every line that bills it say a quantity in the same unit \(“Requested” in “Unit” of Orders; “Quantity” in “Unit” of Outside bill; “Quantity” in “Unit” of Outside credit\), the quantity not billed yet counts at the ordered price, and a credit gives back the quantity it says: none if it says none, as for a lower price; otherwise the ordered amount less what is billed still counts, never below zero\. A line of an issued Outside credit that names the line of the bill and the record gives back what it credits; any other credit gives nothing back\./u);
    strict_1.default.match(said, /Only who may read the orders, the bills, the credits and/u);
    // Taking the quantities off again is a change that is said.
    strict_1.default.equal((0, declare_ordered_cost_js_1.orderedCostSentences)(byQuantity, (0, ordered_cost_designs_js_1.changed)(byQuantity, ordered_cost_designs_js_1.countsForJobs)).length, 1);
});
(0, node_test_1.default)('the page says the quantity, what was credited, and a credit that changes nothing', () => {
    const some = {
        ...line,
        billed: '39.00',
        rest: '84.00',
        credited: '26.00',
        counted: { ordered: '10', billed: '3', unit: 'EA' },
    };
    strict_1.default.ok(told({ billed: [some] }).notes.includes('Grinding, Order 1: 10 EA ordered for 120.00, 3 EA billed for 39.00 CAD, after 26.00 the supplier credited. The 7 EA not billed yet still count, at the ordered price: 84.00.'));
    const all = {
        ...line,
        billed: '130.00',
        rest: '0.00',
        counted: { ordered: '10', billed: '10', unit: 'EA' },
    };
    strict_1.default.ok(told({ billed: [all] }).notes.includes('Grinding, Order 1: 10 EA ordered for 120.00, 10 EA billed for 130.00 CAD. All of it is billed, so nothing of it counts as ordered.'));
    strict_1.default.ok(told({ creditsAside: 2 }).notes.includes('2 lines of a supplier’s credit give nothing back to what is ordered: only a credit that names the line of the bill does, for the same record and in the same currency.'));
    // Two stages are ticked: closing the order may not end it.
    const [, ends] = (0, record_ordered_js_1.orderedWords)({
        ...ready,
        stages: [
            {
                orderEntityId: (0, ordered_cost_designs_js_1.entity)(ordered_cost_designs_js_1.ORDER),
                stateIds: [(0, ordered_cost_designs_js_1.stage)('open'), (0, ordered_cost_designs_js_1.stage)('closed')],
            },
        ],
    }, posted()).notes;
    strict_1.default.equal(ends, 'What is left counts while the order is Open or Closed. Only a person knows that nothing more comes, and ends it by moving the order out of these stages.');
});
