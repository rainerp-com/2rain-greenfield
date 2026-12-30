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
 * BILLING-MANY-1: an owner-built record type carries several named billing
 * bindings through the one Customize member bindRatePlan. The visual
 * builder's form and the AI drafter draft them from the one shared catalog
 * (byte-equal); each compiles with its own quote and prices, and one
 * Generate drafts them all; a second binding for the same time, under the
 * same name, the same plan, another customer, currency or invoice type is
 * refused in plain words.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const billing_binding_js_1 = require("../../packages/customization/src/billing-binding.js");
const billing_js_2 = require("../../packages/compiler/src/billing.js");
const billing_evidence_js_1 = require("../../packages/canonical-model/src/billing-evidence.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const parse = (input) => customization.CustomizationPatchSchema.parse(input);
const INVALID = 'CUSTOMIZE_BILLING_BINDING_INVALID';
const OPTIONS = {
    posting: true,
    lines: [{ componentId: 'time', roleId: 'northstar.ledger:role.revenue' }],
    fees: {
        lines: [
            { componentId: 'cleaning', roleId: 'northstar.ledger:role.other_income' },
        ],
    },
};
const addFees = {
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: billing_drafts_fixture_js_1.feesPlan,
};
/** The release with the time binding only, before any fees plan. */
function withTimeBindingOnly() {
    const unbound = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...OPTIONS, unbound: true }).authored;
    const r = customization.applyCustomizationPatches(unbound, [
        parse((0, billing_drafts_fixture_js_1.bindRatePlanMember)(OPTIONS)),
    ]);
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    return r.authored;
}
/** The same with the fees plan listed, ready for a second binding. */
function withTimeBinding() {
    const r = customization.applyCustomizationPatches(withTimeBindingOnly(), [
        parse(addFees),
    ]);
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    return r.authored;
}
const bindOver = (base, member) => customization.applyCustomizationPatches(base, [parse(member)]);
(0, node_test_1.default)('a second, named binding applies beside the first with its own IDs and prices, and joins its one Generate', () => {
    const r = bindOver(withTimeBinding(), (0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS));
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const authored = r.authored;
    const plans = authored.billingPlans;
    const time = plans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN).bindings;
    const fees = plans.find((p) => p.id === billing_drafts_fixture_js_1.FEES_PLAN).bindings;
    strict_1.default.ok(time && fees, 'both plans must stay bound');
    strict_1.default.equal(fees.quoteQueryId, `${role_binding_fixture_js_1.NS}:query.custom_agreement_fees_billing_quote`);
    strict_1.default.equal(fees.termsFieldId, `${role_binding_fixture_js_1.NS}:field.custom_agreement_fees_billing_proposal`);
    strict_1.default.equal(fees.drafts.generateOperationId, billing_drafts_fixture_js_1.GENERATE, 'a named binding joins the record type’s one Generate (its charges missed otherwise)');
    strict_1.default.equal(time.drafts.generateOperationId, billing_drafts_fixture_js_1.GENERATE);
    strict_1.default.equal(fees.drafts.documentEntityId, open_item_fixture_js_1.NOTE);
    strict_1.default.equal(time.drafts.documentEntityId, open_item_fixture_js_1.NOTE);
    const labels = authored.operations
        .filter((o) => String(o.label).startsWith('Generate'))
        .map((o) => o.label);
    strict_1.default.deepEqual(labels, ['Generate charges']);
    // No grant beyond the first binding's: only its quote and terms copies.
    const before = withTimeBinding();
    const ids = (a) => a.permissions.map((p) => p.permissionId);
    strict_1.default.deepEqual(ids(authored).filter((p) => !ids(before).includes(p)), [
        `${role_binding_fixture_js_1.NS}:permission.custom_agreement_fees_billing_quote`,
        `${role_binding_fixture_js_1.NS}:permission.custom_agreement_fees_billing_publish`,
    ]);
    // The page keeps its one Task, and the first plan's bytes do not move.
    const tasks = (a) => JSON.stringify(a.surfaces).split('custom_agreement_billing_generate')
        .length;
    strict_1.default.equal(tasks(authored), tasks(before));
    strict_1.default.deepEqual(plans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN), before.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN));
    strict_1.default.deepEqual(authored.operations
        .filter((o) => String(o.operationId).includes('agreement_fees_billing'))
        .map((o) => o.label), ['Publish fees prices', 'Override fees price', 'Assign fees price']);
    strict_1.default.ok(authored.operations.some((o) => o.operationId === (0, role_binding_fixture_js_1.operation)('agreement_fees_billing_publish')));
});
(0, node_test_1.default)('both bindings compile into one application', () => {
    const compiled = (0, billing_drafts_fixture_js_1.billingDraftsApplication)(OPTIONS);
    strict_1.default.ok(compiled, 'the two-binding release must compile');
});
(0, node_test_1.default)('the second binding is drafted from the one catalog the screen form and the AI drafter share, byte-equal', () => {
    const base = withTimeBinding();
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(base)).ratePlanBindings;
    const agreement = targets.billedTypes.find((t) => t.entityId === `${role_binding_fixture_js_1.NS}:entity.custom_agreement`);
    strict_1.default.deepEqual(agreement.boundAs, ['']);
    strict_1.default.ok(targets.plans.some((p) => p.id === billing_drafts_fixture_js_1.FEES_PLAN));
    strict_1.default.ok(!targets.plans.some((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN));
    const typed = (0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS);
    const choice = { ...typed };
    delete choice.schemaVersion;
    const drafted = customization.draftRatePlanBinding(targets, choice);
    strict_1.default.equal(JSON.stringify(drafted), JSON.stringify(typed));
    // Unnamed, the drafter refuses it before apply, naming the way out.
    const unnamed = { ...choice };
    delete unnamed.binding;
    strict_1.default.throws(() => customization.draftRatePlanBinding(targets, unnamed), /Agreement is billed already; name this binding, such as "fees", to bill it a second way\./u);
});
const REFUSALS = [
    {
        row: 'an unnamed second binding',
        member: { ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS), binding: undefined },
        message: 'Agreement already bills under rate plan agreement-weekly. Name this binding, such as "fees", to bill it a second way.',
    },
    {
        row: 'a second binding of the same plan under a name',
        member: {
            ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)(OPTIONS),
            binding: 'again',
            timing: undefined,
        },
        message: 'Agreement already bills under rate plan agreement-weekly as "again". Changing a binding is not available yet.',
    },
    {
        row: 'another customer',
        member: {
            ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS),
            roles: {
                ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS).roles,
                customer: `${role_binding_fixture_js_1.NS}:field.custom_agreement_customer_code`,
            },
            drafts: undefined,
        },
        message: 'Every binding on Agreement bills the same customer; choose the customer its other binding reads.',
    },
];
for (const refusal of REFUSALS)
    (0, node_test_1.default)(`refuses ${refusal.row} in plain words`, () => {
        const r = bindOver(withTimeBinding(), refusal.member);
        strict_1.default.ok(r.status === 'refused', JSON.stringify(r).slice(0, 400));
        strict_1.default.equal(r.code, INVALID);
        strict_1.default.equal(r.message, refusal.message);
    });
(0, node_test_1.default)('refuses a second binding under a name already used', () => {
    const r = bindOver(withTimeBinding(), (0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS));
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const more = customization.applyCustomizationPatches(r.authored, [
        parse({
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: { ...billing_drafts_fixture_js_1.feesPlan, id: 'agreement-fees-2' },
        }),
        parse({
            ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS),
            plan: { id: 'agreement-fees-2', version: '1' },
        }),
    ]);
    strict_1.default.ok(more.status === 'refused', JSON.stringify(more).slice(0, 400));
    strict_1.default.equal(more.message, 'Agreement already bills under rate plan agreement-fees as "fees". Changing a binding is not available yet.');
});
// ------------------------------------------------- fix round 1: D1 to D3, L4
const SECOND = 'agreement-weekly-2';
const TIME_TWICE = `Agreement's time is already billed by rate plan ${billing_drafts_fixture_js_1.WEEKLY_PLAN}; a second time charge would bill the same days twice. Put both rates in one plan.`;
const addPlan = (ratePlan) => ({
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan,
});
const choiceOf = (member) => {
    const choice = { ...member };
    delete choice.schemaVersion;
    return choice;
};
const targetsOf = (authored) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authored)).ratePlanBindings;
for (const binding of ['new', undefined])
    (0, node_test_1.default)(`time beside time is refused, ${binding ? 'named' : 'unnamed: never advised to name it'} (apply and the drafter)`, () => {
        const added = customization.applyCustomizationPatches(withTimeBinding(), [
            parse(addPlan({ ...billing_drafts_fixture_js_1.weeklyPlan, id: SECOND })),
        ]);
        strict_1.default.ok(added.status === 'applied', JSON.stringify(added).slice(0, 400));
        const base = added.authored;
        const member = {
            ...(0, billing_drafts_fixture_js_1.bindRatePlanMember)(OPTIONS),
            ...(binding && { binding }),
            plan: { id: SECOND, version: '1' },
        };
        const r = bindOver(base, member);
        strict_1.default.equal(r.status === 'refused' ? r.message : r.status, TIME_TWICE, 'the same days must never be billed under two plans (double billing)');
        strict_1.default.throws(() => customization.draftRatePlanBinding(targetsOf(base), choiceOf(member)), { message: TIME_TWICE });
    });
(0, node_test_1.default)('the double-billing check: time once, one meter once, one fee once', () => {
    const work = (planId, more = {}) => ({
        planId,
        time: false,
        streams: [],
        fees: [],
        ...more,
    });
    const time = { time: true };
    const ask = (next, other) => (0, billing_binding_js_1.billedTwiceProblem)('Agreement', work('b', next), [work('a', other)]);
    strict_1.default.match(String(ask(time, time)), /same days twice/u);
    strict_1.default.equal(ask({ streams: ['km'] }, { streams: ['h', 'km'] }), "Agreement's meter km is already billed by rate plan a; a second charge on it would bill the same readings twice.");
    strict_1.default.equal(ask({ streams: ['km'] }, { ...time, streams: ['h'] }), null);
    strict_1.default.equal(ask({ fees: ['rent'] }, { fees: ['cleaning', 'rent'] }), "Agreement's fee rent is already billed by rate plan a; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.");
    strict_1.default.equal(ask({ ...time, fees: ['rent'] }, { fees: ['cleaning'] }), null);
});
// Fix round 2 (B2, ruled): the case that let two slots bind twice is turned
// around; with one of the slots unused, nothing could ever be drafted.
(0, node_test_1.default)('time beside time is refused whatever the slots: two different tracked slots too (apply and the drafter)', () => {
    const options = { ...OPTIONS, possession: { attachment: true } };
    const base = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...options, unbound: true }).authored;
    const first = (0, billing_drafts_fixture_js_1.bindRatePlanMember)(options);
    const r = customization.applyCustomizationPatches(base, [first, addPlan({ ...billing_drafts_fixture_js_1.weeklyPlan, id: SECOND, serviceUnit: 'each' })].map(parse));
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const targets = targetsOf(r.authored);
    for (const slotId of [billing_drafts_fixture_js_1.ATTACHMENT_SLOT, billing_drafts_fixture_js_1.POSSESSION_SLOT]) {
        const member = {
            ...first,
            binding: 'attachment',
            plan: { id: SECOND, version: '1' },
            source: { kind: 'bookingPossession', slotId },
        };
        const second = bindOver(r.authored, member);
        strict_1.default.equal(second.status === 'refused' ? second.message : second.status, TIME_TWICE);
        strict_1.default.throws(() => customization.draftRatePlanBinding(targets, choiceOf(member)), { message: TIME_TWICE });
    }
});
for (const [kind, occurrence] of [
    ['one-off', billing_drafts_fixture_js_1.feesPlan.components[0].occurrence],
    [
        'recurring',
        {
            kind: 'recurring',
            cadence: { kind: 'fixedDays', days: 7 },
            fixedFeeDuringPause: 'continue',
        },
    ],
])
    for (const same of [true, false])
        (0, node_test_1.default)(`a second ${kind} fee with ${same ? 'the same component ID is refused' : 'its own component ID is accepted'} (apply and the drafter)`, () => {
            const plan = (id, componentId) => ({
                ...billing_drafts_fixture_js_1.feesPlan,
                id,
                components: [
                    { ...billing_drafts_fixture_js_1.feesPlan.components[0], id: componentId, occurrence },
                ],
            });
            const lines = (componentId) => [
                { componentId, roleId: 'northstar.ledger:role.other_income' },
            ];
            const component = same ? 'cleaning' : 'insurance';
            const base = customization.applyCustomizationPatches(withTimeBindingOnly(), [
                parse(addPlan(plan(billing_drafts_fixture_js_1.FEES_PLAN, 'cleaning'))),
                parse((0, billing_drafts_fixture_js_1.bindFeesMember)({ ...OPTIONS, fees: { lines: lines('cleaning') } })),
                parse(addPlan(plan('agreement-fees-2', component))),
            ]);
            strict_1.default.ok(base.status === 'applied', JSON.stringify(base).slice(0, 400));
            const member = {
                ...(0, billing_drafts_fixture_js_1.bindFeesMember)({ ...OPTIONS, fees: { lines: lines(component) } }),
                binding: 'more_fees',
                plan: { id: 'agreement-fees-2', version: '1' },
            };
            const targets = targetsOf(base.authored);
            const r = bindOver(base.authored, member);
            if (!same) {
                strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
                strict_1.default.ok(customization.draftRatePlanBinding(targets, choiceOf(member)));
                return;
            }
            const message = `Agreement's fee cleaning is already billed by rate plan ${billing_drafts_fixture_js_1.FEES_PLAN}; a second fee with the same ID would bill it twice. If it is a different fee, give it its own ID in the plan.`;
            strict_1.default.equal(r.status === 'refused' ? r.message : r.status, message, 'one service and charge component must never be billed under two plans (the same fee twice)');
            strict_1.default.throws(() => customization.draftRatePlanBinding(targets, choiceOf(member)), { message });
        });
(0, node_test_1.default)('one binding’s refusal is worded; a lost connection or a pool timeout stays a system error', () => {
    const PLAN = 'agreement-fees';
    const worded = (error) => (0, billing_generate_js_1.bindingRefused)(error, PLAN);
    // What pg raises for these carries no code.
    for (const message of [
        'Connection terminated unexpectedly',
        'timeout exceeded when trying to connect',
        'Client has encountered a connection error and is not queryable',
    ]) {
        const failure = new Error(message);
        strict_1.default.equal(worded(failure), failure, 'a failure must never read as a billing answer');
    }
    for (const [error, why] of [
        [new Error('No published rate table'), 'no price is published for it yet'],
        [
            new Error('Missing effective rate table'),
            'no published price applies on the date it needs one',
        ],
        [
            new Error('Billing requires one identifiable actual engagement in its subject: none has use'),
            'no hand-over is recorded for this record yet, so its time cannot be worked out',
        ],
        [
            new billing_evidence_js_1.BillingReviewRefusal('billing.invalidServicePeriod', 'x'),
            'its end is not after its start, or its start moved past days already charged',
        ],
    ])
        strict_1.default.equal(worded(error).message, `Nothing was drafted. The charges under rate plan “${PLAN}” cannot be drafted: ${why}.`);
});
(0, node_test_1.default)('one plan carries both time rates, as the refusal advises: each is rated on its own', () => {
    const plan = {
        ...billing_drafts_fixture_js_1.weeklyPlan,
        slots: [
            { id: 'a', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'b', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: ['a', 'b'].map((slot) => ({
            kind: 'time',
            id: `time_${slot}`,
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'standard',
            rates: { day: slot },
        })),
        bindings: withTimeBinding().billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN).bindings,
    };
    delete plan.bindings.drafts;
    const at = (day) => new Date(Date.parse('2027-06-10T06:00:00.000Z') + day * 86_400_000).toISOString();
    const compiled = (0, terms_js_1.compileRatePlan)(plan);
    const reviewed = (0, arrears_js_1.reviewArrearsCharges)(compiled.plan, {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: 't',
        environmentId: 'e',
        companyId: 'c',
        serviceId: 's',
        sourceQueryId: 'q',
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'account',
        currency: 'CAD',
        serviceUnit: billing_drafts_fixture_js_1.weeklyPlan.serviceUnit,
        zone: 'America/Edmonton',
        anchor: at(0),
        periodStart: at(0),
        serviceEnd: at(7),
        asOf: at(8),
        basis: 'agreed',
        bands: [
            {
                id: 's',
                quantity: '1',
                intervals: [{ id: 's', revision: '1', start: at(0), end: at(7) }],
            },
        ],
        pauses: [],
        usage: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                publishedAt: '2020-01-01T00:00:00.000Z',
                version: 'a',
                planDigest: compiled.digest,
                currency: 'CAD',
                effectiveFrom: '2020-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: { a: '30', b: '4' },
            },
        ],
        assignments: [],
        allocations: [],
    });
    strict_1.default.ok(reviewed.status === 'due', JSON.stringify(reviewed));
    strict_1.default.deepEqual(reviewed.quote.lines.map((l) => [l.componentId, l.differenceCents]), [
        ['time_a', '21000'],
        ['time_b', '2800'],
    ]);
});
(0, node_test_1.default)('another currency is refused: one Generate drafts onto one invoice (apply and the drafter)', () => {
    const usd = {
        ...billing_drafts_fixture_js_1.feesPlan,
        id: 'agreement-fees-usd',
        currency: 'USD',
        slots: billing_drafts_fixture_js_1.feesPlan.slots.map((s) => ({ ...s, currency: 'USD' })),
    };
    const added = customization.applyCustomizationPatches(withTimeBinding(), [
        parse(addPlan(usd)),
    ]);
    strict_1.default.ok(added.status === 'applied', JSON.stringify(added).slice(0, 400));
    const base = added.authored;
    const member = {
        ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS),
        plan: { id: usd.id, version: '1' },
    };
    const message = 'Every binding on Agreement drafts onto one invoice in one currency; its other binding charges in CAD.';
    const r = bindOver(base, member);
    strict_1.default.equal(r.status === 'refused' ? r.message : r.status, message);
    strict_1.default.throws(() => customization.draftRatePlanBinding(targetsOf(base), choiceOf(member)), { message });
});
(0, node_test_1.default)('a record type given by name only: every permission a second binding adds is given by name only too', () => {
    const byName = (a) => new Map(a.permissions.map((p) => [
        p.permissionId,
        p.byNameOnly === true,
    ]));
    const marked = bindOver(withTimeBinding(), {
        kind: 'declarePermissionByName',
        permission: `${role_binding_fixture_js_1.NS}:permission.custom_agreement_read`,
        mark: 'byName',
    });
    strict_1.default.ok(marked.status === 'applied', JSON.stringify(marked).slice(0, 400));
    const base = marked.authored;
    const r = bindOver(base, (0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS));
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const before = byName(base);
    const after = byName(r.authored);
    strict_1.default.deepEqual([...after].filter(([id]) => !before.has(id)), [
        [`${role_binding_fixture_js_1.NS}:permission.custom_agreement_fees_billing_quote`, true],
        [`${role_binding_fixture_js_1.NS}:permission.custom_agreement_fees_billing_publish`, true],
    ], 'a second binding opened a by-name-only record type to every role with all permissions');
    // The first binding's grants, and every other permission, keep their mark.
    // (Generate's grant is the invoice type's create, so it follows that type.)
    for (const [id, mark] of before)
        strict_1.default.equal(after.get(id), mark, id);
    for (const suffix of ['quote', 'publish'])
        strict_1.default.equal(after.get(`${role_binding_fixture_js_1.NS}:permission.custom_agreement_billing_${suffix}`), true, suffix);
});
(0, node_test_1.default)('a shared Generate raises the reader floor; two plans of one record type may not have two Generates', () => {
    const authored = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)(OPTIONS).authored;
    const def = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)(def.billingPlans).floor, billing_js_1.BILLING_SHARED_GENERATE_SURFACE_READER, 'an older reader would draft the first plan only (a charge missed without a word)');
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)([def.billingPlans[0]]).floor <
        billing_js_1.BILLING_SHARED_GENERATE_SURFACE_READER, 'one binding keeps its reader');
    strict_1.default.equal((0, billing_js_2.billingBindingProblem)(def), undefined);
    const split = structuredClone(def);
    split.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.FEES_PLAN).bindings.drafts.generateOperationId = (0, role_binding_fixture_js_1.operation)('agreement_other_generate');
    strict_1.default.equal((0, billing_js_2.billingBindingProblem)(split), 'BILLING_DRAFT_TARGET_INVALID');
});
(0, node_test_1.default)('a binding name has at most 23 characters, and at the limit it binds, on the longest record type too', () => {
    const longest = 'twenty_three_characters';
    strict_1.default.equal(longest.length, 23);
    strict_1.default.ok(billing_binding_js_1.BindingNameSchema.safeParse(longest).success);
    strict_1.default.ok(!billing_binding_js_1.BindingNameSchema.safeParse(`${longest}s`).success);
    const r = bindOver(withTimeBinding(), {
        ...(0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS),
        binding: longest,
    });
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const ids = (0, billing_binding_js_1.deriveBindingIds)({
        billedType: `${role_binding_fixture_js_1.NS}:entity.custom_${'a'.repeat(40)}`,
        binding: longest,
        drafts: { documentType: open_item_fixture_js_1.NOTE },
    });
    strict_1.default.equal(ids.stem.length, 64);
});
(0, node_test_1.default)('the preview names the binding, its real buttons, the other plan and the shared invoice', () => {
    const definition = (authored) => (0, index_js_1.normalizeApplicationPackage)(authored);
    const render = (from, to) => customization.renderReleaseDiff({
        diff: { changes: [] },
        from: definition(from),
        to: definition(to),
        storage: [],
    }).text;
    const base = withTimeBinding();
    const r = bindOver(base, (0, billing_drafts_fixture_js_1.bindFeesMember)(OPTIONS));
    strict_1.default.ok(r.status === 'applied', JSON.stringify(r).slice(0, 400));
    const text = render(base, r.authored);
    for (const sentence of [
        'Bills “Agreement” as “Fees” under rate plan “agreement-fees” version 1',
        'Adds actions “Publish fees prices”, “Override fees price” and “Assign fees price”; “Generate charges” drafts these charges too (drafts “Fee note”: cleaning → posting role',
        '“Agreement” is also billed by rate plan “agreement-weekly”.',
        '“Generate charges” drafts every one of them onto the same “Fee note”: if one cannot be drafted, nothing is.',
        'the next “Generate charges” on an existing “Agreement” also drafts these charges for its earlier dates, even when its other charges are already invoiced.',
        'already billed for those dates under a rate plan that is no longer bound is refused, with all its charges, until that invoice is voided or that rate plan is bound again.',
    ])
        strict_1.default.ok(text.includes(sentence), `${sentence}\n---\n${text}`);
    strict_1.default.ok(!text.includes('billed in advance holds back'));
    const advance = structuredClone(r.authored);
    advance.billingPlans.find((p) => p.id === billing_drafts_fixture_js_1.WEEKLY_PLAN).components[0].timing = { when: 'advance', earlyEnd: 'keepPaidPeriod' };
    strict_1.default.ok(render(base, advance).includes('An invoice posts only once every charge on it is earned, so a charge billed in advance holds back the others on that invoice.'));
});
