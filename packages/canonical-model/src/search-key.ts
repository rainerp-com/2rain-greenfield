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
