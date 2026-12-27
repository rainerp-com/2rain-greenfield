import '../helpers/use-orders-design.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import {
  normalizeApplicationPackage,
  VersionedAuthoredApplicationPackageSchema,
} from '../../packages/canonical-model/src/index.js';
import {
  lineFillOperations,
  scaledLineValue,
  LINE_FILL_OPERATION_READER,
} from '../../packages/canonical-model/src/line-fill.js';
import { CanonicalIdSchema } from '../../packages/canonical-model/src/schemas.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/protocol.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { fillFixture, field, fill, id } from '../helpers/line-fill-fixture.js';
import { withoutCommerceReaders } from '../helpers/without-stated-total.js';
import { measuredLineFillFixture } from '../helpers/measured-entry-fixture.js';

test('line fill rounds exactly once and preserves large and signed operands', () => {
  assert.equal(scaledLineValue('2.50', '9', '4', 2), '5.63');
  assert.equal(scaledLineValue('-2.50', '9', '4', 2), '-5.63');
  assert.equal(
    scaledLineValue('9007199254740993', '9', '3', 0),
    '27021597764222979',
  );
  assert.equal(scaledLineValue('0', '9', '4', 2), '0');
  for (const absent of [null, undefined, ''])
    assert.throws(
      () => scaledLineValue(absent, '9', '4', 2),
      /missingOperand/u,
    );
  for (const batch of ['0', '-1'])
    assert.throws(
      () => scaledLineValue('1', '9', batch, 2),
      /nonpositiveBatch/u,
    );
});
test('line fill refuses a nonzero result rounded to zero', () => {
  assert.throws(
    () => scaledLineValue('0.01', '1', '4', 2),
    /lineFill.roundsToZero/u,
    'a nonzero component disappeared',
  );
});
test('line fill requires compatible units on the two scale operands', () => {
  for (const units of [
    { target: 'each', batch: 'dozen' },
    { target: 'each' },
    { batch: 'dozen' },
  ]) {
    const { authored, bindings } = fillFixture(false, units);
    const result = compileRental(authored, bindings);
    assert.ok(
      result.status !== 'compiled',
      'incompatible scale operands compiled',
    );
    assert.ok(
      result.diagnostics.some((d) => d.rule === 'lineFill.incompatibleUnit'),
    );
  }
  const { authored, bindings } = fillFixture(false, {
    target: 'each',
    batch: 'each',
  });
  assert.equal(compileRental(authored, bindings).status, 'compiled');
  delete authored.lineFills[0].scale.sourceBatchField;
  assert.equal(compileRental(authored, bindings).status, 'compiled');
});
test('line fill compiles on company and tenant shared sources and preserves absent bytes', () => {
  for (const shared of [false, true]) {
    const { authored, bindings } = fillFixture(shared);
    const release = compileRental(
      withoutCapabilityMoves(withoutCommerceReaders(authored)),
      bindings,
    );
    assert.ok(
      release.status === 'compiled',
      JSON.stringify(release.status === 'compiled' ? [] : release.diagnostics),
    );
    const op = release.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )!;
    assert.equal(
      op.requiredRuntimeCapability.minimumVersion,
      LINE_FILL_OPERATION_READER,
    );
  }
});
test('line fill refuses a target line whose price is resolved', () => {
  const { authored, bindings } = fillFixture();
  const sheetLine = id('entity', 'sheet_lines');
  const price = structuredClone(authored.resolvedValues[0]);
  let orderKey =
    10 +
    Math.max(
      ...authored.fields
        .filter(
          (candidate: { entity: { targetId: string } }) =>
            candidate.entity.targetId === sheetLine,
        )
        .map((candidate: { orderKey: number }) => candidate.orderKey),
    );
  const copyField = (sourceId: string, local: string) => {
    const source = authored.fields.find(
      (candidate: { fieldId: string }) => candidate.fieldId === sourceId,
    );
    const target = field('sheet_lines_' + local);
    authored.fields.push({
      ...source,
      entity: { ...source.entity, targetId: sheetLine },
      fieldId: target,
      orderKey: orderKey++,
    });
    return target;
  };

  // Use the shipped resolver's price sources and declare its outputs on the
  // existing fill fixture. With the refusal removed, the fill lowers a direct
  // copy into the price field instead of running that resolver.
  price.entityId = sheetLine;
  price.parentRelationId = fill.targetLines;
  price.fieldId = copyField(price.fieldId, 'price');
  price.basisFieldId = copyField(price.basisFieldId, 'basis');
  price.actorFieldId = copyField(price.actorFieldId, 'actor');
  price.sourceRowFieldId = copyField(price.sourceRowFieldId, 'source_row');
  price.referenceValueFieldId = copyField(
    price.referenceValueFieldId,
    'reference_price',
  );
  price.tableFieldId = copyField(price.tableFieldId, 'price_list');
  price.referenceFieldId = copyField(price.referenceFieldId, 'item');
  price.sourceByHeader.headerFieldId = field('sheet_name');
  price.tiers.tables.assignment.headerFieldId = field('sheet_name');
  for (const match of price.tiers.tables.match) {
    if (match.headerFieldId) match.headerFieldId = field('sheet_name');
    delete match.allowedValues;
  }
  price.tiers.rows.quantityFieldId = field('sheet_lines_amount');
  delete price.selectionPolicy;
  authored.resolvedValues.push(price);
  authored.lineFills[0].map.push({
    from: field('pattern_lines_amount'),
    to: price.fieldId,
    scaled: false,
  });
  const result = compileRental(authored, bindings);
  assert.ok(
    result.status !== 'compiled',
    'line fill admitted a hand-copied resolved price',
  );
  assert.ok(
    result.diagnostics.some((d) => d.rule === 'lineFill.resolvedPriceTarget'),
    JSON.stringify(result.diagnostics),
  );
});
test('omitting lineFills reproduces every committed application lineage byte', () => {
  execFileSync(
    process.execPath,
    ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts', '--check'],
    { stdio: 'pipe' },
  );
});
test('line fill refuses wrong owners, scaled text, incompatible links, monetary, tax, total, derived and frozen targets', () => {
  const { authored } = fillFixture();
  const definition = VersionedAuthoredApplicationPackageSchema.parse(authored);
  assert.ok(definition.languageVersion === 'v6');
  const normalized = normalizeApplicationPackage(definition);
  const rejected = (
    change: (pkg: typeof normalized, entry: typeof fill) => void,
    why: RegExp,
  ) => {
    const pkg = structuredClone(normalized);
    change(pkg, pkg.lineFills![0] as typeof fill);
    assert.throws(() => lineFillOperations(pkg), why);
  };
  rejected((_, f) => {
    f.targetLines = f.sourceLines;
  }, /invalidLineRelation/u);
  rejected((_, f) => {
    f.map[1]!.scaled = true;
  }, /incompatibleField/u);
  rejected((_, f) => {
    f.map[0]!.from = f.sourceLink;
  }, /incompatibleLink/u);
  rejected((pkg, f) => {
    const link = pkg.relations.find((r) => r.relationId === f.sourceLink)!;
    const sourceLine = pkg.relations.find(
      (r) => r.relationId === f.sourceLines,
    )!;
    const targetLine = pkg.relations.find(
      (r) => r.relationId === f.targetLines,
    )!;
    const [a, b] = [structuredClone(link), structuredClone(link)] as const;
    a.relationId = CanonicalIdSchema.parse(id('relation', 'source_reference'));
    b.relationId = CanonicalIdSchema.parse(id('relation', 'target_reference'));
    a.sourceEntity = sourceLine.sourceEntity;
    b.sourceEntity = targetLine.sourceEntity;
    b.targetEntity = targetLine.targetEntity;
    pkg.relations.push(a, b);
    f.map[0] = { from: a.relationId, to: b.relationId, scaled: false };
  }, /incompatibleLink/u);
  rejected((pkg, f) => {
    pkg.fields.find((x) => x.fieldId === f.map[2]!.to)!.fieldType = {
      kind: 'moneyFieldType',
    } as never;
  }, /unwritableTarget/u);
  rejected((pkg, f) => {
    pkg.documentTaxes = [{ lineTaxCodeFieldId: f.map[1]!.to }] as never;
  }, /unwritableTarget/u);
  // SALES-TAX-T4A: a reason is a person's own, and a place decides the tax.
  for (const key of ['lineReasonFieldId', 'placeFieldId'])
    rejected((pkg, f) => {
      pkg.documentTaxes = [{ rules: { [key]: f.map[1]!.to } }] as never;
    }, /unwritableTarget/u);
  rejected((pkg, f) => {
    pkg.rollups = [{ fieldId: f.map[2]!.to }] as never;
  }, /unwritableTarget/u);
  rejected((pkg, f) => {
    pkg.derivedDecimals = [{ fieldId: f.map[2]!.to }] as never;
  }, /unwritableTarget/u);
  rejected((pkg, f) => {
    pkg.operations[0]!.documentPosting = {
      header: { entity: fill.targetEntity },
      lines: { relation: fill.targetLines },
    } as never;
    f.allowedStates = [id('state', 'sheet_closed')];
  }, /frozenState/u);
  rejected((_, f) => {
    f.scale.targetQuantityField = field('sheet_name');
  }, /invalidScale/u);
});

test('line fill refuses to copy a kg quantity into an each line', () => {
  const { authored, bindings } = measuredLineFillFixture([
    { entity: 'pattern_lines', quantity: 'Amount', unit: 'kg' },
    { entity: 'sheet_lines', quantity: 'Amount', unit: 'each' },
  ]);
  authored.lineFills[0].map[2].scaled = false;
  const entries = authored.quantityEntries;
  for (const quantityEntries of [
    entries,
    entries.slice(0, 1),
    entries.slice(1),
  ]) {
    const result = compileRental({ ...authored, quantityEntries }, bindings);
    assert.notEqual(
      result.status,
      'compiled',
      'a kg quantity could copy into an each line',
    );
    assert.ok(
      result.status !== 'compiled' &&
        result.diagnostics.some((d) => d.rule === 'lineFill.measuredMapping'),
      JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
    );
  }
  delete authored.lineFills;
  assert.equal(compileRental(authored, bindings).status, 'compiled');
});

test('line fill refuses both measured scale operands', () => {
  for (const operand of [
    { entity: 'sheet', quantity: 'Ordered', unit: 'each' },
    { entity: 'pattern', quantity: 'Batch', unit: 'kg' },
  ]) {
    const { authored, bindings } = measuredLineFillFixture([operand]);
    const result = compileRental(authored, bindings);
    assert.ok(
      result.status !== 'compiled' &&
        result.diagnostics.some(
          (d) => d.rule === 'lineFill.measuredScaleOperand',
        ),
      JSON.stringify(result.status === 'compiled' ? [] : result.diagnostics),
    );
  }
});
