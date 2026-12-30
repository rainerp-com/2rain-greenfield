"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.demoItem = exports.ref = exports.availabilityField = exports.availabilityPermission = exports.availabilityQuery = exports.usageField = exports.stewardPermission = exports.usagePermission = exports.usageQuery = exports.detailQuery = exports.item = void 0;
exports.bookingRelease = bookingRelease;
exports.withBookingApplication = withBookingApplication;
// The booking release and serving fixture shared by booking-serving and the
// COMPANY-CALENDAR-1 preceding-reader proof. Moved verbatim from
// test/postgres/booking-serving.test.ts.
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const acknowledgement_for_js_1 = require("./acknowledgement-for.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const helpers_js_1 = require("../compiler/helpers.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("./postgres.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
exports.item = 'northstar.app:entity.item';
exports.detailQuery = 'northstar.app:query.item_get';
exports.usageQuery = 'northstar.app:query.item_usage';
exports.usagePermission = 'northstar.app:permission.item_usage';
exports.stewardPermission = 'northstar.app:permission.item_use_steward';
exports.usageField = 'northstar.app:metric.owner_usage';
exports.availabilityQuery = 'northstar.app:query.item_availability';
exports.availabilityPermission = 'northstar.app:permission.item_availability';
exports.availabilityField = 'northstar.app:metric.availability';
const ref = (kind, targetId) => ({
    kind,
    targetId,
    schemaVersion: 'v6',
});
exports.ref = ref;
function bookingRelease(mode, ordinaryCorrection = false, 
/** BOOKING-2 refusals: no booking operation binds the type, or the
 * availability read reuses the resource's own read permission. */
availabilityFault, block, eligibility) {
    const source = (0, index_js_1.parseAuthoredApplicationPackageJson)(JSON.stringify((0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().authored));
    const detail = source.queries.find((q) => q.queryId === exports.detailQuery);
    strict_1.default.ok(detail.queryType === 'get');
    const read = source.permissions.find((p) => p.permissionId === detail.permission.targetId);
    const resourceDetail = block
        ? source.queries.find((q) => q.queryId === 'northstar.app:query.price_list_get')
        : detail;
    strict_1.default.ok(resourceDetail.queryType === 'get');
    const resourceRead = source.permissions.find((p) => p.permissionId === resourceDetail.permission.targetId);
    const fieldId = 'northstar.app:field.price_list_status';
    const blockedValue = 'northstar.app:option.price_list_status_inactive';
    const lookup = source.operations.find((op) => op.operationId === 'northstar.app:operation.item_update');
    const registered = source.operations.find((op) => op.effect.kind === 'registeredCapabilityEffect');
    const requirement = source.capabilityRequirements.find((c) => c.declaredEffects.includes('appendFact'));
    const steward = {
        ...read,
        action: 'transition',
        permissionId: exports.stewardPermission,
    };
    const permissions = mode === 'query'
        ? [{ ...read, permissionId: exports.usagePermission }]
        : mode === 'availability'
            ? [
                steward,
                { ...read, permissionId: exports.usagePermission },
                { ...resourceRead, permissionId: exports.availabilityPermission },
            ]
            : [steward];
    const bookingTerms = {
        declarationRevision: 'northstar.app:revision.bookable',
        slotRevision: 'northstar.app:revision.slot',
        slotId: 'northstar.app:slot.time',
        resourceEntity: resourceDetail.sourceEntity.targetId,
        ...(block
            ? {
                resourceBlocks: {
                    fieldId,
                    values: [
                        block === 'unknownValue'
                            ? 'northstar.app:option.unknown'
                            : blockedValue,
                    ],
                },
            }
            : {}),
        ownerEntity: exports.item,
        resourceReadPermission: resourceRead.permissionId,
        ownerReadPermission: read.permissionId,
        kind: 'unit',
        fulfilmentMode: 'tracked',
        unit: 'each',
        scale: 0,
        maxBackdateDays: 1,
        holdSeconds: 900,
    };
    const binding = {
        ...bookingTerms,
        bindingVersion: 'booking.fulfilment/v1',
        operation: 'correctActuals',
        stewardPermission: exports.stewardPermission,
        maxCorrectionAgeDays: 90,
    };
    const query = {
        ...detail,
        queryId: exports.usageQuery,
        tier: 'q2',
        permission: (0, exports.ref)('permissionReference', exports.usagePermission),
        selections: detail.selections.map((s, i) => ({
            ...s,
            selectionId: 'northstar.app:selection.owner_usage_' + String(i),
        })),
        readModel: {
            capability: (0, exports.ref)('capabilityReference', index_js_1.BOOKING_USAGE_CAPABILITY),
            binding: index_js_1.BOOKING_USAGE_BINDING,
            queries: { owner: (0, exports.ref)('queryReference', exports.detailQuery) },
            resultFields: { usage: exports.usageField },
        },
    };
    // BOOKING-2: the item a booking operation binds as its resource.
    const availability = {
        ...query,
        queryId: exports.availabilityQuery,
        sourceEntity: resourceDetail.sourceEntity,
        permission: availabilityFault === 'sharedPermission'
            ? detail.permission
            : (0, exports.ref)('permissionReference', exports.availabilityPermission),
        selections: resourceDetail.selections
            .filter((s) => block !== 'hidden' || s.field.targetId !== fieldId)
            .map((s, i) => ({
            ...s,
            selectionId: 'northstar.app:selection.availability_' + String(i),
        })),
        readModel: {
            capability: (0, exports.ref)('capabilityReference', index_js_1.BOOKING_AVAILABILITY_CAPABILITY),
            binding: index_js_1.BOOKING_AVAILABILITY_BINDING,
            queries: { resource: (0, exports.ref)('queryReference', resourceDetail.queryId) },
            resultFields: { availability: exports.availabilityField },
        },
    };
    const operation = {
        ...lookup,
        operationId: 'northstar.app:operation.correct_use',
        tier: registered.tier,
        confirmation: 'humanRequired',
        permission: ordinaryCorrection
            ? lookup.permission
            : (0, exports.ref)('permissionReference', exports.stewardPermission),
        precondition: {
            kind: 'booleanPredicate',
            value: true,
            schemaVersion: 'v6',
        },
        booking: binding,
        effect: {
            kind: 'registeredCapabilityEffect',
            schemaVersion: 'v6',
            capability: (0, exports.ref)('capabilityReference', index_js_1.BOOKING_CAPABILITY),
        },
    };
    const eligibleHold = {
        ...operation,
        operationId: 'northstar.app:operation.hold_eligible',
        permission: lookup.permission,
        booking: {
            ...bookingTerms,
            bindingVersion: 'booking.commitment/v1',
            operation: 'hold',
            resourceEligibility: {
                ...(eligibility === 'related'
                    ? {
                        source: 'related',
                        required: false,
                        relationId: 'northstar.app:relation.item_alias_item',
                        queryId: 'northstar.app:query.item_alias_list',
                    }
                    : { source: 'candidate', required: true }),
                workFields: ['northstar.app:field.item_name'],
                fieldId: eligibility === 'related'
                    ? 'northstar.app:field.item_alias_value'
                    : eligibility === 'unknownField'
                        ? 'northstar.app:field.unavailable'
                        : 'northstar.app:field.item_name',
            },
        },
    };
    const bytes = (0, helpers_js_1.normalizedBytes)({
        ...source,
        permissions: [...source.permissions, ...permissions],
        operations: mode === 'query' || availabilityFault === 'unbound'
            ? source.operations
            : [
                ...source.operations,
                operation,
                ...(eligibility ? [eligibleHold] : []),
                ...(block === 'conflict'
                    ? [
                        {
                            ...operation,
                            operationId: 'northstar.app:operation.other_correction',
                            booking: {
                                ...binding,
                                resourceBlocks: {
                                    fieldId,
                                    values: [
                                        'northstar.app:option.price_list_status_active',
                                    ],
                                },
                            },
                        },
                    ]
                    : []),
            ],
        queries: mode === 'query'
            ? [...source.queries, query]
            : mode === 'availability'
                ? [...source.queries, query, availability]
                : source.queries,
        capabilityRequirements: [
            ...source.capabilityRequirements,
            {
                ...requirement,
                capabilityId: mode === 'query' ? index_js_1.BOOKING_USAGE_CAPABILITY : index_js_1.BOOKING_CAPABILITY,
                declaredEffects: mode === 'query' ? ['read'] : ['appendFact'],
            },
            // One release serves every Booking read, so one boot proves both.
            ...(mode === 'availability'
                ? [index_js_1.BOOKING_USAGE_CAPABILITY, index_js_1.BOOKING_AVAILABILITY_CAPABILITY].map((capabilityId) => ({
                    ...requirement,
                    capabilityId,
                    declaredEffects: ['read'],
                }))
                : []),
        ],
    });
    const prior = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release);
    const input = (0, helpers_js_1.compilerInput)(bytes, (0, index_js_2.expectedActiveReleaseFrom)(prior.application.compiled));
    // Narrowed to the fixture's permissions, which leave out Books.
    const ack = (0, acknowledgement_for_js_1.acknowledgementFor)(source.permissions.map((p) => p.permissionId), source.package.packageId);
    const compiled = (0, index_js_2.compileApplicationRelease)({
        ...input,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            // The older-reader base's own profile (v2), so a preceding reader
            // refuses the booking protocol by name, not the adopted v4 floor.
            compilerSemanticProfileVersion: prior.application.compiled.bundle.releaseManifest
                .compilerSemanticProfileVersion,
            languageVersion: source.languageVersion,
            normalizationProfileVersion: input.profile.normalizationProfileVersion,
        },
    }, {
        ...ack,
        evaluatorBindings: [
            ...ack.evaluatorBindings,
            ...permissions.map((p) => ({
                permissionId: p.permissionId,
                action: p.action,
                resource: p.resource.targetId,
            })),
        ],
    });
    if (ordinaryCorrection ||
        eligibility === 'unknownField' ||
        availabilityFault ||
        (block && block !== 'active')) {
        if (block && compiled.status === 'failed')
            strict_1.default.ok(compiled.diagnostics.some((d) => JSON.stringify(d).includes(':operation.') &&
                JSON.stringify(d).includes('$.operations.booking')), JSON.stringify(compiled.diagnostics));
        strict_1.default.equal(compiled.status, 'failed');
        if (availabilityFault)
            strict_1.default.ok(JSON.stringify(compiled.diagnostics).includes(exports.availabilityQuery), JSON.stringify(compiled.diagnostics));
        return;
    }
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.diagnostics));
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId ===
        (mode === 'operation'
            ? index_js_2.PROJECTION_FAMILY_IDS.operationCatalog
            : index_js_2.PROJECTION_FAMILY_IDS.queryCatalog))?.requiredRuntimeCapability.minimumVersion, eligibility
        ? index_js_1.BOOKING_ELIGIBILITY_QUERY_READER
        : block
            ? index_js_1.BOOKING_RESOURCE_BLOCK_QUERY_READER
            : mode === 'operation'
                ? index_js_1.BOOKING_FULFILMENT_READER
                : mode === 'availability'
                    ? index_js_1.BOOKING_AVAILABILITY_QUERY_READER
                    : index_js_1.BOOKING_USAGE_QUERY_READER);
    if (block || eligibility)
        strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, eligibility
            ? index_js_1.BOOKING_ELIGIBILITY_OPERATION_READER
            : index_js_1.BOOKING_RESOURCE_BLOCK_OPERATION_READER);
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        bootstrap: (0, index_js_3.serializeRelease)(prior.bootstrap),
        applications: [
            ...prior.applications.map(index_js_3.serializeRelease),
            (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes: bytes }),
        ],
    };
}
// The demo seed already has a saved item. No Sales workflows are needed to serve it.
exports.demoItem = '71000000-0000-4000-8000-000000000011';
async function withBookingApplication(envelope, run, 
/** X17-S4b1: room for a test that activates further releases. */
postgres) {
    await (0, postgres_js_1.withEphemeralPostgres)('booking-serving', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            seedProfile: 'demo',
            tenantSlug: 'booking-serving',
            ...(envelope === undefined ? {} : { compiledApplication: envelope }),
        });
        try {
            await run({ app, databaseUrl });
        }
        finally {
            await app.close();
        }
    }, postgres);
}
