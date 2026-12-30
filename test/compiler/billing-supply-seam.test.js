"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
/**
 * BILLING-SUPPLY-SEAM: a drafted line carries every classification its
 * document type declares, its posting role and its tax code, declared per
 * component in `bindings.drafts.lines` and written through the document
 * core's supply API. Compile refusals (billingDraftProblem), the supply
 * API's own refusals (suppliedLineCells, before any write) and the reader
 * rung. Each assertion message names the silent harm its removal would let
 * through (rule 8; test/evidence/BILLING-SUPPLY-SEAM.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_2 = require("../../packages/canonical-model/src/open-item.js");
const billing_js_2 = require("../../packages/compiler/src/billing.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const role = (name) => `northstar.ledger:role.${name}`;
const CODE_FIELD = (0, role_binding_fixture_js_1.field)('agreement_customer_code');
const taxed = {
    tax: 'receivable',
    waiver: true,
    lines: [
        { componentId: 'time', taxCode: { code: 'TEST-GST' } },
        { componentId: billing_drafts_fixture_js_1.WAIVER, taxCode: { fieldId: CODE_FIELD } },
    ],
};
const posted = {
    posting: true,
    waiver: true,
    lines: [
        { componentId: 'time', roleId: role('revenue') },
        { componentId: billing_drafts_fixture_js_1.WAIVER, roleId: role('other_income') },
    ],
};
const definitionOf = (authored) => (0, index_js_1.normalizeApplicationPackage)({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
});
/** The plan's binding problem, after an edit of the authored package. */
function problem(options, edit = () => undefined) {
    const { authored } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(options);
    edit(authored);
    return (0, billing_js_2.billingBindingProblem)(definitionOf(authored));
}
const refusal = (message) => `BILLING_DRAFT_TARGET_INVALID: ${message}`;
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: a plan declaring every classification compiles, and claims the draft-lines reader', () => {
    for (const options of [taxed, posted]) {
        const { authored, bindings } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(options);
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
        const plans = definitionOf(authored).billingPlans;
        strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(plans).floor, billing_js_1.BILLING_DRAFT_LINES_READER, 'an older reader would serve drafts.lines unnamed (rule 13)');
    }
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(definitionOf((0, billing_drafts_fixture_js_1.billingDraftsAuthored)().authored).billingPlans).floor, billing_js_1.BILLING_DRAFT_READER, 'a plan without drafts.lines keeps its earlier reader');
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(undefined, {}, billing_js_1.BILLING_DRAFT_LINES_READER), true, 'a release without plans never claims the draft-lines reader');
});
(0, node_test_1.default)('SALES-TAX-T3A: a charge without a tax code compiles; Issue asks for it', () => {
    for (const options of [
        { tax: 'receivable' },
        { ...taxed, lines: [taxed.lines[0]] },
    ]) {
        const { authored, bindings } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(options);
        strict_1.default.equal((0, open_item_fixture_js_1.compileOpenItems)(authored, bindings).status, 'compiled');
    }
});
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: the compiler refuses a drafted line that would leave a classification blank, foreign or unstorable', () => {
    const cases = [
        [
            'a literal outside the catalog grammar',
            {
                ...taxed,
                lines: [
                    { componentId: 'time', taxCode: { code: 'gst' } },
                    taxed.lines[1],
                ],
            },
            undefined,
            'a literal tax code is a catalog code',
            'a lower-case code would be written and refused by every Generate',
        ],
        [
            'a code field of the document instead of the billed record',
            {
                ...taxed,
                lines: [
                    taxed.lines[0],
                    { componentId: billing_drafts_fixture_js_1.WAIVER, taxCode: { fieldId: (0, open_item_fixture_js_1.line)('item') } },
                ],
            },
            undefined,
            'a tax code field is an active text field of the billed record',
            'the tax code would be read from outside the billed record (wrong source)',
        ],
        [
            'a stored code the evidence query does not select',
            {
                ...taxed,
                lines: [
                    taxed.lines[0],
                    {
                        componentId: billing_drafts_fixture_js_1.WAIVER,
                        taxCode: { fieldId: (0, role_binding_fixture_js_1.field)('agreement_private_code') },
                    },
                ],
            },
            (authored) => {
                const stored = authored.fields.find((f) => f.fieldId === CODE_FIELD);
                authored.fields.push({
                    ...stored,
                    fieldId: (0, role_binding_fixture_js_1.field)('agreement_private_code'),
                    presence: 'optional',
                    orderKey: stored.orderKey + 1,
                });
            },
            'a tax code field is selected by the billing evidence query',
            'the draft would disclose a stored field outside the authorized query',
        ],
        [
            'a code on an untaxed type',
            {
                lines: [{ componentId: 'time', taxCode: { code: 'TEST-GST' } }],
            },
            undefined,
            'a tax code needs a taxed document type',
            'a declared code would be silently dropped on an untaxed document',
        ],
        [
            'a posting type with no declared roles',
            { posting: true, waiver: true },
            undefined,
            'every component names a posting role the document type allows',
            'every component would be booked to one role (damage booked as rent)',
        ],
        [
            'a control role',
            {
                ...posted,
                lines: [
                    posted.lines[0],
                    { componentId: billing_drafts_fixture_js_1.WAIVER, roleId: role('receivable') },
                ],
            },
            undefined,
            'every component names a posting role the document type allows',
            'a control role would be supplied to a revenue line',
        ],
        [
            'a role on a type with no line role field',
            { lines: [{ componentId: 'time', roleId: role('revenue') }] },
            undefined,
            'a posting role needs a line role field on the document type',
            'a declared role would be silently dropped and booked to the default',
        ],
        [
            'an unknown component',
            {
                ...posted,
                lines: [
                    ...posted.lines,
                    { componentId: 'fuel', roleId: role('revenue') },
                ],
            },
            undefined,
            'each drafted line names one distinct plan component',
            'a declaration for no component would be silently ignored',
        ],
        [
            'a repeated component',
            { ...posted, lines: [...posted.lines, posted.lines[1]] },
            undefined,
            'each drafted line names one distinct plan component',
            'two roles for one component would be resolved by order',
        ],
        [
            'a default on the line role field',
            posted,
            (authored) => {
                const entry = authored.fields.find((f) => f.fieldId === (0, open_item_fixture_js_1.line)('item'));
                entry.defaultSemantics = 'declaredDefault';
                entry.defaultValue = {
                    kind: 'textValue',
                    schemaVersion: 'v6',
                    value: role('revenue'),
                };
            },
            'a supplied line classification has no default',
            'the activation backfill would fill a blank role without a revision bump, past the issue fence',
        ],
        [
            'a default on the line tax code field',
            taxed,
            (authored) => {
                const entry = authored.fields.find((f) => f.fieldId === (0, open_item_fixture_js_1.line)('tax_code'));
                entry.defaultSemantics = 'declaredDefault';
                entry.defaultValue = {
                    kind: 'textValue',
                    schemaVersion: 'v6',
                    value: 'TEST-GST',
                };
            },
            'a supplied line classification has no default',
            'the activation backfill would tax a blank line without a revision bump, past the issue fence',
        ],
    ];
    for (const [name, options, edit, message, harm] of cases)
        strict_1.default.equal(problem(options, edit), refusal(message), `${name}: ${harm}`);
    strict_1.default.equal(problem(taxed), undefined, 'the taxed plan must compile');
    strict_1.default.equal(problem(posted), undefined, 'the posting plan must compile');
});
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: supplied lines refuse each exemption default', () => {
    for (const [name, value] of [
        ['exemption_reason', 'Resale'],
        ['exempt_components', 'ca.gst'],
    ]) {
        strict_1.default.equal(problem(taxed, (authored) => {
            const field = authored.fields.find((f) => f.fieldId === (0, open_item_fixture_js_1.line)(name));
            field.defaultSemantics = 'declaredDefault';
            field.defaultValue = { kind: 'textValue', schemaVersion: 'v6', value };
        }), refusal('a supplied line classification has no default'), `a default on ${name} could exempt a supplied line at revision 1`);
    }
});
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: pricing identity survives a change to draft classifications', () => {
    const { authored } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ waiver: true });
    const plan = authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN);
    const withLines = (lines) => ({
        ...plan,
        bindings: { ...plan.bindings, drafts: { ...plan.bindings.drafts, lines } },
    });
    // The digest this plan produced before drafts.lines entered pricing.
    const original = '71abb22b711ed9969ee8248b00f5c4981b9da472dd677e7437c5b4e0eb213175';
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(plan).digest, original);
    for (const lines of [posted.lines, taxed.lines]) {
        const classified = (0, terms_js_1.compileRatePlan)(withLines(lines));
        strict_1.default.equal(classified.digest, original, 'draft roles and codes must reuse the published prices');
        strict_1.default.notEqual((0, billing_quote_js_1.billingPlanDigest)(classified.plan), original, 'the charge set records the full plan that supplied its lines');
    }
    strict_1.default.notEqual((0, terms_js_1.compileRatePlan)({ ...plan, schedule: { kind: 'fixedDays', days: 14 } })
        .digest, original);
});
/** The fee note's compiled issue binding in one fixture. */
function issueOf(options) {
    const { authored } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(options);
    const bound = (0, open_item_js_2.bindOpenItems)(definitionOf(authored));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const found = [...bound.binding.operations.values()].find((b) => (0, open_item_js_1.isOpenItemIssue)(b) && b.item.entityId === open_item_fixture_js_1.NOTE);
    strict_1.default.ok((0, open_item_js_1.isOpenItemIssue)(found));
    return found;
}
(0, node_test_1.default)('BILLING-SUPPLY-SEAM: the supply API refuses a role or code the type cannot take, before any write', () => {
    const posting = issueOf({ posting: true });
    const tax = issueOf({ tax: 'receivable' });
    const plain = issueOf({});
    const reason = (fn) => {
        try {
            fn();
            return 'written';
        }
        catch (error) {
            return error.message;
        }
    };
    strict_1.default.deepEqual((0, open_item_capability_executor_js_1.suppliedLineCells)(posting, { roleId: role('other_income') }), [{ fieldId: (0, open_item_fixture_js_1.line)('item'), value: role('other_income') }], 'the role must be written to the line role field (damage booked as rent)');
    strict_1.default.equal(reason(() => (0, open_item_capability_executor_js_1.suppliedLineCells)(posting, { roleId: role('receivable') })), 'openItem.supplyRoleInvalid', 'a control role must never be supplied to a line');
    strict_1.default.equal(reason(() => (0, open_item_capability_executor_js_1.suppliedLineCells)(posting, {})), 'openItem.supplyRoleInvalid', 'an absent role must refuse at supply, never be written blank');
    strict_1.default.equal(reason(() => (0, open_item_capability_executor_js_1.suppliedLineCells)(plain, { roleId: role('revenue') })), 'openItem.supplyRoleUnbound', 'a role the type cannot store must refuse, never be dropped to the default');
    strict_1.default.deepEqual((0, open_item_capability_executor_js_1.suppliedLineCells)(tax, { taxCode: 'TEST-GST' }), [{ fieldId: (0, open_item_fixture_js_1.line)('tax_code'), value: 'TEST-GST' }], 'the code must be written exactly to the line tax code field');
    // SALES-TAX-T3A: a charge that names none leaves the cell blank, and Issue
    // stops at that line by name (test/postgres/sales-tax-live.test.ts).
    strict_1.default.deepEqual((0, open_item_capability_executor_js_1.suppliedLineCells)(tax, {}), [
        { fieldId: (0, open_item_fixture_js_1.line)('tax_code'), value: null },
    ]);
    for (const code of ['', 'GST ', 'gst'])
        strict_1.default.equal(reason(() => (0, open_item_capability_executor_js_1.suppliedLineCells)(tax, { taxCode: code })), 'openItem.supplyTaxCodeMissing', `a taxed line with code ${JSON.stringify(code)} must refuse (a mangled code)`);
    strict_1.default.equal(reason(() => (0, open_item_capability_executor_js_1.suppliedLineCells)(plain, { taxCode: 'TEST-GST' })), 'openItem.supplyTaxCodeUnbound', 'a code the type cannot store must refuse, never be dropped');
    strict_1.default.deepEqual((0, open_item_capability_executor_js_1.suppliedLineCells)(plain, {}), []);
});
