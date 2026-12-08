/**
 * LIST-SEARCH slice 1: the key predicate (design §3.3, shape S). The query may
 * read only the segments `readableColumns` names; each token is a cheap `LIKE`
 * over the stored key (first, so the regex runs only on rows that already
 * contain the token) and a slot pattern that confines the match to readable
 * segments. Shape K (whole key) needs a table-level layout record that slice 1
 * does not build, so S is always used: an unreadable or foreign segment can
 * never match.
 */
import {
  SEARCH_KEY_FIELD_CHARACTER_CAP,
  SEARCH_KEY_SEGMENT_START,
  SEARCH_KEY_TAG_END,
  escapeLikePattern,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';

export interface SearchKeyTargetLike {
  readonly physicalName: string;
  readonly segments: ReadonlyArray<{
    readonly role: 'display' | 'identifier' | 'text';
    readonly sourceColumn: string;
    readonly tag: string;
    readonly withheld?: true;
  }>;
}

export interface SearchKeyPredicate {
  readonly sql: string;
}

/**
 * `keyColumn` is the quoted, alias-qualified key column. Returns null when no
 * readable segment exists (the caller then matches nothing through the key).
 */
export function buildSearchKeyPredicate(
  keyColumn: string,
  key: SearchKeyTargetLike,
  readableColumns: ReadonlySet<string>,
  text: string,
  values: unknown[],
): SearchKeyPredicate | null {
  const readable = key.segments.filter(
    (segment) =>
      readableColumns.has(segment.sourceColumn) && segment.withheld !== true,
  );
  if (readable.length === 0) return null;
  const parsed = parseSearchText(text);
  if (parsed.compact === '') return { sql: 'false' };
  const parameter = (value: string): string => {
    values.push(value);
    return `$${String(values.length)}`;
  };
  const like = (needle: string): string =>
    `${keyColumn} LIKE ('%' || ${parameter(escapeLikePattern(needle))}::text || '%') ESCAPE '!'`;
  const within = (needle: string): string =>
    `(${like(needle)} AND ${keyColumn} ~ ${parameter(
      `${SEARCH_KEY_SEGMENT_START}(?:${readable
        .map((segment) => segment.tag)
        .join(
          '|',
        )})${SEARCH_KEY_TAG_END}[^${SEARCH_KEY_SEGMENT_START}]*${needle}`,
    )}::text)`;
  if (Array.from(parsed.compact).length <= 2) {
    // Short text: a segment-prefix match on the display and identifier segments.
    const lead = readable.filter((segment) => segment.role !== 'text');
    const tags = (lead.length > 0 ? lead : readable).map(
      (segment) => segment.tag,
    );
    return {
      sql: `(${tags
        .map(
          (tag) =>
            `${keyColumn} LIKE ('%' || ${parameter(
              escapeLikePattern(
                `${SEARCH_KEY_SEGMENT_START}${tag}${SEARCH_KEY_TAG_END}${parsed.compact}`,
              ),
            )}::text || '%') ESCAPE '!'`,
        )
        .join(' OR ')})`,
    };
  }
  const compact = within(parsed.compact);
  if (parsed.tokens.length < 2) return { sql: compact };
  return {
    sql: `(${compact} OR (${parsed.tokens.map(within).join(' AND ')}))`,
  };
}

/** Searches of this many characters or fewer (after normalising) keep today's fold. */
export const SEARCH_KEY_SHORT_TEXT_LENGTH = 2;

/**
 * Whether the key serves this text at all. One- and two-character searches
 * keep today's per-row fold, so `42` still finds `SO-000042` anywhere in it.
 */
export function searchKeyServesText(text: string): boolean {
  return (
    Array.from(parseSearchText(text).compact).length >
    SEARCH_KEY_SHORT_TEXT_LENGTH
  );
}

/**
 * Whether a query may read the column through the key: it has a segment and
 * the segment is not withheld. Everything else -- money, decimal, date,
 * boolean, enum, a record reference, a field the 12-cap cut -- keeps today's
 * per-row fold.
 */
export function keyReads(
  key: SearchKeyTargetLike,
  physicalName: string,
): boolean {
  return key.segments.some(
    (segment) =>
      segment.sourceColumn === physicalName && segment.withheld !== true,
  );
}

/**
 * Whether every stored value of a column of this type fits the key's
 * per-field cut (500 characters); a longer column also keeps today's fold.
 */
export function withinSearchKeyCut(
  postgresqlType: string | undefined,
): boolean {
  if (postgresqlType === 'numeric') return true;
  const length = /^varchar\((\d+)\)$/u.exec(postgresqlType ?? '');
  return length !== null && Number(length[1]) <= SEARCH_KEY_FIELD_CHARACTER_CAP;
}
