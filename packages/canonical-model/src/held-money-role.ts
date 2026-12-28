/**
 * DEPOSIT-HOLD-1: the counter of money held for a record (owed back, never
 * income). Which account carries it is each company's account map.
 */
export const HELD_MONEY_ROLE =
  'northstar.ledger:role.other_current_liability' as const;
