/**
 * LINES-FOLLOW-1: a role that changes only the lines it made itself
 * (`operationRoleNarrowings[].own`). It is said once, on the action that edits
 * the lines of a table, and holds for every action that touches a line that is
 * there: change, remove, restore, choose its item, put it elsewhere, and the
 * line's own moves. Adding a line stays as it was. It gives no right; the write
 * itself asks, in the company of the record, whether every role that gives this
 * person the action is held to its own lines, and then who made the line.
 */
type Row = Readonly<Record<string, unknown>>;
const record = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown, key: string): readonly Row[] =>
  record(value) && Array.isArray(value[key])
    ? (value[key] as unknown[]).filter(record)
    : [];
const target = (value: unknown) =>
  record(value) ? String(value.targetId) : undefined;

const effectOf = (operation: Row) =>
  record(operation.effect) ? operation.effect : {};

/** The table of lines an action edits, or null for any other action. */
export function linesEditedBy(
  definition: unknown,
  operationId: string,
): string | null {
  const operation = rows(definition, 'operations').find(
    (o) => o.operationId === operationId,
  );
  const effect = operation && effectOf(operation);
  const entityId = effect && target(effect.entity);
  return effect?.kind === 'updateRecordEffect' &&
    entityId !== undefined &&
    rows(definition, 'relations').some(
      (r) =>
        r.lifecycle !== 'retired' &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId,
    )
    ? entityId
    : null;
}

export const hasOwnLines = (definition: unknown): boolean =>
  rows(definition, 'operationRoleNarrowings').some((one) => one.own === true);

/** By action: the roles held to the lines they made. Worked out from the one
 * declaration, so no action of a table can be left out. */
export function ownLineRoles(
  definition: unknown,
): ReadonlyMap<string, readonly string[]> {
  const byTable = new Map<string, string[]>();
  for (const one of rows(definition, 'operationRoleNarrowings')) {
    const table =
      one.own === true && linesEditedBy(definition, String(one.operationId));
    if (table)
      byTable.set(table, [...(byTable.get(table) ?? []), String(one.roleKey)]);
  }
  return new Map(
    byTable.size === 0
      ? []
      : rows(definition, 'operations').flatMap((operation) => {
          const effect = effectOf(operation);
          const roles = byTable.get(target(effect.entity) ?? '');
          return roles && effect.kind !== 'createRecordEffect'
            ? [[String(operation.operationId), roles] as const]
            : [];
        }),
  );
}
