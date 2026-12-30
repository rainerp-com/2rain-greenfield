"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-RULES-REDO-1: pricing rules on a priced line (line-pricing.ts),
 * declared through the existing Customize member `addDerivedValue`, so the
 * scripted drafter and the manual Customize path record the same change. The
 * pure rules, the binder's refusals, the pinned contract, its reader rung and
 * the approver's preview. The posting reconciliation is in
 * test/postgres/line-pricing-posting.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const line_pricing_js_1 = require("../../packages/canonical-model/src/line-pricing.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_pricing_fixture_js_1 = require("../helpers/line-pricing-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const exact = (text) => {
    const [whole = '', fraction = ''] = text.replace('-', '').split('.');
    const sign = text.startsWith('-') ? '-' : '';
    return {
        coefficient: BigInt(`${sign}${whole}${fraction}`),
        scale: fraction.length,
    };
};
const LINES = (0, line_pricing_fixture_js_1.entity)('priced_bill_lines');
const line = (name) => (0, line_pricing_fixture_js_1.field)(`priced_bill_lines_${name}`);
const RULES = {
    noChargeFieldId: line('no_charge'),
    percentOffFieldId: line('percent_off'),
    amountOffFieldId: line('amount_off'),
};
(0, node_test_1.default)('half to even, once, at the target scale', () => {
    const cases = [
        ['0.125', 2, 12n],
        ['0.135', 2, 14n],
        ['0.1251', 2, 13n],
        ['5.125', 2, 512n],
        ['5.135', 2, 514n],
        ['-0.125', 2, -12n],
        ['-0.135', 2, -14n],
        ['2.5', 0, 2n],
        ['3.5', 0, 4n],
        ['1.2', 2, 120n],
    ];
    for (const [text, scale, expected] of cases)
        strict_1.default.equal((0, line_pricing_js_1.roundHalfEven)(exact(text), scale), expected, text);
});
(0, node_test_1.default)('the rules: no charge first, then percent, then amount off, from the exact gross', () => {
    const price = (gross, inputs) => {
        const outcome = (0, line_pricing_js_1.priceLine)(gross === null ? null : exact(gross), RULES, (id) => {
            const value = inputs[id];
            return typeof value === 'string' ? exact(value) : null;
        }, (id) => inputs[id] === true, 2);
        return outcome.kind === 'value' ? outcome.coefficient : null;
    };
    const p = RULES.percentOffFieldId;
    const a = RULES.amountOffFieldId;
    const n = RULES.noChargeFieldId;
    strict_1.default.equal(price('59.97', { [p]: '12.5' }), 5247n);
    strict_1.default.equal(price('80.00', { [a]: '5.5' }), 7450n);
    strict_1.default.equal(price('10.25', { [p]: '50' }), 512n, 'half to even');
    strict_1.default.equal(price('10.00', { [p]: '10', [a]: '0.25' }), 875n);
    // The gross is never rounded first: 0.125 is one tie, rounded once.
    strict_1.default.equal(price('0.125', {}), 12n);
    strict_1.default.equal(price('0.12345', { [p]: '0' }), 12n);
    // No charge wins over everything, and over a blank gross.
    strict_1.default.equal(price('100', { [n]: true, [p]: '10' }), 0n);
    strict_1.default.equal(price(null, { [n]: true }), 0n);
    strict_1.default.equal(price('100', { [n]: false }), 10000n);
    // Blank rule fields apply no discount.
    strict_1.default.equal(price('19.99', { [p]: null, [a]: null }), 1999n);
    strict_1.default.equal(price('19.99', { [p]: '100' }), 0n);
    strict_1.default.equal(price('5', { [a]: '5' }), 0n);
    // Never clamped, never guessed: these price nothing (refused on save).
    strict_1.default.equal(price(null, { [p]: '10' }), null);
    strict_1.default.equal(price('10', { [p]: '100.01' }), null);
    strict_1.default.equal(price('10', { [p]: '-1' }), null);
    strict_1.default.equal(price('10', { [a]: '-0.01' }), null);
    strict_1.default.equal(price('10', { [a]: '10.01' }), null);
    strict_1.default.equal(price('10', { [p]: '50', [a]: '5.01' }), null);
    // Fix lane: a credit line keeps its sign; the discounts reduce its size
    // and the rounding is symmetric.
    strict_1.default.equal(price('-10', {}), -1000n);
    strict_1.default.equal(price('-10', { [p]: '10', [a]: '1' }), -800n);
    strict_1.default.equal(price('-10.25', { [p]: '50' }), -512n, 'symmetric half even');
    strict_1.default.equal(price('-10.35', { [p]: '50' }), -518n, 'symmetric half even');
    strict_1.default.equal(price('-10', { [n]: true }), 0n);
    strict_1.default.equal(price('-10', { [a]: '10.01' }), null);
});
(0, node_test_1.default)('fix lane: invalid rule inputs are refused with a plain reason, blank inputs are not', () => {
    const outcome = (gross, inputs) => (0, line_pricing_js_1.priceLine)(gross === null ? null : exact(gross), RULES, (id) => {
        const value = inputs[id];
        return typeof value === 'string' ? exact(value) : null;
    }, () => false, 2);
    const p = RULES.percentOffFieldId;
    const a = RULES.amountOffFieldId;
    for (const [gross, inputs, reason] of [
        ['10', { [p]: '150' }, line_pricing_js_1.PRICING_INVALID.percent],
        [null, { [p]: '-1' }, line_pricing_js_1.PRICING_INVALID.percent],
        ['10', { [a]: '-1' }, line_pricing_js_1.PRICING_INVALID.amountOff],
        ['10', { [p]: '50', [a]: '5.01' }, line_pricing_js_1.PRICING_INVALID.larger],
        ['-10', { [a]: '10.01' }, line_pricing_js_1.PRICING_INVALID.larger],
    ])
        strict_1.default.deepEqual(outcome(gross, inputs), { kind: 'invalid', reason }, `${String(gross)} ${JSON.stringify(inputs)}`);
    // A blank gross with valid rules is simply blank (nothing to price yet).
    strict_1.default.deepEqual(outcome(null, { [p]: '10' }), { kind: 'absent' });
});
(0, node_test_1.default)('fix lane: a gross that divides is carried exactly and rounded once', () => {
    const divided = {
        expression: {
            kind: 'arithmetic',
            operator: 'divide',
            left: { kind: 'field', fieldId: line('unit_price') },
            right: { kind: 'field', fieldId: line('quantity') },
            scale: 2,
        },
        precision: 18,
        scale: 2,
    };
    const values = {
        [line('unit_price')]: '100.05',
        [line('quantity')]: '2',
        [line('percent_off')]: '50',
    };
    // 100.05 / 2 = 50.025, 50% off = 25.0125 -> 25.01 (exact, rounded once);
    // a pre-rounded quotient (50.03) would store 25.02.
    strict_1.default.deepEqual((0, index_js_1.evaluateDerivedField)({ ...divided, pricing: RULES }, values), { kind: 'value', value: '25.01', coefficient: 2501n });
    // 10 / 3 = 3.333..., 10% off = 3.0000... -> 3; a third of 0.25 with 50%
    // off is 0.041666... -> 0.04; a tie only from the exact value: 0.25 / 2 =
    // 0.125 -> 0.12 (half even), never 0.13 from a pre-rounded 0.13.
    for (const [price, quantity, percent, expected] of [
        ['10', '3', '10', '3'],
        ['0.25', '3', '50', '0.04'],
        ['0.25', '2', '0', '0.12'],
        ['-100.05', '2', '50', '-25.01'],
    ])
        strict_1.default.equal((0, index_js_1.evaluateDerivedField)({ ...divided, pricing: RULES }, {
            [line('unit_price')]: price,
            [line('quantity')]: quantity,
            [line('percent_off')]: percent,
        }).value, expected, `${price} / ${quantity} at ${percent}%`);
    // A zero divisor leaves the amount blank, as without pricing.
    strict_1.default.deepEqual((0, index_js_1.evaluateDerivedField)({ ...divided, pricing: RULES }, { ...values, [line('quantity')]: '0' }), { kind: 'absent' });
    // Without pricing the quotient keeps its own declared rounding.
    strict_1.default.deepEqual((0, index_js_1.evaluateDerivedField)(divided, values), {
        kind: 'value',
        value: '50.03',
        coefficient: 5003n,
    });
});
(0, node_test_1.default)('fix lane: a supplier that writes amounts directly refuses a priced line type', () => {
    const NS = 'northstar.app:';
    const money = {
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
    };
    const apply = (on, members) => (0, index_js_2.applyCustomizationPatches)(on, members.map((member) => (0, line_pricing_fixture_js_1.change)(member)), undefined, true);
    // A bill generation (X5 Bill) onto an invoice whose lines are priced.
    let types = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const typed = apply(types, [
        {
            kind: 'changeSet',
            patches: [...(0, docgen_fixture_js_1.docgenBillTypes)().patches, ...(0, docgen_fixture_js_1.docgenBillPosting)()],
        },
    ]);
    strict_1.default.ok(typed.status === 'applied', JSON.stringify(typed));
    types = typed.authored;
    const invoiceLine = (local) => `${NS}field.custom_invoice_lines_${local}`;
    const priced = apply(types, [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addField',
                    entity: docgen_fixture_js_1.DOCGEN_BILL.invoiceLines,
                    field: { label: 'List amount', ...money },
                },
                {
                    kind: 'addField',
                    entity: docgen_fixture_js_1.DOCGEN_BILL.invoiceLines,
                    field: { label: 'No charge', type: 'yesNo' },
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: docgen_fixture_js_1.DOCGEN_BILL.invoiceLines,
                    value: {
                        kind: 'derived',
                        fieldId: invoiceLine('amount'),
                        expression: { kind: 'field', fieldId: invoiceLine('list_amount') },
                        pricing: { noChargeFieldId: invoiceLine('no_charge') },
                    },
                },
            ],
        },
    ]);
    strict_1.default.ok(priced.status === 'applied', JSON.stringify(priced));
    strict_1.default.ok(apply(types, [(0, docgen_fixture_js_1.billWorkOrder)()]).status === 'applied');
    const refused = apply(priced.authored, [(0, docgen_fixture_js_1.billWorkOrder)()]);
    strict_1.default.ok(refused.status === 'refused' &&
        'message' in refused &&
        String(refused.message) === `Invoice: ${line_pricing_js_1.PRICED_LINES_NOT_SUPPLIED}`, JSON.stringify(refused));
    // A billing plan's drafted charges onto a priced line type: refused by
    // Customize (the compiler's billing draft binder refuses the same).
    const base = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored;
    const noteLine = (local) => `${open_item_fixture_js_1.NOTE_LINES.replace('entity.', 'field.')}_${local}`;
    const pricedNote = apply(base, [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addField',
                    entity: open_item_fixture_js_1.NOTE_LINES,
                    field: { label: 'List amount', ...money },
                },
                {
                    kind: 'addField',
                    entity: open_item_fixture_js_1.NOTE_LINES,
                    field: { label: 'No charge', type: 'yesNo' },
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: open_item_fixture_js_1.NOTE_LINES,
                    value: {
                        kind: 'derived',
                        fieldId: noteLine('amount'),
                        expression: { kind: 'field', fieldId: noteLine('list_amount') },
                        pricing: { noChargeFieldId: noteLine('no_charge') },
                    },
                },
            ],
        },
    ]);
    strict_1.default.ok(pricedNote.status === 'applied', JSON.stringify(pricedNote));
    const bindPlan = (on) => (0, index_js_2.applyCustomizationPatches)(on, [
        index_js_2.CustomizationPatchSchema.parse((0, billing_drafts_fixture_js_1.bindRatePlanMember)()),
    ]);
    strict_1.default.equal(bindPlan(base).status, 'applied');
    strict_1.default.deepEqual(bindPlan(pricedNote.authored), {
        status: 'refused',
        code: 'CUSTOMIZE_BILLING_BINDING_INVALID',
        message: line_pricing_js_1.PRICED_LINES_NOT_SUPPLIED,
        patchIndex: 0,
    });
});
(0, node_test_1.default)('the member places a priced line that binds, pins and floors exactly', () => {
    const authored = (0, line_pricing_fixture_js_1.pricedAuthored)(['priced_bill']);
    const declared = authored.derivedDecimals[0];
    strict_1.default.equal(declared.rounding, 'halfEven');
    strict_1.default.deepEqual(declared.pricing, RULES);
    const bound = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const pinned = bound.binding.derived.get(LINES);
    strict_1.default.equal(pinned.length, 1);
    strict_1.default.equal(pinned[0].rounding, 'halfEven');
    strict_1.default.equal(pinned[0].scale, 2);
    strict_1.default.deepEqual(pinned[0].pricing, {
        amountOffFieldId: RULES.amountOffFieldId,
        noChargeFieldId: RULES.noChargeFieldId,
        percentOffFieldId: RULES.percentOffFieldId,
    });
    // The pinned contract reads back exactly, and evaluates on a row.
    const reread = (0, index_js_1.parseCompiledDerivedFields)(JSON.parse(JSON.stringify(pinned)));
    strict_1.default.ok(reread);
    strict_1.default.deepEqual((0, index_js_1.evaluateDerivedField)(reread[0], {
        [line('quantity')]: '1',
        [line('unit_price')]: '10.25',
        [line('percent_off')]: '50',
        [line('amount_off')]: null,
        [line('no_charge')]: false,
    }), { kind: 'value', value: '5.12', coefficient: 512n });
    strict_1.default.deepEqual((0, index_js_1.evaluateDerivedField)(reread[0], {
        [line('quantity')]: '1',
        [line('unit_price')]: '10.25',
        [line('percent_off')]: '101',
    }), { kind: 'pricingInvalid', reason: line_pricing_js_1.PRICING_INVALID.percent });
    // A pinned pricing member with the wrong rounding, an unknown key or no
    // rule is malformed, and so is half to even without pricing.
    const raw = JSON.parse(JSON.stringify(pinned));
    for (const broken of [
        [{ ...raw[0], rounding: 'halfAwayFromZero' }],
        [{ ...raw[0], pricing: { ...RULES, extra: RULES.amountOffFieldId } }],
        [{ ...raw[0], pricing: {} }],
        [{ ...raw[0], pricing: undefined }],
    ])
        strict_1.default.equal((0, index_js_1.parseCompiledDerivedFields)(JSON.parse(JSON.stringify(broken))), null, JSON.stringify(broken));
    // The release takes the pricing rung, which this runtime reads.
    strict_1.default.ok((0, line_pricing_js_1.declaresLinePricing)(authored));
    strict_1.default.ok(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(authored, 0)) >=
        line_pricing_js_1.LINE_PRICING_OPERATION_READER);
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= line_pricing_js_1.LINE_PRICING_OPERATION_READER);
    const compiled = (0, line_totals_fixture_js_1.compileRental)(authored, (0, index_js_2.customPermissionBindings)(authored));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});
(0, node_test_1.default)('the binder refuses a priced line it could not keep exact, by name', () => {
    const setup = [
        (0, line_pricing_fixture_js_1.change)({ kind: 'changeSet', patches: (0, line_pricing_fixture_js_1.pricedDocument)('priced_bill') }),
    ];
    const refusal = (pricing, target = line('amount')) => {
        const patch = (0, line_pricing_fixture_js_1.pricingChange)('priced_bill', pricing);
        patch.value.fieldId = target;
        const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [...setup, (0, line_pricing_fixture_js_1.change)(patch)], undefined, true);
        if (result.status !== 'applied')
            return 'message' in result ? String(result.message) : 'not applied';
        const bound = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(result.authored));
        return bound.status === 'refused' ? bound.message : 'bound';
    };
    strict_1.default.equal(refusal({ noChargeFieldId: line('item') }), 'No charge reads a yes/no field of the line.');
    strict_1.default.equal(refusal({ percentOffFieldId: line('amount_off') }), 'Percent off reads a plain number field of the line (no currency or unit).');
    strict_1.default.equal(refusal({ amountOffFieldId: line('percent_off') }), 'Amount off reads a money field of the line in the same currency as the amount it prices.');
    strict_1.default.equal(refusal({ percentOffFieldId: line('amount') }), 'Each pricing rule reads its own field, other than the amount it prices.');
    strict_1.default.equal(refusal({}), 'Choose at least one pricing rule: no charge, percent off or amount off.');
    // Half to even belongs to a priced line only, and a priced line to it.
    const authored = (0, line_pricing_fixture_js_1.pricedAuthored)(['priced_bill']);
    for (const [mutate, message] of [
        [
            (d) => (d.rounding = 'halfAwayFromZero'),
            'A priced line is rounded half to even.',
        ],
        [
            (d) => delete d.pricing,
            'Only a priced line is rounded half to even.',
        ],
    ]) {
        const copy = structuredClone(authored);
        mutate(copy.derivedDecimals[0]);
        const bound = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(copy));
        strict_1.default.ok(bound.status === 'refused' && bound.message === message, message);
    }
});
(0, node_test_1.default)('the approver reads every rule, the rounding, the refusals and that saved documents keep their amounts', () => {
    const before = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, line_pricing_fixture_js_1.change)({ kind: 'changeSet', patches: (0, line_pricing_fixture_js_1.pricedDocument)('priced_bill') })], undefined, true);
    strict_1.default.ok(before.status === 'applied');
    const diff = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: before.authored,
        storage: [],
        to: (0, line_pricing_fixture_js_1.pricedAuthored)(['priced_bill']),
    });
    const text = JSON.stringify(diff);
    for (const phrase of [
        'Prices “Amount”',
        '0 when “No charge” is ticked',
        'less the percent in “Percent off” (0 to 100)',
        'less the amount in “Amount off”',
        'rounded once half to even to the currency',
        'a credit line (a negative amount) keeps its sign',
        'A percent outside 0 to 100, a negative amount off or a discount larger than the line is refused when the line is saved.',
        'they cannot be added or changed while lines of this type exist, so every document already saved, issued or posted keeps its amounts.',
    ])
        strict_1.default.ok(text.includes(phrase), `the preview does not say ${phrase}`);
});
(0, node_test_1.default)('a scripted drafter records the same priced-line change as Customize', async () => {
    const setup = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [(0, line_pricing_fixture_js_1.change)({ kind: 'changeSet', patches: (0, line_pricing_fixture_js_1.pricedDocument)('priced_bill') })], undefined, true);
    strict_1.default.ok(setup.status === 'applied');
    const manual = (0, line_pricing_fixture_js_1.pricingChange)('priced_bill');
    let index = 0;
    const seen = [];
    const model = {
        modelId: 'scripted',
        next(request) {
            seen.push(request.system + JSON.stringify(request.tools));
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([manual]));
            index += 1;
            return Promise.resolve({
                text: '',
                toolCalls: index === 1
                    ? [{ id: 'call-1', input: manual, name: index_js_2.DRAFT_CUSTOMIZATION_TOOL }]
                    : [],
            });
        },
    };
    const result = await (0, index_js_2.draftPatchFromRequest)(model, 'On priced bill lines, compute the amount as quantity times unit price, nothing when No charge is ticked, less Percent off, then less Amount off.', (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(setup.authored)));
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result));
    strict_1.default.ok(seen.some((text) => text.includes('percentOffFieldId')), 'the drafter is not offered the pricing member');
    strict_1.default.deepEqual(result.patch, index_js_2.CustomizationPatchSchema.parse(manual));
    const drafted = (0, index_js_2.applyCustomizationPatches)(setup.authored, [result.patch]);
    const typed = (0, index_js_2.applyCustomizationPatches)(setup.authored, [
        index_js_2.CustomizationPatchSchema.parse(manual),
    ]);
    strict_1.default.ok(drafted.status === 'applied' && typed.status === 'applied');
    strict_1.default.deepEqual(drafted.authored, typed.authored);
});
