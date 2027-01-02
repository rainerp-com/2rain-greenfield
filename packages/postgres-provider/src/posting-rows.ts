/**
 * COUNT-SPEED-1: what a posting asks of the database for each of its lines, and
 * what it writes for each, sent once for all of them. A document of two thousand
 * lines holds its stock while it posts, and a statement for each line spent
 * nearly all of that time on being sent and planned.
 *
 * Every value travels as text and takes the type of the stored column itself, as
 * a single parameter does. Nothing here knows a document, a line or a field.
 */
import type { PoolClient } from 'pg';
import { quotedIdentifier as quoted } from './record-table.js';

type Values = Readonly<Record<string, string | number | boolean | null>>;

/**
 * Rows of `table`, by its stored column names, in the order given: `shared` is
 * the same on each. Returns how many PostgreSQL wrote.
 */
export async function writeRows(
  client: PoolClient,
  table: string,
  shared: Values,
  rows: readonly Values[],
  /** What an existing row becomes; it is called `stored`. */
  onConflict = '',
): Promise<number> {
  const [first] = rows;
  if (!first) return 0;
  const own = Object.keys(first);
  const all = Object.keys(shared);
  // A column named twice, or by some rows only, would be written as empty.
  if (
    own.some((column) => Object.hasOwn(shared, column)) ||
    rows.some(
      (row) =>
        Object.keys(row).length !== own.length ||
        own.some((column) => row[column] === undefined),
    ) ||
    all.some((column) => shared[column] === undefined)
  )
    throw new Error('rows of one statement name the same columns');
  const written = await client.query(
    `INSERT INTO ${table} AS stored (${[...all, ...own].map(quoted).join(', ')})
     SELECT ${[
       ...all.map((column) => `every_row.${quoted(column)}`),
       ...own.map((column) => `asked.${quoted(column)}`),
     ].join(', ')}
       FROM jsonb_populate_record(NULL::${table}, $1::jsonb) AS every_row
      CROSS JOIN ${askedRows(table, 2)}
      ORDER BY asked.ordinality ${onConflict}`,
    [JSON.stringify(shared), JSON.stringify(rows)],
  );
  return written.rowCount ?? 0;
}

/**
 * The rows asked about, `asked`, numbered from 1 by `asked.ordinality`, their
 * columns typed as `table` stores them. Join it with a LATERAL that ends in
 * OFFSET 0: then each is looked up by its key, whatever PostgreSQL believes the
 * size of the table to be.
 */
export const askedRows = (table: string, parameter: number): string =>
  `jsonb_populate_recordset(NULL::${table}, $${String(parameter)}::jsonb) WITH ORDINALITY AS asked`;

/** Answers by the place of the question, from 0. */
export function byQuestion<Row extends { readonly asked: string }>(
  rows: readonly Row[],
): (question: number) => readonly Row[] {
  const grouped = Map.groupBy(rows, (row) => Number(row.asked) - 1);
  return (question) => grouped.get(question) ?? [];
}

/** So many questions in one statement, where each may be answered with a long
 * history: what is held in memory stays bounded. */
const TOGETHER = 500;
export const together = <Item>(items: readonly Item[]): readonly Item[][] =>
  Array.from({ length: Math.ceil(items.length / TOGETHER) }, (_, part) =>
    items.slice(part * TOGETHER, (part + 1) * TOGETHER),
  );

/** An item at a place. */
export interface Stock {
  readonly itemId: string;
  readonly locationId: string;
}
export const stockKey = ({ itemId, locationId }: Stock): string =>
  `${itemId} ${locationId}`;

/**
 * Whether a row is of one of the stocks asked about, for a table that stores
 * both as text and has no index by them: one pass over it, however many are
 * asked for, whatever PostgreSQL believes its size to be. Takes two parameters.
 */
export const ofStocks = (
  item: string,
  location: string,
  parameter: number,
): string =>
  `(${item} = ANY($${String(parameter)}::text[]) AND concat(${item}, ' ', ${location}) = ANY($${String(parameter + 1)}::text[]))`;
export const stockParameters = (
  stocks: readonly Stock[],
): [readonly string[], readonly string[]] => [
  stocks.map(({ itemId }) => itemId),
  stocks.map(stockKey),
];
