import { budgetRowsTaken } from './company-budget.js';
import type { FileImportDesign } from './file-import.js';

/**
 * IMPORT-BOOKS-1: what an engine says of the rows of a record type it reads,
 * where no step follows on them. It stands beside the step catalogue: an engine
 * whose act runs on each new record says the same on that act (`RowStep`). A
 * block that takes rows asks here and knows no engine; an engine that comes
 * later adds its line below, and every such block has it at once.
 */
export interface RowsTaken {
  readonly entityId: string;
  /** Its rows are read as figures: two for one place would be read as none, so
   * a page says what makes two rows the same. */
  readonly readAsFigures?: true;
  /** A page for its rows to start from, which a company then changes. */
  readonly starts?: () => FileImportDesign | null;
}

const ENGINES: readonly ((def: unknown) => readonly RowsTaken[])[] = [
  budgetRowsTaken,
];

/** Read once for a design, by the type. What two engines say of one type holds
 * together: figures if either reads them so, the page of the first that has one. */
export const rowsTakenOf = (
  def: unknown,
  engines = ENGINES,
): ReadonlyMap<string, RowsTaken> => {
  const taken = new Map<string, RowsTaken>();
  for (const one of engines.flatMap((says) => says(def))) {
    const first = taken.get(one.entityId);
    const starts = [first?.starts, one.starts].flatMap((of) => of ?? []);
    taken.set(one.entityId, {
      ...first,
      ...one,
      ...(starts.length && {
        starts: () =>
          starts.reduce<FileImportDesign | null>(
            (page, of) => page ?? of(),
            null,
          ),
      }),
    });
  }
  return taken;
};
