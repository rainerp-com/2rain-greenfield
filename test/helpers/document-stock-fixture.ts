import assert from 'node:assert/strict';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { STORED_MONEY_CURRENCIES } from '../../packages/canonical-model/src/record-members.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  compilerInput,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import { composedApplicationDefinition } from './design-in-use.js';
import { withoutCommerceReaders } from './without-stated-total.js';
import type { Authored } from './open-item-fixture.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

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
  /** RETURN-PART-1: the return gets its own lines (documentStock/v7). */
  part = false,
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
      (r) =>
        r[key].includes(name) && (part || !r[key].includes(name + '_line')),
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
  if (part) {
    const line = block.header.entity + '_line';
    const parent = copy(
      app.relations.find(
        (r: Authored) => r.relationId === f.block.lines.relation,
      ),
    );
    const originalLine = structuredClone(link);
    originalLine.relationId += '_line';
    originalLine.orderKey += 1;
    originalLine.sourceEntity.targetId = line;
    originalLine.targetEntity.targetId = f.block.header.entity + '_line';
    app.relations.push(parent, originalLine);
    block.bindingVersion = 'documentStock/v7';
    block.lines = {
      entity: line,
      relation: parent.relationId,
      originalLine: originalLine.relationId,
      quantity: copy(f.block.roles.quantity),
    };
  } else delete block.lines;
  return { operation, block, name: returnName };
}

/** STOCK-BOOKS-CARRY-2: a second required price on the receipt's lines. `posts`
 * makes the receipt value stock from it: another meaning of the same action. */
export const SECOND_PRICE =
  'northstar.app:field.custom_material_slip_line_other_cost';

export function pricedReceiptFixture(second?: 'declared' | 'posts') {
  const f = stockIssueFixture();
  const { app, block } = f;
  const currency =
    block.header.entity.replace(':entity.', ':field.') + '_currency';
  const field = (id: string) =>
    (app.fields as Authored[]).find((r) => r.fieldId === id)!;
  field(currency).collation = 'binary';
  app.logicalFields = [
    ...(app.logicalFields ?? []),
    {
      schemaVersion: 'v6',
      logicalType: 'currencyCode',
      allowedValues: [...STORED_MONEY_CURRENCIES],
      fieldId: currency,
      entityId: block.header.entity,
    },
  ];
  const price = structuredClone(field(block.roles.quantity));
  price.fieldId =
    block.header.entity.replace(':entity.', ':field.') + '_line_unit_cost';
  price.label = 'Unit cost';
  price.orderKey = 50;
  const prices = [{ price, suffix: '_unit_cost' }];
  if (second)
    prices.push({
      price: {
        ...structuredClone(price),
        fieldId: SECOND_PRICE,
        label: 'Other cost',
        orderKey: 51,
      },
      suffix: '_other_cost',
    });
  for (const { price: added, suffix } of prices) {
    app.fields.push(added);
    for (const query of app.queries as Authored[]) {
      if (query.sourceEntity?.targetId !== added.entity.targetId) continue;
      const selection = structuredClone(
        query.selections.find(
          (entry: Authored) => entry.field.targetId === block.roles.quantity,
        ),
      );
      if (!selection) continue;
      selection.field.targetId = added.fieldId;
      selection.selectionId += suffix;
      selection.orderKey = added.orderKey;
      query.selections.push(selection);
    }
  }
  Object.assign(block, {
    bindingVersion: 'documentStock/v5',
    effect: 'receive',
    costing: 'actual',
    roles: {
      ...block.roles,
      currency,
      unitCost: second === 'posts' ? SECOND_PRICE : price.fieldId,
    },
  });
  return f;
}

/** SUPPLIER-CREDIT-1: a return that sends part of the priced arrival back. */
export function addSendBack(f: ReturnType<typeof stockIssueFixture>) {
  const returned = addFullReturn(f, 'custom_material_slip', true);
  const { app } = f;
  const { block } = returned;
  // The return states no cost of its own.
  const cost = `northstar.app:field.${returned.name}_line_unit_cost`;
  app.fields = app.fields.filter((r: Authored) => r.fieldId !== cost);
  for (const query of app.queries as Authored[])
    if (Array.isArray(query.selections))
      query.selections = query.selections.filter(
        (entry: Authored) => entry.field?.targetId !== cost,
      );
  block.bindingVersion = 'documentStock/v8';
  block.effect = 'sendBack';
  block.costing = 'actual';
  block.receiveOperation = f.operation.operationId;
  delete block.issueOperation;
  block.roles = {
    effectiveAt: block.roles.effectiveAt,
    originalReceipt: block.roles.originalIssue,
  };
  return returned;
}

// A separate issue reads the frozen value of the new stock. Give it its
// own record ids, transitions and permissions on the same release.
export function addValuedIssue(app: Authored, orderOffset = 500) {
  const name = 'custom_material_take';
  const issue = stockIssueFixture(name);
  issue.block.bindingVersion = 'documentStock/v3';
  issue.block.costing = 'movingAverage';
  issue.app.relations.find(
    (r: Authored) => r.relationId === issue.block.roles.costObject,
  ).targetEntity.targetId = issue.block.header.entity;
  for (const collection of [
    'entities',
    'fields',
    'operations',
    'queries',
    'permissions',
    'stateMachines',
    'storageMappings',
    'surfaces',
    'assertions',
    'relations',
  ]) {
    for (const row of issue.app[collection] as Authored[]) {
      if (!JSON.stringify(row).includes(name)) continue;
      if (typeof row.orderKey === 'number') row.orderKey += orderOffset;
      app[collection].push(row);
    }
  }
  return { name, block: issue.block, operation: issue.operation };
}

/** LOT-SERIAL-2: each line of the document can name a lot or serial number. */
function withLineNumbers({
  app,
  block,
}: Pick<ReturnType<typeof stockIssueFixture>, 'app' | 'block'>) {
  const unit = (app.fields as Authored[]).find(
    (f) => f.fieldId === block.roles.unit,
  )!;
  const number = structuredClone(unit);
  number.fieldId =
    block.header.entity.replace(':entity.', ':field.') + '_line_lot';
  number.label = 'Lot or serial';
  number.presence = 'optional';
  number.orderKey = 52;
  app.fields.push(number);
  for (const query of app.queries as Authored[]) {
    const selection = query.selections?.find(
      (entry: Authored) => entry.field.targetId === block.roles.unit,
    );
    if (query.sourceEntity?.targetId !== number.entity.targetId || !selection)
      continue;
    query.selections.push({
      ...structuredClone(selection),
      field: { ...selection.field, targetId: number.fieldId },
      selectionId: selection.selectionId + '_lot',
      orderKey: 52,
    });
  }
  block.roles.trackingNumber = number.fieldId;
}

/** The installable fixture keeps the same policy bindings as the renamed document. */
export function stockIssueApplication(
  withReturn: boolean | 'part' | 'partNumbered' = false,
  valued = false,
  /** `purchases`: receipts and supplier returns only, so stock may be moved by hand and parts merged. */
  rails: boolean | 'returns' | 'purchases' = false,
  effect: 'issue' | 'receive' = 'issue',
  /** STOCK-BOOKS-CARRY-2: a priced receipt with two prices; `after` is the
   * application this one replaces on the same tenant. */
  prices?: { readonly second: 'declared' | 'posts'; readonly after?: unknown },
  /** SCAN-1: what a test adds to the design before it is compiled. */
  design?: (app: Authored) => void,
) {
  const name = 'custom_material_slip';
  const priced = effect === 'receive' && valued;
  const { app, block, operation } = priced
    ? pricedReceiptFixture(prices?.second)
    : stockIssueFixture(name);
  design?.(app);
  if (effect === 'receive')
    assert.ok(!withReturn || (priced && withReturn === 'part'));
  if (effect === 'receive' && !valued) {
    block.bindingVersion = 'documentStock/v4';
    block.effect = effect;
  }
  // One declared cost object can be another record of the header's own type.
  app.relations.find(
    (r: Authored) => r.relationId === block.roles.costObject,
  ).targetEntity.targetId = block.header.entity;
  const part = withReturn === 'part' || withReturn === 'partNumbered';
  if (withReturn === 'partNumbered') withLineNumbers({ app, block });
  const fullReturn =
    withReturn && priced
      ? addSendBack({ app, block, operation })
      : withReturn
        ? addFullReturn({ app, block, operation }, name, part)
        : undefined;
  const take = priced ? addValuedIssue(app, withReturn ? 750 : 500) : undefined;
  if (valued && !priced)
    for (const b of [block, ...(fullReturn ? [fullReturn.block] : [])]) {
      if (b.bindingVersion !== 'documentStock/v7')
        b.bindingVersion = 'documentStock/v3';
      b.costing = 'movingAverage';
    }
  // RETURN-PART-1: the slip's own record type is where its cost is recorded.
  if (part && valued && !priced) {
    app.costObjects = [{ entityId: block.header.entity }];
    block.costObjectLink = block.roles.costObject;
  }
  if (rails) {
    for (const [operationId, family, effect, counter] of [
      ...(rails === 'purchases'
        ? []
        : [
            [
              'inventory_transaction_post',
              'inventory_transaction',
              'transfer',
              'inventory_asset',
            ],
          ]),
      ['goods_receipt_post', 'goods_receipt', 'receipt', 'accrued_liability'],
      ...(rails === 'returns' || rails === 'purchases'
        ? [
            [
              'goods_receipt_return',
              'goods_receipt',
              'receipt',
              'accrued_liability',
            ],
          ]
        : []),
    ]) {
      const posts = app.operations.find(
        (o: Authored) =>
          o.operationId === 'northstar.app:operation.' + operationId,
      );
      // The built-in receipt is of the frozen design only (BUILT-IN-OUT-1).
      if (!posts && family === 'goods_receipt') continue;
      posts.stockBinding = {
        bindingVersion: 'stockAccounting/v1',
        familyId: 'northstar.app:entity.' + family,
        effect,
        assetRole: 'northstar.ledger:role.inventory_asset',
        counterRole: 'northstar.ledger:role.' + counter,
      };
    }
  }
  const bootstrap = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  ).bootstrap;
  const before = prices?.after
    ? parseCompiledApplication(prices.after).application
    : undefined;
  app.package.provenance = 'firstParty';
  const bytes = normalizedBytes(app);
  const input = compilerInput(
    bytes,
    expectedActiveReleaseFrom((before ?? bootstrap).compiled),
  );
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    'apps/web/release/app.authored.json',
    app.package.packageId,
  );
  const bindings = JSON.parse(
    JSON.stringify(acknowledgement).replaceAll('bookkeeping_draft', name),
  ) as typeof acknowledgement;
  const copyBindings = <T>(rows: readonly T[]) => {
    const others = [take, fullReturn].flatMap((other) =>
      other ? [other.name] : [],
    );
    const copies = others.flatMap((other) =>
      rows.flatMap((row) => {
        const text = JSON.stringify(row);
        if (
          !text.includes(name) ||
          (fullReturn && !part && text.includes(name + '_line'))
        )
          return [];
        return [JSON.parse(text.replaceAll(name, other)) as T];
      }),
    );
    return [...rows, ...copies];
  };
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
    take,
    fullReturn,
    operation,
    block,
    storage,
    application: before
      ? {
          schemaVersion: 'northstar.web:compiled-application-release/v2',
          applications: [
            serializeRelease(before),
            serializeRelease({
              compiled: result,
              normalizedDefinitionBytes: bytes,
            }),
          ],
          bootstrap: serializeRelease(bootstrap),
        }
      : {
          schemaVersion: 'northstar.web:compiled-application-release/v1',
          application: serializeRelease({
            compiled: result,
            normalizedDefinitionBytes: bytes,
          }),
          bootstrap: serializeRelease(bootstrap),
        },
  };
}
