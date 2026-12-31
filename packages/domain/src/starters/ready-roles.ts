/**
 * LOOK-ONLY-1: roles that are ready to be given, as data. `ready-role.ts` in
 * customization fills in the form of a role with one; another ready role is
 * another entry here. Written to `apps/web/release/ready-roles.json`.
 */
const LISTS = [
  'northstar.bank',
  'northstar.journals',
  'northstar.ledger',
  'northstar.owed',
  'northstar.stockworth',
  'northstar.unposted',
] as const;
/**
 * BATCH-301: a row of this one leads to a record of any type there is, and names
 * whose card it is. A role that got what it rests on would read the whole company.
 */
const NOT_THESE = ['northstar.bank:source.papers'] as const;
export const READY_ROLES = [
  {
    id: 'looks-at-the-books',
    label: 'Looks at the books',
    about:
      'Reads every entry, paper, list and statement of the books, for the companies you give it in, and changes nothing.',
    readsListsOf: LISTS,
    butNot: NOT_THESE,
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
  {
    id: 'keeps-the-books',
    label: 'Keeps the books',
    about:
      'Reads the same, makes and posts entries by hand, and closes a month, for the companies you give it in. Touches no sales, no stock and no people.',
    readsListsOf: LISTS,
    butNot: NOT_THESE,
    writesFor: ['northstar.ledger:capability.general_ledger'],
    choices: [
      'closeMonth',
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
