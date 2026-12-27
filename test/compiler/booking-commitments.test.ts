import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import assert from 'node:assert/strict';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import test from 'node:test';
import * as customization from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { VALIDATION_NODE_VERSION } from '../../packages/canonical-model/src/formula-validation.js';
import { RECORD_TEMPLATE_OPERATION_READER } from '../../packages/canonical-model/src/record-template.js';
import {
  BOOKING_CAPABILITY,
  BOOKING_CLASS_OPERATION_READER,
  BOOKING_OPERATION_READER,
} from '../../packages/canonical-model/src/booking.js';
import {
  PROJECTION_FAMILY_IDS,
  compileApplication,
} from '../../packages/compiler/src/index.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import {
  withArchivedCustomizationRuntime,
  assertArchivedTenantEnvelope,
} from '../helpers/archived-customization-runtime.js';

import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  compilerInput,
  normalizedBytes,
  mustCompile,
  projectionPayload,
} from './helpers.js';

test(
  'both tenant runners reproduce the pre-booking v6 release without booking declarations',
  { skip: !process.env.CI },
  () =>
    withArchivedCustomizationRuntime(
      '47594bc60c4349d9a8b76dcdefe81503119aeaf8',
      assertArchivedTenantEnvelope,
    ),
);

function bookingSource() {
  const source = withoutCapabilityMoves(
    withoutCommerceReaders(composedApplicationDefinition()),
  );
  // Books' journal post carries a document-posting block, whose reader tops
  // the operation ladder (DOCUMENT-POSTING); these floors are measured
  // without it.
  const ops = (source.operations as Record<string, unknown>[]).filter(
    (op) => !('documentPosting' in op),
  );
  const capabilityRequirements = source.capabilityRequirements as Record<
    string,
    unknown
  >[];
  const registered = ops.find(
    (op) =>
      (op.effect as { kind: string }).kind === 'registeredCapabilityEffect',
  )!;
  const owner = ops.find(
    (op) => op.operationId === 'northstar.app:operation.item_update',
  )!;
  const capability = {
    ...capabilityRequirements.find((cap) =>
      (cap.declaredEffects as string[]).includes('appendFact'),
    )!,
    capabilityVersion: 1,
  };
  const effect = registered.effect as { capability: Record<string, unknown> };
  const operationId = 'northstar.app:operation.commit_time';
  const entity = 'northstar.app:entity.item';
  const queries = source.queries as {
    queryId: string;
    permission: { targetId: string };
  }[];
  const read = queries.find(
    (q) => q.queryId === (owner.readBack as { targetId: string }).targetId,
  )!.permission.targetId;
  const binding = {
    bindingVersion: 'booking.commitment/v1',
    declarationRevision: 'northstar.app:revision.unit',
    slotRevision: 'northstar.app:revision.appointment',
    slotId: 'northstar.app:slot.time',
    resourceEntity: entity,
    ownerEntity: entity,
    resourceReadPermission: read,
    ownerReadPermission: read,
    operation: 'confirm',
    kind: 'unit',
    fulfilmentMode: 'scheduled',
    maxBackdateDays: 0,
    holdSeconds: 60,
    unit: 'each',
    scale: 0,
  };
  const operation = {
    ...owner,
    operationId,
    tier: registered.tier,
    confirmation: 'humanRequired',
    precondition: {
      kind: 'booleanPredicate',
      schemaVersion: owner.schemaVersion,
      value: true,
    },
    effect: {
      ...effect,
      capability: { ...effect.capability, targetId: BOOKING_CAPABILITY },
    },
    booking: binding,
  };
  return {
    source,
    ops,
    capabilityRequirements,
    capability,
    owner,
    read,
    operation,
    operationId,
    binding,
  };
}

test('an authored booking operation compiles to the pinned gateway contract and demands its operation reader', () => {
  const {
    source,
    ops,
    capabilityRequirements,
    capability,
    owner,
    read,
    operation,
    operationId,
    binding,
  } = bookingSource();
  const input = (op: typeof operation & { permission?: unknown }) =>
    compilerInput(
      normalizedBytes({
        ...source,
        capabilityRequirements: [
          ...capabilityRequirements,
          { ...capability, capabilityId: BOOKING_CAPABILITY },
        ],
        operations: [...ops, op],
      }),
    );
  assert.equal(
    compileApplication(
      input({
        ...operation,
        permission: { ...(owner.permission as object), targetId: read },
      }),
    ).status,
    'failed',
    'booking commands require a write permission on the owner',
  );
  const compiled = mustCompile(input(operation));
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const payload = projectionPayload<{
    operations: {
      operationId: string;
      booking?: unknown;
      inputContract?: { closedArgumentKeys: string[] };
    }[];
  }>(compiled, family);
  const declared = payload.operations.find(
    (op) => op.operationId === operationId,
  )!;
  assert.deepEqual(declared.booking, binding);
  assertPinnedOperationDefinition(declared);
  assert.ok(declared.inputContract?.closedArgumentKeys.includes('arguments'));
  const ref = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === family,
  )!;
  assert.equal(
    ref.requiredRuntimeCapability.minimumVersion,
    BOOKING_OPERATION_READER,
  );
  assert.equal(
    compileApplication(input({ ...operation, confirmation: 'none' })).status,
    'failed',
  );
});

test('a class command compiles at the class operation reader, which tops the ladder above document posting', () => {
  const { source, capabilityRequirements, capability, operation, read } =
    bookingSource();
  const classOperation = {
    ...operation,
    booking: {
      ...operation.booking,
      bindingVersion: 'booking.class/v1',
      declarationRevision: 'northstar.app:revision.class',
      kind: 'class',
      operation: 'assignUnit',
      memberEntity: operation.booking.resourceEntity,
      memberReadPermission: read,
    },
  };
  const input = (op: Record<string, unknown>) =>
    compilerInput(
      normalizedBytes({
        ...source,
        capabilityRequirements: [
          ...capabilityRequirements,
          { ...capability, capabilityId: BOOKING_CAPABILITY },
        ],
        // The composed base keeps Books' document-posting block (reader 11).
        operations: [...(source.operations as unknown[]), op],
      }),
    );
  const compiled = mustCompile(input(classOperation));
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const declared = projectionPayload<{
    operations: { operationId: string; booking?: unknown }[];
  }>(compiled, family).operations.find(
    (op) => op.operationId === operation.operationId,
  )!;
  assert.deepEqual(declared.booking, classOperation.booking);
  assertPinnedOperationDefinition(declared);
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === family,
    )!.requiredRuntimeCapability.minimumVersion,
    BOOKING_CLASS_OPERATION_READER,
  );
  // A member type needs its own released read.
  assert.equal(
    compileApplication(
      input({
        ...classOperation,
        booking: {
          ...classOperation.booking,
          memberReadPermission: 'northstar.app:permission.nobody',
        },
      }),
    ).status,
    'failed',
  );
});

/** A custom record type with a template binding, added to `source` with `more`
 * and compiled as a first-party package: the floor check is the subject, not
 * the tenant sandbox gate. */
function boundTemplate(source: Record<string, unknown>, more: unknown[] = []) {
  const changes = (base: Record<string, unknown>, list: unknown[]) => {
    const result = customization.applyCustomizationPatches(
      base,
      list.map((c) => customization.CustomizationPatchSchema.parse(c)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored as Record<string, unknown>;
  };
  const entity = 'northstar.app:entity.custom_inspection';
  const withLines = changes(source, [
    {
      kind: 'addRecordType',
      label: 'Inspection',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity,
      label: 'Steps',
      fields: [{ label: 'Step', type: 'text' }],
    },
  ]);
  const offer = customization
    .customizationTargets(normalizeApplicationPackage(withLines))
    .templateBindings!.find((o) => o.frame.entityId === entity)!;
  const bound = changes(withLines, [
    customization.draftTemplateBinding([offer], {
      formId: offer.frame.formId,
      lifecycle: 'active',
      required: false,
      contextId: null,
      fields: offer.columns.map((c) => ({
        fieldId: c.fieldId,
        copyEligible: true,
      })),
    }),
    ...more,
  ]);
  const firstParty = {
    ...bound,
    package: {
      ...(bound.package as object),
      provenance: (source.package as { provenance: unknown }).provenance,
    },
  };
  const compiled = mustCompile(compilerInput(normalizedBytes(firstParty)));
  const ref = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!;
  assert.equal(
    ref.requiredRuntimeCapability.minimumVersion,
    RECORD_TEMPLATE_OPERATION_READER,
  );
  return compiled;
}

test('a record template binding compiles beside a booking operation at the template operation reader', () => {
  const { source, ops, capabilityRequirements, capability, operation } =
    bookingSource();
  const compiled = boundTemplate({
    ...source,
    capabilityRequirements: [
      ...capabilityRequirements,
      { ...capability, capabilityId: BOOKING_CAPABILITY },
    ],
    operations: [...ops, operation],
  });
  assert.ok(
    projectionPayload<{ operations: { booking?: unknown }[] }>(
      compiled,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ).operations.some((op) => op.booking),
    'the booking operation is still in the catalog',
  );
});

test('a record template binding compiles beside a validation rule at the template operation reader', () => {
  const { source, ops } = bookingSource();
  const price = 'northstar.app:field.item_price_cad';
  const schemaVersion = VALIDATION_NODE_VERSION;
  const compiled = boundTemplate({ ...source, operations: ops }, [
    {
      kind: 'addValidation',
      rule: {
        kind: 'validationRule',
        schemaVersion,
        ruleId: 'northstar.app:rule.custom_minimum_item_price',
        targetId: 'northstar.app:entity.item',
        boundOperationIds: [
          'northstar.app:operation.item_create',
          'northstar.app:operation.item_update',
        ],
        trigger: { schemaVersion, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Enter a price of at least $10.',
        fieldAnchors: [price],
        predicate: {
          schemaVersion,
          kind: 'comparison',
          operator: 'greaterThanOrEqual',
          left: {
            schemaVersion,
            kind: 'field',
            fieldId: price,
            select: 'value',
          },
          right: {
            schemaVersion,
            kind: 'literal',
            scalar: {
              kind: 'decimal',
              value: '10',
              precision: 38,
              scale: 4,
              currency: null,
              unit: null,
            },
          },
        },
      },
    },
  ]);
  assert.match(
    JSON.stringify(
      projectionPayload(compiled, PROJECTION_FAMILY_IDS.formulaRule),
    ),
    /rule\.custom_minimum_item_price/u,
    'the validation rule is still in the release',
  );
});
