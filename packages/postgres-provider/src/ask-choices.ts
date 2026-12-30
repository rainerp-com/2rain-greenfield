/**
 * BOOKS-EASE-1: what a question that names a source (`StepAsk.from`) offers one
 * person: the rows of that source in one company, read by the reader every list
 * is read by. So it is held to the same rights and the same snapshot, a column
 * that is kept from them is left out, and nothing here knows a source by name.
 */
import type {
  AskList,
  EngineColumnDeclaration,
} from '../../canonical-model/src/engine-sources.js';
import { dayText } from '../../canonical-model/src/day-text.js';
import { moneyText } from '../../canonical-model/src/money-text.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { SourceListRefusal } from './engine-read-common.js';
import type { SourceRowsOfRecord } from './engine-source-list.js';
import type { EngineRow } from './engine-source-reads.js';
import type { StepChoice } from './step-engines.js';

/** The most rows of a list the server looks through for one question. */
export const MOST_CHOICES = 20_000;
/** The most of them a form carries. Above it none is sent along: a person types
 * letters, and the server finds what has them. */
export const MOST_SENT = 500;

/** The same read for one look at a form: several questions out of one list ask
 * for it once. It is made anew for each look, so nothing older is ever told. */
export function readOnce(read: SourceRowsOfRecord): SourceRowsOfRecord {
  const known = new Map<string, ReturnType<SourceRowsOfRecord>>();
  return (view, asked) => {
    const key = JSON.stringify(asked);
    const before = known.get(key) ?? read(view, asked);
    known.set(key, before);
    return before;
  };
}

/** The list; or that there is none for this person, or none that fits. */
export type AskChoices =
  | {
      readonly kind: 'offered';
      readonly choices: readonly StepChoice[];
      /** What its engine says of it. */
      readonly said: readonly string[];
    }
  | { readonly kind: 'kept' }
  | { readonly kind: 'tooMany' };

const told = (
  { columnId, value }: EngineColumnDeclaration,
  row: EngineRow,
): string => {
  const stored = row[columnId];
  if (stored === null || stored === undefined || stored === '') return '';
  switch (value.kind) {
    case 'money': {
      const unit =
        typeof value.currency === 'string'
          ? value.currency
          : (row[value.currency.columnId] ?? '');
      return `${moneyText(stored)} ${unit}`.trim();
    }
    case 'quantity': {
      const unit =
        typeof value.unit === 'string'
          ? value.unit
          : (row[value.unit.columnId] ?? '');
      return `${stored} ${unit}`.trim();
    }
    case 'choice':
      return (
        value.options.find(({ optionId }) => optionId === stored)?.label ??
        stored
      );
    case 'date':
      return dayText(stored);
    case 'yesNo':
      return stored === 'true' || stored === 'yes' ? 'Yes' : 'No';
    case 'record':
      return (value.title && row[value.title.columnId]) || '';
    case 'text':
    case 'count':
    case 'instant':
      return stored;
    case 'page':
      return '';
  }
};

/** A whole decimal that is exactly nothing. */
const nothing = (value: string) => /^-?0+(?:\.0+)?$/u.test(value);

export async function choicesFrom(
  read: SourceRowsOfRecord,
  view: RequestRuntimeView,
  company: string,
  from: AskList,
): Promise<AskChoices> {
  let found: Awaited<ReturnType<SourceRowsOfRecord>>;
  try {
    found = await read(view, {
      sourceId: from.sourceId,
      company,
      most: MOST_CHOICES,
    });
  } catch (error) {
    if (error instanceof SourceListRefusal) return { kind: 'tooMany' };
    throw error;
  }
  if (!found) return { kind: 'kept' };
  if (found.more) return { kind: 'tooMany' };
  const columns = new Map(found.columns.map((one) => [one.columnId, one]));
  // The answer itself, or a column the rows are chosen by, is kept from them.
  if (
    (from.answer !== undefined && !columns.has(from.answer)) ||
    Object.keys(from.only ?? {}).some((columnId) => !columns.has(columnId))
  )
    return { kind: 'kept' };
  const of = (ids: readonly string[] = []) =>
    ids.flatMap((columnId) => columns.get(columnId) ?? []);
  const [says, beside] = [of(from.says), of(from.beside)];
  const sum = from.amount === undefined ? undefined : columns.get(from.amount);
  const choices = new Map<string, StepChoice>();
  for (const { rowId, values } of found.rows) {
    if (
      Object.entries(from.only ?? {}).some(
        ([columnId, only]) => !only.includes(values[columnId] ?? ''),
      )
    )
      continue;
    const id = from.answer === undefined ? rowId : values[from.answer];
    if (!id) continue;
    // Nothing on an account in a currency it never held is no news.
    const detail = beside
      .filter(
        ({ columnId, value }) =>
          value.kind !== 'money' || !nothing(values[columnId] ?? '0'),
      )
      .map((column) => told(column, values))
      .filter(Boolean)
      .join(', ');
    const before = choices.get(id);
    if (before) {
      // One account with two currencies is one account.
      if (detail)
        choices.set(id, {
          ...before,
          detail: before.detail ? `${before.detail}; ${detail}` : detail,
        });
      continue;
    }
    const money = sum && values[sum.columnId];
    const currency =
      sum?.value.kind === 'money'
        ? typeof sum.value.currency === 'string'
          ? sum.value.currency
          : values[sum.value.currency.columnId]
        : null;
    choices.set(id, {
      id,
      label:
        says
          .map((column) => told(column, values))
          .filter(Boolean)
          .join(' ') || id,
      ...(detail && { detail }),
      ...(money && currency && { amount: { value: money, currency } }),
      cells: [...says, ...beside, ...(sum ? [sum] : [])]
        .filter((one, at, all) => all.indexOf(one) === at)
        .map((column) => ({
          label: column.label,
          value: told(column, values),
          ...(['money', 'quantity', 'count'].includes(column.value.kind) && {
            figures: true as const,
          }),
        })),
    });
  }
  return {
    kind: 'offered',
    choices: [...choices.values()],
    said: found.said ?? [],
  };
}
