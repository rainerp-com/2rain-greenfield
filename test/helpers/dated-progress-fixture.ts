import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { rentalApplication, type Authored } from './line-totals-fixture.js';

// A company's contract entries carry both a quantity cap and a dated price.
export function datedProgressApplication() {
  const ns = 'northstar.app';
  const name = 'custom_rate_contract';
  const id = (kind: string, suffix = '') =>
    ns + ':' + kind + '.' + name + suffix;
  const bounds = [
    { label: 'Start', type: 'date' },
    { label: 'End', type: 'date' },
  ];
  const patches = [
    {
      kind: 'addRecordType',
      label: 'Rate contract',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Rank', type: 'number', required: true },
      ],
    },
    {
      kind: 'addLineTable',
      entity: id('entity'),
      label: 'Entries',
      fields: [
        { label: 'Item', type: 'text', required: true },
        { label: 'Minimum', type: 'decimal', scale: 2, required: true },
        { label: 'Rate', type: 'decimal', scale: 2, required: true },
        ...bounds,
      ],
    },
    {
      kind: 'addLineTable',
      entity: id('entity'),
      label: 'Customers',
      fields: [{ label: 'Party', type: 'text', required: true }, ...bounds],
    },
  ];
  const result = applyCustomizationPatches(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'refused' && result),
  );
  const authored: Authored = result.authored;
  const rule = authored.resolvedValues[0];
  Object.assign(rule.tiers.tables, {
    queryId: id('query', '_list'),
    rankFieldId: id('field', '_rank'),
    match: [],
  });
  Object.assign(rule.tiers.tables.assignment, {
    queryId: id('query', '_customers_list'),
    relationId: id('relation', '_customers_parent'),
    fieldId: id('field', '_customers_party'),
  });
  Object.assign(rule.tiers.rows, {
    queryId: id('query', '_lines_list'),
    relationId: id('relation', '_lines_parent'),
    referenceFieldId: id('field', '_lines_item'),
    minimumFieldId: id('field', '_lines_minimum'),
    valueFieldId: id('field', '_lines_rate'),
  });
  for (const [range, suffix] of [
    ['rowRange', '_lines'],
    ['assignmentRange', '_customers'],
  ] as const)
    rule.selectionPolicy[range] = {
      fromFieldId: id('field', suffix + '_start'),
      toFieldId: id('field', suffix + '_end'),
    };
  authored.progressMeasures = [
    {
      id: ns + ':measure.contracted',
      sourceLineType: id('entity', '_lines'),
      sourceParentRelation: id('relation', '_lines_parent'),
      cap: { kind: 'storedField', fieldId: id('field', '_lines_minimum') },
      unitField: id('field', '_lines_item'),
    },
  ];
  return rentalApplication(authored, result.permissionBindings);
}
