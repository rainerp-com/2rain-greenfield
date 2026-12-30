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
 * INTERCO-BILL-1: the part "Bills between your own companies" as Customize, the
 * assistant and the approver see it; a company that did not ask for it keeps
 * every byte.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const own_company_bills_js_1 = require("../../packages/canonical-model/src/own-company-bills.js");
const declare_own_company_bills_js_1 = require("../../packages/customization/src/change-kinds/declare-own-company-bills.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const own_company_bills_design_js_1 = require("../helpers/own-company-bills-design.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const before = () => (0, own_company_bills_design_js_1.ownBillsDesign)(own_company_bills_design_js_1.BEFORE_OWN_BILLS);
const chain = (...more) => customization.applyCustomizationPatches(before().base, [
    ...before().changes.map((c) => c.patch),
    ...more.map((input) => {
        const parsed = customization.parseCustomizationPatch(input);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    }),
]);
const authored = (...more) => {
    const applied = chain(...more);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return { ...applied.authored, package: before().base.package };
};
const refused = (...more) => {
    const outcome = chain(...more);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome;
};
const offersOf = (source) => customization.changeKindOffers(declare_own_company_bills_js_1.ownCompanyBillsKind, customization.customizationTargets(normal(source)));
/** Without the buttons a design keeps when the part is taken off. */
const noButtons = (source) => ({
    ...source,
    surfaces: source.surfaces.map(({ popupActions, ...rest }) => {
        void popupActions;
        return rest;
    }),
});
const allButtons = (source) => source.surfaces.flatMap((surface) => (surface.popupActions ?? []));
/** The buttons this part brings. The invoices and bills of the fixture have
 * those of their own part (Mark as sent) before it, and keep them. */
const buttonsOf = (source) => {
    const before = new Set(allButtons(authored()).map((one) => one.actionId));
    const now = allButtons(source);
    strict_1.default.deepEqual(now.filter(({ actionId }) => before.has(actionId)), allButtons(authored()));
    return now
        .filter(({ actionId }) => !before.has(actionId))
        .map(({ actionId }) => actionId);
};
(0, node_test_1.default)('the part is added and taken off again; only its two buttons stay, idle', () => {
    const off = authored();
    const drafted = (0, own_company_bills_design_js_1.asDrafted)((0, own_company_bills_design_js_1.becomesBill)())(off);
    const on = authored(drafted);
    strict_1.default.deepEqual(on.ownCompanyBills, [
        {
            invoiceEntityId: (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.INVOICE),
            billEntityId: (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.BILL),
            copies: [
                {
                    from: (0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.INVOICE}_lines_item`),
                    to: (0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_lines_item`),
                },
            ],
        },
    ]);
    const gone = authored(drafted, (0, own_company_bills_design_js_1.becomesBill)(false));
    strict_1.default.deepEqual(noButtons(gone), noButtons(off));
    strict_1.default.deepEqual(buttonsOf(off), []);
    const placed = [
        (0, engine_press_js_1.placedButton)('makeBillThere', own_company_bills_design_js_1.INVOICE, 'detail'),
        (0, engine_press_js_1.placedButton)('nameOwnCompany', 'party', 'detail'),
    ];
    strict_1.default.deepEqual(buttonsOf(on).sort(), placed);
    strict_1.default.deepEqual(buttonsOf(gone).sort(), placed);
    strict_1.default.equal([...(0, step_catalog_js_1.buttonOffers)(gone).values()]
        .flat()
        .filter(({ entry }) => ['makeBillThere', 'nameOwnCompany'].includes(entry.kind)).length, 0);
    // Added again it writes no second one.
    strict_1.default.deepEqual(authored(drafted, (0, own_company_bills_design_js_1.becomesBill)(false), (0, own_company_bills_design_js_1.asDrafted)((0, own_company_bills_design_js_1.becomesBill)())(gone)), on);
    const rest = noButtons(on);
    delete rest.ownCompanyBills;
    strict_1.default.deepEqual(rest, noButtons(off));
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(off)).includes(own_company_bills_js_1.OWN_COMPANY_BILLS_OPERATION_READER));
    strict_1.default.equal(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(on))), own_company_bills_js_1.OWN_COMPANY_BILLS_OPERATION_READER);
    const [bound] = (0, own_company_bills_js_1.bindOwnCompanyBills)(on).ownCompanyBills;
    strict_1.default.deepEqual(bound.billCells.line.map((c) => c.label), ['Item']);
    strict_1.default.equal(bound.billDates.documentDateFieldId, (0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_document_date`));
});
(0, node_test_1.default)('the buttons are stored when the change is drafted; applying it copies them', () => {
    const off = authored();
    const drafted = (0, own_company_bills_design_js_1.asDrafted)((0, own_company_bills_design_js_1.becomesBill)())(off);
    strict_1.default.equal(drafted.buttons.length, 2);
    // Prepared again at the publish it is the same.
    strict_1.default.deepEqual(customization.withEngineButtons(drafted, normal(off), normal(authored(drafted))), drafted);
    // A change that was stored without them writes none, whatever we offer now.
    strict_1.default.deepEqual(buttonsOf(authored((0, own_company_bills_design_js_1.becomesBill)())), []);
    // Stored by a version whose catalogue said something else: other words,
    // another contract. The very same bytes stand in the design.
    const older = drafted.buttons.map((button) => ({
        ...button,
        label: { ...button.label, text: 'As it was called then' },
        target: { ...button.target, contractVersion: 'b'.repeat(64) },
    }));
    const then = authored({ ...drafted, buttons: older });
    const byId = (all) => [...all].sort((a, b) => (a.actionId < b.actionId ? -1 : 1));
    const stored = (source) => byId(allButtons(source).filter(({ actionId }) => buttonsOf(source).includes(actionId)));
    strict_1.default.deepEqual(stored(then), byId(older));
    // What the company did with such a button since is played again as well.
    const [first] = byId(older);
    const renamed = {
        ...first,
        kind: 'addPopupActionRevision',
        revisionId: '7f3f2c0e-6a55-4a63-8a55-0f0c5a1d2b3c',
        predecessor: first.revisionId,
        label: { ...first.label, text: 'Our own words' },
    };
    const off2 = {
        ...renamed,
        revisionId: '0a4de4a5-3b0f-4c25-9a4e-6a3f0a9a7a11',
        predecessor: renamed.revisionId,
        status: 'retired',
    };
    strict_1.default.deepEqual(stored(authored({ ...drafted, buttons: older }, renamed, off2)).map(({ status, label }) => [status, label.text]), [
        ['retired', 'Our own words'],
        ['active', 'As it was called then'],
    ]);
    // The author of a change never writes them.
    strict_1.default.ok(!JSON.stringify(customization.drafterToolSchema(['declareOwnCompanyBills'])).includes('buttons'));
});
(0, node_test_1.default)('only a bill an invoice can fill in whole is offered; the others are refused by the field', () => {
    // The starter's supplier bill asks for an order line and a delivery line.
    strict_1.default.deepEqual(offersOf(authored()).map((o) => [o.invoiceEntityId, o.billEntityId]), [[(0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.INVOICE), (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.BILL)]]);
    const goods = refused({
        ...(0, own_company_bills_design_js_1.becomesBill)(),
        bill: (0, three_in_one_setup_js_1.entity)('custom_supplier_bills'),
        cells: [],
    });
    strict_1.default.equal(goods.code, 'CUSTOMIZE_OWN_COMPANY_BILLS_INVALID');
    strict_1.default.match(goods.message, /asks for “Billed”, “Price”/u);
    const asks = {
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.BILL),
        field: { label: 'Project code', type: 'text', required: true },
    };
    strict_1.default.match(refused(asks, (0, own_company_bills_design_js_1.becomesBill)()).message, /“Office bill” asks for “Project code”, and an invoice does not say it/u);
    strict_1.default.deepEqual(offersOf(authored(asks)), []);
});
(0, node_test_1.default)('what changes nothing, a cell that does not fit and two into one are refused in words', () => {
    strict_1.default.match(refused((0, own_company_bills_design_js_1.becomesBill)(), (0, own_company_bills_design_js_1.becomesBill)()).message, /becomes a bill in your other companies already/u);
    strict_1.default.match(refused((0, own_company_bills_design_js_1.becomesBill)(false)).message, /nothing to take off/u);
    strict_1.default.match(refused((0, own_company_bills_design_js_1.becomesBill)(true, [
        `${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.INVOICE}_lines_amount`)} ${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_lines_item`)}`,
    ])).message, /cannot be copied as it is/u);
    const note = {
        kind: 'addField',
        entity: `${(0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.INVOICE)}_lines`,
        field: { label: 'Note', type: 'text' },
    };
    strict_1.default.match(refused(note, (0, own_company_bills_design_js_1.becomesBill)(true, [
        `${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.INVOICE}_lines_item`)} ${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_lines_item`)}`,
        `${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.INVOICE}_lines_note`)} ${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_lines_item`)}`,
    ])).message, /Two cells of a line go into the same one/u);
    // The compiler asks the same question of a design written by hand.
    const on = authored((0, own_company_bills_design_js_1.becomesBill)());
    strict_1.default.equal((0, own_company_bills_js_1.ownCompanyBillsProblem)(on), null);
    const [one] = on.ownCompanyBills;
    const forged = {
        ...on,
        ownCompanyBills: [
            { ...one, billEntityId: (0, three_in_one_setup_js_1.entity)('custom_supplier_bills'), copies: [] },
        ],
    };
    strict_1.default.equal((0, own_company_bills_js_1.ownCompanyBillsProblem)(forged)?.entityId, (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.INVOICE));
});
(0, node_test_1.default)('how a line is taxed and which account it is booked on is never offered', () => {
    const on = authored();
    const cells = (def) => (0, own_company_bills_js_1.ownCompanyBillHosts)(def)
        .find((h) => h.billEntityId === (0, three_in_one_setup_js_1.entity)(own_company_bills_design_js_1.BILL))
        .copies.map((c) => `${c.from} ${c.to}`);
    const item = `${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.INVOICE}_lines_item`)} ${(0, three_in_one_setup_js_1.field)(`${own_company_bills_design_js_1.BILL}_lines_item`)}`;
    strict_1.default.deepEqual(cells(on), [item]);
    // The same text cell, once it says something of tax, on either paper.
    for (const [type, line] of [
        [own_company_bills_design_js_1.INVOICE, `${own_company_bills_design_js_1.INVOICE}_lines_item`],
        [own_company_bills_design_js_1.BILL, `${own_company_bills_design_js_1.BILL}_lines_item`],
    ]) {
        for (const key of [
            'lineTaxCodeFieldId',
            'lineExemptionReasonFieldId',
            'lineExemptComponentsFieldId',
        ])
            strict_1.default.deepEqual(cells({
                ...on,
                documentTaxes: [{ entityId: (0, three_in_one_setup_js_1.entity)(type), [key]: (0, three_in_one_setup_js_1.field)(line) }],
            }), [], `${key} of ${type} is offered`);
        strict_1.default.deepEqual(cells({
            ...on,
            openItemPostings: [
                {
                    openItemEntityId: (0, three_in_one_setup_js_1.entity)(type),
                    counterRole: { lineRoleFieldId: (0, three_in_one_setup_js_1.field)(line) },
                },
            ],
        }), [], `the account of ${type} is offered`);
    }
});
(0, node_test_1.default)('the approver reads what comes, what never happens by itself, and what stays', () => {
    const [from, to] = [authored(), authored((0, own_company_bills_design_js_1.becomesBill)())];
    const [sentence, ...more] = (0, declare_own_company_bills_js_1.ownCompanyBillsSentences)(from, to);
    strict_1.default.equal(more.length, 0);
    for (const words of [
        /“Customer invoices” to one of your own companies can become a draft “Office bill” there/u,
        /nothing is guessed from a name/u,
        /never issued, posted or paid by itself, and no stock moves/u,
        /it copies “Item” into “Item”/u,
        /no permission is added/u,
        /With it come two buttons that you can name, move and take off/u,
        /They give nobody a right/u,
    ])
        strict_1.default.match(sentence, words);
    strict_1.default.match((0, declare_own_company_bills_js_1.ownCompanyBillsSentences)(to, from)[0], /Bills that were made stay/u);
    strict_1.default.deepEqual((0, declare_own_company_bills_js_1.ownCompanyBillsSentences)(to, to), []);
});
(0, node_test_1.default)('it is closed where people sign in; the engine is wired to no page', () => {
    strict_1.default.ok(staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW.includes('declareOwnCompanyBills'), 'the kind is open in the real sign-in');
    for (const file of [
        'apps/api/src/pilot-composition-root.ts',
        'apps/api/src/composition-root.ts',
        'apps/web/src/surface-runtime.ts',
        'apps/web/src/component-registry.ts',
    ])
        strict_1.default.ok(!/ownCompany(?:Bills|ies)|own-company-bills/u.test((0, node_fs_1.readFileSync)(file, 'utf8')), `${file} has a private wire to the engine`);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = customization.customizationTargets(normal(authored()));
    const [offer] = customization.changeKindOffers(declare_own_company_bills_js_1.ownCompanyBillsKind, targets);
    const cell = (0, own_company_bills_design_js_1.becomesBill)().cells[0];
    const input = customization.changeKindFormInput(declare_own_company_bills_js_1.ownCompanyBillsKind, offer, {
        [`cells:${cell}`]: 'yes',
    });
    strict_1.default.deepEqual(input, (0, own_company_bills_design_js_1.becomesBill)());
    const [shown] = offersOf(authored((0, own_company_bills_design_js_1.becomesBill)()));
    strict_1.default.deepEqual(customization.changeKindFormInput(declare_own_company_bills_js_1.ownCompanyBillsKind, shown, {}), (0, own_company_bills_design_js_1.becomesBill)(false));
    const [built] = customization.changeKindMembers(declare_own_company_bills_js_1.ownCompanyBillsKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareOwnCompanyBills'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'declare-own-company-bills',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Our two companies invoice each other', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
