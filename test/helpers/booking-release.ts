// The booking release and serving fixture shared by booking-serving and the
// COMPANY-CALENDAR-1 preceding-reader proof. Moved verbatim from
// test/postgres/booking-serving.test.ts.
import assert from 'node:assert/strict';
import {
  BOOKING_CAPABILITY,
  BOOKING_FULFILMENT_READER,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
  BOOKING_USAGE_QUERY_READER,
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_AVAILABILITY_QUERY_READER,
  BOOKING_ELIGIBILITY_QUERY_READER,
  BOOKING_ELIGIBILITY_OPERATION_READER,
  BOOKING_RESOURCE_BLOCK_QUERY_READER,
  BOOKING_RESOURCE_BLOCK_OPERATION_READER,
  parseAuthoredApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compilerInput, normalizedBytes } from '../compiler/helpers.js';
import { authoredPath } from './customization-fixture.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  withEphemeralPostgres,
  type EphemeralPostgresOptions,
} from './postgres.js';
import { applicationBeforeStockCountWorkflow } from './application-before-stock-count-workflow.js';

export const item = 'northstar.app:entity.item';
export const detailQuery = 'northstar.app:query.item_get';
export const usageQuery = 'northstar.app:query.item_usage';
export const usagePermission = 'northstar.app:permission.item_usage';
export const stewardPermission = 'northstar.app:permission.item_use_steward';
export const usageField = 'northstar.app:metric.owner_usage';
export const availabilityQuery = 'northstar.app:query.item_availability';
export const availabilityPermission =
  'northstar.app:permission.item_availability';
export const availabilityField = 'northstar.app:metric.availability';
export const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
export function bookingRelease(
  mode: 'operation' | 'query' | 'availability',
  ordinaryCorrection = false,
  /** BOOKING-2 refusals: no booking operation binds the type, or the
   * availability read reuses the resource's own read permission. */
  availabilityFault?: 'unbound' | 'sharedPermission',
  block?: 'active' | 'hidden' | 'unknownValue' | 'conflict',
  eligibility?: 'candidate' | 'related' | 'unknownField',
) {
  const source = parseAuthoredApplicationPackageJson(
    JSON.stringify(applicationBeforeStockCountWorkflow().authored),
  );
  const detail = source.queries.find((q) => q.queryId === detailQuery)!;
  assert.ok(detail.queryType === 'get');
  const read = source.permissions.find(
    (p) => p.permissionId === detail.permission.targetId,
  )!;
  const resourceDetail = block
    ? source.queries.find(
        (q) => q.queryId === 'northstar.app:query.price_list_get',
      )!
    : detail;
  assert.ok(resourceDetail.queryType === 'get');
  const resourceRead = source.permissions.find(
    (p) => p.permissionId === resourceDetail.permission.targetId,
  )!;
  const fieldId = 'northstar.app:field.price_list_status';
  const blockedValue = 'northstar.app:option.price_list_status_inactive';
  const lookup = source.operations.find(
    (op) => op.operationId === 'northstar.app:operation.item_update',
  )!;
  const registered = source.operations.find(
    (op) => op.effect.kind === 'registeredCapabilityEffect',
  )!;
  const requirement = source.capabilityRequirements.find((c) =>
    c.declaredEffects.includes('appendFact'),
  )!;
  const steward = {
    ...read,
    action: 'transition' as const,
    permissionId: stewardPermission,
  };
  const permissions =
    mode === 'query'
      ? [{ ...read, permissionId: usagePermission }]
      : mode === 'availability'
        ? [
            steward,
            { ...read, permissionId: usagePermission },
            { ...resourceRead, permissionId: availabilityPermission },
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
    ownerEntity: item,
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
    stewardPermission,
    maxCorrectionAgeDays: 90,
  };
  const query = {
    ...detail,
    queryId: usageQuery,
    tier: 'q2',
    permission: ref('permissionReference', usagePermission),
    selections: detail.selections.map((s, i) => ({
      ...s,
      selectionId: 'northstar.app:selection.owner_usage_' + String(i),
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', detailQuery) },
      resultFields: { usage: usageField },
    },
  };
  // BOOKING-2: the item a booking operation binds as its resource.
  const availability = {
    ...query,
    queryId: availabilityQuery,
    sourceEntity: resourceDetail.sourceEntity,
    permission:
      availabilityFault === 'sharedPermission'
        ? detail.permission
        : ref('permissionReference', availabilityPermission),
    selections: resourceDetail.selections
      .filter((s) => block !== 'hidden' || s.field.targetId !== fieldId)
      .map((s, i) => ({
        ...s,
        selectionId: 'northstar.app:selection.availability_' + String(i),
      })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
      binding: BOOKING_AVAILABILITY_BINDING,
      queries: { resource: ref('queryReference', resourceDetail.queryId) },
      resultFields: { availability: availabilityField },
    },
  };
  const operation = {
    ...lookup,
    operationId: 'northstar.app:operation.correct_use',
    tier: registered.tier,
    confirmation: 'humanRequired',
    permission: ordinaryCorrection
      ? lookup.permission
      : ref('permissionReference', stewardPermission),
    precondition: {
      kind: 'booleanPredicate',
      value: true,
      schemaVersion: 'v6',
    },
    booking: binding,
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', BOOKING_CAPABILITY),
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
        fieldId:
          eligibility === 'related'
            ? 'northstar.app:field.item_alias_value'
            : eligibility === 'unknownField'
              ? 'northstar.app:field.unavailable'
              : 'northstar.app:field.item_name',
      },
    },
  };
  const bytes = normalizedBytes({
    ...source,
    permissions: [...source.permissions, ...permissions],
    operations:
      mode === 'query' || availabilityFault === 'unbound'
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
    queries:
      mode === 'query'
        ? [...source.queries, query]
        : mode === 'availability'
          ? [...source.queries, query, availability]
          : source.queries,
    capabilityRequirements: [
      ...source.capabilityRequirements,
      {
        ...requirement,
        capabilityId:
          mode === 'query' ? BOOKING_USAGE_CAPABILITY : BOOKING_CAPABILITY,
        declaredEffects: mode === 'query' ? ['read'] : ['appendFact'],
      },
      // One release serves every Booking read, so one boot proves both.
      ...(mode === 'availability'
        ? [BOOKING_USAGE_CAPABILITY, BOOKING_AVAILABILITY_CAPABILITY].map(
            (capabilityId) => ({
              ...requirement,
              capabilityId,
              declaredEffects: ['read'],
            }),
          )
        : []),
    ],
  });
  const prior = parseCompiledApplication(
    applicationBeforeStockCountWorkflow().release,
  );
  const input = compilerInput(
    bytes,
    expectedActiveReleaseFrom(prior.application.compiled),
  );
  // Narrowed to the fixture's permissions, which leave out Books.
  const ack = narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(
      authoredPath,
      source.package.packageId,
    ),
    new Set(source.permissions.map((p) => p.permissionId)),
  );
  const compiled = compileApplicationRelease(
    {
      ...input,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        // The older-reader base's own profile (v2), so a preceding reader
        // refuses the booking protocol by name, not the adopted v4 floor.
        compilerSemanticProfileVersion:
          prior.application.compiled.bundle.releaseManifest
            .compilerSemanticProfileVersion,
        languageVersion: source.languageVersion,
        normalizationProfileVersion: input.profile.normalizationProfileVersion,
      },
    },
    {
      ...ack,
      evaluatorBindings: [
        ...ack.evaluatorBindings!,
        ...permissions.map((p) => ({
          permissionId: p.permissionId,
          action: p.action,
          resource: p.resource.targetId,
        })),
      ],
    },
  );
  if (
    ordinaryCorrection ||
    eligibility === 'unknownField' ||
    availabilityFault ||
    (block && block !== 'active')
  ) {
    if (block && compiled.status === 'failed')
      assert.ok(
        compiled.diagnostics.some(
          (d) =>
            JSON.stringify(d).includes(':operation.') &&
            JSON.stringify(d).includes('$.operations.booking'),
        ),
        JSON.stringify(compiled.diagnostics),
      );
    assert.equal(compiled.status, 'failed');
    if (availabilityFault)
      assert.ok(
        JSON.stringify(compiled.diagnostics).includes(availabilityQuery),
        JSON.stringify(compiled.diagnostics),
      );
    return;
  }
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.diagnostics),
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) =>
        p.familyId ===
        (mode === 'operation'
          ? PROJECTION_FAMILY_IDS.operationCatalog
          : PROJECTION_FAMILY_IDS.queryCatalog),
    )?.requiredRuntimeCapability.minimumVersion,
    eligibility
      ? BOOKING_ELIGIBILITY_QUERY_READER
      : block
        ? BOOKING_RESOURCE_BLOCK_QUERY_READER
        : mode === 'operation'
          ? BOOKING_FULFILMENT_READER
          : mode === 'availability'
            ? BOOKING_AVAILABILITY_QUERY_READER
            : BOOKING_USAGE_QUERY_READER,
  );
  if (block || eligibility)
    assert.equal(
      compiled.bundle.releaseManifest.projections.find(
        (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
      )?.requiredRuntimeCapability.minimumVersion,
      eligibility
        ? BOOKING_ELIGIBILITY_OPERATION_READER
        : BOOKING_RESOURCE_BLOCK_OPERATION_READER,
    );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    bootstrap: serializeRelease(prior.bootstrap),
    applications: [
      ...prior.applications.map(serializeRelease),
      serializeRelease({ compiled, normalizedDefinitionBytes: bytes }),
    ],
  };
}

// The demo seed already has a saved item. No Sales workflows are needed to serve it.
export const demoItem = '71000000-0000-4000-8000-000000000011';
export async function withBookingApplication(
  envelope: unknown,
  run: (fixture: {
    app: Awaited<ReturnType<typeof startComposedApplication>>;
    databaseUrl: string;
  }) => Promise<void>,
  /** X17-S4b1: room for a test that activates further releases. */
  postgres?: EphemeralPostgresOptions,
) {
  await withEphemeralPostgres(
    'booking-serving',
    async ({ connection }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        seedProfile: 'demo',
        tenantSlug: 'booking-serving',
        ...(envelope === undefined ? {} : { compiledApplication: envelope }),
      });
      try {
        await run({ app, databaseUrl });
      } finally {
        await app.close();
      }
    },
    postgres,
  );
}
