/**
 * LIST-SEARCH slice 1: the pinned search-key normaliser (`nsm_search_key_v1`),
 * the segment tags and the key expression. One module so the compiler (storage
 * target), the materializer (DDL, catalog pin) and the interpreter (predicate)
 * cannot disagree. Design: docs/design-notes/LIST-SEARCH.md §3.2-§3.4.
 *
 * Any change to what counts as the same text is `nsm_search_key_v2` and an
 * accounted rewrite, never an edit of v1.
 */
import { createHash } from 'node:crypto';

import { unicodeCaseFold } from './unicode-case-fold.js';

export const SEARCH_KEY_FUNCTION_NAME = 'nsm_search_key_v1';
export const SEARCH_KEY_SEGMENT_START = '\u001e';
export const SEARCH_KEY_TAG_END = '\u001f';
/** Per-field cut, in characters, before normalisation (design §3.2). */
export const SEARCH_KEY_FIELD_CHARACTER_CAP = 500;
/** Caps (design §2.1): own searched fields per record type. */
export const SEARCH_PROFILE_FIELD_CAP = 12;

/** Latin-1 Supplement and Latin Extended-A letters, after case fold, to base letters. */
const ACCENT_GROUPS: ReadonlyArray<readonly [string, string]> = [
  ['a', 'àáâãäåāăą'],
  ['c', 'çćĉċč'],
  ['d', 'ďđ'],
  ['e', 'èéêëēĕėęě'],
  ['g', 'ĝğġģ'],
  ['h', 'ĥħ'],
  ['i', 'ìíîïĩīĭįı'],
  ['j', 'ĵ'],
  ['k', 'ķ'],
  ['l', 'ĺļľŀł'],
  ['n', 'ñńņňŉ'],
  ['o', 'òóôõöøōŏő'],
  ['r', 'ŕŗř'],
  ['s', 'śŝşš'],
  ['t', 'ţťŧ'],
  ['u', 'ùúûüũūŭůűų'],
  ['w', 'ŵ'],
  ['y', 'ýÿŷ'],
  ['z', 'źżž'],
];
export const SEARCH_KEY_ACCENT_SOURCES = ACCENT_GROUPS.map(
  ([, sources]) => sources,
).join('');
export const SEARCH_KEY_ACCENT_TARGETS = ACCENT_GROUPS.map(([base, sources]) =>
  base.repeat(Array.from(sources).length),
).join('');

/** Removed code-point ranges, explicit so nothing depends on a collation or OS. */
const REMOVED_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0001, 0x002f],
  [0x003a, 0x0040],
  [0x005b, 0x0060],
  [0x007b, 0x00bf],
  [0x00d7, 0x00d7],
  [0x00f7, 0x00f7],
  [0x2000, 0x206f],
  [0x2e00, 0x2e7f],
  [0x3000, 0x303f],
  [0xe000, 0xf8ff],
  [0xfe10, 0xfe6f],
  [0xff00, 0xff0f],
  [0xff1a, 0xff20],
  [0xff3b, 0xff40],
  [0xff5b, 0xff65],
];
const hex4 = (codePoint: number): string =>
  `\\u${codePoint.toString(16).padStart(4, '0')}`;
const REMOVED_CLASS_BODY = REMOVED_RANGES.map(([from, to]) =>
  from === to ? hex4(from) : `${hex4(from)}-${hex4(to)}`,
).join('');
const removedRuns = new RegExp(`[${REMOVED_CLASS_BODY}]+`, 'gu');

function foldAccents(folded: string): string {
  const sources = Array.from(SEARCH_KEY_ACCENT_SOURCES);
  const targets = Array.from(SEARCH_KEY_ACCENT_TARGETS);
  return Array.from(folded, (character) => {
    const index = sources.indexOf(character);
    return index < 0 ? character : targets[index]!;
  }).join('');
}

/** The reference implementation of `nsm_search_key_v1` (parity-tested against SQL). */
export function normalizeSearchText(value: string): string {
  return foldAccents(unicodeCaseFold(value)).replace(removedRuns, '');
}

/** Letters and digits of every script, split where v1 removes characters. */
export function searchTokens(text: string): string[] {
  return foldAccents(unicodeCaseFold(text))
    .split(removedRuns)
    .filter((token) => token !== '');
}

export interface SearchTextQuery {
  /** The whole text normalised, with every separator removed. */
  readonly compact: string;
  /** Tokens of two or more characters. */
  readonly tokens: readonly string[];
}

/**
 * Tokens are the typed words (split on whitespace), each normalised, of two or
 * more characters. A word typed with dashes ("SO-000001") stays one token, so
 * an identifier is matched as a whole and never as two unrelated fragments.
 */
export function parseSearchText(text: string): SearchTextQuery {
  const words = text
    .split(/\s+/u)
    .map((word) => normalizeSearchText(word))
    .filter((word) => Array.from(word).length >= 2);
  return Object.freeze({
    compact: searchTokens(text).join(''),
    tokens: Object.freeze(words),
  });
}

function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** The pinned function body: an ASCII fast path with output identical to the slow path. */
export function searchKeyFunctionSource(
  foldSql: (valueExpression: string) => string,
): string {
  const accentSql = `translate(${foldSql('value')}, ${literal(SEARCH_KEY_ACCENT_SOURCES)}, ${literal(SEARCH_KEY_ACCENT_TARGETS)})`;
  return `
         SELECT CASE WHEN value ~ '^[\\u0001-\\u007f]*$'
                THEN regexp_replace(lower(value), '[^a-z0-9]', '', 'g')
                ELSE regexp_replace(${accentSql} COLLATE "C", ${literal(`[${REMOVED_CLASS_BODY}]`)}, '', 'g')
                END
       `;
}

export interface SearchKeySegmentLike {
  readonly sourceColumn: string;
  readonly tag: string;
}

/**
 * A segment's tag comes from its physical column name (a tenant-independent
 * hash), as two private-use code points so no query token can ever match it.
 */
export function searchKeySegmentTag(physicalColumnName: string): string {
  const digest = createHash('sha256')
    .update(`north-star/search-key-tag/v1/${physicalColumnName}`, 'utf8')
    .digest();
  const first = 0xe000 + (digest.readUInt16BE(0) % 0x1900);
  const second = 0xe000 + (digest.readUInt16BE(2) % 0x1900);
  return String.fromCodePoint(first, second);
}

/**
 * The generated expression: one marked segment per field, ordered by physical
 * column name, empty segments omitted (N2). `quote` quotes an identifier.
 */
export function searchKeyExpressionSql(
  segments: readonly SearchKeySegmentLike[],
  quote: (identifier: string) => string,
  schemaQualifiedFunction = `north_star_module.${SEARCH_KEY_FUNCTION_NAME}`,
): string {
  if (segments.length === 0) return `''::text`;
  const ordered = [...segments].sort((left, right) =>
    left.sourceColumn < right.sourceColumn
      ? -1
      : left.sourceColumn > right.sourceColumn
        ? 1
        : 0,
  );
  const terms = ordered.map(
    (segment) =>
      `coalesce(${literal(SEARCH_KEY_SEGMENT_START + segment.tag + SEARCH_KEY_TAG_END)} || nullif(${schemaQualifiedFunction}(left(${quote(segment.sourceColumn)}::text, ${String(SEARCH_KEY_FIELD_CHARACTER_CAP)})), ''), '')`,
  );
  return `${terms.join(' || ')} || ${literal(SEARCH_KEY_SEGMENT_START)}`;
}

export function escapeLikePattern(value: string): string {
  return value
    .replaceAll('!', '!!')
    .replaceAll('%', '!%')
    .replaceAll('_', '!_');
}

/*
 * LIST-SEARCH-TYPO slice T1: the vocabulary word rule (v1), its deletions and
 * the distance. `north_star_internal.search_words_v1` (migration) is the SQL
 * twin of `searchVocabularyWords`; parity is tested.
 */
export const SEARCH_VOCABULARY_WORD_MIN = 3;
export const SEARCH_VOCABULARY_WORD_MAX = 32;
/** Typed tokens shorter than this are never corrected (design §2.2). */
export const SEARCH_CORRECTION_TOKEN_MIN = 4;
export const SEARCH_CORRECTION_PER_TOKEN = 3;
export const SEARCH_CORRECTION_PER_SEARCH = 4;

/** The words of a value: split where v1 removes characters, 3-32 code points, no ASCII digit. */
export function searchVocabularyWords(value: string): string[] {
  const words = new Set<string>();
  for (const part of searchTokens(value)) {
    const length = Array.from(part).length;
    if (
      length >= SEARCH_VOCABULARY_WORD_MIN &&
      length <= SEARCH_VOCABULARY_WORD_MAX &&
      !/[0-9]/u.test(part)
    )
      words.add(part);
  }
  return [...words];
}

/** The word and its one-code-point deletions (`search_deletes_v1`). */
export function searchVocabularyDeletes(word: string): string[] {
  const points = Array.from(word);
  const deletes = new Set([word]);
  for (let index = 0; index < points.length; index += 1)
    deletes.add(
      [...points.slice(0, index), ...points.slice(index + 1)].join(''),
    );
  return [...deletes];
}

/** Optimal-string-alignment distance over code points (a swap is one edit). */
export function optimalStringAlignmentDistance(
  left: string,
  right: string,
): number {
  const a = Array.from(left);
  const b = Array.from(right);
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) =>
      i === 0 ? j : j === 0 ? i : 0,
    ),
  );
  for (let i = 1; i <= a.length; i += 1)
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        d[i - 1]![j]! + 1,
        d[i]![j - 1]! + 1,
        d[i - 1]![j - 1]! + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        best = Math.min(best, d[i - 2]![j - 2]! + 1);
      d[i]![j] = best;
    }
  return d[a.length]![b.length]!;
}

/** A typed token is a correction candidate: 4+ code points and no ASCII digit. */
export function correctableSearchToken(token: string): boolean {
  return (
    Array.from(token).length >= SEARCH_CORRECTION_TOKEN_MIN &&
    !/[0-9]/u.test(token)
  );
}

export interface SearchVocabularySegmentLike extends SearchKeySegmentLike {
  readonly canonicalFieldId: string;
  readonly role: 'display' | 'identifier' | 'text';
  readonly withheld?: true;
}

/** Name parts of a field id that mark a v1 vocabulary field (design §2.1). */
const VOCABULARY_NAME_PARTS = new Set([
  'name',
  'names',
  'firstname',
  'lastname',
  'surname',
  'forename',
  'recipient',
  'city',
  'town',
  'street',
  'address',
]);

/** The field's own name ends in a name, city or address part (`ship_to_city`, `address_line1`). */
function vocabularyFieldName(canonicalFieldId: string): boolean {
  const parts = (canonicalFieldId.split(/[:.]/u).at(-1) ?? '')
    .toLowerCase()
    .split('_');
  const last = parts.at(-1) ?? '';
  return (
    VOCABULARY_NAME_PARTS.has(last) ||
    (/^line[0-9]*$/u.test(last) && parts.at(-2) === 'address')
  );
}

/**
 * The v1 vocabulary segments of a key: the display field, and the fields whose
 * name says they hold a name, a city or an address line. Notes, descriptions
 * and other free text (unless the display field), withheld segments and
 * codes are not words to correct.
 */
export function searchVocabularySegments<T extends SearchVocabularySegmentLike>(
  segments: readonly T[],
): T[] {
  return segments
    .filter(
      (segment) =>
        segment.withheld !== true &&
        (segment.role === 'display' ||
          vocabularyFieldName(segment.canonicalFieldId)),
    )
    .sort((left, right) =>
      left.sourceColumn < right.sourceColumn
        ? -1
        : left.sourceColumn > right.sourceColumn
          ? 1
          : 0,
    );
}
