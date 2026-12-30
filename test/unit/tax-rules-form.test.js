"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SALES-TAX-T4A: the ready form that lets a company's rules name the tax code
 * of each invoice line, the change it drafts, and every sentence a person
 * reads. No rate, place, kind or rule is in any of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_tax_rules_form_js_1 = require("../../apps/web/src/customize-tax-rules-form.js");
const tax_settings_js_1 = require("../../apps/web/src/tax-settings.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const posted_amounts_js_1 = require("../../packages/canonical-model/src/posted-amounts.js");
const record_import_js_1 = require("../../packages/canonical-model/src/record-import.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const tax_answer_words_js_1 = require("../../packages/canonical-model/src/tax-answer-words.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_fill_js_1 = require("../../packages/customization/src/line-fill.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const supplied_line_words_js_1 = require("../../packages/postgres-provider/src/supplied-line-words.js");
const v4_definition_js_1 = require("../compiler/v4-definition.js");
const ns = 'northstar.app:';
const BILL = ns + 'entity.custom_customer_bill';
const ORDER = ns + 'entity.custom_dispatch_orders';
const ENTRY = ns + 'entity.custom_dispatch_orders_entries';
const change = (authored, asked) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(asked);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 600));
    return (0, index_js_2.applyCustomizationPatches)(authored, [(0, index_js_2.preparePatchForRecording)(parsed.patch)], undefined, true);
};
const apply = (authored, asked) => {
    const result = change(authored, asked);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
};
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const sold = apply(shipped, (0, index_js_2.draftLinkedDocument)(shipped, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    reference: { label: 'Goods', target: ns + 'entity.item' },
    headerReference: { label: 'Buyer', target: ns + 'entity.party' },
    columns: [{ label: 'Gross', format: 'money' }],
    invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
}));
const credited = apply(sold, (0, index_js_2.draftSettlement)(sold, 'Bill credit', {
    target: BILL,
    applicationLabel: 'Use bill credit',
    prefix: 'CN',
    creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
}));
const taxed = apply(credited, (0, index_js_2.draftSalesTax)((0, index_js_2.salesTaxTargets)(credited), { invoice: BILL }));
const placed = apply(taxed, {
    kind: 'addField',
    entity: ORDER,
    field: { label: 'Delivered at', type: 'text' },
});
const DELIVERED = ns + 'field.custom_dispatch_orders_delivered_at';
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const approver = (from, to) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: normalized(from),
    to: normalized(to),
    storage: [],
}).text;
(0, node_test_1.default)('only a taxed invoice is offered, with the text fields of what is billed on it', () => {
    strict_1.default.deepEqual((0, index_js_2.taxRulesTargets)(shipped), [], 'a company without the part');
    strict_1.default.equal((0, customize_tax_rules_form_js_1.taxRulesForms)((0, index_js_2.taxRulesTargets)(shipped)), '');
    strict_1.default.deepEqual((0, index_js_2.taxRulesTargets)(credited), [], 'an invoice without tax');
    const [target, ...more] = (0, index_js_2.taxRulesTargets)(placed);
    strict_1.default.deepEqual(more, [], 'a credit gives back what its invoice bore');
    strict_1.default.equal(target.invoice, BILL);
    strict_1.default.ok(target.places.some(({ entity, fields }) => entity === ORDER && fields.some(({ id }) => id === DELIVERED)));
    strict_1.default.equal(target.makers.length, 1);
});
(0, node_test_1.default)('the form sends the place and the kinds, and the change turns the rules on', () => {
    const targets = (0, index_js_2.taxRulesTargets)(placed);
    const { maker } = targets[0].makers[0];
    const html = (0, customize_tax_rules_form_js_1.taxRulesForms)(targets);
    strict_1.default.match(html, /Tax rules on Customer bill/u);
    const choice = (0, customize_tax_rules_form_js_1.taxRulesSubmission)({
        taxInvoice: BILL,
        [`taxPlace:${ORDER}`]: DELIVERED,
        taxMaker0: maker,
        taxKind0: ' Goods ',
    });
    const asked = (0, index_js_2.draftTaxRules)(targets, choice);
    const ruled = apply(placed, asked);
    const [tax] = ruled.documentTaxes.filter((t) => t.rules);
    strict_1.default.deepEqual(tax.rules, {
        lineKindFieldId: ns + 'field.custom_customer_bill_lines_kind_of_line',
        lineReasonFieldId: ns + 'field.custom_customer_bill_lines_reason_for_another_tax_code',
        placeFieldId: ns + 'field.custom_customer_bill_place',
        sources: [{ entityId: ORDER, fieldId: DELIVERED }],
    });
    strict_1.default.match(JSON.stringify(ruled.documentGenerations), /"kind":"Goods"/u);
    const text = approver(placed, ruled);
    strict_1.default.match(text, /takes its tax code from the company's own tax rules, by its kind in “Kind of line” and its place: “Delivered at” of the “Dispatch orders” it was drafted from, else “Place” of the document\. .*nothing is guessed/u);
    strict_1.default.match(text, /drafts its lines on “Customer bill” as “Goods”, and the company's tax rules name the code\./u);
    const said = (0, index_js_2.taxRulesSentences)(targets[0], choice).join(' ');
    strict_1.default.match(said, /“Delivered at” of Dispatch orders, else “Place” on the invoice/u);
    strict_1.default.deepEqual((0, index_js_2.taxRulesTargets)(ruled), [], 'nothing is left to ask');
    strict_1.default.deepEqual((0, index_js_2.salesTaxTargets)(ruled), [], 'no code is asked beside a rule');
    const again = change(ruled, asked);
    strict_1.default.ok(again.status === 'refused');
    strict_1.default.match(again.message, /already works with tax rules/u);
});
(0, node_test_1.default)('a kind takes the place of a fixed code, and whoever approves reads which', () => {
    const [sales] = (0, index_js_2.salesTaxTargets)(placed);
    const { maker } = sales.makers[0];
    const fixed = apply(placed, (0, index_js_2.draftSalesTax)([sales], { invoice: BILL, codes: { [maker]: 'X1' } }));
    const targets = (0, index_js_2.taxRulesTargets)(fixed);
    strict_1.default.equal(targets[0].makers[0].code, 'X1');
    strict_1.default.match((0, customize_tax_rules_form_js_1.taxRulesForms)(targets), /now always X1/u);
    const ruled = apply(fixed, (0, index_js_2.draftTaxRules)(targets, { invoice: BILL, kinds: { [maker]: 'Goods' } }));
    strict_1.default.match(approver(fixed, ruled), /as “Goods”, and the company's tax rules name the code, instead of always X1\./u);
});
(0, node_test_1.default)('kinds can be named later, and what is not on the list is refused in words', () => {
    const targets = (0, index_js_2.taxRulesTargets)(placed);
    const { maker } = targets[0].makers[0];
    const ruled = apply(placed, (0, index_js_2.draftTaxRules)(targets, { invoice: BILL }));
    const later = (0, index_js_2.taxRulesTargets)(ruled);
    strict_1.default.equal(later[0].on, true);
    strict_1.default.match((0, customize_tax_rules_form_js_1.taxRulesForms)(later), /Kinds of line on Customer bill/u);
    strict_1.default.throws(() => (0, index_js_2.draftTaxRules)(later, { invoice: BILL }), /Type the kind of line/u);
    strict_1.default.match(JSON.stringify(apply(ruled, (0, index_js_2.draftTaxRules)(later, { invoice: BILL, kinds: { [maker]: 'Goods' } })).documentGenerations), /"kind":"Goods"/u);
    strict_1.default.throws(() => (0, index_js_2.draftTaxRules)(targets, { invoice: BILL, places: { [ORDER]: 'nothing' } }), /Choose a text field of Dispatch orders/u);
    const lineCodes = [{ maker, kind: 'Goods' }];
    const declared = {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: BILL,
    };
    const early = change(placed, { ...declared, lineCodes });
    strict_1.default.ok(early.status === 'refused');
    strict_1.default.match(early.message, /does not work with tax rules/u);
    const both = change(placed, {
        ...declared,
        rules: { places: [] },
        lineCodes: [{ maker, kind: 'Goods', code: 'X1' }],
    });
    strict_1.default.ok(both.status === 'refused');
    strict_1.default.match(both.message, /either a tax code or a kind of line/u);
    const wrong = change(placed, {
        ...declared,
        rules: { places: [{ entity: ENTRY, field: DELIVERED }] },
    });
    strict_1.default.ok(wrong.status === 'refused');
    const credit = change(placed, {
        ...declared,
        entity: ns + 'entity.custom_bill_credit',
        rules: { places: [] },
    });
    strict_1.default.notEqual(credit.status, 'applied', 'a credit takes no rules');
});
(0, node_test_1.default)('the design is refused where a default would answer for a person', () => {
    const ruled = apply(placed, (0, index_js_2.draftTaxRules)((0, index_js_2.taxRulesTargets)(placed), { invoice: BILL }));
    strict_1.default.equal((0, open_item_js_1.bindOpenItems)(normalized(ruled)).status, 'bound');
    const spoiled = structuredClone(ruled);
    Object.assign(spoiled.fields.find((f) => String(f.fieldId).endsWith('_reason_for_another_tax_code')), {
        defaultSemantics: 'declaredDefault',
        defaultValue: { kind: 'textValue', schemaVersion: 'v6', value: 'Agreed' },
    });
    const bound = (0, open_item_js_1.bindOpenItems)(normalized(spoiled));
    strict_1.default.equal(bound.status === 'refused' && bound.message, 'The reason for another tax code has no default.', 'a default gives the reason for a person');
});
(0, node_test_1.default)('every problem of a line is a sentence with a way on, and every reason too', () => {
    const answer = (over) => ({
        lineId: 'a',
        number: '2',
        kind: 'Rent',
        place: 'Place 1',
        code: null,
        ruleFrom: '2026-02-01',
        ruleCode: 'X2',
        reason: null,
        ...over,
    });
    const say = (over, name = null) => (0, tax_answer_words_js_1.taxAnswerRefusal)([{ name, number: '2', answer: answer(over) }]);
    strict_1.default.equal(say({ code: 'X2' }), null);
    strict_1.default.equal(say({ problem: 'differs', named: 'X1' }, 'Hire'), '“Hire”: its tax code is X1, but the rule for “Rent” in Place 1 from 2026-02-01 says X2. Type X2, or keep X1 and type the reason. Nothing was issued.');
    for (const problem of [
        'date',
        'kind',
        'place',
        'places',
        'placeUnknown',
        'rule',
        'changed',
        'differs',
    ]) {
        const said = say({ problem, named: 'X1' });
        strict_1.default.match(said, /^Line 2: .+\. Nothing was issued\.$/u, problem);
        strict_1.default.doesNotMatch(said, /undefined|null|tax\.[a-z]/u, problem);
    }
    const many = (0, tax_answer_words_js_1.taxAnswerRefusal)(Array.from({ length: 7 }, (_, k) => ({
        name: null,
        number: String(k + 1),
        answer: answer({ problem: 'kind' }),
    })));
    strict_1.default.match(many, /2 more lines have no answer either\. Nothing/u);
    strict_1.default.deepEqual((0, tax_answer_words_js_1.taxReasonRows)({
        issued: true,
        lines: [
            { ...answer({ code: 'X1', reason: 'Agreed' }), taxes: [] },
            {
                ...answer({ code: 'X2', number: '1' }),
                taxes: [{ name: 'Tax A', rate: '10' }],
            },
        ],
    }), [
        ['Line 1, Rent', 'X2', 'Tax A 10 %. Rent, Place 1, rule from 2026-02-01'],
        [
            'Line 2, Rent',
            'X1',
            'No tax. Chosen by a person: Agreed. The rule says X2.',
        ],
    ]);
});
(0, node_test_1.default)('a rule typed on the Sales tax page, and what is shown before the yes', () => {
    const rule = (version, effectiveFrom, code, over = {}) => ({
        ruleId: String(version),
        version,
        kind: 'Rent',
        placeId: 'p1',
        effectiveFrom,
        until: null,
        counts: true,
        code,
        enteredAt: '2026-01-01T00:00:00Z',
        enteredBy: 'somebody',
        ...over,
    });
    const settings = {
        companyId: 'company',
        places: [
            { placeId: 'p1', label: 'Place 1' },
            { placeId: 'p2', label: 'Place 2' },
        ],
        taxes: [],
        codes: ['X1', 'X2', 'OLD'].map((code) => ({
            codeId: code,
            code,
            label: `Code ${code}`,
            active: code !== 'OLD',
            versions: [],
        })),
        numbers: [],
        rules: [
            rule(4, '2026-07-01', null),
            rule(3, '2026-06-01', 'X1', { placeId: 'p2' }),
            rule(2, '2026-06-01', 'X1', { kind: 'Fee' }),
            rule(1, '2026-01-01', 'X1', { until: '2026-07-01' }),
        ],
        history: [],
        accounts: [],
    };
    const typed = {
        kind: ' rent ',
        place: 'p1',
        answer: 'X2',
        from: '2026-02-01',
    };
    const { action, body } = (0, tax_settings_js_1.taxProposal)(settings, 'rule', typed);
    strict_1.default.equal(action, 'putRule');
    strict_1.default.deepEqual(body, {
        companyId: 'company',
        kind: 'rent',
        placeId: 'p1',
        effectiveFrom: '2026-02-01',
        code: 'X2',
    });
    const shown = (0, tax_settings_js_1.reviewShown)(settings, {
        reviewId: 'r',
        digest: 'd',
        action,
        proposal: body,
    });
    strict_1.default.deepEqual(shown.rows, [
        ['Tax code on 2026-02-01', 'X1, since 2026-01-01', 'X2 (Code X2)'],
    ]);
    strict_1.default.deepEqual(shown.outOfUse, ['The rule entered for 2026-07-01: no answer: the invoice waits'], 'a planned rule goes out of use unseen');
    strict_1.default.deepEqual((0, tax_settings_js_1.taxProposal)(settings, 'rule', { ...typed, answer: 'none' }).body.code, null);
    for (const [over, sentence] of [
        [{ kind: ' ' }, /Type the kind of line/u],
        [{ place: 'p9' }, /Choose the place/u],
        [{ answer: '' }, /Choose the tax code/u],
        [{ answer: 'OLD' }, /Choose the tax code/u],
        [{ from: '2026-02-30' }, /the first day of this rule as a full date/u],
    ])
        strict_1.default.throws(() => (0, tax_settings_js_1.taxProposal)(settings, 'rule', { ...typed, ...over }), sentence);
});
const LINES = 'field.custom_customer_bill_lines_';
const REASON = ns + LINES + 'reason_for_another_tax_code';
const KIND = ns + LINES + 'kind_of_line';
const CODE = ns + LINES + 'tax_code';
const ruledDesign = () => apply(placed, (0, index_js_2.draftTaxRules)((0, index_js_2.taxRulesTargets)(placed), {
    invoice: BILL,
    places: { [ORDER]: DELIVERED },
}));
(0, node_test_1.default)('no fill, copy or step writes a reason, and none sets the place that decides the tax', () => {
    const ruled = ruledDesign();
    const fill = (0, line_fill_js_1.lineFillGuarded)(ruled);
    strict_1.default.ok(fill.unwritable(REASON), 'a fill may write the reason in the name of a person');
    strict_1.default.ok(fill.unwritable(ns + 'field.custom_customer_bill_place'), 'a fill may set the place that decides the tax');
    strict_1.default.ok(!fill.unwritable(KIND), 'a kind may be filled');
    const model = normalized(ruled);
    const [orderText] = ruled.fields
        .filter((f) => f.entity.targetId === ORDER &&
        f.fieldType.kind === 'textFieldType')
        .map((f) => String(f.fieldId));
    const copied = (to) => (0, document_generation_js_1.documentGenerationCopyProblem)(model, { from: orderText, to }, { entityId: ORDER, label: 'Orders' }, { entityId: BILL + '_lines', label: 'Lines' }, new Set());
    strict_1.default.match(copied(REASON) ?? '', /typed by a person, never copied/u, 'a button may copy a reason');
    strict_1.default.doesNotMatch(copied(KIND) ?? '', /typed by a person/u);
    const settable = (from) => (0, linked_step_js_1.settableFields)(from, ORDER).map(({ fieldId }) => fieldId);
    strict_1.default.ok(settable(placed).includes(DELIVERED));
    strict_1.default.ok(!settable(ruled).includes(DELIVERED), 'an automatic step may change the place that decides the tax');
});
(0, node_test_1.default)('a code and its reason stay when a button drafts the line again, or are named', () => {
    const issue = {
        item: {},
        tax: {
            lineTaxCodeFieldId: CODE,
            rules: { lineKindFieldId: KIND, lineReasonFieldId: REASON },
        },
    };
    const line = (over) => ({
        lineId: 'new',
        cents: '110000',
        taxKind: 'Rent',
        replaces: { lineId: 'old' },
        ...over,
    });
    const keep = (stored, lines = [line({})], typedOver = []) => {
        const cells = {
            [CODE]: stored.code,
            [REASON]: stored.reason,
            [KIND]: stored.kind,
        };
        const { lines: kept, dropped } = (0, open_item_capability_executor_js_1.keepTaxChoices)({ issue, lines }, ['old'], (_, fieldId) => cells[fieldId] ?? null, () => typedOver);
        return [
            kept[0] &&
                Object.fromEntries((0, open_item_capability_executor_js_1.suppliedLineCells)(issue, kept[0]).map(({ fieldId, value }) => [
                    fieldId.split(LINES)[1],
                    value,
                ])),
            dropped,
        ];
    };
    const agreed = { code: 'X2', reason: 'Agreed in writing' };
    strict_1.default.deepEqual(keep({ ...agreed, kind: 'rent' }), [
        {
            tax_code: 'X2',
            kind_of_line: 'Rent',
            reason_for_another_tax_code: 'Agreed in writing',
        },
        [],
    ], 'a chosen code was lost when the line was drafted again');
    // A charge that names a fixed code, and no kind: the kind was typed too.
    strict_1.default.deepEqual(keep({ ...agreed, kind: 'Rent' }, [
        line({ taxKind: undefined, taxCode: 'X1' }),
    ]), [
        {
            tax_code: 'X2',
            kind_of_line: 'Rent',
            reason_for_another_tax_code: 'Agreed in writing',
        },
        [],
    ]);
    // Nothing of a person's: the button's own code, or none.
    strict_1.default.deepEqual(keep({ code: 'X9', kind: 'Rent' }, [
        line({ taxKind: undefined, taxCode: 'X1' }),
    ])[0], {
        tax_code: 'X1',
        kind_of_line: null,
        reason_for_another_tax_code: null,
    });
    // A person took the fixed code away and said why: it is not put back.
    strict_1.default.deepEqual(keep({ reason: 'Should be taxed', kind: 'Rent' }, [
        line({ taxKind: undefined, taxCode: 'X1' }),
    ])[0], {
        tax_code: null,
        kind_of_line: 'Rent',
        reason_for_another_tax_code: 'Should be taxed',
    }, 'a cleared code was put back');
    const anotherKind = keep({ ...agreed, kind: 'Fee' });
    strict_1.default.deepEqual(anotherKind[1], ['X2, Agreed in writing'], 'a chosen code was dropped without a word');
    strict_1.default.deepEqual(keep(agreed, [])[1], ['X2, Agreed in writing']);
    strict_1.default.deepEqual(keep({}, [])[1], []);
    const [note] = (0, supplied_line_words_js_1.droppedWordsNotes)({ ...supplied_line_words_js_1.NOTHING_DROPPED, codes: anotherKind[1] }, BILL);
    strict_1.default.match(note.text, /^The tax code that stood on a line was not kept, .*: “X2, Agreed in writing”\. .*before you issue/u);
});
(0, node_test_1.default)('a code that Issue would refuse is never shown as no tax', () => {
    const why = (unusable) => (0, tax_answer_words_js_1.taxReasonRows)({
        issued: false,
        lines: [
            {
                lineId: 'a',
                number: '1',
                kind: 'Rent',
                place: 'Place 1',
                code: 'X1',
                ruleFrom: '2026-01-01',
                ruleCode: 'X1',
                reason: null,
                taxes: [],
                unusable,
            },
        ],
    })[0][2];
    strict_1.default.match(why(null), /^No tax\. /u);
    strict_1.default.match(why('noRate'), /^This code has no rate yet on the day/u);
    strict_1.default.match(why('retired'), /^This code is no longer used/u);
    strict_1.default.match(why('unknown'), /^This code is not on the list/u);
});
(0, node_test_1.default)('an imported file never gives the reason for another tax code', () => {
    const at = 'northstar.modulefixture:';
    const model = (0, v4_definition_js_1.adoptedScopedModule)();
    const list = model.surfaces.find((one) => one.surfaceId === at + 'surface.master_list');
    const fields = ['number', 'name'].map((name) => ({
        fieldId: `${at}field.master_${name}`,
    }));
    const operationId = at + 'operation.master_create';
    const taken = (rules) => (0, record_import_js_1.releaseRecordImports)({
        ...(0, index_js_1.normalizeApplicationPackage)(structuredClone(model)),
        languageVersion: 'v6',
        surfaces: [
            {
                surfaceId: at + 'surface.master_import',
                archetype: 'task',
                module: list.module,
                dataSource: list.dataSource,
                recordImport: {
                    mode: 'create',
                    entityId: at + 'entity.master',
                    operationId,
                    fields,
                },
            },
        ],
        ...(rules && { documentTaxes: [{ rules }] }),
    }, [
        {
            operationId,
            inputContract: { writableFieldIds: fields.map((f) => f.fieldId) },
        },
    ]).size;
    strict_1.default.equal(taken(), 1);
    strict_1.default.throws(() => taken({ lineReasonFieldId: fields[1].fieldId }), /CANON_SCHEMA_INVALID|distinct writable scalar/u, 'an import may write a reason in the name of a person');
});
(0, node_test_1.default)('what decided the tax is frozen: on the invoice once issued, on an order by its own posted state', () => {
    const bound = (0, open_item_js_1.bindOpenItems)(normalized(ruledDesign()));
    strict_1.default.ok(bound.status === 'bound');
    const catalog = [...bound.binding.operations.values()].map((openItem) => ({
        openItem,
    }));
    const frozen = (0, posted_amounts_js_1.frozenValueIds)(catalog);
    for (const fieldId of [
        CODE,
        KIND,
        REASON,
        ns + 'field.custom_customer_bill_place',
        ns + LINES + 'line_number',
        DELIVERED,
    ])
        strict_1.default.ok(frozen.has(fieldId), `${fieldId} could change after the tax was worked out from it`);
    // An order that nothing posts stays open, whatever its invoice does.
    strict_1.default.deepEqual((0, posted_amounts_js_1.postedAmountRules)(catalog, ORDER), []);
    strict_1.default.equal((0, posted_amounts_js_1.postedAmountRules)(catalog, BILL).length, 1);
    const [own, ...more] = (0, posted_amounts_js_1.postedAmountRules)(catalog, ORDER, [
        {
            ruleId: 'rule',
            sourceTypeId: ORDER,
            stateFieldId: 'state',
            post: { toStateId: 'booked' },
        },
    ]);
    strict_1.default.deepEqual(more, []);
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(own, 'booked'), true);
    strict_1.default.equal((0, posted_amounts_js_1.isPostedState)(own, 'open'), false);
});
(0, node_test_1.default)('the code chosen for a charge goes on over the same time, and never from one of two', () => {
    const at = (from, to, componentId = 'rent') => ({
        lineId: `${componentId}-${String(from)}`,
        componentId,
        periodStart: `2026-05-${String(from).padStart(2, '0')}T10:00:00Z`,
        periodEnd: `2026-05-${String(to).padStart(2, '0')}T10:00:00Z`,
    });
    const old = [at(1, 17), at(17, 28), at(1, 17, 'fee')];
    const all = old.map(({ lineId }) => lineId);
    const from = (line, withdrawn = all) => (0, billing_generate_js_1.chargeGoesOnFrom)(line, withdrawn, old);
    strict_1.default.equal(from(at(1, 16)), 'rent-1', 'a day less is the same charge');
    strict_1.default.equal(from(at(1, 18), ['rent-1', 'fee-1']), 'rent-1');
    strict_1.default.equal(from(at(1, 18)), undefined, 'one of two codes was chosen');
    strict_1.default.equal(from(at(28, 30)), undefined, 'time that follows is new');
    strict_1.default.equal(from(at(1, 16), ['fee-1']), undefined);
});
