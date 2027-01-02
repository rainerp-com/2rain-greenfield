import { LEDGER_MAP_PUT_CAPABILITY } from '../../packages/canonical-model/src/open-item.js';

/**
 * The composed application without the purchase order's declared capability
 * moves, gated writes, ordinary move arguments and delegated amendment (X30). Their reader tops the
 * operation-catalog ladder (STAGED_CHANGE_WRITER_OPERATION_READER), so a test that
 * measures a lower feature's floor on the composed application measures it
 * without them, as withoutDocumentPosting does for Books' post; the
 * declaration's own floor is proved in test/unit/x30-capability-moves.test.ts.
 * Stripping them is safe here: no approval is declared in these bases, so the
 * single state writer never needs them.
 * Nor is the act that says which account is used in it (RULE-ACCOUNT-1): its reader
 * is MAPPED_POSTING_OPERATION_READER, which test/compiler/document-posting.test.ts proves.
 */
export function withoutCapabilityMoves<T>(authored: T): T {
  const source = authored as Record<string, unknown>;
  const movesWithArguments = new Set<string>();
  const stateMachines = (
    source.stateMachines as Record<string, unknown>[] | undefined
  )?.map((machine) => ({
    ...machine,
    transitions: (machine.transitions as Record<string, unknown>[]).map(
      (transition) => {
        if (!Object.hasOwn(transition, 'argumentFields')) return transition;
        movesWithArguments.add(String(transition.transitionId));
        const { argumentFields: _arguments, ...rest } = transition;
        void _arguments;
        return rest;
      },
    ),
  }));
  const operations = (source.operations as Record<string, unknown>[]).filter(
    (operation) =>
      (operation.effect as { capability?: { targetId: string } }).capability
        ?.targetId !== LEDGER_MAP_PUT_CAPABILITY,
  );
  const operationsWithArguments = new Set(
    operations.flatMap((operation) => {
      const effect = operation.effect as {
        kind: string;
        transition?: { targetId: string };
      };
      return effect.transition &&
        movesWithArguments.has(effect.transition.targetId)
        ? [operation.operationId]
        : [];
    }),
  );
  const surfaces = (
    source.surfaces as Record<string, unknown>[] | undefined
  )?.map((surface) => {
    if (!operationsWithArguments.size) return surface;
    const editor = surface.documentEditor as
      { saveThen?: { operationId: string; arguments?: unknown } } | undefined;
    const saveThen = editor?.saveThen;
    const { arguments: _arguments, ...saveThenWithoutArguments } =
      saveThen ?? {};
    void _arguments;
    const composition = surface.composition as
      | {
          actions: {
            inputs: { inputId: string }[];
            steps: {
              operation: { targetId: string };
              bindings: { path: string[]; value: { inputId?: string } }[];
            }[];
          }[];
        }
      | undefined;
    return {
      ...surface,
      ...(saveThen &&
        operationsWithArguments.has(saveThen.operationId) && {
          documentEditor: {
            ...editor,
            saveThen: saveThenWithoutArguments,
          },
        }),
      ...(composition && {
        composition: {
          ...composition,
          actions: composition.actions.map((action) => {
            const removed = new Set<string | undefined>();
            const steps = action.steps.map((step) =>
              operationsWithArguments.has(step.operation.targetId)
                ? {
                    ...step,
                    bindings: step.bindings.filter((binding) => {
                      if (binding.path[0] !== 'arguments') return true;
                      removed.add(binding.value.inputId);
                      return false;
                    }),
                  }
                : step,
            );
            return {
              ...action,
              inputs: action.inputs.filter(
                ({ inputId }) => !removed.has(inputId),
              ),
              steps,
            };
          }),
        },
      }),
    };
  });
  return {
    ...source,
    ...(stateMachines && { stateMachines }),
    ...(surfaces && { surfaces }),
    operations: operations.map((operation) => {
      if (Object.hasOwn(operation, 'stagedChangeWriter')) {
        const { stagedChangeWriter: _writer, ...rest } = operation;
        void _writer;
        return rest;
      }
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
    }),
  } as T;
}
