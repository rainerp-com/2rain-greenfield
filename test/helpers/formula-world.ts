/**
 * FORMULAS-1: the formula table on a type a company made up. "Pebble heap" and
 * the names of its fields belong to this test alone; no runtime code knows
 * them. A record page holds thirty fields, so the hundred and fifty cases stand
 * on eight such types, fifteen each; the cases over records on the first.
 */
import assert from 'node:assert/strict';

import {
  customizationTargets,
  parseFormula,
  type CustomizationPatch,
  type FormulaField,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import type { LiteralValidationTarget } from '../../packages/customization/src/validation-draft.js';
import { formulaFields } from '../../apps/web/src/customize-formula.js';
import { FORMULA_TABLE, GRADES, HOLDS, RECORD } from './formula-table.js';
import { patch } from './line-host-fixture.js';

const at = (local: string) => `northstar.app:${local}`;
export const HEAPS = 'abcdefgh'
  .split('')
  .map((letter) => `custom_heap_${letter}`);
export const FIRST = HEAPS[0]!;
export const heapField = (heap: string, label: string) =>
  at(`field.${heap}_${label.toLowerCase().replaceAll(' ', '_')}`);
/** Every case of the table and where its answer stands. */
export const CASES = (() => {
  let saved = 0;
  return FORMULA_TABLE.flatMap((row, index) =>
    row.cases.map((one, which) => {
      const looked = row.overRecords === true || row.today === true;
      const heap = looked ? FIRST : HEAPS[Math.floor(saved++ / 15)]!;
      return {
        ...one,
        name: row.name,
        gives: row.gives,
        looked,
        heap,
        out: `Out ${String(index + 1)} ${String(which + 1)}`,
      };
    }),
  );
})();
export type Case = (typeof CASES)[number];
const KIND_OF = {
  text: 'text',
  yesNo: 'yesNo',
  date: 'date',
  choice: 'choice',
} as const;

const inputs = Object.keys(RECORD).map((label) => {
  const holds = HOLDS[label];
  return {
    label,
    ...(holds === undefined
      ? { type: 'decimal', scale: 2 }
      : holds === 'choice'
        ? { type: 'choice', options: [...GRADES] }
        : { type: KIND_OF[holds] }),
  };
});
const output = (gives: string) =>
  gives === 'number'
    ? { type: 'decimal', scale: 2 }
    : { type: gives === 'text' ? 'text' : gives };

/** The types with their fields, and the pebbles of the first; no formula. */
export const heapTypes: readonly CustomizationPatch[] = [
  ...HEAPS.map((heap) =>
    patch({
      kind: 'addRecordType',
      label: `Heap ${heap.at(-1)!}`,
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        ...inputs,
        { label: 'Told', type: 'choice', options: ['Small', 'Large'] },
      ],
    }),
  ),
  ...CASES.filter(({ looked }) => !looked).map(({ heap, out, gives }) =>
    patch({
      kind: 'addField',
      entity: at(`entity.${heap}`),
      field: { label: out, ...output(gives) },
    }),
  ),
  patch({
    kind: 'addLineTable',
    entity: at(`entity.${FIRST}`),
    label: 'Pebbles',
    fields: [
      { label: 'Colour', type: 'text' },
      { label: 'Weight', type: 'decimal', scale: 2, required: true },
    ],
  }),
];

const known = new WeakMap<object, LiteralValidationTarget[] | undefined>();
/** The targets of a design, as Customize reads them: worked out once. */
export function targetsOf(authored: Record<string, unknown>) {
  if (!known.has(authored))
    known.set(
      authored,
      customizationTargets(normalizeApplicationPackage(authored) as never)
        .validationTargets as LiteralValidationTarget[] | undefined,
    );
  return known.get(authored);
}

/** What Customize offers a formula on this type, from the design itself. */
export function pickerOf(
  authored: Record<string, unknown>,
  heap: string,
): readonly FormulaField[] {
  const target = targetsOf(authored)?.find(
    ({ entityId }) => entityId === at(`entity.${heap}`),
  );
  assert.ok(target, `${heap} is offered`);
  return formulaFields(target).picker;
}

/** The members Customize drafts for one formula of the table. */
export function memberOf(
  { heap, out, formula, looked }: Case,
  picker: readonly FormulaField[],
): readonly CustomizationPatch[] {
  const parsed = parseFormula(formula, picker, undefined, true);
  assert.ok(
    parsed.status === 'parsed',
    `${formula}: ${JSON.stringify(parsed)}`,
  );
  const member = (value: Record<string, unknown>) =>
    patch({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: at(`entity.${heap}`),
      value,
    });
  if (!looked)
    return [
      member({
        kind: 'derived',
        fieldId: heapField(heap, out),
        expression: parsed.term,
        typed: formula,
      }),
    ];
  return [
    ...(parsed.aggregates ?? []).map((entry) =>
      member({
        kind: 'total',
        label: entry.label,
        relationId: entry.relationId,
        operator: entry.operator,
        ...(entry.aggregandFieldId
          ? { aggregandFieldId: entry.aggregandFieldId }
          : {}),
        ...(entry.where ? { where: [...entry.where] } : {}),
        showOn: [],
      }),
    ),
    member({
      kind: 'derivedTotal',
      label: out,
      expression: parsed.term,
      typed: formula,
      scale: 2,
      ...(parsed.gives ? { gives: parsed.gives } : {}),
      showOn: [],
    }),
  ];
}

/** Every formula of the table, and a choice that is told by one. */
export function tableMembers(
  authored: Record<string, unknown>,
): readonly CustomizationPatch[] {
  const pickers = new Map(
    HEAPS.map((heap) => [heap, pickerOf(authored, heap)]),
  );
  const totals = new Set<string>();
  return [
    ...CASES.flatMap((one) => memberOf(one, pickers.get(one.heap)!)).filter(
      (member) => {
        const { value } = member as unknown as {
          value: { kind: string; label: string };
        };
        if (value.kind !== 'total') return true;
        const fresh = !totals.has(value.label);
        totals.add(value.label);
        return fresh;
      },
    ),
    ...[FIRST].map((heap) => {
      const picker = pickers.get(heap)!;
      const parsed = parseFormula(
        'if([Count] > 5, "large", "small")',
        picker,
        picker.find(({ label }) => label === 'Told'),
        true,
      );
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return patch({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: at(`entity.${heap}`),
        value: {
          kind: 'derived',
          fieldId: heapField(heap, 'Told'),
          expression: parsed.term,
        },
      });
    }),
  ];
}
