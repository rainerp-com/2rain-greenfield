import '../helpers/use-orders-design.js';
import { pricedValues } from '../../packages/canonical-model/src/starting-value-schema.js';
import { pricingCivilDay } from '../../packages/runtime/src/civil-date.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  bindLineTotals,
  compiledResolvedValuesSchema,
  DATED_RESOLUTION_OPERATION_READER,
  RESOLVED_VALUE_OPERATION_READER,
} from '../../packages/canonical-model/src/line-totals.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { withoutStatedTotal } from '../helpers/without-stated-total.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  governedProjection,
  governedStorageTarget,
} from '../helpers/governed-storage-target.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const authored = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
);
const line = 'northstar.app:entity.sales_order_line';
const bind = (source: unknown) =>
  bindLineTotals(normalizeApplicationPackage(source));

test('a civil pricing date stays literal and a captured instant uses the company calendar', async () => {
  const instant = '2020-04-17T00:00:00.000Z';
  const calendarAt = async (at: Date) => {
    assert.equal(at.toISOString(), instant);
    return new Map([
      [0, { day: '2020-04-16', start: '2020-04-16T06:00:00.000Z' }],
    ]);
  };
  const saved = {
    schemaVersion: 'northstar.date-time-value/v1',
    instant,
    civil: '2020-04-17T09:00:00.000',
    offsetSeconds: 32400,
    zone: 'Asia/Tokyo',
    tzdbVersion: '2020a',
    zoneSource: { kind: 'perRecordIana' },
  };
  assert.equal(
    await pricingCivilDay('2020-04-17', async () =>
      assert.fail('civil input read a zone'),
    ),
    '2020-04-17',
  );
  assert.equal(await pricingCivilDay(saved, calendarAt), '2020-04-16');
  assert.equal(await pricingCivilDay(instant, calendarAt), '2020-04-16');
  assert.equal(await pricingCivilDay('2020-02-30', calendarAt), undefined);
});

test('a fresh release binds every price source and exposes no bootstrap line writer', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'g15-release-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, 'app.compiled');
  execFileSync(
    process.execPath,
    ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts'],
    {
      env: { ...process.env, NORTH_STAR_APP_COMPILED_PATH: output },
    },
  );
  const { bootstrap, application } = parseCompiledApplication(
    readCompiledRelease(output),
  );
  const empty = parseNormalizedApplicationPackageJson(
    bootstrap.normalizedDefinitionBytes,
  );
  assert.equal(empty.fields.length, 0);
  assert.equal(empty.operations.length, 0);
  assert.equal(empty.storageMappings.length, 0);
  assert.ok(!('resolvedValues' in empty));

  const full = parseNormalizedApplicationPackageJson(
    application.normalizedDefinitionBytes,
  );
  assert.ok('resolvedValues' in full && full.resolvedValues?.length);
  const bindings = bindLineTotals(full);
  assert.ok(bindings.status === 'bound');
  for (const rule of pricedValues(full.resolvedValues)) {
    assert.ok(
      bindings.binding.resolved
        .get(rule.entityId)
        ?.some((field) => field.fieldId === rule.fieldId),
    );
    for (const id of [
      rule.referenceQueryId,
      rule.tiers.tables.queryId,
      rule.tiers.tables.assignment.queryId,
      rule.tiers.rows.queryId,
    ]) {
      const query = full.queries.find((candidate) => candidate.queryId === id);
      assert.ok(query, id);
      assert.ok(
        full.storageMappings.some(
          (mapping) => mapping.entity.targetId === query.sourceEntity.targetId,
        ),
        id,
      );
    }
  }
});

test('G15 binds editor sources to storage IDs and pins them only on the declaring record writes', async () => {
  const bound = bind(authored);
  assert.ok(bound.status === 'bound');
  const rules = bound.binding.resolved.get(line);
  assert.ok(compiledResolvedValuesSchema.safeParse(rules).success);
  assert.doesNotMatch(JSON.stringify(rules), /queryId|:query\./iu);
  const catalog = parsePinnedOperationCatalog(
    (await governedProjection(PROJECTION_FAMILY_IDS.operationCatalog)).payload,
  );
  const writers = catalog.filter(
    (op) => 'inputContract' in op && op.inputContract?.resolvedValues,
  );
  assert.deepEqual(
    writers.map((op) => op.operationId).sort(),
    ['create', 'update'].map(
      (verb) => 'northstar.app:operation.sales_order_line_' + verb,
    ),
  );
  for (const op of writers) {
    assert.ok('inputContract' in op);
    assert.deepEqual(op.inputContract?.resolvedValues, rules);
    assert.equal(
      op.inputContract?.fields.find((f) => f.fieldId === rules![0]!.fieldId)
        ?.required,
      false,
    );
  }
  const { application } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  assert.equal(
    application.compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    // X30 merge: the purchase order's declared staged amendment tops the
    // ladder, above the dated-resolution reader this release also needs.
    STAGED_CHANGE_WRITER_OPERATION_READER,
  );
  assert.ok(
    DATED_RESOLUTION_OPERATION_READER < STAGED_CHANGE_WRITER_OPERATION_READER,
  );
  const undated = withoutCapabilityMoves(withoutStatedTotal(authored));
  const priceOnly = compileRental(undated, []);
  assert.ok(priceOnly.status === 'compiled');
  assert.equal(
    priceOnly.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    RESOLVED_VALUE_OPERATION_READER,
  );
  const absent = { ...authored };
  delete absent.resolvedValues;
  const legacy = bind(absent);
  assert.ok(legacy.status === 'bound' && legacy.binding.resolved.size === 0);
});

test('G15 refuses mismatched source ownership, filtered queries, inferred evidence and incompatible decimals', () => {
  for (const [change, message] of [
    ['relation', /must belong/],
    ['query', /stored row queries/],
    ['writer', /one writer/],
    ['basis', /distinct basis/],
    ['amount', /compatible stored types/],
    ['input', /independent/],
  ] as const) {
    const source = structuredClone(authored);
    const rule = source.resolvedValues[0];
    switch (change) {
      case 'relation':
        rule.tiers.rows.relationId = rule.tiers.tables.assignment.relationId;
        break;
      case 'query':
        source.queries.find(
          (q: { queryId: string }) => q.queryId === rule.tiers.rows.queryId,
        ).filter = {
          kind: 'booleanPredicate',
          schemaVersion: 'v6',
          value: false,
        };
        break;
      case 'writer':
        rule.actorFieldId = rule.basisFieldId;
        break;
      case 'basis':
        rule.basis.fallback = rule.basis.ranked;
        break;
      case 'amount':
        rule.referenceValueFieldId = rule.referenceFieldId;
        break;
      case 'input':
        rule.tiers.rows.quantityFieldId = rule.fieldId;
        break;
    }
    const result = bind(source);
    assert.ok(result.status === 'refused', change);
    assert.match(result.message, message, change);
  }
});

test('G15 storage declarations reject editor-only table selection and display bindings', () => {
  for (const key of ['pick', 'getQueryId', 'labelFieldId']) {
    const source = structuredClone(authored);
    const tiers = source.resolvedValues[0].tiers;
    if (key === 'pick') tiers.pick = 'table';
    else
      tiers.tables[key] =
        key === 'getQueryId'
          ? 'northstar.app:query.price_list_get'
          : 'northstar.app:field.price_list_code';
    assert.throws(
      () => normalizeApplicationPackage(source),
      { name: 'CanonicalModelError', message: 'CANON_SCHEMA_INVALID' },
      key,
    );
  }
});

test('the shipped entry lookup index leads with list, item and minimum inside the storage scope', async () => {
  const target = await governedStorageTarget();
  const rule = authored.resolvedValues[0].tiers.rows;
  const link = target.relations.find((r) => r.relationId === rule.relationId)!;
  const entry = target.entities.find(
    (e) => e.entityId === link.sourceEntityId,
  )!;
  const columns = [
    'tenant_id',
    'environment_id',
    ...(entry.legalEntity ? [entry.legalEntity.column] : []),
    link.relationColumn.physicalName,
    ...[rule.referenceFieldId, rule.minimumFieldId].map(
      (id) =>
        entry.columns.find((c) => c.canonicalFieldId === id)!.physicalName,
    ),
  ];
  assert.ok(
    entry.indexes.some(
      (index) => index.columnNames.join('/') === columns.join('/'),
    ),
    'the shipped release has no composite lookup index',
  );
});

test('dated selection requires native civil bounds, a declared permission and its own reader even at the default floor', () => {
  for (const change of ['range', 'permission', 'company', 'floor'] as const) {
    const source = structuredClone(authored);
    const p = source.resolvedValues[0].selectionPolicy;
    if (change === 'range')
      p.rowRange.toFieldId = source.resolvedValues[0].tiers.rows.minimumFieldId;
    if (change === 'company') p.restrictFallbackFieldId = p.headerDateFieldId;
    if (change === 'permission')
      p.overridePermissionId = 'northstar.app:permission.unknown';
    if (change === 'floor') p.maximumReductionPercent = 10;
    assert.equal(
      bind(source).status,
      change === 'floor' ? 'bound' : 'refused',
      change,
    );
  }
});

test('pricing rules may share a frozen date only when they read the same header date', () => {
  const source = structuredClone(authored);
  const first = source.resolvedValues[0];
  const second = structuredClone(first);
  const cloneField = (id: string) => {
    const newId = id + '_other';
    const field = source.fields.find(
      (f: { fieldId: string }) => f.fieldId === id,
    );
    source.fields.push({
      ...field,
      fieldId: newId,
      orderKey: field.orderKey + 1000,
    });
    return newId;
  };
  for (const key of [
    'fieldId',
    'actorFieldId',
    'basisFieldId',
    'referenceValueFieldId',
    'tableFieldId',
    'sourceRowFieldId',
  ])
    second[key] = cloneField(first[key]);
  second.selectionPolicy.sourceRevisionFieldId = cloneField(
    first.selectionPolicy.sourceRevisionFieldId,
  );
  source.resolvedValues.push(second);
  assert.equal(bind(source).status, 'bound');
  second.selectionPolicy.headerDateFieldId = cloneField(
    first.selectionPolicy.headerDateFieldId,
  );
  assert.equal(
    bind(source).status,
    'refused',
    'conflicting header dates shared a frozen output',
  );
});

test('the currency mutation compares the shipped display label with its distinct stored code', () => {
  const surface = authored.surfaces.find((s: { surfaceId: string }) =>
    s.surfaceId.endsWith(':surface.sales_order_form'),
  );
  const currency = surface.documentEditor.headerFields.find(
    (f: { fieldId: string }) =>
      f.fieldId.endsWith(':field.sales_order_currency'),
  );
  const usd = currency.presentation.options.find(
    (o: { value: string }) => o.value === 'USD',
  );
  assert.notEqual(usd.label, usd.value);
  const controls = JSON.parse(
    readFileSync('test/evidence/G15-PRICE-DATES.expected-red.json', 'utf8'),
  );
  const mutation = controls.entries.find(
    (c: { name: string }) => c.name === 'g15-stored-currency',
  );
  assert.ok(
    mutation.replacement.includes(`= '${usd.value}' THEN '${usd.label}' ELSE`),
    'the mutation must resolve USD to its actual non-null display label',
  );
});
