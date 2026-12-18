/**
 * UNIVERSAL-CALCULATIONS-1: three owner formulas on one owner-built line
 * table, each typed in Customize's formula editor syntax and placed through
 * `addDerivedValue` (the change kind the AI drafter proposes too). Built from
 * the LINE-TOTALS rental fixture's two Customize patches; the line table and
 * its numbers are test cases only, every block is general (rule 17).
 *
 *   weekend rental:  weekend days, billable weekdays with a minimum duration,
 *                    gross, the header's customer discount, net (half even)
 *   commission:      margin = revenue - cost; commission = margin x rate when
 *                    the margin is positive, else 0 (half even)
 *   labour:          regular = min(hours, 8); overtime = max(hours - 8, 0);
 *                    labour = regular x rate + overtime x 1.5 x rate
 *   split (fix round): a quotient rounded half even / down, once
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';
import {
  CONTRACT,
  contractType,
  h,
  l,
  LINES,
  lineTable,
  PARENT,
  patchedAuthored,
  type Authored,
} from './line-totals-fixture.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { withoutCommerceReaders } from './without-stated-total.js';

export { CONTRACT, LINES, PARENT, h, l };

const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
const whole = { type: 'decimal', scale: 0 } as const;

export const HEADER_FIELDS = [
  { label: 'Customer discount', type: 'decimal', scale: 2 },
  { label: 'Revenue', ...money },
  { label: 'Cost', ...money },
  { label: 'Commission rate', type: 'decimal', scale: 4 },
  { label: 'Margin', ...money },
  { label: 'Commission', ...money },
  { label: 'Hours', type: 'decimal', scale: 2 },
  { label: 'Labour rate', ...money },
  { label: 'Overtime rate', ...money },
  { label: 'Regular hours', type: 'decimal', scale: 2 },
  { label: 'Overtime hours', type: 'decimal', scale: 2 },
  { label: 'Labour', ...money },
  { label: 'Split amount', ...money },
  { label: 'Eighth share', ...money },
  { label: 'Third share', ...money },
  // UNIVERSAL-CALCULATIONS-2: read from the linked client record.
  { label: 'Linked discount', type: 'decimal', scale: 2 },
  { label: 'Client rebate', ...money },
];
export const LINE_FIELDS = [
  { label: 'Start', type: 'date' },
  { label: 'End', type: 'date' },
  { label: 'Minimum days', ...whole },
  { label: 'Weekday rate', ...money },
  { label: 'Weekend rate', ...money },
  { label: 'Weekend days', ...whole },
  { label: 'Billable weekdays', ...whole },
  { label: 'Rental gross', ...money },
  { label: 'Discount share', type: 'decimal', scale: 4 },
  { label: 'Rental net', ...money },
];

const slug = (label: string) => label.toLowerCase().replaceAll(' ', '_');
/** The editor's field picker on the header: its own fields. */
export const HEADER_PICKER: readonly customization.FormulaField[] =
  HEADER_FIELDS.map(({ label }) => ({ label, fieldId: h(slug(label)) }));
/** The editor's field picker on a line: its fields and the header numbers. */
export const LINE_PICKER: readonly customization.FormulaField[] = [
  ...LINE_FIELDS.map(({ label }) => ({ label, fieldId: l(slug(label)) })),
  {
    label: 'Customer discount',
    fieldId: h('customer_discount'),
    relationId: PARENT,
  },
];

type Formula = readonly [entity: string, target: string, text: string];
/** The owner's formulas, in evaluation order, as typed in the editor. */
export const FORMULAS: readonly Formula[] = [
  [LINES, 'Weekend days', 'weekend_days([Start], [End])'],
  [
    LINES,
    'Billable weekdays',
    'max(weekdays([Start], [End]), [Minimum days] - [Weekend days])',
  ],
  [
    LINES,
    'Rental gross',
    '[Billable weekdays] * [Weekday rate] + [Weekend days] * [Weekend rate]',
  ],
  [LINES, 'Discount share', 'header[Customer discount] / 100'],
  [
    LINES,
    'Rental net',
    'round([Rental gross] - [Rental gross] * [Discount share], 2, half_even)',
  ],
  [CONTRACT, 'Margin', '[Revenue] - [Cost]'],
  [
    CONTRACT,
    'Commission',
    'round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)',
  ],
  [CONTRACT, 'Regular hours', 'min([Hours], 8)'],
  [CONTRACT, 'Overtime hours', 'max([Hours] - 8, 0)'],
  [CONTRACT, 'Overtime rate', '[Labour rate] * 1.5'],
  [
    CONTRACT,
    'Labour',
    'round([Regular hours] * [Labour rate] + [Overtime hours] * [Overtime rate], 2, half_even)',
  ],
  // Fix round (S1): a quotient rounded by the owner's mode, once.
  [CONTRACT, 'Eighth share', 'round([Split amount] / 8, 2, half_even)'],
  [CONTRACT, 'Third share', 'round([Split amount] / 3, 2, down)'],
];

export const pickerOf = (entity: string) =>
  entity === LINES ? LINE_PICKER : HEADER_PICKER;
export const field = (entity: string, label: string) =>
  pickerOf(entity).find((entry) => entry.label === label && !entry.relationId)!
    .fieldId;

/** The `addDerivedValue` member the editor drafts from one formula. */
export function formulaMember([entity, target, text]: Formula) {
  const parsed = customization.parseFormula(text, pickerOf(entity));
  assert.equal(parsed.status, 'parsed', `${target}: ${JSON.stringify(parsed)}`);
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: {
      kind: 'derived',
      fieldId: field(entity, target),
      expression: (parsed as { term: unknown }).term,
    },
  };
}
export const formulaMembers = (formulas: readonly Formula[] = FORMULAS) =>
  formulas.map(formulaMember);

let cached: Authored | undefined;
/** The rental fixture with the extra header and line fields, no formulas. */
export function calculationsPatched(): Authored {
  if (!cached) {
    patchedAuthored();
    const base = withoutCapabilityMoves(
      withoutCommerceReaders(
        withoutDocumentPosting(
          JSON.parse(
            readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
          ) as Record<string, unknown>,
        ),
      ),
    );
    const result = customization.applyCustomizationPatches(
      base,
      [
        { ...contractType, fields: [...contractType.fields, ...HEADER_FIELDS] },
        { ...lineTable, fields: [...lineTable.fields, ...LINE_FIELDS] },
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = result.authored as Authored;
  }
  return structuredClone(cached);
}

/** Apply members on the patched base; the outcome, applied or refused. */
export function applyCalculations(
  members: readonly unknown[],
  authored: Authored = calculationsPatched(),
) {
  return customization.applyCustomizationPatches(
    authored,
    members.map((member) =>
      customization.CustomizationPatchSchema.parse(member),
    ),
  );
}

/**
 * The header's lifecycle: a contract is Draft, then Released (its amounts
 * final). Customize holds a header's edit to its first state.
 */
export const HEADER_LIFECYCLE = {
  kind: 'declareLifecycle',
  entity: CONTRACT,
  initial: 'Draft',
  states: [{ label: 'Draft' }, { label: 'Released' }],
  transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
};

/** Money a value computes reads its currency, fixed when created. */
export const CURRENCY_CREATE_ONLY = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: CONTRACT,
  value: { kind: 'createOnly', fieldId: h('currency') },
};

/** The fixture: the lifecycle and every formula. */
export function calculationsAuthored(): Authored {
  const result = applyCalculations([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...formulaMembers(),
  ]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}
