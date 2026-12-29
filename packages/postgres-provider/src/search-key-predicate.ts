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

/** Shorter, and nearly every word is nearly it; longer, and it is no word. */
const NEARLY_FROM = 4;
const NEARLY_TO = 40;

/**
 * A normalised word (letters and digits only) as it is found with one slip: the
 * pattern of every way to write it with one letter more, less, another, or two
 * changed over, and the parts of which one stays whole. Null: only the word.
 */
export function nearlyWord(
  word: string,
): { readonly pattern: string; readonly parts: readonly string[] } | null {
  const letters = Array.from(word);
  const { length } = letters;
  if (length < NEARLY_FROM || length > NEARLY_TO) return null;
  const from = (start: number, end?: number) =>
    letters.slice(start, end).join('');
  const any = `[^${SEARCH_KEY_SEGMENT_START}${SEARCH_KEY_TAG_END}]`;
  const ways = new Set([word]);
  for (let at = 0; at < length; at += 1) {
    ways.add(from(0, at) + from(at + 1));
    ways.add(from(0, at) + any + from(at + 1));
    if (at === 0) continue;
    ways.add(from(0, at) + any + from(at));
    ways.add(from(0, at - 1) + letters[at]! + letters[at - 1]! + from(at + 1));
  }
  const half = Math.floor(length / 2);
  return {
    pattern: `(?:${[...ways].join('|')})`,
    parts: [
      from(0, half),
      from(half),
      from(0, half - 1) + letters[half]! + letters[half - 1]! + from(half + 1),
    ],
  };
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
  /** FIND-AND-NOTICE-1: a word may differ in one letter, or a text begins so, or
   * is just that. */
  how: 'holds' | 'exactly' | 'begins' | 'nearly' = 'holds',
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
  const inSegment = (needle: string): string =>
    `${keyColumn} ~ ${parameter(
      `${SEARCH_KEY_SEGMENT_START}(?:${readable
        .map((segment) => segment.tag)
        .join(
          '|',
        )})${SEARCH_KEY_TAG_END}[^${SEARCH_KEY_SEGMENT_START}]*${needle}`,
    )}::text`;
  const within = (needle: string): string => {
    const near = how === 'nearly' ? nearlyWord(needle) : null;
    // One slip leaves one half of a word whole, or changes the two letters
    // where the halves meet: a cheap look before the pattern.
    return near
      ? `((${near.parts.map(like).join(' OR ')}) AND ${inSegment(near.pattern)})`
      : `(${like(needle)} AND ${inSegment(needle)})`;
  };
  const short = Array.from(parsed.compact).length <= 2;
  const whole = how === 'exactly';
  if (short || how === 'begins' || whole) {
    // Short text: a segment-prefix match on the display and identifier segments.
    const lead =
      short && !whole
        ? readable.filter((segment) => segment.role !== 'text')
        : [];
    const tags = (lead.length > 0 ? lead : readable).map(
      (segment) => segment.tag,
    );
    return {
      sql: `(${tags
        .map(
          (tag) =>
            `${keyColumn} LIKE ('%' || ${parameter(
              escapeLikePattern(
                `${SEARCH_KEY_SEGMENT_START}${tag}${SEARCH_KEY_TAG_END}${parsed.compact}${whole ? SEARCH_KEY_SEGMENT_START : ''}`,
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

/**
 * The same for texts that stand in no key (a number of the company's own, a
 * type without a key): each row's folded text is read, without its separators.
 */
export function plainTextSql(
  expressions: readonly string[],
  text: string,
  how: 'exactly' | 'begins' | 'nearly',
  values: unknown[],
): string {
  const { compact, tokens } = parseSearchText(text);
  if (expressions.length === 0 || compact === '') return 'false';
  if (how !== 'nearly') {
    values.push(`^${compact}${how === 'exactly' ? '$' : ''}`);
    const pattern = `$${String(values.length)}::text`;
    return `(${expressions
      .map(
        (one) =>
          `regexp_replace(${one}, '[^[:alnum:]]+', '', 'g') ~ ${pattern}`,
      )
      .join(' OR ')})`;
  }
  if (!searchKeyServesText(text)) return 'false';
  const has = (word: string): string => {
    values.push(nearlyWord(word)?.pattern ?? word);
    const pattern = `$${String(values.length)}::text`;
    return `(${expressions
      .map(
        (one) =>
          `regexp_replace(${one}, '[^[:alnum:]]+', '', 'g') ~ ${pattern}`,
      )
      .join(' OR ')})`;
  };
  return tokens.length < 2
    ? has(compact)
    : `(${has(compact)} OR (${tokens.map(has).join(' AND ')}))`;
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
