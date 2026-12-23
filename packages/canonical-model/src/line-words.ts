import type {
  DocumentGenerationDeclaration,
  DocumentGenerationLineWords,
} from './document-generation-schema.js';

/**
 * INVOICE-WORDS-1: which fields of a drafted document line are only WORDS,
 * and the words a billing button writes there.
 *
 * A field is words when the release reads it nowhere but to show it, to type
 * it or to write words into it. That is decided from the pinned release, never
 * from a list of names: every place a field ID stands in the release is looked
 * at, and one place that is not on the short list below makes the field part
 * of the claim (an amount's formula, a check, a tax code, a posting role, a
 * currency, a filter of a total, a value another button copies on). A reader
 * a later packet adds is unknown here, so it too makes the field part of the
 * claim until it is listed.
 */
export interface ReleasePayloads {
  readonly operation: unknown;
  readonly query: unknown;
  readonly surface: unknown;
  readonly formulaRule?: unknown;
}

/** Where a field ID may stand in a payload and the field still be words. */
const SHOWN_OR_TYPED: Readonly<Record<keyof ReleasePayloads, RegExp>> = {
  // What a person may type; and, in every payload, what a customer's link
  // shows the customer.
  operation:
    /^(?:operations\.inputContract\.(?:fields\.fieldId|writableFieldIds)|customerLinks\.purpose\.disclosedFieldIds)$/u,
  // What a page reads, and finding a record by the text on it.
  query:
    /^(?:queries\.(?:selections|resolveMatchKeys)\.fieldId|customerLinks\.purpose\.disclosedFieldIds)$/u,
  // The pages themselves, and the buttons and rate plans that write words
  // into it or take their own words from it.
  surface:
    /^(?:surfaces\..+|customerLinks\.purpose\.disclosedFieldIds|billingPlans\.bindings\.drafts\.wordsFieldId|documentGenerations\.target\.lines\.(?:copy\.to|map\.to|describeFieldId)|documentGenerations\.target\.(?:lines|sources)\.words\.(?:toFieldId|ownFieldId|link\.nameFieldId|link\.codeFieldId)|documentGenerations\.target\.sources\.copy\.to)$/u,
  // A check reads it: never words.
  formulaRule: /^$/u,
};

const FIELD_ID = /[a-z][a-z0-9.]*:field\.[a-z0-9_]+(?:[.-][a-z0-9_]+)*/gu;

/** Every field ID that stands in `payload` where words may not. */
function readElsewhere(
  payload: unknown,
  allowed: RegExp,
  candidates: ReadonlySet<string>,
  found: Set<string>,
): void {
  const hit = (text: string, path: string) => {
    if (allowed.test(path)) return;
    // Alone, or inside a longer text (a formula, a key).
    if (text.includes(':field.'))
      for (const [id] of text.matchAll(FIELD_ID))
        if (candidates.has(id)) found.add(id);
  };
  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'string') hit(value, path);
    else if (Array.isArray(value)) for (const one of value) walk(one, path);
    else if (value && typeof value === 'object') {
      const row = value as Record<string, unknown>;
      // Text shown on several lines is still text; any other declared meaning
      // (a currency code, a time zone) is not.
      if (path === 'logicalFieldBindings' && row.logicalType === 'longText')
        return;
      for (const [key, one] of Object.entries(row)) {
        if (key.includes(':field.')) hit(key, `${path}.{}`);
        walk(one, path ? `${path}.${key}` : key);
      }
    }
  };
  walk(payload, '');
}

/** The words among `textFieldIds` (the text fields of one line type). */
export function wordFieldIds(
  release: ReleasePayloads,
  textFieldIds: Iterable<string>,
): ReadonlySet<string> {
  const candidates = new Set(textFieldIds);
  const read = new Set<string>();
  for (const [family, allowed] of Object.entries(SHOWN_OR_TYPED))
    readElsewhere(
      release[family as keyof ReleasePayloads],
      allowed,
      candidates,
      read,
    );
  return new Set([...candidates].filter((id) => !read.has(id)));
}

/** The longest words one line carries, whatever its field could hold. */
export const LINE_WORDS_MAXIMUM = 400;

/** A long text is cut at a word with "...", never refused. */
export function cutAtWord(text: string, maximum: number): string {
  const points = [...text];
  // The database and the write path both count characters, not UTF-16 units.
  if (points.length <= maximum) return text;
  if (maximum <= 3) return points.slice(0, maximum).join('');
  const room = points.slice(0, maximum - 3);
  const next = points[maximum - 3]!;
  let end = room.length;
  if (!/\s/u.test(next)) {
    while (end > 0 && !/\s/u.test(room[end - 1]!)) end -= 1;
    // One word longer than the room is cut inside it.
    if (end < room.length / 2) end = room.length;
  }
  return `${room.slice(0, end).join('').trimEnd()}...`;
}

const oneLine = (text: string | null | undefined): string =>
  (text ?? '').replace(/\s+/gu, ' ').trim();

/**
 * What a drafted line says: the billed line's own words when it has any, else
 * the name of the record it links to with its code. Null when there is
 * nothing to say (the line is billed all the same).
 */
export function lineWords(
  said: {
    readonly own?: string | null | undefined;
    readonly name?: string | null | undefined;
    readonly code?: string | null | undefined;
  },
  maximum: number,
): string | null {
  const own = oneLine(said.own);
  const name = oneLine(said.name);
  const code = oneLine(said.code);
  const text =
    own || (name && code && name !== code ? `${name} (${code})` : name || code);
  return text ? cutAtWord(text, Math.min(maximum, LINE_WORDS_MAXIMUM)) : null;
}

/** Whether a button writes words of its own choosing (its own reader rung). */
export const declaresLineWords = (
  generation: Pick<DocumentGenerationDeclaration, 'target'>,
): boolean => {
  const { target } = generation;
  if (target.kind === 'collect')
    return target.sources.some((source) => source.words !== undefined);
  return (
    target.kind === 'bill' &&
    target.lines.kind === 'relation' &&
    target.lines.words !== undefined
  );
};

/** The fields a words choice reads, on the billed row and on the linked one. */
export const wordsReads = (words: DocumentGenerationLineWords) => ({
  own: words.ownFieldId,
  link: words.link?.relationId,
  linked: [words.link?.nameFieldId, words.link?.codeFieldId].filter(
    (id): id is string => id !== undefined,
  ),
});
