"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * G1-ENGINE-ROLE-BINDING, compile side: billing binds to a tenant-built
 * record type whose customer is a link, whose start and end are Customize
 * logical date-times, and whose lines read every role from their header
 * through the parent relation. Each refusal that guards a silent harm (the
 * wrong customer, a shifted instant, a read that leaves the record) stays.
 */
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_role_sources_js_1 = require("../../packages/canonical-model/src/billing-role-sources.js");
const engine_role_source_js_1 = require("../../packages/canonical-model/src/engine-role-source.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const engine_role_reader_js_1 = require("../../packages/postgres-provider/src/engine-role-reader.js");
const helpers_js_1 = require("../compiler/helpers.js");
const role_binding_fixture_js_1 = require("../helpers/role-binding-fixture.js");
const firstParty = (authored) => (0, index_js_1.normalizeApplicationPackage)({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
});
const surfaceOf = (compiled) => {
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    if (compiled.status !== 'compiled')
        throw new Error('unreachable');
    const reference = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    return {
        payload: (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest),
        floor: reference.requiredRuntimeCapability.minimumVersion,
    };
};
/** The refusal a compile (or its normalization) gives, by code and rule. */
const refusal = (authored, bindings) => {
    try {
        const compiled = (0, role_binding_fixture_js_1.compileRoleBinding)(authored, bindings);
        return compiled.status === 'compiled'
            ? 'compiled'
            : compiled.diagnostics
                .map((d) => `${d.code} ${'rule' in d ? String(d.rule) : ''}`)
                .join('; ');
    }
    catch (error) {
        return String(error.diagnostics?.[0]?.code ??
            error);
    }
};
/** The fixture without the LINE plan and its queries, writes and grants. */
const withoutLinePlan = () => {
    const { authored, bindings } = (0, role_binding_fixture_js_1.roleBindingAuthored)();
    const ours = (id) => String(id).includes('agreement_line_billing_');
    authored.billingPlans = authored.billingPlans.filter((p) => p.id !== role_binding_fixture_js_1.LINE_PLAN);
    authored.queries = authored.queries.filter((q) => !ours(q.queryId));
    authored.operations = authored.operations.filter((o) => !ours(o.operationId));
    authored.permissions = authored.permissions.filter((p) => !ours(p.permissionId));
    return {
        authored,
        bindings: bindings.filter((b) => !ours(b.permissionId)),
    };
};
/** The fixture with the LINE plan bound to `roles` through `parent`. */
const withLineRoles = (roles, parent = (0, role_binding_fixture_js_1.query)('agreement_get')) => {
    const { authored, bindings } = withoutLinePlan();
    const fresh = (0, role_binding_fixture_js_1.roleBindingAuthored)().authored.billingPlans.find((p) => p.id === role_binding_fixture_js_1.LINE_PLAN);
    delete fresh.bindings;
    authored.billingPlans.push(fresh);
    (0, role_binding_fixture_js_1.bindPlan)(authored, bindings, role_binding_fixture_js_1.LINE_PLAN, 'agreement_lines', { ...role_binding_fixture_js_1.headerInterval, ...roles }, parent ?? undefined);
    return { authored, bindings };
};
(0, node_test_1.default)('G1: a tenant-built agreement bills on its customer link and logical date-times, and its lines read them from the header', () => {
    const { authored, bindings } = (0, role_binding_fixture_js_1.roleBindingAuthored)();
    const { payload, floor } = surfaceOf((0, role_binding_fixture_js_1.compileRoleBinding)((0, without_line_numbers_js_1.withoutNumberInputs)(authored), bindings));
    const parent = { relationId: role_binding_fixture_js_1.PARENT, queryId: (0, role_binding_fixture_js_1.query)('agreement_get') };
    strict_1.default.deepEqual(payload.billingRoleSources, [
        {
            planId: role_binding_fixture_js_1.HEADER_PLAN,
            version: '1',
            roles: {
                customer: { sourceId: role_binding_fixture_js_1.CUSTOMER, read: 'linkTarget' },
                currency: { sourceId: (0, role_binding_fixture_js_1.field)('agreement_currency'), read: 'value' },
                start: { sourceId: role_binding_fixture_js_1.STARTS, read: 'instant' },
                end: { sourceId: role_binding_fixture_js_1.ENDS, read: 'instant' },
            },
        },
        {
            planId: role_binding_fixture_js_1.LINE_PLAN,
            version: '1',
            roles: {
                customer: { sourceId: role_binding_fixture_js_1.CUSTOMER, read: 'linkTarget', parent },
                currency: {
                    sourceId: (0, role_binding_fixture_js_1.field)('agreement_currency'),
                    read: 'value',
                    parent,
                },
                start: { sourceId: role_binding_fixture_js_1.STARTS, read: 'instant', parent },
                end: { sourceId: role_binding_fixture_js_1.ENDS, read: 'instant', parent },
            },
        },
    ]);
    // Only the read is new: the calculation is unchanged, the floor rises.
    strict_1.default.equal(payload.billingCalculationVersion, billing_js_1.BILLING_CALCULATION_VERSION);
    strict_1.default.equal(floor, billing_js_1.BILLING_ROLE_SOURCE_READER);
    // The release loader admits exactly these reads at that floor.
    const def = firstParty(authored);
    const reads = (0, billing_role_sources_js_1.billingRoleBindings)(def);
    strict_1.default.ok(reads);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(payload.billingPlans, payload, floor, reads), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(payload.billingPlans, payload, floor - 1, reads), true, 'a release reading roles beyond the record below the role-source reader');
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(payload.billingPlans, payload, floor, []), true, 'a manifest carrying reads the definition does not resolve');
    const stripped = { ...payload };
    delete stripped.billingRoleSources;
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(payload.billingPlans, stripped, floor, reads), true, 'a manifest missing the reads the definition resolves');
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(payload.billingPlans, payload, floor, null), true, 'roles that no longer bind');
});
(0, node_test_1.default)('G1: a plan reading every role as a stored value of its record keeps its bytes, floor and runtime reads', () => {
    // B4r's shape: a required text customer code and raw instants.
    const { authored, bindings } = withoutLinePlan();
    const plan = authored.billingPlans.find((p) => p.id === role_binding_fixture_js_1.HEADER_PLAN);
    plan.bindings.agreedInterval.customerFieldId = (0, role_binding_fixture_js_1.field)('agreement_customer_code');
    authored.dateTimeFields = undefined;
    delete authored.dateTimeFields;
    const before = (0, terms_js_1.compileRatePlan)(plan).digest;
    const { payload, floor } = surfaceOf((0, role_binding_fixture_js_1.compileRoleBinding)((0, without_line_numbers_js_1.withoutNumberInputs)(authored), bindings));
    strict_1.default.equal('billingRoleSources' in payload, false);
    strict_1.default.ok(floor < billing_js_1.BILLING_ROLE_SOURCE_READER, String(floor));
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)(payload.billingPlans, []).floor <=
        Math.min(floor, billing_js_1.BILLING_ROLE_SOURCE_READER - 1));
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(plan).digest, before);
    strict_1.default.deepEqual((0, billing_role_sources_js_1.runtimeBillingRoles)(plan, []), {
        customer: { sourceId: (0, role_binding_fixture_js_1.field)('agreement_customer_code'), read: 'value' },
        currency: { sourceId: (0, role_binding_fixture_js_1.field)('agreement_currency'), read: 'value' },
        start: { sourceId: role_binding_fixture_js_1.STARTS, read: 'value' },
        end: { sourceId: role_binding_fixture_js_1.ENDS, read: 'value' },
    });
});
(0, node_test_1.default)('G1: the resolver finds a role on the record, on its link, and on its parent, and nowhere else', () => {
    const def = firstParty((0, role_binding_fixture_js_1.roleBindingAuthored)().authored);
    strict_1.default.equal((0, engine_role_source_js_1.parentRelationOf)(def, role_binding_fixture_js_1.LINES, role_binding_fixture_js_1.AGREEMENT)?.relationId, role_binding_fixture_js_1.PARENT);
    strict_1.default.equal((0, engine_role_source_js_1.parentRelationOf)(def, role_binding_fixture_js_1.AGREEMENT, role_binding_fixture_js_1.LINES), undefined);
    const on = (subject, id) => {
        const r = (0, engine_role_source_js_1.resolveEngineRoleSource)(def, subject, id);
        return r && [r.kind, r.holderEntityId, r.parentRelation?.relationId];
    };
    strict_1.default.deepEqual(on(role_binding_fixture_js_1.AGREEMENT, role_binding_fixture_js_1.CUSTOMER), ['link', role_binding_fixture_js_1.AGREEMENT, undefined]);
    strict_1.default.deepEqual(on(role_binding_fixture_js_1.AGREEMENT, role_binding_fixture_js_1.STARTS), ['field', role_binding_fixture_js_1.AGREEMENT, undefined]);
    strict_1.default.deepEqual(on(role_binding_fixture_js_1.LINES, role_binding_fixture_js_1.STARTS), ['field', role_binding_fixture_js_1.AGREEMENT, role_binding_fixture_js_1.PARENT]);
    strict_1.default.deepEqual(on(role_binding_fixture_js_1.LINES, role_binding_fixture_js_1.CUSTOMER), ['link', role_binding_fixture_js_1.AGREEMENT, role_binding_fixture_js_1.PARENT]);
    // A field of a record the subject only links to is not reached.
    strict_1.default.equal(on(role_binding_fixture_js_1.AGREEMENT, (0, role_binding_fixture_js_1.field)('account_name')), undefined);
    strict_1.default.equal(on(role_binding_fixture_js_1.LINES, (0, role_binding_fixture_js_1.field)('account_name')), undefined);
    // A header does not read its lines.
    strict_1.default.equal(on(role_binding_fixture_js_1.AGREEMENT, (0, role_binding_fixture_js_1.field)('agreement_lines_description')), undefined);
    strict_1.default.equal((0, engine_role_source_js_1.resolveEngineRoleSource)(def, role_binding_fixture_js_1.ACCOUNT, role_binding_fixture_js_1.CUSTOMER), undefined);
});
(0, node_test_1.default)('G1: the roles that would bill the wrong customer, at the wrong time or from outside the record are still refused', () => {
    const required = 'COMPILER_TYPE_INVALID BILLING_SOURCE_FIELDS_REQUIRED';
    const cases = [
        [
            'a header role with no declared parent get',
            withLineRoles({}, null),
            required,
        ],
        [
            'a parent get no role reads',
            (() => {
                const fixture = withoutLinePlan();
                fixture.authored.queries.find((q) => q.queryId === (0, role_binding_fixture_js_1.query)('agreement_billing_quote')).readModel.queries.parent = {
                    kind: 'queryReference',
                    schemaVersion: 'v6',
                    targetId: (0, role_binding_fixture_js_1.query)('agreement_get'),
                };
                return fixture;
            })(),
            required,
        ],
        [
            'a parent read through a get of another record type',
            withLineRoles({}, (0, role_binding_fixture_js_1.query)('account_get')),
            required,
        ],
        [
            'a field of a record the line only reaches through two links',
            withLineRoles({ customerFieldId: (0, role_binding_fixture_js_1.field)('account_name') }),
            required,
        ],
        [
            'a link as the currency',
            withLineRoles({ currencyFieldId: role_binding_fixture_js_1.CUSTOMER }),
            required,
        ],
        [
            'the same date-time as start and end',
            withLineRoles({ endFieldId: role_binding_fixture_js_1.STARTS }),
            required,
        ],
        [
            'an optional text field as the customer',
            withLineRoles({ customerFieldId: (0, role_binding_fixture_js_1.field)('agreement_billing_proposal') }),
            required,
        ],
        [
            "a line's link to its own header as the customer",
            withLineRoles({ customerFieldId: role_binding_fixture_js_1.PARENT }),
            required,
        ],
        [
            'a logical date-time billed in a zone spelled other than its canonical name',
            (() => {
                const fixture = withoutLinePlan();
                fixture.authored.billingPlans.find((p) => p.id === role_binding_fixture_js_1.HEADER_PLAN).bindings.agreedInterval.zone = 'US/Mountain';
                return fixture;
            })(),
            required,
        ],
        [
            'a logical date-time as the customer',
            withLineRoles({ customerFieldId: role_binding_fixture_js_1.STARTS }),
            'CANON_DATE_TIME_CONSUMER_UNSUPPORTED',
        ],
    ];
    for (const [name, { authored, bindings }, expected] of cases)
        strict_1.default.equal(refusal(authored, bindings), expected, name);
    // An optional link cannot name the billed customer.
    const optional = (0, role_binding_fixture_js_1.roleBindingAuthored)();
    optional.authored.relations.find((r) => r.relationId === role_binding_fixture_js_1.CUSTOMER).required = false;
    strict_1.default.equal(refusal(optional.authored, optional.bindings), required);
});
(0, node_test_1.default)('G1: a period meter reads its reading instants as logical date-times, as stored UTC instants', () => {
    const { authored, bindings } = (0, role_binding_fixture_js_1.patchedFixture)();
    const unit = 'northstar.app:capability.unit_h';
    authored.billingPlans = [
        {
            schemaVersion: 'v6',
            id: 'agreement-meter',
            version: '1',
            currency: 'CAD',
            serviceUnit: 'agreement',
            schedule: { kind: 'anniversary', months: 1 },
            slots: [
                { kind: 'money', id: 'rate', currency: 'CAD', scale: 2 },
                { kind: 'quantity', id: 'included', unit, scale: 1 },
            ],
            components: [
                {
                    id: 'overage',
                    kind: 'meter',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'standard',
                    streamId: 'hours',
                    unit,
                    overageRate: 'rate',
                    allowanceProration: 'none',
                    allowanceBasis: { kind: 'perCycle', quantity: 'included' },
                },
            ],
        },
    ];
    (0, role_binding_fixture_js_1.bindPlan)(authored, bindings, 'agreement-meter', 'agreement', role_binding_fixture_js_1.headerInterval);
    const plan = authored.billingPlans[0];
    plan.bindings.arrearsSource = {
        kind: 'periodMeter',
        streamId: 'hours',
        unit,
        openingReadingFieldId: (0, role_binding_fixture_js_1.field)('agreement_opening_reading'),
        closingReadingFieldId: (0, role_binding_fixture_js_1.field)('agreement_closing_reading'),
        openingInstantFieldId: role_binding_fixture_js_1.READ_FROM,
        closingInstantFieldId: role_binding_fixture_js_1.READ_TO,
    };
    const { payload } = surfaceOf((0, role_binding_fixture_js_1.compileRoleBinding)((0, without_line_numbers_js_1.withoutNumberInputs)(authored), bindings));
    const roles = payload.billingRoleSources[0].roles;
    strict_1.default.deepEqual(roles.openingInstant, {
        sourceId: role_binding_fixture_js_1.READ_FROM,
        read: 'instant',
    });
    strict_1.default.deepEqual(roles.closingInstant, {
        sourceId: role_binding_fixture_js_1.READ_TO,
        read: 'instant',
    });
    // A reading itself is never a date-time position.
    plan.bindings.arrearsSource.openingReadingFieldId = role_binding_fixture_js_1.READ_FROM;
    strict_1.default.equal(refusal(authored, bindings), 'CANON_DATE_TIME_CONSUMER_UNSUPPORTED');
});
(0, node_test_1.default)('G1: a role field the read did not return is refused, never read as no end', () => {
    // To an arrears plan a null end means "no end": a field the read omitted
    // (or withheld) must not arrive as one.
    const row = {
        archived: false,
        entityId: role_binding_fixture_js_1.AGREEMENT,
        recordId: 'agreement-1',
        revision: 1,
        values: { [role_binding_fixture_js_1.STARTS]: null },
    };
    for (const read of ['value', 'instant']) {
        strict_1.default.deepEqual((0, engine_role_reader_js_1.engineRoleValue)(row, { sourceId: role_binding_fixture_js_1.STARTS, read }), {
            value: null,
        });
        strict_1.default.throws(() => (0, engine_role_reader_js_1.engineRoleValue)(row, { sourceId: role_binding_fixture_js_1.ENDS, read }), { code: 'ENGINE_ROLE_SOURCE_INCOMPLETE' }, 'an absent end was read as no end');
    }
});
