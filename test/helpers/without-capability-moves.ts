/**
 * The composed application without the purchase order's declared capability
 * moves and gated writes (X30, X15-X18). Their reader tops the
 * operation-catalog ladder (CAPABILITY_MOVE_OPERATION_READER), so a test that
 * measures a lower feature's floor on the composed application measures it
 * without them, as withoutDocumentPosting does for Books' post; the
 * declaration's own floor is proved in test/unit/x30-capability-moves.test.ts.
 * Stripping them is safe here: no approval is declared in these bases, so the
 * single state writer never needs them.
 */
export function withoutCapabilityMoves<T>(authored: T): T {
  const source = authored as Record<string, unknown>;
  return {
    ...source,
    operations: (source.operations as Record<string, unknown>[]).map(
      (operation) => {
        const effect = operation.effect as Record<string, unknown>;
        if (
          effect.kind !== 'registeredCapabilityEffect' ||
          (!Object.hasOwn(effect, 'transitions') &&
            !Object.hasOwn(effect, 'gatedWrites'))
        )
          return operation;
        const { transitions: _moves, gatedWrites: _writes, ...rest } = effect;
        void _moves;
        void _writes;
        return { ...operation, effect: rest };
      },
    ),
  } as T;
}
