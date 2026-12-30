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
 * declareBudget: the member applies to a type the owner built, writes only
 * the name of the budget, is refused where a figure could be wrong, and the
 * form and the scripted assistant propose the same member. The descriptor
 * parity rows (change-kind-descriptors.test.ts) cover its registries.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_budget_js_1 = require("../../packages/canonical-model/src/company-budget.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const declare_budget_js_1 = require("../../packages/customization/src/change-kinds/declare-budget.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const refusedWith = (chain, words) => {
    const result = (0, change_history_fixture_js_1.applyChain)(chain);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(chain.at(-1)));
    const refused = result;
    strict_1.default.equal(refused.code, 'CUSTOMIZE_BUDGET_INVALID');
    strict_1.default.match(JSON.stringify(refused), words);
};
(0, node_test_1.default)('declareBudget names the budget and changes nothing else', () => {
    const before = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)()]);
    const { companyBudget, ...rest } = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget]);
    strict_1.default.deepEqual(rest, before);
    strict_1.default.deepEqual(companyBudget, {
        entityId: company_budget_fixture_js_1.BUDGET,
        accountFieldId: (0, company_budget_fixture_js_1.budgetField)('account'),
        monthFieldId: (0, company_budget_fixture_js_1.budgetField)('month'),
        amountFieldId: (0, company_budget_fixture_js_1.budgetField)('amount'),
    });
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget, company_budget_fixture_js_1.noBudget]), before);
});
(0, node_test_1.default)('a new budget writes the page of its rows as saved design', () => {
    const { fileImports } = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.newBudget]);
    strict_1.default.deepEqual(fileImports, [
        {
            entityId: company_budget_fixture_js_1.BUDGET,
            title: 'Paste rows',
            columns: [
                { column: (0, company_budget_fixture_js_1.budgetField)('account') },
                { column: (0, company_budget_fixture_js_1.budgetField)('month'), month: true },
                { column: (0, company_budget_fixture_js_1.budgetField)('amount') },
            ],
            across: (0, company_budget_fixture_js_1.budgetField)('month'),
            same: {
                columns: [(0, company_budget_fixture_js_1.budgetField)('account'), (0, company_budget_fixture_js_1.budgetField)('month')],
                then: 'replace',
            },
        },
    ]);
    // The company changes it like a page of its own; without what makes two rows
    // the same, a month pasted twice would show no budget at all.
    const page = {
        kind: 'declareFileImport',
        entity: company_budget_fixture_js_1.BUDGET,
        take: true,
        page: company_budget_fixture_js_1.BUDGET,
    };
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([
        (0, company_budget_fixture_js_1.budgetType)(),
        company_budget_fixture_js_1.newBudget,
        {
            ...page,
            title: 'Our plan',
            same: [(0, company_budget_fixture_js_1.budgetField)('account'), (0, company_budget_fixture_js_1.budgetField)('month')],
        },
    ]).fileImports, [
        {
            entityId: company_budget_fixture_js_1.BUDGET,
            title: 'Our plan',
            same: {
                columns: [(0, company_budget_fixture_js_1.budgetField)('account'), (0, company_budget_fixture_js_1.budgetField)('month')],
                then: 'refuse',
            },
        },
    ]);
    const without = (0, change_history_fixture_js_1.applyChain)([
        (0, company_budget_fixture_js_1.budgetType)(),
        company_budget_fixture_js_1.newBudget,
        { ...page, title: 'Our plan' },
    ]);
    strict_1.default.equal(without.status, 'refused');
    strict_1.default.match(JSON.stringify(without), /read as figures/u);
});
(0, node_test_1.default)('declareBudget refuses a record type the owner did not build', () => {
    refusedWith([{ ...company_budget_fixture_js_1.isBudget, entity: 'northstar.app:entity.party' }], /you built/u);
});
(0, node_test_1.default)('declareBudget refuses what would leave a figure open', () => {
    refusedWith([{ ...(0, company_budget_fixture_js_1.budgetType)(), companyOwnership: 'tenantShared' }, company_budget_fixture_js_1.isBudget], /belongs to one company/u);
    refusedWith([(0, company_budget_fixture_js_1.budgetType)([{ label: 'Note', type: 'text', required: true }]), company_budget_fixture_js_1.isBudget], /Nothing else may be required/u);
    refusedWith([(0, company_budget_fixture_js_1.budgetType)(), { ...company_budget_fixture_js_1.isBudget, amountField: (0, company_budget_fixture_js_1.budgetField)('month') }], /money field with one fixed currency/u);
    refusedWith([(0, company_budget_fixture_js_1.budgetType)(), { ...company_budget_fixture_js_1.isBudget, month: undefined }], /Choose the fields/u);
    refusedWith([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget, company_budget_fixture_js_1.isBudget], /is your budget already/u);
    refusedWith([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.noBudget], /is not your budget/u);
    const second = { ...(0, company_budget_fixture_js_1.budgetType)(), label: 'Second row' };
    const other = (name) => `northstar.app:field.custom_second_row_${name}`;
    refusedWith([
        (0, company_budget_fixture_js_1.budgetType)(),
        second,
        company_budget_fixture_js_1.isBudget,
        {
            kind: 'declareBudget',
            entity: 'northstar.app:entity.custom_second_row',
            account: other('account'),
            month: other('month'),
            amountField: other('amount'),
        },
    ], /Another record type is your budget already/u);
});
(0, node_test_1.default)('an optional note may stand beside the three fields', () => {
    strict_1.default.equal((0, change_history_fixture_js_1.applyChain)([(0, company_budget_fixture_js_1.budgetType)([{ label: 'Note', type: 'text' }]), company_budget_fixture_js_1.isBudget])
        .status, 'applied');
});
(0, node_test_1.default)('the approver reads what is compared, who sees it, and that nothing posts', () => {
    const without = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)()]);
    const withIt = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget]);
    const [said, ...more] = (0, declare_budget_js_1.budgetSentences)(without, withIt);
    strict_1.default.equal(more.length, 0);
    for (const part of [
        '“Budget row” is the budget of each company',
        '“Account” is the account code',
        'may read both the statement and “Budget row”',
        'posts nothing and gives nobody a new right',
    ])
        strict_1.default.ok(said.includes(part), part);
    strict_1.default.match((0, declare_budget_js_1.budgetSentences)(withIt, without).join(), /no longer the budget/u);
    strict_1.default.deepEqual((0, declare_budget_js_1.budgetSentences)(without, without), []);
});
(0, node_test_1.default)('the release carries the budget only where it is named, under its own reader', () => {
    const plain = (0, index_js_1.normalizeApplicationPackage)((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)()]));
    const named = (0, index_js_1.normalizeApplicationPackage)((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget]));
    const bound = (0, company_budget_js_1.bindCompanyBudget)(named);
    strict_1.default.equal(bound?.currencyCode, 'CAD');
    strict_1.default.equal(bound?.rowsWhole, true);
    strict_1.default.equal(bound?.listQueryId, 'northstar.app:query.custom_budget_row_list');
    strict_1.default.equal((0, company_budget_js_1.bindCompanyBudget)(plain), null);
    strict_1.default.ok(!('companyBudget' in plain));
    strict_1.default.equal(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(named)), company_budget_js_1.COMPANY_BUDGET_OPERATION_READER);
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(plain).includes(company_budget_js_1.COMPANY_BUDGET_OPERATION_READER));
});
(0, node_test_1.default)('declareBudget: the builder form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)()]));
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.budgetKind, targets);
    const index = offers.findIndex((o) => o.entityId === company_budget_fixture_js_1.BUDGET);
    strict_1.default.ok(index >= 0, 'the builder offers the record type');
    const input = customization.changeKindFormInput(index_js_2.budgetKind, offers[index], {
        account: (0, company_budget_fixture_js_1.budgetField)('account'),
        month: (0, company_budget_fixture_js_1.budgetField)('month'),
        amountField: (0, company_budget_fixture_js_1.budgetField)('amount'),
    });
    strict_1.default.deepEqual(input, company_budget_fixture_js_1.isBudget);
    const [built] = customization.changeKindMembers(index_js_2.budgetKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareBudget'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-budget',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Compare the income statement with our budget rows', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
