import type { FileImportDesign } from './file-import.js';
import { active, rows } from './record-fact.js';
import { isCompanyEntity } from './role-choices.js';
import { askedColumn, type RowStep } from './row-step.js';
import { STEP_CATALOG } from './step-catalog.js';

/**
 * BOOKS-IN-1: what the ledger offers for the rows of a list of accounts: each puts
 * one account of the company, under the right of its own operation. A row makes no
 * record. Any page of rows on the companies of a design may have it.
 */
const ACCOUNT_ENGINE = 'northstar.ledger:capability.ledger_account_put';

const capabilityOf = (operation: unknown) => {
  const { effect } = operation as {
    effect?: { kind?: string; capability?: { targetId?: string } };
  };
  return effect?.capability?.targetId;
};
/** What each row says, in the order of the catalogue. Read when it is asked: the
 * catalogue and this file are read beside each other. */
const columnsOf = (): readonly string[] =>
  STEP_CATALOG.putAccounts.onRow!.asks.map(({ id }) => askedColumn(id));

const stepFrom = (operationId: string): RowStep => ({
  kind: 'putAccounts',
  operationId,
  label: STEP_CATALOG.putAccounts.onRow!.label,
  posts: false,
  builtIn: true,
  act: true,
  asks: STEP_CATALOG.putAccounts.onRow!.asks.map((ask) => ({
    name: ask.id,
    column: askedColumn(ask.id),
    label: ask.label,
    kind: ask.options ? ('enumFieldType' as const) : ('textFieldType' as const),
    ...(ask.options && {
      options: ask.options.map(({ id, label }) => ({ optionId: id, label })),
    }),
    ...(ask.maximumLength && { maximumLength: ask.maximumLength }),
    fills: [],
  })),
  needs: [],
  writes: [],
  key: columnsOf().slice(0, 1),
  undo: operationId,
  undoneBy: { kind: 'putAccounts', answers: { way: 'back' } },
  undoes:
    'An account cannot be deleted. Those that nothing rests on are switched off: they are there still, and nobody can book on them. One that was used, or that a setting names, stays as it is and is named.',
  says: 'Each row adds one account with its number, name and kind. The kind of an account is fixed for its whole life; its name can be changed later. Nothing is booked. Taking an import back switches off the accounts that nothing rests on.',
});

export const accountRowSteps = (def: unknown, entityId: string): RowStep[] =>
  !isCompanyEntity(entityId)
    ? []
    : rows(def, 'operations').flatMap((operation) =>
        active(operation) && capabilityOf(operation) === ACCOUNT_ENGINE
          ? [
              {
                ...stepFrom(String(operation.operationId)),
                starts: () => accountsPage(String(operation.operationId)),
              },
            ]
          : [],
      );
/** The same of an operation a release was pinned with. */
export const pinnedAccountStep = (
  operation: { readonly operationId: string },
  entityId: string,
): readonly RowStep[] =>
  isCompanyEntity(entityId) && capabilityOf(operation) === ACCOUNT_ENGINE
    ? [stepFrom(operation.operationId)]
    : [];

const accountsPage = (operationId: string): FileImportDesign => ({
  title: 'Accounts from a file',
  button: 'Bring in',
  columns: columnsOf().map((column) => ({ column })),
  same: { columns: columnsOf().slice(0, 1), then: 'refuse' },
  step: { operationId },
});
