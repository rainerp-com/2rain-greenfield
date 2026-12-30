"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.termsFor = exports.serviceValues = exports.explanation = exports.readQuote = exports.scopeParameter = exports.buyer = exports.advancePlan = exports.trackedSlot = exports.usageQuery = exports.timeMeterPlan = exports.meterPlan = exports.closingReading = exports.openingReading = exports.meterUnit = exports.currentBase = exports.plan = exports.publishPermission = exports.readPermission = exports.precedingAllocationReader = exports.precedingPublicationWriter = exports.precedingDeclarationReader = exports.proposalField = exports.notesField = exports.sourceId = exports.quoteId = exports.ref = exports.id = void 0;
exports.archivedBase = archivedBase;
exports.billingFixture = billingFixture;
exports.compileBillingFixture = compileBillingFixture;
exports.release = release;
exports.archivedBillingRelease = archivedBillingRelease;
exports.probeArchivedBilling = probeArchivedBilling;
exports.publishTerms = publishTerms;
exports.assertCompanyBRefused = assertCompanyBRefused;
const strict_1 = __importDefault(require("node:assert/strict"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const archived_runtime_process_js_1 = require("./archived-runtime-process.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const archived_billing_probes_js_1 = require("../helpers/archived-billing-probes.js");
const id = (name) => 'northstar.app:' + name;
exports.id = id;
const ref = (kind, targetId) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
});
exports.ref = ref;
exports.quoteId = (0, exports.id)('query.billable_quote'), exports.sourceId = (0, exports.id)('query.sales_order_get'), exports.notesField = (0, exports.id)('field.sales_order_notes'), exports.proposalField = (0, exports.id)('field.sales_order_billing_proposal');
exports.precedingDeclarationReader = 'f25df5af44df132045c67ba29eb9aebe1084dcc7';
exports.precedingPublicationWriter = 'f1829ea9ce70a886a050e043dce23cb12267335d';
exports.precedingAllocationReader = '7046abc74feacc8943874f1ced6d4674ddcb7548';
exports.readPermission = (0, exports.id)('permission.billing_quote'), exports.publishPermission = (0, exports.id)('permission.billing_publish_terms');
exports.plan = billing_js_1.BillingPlanSchema.parse({
    schemaVersion: 'v6',
    id: 'capacity',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'seat',
    slots: ['daily', 'weekly'].map((id) => ({
        kind: 'money',
        id,
        currency: 'CAD',
        scale: 2,
    })),
    schedule: { kind: 'onServiceEnd' },
    components: [
        {
            id: 'time',
            kind: 'time',
            stage: 'beforeMinimum',
            taxClassification: 'untaxed',
            base: 'serviceInterval',
            rates: { day: 'daily', week: 'weekly' },
        },
    ],
    bindings: {
        quoteQueryId: exports.quoteId,
        evidenceQueryId: exports.sourceId,
        agreedInterval: {
            customerFieldId: (0, exports.id)('field.sales_order_customer_party_id'),
            currencyFieldId: (0, exports.id)('field.sales_order_currency'),
            startFieldId: (0, exports.id)('field.sales_order_order_date'),
            endFieldId: (0, exports.id)('field.sales_order_requested_date'),
            zone: 'UTC',
        },
        termsQueryId: exports.sourceId,
        termsFieldId: exports.proposalField,
        publishOperationId: (0, exports.id)('operation.billing_publish'),
        overrideOperationId: (0, exports.id)('operation.billing_override'),
        assignmentOperationId: (0, exports.id)('operation.billing_assign'),
    },
});
exports.currentBase = {
    authored: customization_fixture_js_1.firstPartyAuthored,
    release: customization_fixture_js_1.compiledApplication,
    ack: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, (0, exports.id)('package.application')),
};
async function archivedBase(run) {
    return (await run(archived_billing_probes_js_1.archivedBillingBase, null));
}
exports.meterUnit = 'northstar.app:capability.unit_copy';
exports.openingReading = (0, exports.id)('field.sales_order_opening_reading');
exports.closingReading = (0, exports.id)('field.sales_order_closing_reading');
exports.meterPlan = billing_js_1.BillingPlanSchema.parse({
    ...exports.plan,
    id: 'period-usage',
    serviceUnit: 'subscription',
    schedule: { kind: 'anniversary', months: 1 },
    slots: [
        { kind: 'money', id: 'rate', currency: 'CAD', scale: 2 },
        { kind: 'quantity', id: 'included', unit: exports.meterUnit, scale: 2 },
    ],
    components: [
        {
            id: 'overage',
            kind: 'meter',
            stage: 'afterCapBeforeTax',
            taxClassification: 'untaxed',
            streamId: 'copies',
            unit: exports.meterUnit,
            overageRate: 'rate',
            allowanceProration: 'none',
            allowanceBasis: { kind: 'perCycle', quantity: 'included' },
        },
    ],
    bindings: {
        ...exports.plan.bindings,
        arrearsSource: {
            kind: 'periodMeter',
            unit: exports.meterUnit,
            streamId: 'copies',
            openingReadingFieldId: exports.openingReading,
            closingReadingFieldId: exports.closingReading,
            openingInstantFieldId: exports.plan.bindings.agreedInterval.startFieldId,
            closingInstantFieldId: exports.plan.bindings.agreedInterval.endFieldId,
        },
    },
});
// BILLING-G8: day and week rent and a copy meter on one agreed interval,
// with the meter's readings on the billed record.
exports.timeMeterPlan = billing_js_1.BillingPlanSchema.parse({
    ...exports.plan,
    slots: [...exports.plan.slots, ...exports.meterPlan.slots],
    components: [...exports.plan.components, ...exports.meterPlan.components],
    bindings: {
        ...exports.plan.bindings,
        arrearsSource: { kind: 'agreedInterval' },
        meterReadings: [
            {
                streamId: 'copies',
                unit: exports.meterUnit,
                readings: [
                    {
                        readingFieldId: exports.openingReading,
                        instantFieldId: exports.plan.bindings.agreedInterval.startFieldId,
                    },
                    {
                        readingFieldId: exports.closingReading,
                        instantFieldId: exports.plan.bindings.agreedInterval.endFieldId,
                    },
                ],
            },
        ],
    },
});
exports.usageQuery = (0, exports.id)('query.billing_usage');
exports.trackedSlot = (0, exports.id)('slot.service_equipment');
exports.advancePlan = billing_js_1.BillingPlanSchema.parse({
    ...exports.plan,
    slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
    schedule: { kind: 'fixedDays', days: 1 },
    components: [
        {
            id: 'rent',
            kind: 'fixed',
            base: 'enrollment',
            stage: 'afterCapBeforeTax',
            taxClassification: 'untaxed',
            amount: 'daily',
            timing: { when: 'advance' },
            occurrence: {
                kind: 'recurring',
                cadence: { kind: 'fixedDays', days: 1 },
                fixedFeeDuringPause: 'continue',
            },
        },
    ],
    bindings: {
        ...exports.plan.bindings,
        arrearsSource: {
            kind: 'evidenceQuery',
            queryId: exports.usageQuery,
            protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
            subjectId: exports.trackedSlot,
            earlyReturn: { bill: 'actualEnd' },
        },
    },
});
function billingFixture(mode, base = exports.currentBase) {
    const p = (0, index_js_1.parseAuthoredApplicationPackageJson)(JSON.stringify(base.authored));
    const source = p.queries.find((q) => q.queryId === exports.sourceId);
    if (source.queryType !== 'get')
        throw new Error('Expected an exact fixture query');
    const op = p.operations.find((o) => o.operationId === (0, exports.id)('operation.sales_order_release'));
    const sourcePermission = p.permissions.find((a) => a.permissionId === source.permission.targetId);
    const writePermission = p.permissions.find((a) => a.permissionId === op.permission.targetId);
    const requirement = p.capabilityRequirements.find((c) => c.capabilityId === 'northstar.sales:capability.fulfillment');
    const booking = mode === 'booking' ||
        mode === 'wrongSlot' ||
        mode === 'evidence' ||
        mode === 'advance';
    const usagePermission = (0, exports.id)('permission.read_service_usage');
    const usage = {
        ...source,
        tier: 'q2',
        queryId: exports.usageQuery,
        permission: (0, exports.ref)('permissionReference', usagePermission),
        selections: source.selections.map((selection, i) => ({
            ...selection,
            selectionId: (0, exports.id)('selection.service_usage_' + i),
        })),
        readModel: {
            capability: (0, exports.ref)('capabilityReference', booking_js_1.BOOKING_USAGE_CAPABILITY),
            binding: booking_js_1.BOOKING_USAGE_BINDING,
            queries: { owner: (0, exports.ref)('queryReference', exports.sourceId) },
            resultFields: { usage: (0, exports.id)('metric.service_usage') },
        },
    };
    const hold = {
        ...op,
        operationId: (0, exports.id)('operation.hold_service'),
        readBack: (0, exports.ref)('queryReference', exports.sourceId),
        precondition: {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: true,
        },
        effect: {
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
            capability: (0, exports.ref)('capabilityReference', booking_js_1.BOOKING_CAPABILITY),
        },
        booking: {
            bindingVersion: 'booking.commitment/v1',
            declarationRevision: (0, exports.id)('revision.service'),
            slotRevision: (0, exports.id)('revision.equipment'),
            slotId: exports.trackedSlot,
            ownerEntity: source.sourceEntity.targetId,
            resourceEntity: source.sourceEntity.targetId,
            resourceReadPermission: sourcePermission.permissionId,
            ownerReadPermission: sourcePermission.permissionId,
            operation: 'hold',
            kind: 'unit',
            fulfilmentMode: 'tracked',
            unit: exports.plan.serviceUnit,
            scale: 0,
            maxBackdateDays: 1,
            holdSeconds: 900,
        },
    };
    // Confirm, start and return complete a tracked hire. Start and return take
    // Booking's own decision clock whenever no effective instant is entered.
    const stewardPermission = (0, exports.id)('permission.service_booking_steward');
    const lifecycle = ['confirm', 'start', 'return'].map((verb) => ({
        ...hold,
        operationId: (0, exports.id)(`operation.${verb}_service`),
        confirmation: 'humanRequired',
        booking: {
            ...hold.booking,
            operation: verb,
            ...(verb === 'confirm'
                ? {}
                : {
                    bindingVersion: 'booking.fulfilment/v1',
                    stewardPermission,
                    maxCorrectionAgeDays: 90,
                }),
        },
    }));
    const quote = {
        ...source,
        queryId: exports.quoteId,
        permission: (0, exports.ref)('permissionReference', exports.readPermission),
        selections: source.selections.map((s, i) => ({
            ...s,
            selectionId: (0, exports.id)('selection.billing_quote_' + String(i)),
        })),
        readModel: {
            capability: (0, exports.ref)('capabilityReference', billing_js_1.BILLING_QUOTE_CAPABILITY),
            binding: 'northstar.billing:read_model.quote',
            queries: {
                evidence: (0, exports.ref)('queryReference', exports.sourceId),
            },
            resultFields: { explanation: (0, exports.id)('metric.billing_explanation') },
        },
    };
    const permissions = [
        ...(booking
            ? [
                { ...sourcePermission, permissionId: usagePermission },
                {
                    ...writePermission,
                    action: 'transition',
                    permissionId: stewardPermission,
                },
            ]
            : []),
        { ...sourcePermission, permissionId: exports.readPermission },
        { ...writePermission, permissionId: exports.publishPermission },
    ];
    const b = exports.plan.bindings;
    const notes = p.fields.find((f) => f.fieldId === exports.notesField);
    const termsSource = {
        ...source,
        selections: [
            ...source.selections,
            ...(mode === 'arrears' || mode === 'meterReadings'
                ? [exports.openingReading, exports.closingReading].map((field, index) => ({
                    ...source.selections[0],
                    field: (0, exports.ref)('fieldReference', field),
                    selectionId: (0, exports.id)('selection.billing_meter_' + index),
                    orderKey: 10001 + index,
                }))
                : []),
            {
                ...source.selections[0],
                field: (0, exports.ref)('fieldReference', exports.proposalField),
                selectionId: (0, exports.id)('selection.sales_order_get_billing_proposal'),
                orderKey: 10000,
            },
        ],
    };
    const boundInput = {
        ...p,
        billingPlans: [
            mode === 'arrears'
                ? exports.meterPlan
                : mode === 'meterReadings'
                    ? exports.timeMeterPlan
                    : mode === 'advance'
                        ? exports.advancePlan
                        : mode === 'interval'
                            ? {
                                ...exports.plan,
                                bindings: { ...b, arrearsSource: { kind: 'agreedInterval' } },
                            }
                            : mode === 'evidence'
                                ? {
                                    ...exports.plan,
                                    bindings: {
                                        ...b,
                                        arrearsSource: {
                                            kind: 'evidenceQuery',
                                            queryId: exports.usageQuery,
                                            protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                                            subjectId: exports.trackedSlot,
                                        },
                                    },
                                }
                                : booking
                                    ? {
                                        ...exports.plan,
                                        bindings: {
                                            ...b,
                                            arrearsSource: {
                                                kind: 'bookingActuals',
                                                queryId: exports.usageQuery,
                                                slotId: mode === 'wrongSlot'
                                                    ? (0, exports.id)('slot.other')
                                                    : exports.trackedSlot,
                                            },
                                        },
                                    }
                                    : exports.plan,
        ],
        fields: [
            ...p.fields,
            ...(mode === 'arrears' || mode === 'meterReadings'
                ? [exports.openingReading, exports.closingReading].map((field, index) => ({
                    ...notes,
                    fieldId: field,
                    label: index ? 'Closing reading' : 'Opening reading',
                    orderKey: 10001 + index,
                    fieldType: {
                        kind: 'quantityFieldType',
                        schemaVersion: 'v6',
                        representation: 'canonicalString',
                        precision: 20,
                        scale: 2,
                        baseUnit: (0, exports.ref)('unitReference', exports.meterUnit),
                    },
                }))
                : []),
            {
                ...notes,
                fieldId: exports.proposalField,
                label: 'Billing proposal',
                orderKey: 10000,
            },
        ],
        queries: [
            ...p.queries.filter((q) => q.queryId !== exports.sourceId),
            termsSource,
            ...(booking ? [usage] : []),
            quote,
        ],
        permissions: [...p.permissions, ...permissions],
        operations: [
            ...p.operations,
            ...(booking ? [hold, ...lifecycle] : []),
            ...[
                b.publishOperationId,
                b.overrideOperationId,
                b.assignmentOperationId,
            ].map((operationId) => ({
                ...op,
                operationId,
                permission: (0, exports.ref)('permissionReference', exports.publishPermission),
                readBack: (0, exports.ref)('queryReference', exports.sourceId),
                effect: {
                    kind: 'registeredCapabilityEffect',
                    schemaVersion: 'v6',
                    capability: (0, exports.ref)('capabilityReference', billing_js_1.BILLING_TERMS_CAPABILITY),
                },
            })),
        ],
        capabilityRequirements: [
            ...p.capabilityRequirements,
            ...(booking
                ? [
                    {
                        ...requirement,
                        capabilityId: booking_js_1.BOOKING_USAGE_CAPABILITY,
                        declaredEffects: ['read'],
                    },
                    {
                        ...requirement,
                        capabilityId: booking_js_1.BOOKING_CAPABILITY,
                        declaredEffects: ['appendFact'],
                    },
                ]
                : []),
            ...(mode === 'arrears' || mode === 'meterReadings'
                ? [
                    {
                        ...requirement,
                        capabilityId: exports.meterUnit,
                        declaredEffects: ['read'],
                    },
                ]
                : []),
            { ...requirement, capabilityId: billing_js_1.BILLING_TERMS_CAPABILITY },
            {
                ...requirement,
                capabilityId: billing_js_1.BILLING_QUOTE_CAPABILITY,
                declaredEffects: ['read'],
            },
        ],
    };
    const input = mode === 'declaration'
        ? { ...p, billingPlans: [{ ...exports.plan, bindings: undefined }] }
        : mode === 'legacy'
            ? {
                ...boundInput,
                billingPlans: [
                    {
                        ...exports.plan,
                        bindings: {
                            ...b,
                            agreedInterval: undefined,
                            evidenceFieldId: exports.notesField,
                        },
                    },
                ],
            }
            : boundInput;
    const old = (0, composed_application_runtime_js_1.parseCompiledApplication)(base.release);
    const bytes = (0, helpers_js_1.normalizedBytes)(JSON.parse(JSON.stringify(input)));
    return {
        bytes,
        old,
        permissions,
        ack: base.ack,
        languageVersion: p.languageVersion,
    };
}
function compileBillingFixture(mode, base) {
    const { bytes, old, permissions, ack, languageVersion } = billingFixture(mode, base);
    const args = (0, helpers_js_1.compilerInput)(bytes, (0, index_js_2.expectedActiveReleaseFrom)(old.application.compiled));
    const compiled = (0, index_js_2.compileApplicationRelease)({
        ...args,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion,
            normalizationProfileVersion: args.profile.normalizationProfileVersion,
        },
    }, {
        ...ack,
        evaluatorBindings: [
            ...ack.evaluatorBindings,
            ...(mode === 'declaration' ? [] : permissions).map((a) => ({
                permissionId: a.permissionId,
                resource: a.resource.targetId,
                action: a.action,
            })),
        ],
    });
    return { compiled, bytes, old };
}
function release(mode = 'bound', base) {
    const { compiled, bytes, old } = compileBillingFixture(mode, base);
    if (mode === 'wrongSlot') {
        strict_1.default.ok(compiled.status !== 'compiled' &&
            compiled.diagnostics.some((d) => d.rule === 'BILLING_EVIDENCE_SOURCE_REQUIRED'), JSON.stringify(compiled.diagnostics));
        return;
    }
    if (mode === 'legacy') {
        strict_1.default.ok(compiled.status !== 'compiled' &&
            compiled.diagnostics.some((d) => d.rule === 'BILLING_SOURCE_FIELDS_REQUIRED'), 'notes binding escaped compilation');
        return;
    }
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.diagnostics));
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        bootstrap: (0, index_js_3.serializeRelease)(old.bootstrap),
        applications: [
            ...old.applications.map(index_js_3.serializeRelease),
            (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes: bytes }),
        ],
    };
}
/** Historical byte comparisons use the compiler that still owns the source storage. */
async function archivedBillingRelease(mode, base) {
    return (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(archived_runtime_process_js_1.beforePurchaseApprovalBaseline, async (run) => (await run(`
import { readFile } from 'node:fs/promises';
import { release } from './test/helpers/billing-terms-suite.ts';
const { mode, base } = JSON.parse(await readFile(process.argv[2], 'utf8'));
console.log(JSON.stringify(release(mode, base)));
`, { mode, base })));
}
async function probeArchivedBilling(run, f) {
    const { host, port, database, user } = f.pool.options;
    const stored = () => f.pool.query(`SELECT
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY to_jsonb(p)) FROM platform.active_release_pointers p) AS pointers,
        (SELECT jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)) FROM platform.tenant_releases r) AS releases,
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY to_jsonb(p)) FROM platform.tenant_release_projection_links p) AS projections,
        (SELECT jsonb_agg(to_jsonb(c) ORDER BY to_jsonb(c)) FROM platform.tenant_release_chunk_links c) AS chunks,
        (SELECT jsonb_agg(to_jsonb(r) - 'desired_state' || jsonb_build_object('desired_state', encode(sha256(desired_state), 'hex')) ORDER BY to_jsonb(r)) FROM platform.app_package_revisions r) AS revisions,
        (SELECT jsonb_agg(to_jsonb(b) - 'canonical_bytes' || jsonb_build_object('canonical_bytes', encode(sha256(canonical_bytes), 'hex')) ORDER BY b.content_hash, b.artifact_kind) FROM platform.release_artifact_blobs b) AS artifacts`);
    const before = (await stored()).rows;
    const result = (await run(archived_billing_probes_js_1.archivedBillingQuery, {
        databaseUrl: `postgresql://${user}@${host}:${port}/${database}`,
        identity: f.app.runtime.identity,
        item: f.item,
    }));
    strict_1.default.deepEqual((await stored()).rows, before, 'the archived probe changed stored release bytes');
    return result;
}
exports.buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
exports.scopeParameter = (0, exports.id)('parameter.sales_order_get_legal_entity_scope');
const readQuote = (f, company, recordId) => f.app.runtime.entry.run(exports.buyer, (v) => f.app.runtime.queryGateway.invoke(v, {
    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: exports.quoteId,
    arguments: { recordId, [exports.scopeParameter]: company },
}));
exports.readQuote = readQuote;
const explanation = (result) => JSON.parse(String(result.records[0].values[(0, exports.id)('metric.billing_explanation')]));
exports.explanation = explanation;
const serviceValues = (f, anchor, end, version) => ({
    customer_party_id: f.customer,
    currency: 'CAD',
    order_date: anchor,
    requested_date: end,
    billing_proposal: JSON.stringify(version),
    ship_to_name: 'Service desk',
    ship_to_street: 'Main',
    ship_to_city: 'Calgary',
    ship_to_region: 'AB',
    ship_to_postal_code: 'T2P 0A1',
    ship_to_country: 'Canada',
});
exports.serviceValues = serviceValues;
const termsFor = (ratePlan, anchor, values = { daily: '30', weekly: '100' }) => ({
    schemaVersion: 'northstar.billing-rate-table/v1',
    version: 'first',
    currency: 'CAD',
    selector: { kind: 'base' },
    planDigest: (0, terms_js_1.compileRatePlan)(ratePlan).digest,
    effectiveFrom: anchor,
    values,
});
exports.termsFor = termsFor;
async function publishTerms(f, record) {
    strict_1.default.equal((await f.invoke('billing_publish', {
        recordId: record.recordId,
        expectedRevision: record.revision,
    })).outcome, 'succeeded');
}
async function assertCompanyBRefused(f, recordId) {
    const other = await f.create('legal_entity', {
        code: 'AR-B',
        name: 'Company B',
        status: (0, exports.id)('option.legal_entity_status_active'),
        is_default: false,
    }, {}, false);
    strict_1.default.equal((await (0, exports.readQuote)(f, other.recordId, recordId)).records.length, 0);
    const principal = await f.app.runtime.entry.run(exports.buyer, async (v) => [
        v.tenantId,
        v.environmentId,
        v.principalId,
        f.scope,
    ]);
    await f.pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', principal);
    strict_1.default.equal((await (0, exports.readQuote)(f, f.scope, recordId)).records[0].recordId, recordId);
    await strict_1.default.rejects(() => (0, exports.readQuote)(f, other.recordId, recordId), {
        code: 'SEMANTIC_QUERY_POLICY_DENIED',
    });
}
