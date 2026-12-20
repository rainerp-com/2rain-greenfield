import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { QuantityEntry } from '../../packages/canonical-model/src/quantity-entry.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { type Authored } from './line-totals-fixture.js';
import { fillFixture } from './line-fill-fixture.js';

const id = (kind: string, local: string) =>
  'northstar.app:' + kind + '.custom_' + local;
const record = (local: string) => id('entity', local);
const field = (local: string, label: string) =>
  id('field', local + '_' + label.toLowerCase().replaceAll(' ', '_'));
const text = (label: string, required = false) => ({
  label,
  type: 'text',
  required,
});
const decimal = (label: string, scale: number, required = false) => ({
  label,
  type: 'decimal',
  scale,
  required,
});
const unit = 'measure',
  rule = 'ratio',
  owner = 'specification';
const catalogue = (local: string) => ({
  entityId: record(local),
  queryId: id('query', local + '_list'),
});
const relation = (local: string) => id('relation', local);
function group(local: string, labels: string[]): QuantityEntry {
  const f = (label: string) => field(local, label);
  const [dest, entered, code, frozen] = labels as [
    string,
    string,
    string,
    string,
  ];
  return {
    entityId: record(local),
    fieldId: f(dest),
    enteredFieldId: f(entered),
    enteredCodeId: f(code),
    baseCodeId: f(frozen),
    evidence: {
      numerator: f('Top'),
      denominator: f('Bottom'),
      direction: f('Orientation'),
      sourceId: f('Origin'),
      revision: f('Edition'),
      ownerId: f('Subject'),
      companyId: f('Company stamp'),
      enteredPlaces: f('Input places'),
      basePlaces: f('Stored places'),
    },
    unit: {
      ...catalogue(unit),
      codeId: field(unit, 'Symbol'),
      placesId: field(unit, 'Places'),
      labelId: field(unit, 'Caption'),
    },
    conversion: {
      ...catalogue(rule),
      fromRelationId: relation('ratio_left'),
      toRelationId: relation('ratio_right'),
      numeratorId: field(rule, 'Multiplier'),
      denominatorId: field(rule, 'Divisor'),
      ownerRelationId: relation('ratio_scope'),
    },
    owner: {
      ...catalogue(owner),
      relationId: relation(local + '_spec'),
      baseCodeId: field(owner, 'Basis'),
    },
  };
}
const cuts = ['Length', 'Cut count', 'Cut symbol', 'Length basis'];
const visits = ['Volume', 'Meter reading', 'Meter symbol', 'Fluid basis'];
const evidenceFields = [
  'Top',
  'Bottom',
  'Orientation',
  'Origin',
  'Edition',
  'Subject',
  'Company stamp',
  'Input places',
  'Stored places',
];
export const cut = group('cut_ticket', cuts),
  visit = group('pump_visit', visits);
export function measuredFixture(baseOnlyHistory = false, base?: Authored) {
  const patches: unknown[] = [];
  const type = (label: string, shared: boolean, fields: unknown[]) =>
    patches.push({
      kind: 'addRecordType',
      label,
      companyOwnership: shared ? 'tenantShared' : 'entityOwned',
      fields,
    });
  type('Measure', true, [
    text('Symbol', true),
    text('Caption', true),
    { label: 'Places', type: 'number', required: true },
  ]);
  type('Ratio', false, [
    text('Name'),
    decimal('Multiplier', 0, true),
    decimal('Divisor', 0, true),
  ]);
  type('Specification', false, [text('Name'), text('Basis', true)]);
  for (const [label, cols] of [
    ['Cut ticket', cuts],
    ['Pump visit', visits],
  ] as const) {
    type(label, false, [
      text('Name'),
      decimal(cols[0]!, 9, true),
      ...(baseOnlyHistory
        ? []
        : [
            decimal(cols[1]!, 9),
            text(cols[2]!),
            text(cols[3]!),
            ...evidenceFields.map((s) => text(s)),
          ]),
    ]);
  }
  const result = applyCustomizationPatches(
    base ??
      withoutDocumentPosting(
        JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
      ),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = result.authored as Authored;
  for (const f of authored.fields)
    if (f.fieldId === cut.fieldId || f.fieldId === cut.enteredFieldId) {
      f.fieldType.precision = 38;
      f.fieldType.scale = 18;
    }
  const code = authored.fields.find(
    (f: { fieldId: string }) => f.fieldId === cut.unit.codeId,
  );
  code.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
  authored.createOnlyFields = [
    {
      schemaVersion: 'v6',
      entityId: cut.unit.entityId,
      fieldId: cut.unit.codeId,
    },
  ];
  const ref = (targetId: string) => ({
    schemaVersion: 'v6',
    kind: 'entityReference',
    targetId,
  });
  const relate = (
    relationId: string,
    src: string,
    dst: string,
    required: boolean,
  ) =>
    authored.relations.push({
      schemaVersion: 'v6',
      kind: 'relationDefinition',
      relationId,
      orderKey: authored.relations.length * 10 + 10,
      cardinality: 'manyToOne',
      ownership: 'reference',
      archiveBehavior: 'retainReference',
      joinEligibility: 'query',
      sourceEntity: ref(src),
      targetEntity: ref(dst),
      required,
    });
  const c = cut.conversion;
  relate(c.fromRelationId, c.entityId, cut.unit.entityId, true);
  relate(c.toRelationId, c.entityId, cut.unit.entityId, true);
  relate(c.ownerRelationId!, c.entityId, cut.owner!.entityId, false);
  for (const b of [cut, visit])
    relate(b.owner!.relationId, b.entityId, b.owner!.entityId, true);
  if (!baseOnlyHistory) authored.quantityEntries = [cut, visit];
  return { authored, bindings: result.permissionBindings };
}

// A document line takes its base from the header designated by its parent link.
export function measuredTemplateFixture() {
  const { authored } = measuredFixture();
  const labels = ['Volume', 'Meter reading', 'Meter symbol', 'Fluid basis'];
  const entry = group('specification_lines', labels);
  entry.owner!.relationId = relation('specification_lines_parent');
  const lines = applyCustomizationPatches(authored, [
    CustomizationPatchSchema.parse({
      kind: 'addLineTable',
      entity: entry.owner!.entityId,
      label: 'Readings',
      fields: [
        text('Name'),
        decimal(labels[0]!, 9),
        decimal(labels[1]!, 9),
        text(labels[2]!),
        text(labels[3]!),
        ...evidenceFields.map((s) => text(s)),
      ],
    }),
  ]);
  assert.ok(lines.status === 'applied', JSON.stringify(lines));
  const result = lines.authored as Authored;
  result.quantityEntries = [entry];
  return {
    authored: result,
    bindings: lines.permissionBindings,
    entry,
  };
}

export function measuredLineFillFixture(
  fields: readonly { entity: string; quantity: string; unit: string }[],
) {
  const entries = fields.map(({ entity, quantity }) =>
    group(entity, [quantity, 'Entered amount', 'Entered unit', 'Base code']),
  );
  const lineFill = fillFixture(
    false,
    {},
    entries.flatMap(({ entityId }) =>
      [
        decimal('Entered amount', 2),
        text('Entered unit'),
        text('Base code'),
        ...evidenceFields.map((label) => text(label)),
      ].map((field) => ({ kind: 'addField', entity: entityId, field })),
    ),
  );
  const { authored, bindings } = measuredFixture(true, lineFill.authored);
  authored.quantityEntries = entries.map((entry, index) => {
    delete entry.owner;
    delete entry.conversion.ownerRelationId;
    entry.fixed = {
      unitId: authored.capabilityRequirements[0].capabilityId,
      code: fields[index]!.unit,
    };
    return entry;
  });
  return { authored, bindings };
}

/**
 * CALCULATIONS-JOINT-1: the fields of a quantity entry on an owner-built type
 * (its record or its line table, by `local` ID part), and the entry itself,
 * converted to one fixed base unit (no owner record names the base).
 */
export const fixedEntryFields = () => [
  decimal(visits[0]!, 9),
  decimal(visits[1]!, 9),
  text(visits[2]!),
  text(visits[3]!),
  ...evidenceFields.map((label) => text(label)),
];
export function fixedEntry(
  authored: Authored,
  local: string,
  code: string,
): QuantityEntry {
  const entry = group(local, visits);
  delete entry.owner;
  delete entry.conversion.ownerRelationId;
  entry.fixed = {
    unitId: authored.capabilityRequirements[0].capabilityId,
    code,
  };
  return entry;
}
