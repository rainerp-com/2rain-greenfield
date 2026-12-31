/**
 * FILE-SEARCH-1: whether a piece of a file says what somebody asked for, and
 * the words around it.
 *
 * The text is taken apart where the search key of every list takes signs away
 * (`searchTokens`). A code is found however it is parted ("E47", "E-47",
 * "E 47"), but only from the beginning of a part to the end of one: "E47" is
 * not in "E470", and not in "the 47".
 */
import {
  normalizeSearchText,
  parseSearchText,
} from '../../canonical-model/src/search-key.js';
import type {
  FileTextPiece,
  FileTextPlace,
} from '@north-star/runtime/file-text';

export interface FileTextHit {
  readonly place: FileTextPlace;
  readonly sure: boolean;
  /** One line of the file's words; the found ones are `around.slice(from, to)`. */
  readonly around: string;
  readonly from: number;
  readonly to: number;
}

interface Part {
  readonly key: string;
  readonly from: number;
  readonly to: number;
}

/** Characters shown before and after what was found. */
const BESIDE = 90;

export function textParts(text: string): Part[] {
  const parts: Part[] = [];
  let key = '';
  let from = 0;
  let at = 0;
  for (const sign of text) {
    const folded = /[a-z0-9]/u.test(sign) ? sign : normalizeSearchText(sign);
    if (folded === '') {
      if (key !== '') parts.push({ key, from, to: at });
      key = '';
    } else {
      if (key === '') from = at;
      key += folded;
    }
    at += sign.length;
  }
  if (key !== '') parts.push({ key, from, to: at });
  return parts;
}

/** The longest word or code that is kept, and the most parts one is joined of. */
const LONGEST_WORD = 60;
const JOINED = 8;
/** Parts with spaces between them that are kept as one code ("AB 12 34"). */
const JOINED_APART = 3;

/**
 * What a search compares a piece by: every part, every code as written without
 * its signs ("AB-1234/5" is also "ab1234", "12345" and "ab12345"), and codes
 * written with spaces or cut at the end of a line.
 */
export function textWords(text: string): string[] {
  const parts = textParts(text);
  const words = new Set<string>();
  for (let i = 0; i < parts.length; i++) {
    let joined = '';
    let apart = 1;
    for (let j = i; j < parts.length && j < i + JOINED; j++) {
      const part = parts[j]!;
      if (j > i) {
        const between = text.slice(parts[j - 1]!.to, part.from);
        // "hydrau-" at the end of a line goes on in the next one.
        if (/\s/u.test(between) && !/^\p{Pd}\s*\n\s*$/u.test(between)) {
          apart += 1;
          if (apart > JOINED_APART || !/\p{N}/u.test(joined + part.key)) break;
        }
      }
      joined += part.key;
      if (joined.length > LONGEST_WORD) break;
      words.add(joined);
    }
  }
  return [...words];
}

/** What was typed, as `platform.file_text_find` asks it; null: too short. */
export function askedWords(
  asked: string,
): { readonly phrase: string; readonly every: readonly string[] } | null {
  const { compact, tokens } = parseSearchText(asked);
  if (compact.length < 2) return null;
  return {
    phrase: compact,
    every:
      tokens.length > 1 || tokens[0] === compact
        ? tokens.map((word) => (mayGoOn(word) ? `${word}*` : word))
        : [],
  };
}

/** Of "error code E47" the code alone, where no page has all the words. */
export function codesOnly(asked: string): string | null {
  const words = asked.split(/\s+/u).filter(Boolean);
  const codes = words.filter(
    (word) => /\p{N}/u.test(word) && parseSearchText(word).compact.length >= 2,
  );
  return codes.length && codes.length < words.length ? codes.join(' ') : null;
}

/** A plain word may go on ("leak" finds "leaks"); one with a digit may not. */
const mayGoOn = (word: string) => word.length >= 3 && !/\p{N}/u.test(word);

/** The first place where `wanted` stands, from the start of a part to an end. */
function placeOf(
  parts: readonly Part[],
  wanted: string,
): { from: number; to: number } | null {
  const open = mayGoOn(wanted);
  for (let i = 0; i < parts.length; i++) {
    let rest = wanted;
    for (let j = i; j < parts.length; j++) {
      const { key, to } = parts[j]!;
      if (key === rest || (open && key.startsWith(rest)))
        return { from: parts[i]!.from, to };
      if (!rest.startsWith(key)) break;
      rest = rest.slice(key.length);
    }
  }
  return null;
}

/** Null unless every asked word stands in this piece. */
export function findInPiece(
  piece: FileTextPiece,
  asked: string,
): FileTextHit | null {
  const query = parseSearchText(asked);
  if (query.compact.length < 2) return null;
  const parts = textParts(piece.text);
  let place = placeOf(parts, query.compact);
  if (!place) {
    const words = query.tokens.map((word) => ({
      word,
      place: placeOf(parts, word),
    }));
    if (words.length < 2 || words.some((one) => one.place === null))
      return null;
    // Shown is the word that says most: one with a digit, else the longest.
    const weight = (word: string) =>
      word.length + (/\p{N}/u.test(word) ? 1000 : 0);
    place = words.reduce((a, b) =>
      weight(b.word) > weight(a.word) ? b : a,
    ).place!;
  }
  return {
    place: placeAt(piece, place.from),
    sure: piece.sure,
    ...shown(piece.text, place),
  };
}

/** A sheet or text file counts its lines: the hit's own, not the piece's. */
function placeAt({ place, text }: FileTextPiece, at: number): FileTextPlace {
  if (place.line === null) return place;
  return {
    ...place,
    line: place.line + text.slice(0, at).split('\n').length - 1,
  };
}

function shown(text: string, { from, to }: { from: number; to: number }) {
  // Whole words at both ends, on one line.
  let start = Math.max(0, from - BESIDE);
  if (start > 0) {
    const space = text.slice(start, from).search(/\s/u);
    start = space < 0 ? from : start + space;
  }
  let end = Math.min(text.length, to + BESIDE);
  if (end < text.length) {
    const beside = text.slice(to, end);
    const space = beside.search(/\s\S*$/u);
    end = space < 0 ? to : to + space;
  }
  const line = (words: string) => words.replace(/\s+/gu, ' ');
  const before = `${start > 0 ? '… ' : ''}${line(text.slice(start, from)).trimStart()}`;
  const found = line(text.slice(from, to));
  const after = `${line(text.slice(to, end)).trimEnd()}${end < text.length ? ' …' : ''}`;
  return {
    around: `${before}${found}${after}`,
    from: before.length,
    to: before.length + found.length,
  };
}
