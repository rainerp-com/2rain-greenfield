/**
 * BOOKS-PROOF-1: a value whose old state no list of changes shows is not kept
 * in the open by the proof of the assistant either.
 */
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import type { PinnedCatalog } from './catalog.js';

export const NOT_KEPT = 'Not kept';
type Undoing = Pick<PinnedCatalog, 'reversibility'>;
const known = new WeakMap<Undoing, ReadonlySet<string>>();

function black(catalog: Undoing): ReadonlySet<string> {
  const found =
    known.get(catalog) ??
    new Set(
      [...catalog.reversibility.values()].flatMap(({ fields = [] }) =>
        fields.flatMap(({ fieldId, because }) =>
          because.includes('oldValueRedacted') ? [fieldId] : [],
        ),
      ),
    );
  known.set(catalog, found);
  return found;
}

/** The same, with every value of such a field left out, however deep it is. */
export function blackedOut(
  value: ImmutableJsonValue,
  catalog: Undoing,
): ImmutableJsonValue {
  const fields = black(catalog);
  const walk = (one: ImmutableJsonValue): ImmutableJsonValue =>
    typeof one !== 'object' || one === null
      ? one
      : Array.isArray(one)
        ? one.map(walk)
        : Object.fromEntries(
            Object.entries(one).map(([key, inner]) => [
              key,
              fields.has(key) ? NOT_KEPT : walk(inner),
            ]),
          );
  return fields.size ? walk(value) : value;
}
