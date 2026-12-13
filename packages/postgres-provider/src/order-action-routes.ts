/** Resolve a complete action set once per binding. The request supplies only
 * the released operation and read-back IDs, never the mapping or the action. */
export function bindOrderActions<Action extends string, Role extends string>(
  namespace: string,
  roles: Readonly<Record<Action, Role>>,
  operations: Readonly<Record<NoInfer<Action>, string>>,
  targets: Readonly<Record<NoInfer<Role>, { readonly entityId: string }>>,
) {
  return bindOrderActionSets(namespace, roles, [
    { operations, binding: targets },
  ]);
}

/** Build one operation index for all instances of a capability in a release.
 * A selected operation carries the binding used to authorize it. Never consult
 * a caller-supplied instance or fall back to another graph on a mismatch. */
export function bindOrderActionSets<
  Action extends string,
  Role extends string,
  Binding extends Readonly<Record<Role, { readonly entityId: string }>>,
>(
  namespace: string,
  roles: Readonly<Record<Action, Role>>,
  sets: readonly {
    readonly operations: Readonly<Record<NoInfer<Action>, string>>;
    readonly binding: Binding;
  }[],
) {
  if (!namespace || namespace.includes(':') || !sets.length) return null;
  const actions = Object.keys(roles) as Action[];
  if (!actions.length) return null;
  const routes = new Map<
    string,
    Readonly<{
      binding: Binding;
      action: Action;
      role: Role;
      entityId: string;
      operationId: string;
    }>
  >();
  const entities = new Set<string>();
  for (const { binding: targets, operations } of sets) {
    if (
      !targets ||
      !operations ||
      Object.keys(operations).length !== actions.length
    )
      return null;
    for (const role of new Set(actions.map((action) => roles[action]))) {
      const id = targets[role]?.entityId;
      if (!belongsTo(id, namespace + ':entity.') || entities.has(id))
        return null;
      entities.add(id);
    }
    for (const action of actions) {
      if (!Object.hasOwn(operations, action)) return null;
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
          binding: targets,
          action,
          role,
          entityId: targets[role].entityId,
          operationId,
        }),
      );
    }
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
