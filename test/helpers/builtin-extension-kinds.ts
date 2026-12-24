import type { CustomField } from '../../packages/customization/src/patch.js';

/** EXT-FIELDS-1: the built-in record types an owner may extend, and one field
 * of every kind that used to be refused on them. */
export const builtins = [
  'item',
  'location',
  'party',
  'purchase_order',
  'sales_order',
] as const;
export type Builtin = (typeof builtins)[number];

export const extensionFields = [
  { label: 'Thickness', type: 'decimal', scale: 3 },
  { label: 'Tolerance', type: 'quantity', scale: 2, unit: 'kg' },
  { label: 'Quote currency', type: 'currency' },
  {
    label: 'Quoted fee',
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Quote currency' },
  },
  { label: 'Deposit', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
  { label: 'Handling notes', type: 'longText' },
] as const satisfies readonly CustomField[];

export function extensionPatches(local: Builtin) {
  return extensionFields.map((field) => ({
    kind: 'addField' as const,
    entity: `northstar.app:entity.${local}`,
    field,
  }));
}
