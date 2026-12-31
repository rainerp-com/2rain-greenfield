/**
 * CURRENCY-1: the reading half of `currency-sources.ts`. One statement in the
 * block's own snapshot; the ledger's gate is asked again by the function.
 */
import {
  CURRENCY_PROVIDER,
  currencyFigureId,
  OPEN_ABROAD,
  OPEN_ABROAD_SOURCE,
  PAPER_FIGURES,
  RATES,
  type PaperFigure,
} from '../../canonical-model/src/currency-sources.js';
import type { EngineOnly } from '../../canonical-model/src/engine-sources.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRelation,
} from './engine-source-reads.js';
import { recordsAsked, sqlText, typedRecords } from './engine-typed-rows.js';
import { booksGate, companyTypeOf } from './standing-open-read.js';

const papers = (records: string) =>
  `north_star_internal.currency_source_papers($1,$2,$3,$4,false,${records})`;
/** Whether the books answer this person at all. */
const told = async (at: EngineReadAt, from: string): Promise<boolean> =>
  (
    await at.client.query(
      `SELECT FROM north_star_internal.${from}($1,$2,$3,$4,true${from === 'currency_source_papers' ? ',NULL' : ''})`,
      booksGate(at),
    )
  ).rows.length > 0;

/** The open papers, each by the name its own list gives it. */
function openPapers(
  at: EngineReadAt,
  partIds: readonly string[],
  only: EngineOnly | undefined,
): EngineRelation {
  const values: unknown[] = [...booksGate(at)];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const asked = recordsAsked(only) ?? only?.rowIds ?? null;
  const records = asked ? `${bind(asked)}::uuid[]` : null;
  const types = typedRecords(
    at,
    OPEN_ABROAD_SOURCE,
    partIds,
    CURRENCY_PROVIDER,
    values,
  );
  if (!types.length) return { kind: 'rows', rows: [] };
  return {
    kind: 'statement',
    steps: `papers AS MATERIALIZED (SELECT * FROM ${papers(records ?? 'NULL')} WHERE left_open <> 0)`,
    text: types
      .map(
        ({ entityId, at: of, title, from, where, live }) => `
        SELECT r.${of.id}::text AS row_id, ${sqlText(entityId)} || ' ' || r.${of.id}::text AS of_record, ${title} AS title,
               ${sqlText(entityId)} AS type, p.left_open, p.currency, p.rate, p.rate_day, p.carried, p.home
          FROM papers p JOIN ${from} ON r.${of.id} = p.record
         WHERE p.entity = ${sqlText(entityId)} AND ${where} AND ${live}${records ? ` AND r.${of.id} = ANY(${records})` : ''}`,
      )
      .join('\nUNION ALL\n'),
    values,
    columns: {
      of_record: OPEN_ABROAD.record,
      title: OPEN_ABROAD.title,
      type: OPEN_ABROAD.type,
      left_open: OPEN_ABROAD.open,
      currency: OPEN_ABROAD.currency,
      rate: OPEN_ABROAD.rate,
      rate_day: OPEN_ABROAD.day,
      carried: OPEN_ABROAD.carried,
      home: OPEN_ABROAD.home,
    },
  };
}

registerEngineSourceReader({
  provider: CURRENCY_PROVIDER,
  figure: async (at, figureId, recordIds): Promise<EngineRelation> => {
    const { ofTypeId } = at.view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    const which = (Object.keys(PAPER_FIGURES) as PaperFigure[]).find(
      (one) => currencyFigureId(one, ofTypeId) === figureId,
    );
    if (!which || !(await told(at, 'currency_source_papers')))
      return { kind: 'refused' };
    return {
      kind: 'statement',
      text: `SELECT p.record::text AS row_id, p.${which} AS figure, p.home FROM ${papers('$6::uuid[]')} p
              WHERE p.entity = $5`,
      values: [...booksGate(at), ofTypeId, recordIds ?? null],
      columns: { figure: figureId, home: OPEN_ABROAD.home },
    };
  },
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    if (sourceId === OPEN_ABROAD_SOURCE)
      return (await told(at, 'currency_source_papers'))
        ? openPapers(at, partIds, only)
        : { kind: 'refused' };
    if (!(await told(at, 'currency_source_rates'))) return { kind: 'refused' };
    return {
      kind: 'statement',
      text: 'SELECT r.*, $5::text AS company FROM north_star_internal.currency_source_rates($1,$2,$3,$4,false) r',
      values: [
        ...booksGate(at),
        `${companyTypeOf(at)} ${at.companies[0]!.company}`,
      ],
      columns: {
        currency: RATES.currency,
        day: RATES.day,
        rate: RATES.rate,
        home: RATES.home,
        version: RATES.version,
        counts: RATES.counts,
        booked: RATES.booked,
        who: RATES.who,
        typed_at: RATES.when,
        company: RATES.company,
      },
    };
  },
});
