/**
 * BATCH-285: the table of any record type, by its storage entry, quoted. These
 * two stood in the engine that ships goods, and every general reader had to
 * name that engine to read a table.
 */
export const recordTable = (entity: {
  readonly physicalTableName: string;
}): string => `north_star_module.${quotedIdentifier(entity.physicalTableName)}`;

interface Stored {
  readonly entityId: string;
  readonly columns: readonly {
    readonly canonicalFieldId?: string | null;
    readonly physicalName: string;
  }[];
}
/** What a record type is called in its own ID, behind the namespace. */
export const ownName = (entityId: string): string =>
  entityId.slice(entityId.indexOf(':entity.') + ':entity.'.length);
/**
 * BATCH-291: the column of a record type by what the type itself calls it
 * (`tracking_number`), so that whoever reads one spells no type's name; null
 * where this release does not have it.
 */
export const ownColumn = (entity: Stored, name: string): string | null => {
  const [namespace] = entity.entityId.split(':');
  const id = `${namespace!}:field.${ownName(entity.entityId)}_${name}`;
  return (
    entity.columns.find((one) => one.canonicalFieldId === id)?.physicalName ??
    null
  );
};
/** The same of one that every release has. */
export function columnOf(entity: Stored, name: string): string {
  const found = ownColumn(entity, name);
  if (found === null)
    throw new Error(`${entity.entityId} has no column ${name}`);
  return found;
}

export function quotedIdentifier(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return `"${value}"`;
}
