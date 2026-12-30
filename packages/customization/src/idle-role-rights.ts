import {
  hasSharedName,
  isListChoice,
  pressOfOperation,
  pressTickOf,
  sharedRecordPermissionId,
  choiceOfRecordMark,
  type RoleChoice,
} from '@north-star/canonical-model';

/**
 * ROLE-SHARED-1: a role is held in one company. A right on a record every
 * company shares, or on the company itself, names no company, so it is refused
 * to such a role, however it is ticked. The role form says so for each of them.
 *
 * Read from the release alone: what a right opens belongs to a company when the
 * read behind it asks for one.
 */
type Row = Record<string, unknown>;
const rows = (definition: unknown, key: string): readonly Row[] => {
  const list = (definition as Row | null | undefined)?.[key];
  return Array.isArray(list)
    ? (list as Row[]).filter((row) => row.lifecycle !== 'retired')
    : [];
};
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId ?? '');

export function idleRoleRights(
  definition: unknown,
  role: {
    readonly permissionIds: readonly string[];
    readonly sharedNames?: boolean | undefined;
    readonly choices?: readonly RoleChoice[] | undefined;
  },
): readonly string[] {
  const queries = rows(definition, 'queries');
  const byId = new Map(queries.map((query) => [String(query.queryId), query]));
  const choices = role.choices ?? [];
  const uses = new Map<string, boolean[]>();
  const use = (permissionId: string, works: boolean) =>
    uses.set(permissionId, [...(uses.get(permissionId) ?? []), works]);
  for (const query of queries) {
    const entityId = target(query.sourceEntity);
    const tick = choiceOfRecordMark(sharedRecordPermissionId(entityId) ?? '');
    use(
      target(query.permission),
      Boolean(query.legalEntityScope) ||
        // The list of companies shows a role its own.
        String(query.queryId).endsWith(':query.legal_entity_list') ||
        (role.sharedNames === true && hasSharedName(entityId)) ||
        choices.includes('appShared') ||
        (tick !== null && isListChoice(tick) && choices.includes(tick)),
    );
  }
  for (const operation of rows(definition, 'operations')) {
    // What a press changed is read back in its company, or in none.
    const readBack = byId.get(target(operation.readBack));
    const tick = pressTickOf(pressOfOperation(operation));
    use(
      target(operation.permission),
      readBack === undefined ||
        Boolean(readBack.legalEntityScope) ||
        // The press works by the tick; the right beside it adds nothing, but
        // to say that it does nothing would mislead.
        (tick !== null && choices.includes(tick)),
    );
  }
  return role.permissionIds.filter((id) => {
    const found = uses.get(id);
    return found !== undefined && !found.includes(true);
  });
}
