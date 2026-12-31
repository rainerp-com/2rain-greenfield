/**
 * BOOKS-EASE-1: the accounts of the books as a list any block can show, also
 * those that hold nothing, and the currencies the books know; and which
 * plain-text fields of a design hold the number of an account or the code of a
 * currency. It knows no form, no button and no page.
 */
import {
  registerEngineSourceProvider,
  wholeLists,
  type AskList,
  type EngineRests,
  type EngineSourceDeclaration,
  type EngineSourcePick,
} from './engine-sources.js';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_KINDS,
  BOOKS_COLUMNS,
  listsOf,
} from './books-sources.js';
import { companyBudgetOf } from './company-budget.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { STORED_CURRENCY_CODES } from './logical-field.js';
import { JOURNAL_INQUIRY_BINDING } from './ledger-report.js';
import { active, rows, target } from './record-fact.js';

export const ACCOUNTS_SOURCE = 'northstar.ledger:source.accounts';
export const CURRENCIES_SOURCE = 'northstar.ledger:source.currencies';
export const ACCOUNTS_PROVIDER = 'northstar.ledger.accounts';
/** More accounts than any chart has; it never hangs on what was posted. */
export const MOST_ACCOUNTS = 20_000;
const HOLDS = 'northstar.ledger:column.holds';
const IN_USE = 'northstar.ledger:column.account_in_use';
export const ACCOUNTS_COLUMNS = {
  code: BOOKS_COLUMNS.code,
  account: BOOKS_COLUMNS.account,
  kind: BOOKS_COLUMNS.kind,
  group: BOOKS_COLUMNS.group,
  currency: BOOKS_COLUMNS.currency,
  holds: HOLDS,
  inUse: IN_USE,
} as const;

/** An account as people know it: "1010 Bank, 23,522.31 CAD". */
const PICK: EngineSourcePick = {
  answer: ACCOUNTS_COLUMNS.code,
  says: [ACCOUNTS_COLUMNS.account],
  beside: [ACCOUNTS_COLUMNS.holds],
};
export type AccountKind = keyof typeof ACCOUNT_KINDS;
/** A question that is answered by the number of an account, of these kinds or of
 * any. One that is switched off is not offered for anything new. */
export const askedAccount = (...kinds: readonly AccountKind[]): AskList => ({
  sourceId: ACCOUNTS_SOURCE,
  ...PICK,
  only: {
    [ACCOUNTS_COLUMNS.inUse]: ['true'],
    ...(kinds.length && { [ACCOUNTS_COLUMNS.kind]: kinds }),
  },
});
/** Any account there is, to change it or to switch it on again. */
export const anyAccount: AskList = { sourceId: ACCOUNTS_SOURCE, ...PICK };

/** The fields of what is posted as a journal that play this part in it. */
const journalFields = (
  definition: unknown,
  part: 'account' | 'currency',
): readonly string[] => [
  ...new Set(
    rows(definition, 'operations').flatMap((operation) => {
      const { engine, roles } = (operation.documentPosting ?? {}) as {
        readonly engine?: unknown;
        readonly roles?: Readonly<Record<string, unknown>>;
      };
      return active(operation) && engine === JOURNAL_ENGINE && roles?.[part]
        ? [String(roles[part])]
        : [];
    }),
  ),
];
/** The fields whose text is the number of an account: of what is posted as a
 * journal, and of the budget. */
const accountFields = (definition: unknown): readonly string[] => {
  const posted = journalFields(definition, 'account');
  const budget = companyBudgetOf(definition);
  return [
    ...new Set([...posted, ...(budget ? [budget.accountFieldId] : [])]),
  ].sort();
};

const choice = (of: Readonly<Record<string, string>>) => ({
  kind: 'choice' as const,
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});

export function accountsSources(
  definition: unknown,
): readonly EngineSourceDeclaration[] {
  // The right to the statements stands in the design whether or not a company
  // placed them, and so does whose books they are.
  const statement = rows(definition, 'queries').find((query) => {
    const model = query.readModel as
      { binding?: unknown; resultFields?: object } | undefined;
    return (
      model?.binding === JOURNAL_INQUIRY_BINDING &&
      'incomeStatement' in (model.resultFields ?? {})
    );
  });
  const lists = statement
    ? listsOf(definition, [target(statement.sourceEntity)])
    : [];
  if (!lists.length) return [];
  // The number, the name and the kind go to whom the ledger itself lets read its
  // journals: its own function asks. What an account holds is a figure of the
  // statements, and needs the right to them.
  const figures: EngineRests = {
    queryIds: [],
    fieldIds: [],
    permissionIds: [target(statement!.permission)],
  };
  const fieldIds = accountFields(definition);
  const currencyFields = journalFields(definition, 'currency');
  const code = BOOKS_COLUMNS.currency;
  return [
    {
      sourceId: CURRENCIES_SOURCE,
      label: 'Currencies of the books',
      row: 'one currency that an entry can be in',
      columns: [{ columnId: code, label: 'Currency', value: { kind: 'text' } }],
      parts: [
        {
          partId: 'northstar.ledger:part.currencies',
          label: 'The currencies',
          rests: wholeLists(lists),
        },
      ],
      companies: 'one',
      speaksOf: 'now',
      ownStep: true,
      ...(currencyFields.length && {
        fills: [
          {
            fieldIds: currencyFields,
            pick: { answer: code, says: [code] },
          },
        ],
      }),
      order: [{ columnId: code, direction: 'ascending' }],
      limits: { rows: STORED_CURRENCY_CODES.length },
    },
    {
      sourceId: ACCOUNTS_SOURCE,
      label: 'Accounts of the books',
      row: 'one account, in one currency it holds; an account that holds nothing too',
      columns: [
        {
          columnId: ACCOUNTS_COLUMNS.code,
          label: 'Account number',
          value: { kind: 'text' },
        },
        {
          columnId: ACCOUNTS_COLUMNS.account,
          label: 'Account',
          value: { kind: 'text' },
        },
        {
          columnId: ACCOUNTS_COLUMNS.kind,
          label: 'Kind of account',
          value: choice(ACCOUNT_KINDS),
        },
        {
          columnId: ACCOUNTS_COLUMNS.group,
          label: 'Group of accounts',
          value: choice(ACCOUNT_GROUPS),
        },
        {
          columnId: ACCOUNTS_COLUMNS.inUse,
          label: 'In use',
          value: { kind: 'yesNo' },
        },
        {
          columnId: ACCOUNTS_COLUMNS.currency,
          label: 'Currency',
          empty: true,
          value: { kind: 'text' },
          rests: figures,
        },
        {
          columnId: ACCOUNTS_COLUMNS.holds,
          label: 'It holds today',
          empty: true,
          adds: true,
          value: {
            kind: 'money',
            currency: { columnId: ACCOUNTS_COLUMNS.currency },
          },
          rests: figures,
        },
      ],
      parts: [
        {
          partId: 'northstar.ledger:part.accounts',
          label: 'The accounts',
          rests: wholeLists(lists),
        },
      ],
      companies: 'one',
      speaksOf: 'now',
      ownStep: true,
      explains:
        'Money in the bank, what is owed to you and costs stand above zero; so do debts and income on their own side. Below zero is the other way round.',
      ...(fieldIds.length && {
        fills: [
          {
            fieldIds,
            pick: { ...PICK, only: { [ACCOUNTS_COLUMNS.inUse]: ['true'] } },
          },
        ],
      }),
      order: [{ columnId: ACCOUNTS_COLUMNS.code, direction: 'ascending' }],
      limits: { rows: MOST_ACCOUNTS },
    },
  ];
}

registerEngineSourceProvider({
  provider: ACCOUNTS_PROVIDER,
  sources: accountsSources,
});
