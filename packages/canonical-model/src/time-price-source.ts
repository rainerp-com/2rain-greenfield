/**
 * OUTSIDE-1: what the time of a record comes to before anything is billed, as
 * a figure beside the records of a list and, with each of its lines, as a
 * source of one record. The price rules bill the same time by the same
 * calculation later; this shows it and stores nothing.
 */
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import {
  registerEngineSourceProvider,
  type EngineFigureDeclaration,
} from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';
import { companyListOf } from './step-deadline.js';
import { RUNNING_CHARGE_PAGE_LIMIT } from './surface-list.js';
import { timeQuestions } from './time-price-question.js';

const P = 'northstar.timeprice';
export const TIME_PRICE_PROVIDER = P;
export const TIME_PRICE_SOURCE = `${P}:source.price_of_time`;
export const timePriceFigureId = (entityId: string): string =>
  `${P}:figure.price_of_time_${entityId.split(':entity.')[1] ?? 'type'}`;
/** The values beside the figure. */
export const TIME_PRICE = {
  currency: `${P}:column.figure_currency`,
  note: `${P}:column.figure_note`,
} as const;
export const TIME_PRICE_COLUMNS = toldColumns(P, [
  ['line', 'For'],
  ['amount', 'Price of the time', 'money'],
  ['currency', 'Currency'],
]);

const LABEL = 'Price of the time (before tax)';

/** The types a rule with agreed dates prices, and those whose lines one does. */
function pricedTypes(revision: unknown) {
  const quotes = new Set(
    rows(revision, 'billingPlans').flatMap((plan) => {
      const bindings = plan.bindings as Json | undefined;
      return bindings?.agreedInterval ? [String(bindings.quoteQueryId)] : [];
    }),
  );
  const own = new Set(
    rows(revision, 'queries').flatMap((query) =>
      active(query) && quotes.has(String(query.queryId))
        ? [target(query.sourceEntity)]
        : [],
    ),
  );
  const all = new Set(own);
  for (const relation of rows(revision, 'relations'))
    if (
      active(relation) &&
      relation.ownership === 'parentScopedChild' &&
      own.has(target(relation.sourceEntity))
    )
      all.add(target(relation.targetEntity));
  return [...all].sort();
}

registerEngineSourceProvider({
  provider: P,
  questions: timeQuestions,
  figures: (revision) =>
    pricedTypes(revision).flatMap((entityId): EngineFigureDeclaration[] => {
      const listId = companyListOf(revision, entityId);
      return listId === undefined
        ? []
        : [
            {
              figureId: timePriceFigureId(entityId),
              ofTypeId: entityId,
              label: LABEL,
              about:
                'what the agreed time of each row shown comes to with all its lines, at the prices known now, before it is handed over or billed. Where that cannot be told the note says why. It is shown only, never posted',
              value: {
                kind: 'money',
                currency: { columnId: TIME_PRICE.currency },
              },
              beside: [
                {
                  columnId: TIME_PRICE.currency,
                  label: 'Currency',
                  value: { kind: 'text' },
                },
                {
                  columnId: TIME_PRICE.note,
                  label: 'Note',
                  value: { kind: 'text' },
                },
              ],
              note: { columnId: TIME_PRICE.note },
              // The prices are asked by the reader itself.
              rests: { queryIds: [listId], fieldIds: [] },
              judged: true,
              known: 'shown',
              speaksOf: 'now',
              limits: {
                rows: RUNNING_CHARGE_PAGE_LIMIT,
                page: RUNNING_CHARGE_PAGE_LIMIT,
              },
            },
          ];
    }),
  sources: (revision) =>
    sourceOfOneRecord(revision, {
      sourceId: TIME_PRICE_SOURCE,
      label: LABEL,
      row: 'The record or one of its lines with what its agreed time comes to, then the total; or why there is none.',
      columns: TIME_PRICE_COLUMNS,
      typeIds: pricedTypes(revision),
    }),
});
