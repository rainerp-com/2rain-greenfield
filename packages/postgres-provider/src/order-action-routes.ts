/** Resolve a complete action set once per binding. The request supplies only
 * the released operation and read-back IDs, never the mapping or the action. */
export function bindOrderActions<Action extends string, Role extends string>(
  namespace: string,
  roles: Readonly<Record<Action, Role>>,
  operations: Readonly<Record<NoInfer<Action>, string>>,
  targets: Readonly<Record<NoInfer<Role>, { readonly entityId: string }>>,
) {
  if (!namespace || namespace.includes(':')) return null;
  const actions = Object.keys(roles) as Action[];
  if (actions.length === 0 || Object.keys(operations).length !== actions.length)
    return null;
  const routes = new Map<
    string,
    Readonly<{
      action: Action;
      role: Role;
      entityId: string;
      operationId: string;
    }>
  >();
  const entities = new Set<string>();
  for (const role of new Set(actions.map((action) => roles[action]))) {
    const id = targets[role]?.entityId;
    if (!belongsTo(id, namespace + ':entity.') || entities.has(id)) return null;
    entities.add(id);
  }
  for (const action of actions) {
    const operationId = operations[action];
    if (
      !belongsTo(operationId, namespace + ':operation.') ||
      routes.has(operationId)
    )
      return null;
    const role = roles[action];
    routes.set(
      operationId,
      Object.freeze({
        action,
        role,
        entityId: targets[role].entityId,
        operationId,
      }),
    );
  }
  return (operationId: string, sourceEntityId: string) => {
    const route = routes.get(operationId);
    return route && route.entityId === sourceEntityId ? route : null;
  };
}

function belongsTo(id: string | undefined, prefix: string): id is string {
  return (
    typeof id === 'string' &&
    id.startsWith(prefix) &&
    id.length > prefix.length &&
    !id.includes(':', prefix.length)
  );
}
