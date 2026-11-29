import type { CustomField } from '../../packages/customization/src/patch.js';

// The independent scope of G4 s1. Also pins what the drafter may offer.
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
