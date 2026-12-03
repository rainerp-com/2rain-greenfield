/**
 * X12-DERIVED-CHAINS: a document whose derived values read other derived
 * values and totals, in dependency order:
 *
 *   line amount   = days x daily rate                    (stored, derived)
 *   line discount = line amount x discount % x 0.01      (stored, reads amount)
 *   line net      = line amount - line discount          (stored, reads both)
 *   subtotal      = sum of live line nets                (total, on read)
 *   total         = subtotal + freight                   (derived total)
 *
 * Built from the LINE-TOTALS rental fixture's two Customize patches with the
 * extra fields; rental is a test case only, every block is general (rule 17).
 */
import { withoutCapabilityMoves } from './without-capability-moves.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';
import {
  CONTRACT,
  contractType,
  currencyCreateOnly,
  h,
  l,
  LINES,
  lineTable,
  operandValidations,
  PARENT,
  patchedAuthored,
  type Authored,
} from './line-totals-fixture.js';
import { withoutCommerceReaders } from './without-stated-total.js';
import { withoutDocumentPosting } from './without-document-posting.js';

export const LINE_AMOUNT = l('amount');
export const LINE_DISCOUNT = l('allowance');
export const LINE_NET = l('net');
export const SUBTOTAL = h('subtotal');
export const FREIGHT = h('freight');
export const GRAND_TOTAL = h('grand_total');

const money = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});

const f = (fieldId: string) => ({ kind: 'field', fieldId });
const lit = (value: string) => ({ kind: 'decimalLiteral', value });
const op = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});

export const amountDerivation = {
  schemaVersion: 'v6',
  fieldId: LINE_AMOUNT,
  entityId: LINES,
  expression: op('multiply', f(l('days')), f(l('daily_rate'))),
  rounding: 'halfAwayFromZero',
};
export const discountDerivation = {
  schemaVersion: 'v6',
  fieldId: LINE_DISCOUNT,
  entityId: LINES,
  expression: op(
    'multiply',
    f(LINE_AMOUNT),
    op('multiply', f(l('discount')), lit('0.01')),
  ),
  rounding: 'halfAwayFromZero',
  absentAs: [{ fieldId: l('discount'), value: '0' }],
};
export const netDerivation = {
  schemaVersion: 'v6',
  fieldId: LINE_NET,
  entityId: LINES,
  expression: op('subtract', f(LINE_AMOUNT), f(LINE_DISCOUNT)),
  rounding: 'halfAwayFromZero',
};
export const subtotalRollup = {
  schemaVersion: 'v6',
  fieldId: SUBTOTAL,
  entityId: CONTRACT,
  label: 'Subtotal',
  relationId: PARENT,
  operator: 'sum',
  aggregandFieldId: LINE_NET,
  maximumLines: 1_000,
  materialize: 'onRead',
};
export const grandTotal = {
  schemaVersion: 'v6',
  fieldId: GRAND_TOTAL,
  entityId: CONTRACT,
  label: 'Total',
  expression: op('add', f(SUBTOTAL), f(FREIGHT)),
  rounding: 'halfAwayFromZero',
  precision: 23,
  scale: 2,
  absentAs: [{ fieldId: FREIGHT, value: '0' }],
};

let cached: Authored | undefined;
/** The base with the two patches (and the chain's extra fields) applied. */
export function chainPatchedAuthored(): Authored {
  if (!cached) {
    // The permission bindings compileRental reads are the base fixture's.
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
        {
          ...contractType,
          fields: [...contractType.fields, money('Freight')],
        },
        {
          ...lineTable,
          fields: [...lineTable.fields, money('Allowance'), money('Net')],
        },
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = result.authored as Authored;
  }
  return structuredClone(cached);
}

/**
 * The chain fixture: three chained line derivations (declared OUT of
 * evaluation order, so the binder's order is what is tested), the subtotal,
 * and a derived total over it.
 */
export function chainAuthored(
  options: {
    readonly derivedTotal?: boolean;
    readonly validations?: boolean;
  } = {},
): Authored {
  const authored = chainPatchedAuthored();
  authored.createOnlyFields = [currencyCreateOnly];
  authored.derivedDecimals = [
    netDerivation,
    discountDerivation,
    amountDerivation,
  ];
  authored.rollups = [subtotalRollup];
  if (options.derivedTotal !== false) authored.derivedTotals = [grandTotal];
  if (options.validations !== false)
    authored.formulaRules = [
      ...((authored.formulaRules as unknown[] | undefined) ?? []),
      ...operandValidations,
    ];
  return authored;
}

const derivedMember = (entity: string, value: unknown) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value,
});

/** The chain a model drafts for the request below, in dependency order. */
export const DRAFTED_CHAIN = {
  kind: 'changeSet',
  patches: [
    derivedMember(CONTRACT, { kind: 'createOnly', fieldId: h('currency') }),
    derivedMember(LINES, {
      kind: 'derived',
      fieldId: LINE_AMOUNT,
      expression: op('multiply', f(l('days')), f(l('daily_rate'))),
    }),
    derivedMember(LINES, {
      kind: 'derived',
      fieldId: LINE_DISCOUNT,
      expression: op(
        'multiply',
        f(LINE_AMOUNT),
        op('multiply', f(l('discount')), {
          kind: 'decimalLiteral',
          value: '0.01',
        }),
      ),
      absentAs: [{ fieldId: l('discount'), value: '0' }],
    }),
    derivedMember(LINES, {
      kind: 'derived',
      fieldId: LINE_NET,
      expression: op('subtract', f(LINE_AMOUNT), f(LINE_DISCOUNT)),
    }),
    derivedMember(CONTRACT, {
      kind: 'total',
      label: 'Subtotal',
      relationId: PARENT,
      aggregandFieldId: LINE_NET,
    }),
    derivedMember(CONTRACT, {
      kind: 'derivedTotal',
      label: 'Grand total',
      expression: op('add', { kind: 'value', label: 'Subtotal' }, f(FREIGHT)),
      scale: 2,
      precision: 23,
      absentAs: [{ fieldId: FREIGHT, value: '0' }],
    }),
  ],
};
