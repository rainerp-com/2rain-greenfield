/**
 * ROLLBACK-DRIFT-2: the lines a record type was given first. They are
 * `<type>_lines`, except when other lines had that ID before and were taken
 * away: then the change stored a name of their own (`addLineTable.key`). So
 * nobody makes the ID of a type's lines from the type; it is asked here.
 */
type Row = {
  readonly entityId?: unknown;
  readonly orderKey?: unknown;
  readonly lifecycle?: unknown;
  readonly ownership?: unknown;
  readonly sourceEntity?: unknown;
  readonly targetEntity?: unknown;
};
const rows = (model: unknown, key: string): readonly Row[] => {
  const value = (model as Record<string, unknown> | null)?.[key];
  return Array.isArray(value)
    ? (value as Row[]).filter((row) => row.lifecycle !== 'retired')
    : [];
};
const target = (value: unknown) =>
  (value as { readonly targetId?: unknown } | undefined)?.targetId;

/** `<type>_lines` when the type has none, or has those. */
export function mainLinesOf(model: unknown, headerEntityId: string): string {
  const usual = `${headerEntityId}_lines`;
  const own = new Set(
    rows(model, 'relations')
      .filter(
        (relation) =>
          relation.ownership === 'parentScopedChild' &&
          target(relation.targetEntity) === headerEntityId,
      )
      .map((relation) => target(relation.sourceEntity)),
  );
  if (own.size === 0 || own.has(usual)) return usual;
  // A line table is put after what its module has: the first has the least.
  const [first] = rows(model, 'entities')
    .filter((entity) => own.has(entity.entityId))
    .toSorted((a, b) => Number(a.orderKey) - Number(b.orderKey));
  return first ? String(first.entityId) : usual;
}
