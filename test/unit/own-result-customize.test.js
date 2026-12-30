"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ONE-SHOP-ROLE-1 without a database: the owner says which link names a shop's
 * person and ticks a box on a role; both read in words. A trade without either
 * keeps every byte, and meets no box. Shop here, a department beside it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const my_result_js_1 = require("../../apps/web/src/my-result.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ledger_dimension_js_1 = require("../../packages/canonical-model/src/ledger-dimension.js");
const link_later_js_1 = require("../../packages/canonical-model/src/link-later.js");
const document_posting_admission_js_1 = require("../../packages/compiler/src/document-posting-admission.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const declare_result_mark_js_1 = require("../../packages/customization/src/apply/declare-result-mark.js");
const result_mark_words_js_1 = require("../../packages/customization/src/result-mark-words.js");
const role_choice_words_js_1 = require("../../packages/customization/src/role-choice-words.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const own_result_design_js_1 = require("../helpers/own-result-design.js");
const result_marks_design_js_1 = require("../helpers/result-marks-design.js");
const before = (0, result_marks_design_js_1.markedDesign)('bill').authored;
const managed = (0, own_result_design_js_1.withManagers)(before);
const kindOf = (design, entity = result_marks_design_js_1.SHOP) => design.ledgerDimensions.find((one) => one.entityId === entity);
const change = (design, member) => (0, index_js_2.applyCustomizationPatches)(design, [
    index_js_2.CustomizationPatchSchema.parse({ kind: 'declareResultMark', ...member }),
]);
const said = (design, member) => {
    const result = change(design, member);
    strict_1.default.ok(result.status === 'refused', 'the change was taken');
    return result.message;
};
(0, node_test_1.default)('the link of the list to a person is offered by name and kept with the kind', () => {
    strict_1.default.equal(kindOf(managed).personLink, own_result_design_js_1.SHOP_MANAGER);
    const offer = (design) => (0, declare_result_mark_js_1.resultMarkLists)(design).find((one) => one.entityId === result_marks_design_js_1.SHOP);
    strict_1.default.deepEqual(offer(managed)?.people ?? [{ id: own_result_design_js_1.SHOP_MANAGER }], [
        { id: own_result_design_js_1.SHOP_MANAGER, ...(offer(managed) && { label: 'Manager' }) },
    ]);
    // A list without such a link offers what it offered.
    strict_1.default.equal(offer(before)?.people, undefined);
});
(0, node_test_1.default)('what cannot say whose shop it is is refused in words', () => {
    strict_1.default.match(said(managed, { entity: result_marks_design_js_1.SHOP, sources: [] }), /at least one/u);
    strict_1.default.match(said(managed, { entity: result_marks_design_js_1.SHOP, sources: [], person: own_result_design_js_1.SHOP_MANAGER }), /already says whose Shop/u);
    // A link of a paper to the shop is no link of the shop to a person.
    strict_1.default.match(said(managed, { entity: result_marks_design_js_1.SHOP, sources: [], person: result_marks_design_js_1.BILL_SHOP }), /Choose a link of Shop to a person/u);
    strict_1.default.match(said(managed, { entity: result_marks_design_js_1.DEPARTMENT, sources: [], person: own_result_design_js_1.SHOP_MANAGER }), /Choose a link of Department to a person/u);
    const forged = structuredClone(managed);
    kindOf(forged).personLink = result_marks_design_js_1.BILL_SHOP;
    strict_1.default.equal((0, ledger_dimension_js_1.personLinkProblem)((0, index_js_1.normalizeApplicationPackage)(forged)), result_marks_design_js_1.BILL_SHOP, 'the compiler would take a link to anything');
});
(0, node_test_1.default)('the approver reads who decides, and only when it changes', () => {
    const sentences = (0, result_mark_words_js_1.resultMarkSentences)(before, managed);
    strict_1.default.equal(sentences.length, 1);
    strict_1.default.match(sentences[0], /^Access change: a Shop belongs to the person/u);
    strict_1.default.match(sentences[0], /“Manager”/u);
    strict_1.default.match(sentences[0], /whoever may change Shop decides/u);
    strict_1.default.deepEqual((0, result_mark_words_js_1.resultMarkSentences)(managed, managed), []);
});
(0, node_test_1.default)('the release names who could name themselves, and asks for its reader', () => {
    const normal = (0, index_js_1.normalizeApplicationPackage)(managed);
    const kind = (0, document_posting_admission_js_1.ledgerDimensionCatalogOf)(normal).kinds.find(({ entityId }) => entityId === result_marks_design_js_1.SHOP);
    strict_1.default.equal(kind.person.relationId, own_result_design_js_1.SHOP_MANAGER);
    for (const action of ['create', 'update'])
        strict_1.default.ok(kind.person.writers.includes(`${result_marks_design_js_1.NS}permission.custom_shop_${action}`), action);
    strict_1.default.ok(!kind.person.writers.includes(`${result_marks_design_js_1.NS}permission.custom_shop_read`));
    const floors = (design) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(design));
    strict_1.default.ok(floors(managed).includes(ledger_dimension_js_1.OWN_RESULT_OPERATION_READER));
    strict_1.default.ok(!floors(before).includes(ledger_dimension_js_1.OWN_RESULT_OPERATION_READER), 'a company without it needs a newer server');
});
(0, node_test_1.default)('the box is on the form only where a list names its people, and brings one right', () => {
    strict_1.default.ok(!(0, index_js_2.offeredRoleChoices)(before).includes('ownResult'));
    strict_1.default.ok((0, index_js_2.offeredRoleChoices)(managed).includes('ownResult'));
    strict_1.default.deepEqual((0, index_js_1.roleChoiceGrants)(managed, {
        applicationPermissions: [],
        choices: ['ownResult'],
    }), [
        [
            'northstar.ledger:permission.own_result_read',
            'northstar.ledger:capability.own_result',
        ],
    ]);
    strict_1.default.deepEqual((0, index_js_1.roleChoiceGrants)(managed, {
        applicationPermissions: 'all',
        choices: ['ownResult'],
    }), []);
    const words = (0, role_choice_words_js_1.roleChoiceOpens)(managed, 'ownResult', []);
    strict_1.default.match(words, /the one “Shop” that names the person/u);
    strict_1.default.match(words, /Never another one, what is not marked, the total/u);
    strict_1.default.match((0, role_choice_words_js_1.roleChoiceOpens)(before, 'ownResult', []), /gives it nothing/u);
    strict_1.default.ok(String(own_result_design_js_1.PARTY).endsWith('party'));
});
(0, node_test_1.default)('the person of a shop may change though the shop is billed; a link a bill goes by still asks', () => {
    const later = (link) => ({
        kind: 'declareLinkLater',
        entity: link === own_result_design_js_1.SHOP_MANAGER ? result_marks_design_js_1.SHOP : open_item_fixture_js_1.NOTE,
        links: [link],
        change: 'yes',
    });
    // Bills are made out to contacts here, and whoever runs a shop is one.
    const made = (0, result_marks_design_js_1.markedDesign)('bill', false, own_result_design_js_1.PARTY);
    const both = (...changes) => {
        const result = (0, index_js_2.applyCustomizationPatches)(made.authored, changes.map((one) => index_js_2.CustomizationPatchSchema.parse(one)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const link = {
        kind: 'addLink',
        entity: result_marks_design_js_1.SHOP,
        label: 'Manager',
        target: own_result_design_js_1.PARTY,
    };
    const person = {
        kind: 'declareResultMark',
        entity: result_marks_design_js_1.SHOP,
        sources: [],
        person: own_result_design_js_1.SHOP_MANAGER,
    };
    // Not chosen as anybody's shop yet, it asks as any link to a contact does.
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(both(link, later(own_result_design_js_1.SHOP_MANAGER)), own_result_design_js_1.SHOP_MANAGER).asks, link_later_js_1.LINK_RESTS);
    // Whichever was chosen first, the release is one that compiles and asks nothing.
    const [one, two] = [
        both(link, person, later(own_result_design_js_1.SHOP_MANAGER)),
        both(link, later(own_result_design_js_1.SHOP_MANAGER), person),
    ];
    for (const design of [one, two]) {
        strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, own_result_design_js_1.SHOP_MANAGER).asks, []);
        const release = (0, open_item_fixture_js_1.compileOpenItems)(design, made.bindings);
        strict_1.default.equal(release.status, 'compiled', JSON.stringify(release).slice(0, 900));
        strict_1.default.ok((0, link_later_js_1.laterLinks)(design).some(({ relationId }) => relationId === own_result_design_js_1.SHOP_MANAGER));
    }
    // Whoever may make that change could name themselves too.
    const writers = JSON.stringify((0, document_posting_admission_js_1.ledgerDimensionCatalogOf)((0, index_js_1.normalizeApplicationPackage)(one)));
    const [set] = (0, link_later_js_1.laterLinks)(one);
    const operation = one.operations.find(({ operationId }) => operationId === set.operationId);
    strict_1.default.ok(writers.includes(`"${operation.permission.targetId}"`));
    // The owner is told what a saved shop needs, until it is chosen.
    strict_1.default.match((0, result_mark_words_js_1.resultMarkSentences)(both(link), both(link, person))[0], /choose “May be changed later” for this link too/u);
    strict_1.default.doesNotMatch((0, result_mark_words_js_1.resultMarkSentences)(both(link), one)[0], /May be changed later/u);
    // The same link where a design also bills by it, or copies it into one that does.
    const billedBy = {
        ...one,
        documentGenerations: [
            { target: { counterpartyRelationId: own_result_design_js_1.SHOP_MANAGER, header: [] } },
        ],
    };
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(billedBy, own_result_design_js_1.SHOP_MANAGER).asks, link_later_js_1.LINK_RESTS, 'a link that a bill goes by would change under the bill');
    const customer = `${result_marks_design_js_1.NS}relation.custom_bill_customer`;
    const copied = {
        ...one,
        relations: [
            ...one.relations,
            {
                relationId: customer,
                sourceEntity: { targetId: open_item_fixture_js_1.NOTE },
                targetEntity: { targetId: own_result_design_js_1.PARTY },
            },
        ],
        documentGenerations: [
            { target: { header: [{ from: own_result_design_js_1.SHOP_MANAGER, to: customer }] } },
        ],
    };
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(copied, own_result_design_js_1.SHOP_MANAGER).asks, link_later_js_1.LINK_RESTS);
});
(0, node_test_1.default)('where people sign in the tick and the link wait for one name of their own', () => {
    const link = {
        kind: 'declareResultMark',
        entity: result_marks_design_js_1.SHOP,
        sources: [],
        person: own_result_design_js_1.SHOP_MANAGER,
    };
    const tick = { kind: 'saveStaffRole', role: { choices: ['ownResult'] } };
    const open = new Set(['roleChoices', 'declareResultMark']);
    for (const change of [link, tick, { kind: 'changeSet', patches: [link] }]) {
        strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, open), true, 'it opens with another yes');
        strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(change, new Set([...open, 'ownResult'])), false);
    }
    const items = { kind: 'saveStaffRole', role: { choices: ['items'] } };
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(items, open), false);
});
(0, node_test_1.default)('the address says which period and account, never which shop', () => {
    const at = (query) => (0, my_result_js_1.readMyResultAsk)(new URL(`http://a/?${query}`));
    const company = '11111111-1111-4111-8111-111111111111';
    strict_1.default.deepEqual(at('myResult'), {});
    strict_1.default.deepEqual(at(`myResult=&company=${company}&kind=shop&from=`), {
        company,
        kind: 'shop',
    });
    for (const wrong of [
        'myResult&shop=South',
        'myResult&mark=others',
        // What stands behind an amount is opened with days that are, in order.
        `myResult&account=${company}&currency=CAD&from=2025-02-30&through=2025-03-01`,
        `myResult&account=${company}&currency=CAD&from=2025-03-01&through=2025-02-01`,
        `myResult&from=${'9'.repeat(41)}`,
        'myResult&kind=shop&kind=depot',
        `myResult&account=${company}`,
        'myResult&after=1',
    ])
        strict_1.default.equal(at(wrong), null, wrong);
    // The page answers these in words (NEW-YEAR-1): they stay as they were typed.
    strict_1.default.deepEqual(at('myResult&from=2025-02-30'), { from: '2025-02-30' });
    strict_1.default.deepEqual(at('myResult&from=2025-03-01&through=2025-02-01'), {
        from: '2025-03-01',
        through: '2025-02-01',
    });
    strict_1.default.equal((0, my_result_js_1.myResultHref)({ kind: 'shop', after: undefined }), '/?myResult=&kind=shop');
    strict_1.default.deepEqual([
        (0, my_result_js_1.minorAmount)('320000', 2),
        (0, my_result_js_1.minorAmount)('-5', 2),
        (0, my_result_js_1.minorAmount)('7', 0),
        (0, my_result_js_1.minorAmount)('0', 2),
    ], ['3200.00', '-0.05', '7', '0.00']);
});
