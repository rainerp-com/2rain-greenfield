"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * IMPORT-BOOKS-1: what a company says of the rows its list takes: the columns,
 * the total, what makes two rows the same, and the one step of the catalogue
 * that runs on each record. The block names no engine and no trade: a budget,
 * open bills and the vaccinations of a clinic are the same part.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_import_js_1 = require("../../packages/canonical-model/src/file-import.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const rows_taken_js_1 = require("../../packages/canonical-model/src/rows-taken.js");
const row_step_js_1 = require("../../packages/canonical-model/src/row-step.js");
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const declare_file_import_js_2 = require("../../packages/customization/src/apply/declare-file-import.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const move_in_design_js_1 = require("../helpers/move-in-design.js");
const VACCINATION = `${change_history_fixture_js_1.NS}:entity.custom_vaccination`;
const field = (name) => `${change_history_fixture_js_1.NS}:field.custom_vaccination_${name}`;
const clinic = () => [
    {
        kind: 'addRecordType',
        label: 'Vaccination',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Animal', type: 'text', required: true },
            { label: 'Month', type: 'date', required: true },
            {
                label: 'Fee',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
                required: true,
            },
            { label: 'Remark', type: 'text' },
        ],
    },
];
const takes = (more = {}) => (0, as_drafted_js_1.asDrafted)((0, change_history_fixture_js_1.authoredWith)(clinic()), {
    kind: 'declareFileImport',
    entity: VACCINATION,
    take: true,
    ...more,
});
const whole = {
    title: 'Paste the plan',
    buttonText: 'Save the plan',
    columns: [field('animal'), field('month'), field('fee')],
    names: 'Animal = Name of the animal\nFee = Price',
    months: [field('month')],
    across: field('month'),
    totals: [field('fee')],
    mustTotal: 'yes',
    same: [field('animal'), field('month')],
    ifSame: 'replace',
};
const refused = (more) => {
    let change;
    try {
        change = takes(more);
    }
    catch (error) {
        return error.message;
    }
    const outcome = (0, change_history_fixture_js_1.applyChain)([...clinic(), change]);
    // One with a step is judged where it is drafted, never where it is applied.
    if (outcome.status === 'applied')
        return (0, declare_file_import_js_2.fileImportDraftProblem)(outcome.authored, [change]);
    strict_1.default.equal(outcome.status, 'refused', JSON.stringify(more));
    return outcome.message;
};
(0, node_test_1.default)('a company says its columns, its total and what is the same', () => {
    const design = (0, change_history_fixture_js_1.authoredWith)([...clinic(), takes(whole)]);
    strict_1.default.deepEqual(design.fileImports, [
        {
            entityId: VACCINATION,
            title: 'Paste the plan',
            button: 'Save the plan',
            columns: [
                { column: field('animal'), label: 'Name of the animal' },
                { column: field('month'), month: true },
                { column: field('fee'), label: 'Price' },
            ],
            across: field('month'),
            totals: [{ column: field('fee'), must: true }],
            same: { columns: [field('animal'), field('month')], then: 'replace' },
        },
    ]);
    const [bound] = (0, file_import_js_1.bindFileImports)(design);
    strict_1.default.deepEqual(bound?.columns, [
        { column: field('animal'), label: 'Name of the animal' },
        { column: field('month'), label: 'Month', month: true },
        { column: field('fee'), label: 'Price' },
    ]);
    const floors = (source) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(source)));
    strict_1.default.ok(floors(design).includes(file_import_js_1.FILE_IMPORT_DESIGN_OPERATION_READER));
    const plain = floors((0, change_history_fixture_js_1.authoredWith)([...clinic(), takes()]));
    strict_1.default.ok(plain.includes(file_import_js_1.FILE_IMPORT_OPERATION_READER));
    strict_1.default.ok(!plain.includes(file_import_js_1.FILE_IMPORT_DESIGN_OPERATION_READER));
    // Said anew, and taken off: nothing of the first stays.
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([
        ...clinic(),
        takes(whole),
        takes({ page: VACCINATION, title: 'Other' }),
    ]).fileImports, [{ entityId: VACCINATION, title: 'Other' }]);
    // A second page of the same list, with a name and an ID of its own.
    const id = `${change_history_fixture_js_1.NS}:fileimport.custom_vaccination_from_the_clinic_next_door`;
    const second = takes({ title: 'From the clinic next door' });
    const two = (0, change_history_fixture_js_1.authoredWith)([...clinic(), takes(whole), second]);
    strict_1.default.deepEqual(two.fileImports[1], {
        entityId: VACCINATION,
        id,
        title: 'From the clinic next door',
    });
    strict_1.default.deepEqual((0, change_history_fixture_js_1.authoredWith)([
        ...clinic(),
        takes(whole),
        second,
        { kind: 'declareFileImport', entity: VACCINATION, take: false, page: id },
    ]).fileImports, design.fileImports);
    strict_1.default.equal((0, change_history_fixture_js_1.authoredWith)([
        ...clinic(),
        takes(whole),
        { kind: 'declareFileImport', entity: VACCINATION, take: false },
    ]).fileImports, undefined);
});
(0, node_test_1.default)('what does not hold together is refused in words', () => {
    const but = (more) => refused({ ...whole, ...more });
    strict_1.default.match(but({ columns: [field('animal')], names: '' }), /stands for its month is one of the named columns/u);
    strict_1.default.match(refused({ columns: [field('animal'), field('month')] }), /Every record needs “Fee”/u);
    strict_1.default.match(but({ names: 'Weight = Kilos' }), /names no column/u);
    strict_1.default.match(but({ names: 'Fee = Animal' }), /same name/u);
    strict_1.default.match(but({ months: [], across: field('month') }), /months of a date/u);
    strict_1.default.match(but({ months: [field('animal')] }), /not a date/u);
    strict_1.default.match(but({ totals: [field('animal')] }), /column of numbers/u);
    strict_1.default.match(but({ totals: [] }), /has to be typed/u);
    strict_1.default.match(but({ same: [field('remark')] }), /none/u);
    strict_1.default.match(but({ step: `${change_history_fixture_js_1.NS}:operation.other` }), /Choose a step|not offered/u);
    strict_1.default.match(refused({ columns: [`${change_history_fixture_js_1.NS}:field.party_name`] }), /not a field or a link/u);
    // The compiler asks the same of a design written by hand.
    const forged = {
        ...(0, change_history_fixture_js_1.authoredWith)(clinic()),
        fileImports: [
            { entityId: VACCINATION, totals: [{ column: field('animal') }] },
        ],
    };
    strict_1.default.match((0, file_import_js_1.fileImportProblem)(forged).message, /column of numbers/u);
});
(0, node_test_1.default)('rows that are lines never make a record that is missing', () => {
    const type = `${change_history_fixture_js_1.NS}:entity.custom_voyage`;
    const ship = `${change_history_fixture_js_1.NS}:relation.custom_voyage_ship`;
    const design = [
        {
            kind: 'addRecordType',
            label: 'Ship',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addRecordType',
            label: 'Voyage',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Number', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: type,
            label: 'Ship',
            target: `${change_history_fixture_js_1.NS}:entity.custom_ship`,
            required: false,
        },
        {
            kind: 'addLineTable',
            entity: type,
            label: 'Stops',
            fields: [{ label: 'Harbour', type: 'text', required: true }],
        },
    ];
    const page = (more) => (0, change_history_fixture_js_1.applyChain)([
        ...design,
        {
            kind: 'declareFileImport',
            entity: type,
            take: true,
            same: [`${change_history_fixture_js_1.NS}:field.custom_voyage_number`],
            ...more,
        },
    ]);
    const lineType = `${change_history_fixture_js_1.NS}:entity.custom_voyage_lines`;
    strict_1.default.equal(page({ lineType }).status, 'applied');
    strict_1.default.equal(page({ makeMissing: [ship] }).status, 'applied');
    const both = page({ lineType, makeMissing: [ship] });
    strict_1.default.equal(both.status, 'refused');
    strict_1.default.match(both.message, /a name that no record has is always refused/u);
});
(0, node_test_1.default)('the approver reads the total, the key and what replaces', () => {
    const words = (0, declare_file_import_js_1.fileImportSentences)((0, change_history_fixture_js_1.authoredWith)(clinic()), (0, change_history_fixture_js_1.authoredWith)([...clinic(), takes(whole)])).join('\n');
    for (const one of [
        /called “Paste the plan”/u,
        /“Name of the animal” \(Animal\)/u,
        /has to type the total of “Price”/u,
        /replaces what stands on it/u,
        /right to edit/u,
        /up to 300/u,
    ])
        strict_1.default.match(words, one);
});
(0, node_test_1.default)('a type that posts is offered only with a step that posts', () => {
    const design = (0, move_in_design_js_1.moveInDesign)().authored;
    for (const [local, key] of [
        [move_in_design_js_1.INVOICE, 1],
        [move_in_design_js_1.BILL, 2],
    ]) {
        const entityId = `${change_history_fixture_js_1.NS}:entity.${local}`;
        const steps = (0, row_step_js_1.rowStepsOf)(design, entityId);
        const carry = steps.find(({ kind }) => kind === 'carryIn');
        strict_1.default.ok(carry, local);
        strict_1.default.equal(carry.key.length, key, 'whose number it is');
        strict_1.default.equal(carry.undo, `${change_history_fixture_js_1.NS}:operation.${local}_action_void`);
        const offers = (0, declare_file_import_js_1.fileImportOffers)(design).filter((one) => one.entityId === entityId);
        // A new page, and the one that is there to change: both with that step.
        strict_1.default.deepEqual(offers.flatMap((one) => (one.off ? [] : [one.step?.operationId])), [carry.operationId, carry.operationId], 'offered without a step that posts');
        const said = (more) => (0, file_import_js_1.fileImportProblem)({ ...design, fileImports: [{ entityId, ...more }] })
            ?.message ?? null;
        strict_1.default.match(said({}), /issued, signed, posted or counted/u);
        const step = { operationId: carry.operationId };
        // Without a key the same list under another heading would post twice.
        strict_1.default.match(said({ step }), /known again/u);
        strict_1.default.match(said({
            step,
            same: { columns: ['asked.outstanding'], then: 'refuse' },
        }), /known again/u);
        strict_1.default.match(said({ step, same: { columns: carry.key, then: 'replace' } }), /not replaced/u);
        strict_1.default.equal(said({ step, same: { columns: carry.key, then: 'refuse' } }), null);
        // What the step writes is no column.
        const columns = offers[0].columns.map(({ column }) => column);
        strict_1.default.ok(columns.includes('asked.number'));
        strict_1.default.ok(!columns.some((one) => /_(?:total|balance|name)$/u.test(one)));
    }
});
(0, node_test_1.default)('one walk of the design, however many types it has', () => {
    const base = (0, change_history_fixture_js_1.authoredWith)(clinic());
    const walks = (types) => {
        const entities = base.entities;
        const design = {
            ...base,
            entities: [
                ...entities,
                ...Array.from({ length: types }, (_, at) => ({
                    ...entities[0],
                    entityId: `${change_history_fixture_js_1.NS}:entity.custom_made_${String(at)}`,
                })),
            ],
        };
        let asked = 0;
        (0, declare_file_import_js_1.fileImportOffers)(new Proxy(design, {
            get(whole, key) {
                asked++;
                return Reflect.get(whole, key);
            },
        }));
        return asked;
    };
    strict_1.default.equal(walks(200), walks(10));
});
(0, node_test_1.default)('what two engines say of the rows of one type holds together, whichever comes first', () => {
    const page = { id: 'monthly' };
    const figures = () => [
        { entityId: VACCINATION, readAsFigures: true },
    ];
    const starting = () => [{ entityId: VACCINATION, starts: () => page }];
    const none = () => [{ entityId: VACCINATION, starts: () => null }];
    for (const engines of [
        [figures, none, starting],
        [starting, figures, none],
        [none, starting, figures],
    ]) {
        const taken = (0, rows_taken_js_1.rowsTakenOf)({}, engines);
        strict_1.default.equal(taken.size, 1);
        strict_1.default.equal(taken.get(VACCINATION).readAsFigures, true);
        strict_1.default.equal(taken.get(VACCINATION).starts(), page);
    }
});
