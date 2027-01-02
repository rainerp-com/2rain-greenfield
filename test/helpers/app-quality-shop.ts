/**
 * APP-QUALITY-1: the made-up trailer shop, set up from blocks alone, with what a
 * setup does last. Test words only: no runtime code knows them.
 */
import { menuOffers } from '../../packages/customization/src/change-kinds/declare-menu.js';
import { suggestedWorklists } from '../../packages/customization/src/worklists.js';
import { entity, field, set, STEPS, TYPES } from './three-in-one-setup.js';

/** The last thing a setup does: what waits, and the menu by what it does. */
const LOOK = [
  {
    // People call a rental by its number, so nobody types a name for it.
    name: 'Rental orders number themselves',
    draft: () => ({
      kind: 'declareNumbering',
      entity: entity(TYPES.rental),
      numberField: field(`${TYPES.rental}_name`),
      prefix: 'RO',
      start: '1001',
      earlier: 'keep',
      name: 'yes',
    }),
  },
  {
    name: 'What waits stands on Today and in the menu',
    draft: (authored: Record<string, unknown>) =>
      set([...suggestedWorklists(authored)]),
  },
  {
    name: 'The menu by what the company does',
    draft: (authored: Record<string, unknown>) => {
      const { top, groups, noLink } = menuOffers(authored)[0]!.suggested;
      return {
        kind: 'declareMenu',
        top,
        groups: groups.map(({ groupId, label, icon, entries }) => ({
          ...(groupId && { group: groupId }),
          name: label,
          ...(icon && { icon }),
          entries,
        })),
        noLink,
      };
    },
  },
];

/** What one of them is called, said when its type is made. */
const ONE: Readonly<Record<string, string>> = {
  'Billing rates': 'Billing rate',
  'Credit notes': 'Credit note',
  'Credit refunds': 'Credit refund',
  'Customer invoices': 'Customer invoice',
  'Customer payments': 'Customer payment',
  'Customer refunds': 'Customer refund',
  'Deposits held': 'Deposit held',
  'Fleet units': 'Fleet unit',
  'Goods receipts': 'Goods receipt',
  Jobs: 'Job',
  'Purchase orders': 'Purchase order',
  'Rental orders': 'Rental order',
  'Sales orders': 'Sales order',
  'Supplier bills': 'Supplier bill',
  'Supplier payments': 'Supplier payment',
};
type Change = { readonly kind: string; readonly label?: string };
const named = <T>(change: T): T => {
  const one = change as Change & { readonly patches?: readonly Change[] };
  return (
    one.patches
      ? { ...one, patches: one.patches.map(named) }
      : one.kind === 'addRecordType' && ONE[one.label ?? '']
        ? { ...one, one: ONE[one.label!] }
        : one
  ) as T;
};

export const SHOP_STEPS = STEPS.filter(
  ({ name }) =>
    ![
      'The named role approves a rental quote',
      'Staff role Rental approver',
      'Staff role Rental clerk',
      'Staff role Technician',
    ].includes(name),
)
  .map((step) =>
    // One person runs the shop: nobody else is asked to agree to a quote.
    step.name === 'Rental orders'
      ? {
          name: step.name,
          draft: (authored: Record<string, unknown>) =>
            set(
              (
                step.draft(authored) as { patches: { kind: string }[] }
              ).patches.filter(({ kind }) => kind !== 'requireApproval'),
            ),
        }
      : step,
  )
  .map((step) => ({
    ...step,
    draft: (authored: Record<string, unknown>) => named(step.draft(authored)),
  }))
  .concat(LOOK as never);
