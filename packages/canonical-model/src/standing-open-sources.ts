/**
 * BOOKS-GAPS-1: what still stands open before a month is closed, as rows that any
 * list, report or part of a page can show: papers that are not in the books yet,
 * lines of the bank that nobody matched, and the figures that are kept twice (what
 * customers owe, what suppliers are owed, what stock is worth) beside the one the
 * books hold. Each engine says its own; none knows another, and none knows a page.
 * The journals that wait to be turned back have a source already
 * (`REVERSALS_SOURCE`). A company puts together what it wants to see.
 */
import { listsOf, statementOf } from './books-sources.js';
import {
  registerEngineSourceProvider,
  wholeLists,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { isMovementEntity } from './item-costs.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { registerRowsTaker } from './outside-source-ids.js';
import { listedTypes, typeParts } from './engine-listed-types.js';
import { active, rows, type Json } from './record-fact.js';
import { BANK_READ_GRANT } from './role-choices.js';
import { titlesOf } from './company-lists.js';
import { personLinks, personTypes } from './role-reads.js';

export const UNPOSTED_PROVIDER = 'northstar.unposted';
export const UNPOSTED_SOURCE = `${UNPOSTED_PROVIDER}:source.papers`;
export const UNPOSTED = {
  record: `${UNPOSTED_PROVIDER}:column.paper`,
  title: `${UNPOSTED_PROVIDER}:column.name`,
  kind: `${UNPOSTED_PROVIDER}:column.kind`,
  day: `${UNPOSTED_PROVIDER}:column.dated`,
  company: `${UNPOSTED_PROVIDER}:column.company`,
} as const;
export const BANK_PROVIDER = 'northstar.bank';
export const BANK_LEFT_SOURCE = `${BANK_PROVIDER}:source.not_matched`;
export const BANK_LEFT = {
  company: `${BANK_PROVIDER}:column.company`,
  account: `${BANK_PROVIDER}:column.account`,
  where: `${BANK_PROVIDER}:column.where`,
  day: `${BANK_PROVIDER}:column.day`,
  words: `${BANK_PROVIDER}:column.words`,
  amount: `${BANK_PROVIDER}:column.amount`,
  currency: `${BANK_PROVIDER}:column.currency`,
} as const;
/** BANK-LINES-1: every line that came, and what came in with it. */
export const BANK_LINES_SOURCE = `${BANK_PROVIDER}:source.lines`;
// BANK-LINK-1: rows of a connection may become such lines; a person answers the others.
registerRowsTaker({
  source: BANK_LINES_SOURCE,
  answer: { label: 'Answer', does: 'answerRow' },
});
export const BANK_LINES = {
  account: `${BANK_PROVIDER}:column.line_account`,
  accountNumber: `${BANK_PROVIDER}:column.line_account_number`,
  day: `${BANK_PROVIDER}:column.line_day`,
  words: `${BANK_PROVIDER}:column.line_words`,
  amount: `${BANK_PROVIDER}:column.line_amount`,
  currency: `${BANK_PROVIDER}:column.line_currency`,
  number: `${BANK_PROVIDER}:column.line_number`,
  fetched: `${BANK_PROVIDER}:column.line_fetched`,
  statement: `${BANK_PROVIDER}:column.line_statement`,
  stands: `${BANK_PROVIDER}:column.line_stands`,
  matched: `${BANK_PROVIDER}:column.line_matched`,
  company: `${BANK_PROVIDER}:column.line_company`,
} as const;
/** BANK-RULES-1: what a line is, whichever list shows it. */
export const BANK_LINE_THING = `${BANK_PROVIDER}:thing.line`;
/** BANK-MATCH-1: the lines nobody matched yet, each with what the finder says of it. */
export const BANK_FITS_SOURCE = `${BANK_PROVIDER}:source.lines_and_fits`;
export const BANK_FITS = {
  account: `${BANK_PROVIDER}:column.fits_account`,
  day: `${BANK_PROVIDER}:column.fits_day`,
  words: `${BANK_PROVIDER}:column.fits_words`,
  amount: `${BANK_PROVIDER}:column.fits_amount`,
  currency: `${BANK_PROVIDER}:column.fits_currency`,
  stands: `${BANK_PROVIDER}:column.fits_stands`,
  company: `${BANK_PROVIDER}:column.fits_company`,
  /** Worked out for the rows of a page alone. */
  left: `${BANK_PROVIDER}:column.fits_left`,
  guess: `${BANK_PROVIDER}:column.fits_best_guess`,
  sure: `${BANK_PROVIDER}:column.fits_sure`,
  why: `${BANK_PROVIDER}:column.fits_why`,
  others: `${BANK_PROVIDER}:column.fits_other_answers`,
} as const;
export const BANK_FIT_SURE = {
  exact: 'Fits exactly',
  difference: 'Fits but for a small difference',
  ask: 'Look at it',
  none: 'Nothing fits',
} as const;
export const BANK_LINE_STANDS = {
  none: 'On no reconciliation yet',
  open: 'On one that is open',
  completed: 'On a finished one',
} as const;
/** BANK-MATCH-1: what was matched, and what was undone again. */
export const BANK_MATCHES_SOURCE = `${BANK_PROVIDER}:source.matches`;
export const BANK_MATCHES = {
  account: `${BANK_PROVIDER}:column.match_account`,
  day: `${BANK_PROVIDER}:column.match_day`,
  words: `${BANK_PROVIDER}:column.match_words`,
  amount: `${BANK_PROVIDER}:column.match_amount`,
  entries: `${BANK_PROVIDER}:column.match_entries`,
  difference: `${BANK_PROVIDER}:column.match_difference`,
  currency: `${BANK_PROVIDER}:column.match_currency`,
  stands: `${BANK_PROVIDER}:column.match_stands`,
  made: `${BANK_PROVIDER}:column.match_made_on`,
  company: `${BANK_PROVIDER}:column.match_company`,
} as const;
export const BANK_MATCH_STANDS = {
  stands: 'Stands',
  undone: 'Undone',
} as const;
/** CARD-1: each line, whose it is, and whether its paper is there. */
export const BANK_PAPERS_SOURCE = `${BANK_PROVIDER}:source.papers`;
export const BANK_PAPERS = {
  account: `${BANK_PROVIDER}:column.paper_account`,
  day: `${BANK_PROVIDER}:column.paper_day`,
  words: `${BANK_PROVIDER}:column.paper_words`,
  amount: `${BANK_PROVIDER}:column.paper_amount`,
  currency: `${BANK_PROVIDER}:column.paper_currency`,
  holder: `${BANK_PROVIDER}:column.paper_holder`,
  /** The same person as a record, so that a rule can name them on what it makes. */
  person: `${BANK_PROVIDER}:column.paper_person`,
  mine: `${BANK_PROVIDER}:column.paper_mine`,
  paper: `${BANK_PROVIDER}:column.paper_stands`,
  record: `${BANK_PROVIDER}:column.paper_record`,
  company: `${BANK_PROVIDER}:column.paper_company`,
} as const;
export const BANK_PAPER_STANDS = {
  missing: 'Missing',
  asked: 'Asked for, no file yet',
  there: 'There',
  none: 'Needs none',
} as const;
export const BANK_STATEMENTS_SOURCE = `${BANK_PROVIDER}:source.statements`;
export const BANK_STATEMENTS = {
  account: `${BANK_PROVIDER}:column.statement_account`,
  name: `${BANK_PROVIDER}:column.statement_name`,
  first: `${BANK_PROVIDER}:column.statement_first_day`,
  last: `${BANK_PROVIDER}:column.statement_last_day`,
  lines: `${BANK_PROVIDER}:column.statement_lines`,
  opening: `${BANK_PROVIDER}:column.statement_opening`,
  closing: `${BANK_PROVIDER}:column.statement_closing`,
  /** Whether its lines were held against both its balances. */
  checked: `${BANK_PROVIDER}:column.statement_checked`,
  books: `${BANK_PROVIDER}:column.statement_in_the_books`,
  difference: `${BANK_PROVIDER}:column.statement_difference`,
  currency: `${BANK_PROVIDER}:column.statement_currency`,
  came: `${BANK_PROVIDER}:column.statement_came_on`,
  company: `${BANK_PROVIDER}:column.statement_company`,
} as const;
/** On which side a line of a bank account stands alone. */
export const BANK_LEFT_WHERE = {
  statement: 'On the statement, not matched with the books',
  books: 'In the books, on no statement yet',
} as const;
/** A figure kept twice: the same columns, whichever engine keeps it. */
const beside = (provider: string) =>
  ({
    company: `${provider}:column.company`,
    what: `${provider}:column.what`,
    own: `${provider}:column.own_figure`,
    books: `${provider}:column.in_the_books`,
    difference: `${provider}:column.difference`,
    currency: `${provider}:column.currency`,
    cure: `${provider}:column.where_to_look`,
  }) as const;
export const OWED_PROVIDER = 'northstar.owed';
export const OWED_BESIDE_SOURCE = `${OWED_PROVIDER}:source.beside_the_books`;
export const OWED_BESIDE = {
  ...beside(OWED_PROVIDER),
  /** CURRENCY-1: the same three at home, with what a month's end put on top. */
  carried: `${OWED_PROVIDER}:column.carried_at_home`,
  booksHome: `${OWED_PROVIDER}:column.in_the_books_at_home`,
  onTop: `${OWED_PROVIDER}:column.month_end_on_top`,
  differenceHome: `${OWED_PROVIDER}:column.difference_at_home`,
  home: `${OWED_PROVIDER}:column.currency_of_the_books`,
} as const;
export const STOCK_BESIDE_PROVIDER = 'northstar.stockworth';
export const STOCK_BESIDE_SOURCE = `${STOCK_BESIDE_PROVIDER}:source.beside_the_books`;
export const STOCK_BESIDE = {
  ...beside(STOCK_BESIDE_PROVIDER),
  held: `${STOCK_BESIDE_PROVIDER}:column.waits_to_be_booked`,
} as const;

const choice = (of: Readonly<Record<string, string>>): EngineValue => ({
  kind: 'choice',
  options: Object.entries(of).map(([optionId, label]) => ({ optionId, label })),
});
const text = (columnId: string, label: string): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'text' },
});
const money = (
  columnId: string,
  label: string,
  currency: string,
): EngineColumnDeclaration => ({
  columnId,
  label,
  value: { kind: 'money', currency: { columnId: currency } },
  adds: true,
});
/** The type of our own companies, whose page a row leads to. */
const companyType = (definition: unknown) =>
  rows(definition, 'entities').flatMap((one) =>
    active(one) && String(one.entityId).endsWith(':entity.legal_entity')
      ? [String(one.entityId)]
      : [],
  );
const companyColumn = (
  columnId: string,
  typeIds: readonly string[],
): EngineColumnDeclaration => ({
  columnId,
  label: 'Company',
  value: { kind: 'record', typeIds },
});

/** The list of the people who can sign in, and what names them; null without one. */
function namedPeople(definition: unknown): {
  entityId: string;
  queryId: string;
  fieldIds: readonly string[];
} | null {
  const [entityId] = personTypes(definition);
  const [queryId] = entityId ? listsOf(definition, [entityId]) : [];
  const titles =
    entityId && queryId ? titlesOf(definition, entityId, queryId) : [];
  return entityId && queryId && titles.length
    ? { entityId, queryId, fieldIds: titles.slice(0, 1) }
    : null;
}

/** The types whose papers a person posts, by the actions that post them. */
export const unpostedPartId = (entityId: string) =>
  `${UNPOSTED_PROVIDER}:part.${entityId.split(':')[1]!.replaceAll('.', '_')}`;
interface Unposted {
  readonly entityId: string;
  readonly label: string;
  readonly listQueryId: string;
  readonly nameFieldId: string | null;
  readonly dateFieldId: string;
}
/** The list of a type that is read for one company, never for all at once. */
const ofOneCompany = (definition: unknown, entityId: string) =>
  listsOf(definition, [entityId]).find((id) =>
    rows(definition, 'queries').some(
      (q) =>
        q.queryId === id &&
        (q.legalEntityScope as Json | undefined)?.cardinality === 'exactlyOne',
    ),
  );
function unpostedTypes(definition: unknown): readonly Unposted[] {
  const posting = new Set(
    rows(definition, 'openItemPostings').map((one) =>
      String(one.openItemEntityId),
    ),
  );
  const dated = new Map<string, { date: string; name?: string }>();
  for (const item of rows(definition, 'openItems'))
    if (posting.has(String(item.entityId)) && item.documentDateFieldId)
      dated.set(String(item.entityId), {
        date: String(item.documentDateFieldId),
      });
  for (const operation of rows(definition, 'operations')) {
    const binding = operation.documentPosting as Json | undefined;
    if (!active(operation) || binding?.engine !== JOURNAL_ENGINE) continue;
    const roles = binding.roles as Record<string, string>;
    dated.set(String((binding.header as Json).entity), {
      date: roles.date!,
      ...(roles.memo && { name: roles.memo }),
    });
  }
  const names = new Set(
    rows(definition, 'fields').flatMap((field) =>
      active(field) &&
      (field.fieldType as Json | undefined)?.kind === 'textFieldType'
        ? [String(field.fieldId)]
        : [],
    ),
  );
  return rows(definition, 'entities').flatMap((entity): Unposted[] => {
    const entityId = String(entity.entityId);
    const found = dated.get(entityId);
    const listQueryId = found && ofOneCompany(definition, entityId);
    if (!found || !listQueryId) return [];
    const name =
      found.name ?? `${entityId.replace(':entity.', ':field.')}_name`;
    return [
      {
        entityId,
        label: String(entity.label ?? entityId),
        listQueryId,
        nameFieldId: names.has(name) ? name : null,
        dateFieldId: found.date,
      },
    ];
  });
}

/** Which types the list covers and which not, so that an empty one says no more
 * than it can. */
function coveredWords(definition: unknown, types: readonly Unposted[]): string {
  const names = (labels: readonly string[]) =>
    labels.map((label) => `“${label}”`).join(', ');
  const covered = new Set(types.map(({ entityId }) => entityId));
  const posting = new Set(
    rows(definition, 'openItemPostings').map((one) =>
      String(one.openItemEntityId),
    ),
  );
  const left = rows(definition, 'entities').flatMap((one) =>
    active(one) &&
    posting.has(String(one.entityId)) &&
    !covered.has(String(one.entityId))
      ? [String(one.label ?? one.entityId)]
      : [],
  );
  return `It covers the drafts of ${names(types.map(({ label }) => label))}.${left.length ? ` It does not cover ${names(left)}, which have no list of one company or no day.` : ''} Documents that move stock are not here: what of them waits to be booked stands in “What stock is worth, beside the books”.`;
}

registerEngineSourceProvider({
  provider: UNPOSTED_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const types = unpostedTypes(definition);
    const own = companyType(definition);
    if (!types.length || !own.length) return [];
    return [
      {
        sourceId: UNPOSTED_SOURCE,
        label: 'Papers that are not in the books yet',
        row: 'One draft that posts to the books once a person issues or posts it.',
        explains: coveredWords(definition, types),
        columns: [
          {
            columnId: UNPOSTED.record,
            label: 'Opens',
            value: {
              kind: 'record',
              typeIds: types.map(({ entityId }) => entityId),
              title: { columnId: UNPOSTED.title },
            },
          },
          { ...text(UNPOSTED.title, 'Paper'), empty: true },
          {
            columnId: UNPOSTED.kind,
            label: 'Kind',
            value: choice(
              Object.fromEntries(
                types.map(({ entityId, label }) => [entityId, label]),
              ),
            ),
          },
          {
            columnId: UNPOSTED.day,
            label: 'Dated',
            value: { kind: 'date' },
            empty: true,
          },
          companyColumn(UNPOSTED.company, own),
        ],
        standsFor: { columnId: UNPOSTED.record },
        parts: types.map((one) => ({
          partId: unpostedPartId(one.entityId),
          label: one.label,
          rests: {
            // Of a part of them nobody can say that nothing stands open.
            ...wholeLists([one.listQueryId]),
            fieldIds: [one.dateFieldId],
            ...(one.nameFieldId && { nameFieldIds: [one.nameFieldId] }),
          },
        })),
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [UNPOSTED.company],
        order: [{ columnId: UNPOSTED.day, direction: 'ascending' }],
        limits: { rows: 20_000 },
        ready: [
          {
            label: 'Not in the books yet',
            views: [
              {
                label: 'All drafts',
                columns: [UNPOSTED.title, UNPOSTED.kind, UNPOSTED.day],
              },
            ],
          },
        ],
      },
    ];
  },
});

/** The lists of the journals people write: who reads them all reads the books. */
export const journalLists = (definition: unknown): readonly string[] =>
  listsOf(
    definition,
    rows(definition, 'operations').flatMap((one) => {
      const binding = one.documentPosting as Json | undefined;
      return active(one) && binding?.engine === JOURNAL_ENGINE
        ? [String((binding.header as Json).entity)]
        : [];
    }),
  );

registerEngineSourceProvider({
  provider: BANK_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const match = rows(definition, 'operations').find(
      (one) =>
        active(one) &&
        ((one.effect as Json | undefined)?.capability as Json | undefined)
          ?.targetId === 'northstar.ledger:capability.bank_match',
    );
    const own = companyType(definition);
    const journals = journalLists(definition);
    if (!match || !own.length || !journals.length) return [];
    const common = {
      parts: [
        {
          partId: `${BANK_PROVIDER}:part.bank`,
          label: 'The bank',
          // Who may match them, and reads every journal, is told them; the
          // ledger asks the first again.
          rests: {
            ...wholeLists(journals),
            operationIds: [String(match.operationId)],
          },
        },
      ],
      speaksOf: 'now',
      companies: 'one',
      // The gate of the books asks the person who is signed in.
      judged: true,
      limits: { rows: 20_000 },
    } as const;
    const L = BANK_LINES;
    const S = BANK_STATEMENTS;
    const P = BANK_PAPERS;
    const types = listedTypes(
      definition,
      rows(definition, 'entities').flatMap((one) =>
        active(one) ? [String(one.entityId)] : [],
      ),
    );
    /** The types of a company whose records name somebody who can sign in. */
    const holding = types.filter(
      ({ entityId }) => personLinks(definition, entityId).length > 0,
    );
    const people = namedPeople(definition);
    const name = people && {
      queryId: people.queryId,
      fieldIds: people.fieldIds,
    };
    const M = BANK_MATCHES;
    const G = BANK_FITS;
    const shown = { known: 'shown' as const, empty: true as const };
    const day = (columnId: string, label: string) => ({
      columnId,
      label,
      value: { kind: 'date' as const },
    });
    /** A figure of one day, never added up over several. */
    const held = (columnId: string, label: string) => ({
      columnId,
      label,
      value: { kind: 'money' as const, currency: { columnId: S.currency } },
      empty: true as const,
    });
    return [
      {
        sourceId: BANK_LINES_SOURCE,
        label: 'Lines of accounts with statements',
        row: 'One line of a statement, as the bank or the maker of a card wrote it.',
        explains:
          'Every line that came in and was not taken back. Money in is above nothing, money out below; on an account that owes, a purchase is money out.',
        columns: [
          text(L.account, 'Account'),
          text(L.accountNumber, 'Account number'),
          day(L.day, 'Day'),
          { ...text(L.words, 'Words'), empty: true },
          money(L.amount, 'Amount', L.currency),
          text(L.currency, 'Currency'),
          { ...text(L.number, 'Number of the bank'), empty: true },
          text(L.statement, 'Came with'),
          // Of the connection that brought it; empty for a file.
          { ...day(L.fetched, 'Connection last answered'), empty: true },
          {
            columnId: L.stands,
            label: 'Where it stands',
            value: choice(BANK_LINE_STANDS),
          },
          {
            columnId: L.matched,
            label: 'Matched with the books',
            value: choice({ yes: 'Yes', no: 'No' }),
          },
          companyColumn(L.company, own),
        ],
        standsFor: { columnId: L.company },
        // BANK-RULES-1: a line may be booked straight from here.
        carries: {
          thing: BANK_LINE_THING,
          called: 'line',
          day: { columnId: L.day },
          amount: { columnId: L.amount },
          words: { columnId: L.words },
          account: { columnId: L.accountNumber },
          done: { columnId: L.matched, value: 'yes' },
        },
        ...common,
        narrowedBy: [L.company],
        order: [
          { columnId: L.day, direction: 'descending' },
          { columnId: L.account, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Bank lines',
            views: [
              {
                label: 'All',
                columns: [
                  L.day,
                  L.account,
                  L.words,
                  L.amount,
                  L.stands,
                  L.matched,
                ],
                totals: [L.amount],
              },
            ],
          },
        ],
      },
      {
        sourceId: BANK_FITS_SOURCE,
        label: 'Lines and what fits',
        row: 'One line of a statement that is not matched yet, and what it most likely stands for.',
        explains:
          'What fits is worked out for the lines of the page you see: among the entries of the books, the invoices and bills nobody booked a payment for, and the other accounts of the company. Only what you may read counts, and nothing is matched by looking.',
        columns: [
          text(G.account, 'Account'),
          day(G.day, 'Day'),
          { ...text(G.words, 'Words'), empty: true },
          money(G.amount, 'Amount', G.currency),
          text(G.currency, 'Currency'),
          {
            columnId: G.stands,
            label: 'Where it stands',
            value: choice(BANK_LINE_STANDS),
          },
          companyColumn(G.company, own),
          { ...money(G.left, 'Left', G.currency), ...shown },
          { ...text(G.guess, 'Best guess'), ...shown },
          {
            columnId: G.sure,
            label: 'How sure',
            value: choice(BANK_FIT_SURE),
            ...shown,
          },
          { ...text(G.why, 'Why'), ...shown },
          {
            columnId: G.others,
            label: 'Other answers',
            value: { kind: 'count', unit: 'answers' },
            ...shown,
          },
        ],
        standsFor: { columnId: G.company },
        eachRow: true,
        ...common,
        narrowedBy: [G.company],
        order: [
          { columnId: G.day, direction: 'descending' },
          { columnId: G.account, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Lines and what fits',
            views: [
              {
                label: 'All',
                columns: [G.day, G.account, G.words, G.amount, G.guess, G.why],
              },
            ],
            buttons: [
              { label: 'Match', does: 'matchLine' },
              {
                label: 'Match what fits exactly',
                does: 'matchLine',
                together: 'each',
              },
            ],
          },
        ],
      },
      {
        sourceId: BANK_MATCHES_SOURCE,
        label: 'Matches with the bank',
        row: 'One match: the lines of a statement, and the entries of the books they stand for.',
        explains:
          'A match that was undone stays here and says so. A difference was booked with the match, on the account the company named.',
        columns: [
          text(M.account, 'Account'),
          day(M.day, 'Day'),
          { ...text(M.words, 'Words'), empty: true },
          money(M.amount, 'Amount', M.currency),
          text(M.entries, 'Entries'),
          money(M.difference, 'Difference', M.currency),
          text(M.currency, 'Currency'),
          {
            columnId: M.stands,
            label: 'State',
            value: choice(BANK_MATCH_STANDS),
          },
          day(M.made, 'Matched on'),
          companyColumn(M.company, own),
        ],
        standsFor: { columnId: M.company },
        ...common,
        narrowedBy: [M.company],
        order: [
          { columnId: M.day, direction: 'descending' },
          { columnId: M.account, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Matches with the bank',
            views: [
              {
                label: 'All',
                columns: [
                  M.day,
                  M.account,
                  M.words,
                  M.amount,
                  M.entries,
                  M.difference,
                  M.stands,
                ],
              },
            ],
          },
        ],
      },
      {
        sourceId: BANK_PAPERS_SOURCE,
        label: 'Lines and their papers',
        row: 'One line of a statement, whose account it is on, and whether its paper is there.',
        explains:
          'Whoever may match lines sees all of them. Whoever holds an account sees the lines of their own days, and no balance. Money that came in, a fee and money between your own accounts need no paper.',
        columns: [
          day(P.day, 'Day'),
          { ...text(P.words, 'Words'), empty: true },
          money(P.amount, 'Amount', P.currency),
          text(P.currency, 'Currency'),
          text(P.account, 'Account'),
          {
            ...text(P.holder, 'Held by'),
            empty: true,
            ...(name && {
              rests: { queryIds: [], fieldIds: [], names: [name] },
            }),
          },
          ...(people && name
            ? [
                {
                  columnId: P.person,
                  label: 'Who holds it',
                  value: {
                    kind: 'record' as const,
                    typeIds: [people.entityId],
                  },
                  empty: true as const,
                  rests: { queryIds: [], fieldIds: [], names: [name] },
                },
              ]
            : []),
          { columnId: P.mine, label: 'My own', value: { kind: 'yesNo' } },
          {
            columnId: P.paper,
            label: 'Paper',
            value: choice(BANK_PAPER_STANDS),
          },
          {
            columnId: P.record,
            label: 'Its record',
            value: {
              kind: 'record',
              typeIds: types.map(({ entityId }) => entityId),
            },
            empty: true,
          },
          companyColumn(P.company, own),
        ],
        standsFor: { columnId: P.record },
        // A paper is asked for from here. Without an account and without what is
        // done: nothing is booked of a row of this list.
        carries: {
          thing: BANK_LINE_THING,
          called: 'line',
          day: { columnId: P.day },
          amount: { columnId: P.amount },
          words: { columnId: P.words },
        },
        ...common,
        parts: [...common.parts, ...typeParts(BANK_PROVIDER, holding)],
        narrowedBy: [P.company],
        order: [
          { columnId: P.day, direction: 'descending' },
          { columnId: P.account, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Lines and their papers',
            views: [
              {
                label: 'Missing',
                columns: [P.day, P.words, P.amount, P.account, P.holder],
                conditions: {
                  kind: 'comparison',
                  schemaVersion: 'v6',
                  operator: 'equal',
                  left: {
                    kind: 'engine',
                    schemaVersion: 'v6',
                    valueId: P.paper,
                  },
                  right: {
                    kind: 'literal',
                    schemaVersion: 'v6',
                    scalar: { kind: 'text', value: 'missing' },
                  },
                },
                totals: [P.amount],
              },
              {
                label: 'All',
                columns: [
                  P.day,
                  P.words,
                  P.amount,
                  P.account,
                  P.holder,
                  P.paper,
                  P.record,
                ],
              },
            ],
          },
        ],
      },
      {
        sourceId: BANK_STATEMENTS_SOURCE,
        label: 'Statements that came in, and their balances',
        row: 'One statement: what brought it, its days, and what the account held at its end by the bank and by the books.',
        explains:
          'What is owed on an account stands below nothing. A file that says no balance has none here.',
        columns: [
          text(S.account, 'Account'),
          text(S.name, 'Statement'),
          { ...day(S.first, 'From'), empty: true },
          { ...day(S.last, 'To'), empty: true },
          {
            columnId: S.lines,
            label: 'Lines',
            value: { kind: 'count', unit: 'lines' },
          },
          held(S.opening, 'At the start'),
          held(S.closing, 'At the end'),
          {
            columnId: S.checked,
            label: 'Checked against its balances',
            value: choice({ yes: 'Yes', no: 'Not checked' }),
          },
          held(S.books, 'In the books that day'),
          held(S.difference, 'Difference'),
          text(S.currency, 'Currency'),
          day(S.came, 'Came in on'),
          companyColumn(S.company, own),
        ],
        standsFor: { columnId: S.company },
        ...common,
        narrowedBy: [S.company],
        order: [
          { columnId: S.came, direction: 'descending' },
          { columnId: S.account, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Statements and balances',
            views: [
              {
                label: 'All',
                columns: [
                  S.account,
                  S.name,
                  S.first,
                  S.last,
                  S.lines,
                  S.closing,
                  S.books,
                  S.difference,
                ],
              },
            ],
          },
        ],
      },
      {
        sourceId: BANK_LEFT_SOURCE,
        label: 'Bank lines that are not matched',
        row: 'One line of a statement that the books do not have, or one of the books that no statement shows yet.',
        explains:
          'Of each account with statement lines: the lines that have no match, and the lines in the books since the last statement that was completed.',
        columns: [
          text(BANK_LEFT.account, 'Account'),
          {
            columnId: BANK_LEFT.where,
            label: 'Where it stands',
            value: choice(BANK_LEFT_WHERE),
          },
          { columnId: BANK_LEFT.day, label: 'Day', value: { kind: 'date' } },
          { ...text(BANK_LEFT.words, 'Words'), empty: true },
          money(BANK_LEFT.amount, 'Amount', BANK_LEFT.currency),
          text(BANK_LEFT.currency, 'Currency'),
          companyColumn(BANK_LEFT.company, own),
        ],
        standsFor: { columnId: BANK_LEFT.company },
        ...common,
        // LOOK-ONLY-1: who may read these alone is told them too; the ledger
        // asks for either right again (bank_source_not_matched).
        parts: [
          {
            ...common.parts[0],
            rests: { ...common.parts[0].rests, readBy: [BANK_READ_GRANT[0]] },
          },
        ],
        narrowedBy: [BANK_LEFT.company],
        tellsAll: true,
        order: [
          { columnId: BANK_LEFT.account, direction: 'ascending' },
          { columnId: BANK_LEFT.day, direction: 'ascending' },
        ],
        ready: [
          {
            label: 'Not matched with the bank',
            views: [
              {
                label: 'All',
                columns: [
                  BANK_LEFT.account,
                  BANK_LEFT.where,
                  BANK_LEFT.day,
                  BANK_LEFT.words,
                  BANK_LEFT.amount,
                ],
                totals: [BANK_LEFT.amount],
              },
            ],
          },
        ],
      },
    ];
  },
});

export const OWED_WHAT = {
  receivable: 'What customers owe',
  payable: 'What suppliers are owed',
} as const;
type Direction = keyof typeof OWED_WHAT;
const besideColumns = (
  C: ReturnType<typeof beside>,
  own: string,
  typeIds: readonly string[],
  more: readonly EngineColumnDeclaration[] = [],
): readonly EngineColumnDeclaration[] => [
  text(C.what, 'Figure'),
  money(C.own, own, C.currency),
  money(C.books, 'In the books', C.currency),
  ...more,
  money(C.difference, 'Difference', C.currency),
  text(C.currency, 'Currency'),
  text(C.cure, 'Where to look'),
  companyColumn(C.company, typeIds),
];

registerEngineSourceProvider({
  provider: OWED_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const statement = statementOf(definition);
    const own = companyType(definition);
    const posting = new Set(
      rows(definition, 'openItemPostings').map((one) =>
        String(one.openItemEntityId),
      ),
    );
    const parts = (Object.keys(OWED_WHAT) as Direction[]).flatMap(
      (direction) => {
        const types = rows(definition, 'openItems').flatMap((item) =>
          item.direction === direction && posting.has(String(item.entityId))
            ? [String(item.entityId)]
            : [],
        );
        const lists = listsOf(definition, types);
        // A type without a list of its own could not be counted for anybody.
        return types.length && lists.length === types.length && statement
          ? [
              {
                partId: `${OWED_PROVIDER}:part.${direction}`,
                label: OWED_WHAT[direction],
                rests: wholeLists([...lists, statement]),
              },
            ]
          : [];
      },
    );
    if (!parts.length || !own.length) return [];
    return [
      {
        sourceId: OWED_BESIDE_SOURCE,
        label: 'What is owed, beside the books',
        row: 'What the open papers of customers, or of suppliers, add up to in one currency, and what the books hold.',
        columns: [
          ...besideColumns(OWED_BESIDE, 'By the open papers', own),
          ...(
            [
              ['carried', 'Carried by the open papers, at home'],
              ['booksHome', 'In the books, at home'],
              ['onTop', 'Of that, put on top by the end of a month'],
              ['differenceHome', 'Difference at home'],
            ] as const
          ).map(([column, label]) => ({
            ...money(OWED_BESIDE[column], label, OWED_BESIDE.home),
            empty: true as const,
          })),
          { ...text(OWED_BESIDE.home, 'Currency of the books'), empty: true },
        ],
        standsFor: { columnId: OWED_BESIDE.company },
        parts,
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [OWED_BESIDE.company],
        order: [{ columnId: OWED_BESIDE.what, direction: 'ascending' }],
        limits: { rows: 1_000 },
        ready: [
          {
            label: 'Owed, beside the books',
            views: [
              {
                label: 'All',
                columns: [
                  OWED_BESIDE.what,
                  OWED_BESIDE.own,
                  OWED_BESIDE.books,
                  OWED_BESIDE.difference,
                  OWED_BESIDE.cure,
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});

registerEngineSourceProvider({
  provider: STOCK_BESIDE_PROVIDER,
  sources: (definition): readonly EngineSourceDeclaration[] => {
    const statement = statementOf(definition);
    const own = companyType(definition);
    const movements = rows(definition, 'entities').flatMap((one) =>
      active(one) && isMovementEntity(String(one.entityId))
        ? [String(one.entityId)]
        : [],
    );
    const lists = listsOf(definition, movements);
    if (!statement || !own.length || !lists.length) return [];
    return [
      {
        sourceId: STOCK_BESIDE_SOURCE,
        label: 'What stock is worth, beside the books',
        row: 'What the goods in stock cost in one currency, and what the books hold.',
        columns: besideColumns(STOCK_BESIDE, 'By the movements of stock', own, [
          money(STOCK_BESIDE.held, 'Waits to be booked', STOCK_BESIDE.currency),
        ]),
        standsFor: { columnId: STOCK_BESIDE.company },
        parts: [
          {
            partId: `${STOCK_BESIDE_PROVIDER}:part.stock`,
            label: 'Stock',
            rests: wholeLists([...lists, statement]),
          },
        ],
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [STOCK_BESIDE.company],
        // The gate of the books asks the person who is signed in.
        judged: true,
        tellsAll: true,
        order: [{ columnId: STOCK_BESIDE.currency, direction: 'ascending' }],
        limits: { rows: 1_000 },
        ready: [
          {
            label: 'Stock, beside the books',
            views: [
              {
                label: 'All',
                columns: [
                  STOCK_BESIDE.what,
                  STOCK_BESIDE.own,
                  STOCK_BESIDE.books,
                  STOCK_BESIDE.held,
                  STOCK_BESIDE.difference,
                  STOCK_BESIDE.cure,
                ],
              },
            ],
          },
        ],
      },
    ];
  },
});

/** For the engines that say columns of the same kinds. */
export {
  companyColumn as ownCompanyColumn,
  companyType as ownCompanyType,
  money as moneyColumn,
  text as textColumn,
};
