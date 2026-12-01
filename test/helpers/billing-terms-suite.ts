import assert from 'node:assert/strict';
import {
  readUnboundPermissionAcknowledgementFor,
  type UnboundPermissionAcknowledgementInput,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseAuthoredApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import {
  BillingPlanSchema,
  BILLING_TERMS_CAPABILITY,
  BILLING_QUOTE_CAPABILITY,
} from '../../packages/canonical-model/src/billing.js';
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
} from '../../packages/canonical-model/src/booking.js';
import {
  beforePurchaseApprovalBaseline,
  withArchivedCustomizationRuntime,
  type ArchivedRunner,
} from './archived-runtime-process.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  compileApplicationRelease,
  MODULE_COMPILER_PROFILE,
  expectedActiveReleaseFrom,
} from '../../packages/compiler/src/index.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { compilerInput, normalizedBytes } from '../compiler/helpers.js';
import {
  authoredPath,
  firstPartyAuthored,
  compiledApplication,
} from '../helpers/customization-fixture.js';
import type { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  archivedBillingBase,
  archivedBillingQuery,
} from '../helpers/archived-billing-probes.js';

export const id = (name: string) => 'northstar.app:' + name;
export const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6' as const,
});
export const quoteId = id('query.billable_quote'),
  sourceId = id('query.sales_order_get'),
  notesField = id('field.sales_order_notes'),
  proposalField = id('field.sales_order_billing_proposal');
export const precedingDeclarationReader =
  'f25df5af44df132045c67ba29eb9aebe1084dcc7';
export const precedingPublicationWriter =
  'f1829ea9ce70a886a050e043dce23cb12267335d';
export const precedingAllocationReader =
  '7046abc74feacc8943874f1ced6d4674ddcb7548';
export const readPermission = id('permission.billing_quote'),
  publishPermission = id('permission.billing_publish_terms');
export const plan = BillingPlanSchema.parse({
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
    quoteQueryId: quoteId,
    evidenceQueryId: sourceId,
    agreedInterval: {
      customerFieldId: id('field.sales_order_customer_party_id'),
      currencyFieldId: id('field.sales_order_currency'),
      startFieldId: id('field.sales_order_order_date'),
      endFieldId: id('field.sales_order_requested_date'),
      zone: 'UTC',
    },
    termsQueryId: sourceId,
    termsFieldId: proposalField,
    publishOperationId: id('operation.billing_publish'),
    overrideOperationId: id('operation.billing_override'),
    assignmentOperationId: id('operation.billing_assign'),
  },
});
export type BillingFixtureBase = {
  authored: unknown;
  release: unknown;
  ack: UnboundPermissionAcknowledgementInput;
};
export const currentBase: BillingFixtureBase = {
  authored: firstPartyAuthored,
  release: compiledApplication,
  ack: readUnboundPermissionAcknowledgementFor(
    authoredPath,
    id('package.application'),
  ),
};

export async function archivedBase(
  run: ArchivedRunner,
): Promise<BillingFixtureBase> {
  return (await run(archivedBillingBase, null)) as BillingFixtureBase;
}

export const meterUnit = 'northstar.app:capability.unit_copy';
export const openingReading = id('field.sales_order_opening_reading');
export const closingReading = id('field.sales_order_closing_reading');
export const meterPlan = BillingPlanSchema.parse({
  ...plan,
  id: 'period-usage',
  serviceUnit: 'subscription',
  schedule: { kind: 'anniversary', months: 1 },
  slots: [
    { kind: 'money', id: 'rate', currency: 'CAD', scale: 2 },
    { kind: 'quantity', id: 'included', unit: meterUnit, scale: 2 },
  ],
  components: [
    {
      id: 'overage',
      kind: 'meter',
      stage: 'afterCapBeforeTax',
      taxClassification: 'untaxed',
      streamId: 'copies',
      unit: meterUnit,
      overageRate: 'rate',
      allowanceProration: 'none',
      allowanceBasis: { kind: 'perCycle', quantity: 'included' },
    },
  ],
  bindings: {
    ...plan.bindings,
    arrearsSource: {
      kind: 'periodMeter',
      unit: meterUnit,
      streamId: 'copies',
      openingReadingFieldId: openingReading,
      closingReadingFieldId: closingReading,
      openingInstantFieldId: plan.bindings!.agreedInterval!.startFieldId,
      closingInstantFieldId: plan.bindings!.agreedInterval!.endFieldId,
    },
  },
});
// BILLING-G8: day and week rent and a copy meter on one agreed interval,
// with the meter's readings on the billed record.
export const timeMeterPlan = BillingPlanSchema.parse({
  ...plan,
  slots: [...plan.slots, ...meterPlan.slots],
  components: [...plan.components, ...meterPlan.components],
  bindings: {
    ...plan.bindings!,
    arrearsSource: { kind: 'agreedInterval' },
    meterReadings: [
      {
        streamId: 'copies',
        unit: meterUnit,
        readings: [
          {
            readingFieldId: openingReading,
            instantFieldId: plan.bindings!.agreedInterval!.startFieldId,
          },
          {
            readingFieldId: closingReading,
            instantFieldId: plan.bindings!.agreedInterval!.endFieldId,
          },
        ],
      },
    ],
  },
});
export const usageQuery = id('query.billing_usage');
export const trackedSlot = id('slot.service_equipment');
export type FixtureMode =
  | 'bound'
  | 'legacy'
  | 'declaration'
  | 'arrears'
  | 'interval'
  | 'booking'
  | 'evidence'
  | 'advance'
  | 'meterReadings'
  | 'wrongSlot';
export // B2 (s3a-ii): a daily fee billed in advance over the service-use protocol,
// ending at the actual return.
const advancePlan = BillingPlanSchema.parse({
  ...plan,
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
    ...plan.bindings!,
    arrearsSource: {
      kind: 'evidenceQuery',
      queryId: usageQuery,
      protocol: SERVICE_USE_PROTOCOL,
      subjectId: trackedSlot,
      earlyReturn: { bill: 'actualEnd' },
    },
  },
});
export function billingFixture(
  mode: FixtureMode,
  base: BillingFixtureBase = currentBase,
) {
  const p = parseAuthoredApplicationPackageJson(JSON.stringify(base.authored));
  const source = p.queries.find((q) => q.queryId === sourceId)!;
  if (source.queryType !== 'get')
    throw new Error('Expected an exact fixture query');
  const op = p.operations.find(
    (o) => o.operationId === id('operation.sales_order_release'),
  )!;
  const sourcePermission = p.permissions.find(
    (a) => a.permissionId === source.permission.targetId,
  )!;
  const writePermission = p.permissions.find(
    (a) => a.permissionId === op.permission.targetId,
  )!;
  const requirement = p.capabilityRequirements.find(
    (c) => c.capabilityId === 'northstar.sales:capability.fulfillment',
  )!;
  const booking =
    mode === 'booking' ||
    mode === 'wrongSlot' ||
    mode === 'evidence' ||
    mode === 'advance';
  const usagePermission = id('permission.read_service_usage');
  const usage = {
    ...source,
    tier: 'q2',
    queryId: usageQuery,
    permission: ref('permissionReference', usagePermission),
    selections: source.selections.map((selection, i) => ({
      ...selection,
      selectionId: id('selection.service_usage_' + i),
    })),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', sourceId) },
      resultFields: { usage: id('metric.service_usage') },
    },
  };
  const hold = {
    ...op,
    operationId: id('operation.hold_service'),
    readBack: ref('queryReference', sourceId),
    precondition: {
      kind: 'booleanPredicate',
      schemaVersion: 'v6',
      value: true,
    },
    effect: {
      kind: 'registeredCapabilityEffect',
      schemaVersion: 'v6',
      capability: ref('capabilityReference', BOOKING_CAPABILITY),
    },
    booking: {
      bindingVersion: 'booking.commitment/v1',
      declarationRevision: id('revision.service'),
      slotRevision: id('revision.equipment'),
      slotId: trackedSlot,
      ownerEntity: source.sourceEntity.targetId,
      resourceEntity: source.sourceEntity.targetId,
      resourceReadPermission: sourcePermission.permissionId,
      ownerReadPermission: sourcePermission.permissionId,
      operation: 'hold',
      kind: 'unit',
      fulfilmentMode: 'tracked',
      unit: plan.serviceUnit,
      scale: 0,
      maxBackdateDays: 1,
      holdSeconds: 900,
    },
  };
  // Confirm, start and return complete a tracked hire. Start and return take
  // Booking's own decision clock whenever no effective instant is entered.
  const stewardPermission = id('permission.service_booking_steward');
  const lifecycle = (['confirm', 'start', 'return'] as const).map((verb) => ({
    ...hold,
    operationId: id(`operation.${verb}_service`),
    confirmation: 'humanRequired' as const,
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
    queryId: quoteId,
    permission: ref('permissionReference', readPermission),
    selections: source.selections.map((s, i) => ({
      ...s,
      selectionId: id('selection.billing_quote_' + String(i)),
    })),
    readModel: {
      capability: ref('capabilityReference', BILLING_QUOTE_CAPABILITY),
      binding: 'northstar.billing:read_model.quote',
      queries: {
        evidence: ref('queryReference', sourceId),
      },
      resultFields: { explanation: id('metric.billing_explanation') },
    },
  };
  const permissions = [
    ...(booking
      ? [
          { ...sourcePermission, permissionId: usagePermission },
          {
            ...writePermission,
            action: 'transition' as const,
            permissionId: stewardPermission,
          },
        ]
      : []),
    { ...sourcePermission, permissionId: readPermission },
    { ...writePermission, permissionId: publishPermission },
  ];
  const b = plan.bindings!;
  const notes = p.fields.find((f) => f.fieldId === notesField)!;
  const termsSource = {
    ...source,
    selections: [
      ...source.selections,
      ...(mode === 'arrears' || mode === 'meterReadings'
        ? [openingReading, closingReading].map((field, index) => ({
            ...source.selections[0]!,
            field: ref('fieldReference', field),
            selectionId: id('selection.billing_meter_' + index),
            orderKey: 10001 + index,
          }))
        : []),
      {
        ...source.selections[0]!,
        field: ref('fieldReference', proposalField),
        selectionId: id('selection.sales_order_get_billing_proposal'),
        orderKey: 10000,
      },
    ],
  };
  const boundInput = {
    ...p,
    billingPlans: [
      mode === 'arrears'
        ? meterPlan
        : mode === 'meterReadings'
          ? timeMeterPlan
          : mode === 'advance'
            ? advancePlan
            : mode === 'interval'
              ? {
                  ...plan,
                  bindings: { ...b, arrearsSource: { kind: 'agreedInterval' } },
                }
              : mode === 'evidence'
                ? {
                    ...plan,
                    bindings: {
                      ...b,
                      arrearsSource: {
                        kind: 'evidenceQuery',
                        queryId: usageQuery,
                        protocol: SERVICE_USE_PROTOCOL,
                        subjectId: trackedSlot,
                      },
                    },
                  }
                : booking
                  ? {
                      ...plan,
                      bindings: {
                        ...b,
                        arrearsSource: {
                          kind: 'bookingActuals',
                          queryId: usageQuery,
                          slotId:
                            mode === 'wrongSlot'
                              ? id('slot.other')
                              : trackedSlot,
                        },
                      },
                    }
                  : plan,
    ],
    fields: [
      ...p.fields,
      ...(mode === 'arrears' || mode === 'meterReadings'
        ? [openingReading, closingReading].map((field, index) => ({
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
              baseUnit: ref('unitReference', meterUnit),
            },
          }))
        : []),
      {
        ...notes,
        fieldId: proposalField,
        label: 'Billing proposal',
        orderKey: 10000,
      },
    ],
    queries: [
      ...p.queries.filter((q) => q.queryId !== sourceId),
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
        permission: ref('permissionReference', publishPermission),
        readBack: ref('queryReference', sourceId),
        effect: {
          kind: 'registeredCapabilityEffect',
          schemaVersion: 'v6',
          capability: ref('capabilityReference', BILLING_TERMS_CAPABILITY),
        },
      })),
    ],
    capabilityRequirements: [
      ...p.capabilityRequirements,
      ...(booking
        ? [
            {
              ...requirement,
              capabilityId: BOOKING_USAGE_CAPABILITY,
              declaredEffects: ['read'],
            },
            {
              ...requirement,
              capabilityId: BOOKING_CAPABILITY,
              declaredEffects: ['appendFact'],
            },
          ]
        : []),
      ...(mode === 'arrears' || mode === 'meterReadings'
        ? [
            {
              ...requirement,
              capabilityId: meterUnit,
              declaredEffects: ['read'],
            },
          ]
        : []),
      { ...requirement, capabilityId: BILLING_TERMS_CAPABILITY },
      {
        ...requirement,
        capabilityId: BILLING_QUOTE_CAPABILITY,
        declaredEffects: ['read'],
      },
    ],
  };
  const input =
    mode === 'declaration'
      ? { ...p, billingPlans: [{ ...plan, bindings: undefined }] }
      : mode === 'legacy'
        ? {
            ...boundInput,
            billingPlans: [
              {
                ...plan,
                bindings: {
                  ...b,
                  agreedInterval: undefined,
                  evidenceFieldId: notesField,
                },
              },
            ],
          }
        : boundInput;
  const old = parseCompiledApplication(base.release);
  const bytes = normalizedBytes(JSON.parse(JSON.stringify(input)));
  return {
    bytes,
    old,
    permissions,
    ack: base.ack,
    languageVersion: p.languageVersion,
  };
}

export function compileBillingFixture(
  mode: FixtureMode,
  base?: BillingFixtureBase,
) {
  const { bytes, old, permissions, ack, languageVersion } = billingFixture(
    mode,
    base,
  );
  const args = compilerInput(
    bytes,
    expectedActiveReleaseFrom(old.application.compiled),
  );
  const compiled = compileApplicationRelease(
    {
      ...args,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion,
        normalizationProfileVersion: args.profile.normalizationProfileVersion,
      },
    },
    {
      ...ack,
      evaluatorBindings: [
        ...ack.evaluatorBindings!,
        ...(mode === 'declaration' ? [] : permissions).map((a) => ({
          permissionId: a.permissionId,
          resource: a.resource.targetId,
          action: a.action,
        })),
      ],
    },
  );
  return { compiled, bytes, old };
}

export function release(
  mode: FixtureMode = 'bound',
  base?: BillingFixtureBase,
) {
  const { compiled, bytes, old } = compileBillingFixture(mode, base);
  if (mode === 'wrongSlot') {
    assert.ok(
      compiled.status !== 'compiled' &&
        compiled.diagnostics.some(
          (d) => d.rule === 'BILLING_EVIDENCE_SOURCE_REQUIRED',
        ),
      JSON.stringify(compiled.diagnostics),
    );
    return;
  }
  if (mode === 'legacy') {
    assert.ok(
      compiled.status !== 'compiled' &&
        compiled.diagnostics.some(
          (d) => d.rule === 'BILLING_SOURCE_FIELDS_REQUIRED',
        ),
      'notes binding escaped compilation',
    );
    return;
  }
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.diagnostics),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    bootstrap: serializeRelease(old.bootstrap),
    applications: [
      ...old.applications.map(serializeRelease),
      serializeRelease({ compiled, normalizedDefinitionBytes: bytes }),
    ],
  };
}

/** Historical byte comparisons use the compiler that still owns the source storage. */
export async function archivedBillingRelease(
  mode: 'bound' | 'declaration',
  base: BillingFixtureBase,
): Promise<NonNullable<ReturnType<typeof release>>> {
  return withArchivedCustomizationRuntime(
    beforePurchaseApprovalBaseline,
    async (run) =>
      (await run(
        `
import { readFile } from 'node:fs/promises';
import { release } from './test/helpers/billing-terms-suite.ts';
const { mode, base } = JSON.parse(await readFile(process.argv[2], 'utf8'));
console.log(JSON.stringify(release(mode, base)));
`,
        { mode, base },
      )) as NonNullable<ReturnType<typeof release>>,
  );
}

export async function probeArchivedBilling(
  run: ArchivedRunner,
  f: Parameters<Parameters<typeof withOrderEntryFixture>[0]>[0],
) {
  const { host, port, database, user } = f.pool.options;
  const stored = () =>
    f.pool.query(`SELECT
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY to_jsonb(p)) FROM platform.active_release_pointers p) AS pointers,
        (SELECT jsonb_agg(to_jsonb(r) ORDER BY to_jsonb(r)) FROM platform.tenant_releases r) AS releases,
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY to_jsonb(p)) FROM platform.tenant_release_projection_links p) AS projections,
        (SELECT jsonb_agg(to_jsonb(c) ORDER BY to_jsonb(c)) FROM platform.tenant_release_chunk_links c) AS chunks,
        (SELECT jsonb_agg(to_jsonb(r) - 'desired_state' || jsonb_build_object('desired_state', encode(sha256(desired_state), 'hex')) ORDER BY to_jsonb(r)) FROM platform.app_package_revisions r) AS revisions,
        (SELECT jsonb_agg(to_jsonb(b) - 'canonical_bytes' || jsonb_build_object('canonical_bytes', encode(sha256(canonical_bytes), 'hex')) ORDER BY b.content_hash, b.artifact_kind) FROM platform.release_artifact_blobs b) AS artifacts`);
  const before = (await stored()).rows;
  const result = (await run(archivedBillingQuery, {
    databaseUrl: `postgresql://${user}@${host}:${port}/${database}`,
    identity: f.app.runtime.identity,
    item: f.item,
  })) as {
    outcome: string;
    code?: string;
    message?: string;
    recordIds?: string[];
  };
  assert.deepEqual(
    (await stored()).rows,
    before,
    'the archived probe changed stored release bytes',
  );
  return result;
}

export type JourneyFixture = Parameters<
  Parameters<typeof withOrderEntryFixture>[0]
>[0];
export const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
export const scopeParameter = id(
  'parameter.sales_order_get_legal_entity_scope',
);
export // Reads the released quote query as the buyer for one company.
const readQuote = (f: JourneyFixture, company: string, recordId: string) =>
  f.app.runtime.entry.run(buyer, (v) =>
    f.app.runtime.queryGateway.invoke(v, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: quoteId,
      arguments: { recordId, [scopeParameter]: company },
    }),
  );
export const explanation = (result: Awaited<ReturnType<typeof readQuote>>) =>
  JSON.parse(
    String(result.records[0]!.values[id('metric.billing_explanation')]),
  );
export const serviceValues = (
  f: JourneyFixture,
  anchor: string,
  end: string,
  version: unknown,
) => ({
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
export const termsFor = (
  ratePlan: unknown,
  anchor: string,
  values: Record<string, string> = { daily: '30', weekly: '100' },
) => ({
  schemaVersion: 'northstar.billing-rate-table/v1',
  version: 'first',
  currency: 'CAD',
  selector: { kind: 'base' },
  planDigest: compileRatePlan(ratePlan as typeof plan).digest,
  effectiveFrom: anchor,
  values,
});
export async function publishTerms(
  f: JourneyFixture,
  record: { recordId: string; revision: number },
) {
  assert.equal(
    (
      await f.invoke('billing_publish', {
        recordId: record.recordId,
        expectedRevision: record.revision,
      })
    ).outcome,
    'succeeded',
  );
}
export // Company B is a second legal entity in the SAME tenant and environment.
async function assertCompanyBRefused(f: JourneyFixture, recordId: string) {
  const other = await f.create(
    'legal_entity',
    {
      code: 'AR-B',
      name: 'Company B',
      status: id('option.legal_entity_status_active'),
      is_default: false,
    },
    {},
    false,
  );
  assert.equal(
    (await readQuote(f, other.recordId, recordId)).records.length,
    0,
  );
  const principal = await f.app.runtime.entry.run(buyer, async (v) => [
    v.tenantId,
    v.environmentId,
    v.principalId,
    f.scope,
  ]);
  await f.pool.query(
    'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL',
    principal,
  );
  assert.equal(
    (await readQuote(f, f.scope, recordId)).records[0]!.recordId,
    recordId,
  );
  await assert.rejects(() => readQuote(f, other.recordId, recordId), {
    code: 'SEMANTIC_QUERY_POLICY_DENIED',
  });
}
