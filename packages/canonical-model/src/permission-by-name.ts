/**
 * LABOUR-COST-1 part 1: a permission can be declared "given by name only"
 * (`byNameOnly: true` on its permissionDefinition). Such a permission is never
 * part of an "all" selection, the shipped Admin included; the owner seat (which
 * names every permission) holds it, and a role holds it only when it names it.
 * Absent means unchanged, so existing releases keep their bytes.
 *
 * This set is the one TypeScript reading of the mark. The SQL resolver reads
 * the same attribute (`north_star_internal.permission_by_name_only`, migration
 * 0216, taken into `staff_selected_grants`' explicit set). Every TypeScript
 * mirror of "all" (capability-engine-grants `explicitOnlyPermissions`, the
 * role guide, the local demo, line-totals' header read check) calls this.
 */
type Json = unknown;

/**
 * A runtime below this rung would let "all" give a marked permission, so a
 * release declaring one is refused below it.
 */
export const PERMISSION_BY_NAME_OPERATION_READER = 141;

const rows = (value: Json, key: string): readonly Record<string, Json>[] => {
  if (typeof value !== 'object' || value === null) return [];
  const list = (value as Record<string, Json>)[key];
  return Array.isArray(list)
    ? (list.filter((row) => typeof row === 'object' && row !== null) as Record<
        string,
        Json
      >[])
    : [];
};

/** The IDs of every permission declared given by name only, whatever its lifecycle. */
export function byNameOnlyPermissions(definition: Json): ReadonlySet<string> {
  return new Set(
    rows(definition, 'permissions')
      .filter(
        (p) => p.byNameOnly === true && typeof p.permissionId === 'string',
      )
      .map((p) => p.permissionId as string),
  );
}

/** True when any permission of the package is given by name only. */
export function declaresPermissionByName(definition: Json): boolean {
  return byNameOnlyPermissions(definition).size > 0;
}

/**
 * Whether a role selection holds a permission: a listed selection holds what
 * it names; "all" holds every permission except those given by name only.
 */
export function selectionHolds(
  selection: 'all' | readonly string[],
  permissionId: string,
  byName: ReadonlySet<string>,
): boolean {
  return selection === 'all'
    ? !byName.has(permissionId)
    : selection.includes(permissionId);
}
