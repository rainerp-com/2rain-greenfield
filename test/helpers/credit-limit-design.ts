/**
 * CREDIT-LIMIT-2: the rule on an owner's order and what it needs, without a
 * database. Orders and kits are a test case only (rule 17).
 */
import type { CreditLimitRequirement } from '../../packages/customization/src/credit-limit-draft.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { NS, ORDER, recorded } from './taken-billing-fixture.js';

export const LIMIT = `${NS}field.party_credit_limit`;
export const CREDIT_CURRENCY = `${NS}field.party_default_currency`;
export const REASON = `${NS}field.${ORDER}_why_over_the_limit`;
export const OVER = 'Open over the limit';
export const THROUGH = 'open_over_the_limit';

/** The second action and the text its reason stands in. */
export const letThroughParts = [
  {
    kind: 'addField',
    entity: `${NS}entity.${ORDER}`,
    field: { label: 'Why over the limit', type: 'text' },
  },
  {
    kind: 'extendLifecycle',
    entity: `${NS}entity.${ORDER}`,
    states: [],
    transitions: [{ label: OVER, from: 'Draft', to: 'Open' }],
  },
] as const;

export const creditRule = (
  over: Partial<CreditLimitRequirement> = {},
  action = 'Open',
) => ({
  kind: 'guardMove' as const,
  entity: `${NS}entity.${ORDER}`,
  action,
  requires: {
    kind: 'creditLimit' as const,
    customer: `${NS}relation.${ORDER}_customer`,
    limit: LIMIT,
    amount: {
      field: `${NS}field.${ORDER}_lines_charge`,
      lines: `${NS}relation.${ORDER}_lines_parent`,
    },
    agreed: ['Open'],
    letThrough: { action: OVER, reason: REASON },
    ...over,
  },
});
/** The order with the rule, applied to `patches`. */
export const withCreditRule = (
  patches: readonly CustomizationPatch[],
  rule: unknown = creditRule(),
) => {
  let at = { patches: [...patches], authored: undefined as unknown };
  for (const change of [...letThroughParts, rule])
    at = recorded(at.patches, change);
  return at;
};
