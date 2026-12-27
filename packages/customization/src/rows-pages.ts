/**
 * IMPORT-BOOKS-1: the pages for rows that come with an engine: an old bill
 * that is open when the books start, a row of the budget. Each is written into
 * the change when it is drafted, whole, as an entry a company could have made
 * itself in “Records from a file”; applying the change copies it. So a word or
 * a column put another way here is one for the next company, and changes nothing
 * a company has.
 */
import { z } from 'zod';

import {
  fileImportDesignShape,
  type FileImportDesign,
} from '../../canonical-model/src/file-import.js';
import { askedColumn } from '../../canonical-model/src/row-step.js';
import { STEP_CATALOG } from '../../canonical-model/src/step-catalog.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: Row, key: string): readonly Row[] =>
  (def[key] ?? []) as readonly Row[];

/** The page as a change holds it. */
export const WrittenPage = z.strictObject(
  fileImportDesignShape(z.string().min(1).max(256)),
);
export type WrittenPage = z.infer<typeof WrittenPage>;

/** Stands for the due date the same change adds, whose ID it does not know. */
export const NEW_DUE_DATE = 'new.dueDate';

/** Old bills of one type: who, number, date, due date and what is left. */
export function openBillsPage(def: Row, entityId: string): WrittenPage | null {
  const item = rows(def, 'openItems').find((one) => one.entityId === entityId);
  if (!item?.documentDateFieldId) return null;
  const ask = Object.fromEntries(
    STEP_CATALOG.carryIn.onRow!.asks.map(({ id, label }) => [
      id,
      { column: askedColumn(id), label },
    ]),
  ) as Record<'number' | 'outstanding', { column: string; label: string }>;
  const party = String(item.counterpartyRelationId);
  const carry = item.carryIn as { readonly operationId: string } | undefined;
  return {
    title: 'Open bills at the start day',
    button: 'Bring in',
    columns: [
      { column: party },
      ask.number,
      { column: String(item.documentDateFieldId), label: 'Date' },
      { column: String(item.dueDateFieldId ?? NEW_DUE_DATE) },
      ask.outstanding,
    ],
    totals: [{ column: ask.outstanding.column }],
    // A supplier's number counts for that supplier; our own for everybody.
    same: {
      columns: [
        ask.number.column,
        ...(item.direction === 'payable' ? [party] : []),
      ],
      then: 'refuse',
    },
    step: {
      operationId:
        carry?.operationId ??
        `${entityId.replace(':entity.', ':operation.')}_action_carry_in`,
    },
  };
}

/** Rows of a budget: account, month and amount, or a column for each month. */
export const budgetPage = (of: {
  readonly account: string;
  readonly month: string;
  readonly amountField: string;
}): WrittenPage => ({
  title: 'Paste rows',
  columns: [
    { column: of.account },
    { column: of.month, month: true },
    { column: of.amountField },
  ],
  across: of.month,
  same: { columns: [of.account, of.month], then: 'replace' },
});

/** What the engine that is on already would write for this type now: offered to
 * a company that turned it on before there was such a page. */
export function pageOfEngine(
  def: Row,
  entityId: string,
  stepKind: string | undefined,
): FileImportDesign | null {
  if (stepKind === 'carryIn') return openBillsPage(def, entityId);
  const budget = def.companyBudget as
    | {
        readonly entityId: string;
        readonly accountFieldId: string;
        readonly monthFieldId: string;
        readonly amountFieldId: string;
      }
    | undefined;
  return stepKind === undefined && budget?.entityId === entityId
    ? budgetPage({
        account: budget.accountFieldId,
        month: budget.monthFieldId,
        amountField: budget.amountFieldId,
      })
    : null;
}
