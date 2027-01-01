/**
 * BOOKS-START-1: the reading half of `books-start-source.ts`. Both functions ask
 * the right again themselves. ADOPT-1: the older papers come from the plan of the act
 * that brings them in, so that the list and its button never say two things.
 */
import {
  BOOKS_BEGUN_SOURCE,
  ISSUED_BEFORE_SOURCE,
  OLDER_PAPERS,
  olderPaperTypes,
  START_ACCOUNTS_SOURCE,
  START_COLUMNS,
  START_PROVIDER,
} from '../../canonical-model/src/books-start-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { olderNames, olderPaperKey, olderPapers } from './older-papers.js';

const stands = (what: string) =>
  `north_star_internal.ledger_start_stands($1,'${what}') s`;

registerEngineSourceReader({
  provider: START_PROVIDER,
  prepare: ({
    sourceId,
    partIds,
    own,
    declared,
    view,
    pool,
    queryGateway,
    company,
    only,
  }) => {
    if (sourceId !== ISSUED_BEFORE_SOURCE || !declared) return null;
    return (async (): Promise<EngineRelation> => {
      const mayRead = new Map(
        olderPaperTypes(declared).flatMap((one) =>
          partIds.includes(one.partId)
            ? [[one.entityId, own.get(one.listQueryId) ?? []] as const]
            : [],
        ),
      );
      const { papers, problem, unseen } = await olderPapers(
        pool,
        view,
        company,
        mayRead,
      );
      const names = declared.columns.some(
        ({ columnId }) => columnId === OLDER_PAPERS.who,
      )
        ? await olderNames(pool, queryGateway, view, company, papers)
        : null;
      const rows = papers.map((one) => ({
        rowId: `${one.entity} ${one.record}`,
        values: {
          [OLDER_PAPERS.paper]: `${one.entity} ${one.record}`,
          [OLDER_PAPERS.number]: one.number || null,
          [OLDER_PAPERS.kind]: one.entity,
          ...(names && {
            [OLDER_PAPERS.who]: names.get(olderPaperKey(company, one)) ?? null,
          }),
          [OLDER_PAPERS.day]: one.day,
          [OLDER_PAPERS.total]: one.total,
          [OLDER_PAPERS.left]: one.left,
          [OLDER_PAPERS.currency]: one.currency,
          // What stands in the way of all of them is said first.
          [OLDER_PAPERS.stays]: problem ?? one.stays,
          [START_COLUMNS.type]: one.entity,
        },
      }));
      return {
        kind: 'rows',
        rows:
          only && 'rowIds' in only
            ? rows.filter(({ rowId }) => only.rowIds!.includes(rowId))
            : rows,
        // The list says how many more there are; that this is not all of them is
        // known to whoever goes by its being empty. Every paper was looked at,
        // also of a kind this person may not read: with none unseen, this is all.
        ...(unseen > 0 ? { partly: true as const } : { whole: true as const }),
      };
    })();
  },
  // Books that have not begun ask this at each look ("Start the books").
  any: async ({ client, company }, sourceId) => {
    if (sourceId !== ISSUED_BEFORE_SOURCE) return null;
    const { rows } = await client.query<{ what: string }>(
      `SELECT what FROM ${stands('any')}`,
      [company],
    );
    return rows[0] ? rows[0].what === 'any' : null;
  },
  source: (at, sourceId) => {
    const company = [at.companies[0]!.company];
    const relations: Readonly<Record<string, EngineRelation>> = {
      [START_ACCOUNTS_SOURCE]: {
        kind: 'statement',
        text: `SELECT a.place||' '||a.code AS row_id,a.code,a.label AS name,a.kind,a.place FROM north_star_internal.published_start_rows() a`,
        values: [],
        columns: {
          code: START_COLUMNS.code,
          name: START_COLUMNS.name,
          kind: START_COLUMNS.kind,
          place: START_COLUMNS.place,
        },
      },
      [BOOKS_BEGUN_SOURCE]: {
        kind: 'statement',
        text: `SELECT 'day' AS row_id,s.first_day AS day FROM ${stands('begun')}`,
        values: company,
        columns: { day: START_COLUMNS.day },
      },
    };
    return Promise.resolve(relations[sourceId]!);
  },
});
