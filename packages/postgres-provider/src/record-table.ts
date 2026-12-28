/**
 * BATCH-285: the table of any record type, by its storage entry, quoted. These
 * two stood in the engine that ships goods, and every general reader had to
 * name that engine to read a table.
 */
export const recordTable = (entity: {
  readonly physicalTableName: string;
}): string => `north_star_module.${quotedIdentifier(entity.physicalTableName)}`;

export function quotedIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return `"${value}"`;
}
