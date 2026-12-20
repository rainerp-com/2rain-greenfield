import { pinnedSubterms } from './derived-calculation.js';

/**
 * G16-LINKED-READS-S2: a stored derived value on a line reads a field of the
 * line's own header through the line table's parent relation (one hop), and
 * is re-derived on every live line when a header write changes that field.
 *
 * Operation catalog reader 114: a runtime below it cannot parse the `path`
 * term in a line's `derivedFields`, and would write a header without the
 * re-derive its `headerDependents` key names, leaving every line stale. A
 * release that declares a header read anywhere takes this rung.
 */
export const HEADER_READ_OPERATION_READER = 114;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function readsHeader(term: unknown, depth = 0): boolean {
  if (!isRecord(term) || depth > 16) return false;
  if (term.kind === 'path') return true;
  return pinnedSubterms(term).some((sub) => readsHeader(sub, depth + 1));
}

/**
 * UNIVERSAL-CALCULATIONS-2 (a): operation catalog reader 135. A runtime below
 * it reads a `path` only through a line's parent link and refuses a formula
 * that reads a record it links to. (Renumber at integration if taken.)
 */
export const LINK_READ_OPERATION_READER = 135;

function pathRelations(term: unknown, out: Set<string>, depth = 0): void {
  if (!isRecord(term) || depth > 16) return;
  if (term.kind === 'path' && Array.isArray(term.relationIds))
    for (const id of term.relationIds) if (typeof id === 'string') out.add(id);
  for (const sub of pinnedSubterms(term)) pathRelations(sub, out, depth + 1);
}

/** The package declares a stored derived value that reads a linked record. */
export function declaresLinkReads(revision: unknown): boolean {
  if (
    !isRecord(revision) ||
    !Array.isArray(revision.derivedDecimals) ||
    !Array.isArray(revision.relations)
  )
    return false;
  const read = new Set<string>();
  for (const declaration of revision.derivedDecimals as unknown[])
    if (isRecord(declaration)) pathRelations(declaration.expression, read);
  return (revision.relations as unknown[]).some(
    (relation) =>
      isRecord(relation) &&
      relation.ownership === 'reference' &&
      typeof relation.relationId === 'string' &&
      read.has(relation.relationId),
  );
}

/**
 * UNIVERSAL-CALCULATIONS-2 ruling 3: the package declares a stored derived
 * value that reads a total of its record's lines. Rung 128 covers it too: a
 * runtime below it refuses the derived field's `totals` key (strict parse)
 * and would not refresh the stored value on a line write.
 */
export function declaresStoredTotalReads(revision: unknown): boolean {
  if (
    !isRecord(revision) ||
    !Array.isArray(revision.derivedDecimals) ||
    !Array.isArray(revision.rollups)
  )
    return false;
  const read = new Set<string>();
  for (const declaration of revision.derivedDecimals as unknown[])
    if (isRecord(declaration)) fieldReads(declaration.expression, read);
  return (revision.rollups as unknown[]).some(
    (rollup) =>
      isRecord(rollup) &&
      typeof rollup.fieldId === 'string' &&
      read.has(rollup.fieldId),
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

function fieldReads(term: unknown, out: Set<string>, depth = 0): void {
  if (!isRecord(term) || depth > 16) return;
  if (term.kind === 'field' && typeof term.fieldId === 'string')
    out.add(term.fieldId);
  for (const sub of pinnedSubterms(term)) fieldReads(sub, out, depth + 1);
}

/**
 * G16-LINKED-READS-S2 fix round 2 (item 5): the field IDs of the stored
 * derived values that read their header. A header write re-derives them
 * outside their own record's operations. Fix round 3 (item 1): through any
 * chain of other stored values of the row too, since a re-derived value
 * re-derives the values computed from it.
 */
export function headerReadingFieldIds(revision: unknown): ReadonlySet<string> {
  if (!isRecord(revision) || !Array.isArray(revision.derivedDecimals))
    return new Set();
  const declarations = (revision.derivedDecimals as unknown[])
    .filter(isRecord)
    .map((declaration) => {
      const reads = new Set<string>();
      fieldReads(declaration.expression, reads);
      return {
        fieldId: String(declaration.fieldId),
        direct: readsHeader(declaration.expression),
        reads,
      };
    });
  const closure = new Set(
    declarations.filter((d) => d.direct).map((d) => d.fieldId),
  );
  for (let grew = true; grew;) {
    grew = false;
    for (const declaration of declarations)
      if (
        !closure.has(declaration.fieldId) &&
        [...declaration.reads].some((id) => closure.has(id))
      ) {
        closure.add(declaration.fieldId);
        grew = true;
      }
  }
  return closure;
}
