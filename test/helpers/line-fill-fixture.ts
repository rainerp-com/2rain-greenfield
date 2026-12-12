import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { type Authored, NS } from './line-totals-fixture.js';

export const id = (kind: string, local: string) =>
  NS + ':' + kind + '.custom_' + local;
export const field = (local: string) => id('field', local);
export const relation = (local: string) => id('relation', local);
export const fill = {
  id: id('operation', 'sheet_fill'),
  targetEntity: id('entity', 'sheet'),
  targetLines: relation('sheet_lines_parent'),
  sourceLink: relation('sheet_pattern'),
  sourceLines: relation('pattern_lines_parent'),
  scale: {
    targetQuantityField: field('sheet_ordered'),
    sourceBatchField: field('pattern_batch'),
  },
  map: [
    {
      from: field('pattern_lines_line_number'),
      to: field('sheet_lines_line_number'),
      scaled: false,
    },
    {
      from: field('pattern_lines_note'),
      to: field('sheet_lines_note'),
      scaled: false,
    },
    {
      from: field('pattern_lines_amount'),
      to: field('sheet_lines_amount'),
      scaled: true,
    },
  ],
  allowedStates: [id('state', 'sheet_draft')],
};
/** The Pattern (source) and Sheet (target) record types, built through Customize. */
export function fillHostPatches(
  shared = false,
  units: { target?: string; batch?: string } = {},
  extraPatches: readonly unknown[] = [],
): unknown[] {
  const record = (
    label: string,
    qty: string,
    ownership: string,
    unit?: string,
  ) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: ownership,
    fields: [
      { label: 'Name', type: 'text', required: true },
      {
        label: qty,
        scale: 2,
        ...(unit ? { type: 'quantity', unit } : { type: 'decimal' }),
      },
    ],
  });
  const lines = (entity: string) => ({
    kind: 'addLineTable',
    entity: id('entity', entity),
    label: 'Lines',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'Amount', type: 'decimal', scale: 2 },
    ],
  });
  const patches = [
    record(
      'Pattern',
      'Batch',
      shared ? 'tenantShared' : 'entityOwned',
      units.batch,
    ),
    lines('pattern'),
    record('Sheet', 'Ordered', 'entityOwned', units.target),
    {
      kind: 'addLink',
      entity: fill.targetEntity,
      label: 'Pattern',
      target: id('entity', 'pattern'),
    },
    {
      kind: 'declareLifecycle',
      entity: fill.targetEntity,
      initial: 'Draft',
      states: [{ label: 'Draft' }, { label: 'Closed' }],
      transitions: [{ label: 'Close', from: 'Draft', to: 'Closed' }],
    },
    lines('sheet'),
    ...extraPatches,
  ];
  return patches;
}
export function fillFixture(
  shared = false,
  units: { target?: string; batch?: string } = {},
  extraPatches: readonly unknown[] = [],
) {
  const patches = fillHostPatches(shared, units, extraPatches);
  const result = applyCustomizationPatches(
    withoutDocumentPosting(
      JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
    ),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored: Authored = {
    ...result.authored,
    lineFills: [structuredClone(fill)],
  };
  return { authored, bindings: result.permissionBindings };
}
