"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FACTS-OF-DATES-1: "When …, then …" about a choice, a link and the record
 * behind it: the design compiles, reads in words, and refuses what has no
 * meaning.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const record_condition_js_1 = require("../../packages/canonical-model/src/record-condition.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const when_then_steps_js_1 = require("../helpers/when-then-steps.js");
const made = (0, three_in_one_setup_js_1.composeSteps)(when_then_steps_js_1.WHEN_THEN_STEPS);
const design = (0, three_in_one_setup_js_1.normalized)(made.authored);
(0, node_test_1.default)('two trades compile, and the approver reads each rule in words', () => {
    strict_1.default.ok((0, three_in_one_setup_js_1.initialOf)(made).compiled);
    const { text } = (0, index_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)(when_then_steps_js_1.RECORD_STEPS).authored),
        to: design,
        storage: [],
    });
    for (const one of [
        'When “For” is “Customer”, “Customer” must be filled in.',
        'When “For” is “Ourselves”, “Customer” must be empty.',
        'When “For” is “Ourselves”, “Reason” must be filled in.',
        'When “Kind” is “Repair” or “Test”, the record behind “Work” must be in “Open”.',
        'Without a record behind “Work” that is not so.',
        'Send on Quotes is refused unless this holds: “For” must be “Customer” or “Ourselves”.',
        '“Make work”',
        'only while “For” is “Customer” and “Customer” is filled in; the page leaves it out otherwise',
        'Go on Visits is refused unless this holds: When “Work” is filled in, “Checked” must be yes on the record behind “Work”.',
    ])
        strict_1.default.ok(text.includes(one), `${one}\n${text}`);
    strict_1.default.doesNotMatch(text, /A record with no linked record passes/u);
});
(0, node_test_1.default)('an older runtime refuses the release; one without such a rule keeps its floor', () => {
    strict_1.default.equal((0, formula_validation_bindings_js_1.declaresLinkConditions)(design), true);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(design, 0).includes(formula_validation_bindings_js_1.LINK_CONDITION_OPERATION_READER));
    const before = (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)(when_then_steps_js_1.RECORD_STEPS).authored);
    strict_1.default.equal((0, formula_validation_bindings_js_1.declaresLinkConditions)(before), false);
});
(0, node_test_1.default)('a condition is always so or not so, also on an empty link', () => {
    const offers = (0, index_js_1.factOffers)(design, (0, proof_names_js_1.entity)(when_then_steps_js_1.VISIT));
    const link = (0, proof_names_js_1.relation)(`${when_then_steps_js_1.VISIT}_work`);
    const checked = (0, proof_names_js_1.field)(`${when_then_steps_js_1.JOB}_checked`);
    const kind = offers.choices[0];
    const read = (fact, record) => {
        const found = (0, formula_validation_js_1.inspectValidation)((0, index_js_1.factPredicate)(offers, fact), (operand) => operand.kind === 'link'
            ? record.link
                ? { status: 'present', scalar: { kind: 'boolean', value: true } }
                : { status: 'absent' }
            : operand.kind === 'path'
                ? operand.fieldId === checked
                    ? record.checked === undefined
                        ? { status: 'absent' }
                        : {
                            status: 'present',
                            scalar: { kind: 'boolean', value: record.checked },
                        }
                    : record.stage
                        ? {
                            status: 'present',
                            scalar: { kind: 'text', value: record.stage },
                        }
                        : { status: 'absent' }
                : record.kind
                    ? {
                        status: 'present',
                        scalar: { kind: 'text', value: record.kind },
                    }
                    : { status: 'absent' });
        return found.status === 'evaluated' ? found.value : found.code;
    };
    const stages = offers.links.find((one) => one.id === link).stages;
    const open = {
        kind: 'linkedStage',
        link,
        stages: [stages[1].id],
    };
    strict_1.default.equal(read(open, {}), 'false');
    strict_1.default.equal(read(open, { link: true, stage: stages[1].id }), 'true');
    strict_1.default.equal(read(open, { link: true, stage: stages[0].id }), 'false');
    const yes = { kind: 'yes', field: checked, link };
    strict_1.default.equal(read(yes, {}), 'false');
    strict_1.default.equal(read(yes, { link: true, checked: true }), 'true');
    const choice = {
        kind: 'choice',
        field: kind.id,
        options: [kind.options[0].id],
    };
    strict_1.default.equal(read(choice, {}), 'false');
    strict_1.default.equal(read(choice, { kind: kind.options[1].id }), 'false');
    strict_1.default.equal(read({ kind: 'link', link, is: 'empty' }, {}), 'true');
    // Every shape written here is read back as itself.
    for (const then of [
        open,
        yes,
        choice,
        { ...choice, options: kind.options.map((one) => one.id) },
        { kind: 'link', link, is: 'empty' },
        { kind: 'link', link, is: 'filled' },
        { kind: 'field', field: (0, proof_names_js_1.field)(`${when_then_steps_js_1.VISIT}_name`), is: 'filled' },
    ]) {
        strict_1.default.deepEqual((0, index_js_1.readWhenThen)((0, index_js_1.whenThenPredicate)(offers, { then })), {
            then,
        });
        const both = { when: choice, then };
        strict_1.default.deepEqual((0, index_js_1.readWhenThen)((0, index_js_1.whenThenPredicate)(offers, both)), both);
    }
});
(0, node_test_1.default)('a link to a record somebody may not see counts as filled in on the page', () => {
    const link = (0, proof_names_js_1.relation)(`${when_then_steps_js_1.QUOTE}_customer`);
    const page = (label, recordId) => (0, surface_composition_js_1.statedOn)({
        values: { [(0, proof_names_js_1.field)(`${when_then_steps_js_1.QUOTE}_name`)]: 'Quote' },
        relationLabels: { [link]: { label, recordId } },
    });
    const holds = (is, read) => (0, record_condition_js_1.recordConditionHolds)({ facts: [{ kind: 'link', link, is }], message: 'x' }, read);
    const hidden = page(role_reads_js_1.NOT_VISIBLE_TO_YOU, null);
    strict_1.default.equal(holds('filled', hidden), true, 'a colleague’s customer is one');
    strict_1.default.equal(holds('empty', hidden), false);
    strict_1.default.equal(holds('filled', page(null, null)), false);
    strict_1.default.equal(holds('empty', page(null, null)), true);
    strict_1.default.equal(holds('filled', page(null, 'some-record')), true);
    // A link the page does not state is not judged: the press asks.
    strict_1.default.equal(holds('filled', (0, surface_composition_js_1.statedOn)({ values: {} })), undefined);
});
(0, node_test_1.default)('what has no meaning is refused in words', () => {
    const quote = (0, index_js_1.customizationTargets)(design).validationTargets.find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(when_then_steps_js_1.QUOTE));
    const [customer, ourselves] = quote.facts.choices[0].options;
    const choice = quote.facts.choices[0].id;
    strict_1.default.equal((0, index_js_1.factOfLines)([
        JSON.stringify({
            kind: 'choice',
            field: choice,
            options: [customer.id],
        }),
        JSON.stringify({ kind: 'link', link: 'x', is: 'filled' }),
    ]), null);
    strict_1.default.deepEqual((0, index_js_1.factOfLines)([customer, ourselves].map((one) => JSON.stringify({ kind: 'choice', field: choice, options: [one.id] }))), { kind: 'choice', field: choice, options: [customer.id, ourselves.id] });
    // A change that asks about a link says so, or nobody who admits it would see.
    const { whenThen, ...unsaid } = (0, validation_draft_js_1.whenThenValidationDraft)(quote, {
        rule: {
            then: { kind: 'link', link: (0, proof_names_js_1.relation)(`${when_then_steps_js_1.QUOTE}_customer`), is: 'filled' },
        },
    });
    strict_1.default.equal(whenThen, true);
    const result = (0, index_js_1.applyCustomizationPatches)(structuredClone(made.authored), [
        unsaid,
    ]);
    strict_1.default.match(JSON.stringify(result), /is written with “When …, then …”/u);
    const refused = (requires, more = {}) => {
        const result = (0, index_js_1.applyCustomizationPatches)(structuredClone(made.authored), [
            index_js_1.CustomizationPatchSchema.parse({
                kind: 'guardMove',
                entity: (0, proof_names_js_1.entity)(when_then_steps_js_1.QUOTE),
                action: 'Send',
                requires: { kind: 'whenThen', ...requires },
                ...more,
            }),
        ]);
        strict_1.default.notEqual(result.status, 'applied');
        return JSON.stringify(result);
    };
    const filled = {
        kind: 'link',
        link: (0, proof_names_js_1.relation)(`${when_then_steps_js_1.QUOTE}_customer`),
        is: 'filled',
    };
    strict_1.default.match(refused({ then: { ...filled, link: `${proof_names_js_1.N}relation.nothing` } }), /Choose a link of this record type/u);
    strict_1.default.match(refused({ then: { kind: 'choice', field: choice, options: ['nobody'] } }), /has other options/u);
    strict_1.default.match(refused({ when: filled, then: filled }), /would never refuse anything/u);
    strict_1.default.match(refused({ then: filled }, { otherwise: 'warn' }), /A warning cannot ask for it/u);
});
