/**
 * G16-LINKED-READS-S2: a stored derived value on a line reads a field of the
 * line's own header through the line table's parent relation (one hop), and
 * is re-derived on every live line when a header write changes that field.
 *
 * Operation catalog reader 109: a runtime below it cannot parse the `path`
 * term in a line's `derivedFields`, and would write a header without the
 * re-derive its `headerDependents` key names, leaving every line stale. A
 * release that declares a header read anywhere takes this rung.
 */
export const HEADER_READ_OPERATION_READER = 109;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readsHeader(term: unknown, depth = 0): boolean {
  if (!isRecord(term) || depth > 8) return false;
  if (term.kind === 'path') return true;
  return ['left', 'right', 'from', 'to', 'amount'].some((key) =>
    readsHeader(term[key], depth + 1),
  );
}

/** The package declares a stored derived value that reads its header. */
export function declaresHeaderReads(revision: unknown): boolean {
  if (!isRecord(revision) || !Array.isArray(revision.derivedDecimals))
    return false;
  return (revision.derivedDecimals as unknown[]).some(
    (declaration) =>
      isRecord(declaration) && readsHeader(declaration.expression),
  );
}

/**
 * G16-LINKED-READS-S2 fix round 2 (item 5): the field IDs of the stored
 * derived values that read their header. A header write re-derives them
 * outside their own record's operations.
 */
export function headerReadingFieldIds(revision: unknown): ReadonlySet<string> {
  if (!isRecord(revision) || !Array.isArray(revision.derivedDecimals))
    return new Set();
  return new Set(
    (revision.derivedDecimals as unknown[])
      .filter(
        (declaration) =>
          isRecord(declaration) && readsHeader(declaration.expression),
      )
      .map((declaration) =>
        String((declaration as { fieldId: unknown }).fieldId),
      ),
  );
}
