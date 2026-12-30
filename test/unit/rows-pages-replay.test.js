"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * IMPORT-BOOKS-1: every draft, publish and upgrade applies all recorded changes
 * again and compares the release. So a page for rows is written into its change
 * when it is drafted, and a word, a column or an ask of ours that is another
 * one tomorrow changes no release a company has and stops no change of theirs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const row_step_js_1 = require("../../packages/canonical-model/src/row-step.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const declare_file_import_js_1 = require("../../packages/customization/src/apply/declare-file-import.js");
const declare_file_import_js_2 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const PINS = {
    budget: '400f7fb9fc672750536a713a3572c39f23afddb6871afb0a3530dbbe33bf34ce',
    file: 'fa3ddf1d391de057b7d4019895fa3a6efb6c99f3204f9657f4529809f43d3f08',
    oldest: '256cf195cdc678360123015e222fe15b7954dd26314e23512759e8654f074e23',
    dueDate: '8b5c59764a472da465e491766704c7e48fe14e3f139239a3740610bdfebfc775',
};
const { authored: plain } = (0, three_in_one_setup_js_1.composeSteps)(move_in_design_js_1.MOVE_IN_STEPS.slice(0, -2));
const apply = (base, ...patches) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, patches.map((p) => index_js_2.CustomizationPatchSchema.parse(p)), undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 500));
    return result.authored;
};
const bytes = (def) => (0, node_crypto_1.createHash)('sha256')
    .update((0, index_js_1.canonicalize)((0, three_in_one_setup_js_1.normalized)(def)))
    .digest('hex');
/** The invoices and bills of this design were declared before their part brought
 * the buttons of Mark as sent (BUTTON-ACTS-2): recorded so, it writes none. */
const declaredBefore = (def) => ({
    ...def,
    surfaces: def.surfaces.map(({ popupActions, ...surface }) => {
        const own = (popupActions ?? []).filter(({ target }) => !['markSent', 'takeBackSent'].includes(String(target.action)));
        return own.length ? { ...surface, popupActions: own } : surface;
    }),
});
const carryIn = (local) => ({
    kind: 'declareOpenItemCarryIn',
    entity: (0, three_in_one_setup_js_1.entity)(local),
});
const drafted = (0, as_drafted_js_1.asDrafted)(plain, carryIn(move_in_design_js_1.BILL));
const withPage = apply(plain, drafted);
const page = {
    kind: 'declareFileImport',
    entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
    take: true,
    page: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
    step: `northstar.app:operation.${move_in_design_js_1.BILL}_action_carry_in`,
};
/** The catalogue as a later version of ours may have it, for one moment. */
function later(change, run) {
    const entry = step_catalog_js_1.STEP_CATALOG.carryIn;
    const before = entry.onRow;
    const now = structuredClone(before);
    now.label = 'Another word for it';
    change(now.asks);
    entry.onRow = now;
    try {
        return run();
    }
    finally {
        entry.onRow = before;
    }
}
const reworded = (asks) => {
    asks[0] = { ...asks[0], label: 'Old number' };
    asks[1] = { ...asks[1], label: 'Still open', type: 'amount' };
};
const oneMore = (asks) => {
    asks.push({
        id: 'reason',
        label: 'Reason',
        type: 'text',
        required: true,
        starts: 'empty',
    });
};
(0, node_test_1.default)('a change recorded before there were such pages writes the bytes it wrote then', () => {
    // Taken at 8ff7509bbb, where none of this was there; again on the application
    // without built-in orders, after both had proved the same on the one before.
    strict_1.default.deepEqual({
        budget: bytes((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget])),
        file: bytes((0, change_history_fixture_js_1.authoredWith)([
            (0, company_budget_fixture_js_1.budgetType)(),
            { kind: 'declareFileImport', entity: company_budget_fixture_js_1.BUDGET, take: true },
        ])),
        oldest: bytes(apply(declaredBefore(plain), carryIn(move_in_design_js_1.BILL))),
        dueDate: bytes(apply(declaredBefore(plain), {
            ...carryIn(move_in_design_js_1.INVOICE),
            dueDateField: 'new',
        })),
    }, PINS);
});
(0, node_test_1.default)('a word, an ask more or an entry that is gone changes no design and stops no change', () => {
    const release = (0, index_js_1.canonicalize)((0, file_import_js_1.bindFileImports)(withPage));
    const own = (label) => ({
        kind: 'addField',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        field: { label, type: 'text' },
    });
    for (const change of [reworded, oneMore, (asks) => asks.pop()]) {
        later(change, () => {
            const again = apply(plain, drafted);
            strict_1.default.equal(bytes(again), bytes(withPage));
            strict_1.default.equal((0, index_js_1.canonicalize)((0, file_import_js_1.bindFileImports)(again)), release);
            strict_1.default.equal((0, file_import_js_1.fileImportStops)(again), null, 'the release is stopped');
            apply(plain, drafted, own('Remark'));
        });
    }
    // A page whose operation is gone, as if the engine offered it no more.
    const gone = apply(plain, carryIn(move_in_design_js_1.BILL), {
        ...(0, as_drafted_js_1.asDrafted)(withPage, page),
        page: undefined,
        step: 'northstar.app:operation.gone',
    });
    strict_1.default.equal((0, file_import_js_1.fileImportStops)(gone), null);
    apply(gone, own('Remark'));
});
(0, node_test_1.default)('a page that no longer says all its step needs is idle, and says so where it is changed', () => {
    const offersOf = (def) => (0, declare_file_import_js_2.fileImportOffers)(def).filter((one) => one.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL) && one.page !== undefined);
    strict_1.default.deepEqual(offersOf(withPage).map(({ off, idle }) => [off ?? false, idle]), [
        [false, undefined],
        [true, undefined],
    ]);
    const [bound] = (0, file_import_js_1.bindFileImports)(withPage);
    const [step] = (0, row_step_js_1.rowStepsOf)(withPage, (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL));
    strict_1.default.equal((0, file_import_js_1.stepStands)(bound, step), true);
    // Without the key the same list would post twice, whoever wrote the page.
    strict_1.default.equal((0, file_import_js_1.stepStands)({ ...bound, same: undefined }, step), false);
    later(oneMore, () => {
        const [asksMore] = (0, row_step_js_1.rowStepsOf)(withPage, (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL));
        strict_1.default.equal((0, file_import_js_1.stepStands)(bound, asksMore), false, 'it runs without it');
        const off = offersOf(withPage).find((one) => one.off);
        strict_1.default.match(off.idle, /Every record needs “Reason”/u);
        strict_1.default.match(declare_file_import_js_2.fileImportKind.builder.offerLabel(off), /it does nothing now/u);
        // A new one is judged as it is drafted.
        strict_1.default.match((0, declare_file_import_js_1.fileImportDraftProblem)(withPage, [drafted]), /Every record needs “Reason”/u);
    });
    strict_1.default.equal((0, declare_file_import_js_1.fileImportDraftProblem)(withPage, [drafted]), null);
});
(0, node_test_1.default)('an upgrade goes on where the company renamed the page or took it off', () => {
    const renamed = (0, as_drafted_js_1.asDrafted)(withPage, {
        ...page,
        title: 'What we still owed',
        columns: ['asked.number', 'asked.outstanding'].concat(withPage.fileImports[0].columns
            .map(({ column }) => column)
            .filter((column) => !column.startsWith('asked.'))),
        names: 'Number = No.',
        same: withPage.fileImports[0].same
            .columns,
    });
    const off = {
        kind: 'declareFileImport',
        entity: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
        take: false,
        page: (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL),
    };
    for (const [then, title] of [
        [renamed, 'What we still owed'],
        [off, undefined],
    ]) {
        const chain = [drafted, then].map((p) => index_js_2.CustomizationPatchSchema.parse(p));
        for (const change of [() => undefined, reworded, oneMore])
            later(change, () => {
                const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(plain, chain);
                strict_1.default.ok(replayed.status === 'applied', JSON.stringify(replayed).slice(0, 500));
                strict_1.default.equal(replayed.authored.fileImports?.[0]?.title, title);
            });
    }
});
(0, node_test_1.default)('a company that has the engine on already is offered the page, filled in', () => {
    const engine = apply(plain, carryIn(move_in_design_js_1.BILL));
    const offer = (0, declare_file_import_js_2.fileImportOffers)(engine).find((one) => one.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL) && one.step);
    const { step, ...starts } = offer.starts;
    strict_1.default.equal(step.operationId, offer.step.operationId);
    strict_1.default.equal(starts.title, 'Open bills at the start day');
    const shown = (name) => declare_file_import_js_2.fileImportKind.builder.fields.find((one) => one.name === name);
    strict_1.default.equal(shown('title').now(offer), 'Open bills at the start day');
    strict_1.default.equal(shown('buttonText').now(offer), 'Bring in');
    strict_1.default.match(shown('names').now(offer), /^Document date = Date/mu);
    strict_1.default.equal(shown('columns').chosen(offer).length, 5);
    const budget = (0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget]);
    strict_1.default.deepEqual((0, declare_file_import_js_2.fileImportOffers)(budget).find((one) => one.entityId === company_budget_fixture_js_1.BUDGET).starts, company_budget_fixture_js_1.newBudget.writes);
    // One that has a page is offered another, and nothing is filled in.
    strict_1.default.ok((0, declare_file_import_js_2.fileImportOffers)(withPage)
        .filter((one) => one.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL))
        .every((one) => one.starts === undefined));
});
(0, node_test_1.default)('an engine says for itself what its rows start from; the block names none', () => {
    // Ours: an old bill by the step that follows, a budget by the type itself.
    const bills = (0, declare_file_import_js_2.fileImportOffers)(apply(plain, carryIn(move_in_design_js_1.BILL))).filter((one) => one.entityId === (0, three_in_one_setup_js_1.entity)(move_in_design_js_1.BILL) && one.starts);
    strict_1.default.deepEqual(bills.map(({ step, starts }) => [step?.operationId, starts?.title]), [
        [
            `northstar.app:operation.${move_in_design_js_1.BILL}_action_carry_in`,
            'Open bills at the start day',
        ],
    ]);
    const budget = (0, declare_file_import_js_2.fileImportOffers)((0, change_history_fixture_js_1.authoredWith)([(0, company_budget_fixture_js_1.budgetType)(), company_budget_fixture_js_1.isBudget]));
    strict_1.default.deepEqual(budget
        .filter(({ starts }) => starts)
        .map(({ entityId, starts }) => [entityId, starts?.title]), [
        [company_budget_fixture_js_1.BUDGET, 'Paste rows'],
        // BOOKS-IN-1: the journal engine says it for every type it posts.
        ['northstar.app:entity.bookkeeping_draft', 'Entries from a file'],
        [
            'northstar.app:entity.bookkeeping_draft',
            'Balances when the books start',
        ],
        ['northstar.app:entity.legal_entity', 'Accounts from a file'],
    ]);
    for (const file of [
        'customization/src/change-kinds/declare-file-import.ts',
        'customization/src/apply/declare-file-import.ts',
        'customization/src/rows-pages.ts',
        'canonical-model/src/file-import.ts',
    ])
        strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)(`packages/${file}`, 'utf8'), /companyBudget|carryIn\b/u, `${file} names an engine`);
});
