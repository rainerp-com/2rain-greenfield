/**
 * COUNT-ORDER-2: goods that moved after a count was made of them.
 *
 * A figure says what lay there when it was typed. Review gives a count the
 * moment of today, so a figure from before a movement would undo it: nineteen
 * typed, four taken, and nineteen stand again. And a difference that somebody
 * wrote off by hand after the count was read would leave twice.
 *
 * Keyed by the stock alone (item, place, lot or serial). The engine hands over
 * where its movements are kept; `moved-since-words.ts` finds the words.
 */
import type { PoolClient } from 'pg';
import { canonicalStockTrackingNumber } from '../../canonical-model/src/stock-tracking.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { lineWords, type CountedStock } from './later-count.js';
import { quotedIdentifier as quoted, recordTable } from './record-table.js';

/** Where a design keeps its stock movements, as the posting engine resolved
 * it. Names are as stored; `number` is null in a design without numbers. */
export interface StockMoves {
  readonly table: string;
  readonly id: string;
  readonly company: string;
  readonly archived: string;
  readonly item: string;
  readonly place: string;
  readonly number: string | null;
  readonly quantity: string;
  readonly unit: string;
  readonly effectiveAt: string;
  readonly recordedAt: string;
  readonly role: string;
  /** The role of a movement a person wrote down by hand. */
  readonly byHand: string;
  /** The kind of source of what the engine writes by itself: with that role it
   * is a merge of two products, and no hand. */
  readonly notByHand: string;
  readonly sourceType: string;
  readonly sourceId: string;
}
export interface Move {
  readonly id: string;
  readonly quantity: string;
  readonly unit: string;
  readonly role: string;
  readonly source_type: string;
  readonly source_id: string;
  readonly recorded: string;
}
export interface MovedLine extends CountedStock {
  readonly line: string;
  /** The last few, newest first. */
  readonly moves: readonly Move[];
}
interface Asked {
  readonly line: string;
  readonly itemId: string;
  readonly trackingNumber?: string | null | undefined;
}
interface Place {
  readonly tenantId: string;
  readonly environmentId: string;
  readonly company: string;
  readonly locationId: string;
}

/** So many movements of a line are named, and so many lines. */
export const NAMED = 3;

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

const numberOf = ({ trackingNumber }: Asked) =>
  trackingNumber?.trim() ? canonicalStockTrackingNumber(trackingNumber) : null;

/** The lines whose stock moved here the way `when` says, `mark` being what the
 * question knows of each line. Read as the module role. */
async function movedWhere<Line extends Asked>(
  client: PoolClient,
  moves: StockMoves,
  at: Place,
  lines: readonly Line[],
  mark: (line: Line) => string | null,
  when: string,
  moment: string,
): Promise<readonly MovedLine[]> {
  if (!lines.length) return [];
  const number =
    moves.number === null ? 'NULL::text' : `m.${quoted(moves.number)}`;
  const { rows } = await client.query<Move & { readonly place: string }>(
    `SELECT l.place::text AS place, moved.*
       FROM unnest($5::uuid[], $6::text[], $7::text[]) WITH ORDINALITY AS l(item, number, mark, place)
      CROSS JOIN LATERAL (
        SELECT m.${quoted(moves.id)}::text AS id,
               trim_scale(m.${quoted(moves.quantity)})::text AS quantity,
               m.${quoted(moves.unit)}::text AS unit,
               m.${quoted(moves.role)}::text AS role,
               m.${quoted(moves.sourceType)}::text AS source_type,
               m.${quoted(moves.sourceId)}::text AS source_id,
               m.${quoted(moves.recordedAt)} AS recorded
          FROM ${recordTable({ physicalTableName: moves.table })} m
         WHERE m.tenant_id = $1 AND m.environment_id = $2
           AND m.${quoted(moves.company)} = $3
           AND m.${quoted(moves.place)} = $4
           AND m.${quoted(moves.item)} = l.item
           AND (l.number IS NULL OR ${number} = l.number)
           AND m.${quoted(moves.archived)} IS NULL
           AND ${when}
         ORDER BY m.${quoted(moves.recordedAt)} DESC, m.${quoted(moves.id)}
         LIMIT ${String(NAMED)}) moved
      ORDER BY l.place, moved.recorded, moved.id`,
    [
      at.tenantId,
      at.environmentId,
      at.company,
      at.locationId,
      lines.map(({ itemId }) => itemId),
      lines.map(numberOf),
      lines.map(mark),
      moment,
    ],
  );
  return lines.flatMap((line, index) => {
    const mine = rows.flatMap(({ place, ...move }) =>
      Number(place) === index + 1 ? [move] : [],
    );
    return mine.length
      ? [
          {
            line: line.line,
            itemId: line.itemId,
            trackingNumber: line.trackingNumber ?? null,
            locationId: at.locationId,
            moves: mine,
          },
        ]
      : [];
  });
}

/**
 * OWNER-COUNT-1: a physical count speaks for the moment it was entered. Two
 * transactions are ordered by their database transaction ids, never by a
 * clock. Which transaction wrote a movement is its row's xmin (movements are
 * never updated). `enteredBy` is null for a figure nobody knows the entry of:
 * then any movement counts.
 */
export const movedSinceEntered = <
  Line extends Asked & { readonly enteredBy: string | null },
>(
  client: PoolClient,
  moves: StockMoves,
  at: Place,
  lines: readonly Line[],
  now: string,
) =>
  movedWhere(
    client,
    moves,
    at,
    lines,
    (line) => line.enteredBy,
    `m.${quoted(moves.effectiveAt)} <= $8::timestamptz
           AND (l.mark IS NULL
             OR age(m.xmin) < age((l.mark::numeric % 4294967296)::text::xid))`,
    now,
  );

/**
 * What a person wrote off, or added, by hand after `countedAt`, the same way
 * as the difference of the line. Whether it is the same piece nobody can know
 * from here; only a second look at the shelf tells. Asked by whoever posts,
 * who holds the stock locks, so it sees what another one just posted. What is
 * dated up to `countedAt` is in the ledger the count is compared with. A move
 * between two own companies is written as such a document too: it holds as
 * well, and the words say what it is.
 */
export const adjustedSinceCounted = <
  Line extends Asked & { readonly difference: string },
>(
  client: PoolClient,
  moves: StockMoves,
  at: Place,
  lines: readonly Line[],
  countedAt: string,
) =>
  movedWhere(
    client,
    moves,
    at,
    lines,
    (line) => line.difference,
    `m.${quoted(moves.role)} = ${literal(moves.byHand)}
           AND m.${quoted(moves.sourceType)} <> ${literal(moves.notByHand)}
           AND m.${quoted(moves.effectiveAt)} > $8::timestamptz
           AND m.${quoted(moves.recordedAt)} > $8::timestamptz
           AND sign(m.${quoted(moves.quantity)}) = sign(l.mark::numeric)`,
    countedAt,
  );

/**
 * In the books a count is booked at the instant somebody says yes, `bookedAt`,
 * so it posts only while the ledger still holds what each line expects and
 * nothing of it moved since `countedAt`. Every line that does not, with what
 * moved: the engine's own check of the ledger stops at the first.
 */
export async function movedSinceCounted<
  Line extends Asked & { readonly expected: string },
>(
  client: PoolClient,
  moves: StockMoves,
  at: Place,
  lines: readonly Line[],
  countedAt: string,
  bookedAt: string,
): Promise<readonly MovedLine[]> {
  if (!lines.length) return [];
  const number =
    moves.number === null ? 'NULL::text' : `m.${quoted(moves.number)}`;
  const { rows } = await client.query<{ place: string }>(
    `SELECT l.place::text AS place
       FROM unnest($5::uuid[], $6::text[], $7::numeric[]) WITH ORDINALITY AS l(item, number, expected, place)
      CROSS JOIN LATERAL (
        SELECT coalesce(sum(m.${quoted(moves.quantity)}), 0) AS held,
               coalesce(bool_or(m.${quoted(moves.recordedAt)} > $8::timestamptz), false) AS moved
          FROM ${recordTable({ physicalTableName: moves.table })} m
         WHERE m.tenant_id = $1 AND m.environment_id = $2
           AND m.${quoted(moves.company)} = $3
           AND m.${quoted(moves.place)} = $4
           AND m.${quoted(moves.item)} = l.item
           AND ${number} IS NOT DISTINCT FROM l.number
           AND m.${quoted(moves.archived)} IS NULL
           AND m.${quoted(moves.effectiveAt)} <= $9::timestamptz) now
      WHERE now.moved OR now.held <> l.expected
      ORDER BY l.place`,
    [
      at.tenantId,
      at.environmentId,
      at.company,
      at.locationId,
      lines.map(({ itemId }) => itemId),
      lines.map(numberOf),
      lines.map(({ expected }) => expected),
      countedAt,
      bookedAt,
    ],
  );
  const stale = rows.map(({ place }) => lines[Number(place) - 1]!);
  const told = await movedWhere(
    client,
    moves,
    at,
    stale,
    () => countedAt,
    `m.${quoted(moves.effectiveAt)} <= $8::timestamptz
           AND greatest(m.${quoted(moves.effectiveAt)}, m.${quoted(moves.recordedAt)}) > l.mark::timestamptz`,
    bookedAt,
  );
  return stale.map(
    ({ line, itemId, trackingNumber }) =>
      told.find((one) => one.line === line) ?? {
        line,
        itemId,
        trackingNumber: trackingNumber ?? null,
        locationId: at.locationId,
        moves: [],
      },
  );
}

/** Where the lines travel in the details of the refusal. */
export const MOVED = 'movedSince';

/** The refusal of Review. The lines travel in the details as far as the page's
 * own side, which names what this person may read. */
export function movedSinceError(
  found: readonly MovedLine[],
  count: { readonly lines: number },
): InventoryPostingError {
  return new InventoryPostingError(
    'INVENTORY_COUNT_EXPECTED_STALE',
    `stock moved at the count's location after ${lineWords(found)} was counted; count again`,
    {
      [MOVED]: JSON.stringify(found),
      others: String(count.lines - found.length),
    },
  );
}
