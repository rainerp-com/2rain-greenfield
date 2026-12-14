import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  compilerInput,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { withoutCommerceReaders } from './without-stated-total.js';
import type { Authored } from './open-item-fixture.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';

/** Stage an unrelated header and its child rows using the existing frozen document machine. */
export function stockIssueFixture(
  name = 'custom_material_slip',
  costScope: 'header' | 'line' = 'line',
  base = composedApplicationDefinition(),
) {
  const app: Authored = JSON.parse(
    JSON.stringify(
      withoutCapabilityMoves(withoutCommerceReaders(base)),
    ).replaceAll('bookkeeping_draft', name),
  );
  const id = (kind: string, local: string) => `northstar.app:${kind}.${local}`;
  const header = id('entity', name);
  const line = id('entity', name + '_line');
  for (const entity of app.entities as Authored[])
    if (entity.entityId === header || entity.entityId === line)
      entity.companyOwnership = 'entityOwned';
  for (const surface of app.surfaces as Authored[])
    if (surface.documentEditor?.parentRelationId?.includes(name))
      delete surface.documentEditor;
  const operation = (app.operations as Authored[]).find(
    (o) => o.operationId === id('operation', name + '_post'),
  )!;
  operation.effect.capability.targetId =
    'northstar.inventory:capability.posting';
  const block = operation.documentPosting;
  const instant = structuredClone(
    (app.fields as Authored[]).find((f) => f.fieldId === block.roles.date)!,
  );
  instant.fieldId = id('field', name + '_effective');
  instant.orderKey = 120;
  instant.fieldType = {
    schemaVersion: 'v6',
    kind: 'dateTimeFieldType',
    precision: 'millisecond',
    timezoneSemantics: 'utcInstant',
  };
  app.fields.push(instant);
  const parent = (app.relations as Authored[]).find(
    (r) => r.relationId === block.lines.relation,
  )!;
  const link = (
    key: string,
    source: string,
    target: string,
    orderKey: number,
  ) => {
    const relationId = id('relation', name + '_' + key);
    app.relations.push({
      ...parent,
      relationId,
      orderKey,
      ownership: 'reference',
      sourceEntity: { ...parent.sourceEntity, targetId: source },
      targetEntity: { ...parent.targetEntity, targetId: target },
    });
    return relationId;
  };
  Object.assign(block, {
    engine: operation.effect.capability.targetId,
    bindingVersion: 'documentStock/v1',
    effect: 'issue',
    costing: 'quantityOnly',
    options: {},
    roles: {
      effectiveAt: instant.fieldId,
      quantity: block.roles.amount,
      unit: block.roles.account,
      item: link('material', line, id('entity', 'item'), 121),
      location: link('bin', line, id('entity', 'location'), 122),
      costObject: link(
        'allocation',
        costScope === 'line' ? line : header,
        id('entity', 'sales_order'),
        123,
      ),
    },
  });
  return { app, block, operation };
}

/** A second, separately confirmed document with just one link to its issue. */
export function addFullReturn(
  f: ReturnType<typeof stockIssueFixture>,
  name: string,
) {
  const returnName = 'custom_material_return';
  const copy = <T>(value: T): T =>
    JSON.parse(JSON.stringify(value).replaceAll(name, returnName));
  const app = f.app;
  for (const [collection, key] of Object.entries({
    entities: 'entityId',
    fields: 'fieldId',
    operations: 'operationId',
    queries: 'queryId',
    permissions: 'permissionId',
    stateMachines: 'machineId',
    storageMappings: 'storageMappingId',
    surfaces: 'surfaceId',
    assertions: 'assertionId',
  })) {
    const records: Authored[] = app[collection];
    for (const row of records.filter(
      (r) => r[key].includes(name) && !r[key].includes(name + '_line'),
    )) {
      const cloned = copy(row);
      if (typeof cloned.orderKey === 'number') cloned.orderKey += 500;
      records.push(cloned);
    }
  }
  const operation = app.operations.find(
    (o: Authored) => o.operationId === copy(f.operation.operationId),
  );
  const block = operation.documentPosting;
  const link = structuredClone(
    app.relations.find(
      (r: Authored) => r.relationId === f.block.roles.costObject,
    ),
  );
  link.relationId = 'northstar.app:relation.' + returnName + '_original';
  link.sourceEntity.targetId = block.header.entity;
  link.targetEntity.targetId = f.block.header.entity;
  app.relations.push(link);
  block.bindingVersion = 'documentStock/v2';
  block.effect = 'return';
  block.issueOperation = f.operation.operationId;
  block.roles = {
    effectiveAt: block.roles.effectiveAt,
    originalIssue: link.relationId,
  };
  delete block.lines;
  return { operation, block, name: returnName };
}

/** The installable fixture keeps the same policy bindings as the renamed document. */
export function stockIssueApplication(
  withReturn = false,
  valued = false,
  rails = false,
  effect: 'issue' | 'receive' = 'issue',
) {
  const name = 'custom_material_slip';
  const { app, block, operation } = stockIssueFixture(name);
  if (effect === 'receive') {
    assert.ok(!withReturn && !valued);
    block.bindingVersion = 'documentStock/v4';
    block.effect = effect;
  }
  // One declared cost object can be another record of the header's own type.
  app.relations.find(
    (r: Authored) => r.relationId === block.roles.costObject,
  ).targetEntity.targetId = block.header.entity;
  const fullReturn = withReturn
    ? addFullReturn({ app, block, operation }, name)
    : undefined;
  if (valued)
    for (const b of [block, ...(fullReturn ? [fullReturn.block] : [])]) {
      b.bindingVersion = 'documentStock/v3';
      b.costing = 'movingAverage';
    }
  if (rails) {
    for (const [operationId, family, effect, counter] of [
      [
        'inventory_transaction_post',
        'inventory_transaction',
        'transfer',
        'inventory_asset',
      ],
      ['goods_receipt_post', 'goods_receipt', 'receipt', 'accrued_liability'],
    ]) {
      app.operations.find(
        (o: Authored) =>
          o.operationId === 'northstar.app:operation.' + operationId,
      ).stockBinding = {
        bindingVersion: 'stockAccounting/v1',
        familyId: 'northstar.app:entity.' + family,
        effect,
        assetRole: 'northstar.ledger:role.inventory_asset',
        counterRole: 'northstar.ledger:role.' + counter,
      };
    }
  }
  const bootstrap = parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  ).bootstrap;
  app.package.provenance = 'firstParty';
  const bytes = normalizedBytes(app);
  const input = compilerInput(
    bytes,
    expectedActiveReleaseFrom(bootstrap.compiled),
  );
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    'apps/web/release/app.authored.json',
    app.package.packageId,
  );
  const bindings = JSON.parse(
    JSON.stringify(acknowledgement).replaceAll('bookkeeping_draft', name),
  ) as typeof acknowledgement;
  const copyBindings = <T>(rows: readonly T[]) =>
    fullReturn
      ? [
          ...rows,
          ...rows
            .filter(
              (r) =>
                JSON.stringify(r).includes(name) &&
                !JSON.stringify(r).includes(name + '_line'),
            )
            .map(
              (r) =>
                JSON.parse(
                  JSON.stringify(r).replaceAll(name, fullReturn.name),
                ) as T,
            ),
        ]
      : rows;
  const result = compileApplicationRelease(
    {
      ...input,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: input.profile.languageVersion,
        normalizationProfileVersion: input.profile.normalizationProfileVersion,
      },
    },
    {
      ...bindings,
      entries: copyBindings(bindings.entries),
      evaluatorBindings: copyBindings(bindings.evaluatorBindings ?? []),
    },
  );
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    result,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  return {
    name,
    fullReturn,
    operation,
    block,
    storage,
    application: {
      schemaVersion: 'northstar.web:compiled-application-release/v1',
      application: serializeRelease({
        compiled: result,
        normalizedDefinitionBytes: bytes,
      }),
      bootstrap: serializeRelease(bootstrap),
    },
  };
}
