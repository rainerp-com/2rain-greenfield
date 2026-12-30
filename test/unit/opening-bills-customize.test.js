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
 * MOVE-IN-1: the change in Customize that lets old bills come in: where it is
 * offered, its refusals, its sentences, and that the form and the assistant
 * propose the same. How rows are read: `pasted-rows.test.ts` and, with amounts,
 * `test/postgres/opening-bills.test.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const opening_bill_words_js_1 = require("../../packages/postgres-provider/src/opening-bill-words.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const opening_bills_js_1 = require("../../packages/customization/src/apply/opening-bills.js");
const index_js_1 = require("../../packages/customization/src/change-kinds/index.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const { authored: plain } = (0, three_in_one_setup_js_1.composeSteps)(move_in_design_js_1.MOVE_IN_STEPS.slice(0, -2));
const apply = (base, ...patches) => customization.applyCustomizationPatches(base, patches.map((p) => customization.CustomizationPatchSchema.parse(p)), undefined, true);
const applied = (base, ...patches) => {
    const result = apply(base, ...patches);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const refused = (base, ...patches) => {
    const result = apply(base, ...patches);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.code, 'CUSTOMIZE_OPEN_BILLS_INVALID');
    return String(result.message);
};
/** As a company may have recorded it before a due date could be said. */
const recorded = (local) => ({
    kind: 'declareOpenItemCarryIn',
    entity: (0, three_in_one_setup_js_1.entity)(local),
});
const added = (local) => ({ ...recorded(local), dueDateField: 'new' });
const itemOf = (def, local) => def.openItems.find((i) => i.entityId === (0, three_in_one_setup_js_1.entity)(local));
(0, node_test_1.default)('what the database refuses is said in words', () => {
    strict_1.default.match((0, opening_bill_words_js_1.openingBillSentence)('openItemCarryIn.numberInSeriesRange: 12'), /the next is 12/u);
    strict_1.default.match((0, opening_bill_words_js_1.openingBillSentence)('ledger.unmappedRole: northstar.ledger:role.opening_balance '), /no active account for opening balances/u);
    strict_1.default.equal((0, opening_bill_words_js_1.openingBillSentence)('something else'), null);
});
(0, node_test_1.default)('it is offered on what an owner built to be paid, once', () => {
    strict_1.default.deepEqual((0, opening_bills_js_1.openingBillsOffers)(plain).map((o) => o.label), [
        'Customer invoices',
        // BOOKS-IN-1: what was paid too much is open that day as well.
        'Customer payments',
        'Supplier bills',
        'Supplier payments',
    ]);
    const once = applied(plain, added(move_in_design_js_1.INVOICE));
    strict_1.default.deepEqual((0, opening_bills_js_1.openingBillsOffers)(once).map((o) => o.label), ['Customer payments', 'Supplier bills', 'Supplier payments']);
    strict_1.default.match(refused(once, added(move_in_design_js_1.INVOICE)), /already has its carry-in/u);
    strict_1.default.match(refused(plain, added('custom_sales_orders')), /Declare this record type an open item first/u);
});
(0, node_test_1.default)('its due date is the date the owner names, or a new one, never a guess', () => {
    strict_1.default.equal(itemOf(plain, move_in_design_js_1.INVOICE).dueDateFieldId, undefined);
    const due = itemOf(applied(plain, added(move_in_design_js_1.INVOICE)), move_in_design_js_1.INVOICE).dueDateFieldId;
    strict_1.default.equal(due, (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.INVOICE}_due_date`));
    const own = applied(plain, {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        field: { label: 'Due date', type: 'date' },
    });
    // One of that name is there: it is not taken for it, and not made twice.
    const result = apply(own, added(move_in_design_js_1.BILL));
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    strict_1.default.deepEqual((0, opening_bills_js_1.openingBillsOffers)(own).find((o) => o.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL)).dates, [{ value: (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.BILL}_due_date`), label: 'Due date' }]);
    const named = { ...added(move_in_design_js_1.BILL), dueDateField: (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.BILL}_due_date`) };
    strict_1.default.equal(itemOf(applied(own, named), move_in_design_js_1.BILL).dueDateFieldId, named.dueDateField);
    for (const wrong of ['document_date', 'total'])
        strict_1.default.match(refused(own, { ...named, dueDateField: (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.BILL}_${wrong}`) }), /Choose a date of Supplier bills for when it is due/u);
});
(0, node_test_1.default)('a recorded change that says nothing of a due date is applied as before', () => {
    // With a field of that name, and one that must be filled in: both were
    // accepted when it was recorded, and refuse the change of today.
    const own = applied(plain, {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        field: { label: 'Due date', type: 'date' },
    }, {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        field: { label: 'Cost centre', type: 'text' },
    });
    own.fields.find((f) => f.label === 'Cost centre').presence =
        'required';
    for (const base of [plain, own]) {
        const result = apply(base, recorded(move_in_design_js_1.BILL));
        strict_1.default.equal(result.status, 'applied', `a recorded change is refused now: ${JSON.stringify(result).slice(0, 300)}`);
        const after = result.authored;
        strict_1.default.deepEqual(after.fields, base.fields, 'a field was added to it');
        const { carryIn, ...rest } = itemOf(after, move_in_design_js_1.BILL);
        strict_1.default.ok(carryIn);
        strict_1.default.deepEqual(rest, itemOf(base, move_in_design_js_1.BILL));
    }
    strict_1.default.match(refused(own, added(move_in_design_js_1.BILL)), /“Cost centre” must be filled in/u);
});
(0, node_test_1.default)('it writes its page as saved design, which the company then changes', () => {
    const once = applied(plain, (0, as_drafted_js_1.asDrafted)(plain, recorded(move_in_design_js_1.BILL)));
    const [page, ...more] = once.fileImports;
    strict_1.default.deepEqual(more, []);
    strict_1.default.deepEqual(page, {
        entityId: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        title: 'Open bills at the start day',
        button: 'Bring in',
        columns: [
            { column: `northstar.app:relation.${move_in_design_js_1.BILL}_supplier` },
            { column: 'asked.number', label: 'Number' },
            { column: (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.BILL}_document_date`), label: 'Date' },
            { column: (0, three_in_one_setup_js_1.field)(`${move_in_design_js_1.BILL}_due_date`) },
            { column: 'asked.outstanding', label: 'Amount left' },
        ],
        totals: [{ column: 'asked.outstanding' }],
        same: {
            columns: ['asked.number', `northstar.app:relation.${move_in_design_js_1.BILL}_supplier`],
            then: 'refuse',
        },
        step: {
            operationId: `northstar.app:operation.${move_in_design_js_1.BILL}_action_carry_in`,
        },
    });
    const off = applied(once, {
        kind: 'declareFileImport',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        take: false,
    });
    strict_1.default.equal(off.fileImports, undefined);
    strict_1.default.ok(itemOf(off, move_in_design_js_1.BILL).carryIn, 'the engine went with the page');
});
(0, node_test_1.default)('a field that must be filled in and no old bill says refuses it by name', () => {
    const base = structuredClone(plain);
    const required = {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE),
        field: { label: 'Cost centre', type: 'text' },
    };
    const def = applied(base, required);
    def.fields.find((f) => f.label === 'Cost centre').presence =
        'required';
    strict_1.default.match(refused(def, added(move_in_design_js_1.INVOICE)), /“Cost centre” must be filled in/u);
    strict_1.default.ok(!(0, opening_bills_js_1.openingBillsOffers)(def).some((o) => o.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.INVOICE)));
});
(0, node_test_1.default)('the approver reads what it does; no permission is added', () => {
    const after = applied(plain, added(move_in_design_js_1.BILL));
    const said = (0, opening_bills_js_1.openingBillsSentences)(plain, after);
    strict_1.default.equal(said.length, 4);
    strict_1.default.match(said[0], /between the payable account and opening balances/u);
    strict_1.default.match(said[0], /tax inside an old bill is not worked out/u);
    strict_1.default.match(said[1], /ages from its “Due date” from now on/u);
    strict_1.default.match(said[2], /to become Open does not start for these/u);
    strict_1.default.match(said[3], /No permission is added/u);
    strict_1.default.deepEqual((0, opening_bills_js_1.openingBillsSentences)(after, after), []);
    strict_1.default.deepEqual(after.permissions, plain.permissions);
    // Closed for a signed-in owner until its own review.
    strict_1.default.ok(staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOpenItemCarryIn'));
});
(0, node_test_1.default)('the form and the drafter propose the same change', () => {
    const targets = customization.customizationTargets((0, three_in_one_setup_js_1.normalized)(plain));
    const offers = customization.changeKindOffers(index_js_1.openingBillsKind, targets);
    const input = customization.changeKindFormInput(index_js_1.openingBillsKind, offers[0], {});
    strict_1.default.deepEqual(input, recorded(move_in_design_js_1.INVOICE));
    strict_1.default.deepEqual(customization.changeKindMembers(index_js_1.openingBillsKind, input, targets), [(0, as_drafted_js_1.asDrafted)(plain, recorded(move_in_design_js_1.INVOICE))]);
});
