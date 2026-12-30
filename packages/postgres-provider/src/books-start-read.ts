/**
 * BOOKS-START-1: the reading half of `books-start-source.ts`. Both functions ask
 * the right again themselves.
 */
import {
  BOOKS_BEGUN_SOURCE,
  ISSUED_BEFORE_SOURCE,
  START_ACCOUNTS_SOURCE,
  START_COLUMNS,
  START_PROVIDER,
} from '../../canonical-model/src/books-start-source.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';

const stands = (what: string) =>
  `north_star_internal.ledger_start_stands($1) s WHERE s.what='${what}'`;

registerEngineSourceReader({
  provider: START_PROVIDER,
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
      [ISSUED_BEFORE_SOURCE]: {
        kind: 'statement',
        text: `SELECT s.entity||' '||s.record AS row_id,s.entity AS type FROM ${stands('issued')}`,
        values: company,
        columns: { type: START_COLUMNS.type },
      },
    };
    return Promise.resolve(relations[sourceId]!);
  },
});
