"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIVERSAL-CALCULATIONS-2: the one derived-value language reaches beyond
 * the record and its header. (a) a formula reads a number of the record a
 * link of its record points to: `[Client].[Discount percent]`, typed in the
 * Customize formula editor, placed through `addDerivedValue`, drafted by the
 * AI through the same member. Silent-harm claims carry expected-red
 * controls (test/evidence/UNIVERSAL-CALCULATIONS-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const header_reads_js_1 = require("../../packages/canonical-model/src/header-reads.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const link_set_dependents_js_1 = require("../../packages/canonical-model/src/link-set-dependents.js");
const posted_amounts_js_1 = require("../../packages/canonical-model/src/posted-amounts.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const customize_formula_js_1 = require("../../apps/web/src/customize-formula.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const universal_calculations_fixture_js_1 = require("../helpers/universal-calculations-fixture.js");
const universal_calculations_2_fixture_js_1 = require("../helpers/universal-calculations-2-fixture.js");
const bind = (authored) => (0, line_totals_js_1.bindLineTotals)((0, index_js_2.normalizeApplicationPackage)(authored));
const authored = (0, universal_calculations_2_fixture_js_1.linkedAuthored)();
const bound = (() => {
    const result = bind(authored);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
})();
// -------------------------------------------------- (a) linked record reads
(0, node_test_1.default)('(a) the editor reads [Link].[Field] into a path through the link and prints it back', () => {
    const parsed = (0, index_js_3.parseFormula)('round([Revenue] * [Client].[Rebate rate], 2, half_even)', universal_calculations_2_fixture_js_1.HEADER_PICKER_2);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    const term = parsed.term;
    strict_1.default.deepEqual(term.operand.right, {
        kind: 'path',
        relationIds: [universal_calculations_2_fixture_js_1.CLIENT_LINK],
        fieldId: (0, universal_calculations_2_fixture_js_1.c)('rebate_rate'),
    });
    strict_1.default.equal((0, index_js_3.formulaText)(term, universal_calculations_2_fixture_js_1.HEADER_PICKER_2), 'round([Revenue] * [Client].[Rebate rate], 2, half_even)');
    const unknownLink = (0, index_js_3.parseFormula)('[Supplier].[Rebate rate]', universal_calculations_2_fixture_js_1.HEADER_PICKER_2);
    strict_1.default.equal(unknownLink.status, 'refused');
    strict_1.default.match(unknownLink.message, /There is no link named “Supplier”\. You can read through \[Client\]\./u);
    const unknownField = (0, index_js_3.parseFormula)('[Client].[Credit]', universal_calculations_2_fixture_js_1.HEADER_PICKER_2);
    strict_1.default.match(unknownField.message, /The record \[Client\] points to has no number named “Credit”/u);
});
(0, node_test_1.default)('(a) a formula reading a linked record takes rung 135 and binds; the chain evaluates', () => {
    strict_1.default.equal((0, header_reads_js_1.declaresLinkReads)(authored), true);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(authored).includes(header_reads_js_1.LINK_READ_OPERATION_READER));
    strict_1.default.ok(header_reads_js_1.LINK_READ_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const values = (0, line_totals_js_1.evaluateDerivedChain)([...bound.derived.get(universal_calculations_2_fixture_js_1.CONTRACT)], {
        [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '1000.5',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.CLIENT_LINK, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))]: '10',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.CLIENT_LINK, (0, universal_calculations_2_fixture_js_1.c)('rebate_rate'))]: '0.0125',
    }).values;
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '10');
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.h)('client_rebate')], '12.51');
});
(0, node_test_1.default)('(a) the link a formula reads gets no set-later operation: the read cannot go stale by relinking', () => {
    const classification = (0, link_set_dependents_js_1.classifyLinkDependents)((0, index_js_2.normalizeApplicationPackage)(authored), universal_calculations_2_fixture_js_1.CLIENT_LINK);
    strict_1.default.equal((0, link_set_dependents_js_1.linkSetMayBeEmitted)(classification), false, 'a link a formula reads could be changed after create');
});
(0, node_test_1.default)('(a) a path through a link to a field of another record type is refused by name', () => {
    const members = [
        universal_calculations_fixture_js_1.HEADER_LIFECYCLE,
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        (0, universal_calculations_2_fixture_js_1.linkFormulaMember)([
            universal_calculations_2_fixture_js_1.CONTRACT,
            'Linked discount',
            '[Client].[Discount percent]',
        ]),
    ];
    const applied = (0, universal_calculations_2_fixture_js_1.applyLinked)(members);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    // A path through a link to a field of another record type is refused.
    const wrong = (0, universal_calculations_2_fixture_js_1.applyLinked)([
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'derived',
                fieldId: (0, universal_calculations_2_fixture_js_1.h)('linked_discount'),
                expression: {
                    kind: 'path',
                    relationIds: [universal_calculations_2_fixture_js_1.CLIENT_LINK],
                    fieldId: (0, universal_calculations_2_fixture_js_1.h)('hours'),
                },
            },
        },
    ]);
    const refused = wrong.status === 'applied'
        ? bind(wrong.authored)
        : wrong;
    strict_1.default.equal(refused.status, 'refused', JSON.stringify(refused));
    strict_1.default.match(refused.message, /Hours is not a field of the record this link points to\./u);
});
(0, node_test_1.default)('(a) Customize offers the linked numbers to the editor and the AI drafter, and the review names the link', () => {
    const targets = (0, index_js_3.customizationTargets)((0, index_js_2.normalizeApplicationPackage)((0, universal_calculations_2_fixture_js_1.linkedPatched)()));
    const contract = targets.validationTargets.find((target) => target.entityId === universal_calculations_2_fixture_js_1.CONTRACT);
    strict_1.default.deepEqual(contract.linkFields?.map(({ link, label }) => `${link}.${label}`), ['Client.Discount percent', 'Client.Rebate rate']);
    const picker = (0, customize_formula_js_1.formulaFields)(contract).picker;
    strict_1.default.ok(picker.some((entry) => entry.link === 'Client' && entry.label === 'Discount percent'));
    const before = (0, universal_calculations_2_fixture_js_1.applyLinked)([universal_calculations_fixture_js_1.HEADER_LIFECYCLE, universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY]);
    const text = (0, index_js_3.renderReleaseDiff)({
        diff: { changes: [] },
        from: before.authored,
        storage: [],
        to: authored,
    }).text;
    strict_1.default.match(text, /the “Discount percent” of the linked Client \(read when this record is saved\)/u);
});
// ------------------------------------------- (b) totals inside a formula
const contractTarget = () => (0, index_js_3.customizationTargets)((0, index_js_2.normalizeApplicationPackage)((0, universal_calculations_2_fixture_js_1.linkedPatched)())).validationTargets.find((target) => target.entityId === universal_calculations_2_fixture_js_1.CONTRACT);
const clientTarget = () => (0, index_js_3.customizationTargets)((0, index_js_2.normalizeApplicationPackage)((0, universal_calculations_2_fixture_js_1.linkedPatched)())).validationTargets.find((target) => target.entityId === universal_calculations_2_fixture_js_1.CLIENT);
/** Draft a formula through the editor's own submission, then apply it. */
const draftFormula = (target, fields) => {
    const result = (0, customize_screen_js_1.formulaSubmission)(target, { step: 'draft', ...fields });
    strict_1.default.equal(result.status, 'draft', JSON.stringify(result).slice(0, 600));
    return result.member;
};
(0, node_test_1.default)('(b) the editor totals a collection inside a formula: one changeSet of a total and a derived total, sampled by the total', () => {
    const target = contractTarget();
    strict_1.default.ok(target.collections?.some((entry) => entry.collection === 'Lines' && entry.label === 'Rental net'));
    const formula = 'round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)';
    const check = (0, customize_screen_js_1.formulaSubmission)(target, {
        step: 'check',
        fieldId: customize_formula_js_1.NEW_VALUE,
        newLabel: 'Net of commission',
        newScale: '2',
        formula,
        'sample:total:Sum of Rental net (Lines)': '300.05',
        [`sample:${(0, universal_calculations_2_fixture_js_1.h)('commission_rate')}`]: '0.1',
    });
    strict_1.default.equal(check.status, 'form');
    // 300.05 x 0.9 = 270.045 -> half even 270.04
    strict_1.default.match(check.html, /data-formula-sample="270\.04"/u);
    const member = draftFormula(target, {
        fieldId: customize_formula_js_1.NEW_VALUE,
        newLabel: 'Net of commission',
        newScale: '2',
        formula,
    });
    strict_1.default.equal(member.kind, 'changeSet');
    strict_1.default.deepEqual(member.patches[0].value, {
        kind: 'total',
        label: 'Sum of Rental net (Lines)',
        relationId: universal_calculations_fixture_js_1.PARENT,
        operator: 'sum',
        aggregandFieldId: (0, universal_calculations_fixture_js_1.l)('rental_net'),
    }, 'the formula totals another column than the one named');
    strict_1.default.equal(member.patches[1].value.kind, 'derivedTotal');
    const applied = (0, universal_calculations_2_fixture_js_1.applyLinked)([
        universal_calculations_fixture_js_1.HEADER_LIFECYCLE,
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...universal_calculations_fixture_js_1.FORMULAS.map(universal_calculations_2_fixture_js_1.linkFormulaMember),
        member,
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
    // Orchestrator ruling 3 (this assertion used to be the refusal): a
    // stored field can hold a formula over a total of the lines: the total
    // and a stored derived value of that field, in one changeSet.
    const stored = (0, customize_screen_js_1.formulaSubmission)(target, {
        step: 'draft',
        fieldId: (0, universal_calculations_2_fixture_js_1.h)('hours'),
        formula: 'sum([Lines].[Rental net])',
    });
    strict_1.default.equal(stored.status, 'draft', JSON.stringify(stored));
    const storedPatches = stored
        .member.patches;
    strict_1.default.deepEqual(storedPatches.map((patch) => patch.value.kind), ['total', 'derived']);
    strict_1.default.equal(storedPatches[1].value.fieldId, (0, universal_calculations_2_fixture_js_1.h)('hours'));
});
(0, node_test_1.default)('(b) a total over the records linking to this one: count and sum on the client', () => {
    const target = clientTarget();
    const member = draftFormula(target, {
        fieldId: customize_formula_js_1.NEW_VALUE,
        newLabel: 'Hours per contract',
        newScale: '2',
        formula: 'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)',
    });
    strict_1.default.deepEqual(member.patches.map(({ value }) => `${String(value.kind)}:${String(value.label)}`), [
        'total:Count of Rental contract',
        'total:Sum of Regular hours (Rental contract)',
        'derivedTotal:Hours per contract',
    ]);
    const applied = (0, universal_calculations_2_fixture_js_1.applyLinked)([
        universal_calculations_fixture_js_1.HEADER_LIFECYCLE,
        universal_calculations_fixture_js_1.CURRENCY_CREATE_ONLY,
        ...universal_calculations_fixture_js_1.FORMULAS.map(universal_calculations_2_fixture_js_1.linkFormulaMember),
        member,
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const result = bind(applied.authored);
    strict_1.default.equal(result.status, 'bound', JSON.stringify(result));
    const text = (0, index_js_3.formulaText)(member.patches[2].value.expression, [], (0, index_js_3.parseFormula)('if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)', (0, customize_formula_js_1.formulaFields)(target).picker).aggregates);
    strict_1.default.equal(text, 'if(count([Rental contract]) > 0, divide(sum([Rental contract].[Regular hours]), count([Rental contract]), 2), 0)');
});
// ----------------------------- (d) posted amounts are a platform rule
(0, node_test_1.default)('(d) the platform reads each posted or issued document, and its lines, from the compiled operation catalog', () => {
    // S2 (review): built from catalogs the compiler really emits, so a shape
    // drift between the compiled bindings and the rule reds here.
    const items = compiledCatalog((0, open_item_fixture_js_1.openItemAuthored)({ posting: true }));
    const note = (0, posted_amounts_js_1.postedAmountRules)(items, open_item_fixture_js_1.NOTE).filter((rule) => rule.relationId === null);
    strict_1.default.equal(note.length, 1, 'an issued open item has no rule');
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(note[0], `${open_item_fixture_js_1.NS}:state.custom_fee_note_open`), true, 'an issued open item would be recalculated');
    for (const later of ['partially_settled', 'settled', 'void'])
        strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(note[0], `${open_item_fixture_js_1.NS}:state.custom_fee_note_${later}`), true, `a ${later} open item would be recalculated`);
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(note[0], `${open_item_fixture_js_1.NS}:state.custom_fee_note_draft`), false);
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(note[0], null), false);
    // Its lines follow it through their parent link.
    strict_1.default.deepEqual((0, posted_amounts_js_1.postedAmountRules)(items, open_item_fixture_js_1.NOTE_LINES).filter((rule) => rule.relationId === open_item_fixture_js_1.NOTE_LINES_PARENT), [
        {
            relationId: open_item_fixture_js_1.NOTE_LINES_PARENT,
            stateFieldId: `${open_item_fixture_js_1.NS}:derived_state_field.machine.custom_fee_note`,
            draft: `${open_item_fixture_js_1.NS}:state.custom_fee_note_draft`,
        },
    ]);
    // The source of an application (a receipt, read only through apply's
    // \`source\`) is covered too.
    strict_1.default.ok((0, posted_amounts_js_1.postedAmountRules)(items, open_item_fixture_js_1.RECEIPT).some((rule) => rule.relationId === null), 'an issued receipt has no rule');
    // A document posting: the first-party posting document, posted in its
    // terminal state; its lines follow it.
    const documents = firstPartyCatalog();
    const posting = documents.find((op) => op.documentPosting !== undefined);
    strict_1.default.ok(posting, 'the first-party release has no document posting');
    const block = posting.documentPosting;
    const [header] = (0, posted_amounts_js_1.postedAmountRules)(documents, block.header.entity).filter((rule) => rule.relationId === null);
    strict_1.default.ok(header, 'a posted document has no rule');
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(header, block.state.to), true);
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(header, block.state.from), false);
    strict_1.default.ok((0, posted_amounts_js_1.postedAmountRules)(documents, 'x:entity.any_line').some((rule) => rule.relationId === block.lines.relation));
    strict_1.default.deepEqual((0, posted_amounts_js_1.postedAmountRules)(items, 'x:entity.unrelated').filter((rule) => rule.relationId === null), []);
    // A binding in a shape the compiler does not emit is refused, never
    // silently skipped.
    strict_1.default.throws(() => (0, posted_amounts_js_1.postedAmountRules)([{ openItem: { entityId: open_item_fixture_js_1.NOTE, states: { draft: 'x' } } }], open_item_fixture_js_1.NOTE));
});
function compiledCatalog(fixture) {
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(fixture.authored, fixture.bindings);
    strict_1.default.ok(compiled.status === 'compiled');
    return (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog));
}
function firstPartyCatalog() {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    return (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((0, helpers_js_1.projectionPayload)(application.compiled, index_js_1.PROJECTION_FAMILY_IDS.operationCatalog));
}
// ------------------------------------ S1 (review): a read is keyed by link
const multi = (() => {
    const result = bind((0, universal_calculations_2_fixture_js_1.multiLinkAuthored)());
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    return result.binding;
})();
const chainOf = (entity, values) => (0, line_totals_js_1.evaluateDerivedChain)([...multi.derived.get(entity)], values).values;
(0, node_test_1.default)('S1: two links to one record type each read their own record (Client and Ship to)', () => {
    const values = chainOf(universal_calculations_2_fixture_js_1.CONTRACT, {
        [(0, universal_calculations_2_fixture_js_1.h)('revenue')]: '100',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.CLIENT_LINK, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))]: '10',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.SHIP_TO, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))]: '25',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.CLIENT_LINK, (0, universal_calculations_2_fixture_js_1.c)('rebate_rate'))]: '0.01',
    });
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.h)('linked_discount')], '10', "a formula read another link's record");
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.h)('ship_discount')], '25', "a formula read another link's record");
});
(0, node_test_1.default)("S1: a line's link to its header's own type reads that record, not its header", () => {
    const values = chainOf(universal_calculations_2_fixture_js_1.JOB_LINES, {
        [(0, universal_calculations_2_fixture_js_1.jl)('hours')]: '2',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.JOB_PARENT, (0, universal_calculations_2_fixture_js_1.j)('rate'))]: '40',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.ORIGINAL, (0, universal_calculations_2_fixture_js_1.j)('rate'))]: '55',
    });
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.jl)('header_rate')], '40', "a formula read another link's record");
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.jl)('original_rate')], '55', "a formula read another link's record");
});
(0, node_test_1.default)("S1: a record's link to its own type reads the linked record, never the record's own field", () => {
    const values = chainOf(universal_calculations_2_fixture_js_1.CLIENT, {
        [(0, universal_calculations_2_fixture_js_1.c)('discount_percent')]: '10',
        [(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.PARENT_CLIENT, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))]: '30',
    });
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.c)('parent_discount')], '30', 'a self-link read the record’s own field');
    strict_1.default.equal(values[(0, universal_calculations_2_fixture_js_1.c)('own_share')], '0.1', 'a self-link read overwrote the record’s own field');
    // Editing the record's own field is not a change of the linked read, and
    // a linked read's change is not a change of the record's own field.
    const [parent, own] = [(0, universal_calculations_2_fixture_js_1.c)('parent_discount'), (0, universal_calculations_2_fixture_js_1.c)('own_share')].map((fieldId) => multi.derived.get(universal_calculations_2_fixture_js_1.CLIENT).find((entry) => entry.fieldId === fieldId));
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(parent, new Set([(0, universal_calculations_2_fixture_js_1.c)('discount_percent')])), false, 'an own-field edit marked the linked read changed');
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(own, new Set([(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.PARENT_CLIENT, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))])), false, 'an own-field edit marked the linked read changed');
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(parent, new Set([(0, line_totals_js_1.pathOperandKey)(universal_calculations_2_fixture_js_1.PARENT_CLIENT, (0, universal_calculations_2_fixture_js_1.c)('discount_percent'))])), true);
});
(0, node_test_1.default)('S1: the editor samples two links to one record type in two boxes, each read by its own term', () => {
    const picker = [
        ...universal_calculations_2_fixture_js_1.HEADER_PICKER_2,
        {
            label: 'Discount percent',
            fieldId: (0, universal_calculations_2_fixture_js_1.c)('discount_percent'),
            relationId: universal_calculations_2_fixture_js_1.SHIP_TO,
            link: 'Ship to',
        },
    ];
    const parsed = (0, index_js_3.parseFormula)('[Ship to].[Discount percent] - [Client].[Discount percent]', picker);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const keys = picker
        .filter((entry) => entry.link !== undefined)
        .map(index_js_3.formulaSampleKey);
    strict_1.default.equal(new Set(keys).size, keys.length, 'two links share a sample');
    const samples = Object.fromEntries(picker
        .filter((entry) => entry.link !== undefined)
        .map((entry) => [
        (0, index_js_3.formulaSampleKey)(entry),
        entry.relationId === universal_calculations_2_fixture_js_1.SHIP_TO ? '25' : '10',
    ]));
    strict_1.default.deepEqual((0, index_js_3.previewFormula)(parsed.term, { precision: 18, scale: 2 }, samples), { status: 'value', value: '15' }, 'the preview read one link for both');
});
(0, node_test_1.default)('L3: a formula never reads a link that already has a set-later operation (either order)', () => {
    const withSet = (0, universal_calculations_2_fixture_js_1.linkedAuthored)();
    const update = withSet.operations.find((operation) => operation.operationId ===
        `${universal_calculations_2_fixture_js_1.CONTRACT.replace(':entity.', ':operation.')}_update`);
    strict_1.default.ok(update, 'the contract update operation');
    const rest = { ...update };
    delete rest.precondition;
    withSet.operations.push({
        ...rest,
        operationId: `${universal_calculations_2_fixture_js_1.CONTRACT.replace(':entity.', ':operation.')}_set_client`,
        label: 'Change client',
        confirmation: 'humanRequired',
        effect: {
            entity: update.effect.entity,
            kind: 'setRelationEffect',
            relationId: universal_calculations_2_fixture_js_1.CLIENT_LINK,
            schemaVersion: update.effect.schemaVersion,
        },
    });
    const result = bind(withSet);
    strict_1.default.equal(result.status, 'refused', 'a formula read a link that can be changed after create');
    strict_1.default.match(result.message, /read through a link that can be changed after the record is created/u);
});
(0, node_test_1.default)('L4: a total named like a value the record already has is refused by name, never reused silently', () => {
    const picker = [
        ...universal_calculations_2_fixture_js_1.HEADER_PICKER_2,
        {
            label: 'Rental net',
            fieldId: (0, universal_calculations_fixture_js_1.l)('rental_net'),
            relationId: universal_calculations_fixture_js_1.PARENT,
            collection: 'Lines',
        },
        // An owner's own (perhaps filtered) total of that name.
        { label: 'Sum of Rental net (Lines)', fieldId: (0, universal_calculations_2_fixture_js_1.h)('x_total'), total: true },
    ];
    const parsed = (0, index_js_3.parseFormula)('sum([Lines].[Rental net]) * 2', picker);
    strict_1.default.equal(parsed.status, 'refused', 'a formula reused a total of the same name without checking it');
    strict_1.default.match(parsed.message, /already has a value named “Sum of Rental net \(Lines\)”/u);
});
(0, node_test_1.default)('B1: an absence default on a field read through more than one route is refused at bind, never applied to the other route', () => {
    const withDefault = (fieldIdForDefault) => {
        const authoredCopy = structuredClone((0, universal_calculations_2_fixture_js_1.multiLinkAuthored)());
        const declaration = authoredCopy.derivedDecimals.find((entry) => entry.fieldId === (0, universal_calculations_2_fixture_js_1.c)('parent_discount'));
        // [Discount percent] - [Parent client].[Discount percent]: one field ID,
        // two routes (the record's own field and the self-link).
        declaration.expression = {
            kind: 'arithmetic',
            operator: 'subtract',
            left: { kind: 'field', fieldId: (0, universal_calculations_2_fixture_js_1.c)('discount_percent') },
            right: declaration.expression,
        };
        declaration.absentAs = [{ fieldId: fieldIdForDefault, value: '0' }];
        return bind(authoredCopy);
    };
    const refused = withDefault((0, universal_calculations_2_fixture_js_1.c)('discount_percent'));
    strict_1.default.equal(refused.status, 'refused', 'an absence default declared for one route applied silently to another');
    strict_1.default.match(JSON.stringify(refused), /more than one link/u);
});
(0, node_test_1.default)('A4: no stored formula can sit on a document-posted record today, so the document-posting rule has no runtime case to run', () => {
    // The only document posting in any release is the first-party journal
    // (owner-built records declare open items, not document postings).
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const postings = base.operations.filter((op) => op.documentPosting !== undefined);
    strict_1.default.equal(postings.length, 1);
    const block = postings[0].documentPosting;
    const lineEntity = base.relations.find((relation) => relation.relationId === block.lines.relation).sourceEntity.targetId;
    // Neither its header nor its lines can be given a field, so no formula.
    for (const entity of [block.header.entity, lineEntity]) {
        const result = (0, index_js_3.applyCustomizationPatches)(base, [
            {
                kind: 'addField',
                entity,
                field: { label: 'Hours', type: 'decimal', scale: 2 },
            },
        ]);
        strict_1.default.equal(result.status, 'refused', `${entity} took a field: a stored formula on a posted document now needs its PostgreSQL case`);
    }
    // And the first-party release declares no stored formula of its own.
    strict_1.default.doesNotMatch(JSON.stringify((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')), /derivedFields/u);
});
(0, node_test_1.default)('ruling 3: a stored formula over a total of the lines binds, carries the total it reads, takes rung 128 and rounds exactly', () => {
    const withTotal = (0, universal_calculations_2_fixture_js_1.storedTotalAuthored)();
    strict_1.default.equal((0, header_reads_js_1.declaresStoredTotalReads)(withTotal), true);
    strict_1.default.equal((0, header_reads_js_1.declaresStoredTotalReads)((0, universal_calculations_2_fixture_js_1.multiLinkAuthored)()), false);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(withTotal).includes(header_reads_js_1.LINK_READ_OPERATION_READER));
    const result = bind(withTotal);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const field = result.binding.derived
        .get(universal_calculations_2_fixture_js_1.CONTRACT)
        .find((entry) => entry.fieldId === (0, universal_calculations_2_fixture_js_1.h)('lines_eighth'));
    strict_1.default.deepEqual(field.totals?.map((total) => [total.relationId, total.aggregandFieldId]), [[universal_calculations_fixture_js_1.PARENT, (0, universal_calculations_fixture_js_1.l)('rental_net')]], 'a stored formula over a total does not carry the total it reads');
    // 307.88 / 8 = 38.485: half even, exactly once.
    const totalId = field.totals[0].fieldId;
    strict_1.default.equal((0, line_totals_js_1.evaluateDerivedChain)([field], { [totalId]: '307.88' }).values[(0, universal_calculations_2_fixture_js_1.h)('lines_eighth')], '38.48');
    // Every save while a draft re-reads the total (the runtime marks it
    // changed); the formula reads it as an operand.
    strict_1.default.equal((0, line_totals_js_1.derivedOperandsChanged)(field, new Set([totalId])), true);
});
(0, node_test_1.default)('ruling 3: a line never reads, through its header, a value computed from its own lines', () => {
    const counted = (0, universal_calculations_fixture_js_1.applyCalculations)([
        {
            kind: 'addField',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            field: { label: 'Line count', type: 'decimal', scale: 0 },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'total',
                label: 'Count of Lines',
                relationId: universal_calculations_fixture_js_1.PARENT,
                operator: 'count',
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'derived',
                fieldId: (0, universal_calculations_2_fixture_js_1.h)('line_count'),
                expression: { kind: 'value', label: 'Count of Lines' },
            },
        },
    ], (0, universal_calculations_2_fixture_js_1.storedTotalAuthored)());
    strict_1.default.ok(counted.status === 'applied', JSON.stringify(counted));
    const base = counted.authored;
    strict_1.default.equal(bind(base).status, 'bound');
    const lineRead = structuredClone(base);
    const target = lineRead.derivedDecimals.find((entry) => typeof entry.entityId === 'string' &&
        entry.entityId.endsWith('custom_rental_contract_lines') &&
        JSON.stringify(entry.expression).includes('"path"'));
    strict_1.default.ok(target, 'the fixture has a line reading its header');
    target.expression = {
        kind: 'path',
        relationIds: [universal_calculations_fixture_js_1.PARENT],
        fieldId: (0, universal_calculations_2_fixture_js_1.h)('line_count'),
    };
    const refused = bind(lineRead);
    strict_1.default.equal(refused.status, 'refused', 'a line read a header value computed from its own lines');
    strict_1.default.match(JSON.stringify(refused), /computed from its own lines/u);
});
// ------------------------------- fix round 3: a stored total never goes stale
// (re-review of a2fb4b2e8, section 1 and 2b; orchestrator ruling 1 of this
// round). Each shape either refreshes the stored total in the same write or
// is refused here by name.
const normalizedStoredTotal = () => structuredClone((0, index_js_2.normalizeApplicationPackage)((0, universal_calculations_2_fixture_js_1.storedTotalAuthored)()));
const refusalOf = (revision) => JSON.stringify((0, line_totals_js_1.bindLineTotals)(revision));
(0, node_test_1.default)('fix round 3 (1b): a stored total over the source lines of a progress measure is refused by name', () => {
    const revision = normalizedStoredTotal();
    strict_1.default.equal((0, line_totals_js_1.bindLineTotals)(revision).status, 'bound');
    revision.progressMeasures = [
        {
            id: `${open_item_fixture_js_1.NS}:measure.rental_lines_billed`,
            sourceLineType: `${open_item_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
            sourceParentRelation: universal_calculations_fixture_js_1.PARENT,
            unitField: (0, universal_calculations_fixture_js_1.l)('item'),
            cap: { kind: 'storedField', fieldId: (0, universal_calculations_fixture_js_1.l)('minimum_days') },
        },
    ];
    strict_1.default.match(refusalOf(revision), /cannot read a total of lines a progress measure counts/u, 'a stored total over progress source lines, written after the refresh, was admitted');
});
(0, node_test_1.default)('fix round 3 (1c): a line never reads a header value derived, through any chain, from a total of its lines', () => {
    const chained = (0, universal_calculations_fixture_js_1.applyCalculations)([
        {
            kind: 'addField',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            field: { label: 'Line count', type: 'decimal', scale: 0 },
        },
        {
            kind: 'addField',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            field: { label: 'Double count', type: 'decimal', scale: 0 },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'total',
                label: 'Count of Lines',
                relationId: universal_calculations_fixture_js_1.PARENT,
                operator: 'count',
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'derived',
                fieldId: (0, universal_calculations_2_fixture_js_1.h)('line_count'),
                expression: { kind: 'value', label: 'Count of Lines' },
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: universal_calculations_2_fixture_js_1.CONTRACT,
            value: {
                kind: 'derived',
                fieldId: (0, universal_calculations_2_fixture_js_1.h)('double_count'),
                expression: (0, index_js_3.parseFormula)('[Line count] * 2', [
                    { label: 'Line count', fieldId: (0, universal_calculations_2_fixture_js_1.h)('line_count') },
                ]).term,
            },
        },
    ], (0, universal_calculations_2_fixture_js_1.storedTotalAuthored)());
    strict_1.default.ok(chained.status === 'applied', JSON.stringify(chained));
    const base = chained.authored;
    strict_1.default.equal(bind(base).status, 'bound');
    const lineRead = structuredClone(base);
    const target = lineRead.derivedDecimals.find((entry) => typeof entry.entityId === 'string' &&
        entry.entityId.endsWith('custom_rental_contract_lines') &&
        JSON.stringify(entry.expression).includes('"path"'));
    strict_1.default.ok(target, 'the fixture has a line reading its header');
    target.expression = {
        kind: 'path',
        relationIds: [universal_calculations_fixture_js_1.PARENT],
        fieldId: (0, universal_calculations_2_fixture_js_1.h)('double_count'),
    };
    const refused = bind(lineRead);
    strict_1.default.equal(refused.status, 'refused', 'a line read a header value derived from a total of its own lines');
    strict_1.default.match(JSON.stringify(refused), /computed from its own lines/u);
});
(0, node_test_1.default)("fix round 3 (1d): a stored total over a line value computed from a total of the line's own lines is refused", () => {
    // Customize refuses a line table on a line table, so the shape is built
    // as a package may state it: job lines as lines of a rental line, the
    // rental line storing their count, the contract storing the highest one.
    const revision = normalizedStoredTotal();
    const parent = revision.relations.find((relation) => relation.relationId === universal_calculations_fixture_js_1.PARENT);
    const subLines = `${open_item_fixture_js_1.NS}:relation.custom_job_lines_rental_line`;
    revision.relations.push({
        ...parent,
        relationId: subLines,
        required: false,
        sourceEntity: { ...parent.sourceEntity, targetId: universal_calculations_2_fixture_js_1.JOB_LINES },
        targetEntity: {
            ...parent.targetEntity,
            targetId: `${open_item_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
        },
    });
    const count = `${open_item_fixture_js_1.NS}:field.custom_rental_contract_lines_count_of_job_lines`;
    revision.rollups.push({
        schemaVersion: 'v6',
        fieldId: count,
        entityId: `${open_item_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
        label: 'Count of Job lines',
        relationId: subLines,
        operator: 'count',
        maximumLines: 1000,
        materialize: 'onRead',
    });
    revision.derivedDecimals.push({
        schemaVersion: 'v6',
        fieldId: (0, universal_calculations_fixture_js_1.l)('days'),
        entityId: `${open_item_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
        expression: { kind: 'field', fieldId: count },
        rounding: 'halfAwayFromZero',
    });
    const asRevision = revision;
    strict_1.default.equal((0, line_totals_js_1.bindLineTotals)(asRevision).status, 'bound', refusalOf(asRevision));
    const highest = `${open_item_fixture_js_1.NS}:field.custom_rental_contract_highest_days_lines`;
    revision.rollups.push({
        schemaVersion: 'v6',
        fieldId: highest,
        entityId: universal_calculations_2_fixture_js_1.CONTRACT,
        label: 'Highest Days (Lines)',
        relationId: universal_calculations_fixture_js_1.PARENT,
        operator: 'max',
        aggregandFieldId: (0, universal_calculations_fixture_js_1.l)('days'),
        maximumLines: 1000,
        materialize: 'onRead',
    });
    revision.derivedDecimals.push({
        schemaVersion: 'v6',
        fieldId: (0, universal_calculations_2_fixture_js_1.h)('hours'),
        entityId: universal_calculations_2_fixture_js_1.CONTRACT,
        expression: { kind: 'field', fieldId: highest },
        rounding: 'halfAwayFromZero',
    });
    strict_1.default.match(refusalOf(asRevision), /cannot total a value its lines compute from a total of their own lines/u, "a stored total over a line value computed from the line's own lines was admitted; the line's refresh never refreshes its header");
});
(0, node_test_1.default)('fix round 3 (2b): a stored total on a record with no edit action is refused by name', () => {
    const revision = normalizedStoredTotal();
    const operations = revision.operations;
    revision.operations =
        operations.filter((operation) => operation.operationId !==
            `${open_item_fixture_js_1.NS}:operation.custom_rental_contract_update`);
    strict_1.default.match(refusalOf(revision), /reads a total of its lines needs an edit action/u, 'a stored total that no line write can refresh was admitted');
});
for (const [arm, change] of [
    [
        'the server',
        (revision) => {
            revision.openItemApplications = [
                { entityId: `${open_item_fixture_js_1.NS}:entity.custom_rental_contract_lines` },
            ];
            // The line's header read answers first otherwise (G16 amendment 3).
            const share = revision.derivedDecimals.find((entry) => entry.fieldId === (0, universal_calculations_fixture_js_1.l)('discount_share'));
            share.expression = { kind: 'field', fieldId: (0, universal_calculations_fixture_js_1.l)('discount') };
        },
    ],
    [
        'a line fill',
        (revision) => {
            revision.lineFills = [{ targetLines: universal_calculations_fixture_js_1.PARENT }];
        },
    ],
    [
        'a record template',
        (revision) => {
            revision.surfaces.push({
                recordTemplateBinding: { body: { parentRelationId: universal_calculations_fixture_js_1.PARENT } },
            });
        },
    ],
    [
        'a generation',
        (revision) => {
            revision.documentGenerations = [
                { target: { kind: 'invoice', lines: { toRelationId: universal_calculations_fixture_js_1.PARENT } } },
            ];
        },
    ],
])
    (0, node_test_1.default)(`fix round 3 (section 3): a stored total over lines ${arm} writes is refused (deny by default)`, () => {
        const revision = normalizedStoredTotal();
        change(revision);
        strict_1.default.match(refusalOf(revision), /cannot read a total of lines the server, a line fill, a record template or a generation writes/u, `a stored total over lines ${arm} writes, never refreshed, was admitted`);
    });
