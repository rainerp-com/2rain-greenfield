/**
 * X7-DATE-MATHS: a document line whose stored derived values read and write
 * dates and date-times, built from the LINE-TOTALS rental fixture's two
 * Customize patches plus the line's own date-time fields:
 *
 *   hours        = duration(out, back) in hours, scale 2       (decimal)
 *   days charged = duration(out, back) in civil days, ceiling  (decimal)
 *   charge       = hours x hourly rate                         (money, reads hours)
 *   warranty end = sold + warranty days                        (date)
 *   due back     = out + 2 civil days                          (date-time)
 *
 * and a validation that the return is after the hand-out (two date-times
 * compared). Rental is a test case only: every block is general (rule 17).
 */
import { withoutCapabilityMoves } from './without-capability-moves.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';
import {
  contractType,
  currencyCreateOnly,
  l,
  LINES,
  lineTable,
  NS,
  op as operation,
  patchedAuthored,
  type Authored,
} from './line-totals-fixture.js';
import { withoutDocumentPosting } from './without-document-posting.js';

export const OUT = l('out');
export const BACK = l('back');
export const DUE_BACK = l('due_back');
export const LOCAL_START = l('local_start');
export const SOLD = l('sold');
export const WARRANTY_DAYS = l('warranty_days');
export const WARRANTY_END = l('warranty_end');
export const HOURS = l('hours');
export const DAYS_CHARGED = l('days_charged');
export const HOURLY_RATE = l('hourly_rate');
export const CHARGE = l('charge');

const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const dateTime = (
  fieldId: string,
  label: string,
  zone: 'companyBusinessCalendar' | 'perRecordIana' = 'companyBusinessCalendar',
) => ({
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: LINES },
  fieldId,
  label,
  required: false,
  zoneSource: { kind: zone, version: 'v1' },
});

export const f = (fieldId: string) => ({ kind: 'field', fieldId });
export const lit = (value: string) => ({ kind: 'decimalLiteral', value });
export const duration = (
  unit: string,
  from: unknown,
  to: unknown,
  scale: number,
  rounding = 'halfAwayFromZero',
) => ({ kind: 'duration', unit, from, to, scale, rounding });
export const shift = (unit: string, from: unknown, amount: unknown) => ({
  kind: 'shift',
  unit,
  from,
  amount,
});
const derivation = (fieldId: string, expression: unknown) => ({
  schemaVersion: 'v6',
  fieldId,
  entityId: LINES,
  expression,
  rounding: 'halfAwayFromZero',
});

export const hoursDerivation = derivation(
  HOURS,
  duration('hours', f(OUT), f(BACK), 2),
);
export const daysChargedDerivation = derivation(
  DAYS_CHARGED,
  duration('days', f(OUT), f(BACK), 0, 'ceiling'),
);
export const chargeDerivation = derivation(CHARGE, {
  kind: 'arithmetic',
  operator: 'multiply',
  left: f(HOURS),
  right: f(HOURLY_RATE),
});
export const warrantyDerivation = derivation(
  WARRANTY_END,
  shift('days', f(SOLD), f(WARRANTY_DAYS)),
);
export const dueBackDerivation = derivation(
  DUE_BACK,
  shift('days', f(OUT), lit('2')),
);

/** The return must be after the hand-out: two date-times compared. */
export const backAfterOut = {
  kind: 'validationRule',
  schemaVersion: 'v6',
  ruleId: `${NS}:validation.custom_rental_contract_lines_back_after_out`,
  targetId: LINES,
  boundOperationIds: [operation('lines_create'), operation('lines_update')],
  trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
  absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
  effect: 'refuse',
  existingRecords: 'grandfather',
  message: 'The return must be after the hand-out.',
  fieldAnchors: [BACK],
  predicate: {
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'greaterThan',
    left: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: BACK,
      select: 'value',
    },
    right: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: OUT,
      select: 'value',
    },
  },
};

let cached: Authored | undefined;
/** The base with the two patches, the extra line fields and the date-times. */
export function dateMathsPatchedAuthored(): Authored {
  if (!cached) {
    // The permission bindings compileRental reads are the base fixture's.
    patchedAuthored();
    const base = withoutCapabilityMoves(
      withoutDocumentPosting(
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
        ) as Record<string, unknown>,
      ),
    );
    const result = customization.applyCustomizationPatches(
      base,
      [
        contractType,
        {
          ...lineTable,
          // A line table holds fifteen entered fields: the item and these.
          fields: [
            { label: 'Item', type: 'text' },
            { label: 'Sold', type: 'date' },
            { label: 'Warranty days', type: 'decimal', scale: 0 },
            { label: 'Warranty end', type: 'date' },
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Days charged', type: 'decimal', scale: 0 },
            money('Hourly rate'),
            money('Charge'),
          ],
        },
        dateTime(OUT, 'Out'),
        dateTime(BACK, 'Back'),
        dateTime(DUE_BACK, 'Due back'),
        dateTime(LOCAL_START, 'Local start', 'perRecordIana'),
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = result.authored as Authored;
  }
  return structuredClone(cached);
}

/** The fixture with every date-maths derivation and the date-time rule. */
export function dateMathsAuthored(
  options: { readonly validation?: boolean } = {},
): Authored {
  const authored = dateMathsPatchedAuthored();
  authored.createOnlyFields = [currencyCreateOnly];
  authored.derivedDecimals = [
    chargeDerivation,
    hoursDerivation,
    daysChargedDerivation,
    warrantyDerivation,
    dueBackDerivation,
  ];
  if (options.validation !== false)
    authored.formulaRules = [
      ...((authored.formulaRules as unknown[] | undefined) ?? []),
      backAfterOut,
    ];
  return authored;
}

const member = (value: unknown) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: LINES,
  value,
});
/** What a model drafts for the request in the member test, as one change set. */
export const DRAFTED_DATE_MATHS = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: `${NS}:entity.custom_rental_contract`,
      value: { kind: 'createOnly', fieldId: currencyCreateOnly.fieldId },
    },
    member({
      kind: 'derived',
      fieldId: HOURS,
      expression: hoursDerivation.expression,
    }),
    member({
      kind: 'derived',
      fieldId: DAYS_CHARGED,
      expression: daysChargedDerivation.expression,
    }),
    member({
      kind: 'derived',
      fieldId: CHARGE,
      expression: chargeDerivation.expression,
    }),
    member({
      kind: 'derived',
      fieldId: WARRANTY_END,
      expression: warrantyDerivation.expression,
    }),
    member({
      kind: 'derived',
      fieldId: DUE_BACK,
      expression: dueBackDerivation.expression,
    }),
  ],
};
