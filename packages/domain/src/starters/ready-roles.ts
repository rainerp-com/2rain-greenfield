/**
 * LOOK-ONLY-1: roles that are ready to be given, as data. `ready-role.ts` in
 * customization fills in the form of a role with one; another ready role is
 * another entry here. Written to `apps/web/release/ready-roles.json`.
 */
export const READY_ROLES = [
  {
    id: 'looks-at-the-books',
    label: 'Looks at the books',
    about:
      'Reads every entry, paper, list and statement of the books, for the companies you give it in, and changes nothing.',
    readsListsOf: [
      'northstar.bank',
      'northstar.journals',
      'northstar.ledger',
      'northstar.owed',
      'northstar.stockworth',
      'northstar.unposted',
    ],
    choices: [
      'customers',
      'items',
      'locations',
      'openFiles',
      'readBank',
      'reportFigures',
      'seeCompany',
    ],
  },
] as const;
