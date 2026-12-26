/**
 * BATCH-276: the hires of `rhythm-hires.ts` beside what this batch joins: an
 * exchange that asks for a reason, and an invoice whose lines go to two
 * accounts. Drafts only, no database.
 */
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { draftPriceRule } from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { OTHER_INCOME, REVENUE } from './line-account-design.js';
import { INVOICE } from './proof-hire-designs.js';
import { N, entity } from './proof-names.js';
import {
  HIRE,
  RHYTHM_AHEAD_STEPS,
  RHYTHM_STEPS,
  ruleChoice,
} from './rhythm-hires.js';
import { normalized, set, type Step } from './three-in-one-setup.js';

export const REASON_STEPS: readonly Step[] = [
  ...RHYTHM_STEPS,
  {
    name: 'An exchange asks for its reason',
    draft: (authored) =>
      draftSlotExchange(slotExchangeTargets(normalized(authored)), {
        action: 'allowExchange',
        slotId: `${N}slot.${HIRE.local}_pumps`,
        askReason: true,
      }),
  },
];

const credit = RHYTHM_AHEAD_STEPS.at(-2)!;
/** The time goes to 4000 and the fee to 4500, on one invoice. */
export const TWO_ACCOUNT_STEPS: readonly Step[] = [
  ...RHYTHM_AHEAD_STEPS.slice(0, -3),
  {
    name: 'A hire invoice whose lines choose between two accounts',
    draft: () => {
      const patches = openDocument(
        entity(INVOICE),
        'Hire invoice',
        entity('party'),
        'HI',
        'debit',
        'receivable',
      ) as unknown as Record<string, unknown>[];
      return set([
        ...patches.slice(0, -1),
        {
          ...patches.at(-1),
          allowedRoleIds: [OTHER_INCOME, REVENUE],
          lineChoosesAccount: true,
        },
      ]);
    },
  },
  {
    name: 'A fee charged once, onto 4500',
    draft: (authored) => {
      const { also, rhythm, slot, early, ...rest } = ruleChoice({
        name: 'Delivery',
        unit: 'atStart',
        schedule: 'days28',
        invoice: { target: entity(INVOICE), roleId: OTHER_INCOME },
      });
      void [also, rhythm, slot, early];
      return draftPriceRule(authored, rest);
    },
  },
  credit,
  {
    name: 'The time, onto 4000',
    draft: (authored) =>
      draftPriceRule(
        authored,
        ruleChoice({
          rhythm: { ahead: true },
          invoice: { target: entity(INVOICE), roleId: REVENUE },
        }),
      ),
  },
];
