import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  lowerStorageTargetV1,
  relationUsesCompanyKey,
} from '../../packages/compiler/src/storage.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { resolveLegalEntityRelationSemantics } from '../../packages/compiler/src/conformance.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  compileRoleBinding,
  type Authored,
} from '../helpers/role-binding-fixture.js';

const base: Authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
);
const entity = (local: string) => 'northstar.app:entity.' + local;
const shared = {
  kind: 'addRecordType',
  label: 'Category',
  fields: [{ label: 'Name', type: 'text' }],
} as const;
const owned = {
  kind: 'addRecordType',
  label: 'Job',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text' }],
} as const;
const link = (source: string, target: string, label = 'Link') => ({
  kind: 'addLink' as const,
  entity: entity(source),
  target: entity(target),
  label,
});
const apply = (
  patches: Extract<CustomizationPatch, { kind: 'changeSet' }>['patches'],
  definition: Authored = base,
) =>
  applyCustomizationPatches(
    definition,
    [{ kind: 'changeSet', patches }],
    undefined,
    true,
  );
function valid(
  patches: Extract<CustomizationPatch, { kind: 'changeSet' }>['patches'],
) {
  const applied = apply(patches);
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied;
}
function compile(
  patches: Extract<CustomizationPatch, { kind: 'changeSet' }>['patches'],
) {
  const applied = valid(patches);
  return compileRoleBinding(applied.authored, applied.permissionBindings);
}
const headers = ['purchase_order', 'sales_order', 'item', 'location'];
const job = () => ({ ...owned, fields: [...owned.fields] });
const category = () => ({ ...shared, fields: [...shared.fields] });

test('the existing compiler package fixture retains every physical relation key', () => {
  const input = JSON.parse(
    readFileSync(
      'test/fixtures/g1/compiler/package-byte-envelope.authored.json',
      'utf8',
    ),
  );
  const storage = lowerStorageTargetV1(normalizeApplicationPackage(input));
  const keys = storage.relations.map((r) => [
    r.relationId,
    r.foreignKey.sourceColumns,
    r.foreignKey.targetColumns,
  ]);
  assert.equal(
    createHash('sha256').update(canonicalize(keys)).digest('hex'),
    '3733cc4342f54e7942805e85a50ecaa09445951ee1a5cb57a07ac7e1cd79c3a6',
  );
});
test('the uncustomized application retains every released relation key', async () => {
  const digest = (storage: ReturnType<typeof lowerStorageTargetV1>) =>
    createHash('sha256')
      .update(
        JSON.stringify(
          storage.relations.map((r) => [
            r.relationId,
            r.foreignKey.sourceColumns,
            r.foreignKey.targetColumns,
          ]),
        ),
      )
      .digest('hex');
  assert.equal(
    digest(lowerStorageTargetV1(normalizeApplicationPackage(base))),
    digest(await governedStorageTarget()),
  );
});
test('built-in header links compile with the target company in both foreign key tuples exactly when required', () => {
  const patches = headers.map((source) =>
    link(source, 'custom_category', 'Group'),
  );
  const result = compile([
    category(),
    job(),
    ...patches,
    ...headers.slice(0, 2).map((s) => link(s, 'custom_job', 'Job')),
  ]);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result),
  );
  const storage = result.bundle.artifacts
    .map(
      (a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)) as Authored,
    )
    .find((a) => a.kind === 'storageTargetPayload')!;
  for (const source of headers) {
    for (const label of headers.indexOf(source) < 2
      ? ['group', 'job']
      : ['group']) {
      const r = (storage.relations as Authored[]).find(
        (r) =>
          r.relationId === 'northstar.app:relation.' + source + '_' + label,
      )!;
      const scope = [
        'tenant_id',
        'environment_id',
        ...(label === 'job' ? ['legal_entity_id'] : []),
      ];
      assert.deepEqual(r.foreignKey.sourceColumns, [
        ...scope,
        r.relationColumn.physicalName,
      ]);
      assert.deepEqual(r.foreignKey.targetColumns, [...scope, 'record_id']);
      assert.equal(r.relationColumn.nullable, true);
    }
  }
});
test('scalar references on order pages leave room for a linked record', () => {
  for (const source of ['purchase_order', 'sales_order']) {
    const applied = valid([job(), link(source, 'custom_job', 'Job')]);
    const page = (applied.authored.surfaces as Authored[]).find(
      (s) => s.surfaceId === 'northstar.app:surface.' + source + '_detail',
    )!;
    assert.ok(
      page.composition.fields.some(
        (column: Authored) =>
          column.field === 'northstar.app:relation.' + source + '_job' &&
          column.reference?.query.targetId ===
            'northstar.app:query.custom_job_get',
      ),
      'order page omitted its scoped job label',
    );
  }
});
test('the first built-in order link keeps the existing surface reader floor', () => {
  for (const patches of [
    [job()],
    [job(), link('purchase_order', 'custom_job')],
    [job(), link('sales_order', 'custom_job')],
  ]) {
    const result = compile(patches);
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'compiled' ? [] : result),
    );
    assert.equal(
      result.bundle.releaseManifest.projections.find(
        (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      )?.requiredRuntimeCapability.minimumVersion,
      43,
    );
  }
});
test('shared headers cannot point at company-owned targets', () => {
  for (const source of ['item', 'location']) {
    const result = compile([job(), link(source, 'custom_job')]);
    assert.ok(
      result.status !== 'compiled',
      'shared header admitted company target',
    );
    assert.match(
      JSON.stringify(result),
      /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u,
    );
  }
});
test('storage refuses an undecidable tenant link even when conformance is bypassed', () => {
  const applied = valid([job(), link('item', 'custom_job')]);
  const normalized = normalizeApplicationPackage(applied.authored);
  assert.throws(
    () => lowerStorageTargetV1(normalized),
    /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED: northstar.app:relation.item_link/u,
    'storage admitted an unscoped link',
  );
});
test('storage rejects same-company tenant keys missing either physical company column', () => {
  const storage = lowerStorageTargetV1(normalizeApplicationPackage(base));
  const order = storage.entities.find(
    (e) => e.entityId === entity('purchase_order'),
  )!;
  for (const [sourceScoped, targetScoped] of [
    [true, false],
    [false, true],
  ] as const) {
    assert.throws(
      () =>
        relationUsesCompanyKey({
          origin: 'declaredRelation',
          source: sourceScoped ? order : { entityId: order.entityId },
          targetEntityId: entity('custom_job'),
          relationId: 'order-job',
          semantics: 'sameEntity',
          targetLegalEntityScoped: targetScoped,
        }),
      /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED: order-job/u,
      'storage accepted an inconsistent same-company key',
    );
  }
});
test('authored companyOwnership cannot promote a built-in shared source', () => {
  const forged = structuredClone(base);
  const source = forged.entities.find(
    (e: Authored) => e.entityId === entity('item'),
  );
  source.companyOwnership = 'entityOwned';
  const result = apply([job(), link('item', 'custom_job')], forged);
  assert.equal(
    result.status === 'refused' && result.code,
    'CUSTOMIZE_BUILTIN_COMPANY_OWNERSHIP',
  );
  const entities = normalizeApplicationPackage(
    valid([job()]).authored,
  ).entities;
  const target = entities.find((e) => e.entityId === entity('custom_job'))!;
  assert.equal(
    resolveLegalEntityRelationSemantics(base.package.packageId, source, target),
    null,
    'authored ownership promoted a built-in',
  );
});
test('party, engine-owned sources, built-in targets and mandatory built-in links refuse by name', () => {
  for (const source of [
    'party',
    'reservation',
    'purchase_order_line',
    'sales_order_line',
    'inventory_transaction',
    'goods_receipt',
    'shipment',
    'customer_invoice',
  ]) {
    const result = apply([job(), link(source, 'custom_job')]);
    assert.equal(
      result.status === 'unsupported' && result.missingCapability,
      'links on this source record type',
      source,
    );
  }
  for (const [source, target] of [
    ['purchase_order', 'sales_order'],
    ['purchase_order', 'party'],
    ['item', 'location'],
  ] as const) {
    const result = apply([link(source, target)]);
    assert.equal(
      result.status === 'unsupported' && result.missingCapability,
      'built-in links to built-in targets',
    );
  }
  const result = apply([
    job(),
    { ...link('purchase_order', 'custom_job'), required: true },
  ]);
  assert.equal(
    result.status === 'unsupported' && result.missingCapability,
    'required links on built-in record types',
  );
});
