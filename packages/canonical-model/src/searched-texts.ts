/**
 * OTHER-NAMES-1: a record type keeps the first few of its texts ready for a
 * search (`SEARCH_PROFILE_FIELD_CAP`). A text beyond those is found all the
 * same: the search reads it record by record, and that takes longer the more
 * records there are. So nothing is ever left out of a search without a word;
 * what is said is what it costs.
 */
import { active, rows, target } from './record-fact.js';
import { SEARCH_PROFILE_FIELD_CAP } from './search-key.js';

const KINDS: ReadonlySet<unknown> = new Set([
  'textFieldType',
  'integerFieldType',
]);

/** Of each type that has more texts than are kept ready: how many it has. */
export function typesPastReadyTexts(
  def: unknown,
): ReadonlyMap<string, { readonly label: string; readonly texts: number }> {
  const count = new Map<string, number>();
  for (const field of rows(def, 'fields'))
    if (
      active(field) &&
      KINDS.has((field.fieldType as { kind?: unknown } | undefined)?.kind)
    ) {
      const type = target(field.entity);
      count.set(type, (count.get(type) ?? 0) + 1);
    }
  return new Map(
    rows(def, 'entities').flatMap((entity) => {
      const texts = count.get(String(entity.entityId)) ?? 0;
      return active(entity) && texts > SEARCH_PROFILE_FIELD_CAP
        ? [
            [
              String(entity.entityId),
              { label: String(entity.label), texts },
            ] as const,
          ]
        : [];
    }),
  );
}

/** What a person reads who adds a text beyond those that are kept ready. */
export function pastReadyTextsSentences(from: unknown, to: unknown): string[] {
  const before = typesPastReadyTexts(from);
  return [...typesPastReadyTexts(to)]
    .filter(([type, { texts }]) => texts > (before.get(type)?.texts ?? 0))
    .map(
      ([, { label, texts }]) =>
        `“${label}” now has ${String(texts)} texts and whole numbers. ${String(SEARCH_PROFILE_FIELD_CAP)} of them are kept ready for a search, its name and its codes first. A search finds the others too, but it reads them record by record: with very many records that takes longer. Leave out what nobody looks for.`,
    );
}
