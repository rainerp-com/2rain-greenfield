"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * OPEN-ITEM-1 slice 3: the open-item role declared from inside the app by
 * the Customize members `declareOpenItem` and `declareOpenItemApplication`.
 * Each assertion message names the check whose removal reds it (rule 8;
 * test/evidence/OPEN-ITEM-1-s3.expected-red.json).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const NS = 'northstar.app';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const parse = (input) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (chain, from = base) => (0, index_js_2.applyCustomizationPatches)(from, chain.map(parse));
const compiled = (authored, bindings) => {
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics));
    return result;
};
/** Every compiled artifact of a release, decoded. */
const artifacts = (release) => release.stagedArtifacts
    .map(({ canonicalBytes }) => new TextDecoder().decode(canonicalBytes))
    .join('\n');
const refusal = (chain, from = base, message = 'the declaration was accepted') => {
    const result = apply(chain, from);
    strict_1.default.equal(result.status, 'refused', message);
    return result;
};
(0, node_test_1.default)('the Customize members compile to exactly the hand-declared role', () => {
    const hand = (0, open_item_fixture_js_1.openItemAuthored)();
    const member = (0, open_item_fixture_js_1.openItemCustomized)();
    const left = compiled(hand.authored, hand.bindings);
    const right = compiled(member.authored, member.bindings);
    strict_1.default.ok(left.normalizedDefinitionBytes && right.normalizedDefinitionBytes);
    strict_1.default.deepEqual(Buffer.from(right.normalizedDefinitionBytes), Buffer.from(left.normalizedDefinitionBytes), 'the member-declared package normalizes differently from the hand-declared one');
    strict_1.default.equal(right.releaseRoot, left.releaseRoot, 'the member-declared release differs from the hand-declared one');
    // Declared from inside the app: a tenant-authored revision.
    strict_1.default.equal(member.authored.package.provenance, 'tenantAuthored');
});
(0, node_test_1.default)('a payable document declared in the app compiles payable on every binding', () => {
    const payable = [
        (0, open_item_fixture_js_1.declareItem)('fee_note', 'debit', { lines: { relation: open_item_fixture_js_1.NOTE_LINES_PARENT, amountField: (0, open_item_fixture_js_1.line)('amount') } }, 'payable'),
        (0, open_item_fixture_js_1.declareItem)('receipt', 'credit', { amountField: (0, open_item_fixture_js_1.receipt)('amount') }, 'payable'),
        (0, open_item_fixture_js_1.declareApplication)('receipt_application', 'receipt'),
    ];
    const result = apply([...open_item_fixture_js_1.patches, ...payable]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const normalized = (0, index_js_1.normalizeApplicationPackage)(result.authored);
    strict_1.default.deepEqual(normalized.openItems.map(({ direction, side }) => [direction, side]), [
        ['payable', 'debit'],
        ['payable', 'credit'],
    ], 'a payable document was declared receivable: it would settle in the wrong subledger');
    const release = compiled(result.authored, result.permissionBindings);
    const bytes = artifacts(release);
    strict_1.default.ok(bytes.includes('"direction":"payable"'), 'no compiled binding');
    strict_1.default.ok(bytes.includes('"direction":"payable"') &&
        !bytes.includes('"direction":"receivable"'), 'a compiled open-item binding is not payable');
});
(0, node_test_1.default)('a declared role is fixed: a second declaration, or a numbered field, is refused', () => {
    const second = refusal([
        ...open_item_fixture_js_1.patches,
        ...open_item_fixture_js_1.rolePatches,
        { ...open_item_fixture_js_1.rolePatches[0], numbering: { prefix: 'XX' }, direction: 'payable' },
    ]);
    strict_1.default.equal(second.code, 'CUSTOMIZE_OPEN_ITEM_CONFLICT');
    strict_1.default.match(second.message, /direction, side and number series are fixed/u, 'a published role was re-declared with another series and direction');
    // A number field that already counts in a series is never re-pointed.
    const built = apply(open_item_fixture_js_1.patches);
    strict_1.default.ok(built.status === 'applied');
    const numbered = structuredClone(built.authored);
    const field = numbered.fields.find((entry) => entry.fieldId === (0, open_item_fixture_js_1.receipt)('number'));
    field.numbering = {
        kind: 'documentSequence',
        sequenceId: `${NS}:sequence.custom_receipt_series`,
        prefix: 'RC',
        minimumDigits: 6,
        start: 1,
    };
    const repointed = (0, index_js_2.applyCustomizationPatches)(numbered, [
        parse((0, open_item_fixture_js_1.declareItem)('receipt', 'credit', { amountField: (0, open_item_fixture_js_1.receipt)('amount') })),
    ]);
    strict_1.default.equal(repointed.status, 'refused', 'a number field already in a series was re-pointed to the issue series');
    strict_1.default.match(repointed.message, /already counts in a number series/u);
});
(0, node_test_1.default)('the item member makes the currency create-only and the figures core-written', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemCustomized)();
    for (const local of ['fee_note', 'receipt', 'credit_note'])
        strict_1.default.ok(authored.createOnlyFields.some((entry) => entry.fieldId === `${NS}:field.custom_${local}_currency`), `${local}: the currency can change after the document is created`);
    const number = authored.fields.find((entry) => entry.fieldId === `${NS}:field.custom_fee_note_number`);
    strict_1.default.deepEqual(number.numbering.assignOn, {
        transitionId: `${NS}:transition.custom_fee_note_issue`,
    });
    strict_1.default.equal(number.numbering.scope, 'legalEntity');
});
(0, node_test_1.default)('unsafe declarations are refused, typed', () => {
    const role = (patch) => refusal([...open_item_fixture_js_1.patches, ...open_item_fixture_js_1.rolePatches.slice(0, 1), patch]);
    // An application across directions: a payable never settles a receivable.
    const crossed = refusal([
        ...open_item_fixture_js_1.patches,
        open_item_fixture_js_1.rolePatches[0],
        (0, open_item_fixture_js_1.declareItem)('receipt', 'credit', { amountField: (0, open_item_fixture_js_1.receipt)('amount') }, 'payable'),
        (0, open_item_fixture_js_1.declareApplication)('receipt_application', 'receipt'),
    ], base, 'an application across directions was accepted: a payable would settle a receivable');
    strict_1.default.equal(crossed.code, 'CUSTOMIZE_OPEN_ITEM_CONFLICT');
    strict_1.default.match(crossed.message, /payable never settles a receivable/u);
    // Its source must be a declared credit-side item.
    strict_1.default.match(role((0, open_item_fixture_js_1.declareApplication)('receipt_application', 'receipt')).message, /credit-side open item declared earlier/u);
    // Both a line table and an entered amount.
    strict_1.default.match(refusal([
        ...open_item_fixture_js_1.patches,
        {
            ...open_item_fixture_js_1.rolePatches[0],
            amountField: `${NS}:field.custom_fee_note_total`,
        },
    ]).message, /not both/u);
    // A state of another lifecycle.
    strict_1.default.match(refusal([
        ...open_item_fixture_js_1.patches,
        {
            ...open_item_fixture_js_1.rolePatches[0],
            states: {
                ...open_item_fixture_js_1.rolePatches[0].states,
                void: `${NS}:state.custom_receipt_void`,
            },
        },
    ]).message, /not a state of this record type/u);
    // A record type it did not build.
    strict_1.default.match(refusal([{ ...open_item_fixture_js_1.rolePatches[0], entity: `${NS}:entity.sales_order` }])
        .message, /record type you built/u);
});
function scripted(inputs, seen = [], offered = {}) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            // Stage 1 chooses exactly the kinds the scripted drafts use.
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request)) {
                offered.catalog = request.system;
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(inputs.slice(index)));
            }
            offered.drafting = request.tools
                .filter((tool) => tool.name === index_js_2.DRAFT_CUSTOMIZATION_TOOL)
                .map((tool) => tool.description)
                .join('\n');
            seen.push({ conversation: [...request.conversation] });
            const input = inputs[index];
            index += 1;
            if (index > inputs.length)
                throw new Error('scripted model exhausted');
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `call-${String(index)}`,
                        input,
                        name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                    },
                ],
            });
        },
    };
}
const o01 = build_eval_cases_js_1.OPEN_ITEM_CASES.find((c) => c.id === 'O01');
const o01Base = (() => {
    const result = apply(o01.base);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
})();
const invoice = (local) => `${NS}:field.custom_invoice_${local}`;
const payment = (local) => `${NS}:field.custom_payment_${local}`;
const roleOf = (prefix, local) => ({
    states: {
        draft: `${NS}:state.custom_${local}_draft`,
        open: `${NS}:state.custom_${local}_open`,
        partiallySettled: `${NS}:state.custom_${local}_partially_settled`,
        settled: `${NS}:state.custom_${local}_settled`,
        void: `${NS}:state.custom_${local}_void`,
    },
    issue: `${NS}:transition.custom_${local}_issue`,
    void: `${NS}:transition.custom_${local}_void`,
    numbering: { prefix },
});
/** What a model answering O01 drafts: the role on the base's own IDs. */
const o01Answer = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'declareOpenItem',
            entity: `${NS}:entity.custom_invoice`,
            direction: 'receivable',
            side: 'debit',
            counterparty: `${NS}:relation.custom_invoice_client`,
            currencyField: invoice('currency'),
            numberField: invoice('number'),
            documentDateField: invoice('document_date'),
            subtotalField: invoice('subtotal'),
            totalField: invoice('total'),
            appliedField: invoice('applied'),
            balanceField: invoice('balance'),
            lines: {
                relation: `${NS}:relation.custom_invoice_lines_parent`,
                amountField: `${NS}:field.custom_invoice_lines_amount`,
            },
            ...roleOf('INV', 'invoice'),
        },
        {
            kind: 'declareOpenItem',
            entity: `${NS}:entity.custom_payment`,
            direction: 'receivable',
            side: 'credit',
            counterparty: `${NS}:relation.custom_payment_client`,
            currencyField: payment('currency'),
            numberField: payment('number'),
            subtotalField: payment('subtotal'),
            totalField: payment('total'),
            appliedField: payment('applied'),
            balanceField: payment('balance'),
            amountField: payment('amount'),
            ...roleOf('PAY', 'payment'),
        },
        {
            kind: 'declareOpenItemApplication',
            entity: `${NS}:entity.custom_payment_application`,
            source: `${NS}:relation.custom_payment_application_payment`,
            target: `${NS}:relation.custom_payment_application_invoice`,
            amountField: `${NS}:field.custom_payment_application_amount`,
        },
    ],
};
const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(o01Base));
(0, node_test_1.default)('the drafter is told both members and drafts O01 into a release that compiles', async () => {
    strict_1.default.ok(index_js_2.DRAFTING_TOOL.description.includes('- declareOpenItem {kind, '));
    strict_1.default.ok(index_js_2.DRAFTING_TOOL.description.includes('- declareOpenItemApplication {kind, '));
    const offered = {};
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([o01Answer], [], offered), o01.request, targets, { definition: o01Base });
    strict_1.default.equal(outcome.status, 'parsed', JSON.stringify(outcome));
    // DRAFT-BUDGET-1: stage 1 reads one catalog line per member, no schema;
    // stage 2 is offered the chosen members' schemas.
    strict_1.default.match(offered.catalog ?? '', /^- declareOpenItem: /mu);
    strict_1.default.match(offered.catalog ?? '', /^- declareOpenItemApplication: /mu);
    strict_1.default.ok(!(offered.catalog ?? '').includes('- declareOpenItem {kind, '));
    strict_1.default.ok((offered.drafting ?? '').includes('- declareOpenItem {kind, '));
    strict_1.default.ok((offered.drafting ?? '').includes('- declareOpenItemApplication {kind, '));
    const drafted = outcome.patch;
    const result = (0, index_js_2.applyCustomizationPatches)(o01Base, [drafted]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const release = compiled(result.authored, result.permissionBindings);
    strict_1.default.ok(artifacts(release).includes('"prefix":"INV"'));
});
(0, node_test_1.default)('a drafted role the member refuses goes back with its rule and is repaired', async () => {
    const seen = [];
    const wrong = structuredClone(o01Answer);
    // A guessed state ID: the invoice's lifecycle has no "Paid" state.
    wrong.patches[0].states.settled =
        `${NS}:state.custom_invoice_paid`;
    const outcome = await (0, index_js_2.draftPatchFromRequest)(scripted([wrong, o01Answer], seen), o01.request, targets, {
        definition: o01Base,
        check: (draft) => {
            strict_1.default.ok(draft.status === 'parsed');
            const result = (0, index_js_2.applyCustomizationPatches)(o01Base, [draft.patch]);
            return Promise.resolve(result.status === 'applied'
                ? { status: 'accepted', value: 'drafted' }
                : {
                    status: 'repair',
                    diagnostics: [
                        `${String(result.code)}: ${result.message}`,
                    ],
                    value: 'refused',
                });
        },
    });
    strict_1.default.deepEqual(outcome, {
        status: 'checked',
        value: 'drafted',
        repairs: 1,
    });
    const feedback = seen.at(-1)?.conversation.at(-1);
    strict_1.default.ok(feedback?.role === 'tool');
    strict_1.default.match(feedback.results[0].content, /CUSTOMIZE_OPEN_ITEM_CONFLICT: The state .*custom_invoice_paid/u);
});
(0, node_test_1.default)('the O02 eval base applies and a payable answer on it compiles', () => {
    const o02 = build_eval_cases_js_1.OPEN_ITEM_CASES.find((c) => c.id === 'O02');
    const built = apply(o02.base);
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built));
    const relations = built.authored.relations
        .map((r) => String(r.relationId))
        .filter((id) => id.includes('custom_bill_payment_application'));
    strict_1.default.equal(relations.length, 2, JSON.stringify(relations));
});
/** Fix round: the compile refusal a release met, as its diagnostics' text. */
const compileRefusal = (authored, bindings) => {
    const result = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    return result.status === 'compiled' ? null : JSON.stringify(result);
};
(0, node_test_1.default)('a declared role is kept: no release drops it or changes its series (fix F1)', () => {
    const built = apply(open_item_fixture_js_1.patches);
    strict_1.default.ok(built.status === 'applied');
    const declared = (0, open_item_fixture_js_1.openItemCustomized)().authored;
    const revision = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
    // The release before the declaration (a rollback of it) drops the role.
    const dropped = (0, index_js_1.openItemRoleChange)(revision(declared), revision(built.authored));
    strict_1.default.match(dropped?.message ?? '', /remove an open-item role from a record type/u, 'a rollback that drops a declared open-item role was accepted');
    // The same declarations under another prefix, digits or start.
    for (const numbering of [
        { prefix: 'BILL' },
        { prefix: 'FN', minimumDigits: 4 },
        { prefix: 'FN', start: 500 },
    ]) {
        const redeclared = apply([
            ...open_item_fixture_js_1.patches,
            { ...open_item_fixture_js_1.rolePatches[0], numbering },
            ...open_item_fixture_js_1.rolePatches.slice(1),
        ]);
        strict_1.default.ok(redeclared.status === 'applied', JSON.stringify(redeclared));
        strict_1.default.match((0, index_js_1.openItemRoleChange)(revision(declared), revision(redeclared.authored))
            ?.message ?? '', /number series/u, `a changed series ${JSON.stringify(numbering)} was accepted`);
    }
    // The release kept as it is (or one adding a role) changes nothing.
    strict_1.default.equal((0, index_js_1.openItemRoleChange)(revision(declared), revision(declared)), null);
    strict_1.default.equal((0, index_js_1.openItemRoleChange)(revision(built.authored), revision(declared)), null);
});
(0, node_test_1.default)('a validation rule on a core-written figure is refused (fix F2)', () => {
    // 'Total greater than 0': the one bound a stored-currency figure admits.
    const figure = (fieldId) => ({
        kind: 'addValidation',
        rule: {
            ...open_item_fixture_js_1.noteValidation.rule,
            ruleId: `${NS}:rule.custom_fee_note_figure_positive`,
            message: 'The figure is positive.',
            fieldAnchors: [fieldId],
            predicate: {
                schemaVersion: 'v6',
                kind: 'comparison',
                operator: 'greaterThan',
                left: { schemaVersion: 'v6', kind: 'field', fieldId, select: 'value' },
                right: {
                    schemaVersion: 'v6',
                    kind: 'literal',
                    scalar: {
                        kind: 'decimal',
                        value: '0',
                        precision: 18,
                        scale: 2,
                        currency: null,
                        unit: null,
                    },
                },
            },
        },
    });
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemCustomized)([figure((0, open_item_fixture_js_1.note)('total'))]);
    strict_1.default.match(compileRefusal(authored, bindings) ?? '', /validate what a person enters, not the figure the core writes/u, 'a validation rule on a core-written figure was accepted (it never fires)');
    // A rule on what a person enters still compiles.
    const entered = (0, open_item_fixture_js_1.openItemCustomized)([open_item_fixture_js_1.noteValidation]);
    strict_1.default.equal(compileRefusal(entered.authored, entered.bindings), null);
});
(0, node_test_1.default)('two open-item types of one company never share a prefix (fix N2)', () => {
    const shared = apply([
        ...open_item_fixture_js_1.patches,
        open_item_fixture_js_1.rolePatches[0],
        open_item_fixture_js_1.rolePatches[1],
        { ...open_item_fixture_js_1.rolePatches[2], numbering: { prefix: 'FN' } },
        ...open_item_fixture_js_1.rolePatches.slice(3),
    ]);
    strict_1.default.ok(shared.status === 'applied', JSON.stringify(shared));
    strict_1.default.match(compileRefusal(shared.authored, shared.permissionBindings) ??
        '', /its own prefix/u, 'two open-item types were declared under one prefix');
});
(0, node_test_1.default)('the formula projection rung is selected by a line lifecycle, a document posting or an open item alone', async () => {
    // Merge of main into OPEN-ITEM-1 s3: main's disjunct (lineTransitions ||
    // documentPosting) and s3's (documentPosting || openItems) are united.
    const { formulaDeclaredAboveRuleRungs } = await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
    const none = {
        lineTransitions: false,
        documentPosting: false,
        openItems: false,
        otherFeature: false,
        declaresRuleProjection: true,
    };
    for (const feature of [
        'lineTransitions',
        'documentPosting',
        'openItems',
    ]) {
        strict_1.default.equal(formulaDeclaredAboveRuleRungs({ ...none, [feature]: true }), true, feature);
        // The projection's own declaration still decides.
        strict_1.default.equal(formulaDeclaredAboveRuleRungs({
            ...none,
            [feature]: true,
            declaresRuleProjection: false,
        }), false, feature);
    }
    strict_1.default.equal(formulaDeclaredAboveRuleRungs(none), false);
});
(0, node_test_1.default)('TAX-TOTAL-RULE-1: a validation rule on a taxed document’s tax total is refused (it never fires)', () => {
    // "Tax greater than 0" on an invoice (a stored-currency figure admits only a
    // bound against zero): the core writes the tax total at issue, so a rule on
    // it binds to create and update only and never refuses the invoice that
    // issues with 0.00 of tax. The binder must refuse it.
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemAuthored)({ tax: 'receivable' });
    const tax = authored.documentTaxes?.find((entry) => entry.entityId === open_item_fixture_js_1.noteValidation.rule.targetId);
    strict_1.default.ok(tax, 'the taxed fixture declares document tax');
    const fieldId = String(tax.taxTotalFieldId);
    const untouched = structuredClone(authored);
    authored.formulaRules = [
        ...(authored.formulaRules ?? []),
        {
            ...open_item_fixture_js_1.noteValidation.rule,
            ruleId: `${NS}:rule.custom_fee_note_tax_charged`,
            message: 'Tax is charged.',
            fieldAnchors: [fieldId],
            predicate: {
                schemaVersion: 'v6',
                kind: 'comparison',
                operator: 'greaterThan',
                left: { schemaVersion: 'v6', kind: 'field', fieldId, select: 'value' },
                right: {
                    schemaVersion: 'v6',
                    kind: 'literal',
                    scalar: {
                        kind: 'decimal',
                        value: '0',
                        precision: 18,
                        scale: 2,
                        currency: null,
                        unit: null,
                    },
                },
            },
        },
    ];
    strict_1.default.match(compileRefusal(authored, bindings) ?? '', /validate what a person enters, not the figure the core writes/u, 'a rule on the tax total was accepted: an invoice issues with 0.00 of tax and the rule never refuses');
    // The taxed fixture without the rule still compiles.
    strict_1.default.equal(compileRefusal(untouched, bindings), null);
});
