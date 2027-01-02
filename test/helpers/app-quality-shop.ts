/**
 * APP-QUALITY-1: the made-up trailer shop, set up from blocks alone, with what a
 * setup does last. Test words only: no runtime code knows them.
 */
import { menuOffers } from '../../packages/customization/src/change-kinds/declare-menu.js';
import { suggestedWorklists } from '../../packages/customization/src/worklists.js';
import { set, STEPS } from './three-in-one-setup.js';

/** The last thing a setup does: what waits, and the menu by what it does. */
const LOOK = [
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
  .concat(LOOK as never);
