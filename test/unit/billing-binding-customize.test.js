"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-BINDINGS slice 1a: the Customize member bindRatePlan binds a rate
 * plan to an owner-built record type (agreed dates, drafts, recorded IDs).
 * The hand-written fixtures are the byte oracle (design §1, §14):
 * A1 the header binding, A3 the drafts binding, A7 refusals and preview,
 * A8 apply-accepted implies compiled, A9 replay, A14 person confirmation.
 *
 * Agreements, accounts and fee notes are a test case only (rule 17). The two
 * businesses they stand for: rental (an agreement billed by agreed dates)
 * and handyman (a call-out fee drafted onto a fee note).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const AGREEMENT = `${role_binding_fixture_js_1.NS}:entity.custom_agreement`;
const permission = (local) => `${role_binding_fixture_js_1.NS}:permission.custom_${local}`;
const PRICE_ACTIONS = ['publish', 'override', 'assign'].map((verb) => (0, role_binding_fixture_js_1.operation)(`agreement_billing_${verb}`));
const TAXED_LINES = [
    {
        componentId: 'time',
        roleId: 'northstar.ledger:role.revenue',
        taxCode: { code: 'GST' },
    },
];
/** The three drafts shapes the fixture builds (design A3). */
const DRAFTS = [
    {},
    {
        waiver: true,
        lines: [{ componentId: 'time' }, { componentId: 'waiver' }],
    },
    { tax: 'receivable', posting: true, lines: TAXED_LINES },
];
const parse = (input) => customization.CustomizationPatchSchema.parse(input);
/** Apply members over a base package. */
function bind(base, ...members) {
    return customization.applyCustomizationPatches(base, members.map(parse));
}
/** The header member over the role-binding fixture (no drafts). */
const headerMember = (overrides = {}) => ({
    kind: 'bindRatePlan',
    schemaVersion: 'v6',
    plan: { id: role_binding_fixture_js_1.HEADER_PLAN, version: '1' },
    billedType: AGREEMENT,
    roles: {
        customer: role_binding_fixture_js_1.headerInterval.customerFieldId,
        currency: role_binding_fixture_js_1.headerInterval.currencyFieldId,
        start: role_binding_fixture_js_1.headerInterval.startFieldId,
        end: role_binding_fixture_js_1.headerInterval.endFieldId,
        zone: role_binding_fixture_js_1.ZONE,
    },
    source: { kind: 'agreedInterval' },
    ...overrides,
});
const sortedBindings = (bindings) => (0, index_js_1.canonicalize)([...bindings].sort((a, b) => a.permissionId < b.permissionId
    ? -1
    : a.permissionId > b.permissionId
        ? 1
        : 0));
// ------------------------------------------------------------------ A1
(0, node_test_1.default)('bindRatePlan on the agreement equals roleBindingAuthored’s header plan', () => {
    const hand = (0, role_binding_fixture_js_1.patchedFixture)();
    (0, role_binding_fixture_js_1.bindPlan)(hand.authored, hand.bindings, role_binding_fixture_js_1.HEADER_PLAN, 'agreement', role_binding_fixture_js_1.headerInterval, undefined, 'agreedInterval');
    const built = bind((0, role_binding_fixture_js_1.patchedFixture)().authored, headerMember());
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built));
    // Plans, queries, operations, permissions, requirements, the terms field:
    // the whole package, byte for byte.
    for (const key of new Set([
        ...Object.keys(hand.authored),
        ...Object.keys(built.authored),
    ]))
        strict_1.default.equal((0, index_js_1.canonicalize)(built.authored[key] ?? null), (0, index_js_1.canonicalize)(hand.authored[key] ?? null), `the member writes ${key} exactly as the fixture`);
    // The evaluator bindings of the two new grants come with every tenant
    // permission (customPermissionBindings).
    strict_1.default.equal(sortedBindings(built.permissionBindings), sortedBindings(hand.bindings));
});
(0, node_test_1.default)('A1: the bound header compiles under its dedicated quote grant', () => {
    const built = bind((0, role_binding_fixture_js_1.patchedFixture)().authored, headerMember());
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built));
    const compiled = (0, role_binding_fixture_js_1.compileRoleBinding)(built.authored, built.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', `a member-built binding compiles under a dedicated quote grant: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`);
});
(0, node_test_1.default)('A6: the quote reads exactly one company, so the binding compiles', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(built.authored, built.bindings);
    strict_1.default.equal(compiled.status, 'compiled', `a quote spanning companies never compiles: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`);
});
// ------------------------------------------------------------------ A3
(0, node_test_1.default)('Generate drafts equal the fee-note fixture', () => {
    for (const options of DRAFTS) {
        const hand = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(options);
        const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...options, member: true });
        for (const key of new Set([
            ...Object.keys(hand.authored),
            ...Object.keys(built.authored),
        ]))
            strict_1.default.equal((0, index_js_1.canonicalize)(built.authored[key] ?? null), (0, index_js_1.canonicalize)(hand.authored[key] ?? null), `${JSON.stringify(options)}: the member writes ${key} exactly as the fixture`);
        strict_1.default.equal(sortedBindings(built.bindings), sortedBindings(hand.bindings));
        // Exactly two fields are relaxed: the invoice's name, its line number.
        const before = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...options, unbound: true });
        const presence = (a) => new Map(a.fields.map((f) => [f.fieldId, f.presence]));
        const was = presence(before.authored);
        const relaxed = [...presence(built.authored)]
            .filter(([id, now]) => was.get(id) === 'required' && now === 'optional')
            .map(([id]) => id)
            .sort();
        strict_1.default.deepEqual(relaxed, [(0, open_item_fixture_js_1.line)('line_number'), (0, open_item_fixture_js_1.note)('name')].sort());
        const generate = built.authored.operations.find((o) => o.operationId === billing_drafts_fixture_js_1.GENERATE);
        strict_1.default.equal(generate.confirmation, 'humanRequired');
    }
});
(0, node_test_1.default)('Generate compiles under its dedicated create grant', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(built.authored, built.bindings);
    strict_1.default.equal(compiled.status, 'compiled', `Generate compiles only under its own create grant: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`);
});
// ------------------------------------- charter note 3: a live invoice type
(0, node_test_1.default)('binding onto an already-activated invoice type relaxes its Name and Line number in place', () => {
    // The fee note is live (activated without any binding); the successor
    // release binds the plan, which makes its Name and Line number optional.
    // BILLING-BINDINGS-1B (S22): the planner plans each as one relaxNotNull
    // (DROP NOT NULL: stored values kept), no longer a retype refusal.
    const live = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, billing_drafts_fixture_js_1.billingDraftsApplication)({ unbound: true }));
    const bound = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    const successor = (0, open_item_fixture_js_1.compileOpenItems)(bound.authored, bound.bindings, live.application.compiled);
    strict_1.default.equal(successor.status, 'compiled', JSON.stringify(successor.status === 'compiled' ? null : successor));
    if (successor.status !== 'compiled')
        return;
    const relaxed = successor.bundle.artifacts.flatMap((artifact) => {
        const text = new TextDecoder().decode(artifact.canonicalBytes);
        if (!text.includes('"relaxNotNull"'))
            return [];
        const payload = JSON.parse(text);
        return (payload.elements ?? [])
            .filter((element) => element.kind === 'relaxNotNull')
            .map((element) => element.fieldId);
    });
    strict_1.default.deepEqual(relaxed.toSorted(), [
        (0, open_item_fixture_js_1.note)('lines_line_number'),
        (0, open_item_fixture_js_1.note)('name'),
    ]);
});
// ------------------------------------------------------------------ A14
(0, node_test_1.default)('publish, override, assign and Generate are humanRequired', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    for (const operationId of [...PRICE_ACTIONS, billing_drafts_fixture_js_1.GENERATE]) {
        const op = built.authored.operations.find((o) => o.operationId === operationId);
        strict_1.default.equal(op?.confirmation, 'humanRequired', operationId);
        strict_1.default.equal(op?.tier, 'o1', operationId);
    }
});
(0, node_test_1.default)('the four actions carry the names the preview gives them', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    strict_1.default.deepEqual([...PRICE_ACTIONS, billing_drafts_fixture_js_1.GENERATE].map((operationId) => built.authored.operations.find((o) => o.operationId === operationId)?.label), ['Publish prices', 'Override price', 'Assign price', 'Generate charges']);
});
// --------------------------------------------- the Generate charges button
(0, node_test_1.default)('popupOptions offers Generate charges on the billed type’s record page', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true });
    const def = (0, index_js_1.normalizeApplicationPackage)(built.authored);
    const page = def.surfaces.find((s) => s.surfaceId === `${role_binding_fixture_js_1.NS}:surface.custom_agreement_detail`);
    const option = (0, popup_actions_js_1.popupOptions)(def, page).find((o) => o.target.kind === 'operation' && o.target.operationId === billing_drafts_fixture_js_1.GENERATE);
    strict_1.default.ok(option, 'Customize offers Generate charges as a button on the Agreement record page');
    strict_1.default.equal(option.label, 'Generate charges');
    strict_1.default.deepEqual(option.fields, [], 'the person enters nothing');
    // The owner adds the command-bar button with the existing block; it
    // compiles with the binding.
    const button = (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        label: 'Generate charges',
        inputs: [],
    });
    const applied = customization.applyCustomizationPatches(built.authored, [
        customization.CustomizationPatchSchema.parse(button),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(applied.authored, applied.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
});
// ------------------------------------------------------------------ A8
(0, node_test_1.default)('every accepted binding compiles', () => {
    const unbound = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true });
    const taxed = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({
        unbound: true,
        tax: 'receivable',
        posting: true,
    });
    const candidates = [
        ['header', (0, role_binding_fixture_js_1.patchedFixture)().authored, headerMember(), 'header'],
        ...DRAFTS.map((options) => [
            `drafts ${JSON.stringify(options)}`,
            (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...options, unbound: true }).authored,
            (0, billing_drafts_fixture_js_1.bindRatePlanMember)(options),
            'drafts',
        ]),
        // A typed customer code is never a party: Generate needs a link.
        [
            'text customer with drafts',
            unbound.authored,
            {
                ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)(),
                roles: {
                    ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)().roles,
                    customer: (0, role_binding_fixture_js_1.field)('agreement_customer_code'),
                },
            },
            'drafts',
        ],
        [
            'text customer, quote only',
            (0, role_binding_fixture_js_1.patchedFixture)().authored,
            headerMember({
                roles: {
                    ...headerMember().roles,
                    customer: (0, role_binding_fixture_js_1.field)('agreement_customer_code'),
                },
            }),
            'header',
        ],
        [
            'taxed invoice without tax codes',
            taxed.authored,
            (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ posting: true }),
            'drafts',
        ],
        // Slice 1b: possession on the tracked slot, with and without an
        // early-return rule; on a scheduled slot it is refused (R7).
        [
            'booking possession',
            (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession: {}, unbound: true }).authored,
            (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
            'drafts',
        ],
        [
            'booking possession, agreed end on early return',
            (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession: {}, unbound: true }).authored,
            (0, billing_drafts_fixture_js_1.bindRatePlanMember)({
                possession: { earlyReturn: { bill: 'agreedEnd' } },
            }),
            'drafts',
        ],
        [
            'booking possession on a scheduled slot',
            (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({
                possession: { fulfilment: 'scheduled' },
                unbound: true,
            }).authored,
            (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
            'drafts',
        ],
    ];
    let accepted = 0;
    for (const [name, base, member, kind] of candidates) {
        const built = bind(base, member);
        if (built.status !== 'applied')
            continue;
        accepted += 1;
        const compiled = kind === 'header'
            ? (0, role_binding_fixture_js_1.compileRoleBinding)(built.authored, built.permissionBindings)
            : (0, open_item_fixture_js_1.compileOpenItems)(built.authored, built.permissionBindings);
        strict_1.default.equal(compiled.status, 'compiled', `${name}: an accepted binding must compile: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`);
    }
    strict_1.default.equal(accepted, 7, 'the seven well-formed bindings are accepted');
});
// ------------------------------------------------------------------ A7
const INVALID = 'CUSTOMIZE_BILLING_BINDING_INVALID';
const unboundBase = () => (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored;
const taxedBase = () => (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true, tax: 'receivable' }).authored;
const withField = (base, entity, spec) => {
    const result = bind(base, { kind: 'addField', entity, field: spec });
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const member = (overrides = {}) => ({
    ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)(),
    ...overrides,
});
const roles = (overrides) => ({
    roles: { ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)().roles, ...overrides },
});
const plan2 = {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: {
        ...unboundBase().billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN),
        version: '2',
    },
};
const REFUSALS = [
    {
        row: 'R1 plan version absent',
        base: unboundBase,
        members: [member({ plan: { id: billing_drafts_fixture_js_1.WEEKLY_PLAN, version: '9' } })],
        message: 'Choose a rate plan version you added.',
    },
    {
        row: 'R2 a tenant-shared record type',
        base: unboundBase,
        members: [member({ billedType: open_item_fixture_js_1.ACCOUNT })],
        message: 'Choose a company-owned record type you built.',
    },
    {
        row: 'R2 a built-in record type',
        base: unboundBase,
        members: [member({ billedType: `${role_binding_fixture_js_1.NS}:entity.sales_order` })],
        message: 'Choose a company-owned record type you built.',
    },
    {
        row: 'R3 a record type already billing',
        base: unboundBase,
        members: [
            member(),
            plan2,
            member({ plan: { id: billing_drafts_fixture_js_1.WEEKLY_PLAN, version: '2' }, timing: undefined }),
        ],
        message: `Agreement already bills under rate plan ${billing_drafts_fixture_js_1.WEEKLY_PLAN}. Changing a binding is not available yet.`,
    },
    {
        row: 'R14 timing on a bound plan version',
        base: unboundBase,
        members: [member(), member()],
        message: "Timing is part of the plan's price; add a new version of the plan with it.",
    },
    {
        row: 'R4 a typed customer code with drafts',
        base: unboundBase,
        members: [member(roles({ customer: (0, role_binding_fixture_js_1.field)('agreement_customer_code') }))],
        message: 'Choose a required customer link to the Account the invoice is addressed to.',
    },
    {
        row: 'R4 an optional customer, quote only',
        base: () => (0, role_binding_fixture_js_1.patchedFixture)().authored,
        members: [
            headerMember({
                roles: {
                    ...headerMember().roles,
                    customer: (0, role_binding_fixture_js_1.field)('agreement_opening_reading'),
                },
            }),
        ],
        message: 'Choose a required customer link or a required customer text field on Agreement.',
    },
    {
        row: 'R5 a currency that is not a currency field',
        base: unboundBase,
        members: [member(roles({ currency: (0, role_binding_fixture_js_1.field)('agreement_name') }))],
        message: 'Choose a currency field and a start and end date-time on Agreement.',
    },
    {
        row: 'R5 an end that is not a date-time',
        base: unboundBase,
        members: [member(roles({ end: (0, role_binding_fixture_js_1.field)('agreement_name') }))],
        message: 'Choose a currency field and a start and end date-time on Agreement.',
    },
    {
        row: 'R5 an optional quantity',
        base: unboundBase,
        members: [member(roles({ quantity: (0, role_binding_fixture_js_1.field)('agreement_opening_reading') }))],
        message: 'Choose a required number field on Agreement for the quantity.',
    },
    {
        row: 'R8 an invoice type that is not a receivable with lines',
        base: unboundBase,
        members: [member({ drafts: { documentType: open_item_fixture_js_1.ACCOUNT } })],
        message: 'Choose an invoice type: a receivable with lines.',
    },
    {
        row: 'R9 a posting role on an invoice without a role field',
        base: unboundBase,
        members: [
            member({
                drafts: {
                    documentType: open_item_fixture_js_1.NOTE,
                    lines: [
                        { componentId: 'time', roleId: 'northstar.ledger:role.revenue' },
                    ],
                },
            }),
        ],
        message: 'a posting role needs a line role field on the document type',
    },
    {
        row: 'R10 a tax code on an untaxed invoice',
        base: unboundBase,
        members: [
            member({
                drafts: {
                    documentType: open_item_fixture_js_1.NOTE,
                    lines: [{ componentId: 'time', taxCode: { code: 'GST' } }],
                },
            }),
        ],
        message: 'a tax code needs a taxed document type',
    },
    {
        row: 'R12 an owner-required field Generate cannot fill',
        base: () => withField(unboundBase(), open_item_fixture_js_1.NOTE, {
            label: 'Reference',
            type: 'text',
            required: true,
        }),
        members: [member()],
        message: 'Generate cannot fill Reference on Fee note. Charges can be drafted only into an invoice type whose other fields are optional.',
    },
    {
        row: 'R13 a derived ID already used',
        base: () => {
            const base = unboundBase();
            const read = base.permissions.find((p) => p.permissionId === permission('agreement_read'));
            base.permissions.push({
                ...read,
                permissionId: permission('agreement_billing_quote'),
            });
            return base;
        },
        members: [member()],
        code: 'CUSTOMIZE_DUPLICATE_LABEL',
        message: `Permission ${permission('agreement_billing_quote')} already exists.`,
    },
    {
        row: 'R15 a bound plan its rules refuse',
        base: unboundBase,
        members: [
            member({
                timing: { time: { when: 'arrears', earlyEnd: 'prorateAndRefund' } },
            }),
        ],
        message: `Rate plan ${billing_drafts_fixture_js_1.WEEKLY_PLAN}: An early-end rule applies only to an advance component`,
    },
    {
        row: 'R17 a terms field too short for a rate table',
        base: () => withField(unboundBase(), AGREEMENT, {
            label: 'Billing proposal',
            type: 'text',
        }),
        members: [member()],
        message: 'Billing proposal on Agreement is too short to hold a rate table; it must allow 4000 characters.',
    },
];
for (const refusal of REFUSALS)
    (0, node_test_1.default)(`refuses ${refusal.row} in plain words`, () => {
        const result = bind(refusal.base(), ...refusal.members);
        strict_1.default.ok(result.status === 'refused', JSON.stringify(result));
        strict_1.default.equal(result.code, refusal.code ?? INVALID);
        strict_1.default.equal(result.message, refusal.message);
        strict_1.default.equal(result.patchIndex, refusal.members.length - 1);
    });
(0, node_test_1.default)('SALES-TAX-T3A: a charge without a tax code binds onto a taxed invoice', () => {
    const result = bind(taxedBase(), member());
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
});
(0, node_test_1.default)('refuses R16 author-supplied IDs; R18 (slice 1b) now parses booking possession', () => {
    const recorded = customization.preparePatchForRecording(parse(member()));
    strict_1.default.ok(recorded.kind === 'bindRatePlan' && recorded.ids);
    strict_1.default.equal(recorded.ids.stem, 'agreement');
    strict_1.default.equal(customization.authoredBindingIdsProblem(recorded), 'Billing IDs are assigned when the change is saved.');
    strict_1.default.equal(customization.authoredBindingIdsProblem({
        kind: 'changeSet',
        patches: [plan2, recorded],
    }), 'Billing IDs are assigned when the change is saved.');
    strict_1.default.equal(customization.authoredBindingIdsProblem(parse(member())), null);
    // Slice 1b adds the variant: it parses, and an unknown key in it does not.
    const possession = customization.parseCustomizationPatch(member({ source: { kind: 'bookingPossession', slotId: billing_drafts_fixture_js_1.POSSESSION_SLOT } }));
    strict_1.default.equal(possession.status, 'parsed', JSON.stringify(possession));
    strict_1.default.equal(customization.parseCustomizationPatch(member({
        source: {
            kind: 'bookingPossession',
            slotId: billing_drafts_fixture_js_1.POSSESSION_SLOT,
            quantity: 1,
        },
    })).status, 'invalid');
    const recordedPossession = customization.preparePatchForRecording(parse((0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} })));
    strict_1.default.ok(recordedPossession.kind === 'bindRatePlan');
    strict_1.default.equal(recordedPossession.ids?.usageQueryId, `${role_binding_fixture_js_1.NS}:query.custom_agreement_bookings`, 'possession records the owner bookings read it bills from');
    // Recording is idempotent and replay never re-derives.
    strict_1.default.deepEqual(customization.preparePatchForRecording(recorded), recorded);
});
// ------------------------------------------------------- A4 (slice 1b)
const POSSESSION_BASE = (possession = {}) => (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession, unbound: true }).authored;
const POSSESSION_SOURCE = {
    kind: 'evidenceQuery',
    queryId: `${role_binding_fixture_js_1.NS}:query.custom_agreement_bookings`,
    protocol: 'northstar.evidence:protocol.service_use_v1',
    subjectId: billing_drafts_fixture_js_1.POSSESSION_SLOT,
};
(0, node_test_1.default)('booking possession binds the tracked slot', () => {
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession: {} });
    // Everything but the source is what the agreed-dates member writes on the
    // same release: possession changes what is measured, nothing else.
    const interval = bind(POSSESSION_BASE(), {
        ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
        source: { kind: 'agreedInterval' },
    });
    strict_1.default.ok(interval.status === 'applied', JSON.stringify(interval));
    const planOf = (a) => a.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN);
    strict_1.default.deepEqual(planOf(built.authored).bindings.arrearsSource, POSSESSION_SOURCE, 'the plan bills the tracked slot through the owner bookings read');
    strict_1.default.equal(planOf(built.authored).serviceUnit, billing_drafts_fixture_js_1.POSSESSION_UNIT);
    const withoutSource = (a) => {
        const copy = structuredClone(a);
        delete planOf(copy).bindings.arrearsSource;
        return copy;
    };
    const left = withoutSource(built.authored);
    const right = withoutSource(interval.authored);
    for (const key of new Set([...Object.keys(left), ...Object.keys(right)]))
        strict_1.default.equal((0, index_js_1.canonicalize)(left[key] ?? null), (0, index_js_1.canonicalize)(right[key] ?? null), `possession writes ${key} exactly as the agreed-dates binding`);
    // The usage read is the slot member's, reading the evidence query.
    const usage = built.authored.queries.find((q) => q.queryId === POSSESSION_SOURCE.queryId);
    strict_1.default.equal(usage.readModel.queries.owner.targetId, `${role_binding_fixture_js_1.NS}:query.custom_agreement_get`);
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(built.authored, built.bindings);
    strict_1.default.equal(compiled.status, 'compiled', `a member-built possession binding compiles: ${JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics)}`);
});
(0, node_test_1.default)('an early-return rule is carried onto the plan and compiles', () => {
    const earlyReturn = {
        bill: 'agreedEnd',
        minimumTerm: { period: 'day', count: 3 },
    };
    const built = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession: { earlyReturn } });
    const plan = built.authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN);
    strict_1.default.deepEqual(plan.bindings.arrearsSource, {
        ...POSSESSION_SOURCE,
        earlyReturn,
    });
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(built.authored, built.bindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
});
const R7 = 'Choose a tracked booking slot that Agreement owns, in each.';
const POSSESSION_REFUSALS = [
    {
        row: 'R6 a quantity field beside possession',
        base: () => POSSESSION_BASE(),
        member: {
            ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
            roles: {
                ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }).roles,
                quantity: (0, role_binding_fixture_js_1.field)('agreement_name'),
            },
        },
        message: 'Booking possession bills the quantity booked; remove the quantity field.',
    },
    {
        row: 'R7 a scheduled slot (no hand-over or return)',
        base: () => POSSESSION_BASE({ fulfilment: 'scheduled' }),
        member: (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
        message: R7,
    },
    {
        row: 'R7 a slot the type does not own',
        base: () => POSSESSION_BASE(),
        member: {
            ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
            source: {
                kind: 'bookingPossession',
                slotId: `${role_binding_fixture_js_1.NS}:slot.custom_agreement_other`,
            },
        },
        message: R7,
    },
    {
        row: 'R7 a slot in another unit than the plan',
        base: () => {
            const base = POSSESSION_BASE();
            base.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN).serviceUnit = 'agreement';
            return base;
        },
        member: (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
        message: 'Choose a tracked booking slot that Agreement owns, in agreement.',
    },
    {
        row: 'R7 a type with no booking slot',
        base: () => (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored,
        member: (0, billing_drafts_fixture_js_1.bindRatePlanMember)({ possession: {} }),
        message: 'Choose a tracked booking slot that Agreement owns, in agreement.',
    },
];
for (const refusal of POSSESSION_REFUSALS)
    (0, node_test_1.default)(`refuses ${refusal.row} in plain words`, () => {
        const result = bind(refusal.base(), refusal.member);
        strict_1.default.ok(result.status === 'refused', JSON.stringify(result));
        strict_1.default.equal(result.code, INVALID);
        strict_1.default.equal(result.message, refusal.message);
    });
(0, node_test_1.default)('preview says possession bills the hand-over to its return, one booking per record', () => {
    const sentence = (possession) => customization
        .renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(POSSESSION_BASE(possession)),
        to: (0, index_js_1.normalizeApplicationPackage)((0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession }).authored),
        storage: [],
    })
        .text.split('\n')
        .find((l) => l.includes('Bills “Agreement”'));
    const plain = sentence({});
    strict_1.default.match(plain, /Bills “Agreement” under rate plan “agreement-weekly” version 1, from the hand-over of the booked “Equipment” to its return \(one booking per “Agreement”\), in cycles, from the agreed “Starts at” to “Ends at” \(America\/Edmonton\)\. Reads the customer from “Customer” and the currency from “Currency”\. An early return bills only the time held\./u);
    strict_1.default.match(sentence({ earlyReturn: { bill: 'agreedEnd' } }), /An early return still bills to the agreed end\./u);
    strict_1.default.match(sentence({
        earlyReturn: {
            bill: 'actualEnd',
            minimumTerm: { period: 'day', count: 2 },
        },
    }), /An early return bills to the return and for at least 2 day\(s\)\./u);
});
// ------------------------------------------------------------------ preview
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application');
(0, node_test_1.default)('preview names the actions, the two relaxed fields, when each charge bills and the roles with all permissions', async () => {
    const base = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored;
    // This release has staff roles: Admin holds all permissions, the other
    // role a list, which Customize cannot extend yet.
    strict_1.default.ok(Array.isArray(base.staffRoles) && base.staffRoles.length > 1);
    const candidate = await customization.compileInSandbox({
        acknowledgement,
        base,
        chain: [
            parse(member({
                drafts: { documentType: open_item_fixture_js_1.NOTE },
                timing: { time: { when: 'advance', earlyEnd: 'keepPaidPeriod' } },
            })),
        ],
        tip: customization.serializeRelease(tip),
    });
    strict_1.default.ok(candidate.status === 'compiled', JSON.stringify(candidate.status === 'compiled' ? null : candidate));
    const sentence = candidate.steps
        .at(-1)
        .rendered.lines.find((l) => l.startsWith('Bills “Agreement”'));
    strict_1.default.equal(sentence, `Bills “Agreement” under rate plan “${billing_drafts_fixture_js_1.WEEKLY_PLAN}” version 1, from the agreed “Starts at” to “Ends at” (America/Edmonton).` +
        ' Reads the customer from “Customer” and the currency from “Currency”.' +
        ' Adds actions “Publish prices”, “Override price”, “Assign price” and “Generate charges” (drafts “Fee note”).' +
        ' Makes “Name” on Fee note and “Line number” on its lines optional so charges can be drafted.' +
        ' Once this is live and priced, “Generate charges” on an existing “Agreement” drafts these charges for its earlier dates too.' +
        ' An existing “Agreement” already billed for those dates under a rate plan that is no longer bound is refused, with all its charges, until that invoice is voided or that rate plan is bound again.' +
        ' “time” bills in advance; an early end keeps the paid period.' +
        ' Who can use them: “Admin” (all permissions). Other roles cannot be given them yet.' +
        ' A person confirms each of these actions, also when the assistant proposes it.', 'the preview names exactly who can use the new actions');
});
(0, node_test_1.default)('preview says when each charge bills: arrears when unstated, refund on early end', () => {
    const from = (0, index_js_1.normalizeApplicationPackage)((0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored);
    // Wording only: the timing is set on the normalized definition, past the
    // authoring rules (giving time back needs its button to compile).
    const render = (timing) => {
        const authored = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true }).authored;
        const plan = authored.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN);
        delete plan.components[0].timing;
        delete plan.bindings.arrearsSource;
        const to = structuredClone((0, index_js_1.normalizeApplicationPackage)(authored));
        if (timing) {
            const normalized = to.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN);
            normalized.components[0].timing = timing;
        }
        return customization.renderReleaseDiff({
            diff: { changes: [] },
            from,
            to: to,
            storage: [],
        }).text;
    };
    strict_1.default.match(render(), /“time” bills in arrears\./u);
    strict_1.default.match(render({ when: 'advance', earlyEnd: 'prorateAndRefund' }), /“time” bills in advance; an early end gives back what was not used: /u);
});
(0, node_test_1.default)('preview lists each drafted charge with its posting role and tax code', () => {
    const to = (0, index_js_1.normalizeApplicationPackage)((0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ member: true, ...DRAFTS[2] }).authored);
    const from = (0, index_js_1.normalizeApplicationPackage)((0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true, ...DRAFTS[2] }).authored);
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from,
        to,
        storage: [],
    }).text;
    strict_1.default.match(text, /\(drafts “Fee note”: time → posting role Revenue, tax GST\)/u);
});
// ------------------------------------------------------------------ A9
function replay(target, source, change) {
    const chain = [parse(change)];
    return customization.compileCustomizationCandidate({
        acknowledgement,
        base: target,
        chain,
        parent: tip,
        upgradeReplay: true,
        origins: [{ patchId: '1', differentBase: true, parent: source }],
    });
}
(0, node_test_1.default)('bindRatePlan replays verbatim; retired type is RETIRED_TARGET; taken ID is ID_COLLISION', async () => {
    const source = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ unbound: true }).authored;
    // A member recorded under an earlier stem rule replays with its recorded
    // IDs: replay never re-derives them.
    const derived = customization.deriveBindingIds(parse(member()), 'agreement_v0');
    const recorded = {
        ...member(),
        ids: { ...derived, termsFieldId: (0, role_binding_fixture_js_1.field)('agreement_billing_proposal') },
    };
    const compatible = await customization.compileInSandbox({
        acknowledgement,
        base: structuredClone(source),
        chain: [parse(recorded)],
        origins: [{ patchId: '1', differentBase: true, parent: source }],
        tip: customization.serializeRelease(tip),
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(compatible.status === 'compiled', JSON.stringify(compatible.status === 'compiled' ? null : compatible));
    const replayed = JSON.parse(new TextDecoder().decode(customization.parseSerializedRelease(compatible.steps.at(-1).release)
        .normalizedDefinitionBytes));
    const operations = new Set(replayed.operations.map((o) => o.operationId));
    for (const operationId of [
        derived.publishOperationId,
        derived.generateOperationId,
    ])
        strict_1.default.ok(operations.has(operationId), `replays verbatim: ${operationId} is the recorded ID`);
    // The record Task and its step replay under the recorded Generate ID too.
    const taskId = derived.generateOperationId.replace(':operation.', ':action.');
    const stepId = derived.generateOperationId.replace(':operation.', ':step.');
    const replayedText = JSON.stringify(replayed);
    strict_1.default.ok(replayedText.includes(JSON.stringify(taskId)), `Task ${taskId}`);
    strict_1.default.ok(replayedText.includes(JSON.stringify(stepId)), `step ${stepId}`);
    strict_1.default.ok(!replayedText.includes(billing_drafts_fixture_js_1.GENERATE.replace(':operation.', ':action.')), 'replay never re-derives the Task ID');
    strict_1.default.ok(!operations.has(billing_drafts_fixture_js_1.GENERATE), 'replay never re-derives the IDs');
    const retired = structuredClone(source);
    retired.entities.find((e) => e.entityId === AGREEMENT).lifecycle = 'retired';
    const gone = replay(retired, source, recorded);
    strict_1.default.ok(gone.status === 'replayConflict', JSON.stringify(gone));
    strict_1.default.ok(gone.findings.some((f) => f.code === 'RETIRED_TARGET' && f.subject === AGREEMENT), JSON.stringify(gone.findings));
    const taken = structuredClone(source);
    const read = taken.permissions.find((p) => p.permissionId === permission('agreement_read'));
    taken.permissions.push({
        ...read,
        permissionId: derived.quotePermissionId,
    });
    const collision = replay(taken, source, recorded);
    strict_1.default.ok(collision.status === 'replayConflict', JSON.stringify(collision));
    strict_1.default.ok(collision.findings.some((f) => f.code === 'ID_COLLISION' && f.subject === derived.quotePermissionId), JSON.stringify(collision.findings));
});
// ---------------------------------------------- the owner's example change
(0, node_test_1.default)('the example change a person drafts in Customize binds and compiles', () => {
    // apps/api/scripts/examples/service-billing.json: a service order billed
    // per day onto an invoice, one change set (`corepack pnpm customize draft`).
    const change = JSON.parse((0, node_fs_1.readFileSync)('apps/api/scripts/examples/service-billing.json', 'utf8'));
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    delete base.staffRoles;
    const recorded = customization.preparePatchForRecording(parse(change));
    const built = customization.applyCustomizationPatches(base, [recorded]);
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built));
    const compiled = (0, role_binding_fixture_js_1.compileRoleBinding)(built.authored, built.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
    const generate = built.authored.operations.find((o) => o.operationId === `${role_binding_fixture_js_1.NS}:operation.custom_service_order_billing_generate`);
    strict_1.default.equal(generate?.confirmation, 'humanRequired');
});
