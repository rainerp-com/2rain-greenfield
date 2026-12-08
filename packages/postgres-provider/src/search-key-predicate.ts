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
