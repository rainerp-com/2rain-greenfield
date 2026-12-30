/**
 * TAX-BOXES-1: the tables of wear for tax a list may show. Whose law, which
 * class and which rate is data of the product module that owns the table; it
 * hands its rows in here, and every list and report reads them from here.
 */
export interface WearTableRow {
  readonly rowId: string;
  readonly law: string;
  readonly wearClass: string;
  readonly words: string;
  /** Percent, exact. */
  readonly rate: string;
  readonly acquiredFrom: string | null;
  readonly acquiredBefore: string | null;
  readonly usedFrom: string | null;
  readonly usedBefore: string | null;
  readonly firstYear: string;
  readonly leftOut: string;
  readonly version: string;
  readonly confirmed: string;
  readonly address: string | null;
  readonly lookedUp: string | null;
}

const tables = new Map<string, () => readonly WearTableRow[]>();

/** One table a module, by its own name; the module that is loaded registers. */
export function registerWearTable(
  table: string,
  rows: () => readonly WearTableRow[],
): void {
  if (tables.has(table))
    throw new Error(`The wear table ${table} is registered twice`);
  tables.set(table, rows);
}

/** Every row there is; an error where no module brought one, never an empty list. */
export function wearTableRows(): readonly WearTableRow[] {
  if (!tables.size) throw new Error('No module brought a wear table');
  return [...tables.keys()].sort().flatMap((table) => tables.get(table)!());
}
