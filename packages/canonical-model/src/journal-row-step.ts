import { JOURNAL_ENGINE } from './journal-engine.js';
import type { FileImportDesign } from './file-import.js';
import { active, rows, type Json } from './record-fact.js';
import { askedColumn, type RowStep } from './row-step.js';
import { STEP_CATALOG } from './step-catalog.js';

/**
 * BOOKS-IN-1: what the journal engine offers for a new record of a type it
 * posts: that it is posted with its lines. It goes by the type's own binding, so
 * it is there for every type that has one, and any block may run it.
 */
interface Posting {
  readonly engine?: string;
  readonly header?: { readonly entity?: string };
  readonly lines?: { readonly relation?: string };
  readonly state?: { readonly field?: string };
  readonly roles?: Readonly<Record<string, string | undefined>>;
  readonly options?: Readonly<Record<string, string | undefined>>;
}
interface Kind {
  readonly entityId: string;
  readonly relationId: string;
}
const postingOf = (operation: unknown): Posting | undefined => {
  const found = (operation as { documentPosting?: Posting }).documentPosting;
  return found?.engine === JOURNAL_ENGINE ? found : undefined;
};

function stepFrom(operationId: string, posting: Posting): RowStep {
  const { roles = {}, state } = posting;
  const all = (...ids: readonly (string | undefined)[]) =>
    ids.filter((id): id is string => id !== undefined);
  return {
    kind: 'postJournal',
    operationId,
    label: STEP_CATALOG.postJournal.onRow!.label,
    posts: true,
    builtIn: true,
    lines: posting.lines!.relation!,
    // A list names its entries, and a journal has no number but the ledger's.
    asks: STEP_CATALOG.postJournal.onRow!.asks.map((ask) => ({
      name: ask.id,
      column: askedColumn(ask.id),
      label: ask.label,
      kind: 'textFieldType' as const,
      ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
      fills: [],
      optional: true as const,
      ...(roles.memo && { before: roles.memo }),
    })),
    ...(roles.amount &&
      roles.currency && {
        amounts: [{ fieldId: roles.amount, currencyFieldId: roles.currency }],
      }),
    needs: all(
      roles.kind,
      roles.currency,
      roles.date,
      roles.account,
      roles.side,
      roles.amount,
    ),
    // The day a journal turns itself back is no column of a list: it is read
    // with the one journal that names it. The lines are counted as they come.
    writes: all(state?.field, roles.number, roles.reverseOn),
    key: [],
    // Its own Post takes the opposite too, under the same right (0402).
    undo: operationId,
    undoneBy: { kind: 'turnBack', answers: { onItsOwnDay: 'yes' }, day: 'day' },
    undoes:
      'The exact opposite of each is posted, on its own day, so that every month is as it was before. Both entries stay in the books and name each other. One whose month was closed since stays as it is and is named.',
    undoesLater:
      'The exact opposite of each is posted on {day}, because the month of its own day was closed when it was last tried. That month stays as it is, and the amounts are gone from {day} on. Both entries stay in the books and name each other.',
    says: 'Each record is posted with its lines: debit and credit agree, or it stays out. Taking an import back posts the exact opposite of each on its own day; both stay in the books.',
  };
}

/** The old trial balance of the day before the books start: one journal of the
 * kind Opening for each currency, with a line for each row. */
function openingFrom(operationId: string, posting: Posting): RowStep {
  const { roles = {} } = posting;
  const { undoesLater: _later, ...base } = stepFrom(operationId, posting);
  void _later;
  return {
    ...base,
    kind: 'openBooks',
    byKind: true,
    label: STEP_CATALOG.openBooks.onRow!.label,
    known: 'byEngine',
    mostLines: OPENING_LINES,
    rest: 'rest',
    ...(roles.account && { once: roles.account }),
    ...(roles.date && { dated: roles.date }),
    asks: STEP_CATALOG.openBooks.onRow!.asks.map((ask) => ({
      name: ask.id,
      column: askedColumn(ask.id),
      label: ask.label,
      kind: 'textFieldType' as const,
      ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
      fills: [],
      optional: true as const,
      ...(roles.memo && { ofLine: roles.memo }),
    })),
    // The day is that before the books start, whatever the list says.
    needs: base.needs.filter((id) => id !== roles.date),
    writes: [...base.writes, ...(roles.date ? [roles.date] : [])],
    key: roles.currency ? [roles.currency] : [],
    undoneBy: { kind: 'openBooks', answers: { way: 'back' } },
    undoes:
      'The exact opposite of the balances is posted on the same day, the day before the books start. Both entries stay in the books, the second names the first, and a corrected list can come in.',
    says: `The whole list is posted as one entry of the day before the books start, once for each currency. Accounts of open papers and of stock are not posted again: they must hold what the list says already. Taking it back posts the exact opposite on the same day.`,
  };
}
/** The old books of the year in which these start: a journal of the kind Opening
 * for each month, which its exact opposite takes out again on the day before. */
function historyFrom(operationId: string, posting: Posting): RowStep {
  const { roles = {} } = posting;
  const {
    undoesLater: _later,
    dated: _dated,
    rest: _rest,
    ...base
  } = openingFrom(operationId, posting);
  void [_later, _dated, _rest];
  const own = stepFrom(operationId, posting);
  return {
    ...base,
    kind: 'oldBooks',
    label: STEP_CATALOG.oldBooks.onRow!.label,
    ways: {
      label: 'What the list has for each month',
      choices: [
        { id: 'stood', label: 'Where each account stood at its end' },
        {
          id: 'moved',
          label:
            'What moved in it; the first month of the list has where each account stood before',
        },
      ],
    },
    turned: true,
    inOrder: true,
    ...(roles.memo && { memo: roles.memo }),
    asks: [],
    needs: own.needs,
    writes: own.writes,
    key: [roles.date, roles.currency].filter((id) => id !== undefined),
    undoneBy: { kind: 'oldBooks', answers: { way: 'back' } },
    undoes:
      'For each month two entries are posted that are the exact opposite of its two. All of them stay in the books, and a corrected list can come in. No day since the books start changes. The last month goes first, and where one stays, all before it stay too.',
    says: 'Each month of the old books becomes one journal: what moved in it, on its last day, and the exact opposite on the day before the books start. So the reports of those months are as they were, and no day since the books start changes. It comes in only where the balances are in, and where the last month says the same as they do.',
  };
}
/** As many lines as one entry of balances has (`ledger_opening_plan`, 0413). */
export const OPENING_LINES = 1500;

const stepsFrom = (operationId: string, posting: Posting): RowStep[] => [
  stepFrom(operationId, posting),
  ...(posting.options?.opening
    ? [openingFrom(operationId, posting), historyFrom(operationId, posting)]
    : []),
];

export const journalRowSteps = (def: unknown, entityId: string): RowStep[] =>
  rows(def, 'operations').flatMap((operation) => {
    const posting = postingOf(operation);
    return active(operation) &&
      posting?.header?.entity === entityId &&
      posting.lines?.relation
      ? stepsFrom(String(operation.operationId), posting).map((step) => ({
          ...step,
          starts: () =>
            step.kind === 'openBooks' || step.kind === 'oldBooks'
              ? balancesPage(def, posting, operation, step.kind)
              : journalPage(def, posting, operation),
        }))
      : [];
  });

/** The same of an operation a release was pinned with. */
export function pinnedJournalSteps(
  operation: { readonly operationId: string },
  entityId: string,
): readonly RowStep[] {
  const posting = postingOf(operation);
  return posting?.header?.entity === entityId && posting.lines?.relation
    ? stepsFrom(operation.operationId, posting)
    : [];
}

const lineTypeOf = (def: unknown, lines: Posting['lines']) =>
  ((def as { lineKinds?: () => readonly Kind[] }).lineKinds?.() ?? []).find(
    (one) => one.relationId === lines?.relation,
  );

/** A trial balance: an account, and what stands on either side of it. */
function balancesPage(
  def: unknown,
  { roles = {}, options = {}, lines }: Posting,
  operation: Json,
  step: 'openBooks' | 'oldBooks',
): FileImportDesign | null {
  const { kind, account, side, amount, currency, date } = roles;
  const lineType = lineTypeOf(def, lines);
  const [what] = STEP_CATALOG.openBooks.onRow!.asks.map(({ id }) =>
    askedColumn(id),
  );
  return !lineType ||
    !what ||
    !date ||
    !kind ||
    !account ||
    !side ||
    !amount ||
    !currency
    ? null
    : {
        title:
          step === 'openBooks'
            ? 'Balances when the books start'
            : 'Old books by month',
        button: 'Bring in',
        columns: [
          ...(step === 'oldBooks'
            ? [{ column: date, label: 'Month', month: true as const }]
            : []),
          { column: account, label: 'Account' },
          ...(step === 'openBooks' ? [{ column: what }] : []),
          { column: side, label: 'Debit or credit' },
          { column: amount, label: 'Amount' },
          { column: currency },
        ],
        totals: [{ column: amount }],
        same: {
          columns: step === 'openBooks' ? [currency] : [date, currency],
          then: 'refuse',
        },
        fixed: [{ column: kind, value: options.opening! }],
        sides: { amount, side },
        lines: { entityId: lineType.entityId },
        step: { operationId: String(operation.operationId), kind: step },
      };
}

/** Entries as most programs write them out: a row for each line, with what
 * names the entry on each of them. */
function journalPage(
  def: unknown,
  { roles = {}, options = {}, lines }: Posting,
  operation: Json,
): FileImportDesign | null {
  const { kind, date, memo, account, side, amount, currency } = roles;
  const lineType = lineTypeOf(def, lines);
  if (!kind || !date || !account || !side || !amount || !options.manual)
    return null;
  const [number] = STEP_CATALOG.postJournal.onRow!.asks.map(
    ({ id, label }) => ({
      column: askedColumn(id),
      label,
    }),
  );
  return !number || !lineType
    ? null
    : {
        title: 'Entries from a file',
        button: 'Post',
        columns: [
          number,
          { column: date },
          ...(memo ? [{ column: memo }] : []),
          { column: account, label: 'Account' },
          { column: side, label: 'Debit or credit' },
          { column: amount, label: 'Amount' },
          ...(currency ? [{ column: currency }] : []),
        ],
        same: { columns: [number.column, date], then: 'refuse' },
        fixed: [{ column: kind, value: options.manual }],
        sides: { amount, side },
        lines: { entityId: lineType.entityId },
        step: { operationId: String(operation.operationId) },
      };
}
