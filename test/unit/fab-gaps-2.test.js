"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FAB-GAPS-2: three generic Customize blocks the fabrication-project audit
 * found missing (docs/execution/audits/FAB-PROJECT-GAPS.md rows 5, 11, 12).
 *
 * - Row 5, DIVIDE: a derived value may divide. Exact decimal division,
 *   rounded once (half away from zero) to the quotient's declared places; a
 *   zero divisor leaves the value empty, never an error or an infinity;
 *   money / money is a number, money / number is money.
 * - Row 11, LINK LATER ON LINES: an optional link on the lines of a line
 *   table the owner built, after publish, by the record-type rule.
 * - Row 12, DECIDE WITHOUT LINES: a customer approve/decline link on a record
 *   with no line table locks the record to its first state, which is the
 *   compiler's real requirement (an approved version cannot change).
 *
 * Silent-harm claims carry expected-red controls
 * (test/evidence/FAB-GAPS-2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const derived_division_js_1 = require("../../packages/canonical-model/src/derived-division.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const NS = 'northstar.app';
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const quotient = (left, right, scale) => {
    const result = (0, line_totals_js_1.exactQuotient)((0, line_totals_js_1.exactOf)(left), (0, line_totals_js_1.exactOf)(right), scale);
    return result && (0, line_totals_js_1.canonicalDecimalText)(result.coefficient, result.scale);
};
// ------------------------------------------------------------- row 5: divide
(0, node_test_1.default)('a quotient is exact and rounded once, half away from zero, to its declared places', () => {
    strict_1.default.equal(quotient('2', '3', 2), '0.67');
    strict_1.default.equal(quotient('100', '3', 2), '33.33');
    strict_1.default.equal(quotient('150', '7', 2), '21.43');
    strict_1.default.equal(quotient('1', '8', 2), '0.13');
    strict_1.default.equal(quotient('-1', '8', 2), '-0.13');
    strict_1.default.equal(quotient('1', '-8', 2), '-0.13');
    strict_1.default.equal(quotient('-1', '-8', 2), '0.13');
    strict_1.default.equal(quotient('0.5', '0.25', 0), '2');
    strict_1.default.equal(quotient('7.5', '2.5', 4), '3');
    strict_1.default.equal(quotient('0', '9', 2), '0');
    strict_1.default.equal(quotient('1', '3', 0), '0');
    strict_1.default.equal(quotient('2', '3', 0), '1');
    // Many places, no float anywhere.
    strict_1.default.equal(quotient('1', '7', 18), '0.142857142857142857');
    strict_1.default.equal(quotient('12345678901234567890.12', '0.03', 2), '411522630041152263004');
});
(0, node_test_1.default)('a zero divisor leaves the value empty, never an error or an infinity', () => {
    strict_1.default.equal(quotient('5', '0', 2), null);
    strict_1.default.equal(quotient('0', '0', 2), null);
    strict_1.default.equal(quotient('5', '0.00', 2), null);
    const field = {
        expression: {
            kind: 'arithmetic',
            operator: 'divide',
            left: { kind: 'field', fieldId: 'a' },
            right: { kind: 'field', fieldId: 'b' },
            scale: 2,
            rounding: 'halfAwayFromZero',
        },
        precision: 12,
        scale: 2,
    };
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field, { a: '5', b: '0' }), {
        kind: 'absent',
    });
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field, { a: '100', b: '3' }), {
        kind: 'value',
        value: '33.33',
        coefficient: 3333n,
    });
    // Nested: (earned / planned at 4 places) x 100, rounded to 2 for the value.
    const percent = {
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { ...field.expression, scale: 4 },
            right: { kind: 'decimalLiteral', value: '100' },
        },
        precision: 12,
        scale: 2,
    };
    strict_1.default.equal((0, line_totals_js_1.evaluateDerivedField)(percent, { a: '1', b: '3' }).kind === 'value' &&
        (0, line_totals_js_1.evaluateDerivedField)(percent, { a: '1', b: '3' })
            .value, '33.33');
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(percent, { a: '1', b: '0' }), {
        kind: 'absent',
    });
});
(0, node_test_1.default)('money and units: money / money is a number, money / number is money, a number cannot be divided by money', () => {
    const number = { precision: 12, scale: 2, currency: null, unit: null };
    const cad = { precision: 18, scale: 2, currency: 'stored:cur', unit: null };
    const other = { ...cad, currency: 'stored:other' };
    const hours = { precision: 12, scale: 2, currency: null, unit: 'u:h' };
    const metres = { ...hours, unit: 'u:m' };
    strict_1.default.deepEqual((0, line_totals_js_1.quotientType)(cad, cad, 4), {
        precision: 22,
        scale: 4,
        currency: null,
        unit: null,
    });
    strict_1.default.equal((0, line_totals_js_1.quotientType)(cad, number, 2).currency, 'stored:cur');
    strict_1.default.equal((0, line_totals_js_1.quotientType)(cad, hours, 2).currency, 'stored:cur');
    strict_1.default.deepEqual((0, line_totals_js_1.quotientType)(hours, hours, 2), {
        precision: 14,
        scale: 2,
        currency: null,
        unit: null,
    });
    strict_1.default.equal((0, line_totals_js_1.quotientType)(hours, number, 2).unit, 'u:h');
    strict_1.default.equal((0, line_totals_js_1.quotientType)(cad, other, 2), 'Divide amounts of the same currency, read through the same field.');
    strict_1.default.equal((0, line_totals_js_1.quotientType)(number, cad, 2), 'A number or quantity cannot be divided by money.');
    strict_1.default.equal((0, line_totals_js_1.quotientType)(number, hours, 2), 'A number cannot be divided by a quantity.');
    strict_1.default.equal((0, line_totals_js_1.quotientType)(hours, metres, 2), 'Divide quantities of the same unit.');
});
const derivedTotal = (expression, scale = 2) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${NS}:entity.custom_job`,
    value: { kind: 'derivedTotal', label: 'Ratio', expression, scale },
});
const jobType = {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Earned', type: 'decimal', scale: 2, required: true },
        { label: 'Planned', type: 'decimal', scale: 2, required: true },
        { label: 'Ratio stored', type: 'decimal', scale: 2 },
    ],
};
const field = (local) => ({
    kind: 'field',
    fieldId: `${NS}:field.custom_job_${local}`,
});
const divide = (scale) => ({
    kind: 'arithmetic',
    operator: 'divide',
    left: field('earned'),
    right: field('planned'),
    ...(scale === undefined ? {} : { scale }),
});
const applyChain = (...members) => {
    const chain = members.map((member) => {
        const parsed = (0, index_js_2.parseCustomizationPatch)(member);
        strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    });
    return (0, index_js_2.applyCustomizationPatches)(base, chain);
};
(0, node_test_1.default)('Customize places a division with its places: the value’s own when it is the whole value, the value’s places plus the power of ten of a literal multiplier inside an expression', () => {
    const whole = applyChain(jobType, derivedTotal(divide()));
    strict_1.default.equal(whole.status, 'applied', JSON.stringify(whole));
    const placed = whole.authored.derivedTotals[0];
    strict_1.default.deepEqual(placed.expression, {
        ...divide(2),
        rounding: 'halfAwayFromZero',
    });
    const nested = applyChain(jobType, derivedTotal({
        kind: 'arithmetic',
        operator: 'multiply',
        left: divide(),
        right: { kind: 'decimalLiteral', value: '100' },
    }));
    const inner = nested.authored.derivedTotals[0]
        .expression.left;
    strict_1.default.equal(inner.scale, 4);
    // Only a division takes places.
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(derivedTotal({ ...divide(2), operator: 'multiply' })).status, 'invalid');
    // The preview names the rounding and the empty case.
    const diff = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: applyChain(jobType).authored,
        storage: [],
        to: whole.authored,
    }).text;
    strict_1.default.match(diff, /“Earned” ÷ “Planned”, rounded half away from zero to 2 decimal places; empty when “Planned” is zero/u);
});
(0, node_test_1.default)('a release that divides takes the division rung; one that does not keeps its floor', () => {
    const whole = applyChain(jobType, derivedTotal(divide()));
    const authored = whole.authored;
    strict_1.default.equal((0, derived_division_js_1.declaresDivision)(authored), true);
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(authored), [
        derived_division_js_1.DIVISION_OPERATION_READER,
    ]);
    strict_1.default.ok(derived_division_js_1.DIVISION_OPERATION_READER <= reader_rungs_js_1.OPERATION_READER_MAXIMUM);
    const plain = applyChain(jobType, derivedTotal({ ...divide(), operator: 'multiply' }));
    strict_1.default.equal((0, derived_division_js_1.declaresDivision)(plain.authored), false);
});
// ------------------------------------------------ row 11: link later on lines
(0, node_test_1.default)('an optional link on the lines of a line table the owner built is accepted after publish; a required one is refused', () => {
    const published = applyChain({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Job',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity: `${NS}:entity.custom_job`,
                label: 'Phases',
                fields: [{ label: 'Phase', type: 'text' }],
            },
        ],
    });
    strict_1.default.equal(published.status, 'applied');
    const authored = published.authored;
    const lines = `${NS}:entity.custom_job_lines`;
    strict_1.default.ok((0, index_js_2.linkableLaterTypes)(authored).has(lines));
    const link = (required) => (0, index_js_2.parseCustomizationPatch)({
        kind: 'addLink',
        entity: lines,
        label: 'Foreman',
        target: `${NS}:entity.party`,
        required,
    });
    strict_1.default.equal((0, index_js_2.checkCreateTimeLinks)(link(false).patch, [], (0, index_js_2.linkableLaterTypes)(authored)), null);
    strict_1.default.equal((0, index_js_2.checkCreateTimeLinks)(link(true).patch, [], (0, index_js_2.linkableLaterTypes)(authored))
        ?.missingCapability, 'a required link on a published record type');
    // Built-in record types stay refused.
    strict_1.default.equal((0, index_js_2.checkCreateTimeLinks)((0, index_js_2.parseCustomizationPatch)({
        kind: 'addLink',
        entity: `${NS}:entity.party`,
        label: 'Foreman',
        target: `${NS}:entity.party`,
    }).status === 'parsed'
        ? (0, index_js_2.parseCustomizationPatch)({
            kind: 'addLink',
            entity: `${NS}:entity.party`,
            label: 'Foreman',
            target: `${NS}:entity.party`,
        }).patch
        : strict_1.default.fail('parse'), [], (0, index_js_2.linkableLaterTypes)(authored))?.missingCapability, 'links on a published record type');
});
// ------------------------------------------- row 12: decide on a lineless record
const quote = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Estimate',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addLink',
            entity: `${NS}:entity.custom_estimate`,
            label: 'Customer',
            target: `${NS}:entity.party`,
            required: true,
            recipientScope: 'tenantShared',
        },
        {
            kind: 'declareLifecycle',
            entity: `${NS}:entity.custom_estimate`,
            initial: 'Draft',
            states: [
                { label: 'Draft' },
                { label: 'Sent' },
                { label: 'Accepted' },
                { label: 'Declined' },
            ],
            transitions: [
                { label: 'Send', from: 'Draft', to: 'Sent' },
                { label: 'Accept', from: 'Sent', to: 'Accepted' },
                { label: 'Decline', from: 'Sent', to: 'Declined' },
                { label: 'Reopen', from: 'Sent', to: 'Draft' },
            ],
        },
    ],
};
const decide = (approve, decline) => ({
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${NS}:customer_link.custom_estimate_decide`,
    label: 'Estimate',
    entityId: `${NS}:entity.custom_estimate`,
    contactRelationId: `${NS}:relation.custom_estimate_customer`,
    maximumLifetimeHours: 24,
    purpose: {
        kind: 'decide',
        templateId: `${NS}:template.custom_estimate`,
        revisionId: `${NS}:revision.custom_estimate_1`,
        disclosedFieldIds: [`${NS}:field.custom_estimate_name`],
        includeCompanyName: true,
        approveOperationId: `${NS}:operation.custom_estimate_action_${approve}`,
        declineOperationId: `${NS}:operation.custom_estimate_action_${decline}`,
    },
});
(0, node_test_1.default)('a decide link on a record with no line table locks the record to its first state, as the compiler requires', () => {
    const before = applyChain(quote);
    const definition = before.authored;
    const update = (authored) => authored.operations.find((o) => o.operationId === `${NS}:operation.custom_estimate_update`);
    // Without the link the record is editable in every state, and the
    // compiler's rule refuses a decision on it.
    strict_1.default.equal(update(definition).precondition, undefined);
    const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
    const ops = [
        `${NS}:operation.custom_estimate_action_accept`,
        `${NS}:operation.custom_estimate_action_decline`,
    ];
    strict_1.default.match(String((0, documents_js_1.customerDecisionRefusal)(normalized(definition), `${NS}:entity.custom_estimate`, ops)), /A customer decision needs two different ordinary moves/u);
    const after = applyChain(quote, decide('accept', 'decline'));
    strict_1.default.equal(after.status, 'applied', JSON.stringify(after));
    const locked = after.authored;
    strict_1.default.equal(update(locked).precondition.value.value, `${NS}:state.custom_estimate_draft`);
    strict_1.default.equal((0, documents_js_1.customerDecisionRefusal)(normalized(locked), `${NS}:entity.custom_estimate`, ops), null);
});
(0, node_test_1.default)('a decision that returns the record to its first state is refused in a plain sentence', () => {
    const refused = applyChain(quote, decide('accept', 'reopen'));
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.message, 'A customer decision locks the record once decided, so it can be changed only while “Draft”. Choose moves that leave “Draft” for another state; “Reopen” returns to it.');
});
// ------------------------------------------------------------ screen forms
(0, node_test_1.default)('the "Divide one value by another" form drafts a derived total, as a percent too, and refuses in sentences', () => {
    const decimal = (currency) => ({
        kind: 'decimal',
        precision: 18,
        scale: 2,
        currency,
        unit: null,
    });
    const target = {
        entityId: `${NS}:entity.custom_project`,
        label: 'Project',
        operationIds: [],
        fields: [
            {
                fieldId: `${NS}:field.custom_project_price`,
                label: 'Price',
                valueType: decimal('stored:currency'),
            },
            {
                fieldId: `${NS}:field.custom_project_percent`,
                label: 'Percent',
                valueType: decimal(null),
            },
        ],
        totals: [
            {
                fieldId: `${NS}:field.custom_project_earned_hours`,
                label: 'Earned hours',
                valueType: decimal(null),
            },
            {
                fieldId: `${NS}:field.custom_project_planned_hours`,
                label: 'Planned hours',
                valueType: decimal(null),
            },
        ],
    };
    const form = (overrides) => (0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'addRatio',
        entity: target.entityId,
        label: 'Percent done',
        numerator: `${NS}:field.custom_project_earned_hours`,
        denominator: `${NS}:field.custom_project_planned_hours`,
        places: '1',
        ...overrides,
    }, target);
    const percent = form({ percent: 'on' });
    strict_1.default.deepEqual(percent, {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: target.entityId,
        value: {
            kind: 'derivedTotal',
            label: 'Percent done',
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: {
                    kind: 'arithmetic',
                    operator: 'divide',
                    left: { kind: 'value', label: 'Earned hours' },
                    right: { kind: 'value', label: 'Planned hours' },
                    scale: 3,
                },
                right: { kind: 'decimalLiteral', value: '100' },
            },
            scale: 1,
        },
    });
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(percent).status, 'parsed');
    strict_1.default.throws(() => form({
        numerator: `${NS}:field.custom_project_percent`,
        denominator: `${NS}:field.custom_project_price`,
    }), /A number or quantity cannot be divided by money\./u);
    strict_1.default.throws(() => form({
        numerator: `${NS}:field.custom_project_price`,
        denominator: `${NS}:field.custom_project_percent`,
        percent: 'on',
    }), /A percent divides like by like/u);
    strict_1.default.throws(() => form({ places: '9' }), /from 0 to 6 decimal places/u);
});
(0, node_test_1.default)('the "Add a link" form drafts an optional link on a record type or its lines', () => {
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'addLink',
        entity: `${NS}:entity.custom_job_lines`,
        label: ' Foreman ',
        target: `${NS}:entity.party`,
    }), {
        kind: 'addLink',
        entity: `${NS}:entity.custom_job_lines`,
        label: 'Foreman',
        target: `${NS}:entity.party`,
    });
});
// ------------------------------------------------------------ fix round 1
const EARNED = '4937.99';
const PLANNED = '40000';
const percentOf = (expression, scale) => {
    const outcome = (0, line_totals_js_1.evaluateDerivedField)({ expression, precision: 12, scale }, { a: EARNED, b: PLANNED });
    return outcome.kind === 'value' ? String(outcome.value) : null;
};
const ab = (scale) => ({
    kind: 'arithmetic',
    operator: 'divide',
    left: { kind: 'field', fieldId: 'a' },
    right: { kind: 'field', fieldId: 'b' },
    ...(scale === undefined ? {} : { scale }),
});
const times100 = (inner) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left: inner,
    right: { kind: 'decimalLiteral', value: '100' },
});
const placedExpression = (applied) => applied.authored.derivedTotals[0]
    .expression.left;
(0, node_test_1.default)('earned / planned x 100 at 2 places is 12.34 on the hand, drafter and form paths (6 places first would give 12.35)', () => {
    // Control: the old nested default, six places, rounds twice.
    strict_1.default.equal(percentOf(times100(ab(6)), 2), '12.35');
    // Hand path: scale omitted on the nested division.
    const hand = applyChain(jobType, derivedTotal(times100(divide())));
    strict_1.default.equal(hand.status, 'applied', JSON.stringify(hand));
    const handInner = placedExpression(hand);
    strict_1.default.equal(handInner.scale, 4);
    strict_1.default.equal(percentOf(times100({ ...ab(), scale: handInner.scale }), 2), '12.34');
    // Drafter path: the drafter's JSON, parsed first, then placed.
    const drafted = applyChain(jobType, JSON.parse(JSON.stringify(derivedTotal(times100(divide())))));
    strict_1.default.equal(placedExpression(drafted).scale, 4);
    // A bigger multiplier keeps its power of ten.
    const thousand = applyChain(jobType, derivedTotal({
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'decimalLiteral', value: '1000' },
        right: divide(),
    }));
    strict_1.default.equal(thousand.authored.derivedTotals[0]
        .expression.right.scale, 5);
    // Form path: 2 places as a percent keeps 4 places in the quotient.
    const target = {
        entityId: `${NS}:entity.custom_job`,
        label: 'Job',
        operationIds: [],
        fields: ['earned', 'planned'].map((local) => ({
            fieldId: `${NS}:field.custom_job_${local}`,
            label: local,
            valueType: {
                kind: 'decimal',
                precision: 18,
                scale: 2,
                currency: null,
                unit: null,
            },
        })),
    };
    const formPatch = (0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'addRatio',
        entity: target.entityId,
        label: 'Percent done',
        numerator: `${NS}:field.custom_job_earned`,
        denominator: `${NS}:field.custom_job_planned`,
        places: '2',
        percent: 'on',
    }, target);
    const formApplied = applyChain(jobType, formPatch);
    strict_1.default.equal(formApplied.status, 'applied', JSON.stringify(formApplied));
    const formInner = placedExpression(formApplied);
    strict_1.default.equal(formInner.scale, handInner.scale);
    strict_1.default.equal(percentOf(times100({ ...ab(), scale: formInner.scale }), 2), '12.34');
});
(0, node_test_1.default)('the binder refuses a nested quotient that would round twice, in a plain sentence', () => {
    const bound = (scale) => {
        const applied = applyChain(jobType, {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: `${NS}:entity.custom_job`,
            value: {
                kind: 'derived',
                fieldId: `${NS}:field.custom_job_ratio_stored`,
                expression: times100(scale === undefined ? divide() : divide(scale)),
            },
        });
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(applied.authored));
    };
    strict_1.default.equal(bound(undefined).status, 'bound', JSON.stringify(bound(undefined)));
    strict_1.default.equal(bound(4).status, 'bound');
    const refused = bound(6);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /A division is rounded once: a division inside a larger expression keeps no more than 4 decimal places here/u);
});
(0, node_test_1.default)('the preview says a decided record can then be changed only in its first state', () => {
    const before = applyChain(quote);
    const after = applyChain(quote, decide('accept', 'decline'));
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: before.authored,
        storage: [],
        to: after.authored,
    }).text;
    strict_1.default.match(text, /Estimate can then be changed only while Draft\./u);
});
(0, node_test_1.default)('the "Divide one value by another" form offers money whose currency is a stored field, and derived totals', () => {
    const money = (currency) => ({
        kind: 'decimal',
        precision: 18,
        scale: 2,
        currency,
        unit: null,
    });
    const entityId = `${NS}:entity.custom_project`;
    const target = {
        entityId,
        label: 'Project',
        operationIds: [],
        fields: [],
        ratioOperands: [
            {
                fieldId: `${NS}:field.custom_project_contract_price`,
                label: 'Contract price',
                valueType: money('stored:currency'),
                total: false,
            },
            {
                fieldId: `${NS}:field.custom_project_budget`,
                label: 'Budget',
                valueType: money('stored:currency'),
                total: true,
            },
            {
                fieldId: `${NS}:field.custom_project_other`,
                label: 'Other',
                valueType: money('stored:other'),
                total: false,
            },
        ],
    };
    const form = (numerator, denominator, extra = {}) => (0, customize_screen_js_1.patchFromForm)({
        action: 'draft',
        kind: 'addRatio',
        entity: entityId,
        label: 'Margin',
        numerator: `${NS}:field.custom_project_${numerator}`,
        denominator: `${NS}:field.custom_project_${denominator}`,
        places: '2',
        ...extra,
    }, target);
    // Same currency binding: money / money is a number, and may be a percent.
    const percent = form('contract_price', 'budget', { percent: 'on' });
    strict_1.default.deepEqual(percent.value.expression.left.right, {
        kind: 'value',
        label: 'Budget',
    });
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(percent).status, 'parsed');
    // Different currency bindings are refused in a sentence.
    strict_1.default.throws(() => form('contract_price', 'other'), /Divide amounts of the same currency, read through the same field\./u);
});
