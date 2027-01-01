/**
 * BOOKS-WORDS-1: have the books of this company begun, and may this person set
 * them up? Asked here and nowhere else (`platform.books_first_day`), by
 * everything that would say a word about books. What is then said stands in `first-day-words.ts`.
 */
import type { PoolClient } from 'pg';

import type { FirstDay } from '../../canonical-model/src/first-day-words.js';

interface Row {
  readonly begun: boolean;
  readonly sets_up: boolean;
  readonly reads: boolean;
  readonly day_set: boolean;
  readonly eve: boolean;
}
/** Who is nobody in the company is told what everybody was told before. */
const UNTOLD: FirstDay = {
  begun: true,
  setsUp: false,
  readsJournal: false,
  daySet: false,
  eve: true,
};
const told = (row: Row | undefined): FirstDay =>
  row
    ? {
        begun: row.begun,
        setsUp: row.sets_up,
        readsJournal: row.reads,
        daySet: row.day_set,
        eve: row.eve,
      }
    : UNTOLD;

export const firstDayOf = async (
  client: PoolClient,
  company: string,
): Promise<FirstDay> =>
  told(
    (
      await client.query<Row>('SELECT * FROM platform.books_first_day($1)', [
        company,
      ])
    ).rows[0],
  );

/** The same of the company a stored record belongs to. */
export const firstDayOfRecord = async (
  client: PoolClient,
  releaseId: string,
  entityId: string,
  recordId: string,
  company?: string | null,
): Promise<FirstDay> =>
  told(
    (
      await client.query<Row>(
        'SELECT * FROM platform.books_first_day_of($1,$2,$3,$4)',
        [releaseId, entityId, recordId, company ?? null],
      )
    ).rows[0],
  );
