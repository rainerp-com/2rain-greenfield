/**
 * LINE-ROWS-1: a line row is a record like any other, owned by its header.
 *
 * Rung 65 (LINE-ROWS-1, claimed as 61; renumbered above BILLING-G8's 64 at
 * TRAIN-AH): a document editor's create-time line links (`lineRelations`)
 * and a composition dataset column that names a to-one relation of its own
 * rows, labelled through the target's list under the target's policy.
 */
export const LINE_RELATION_READER = 65;
/** At most this many to-one links a line row carries besides its header. */
export const MAXIMUM_LINE_RELATIONS = 4;

/**
 * LINE-ROWS-1 (G6): a lifecycle takes up to twelve states (owner ruling
 * 2026-11-28), so a record page's progression takes up to twelve steps.
 * Surface rung 67 (claimed as 63): a progression of more than eight steps.
 */
export const MAXIMUM_LIFECYCLE_STATES = 12;
export const LONG_LIFECYCLE_READER = 67;

/**
 * LINE-ROWS-1 (G6): operation catalog floor 12. A line row's transition
 * moves while its header is in one of the header states the compiled
 * catalog names -- every header state with an outgoing transition -- instead
 * of only in the header's editable state, which guards the line's edits.
 * The rule travels in the release, never only in the binary.
 */
export const LINE_TRANSITION_OPERATION_READER = 12;

export interface LineTransitionGuard {
  /** The line's parent relation, whose target row is the header. */
  readonly relationId: string;
  /** The header machine's state field. */
  readonly stateFieldId: string;
  /** The header states in which the line may move, sorted. */
  readonly stateIds: readonly string[];
}

interface GuardSource {
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle?: string;
    readonly effect: {
      readonly kind: string;
      readonly transition?: { readonly targetId: string };
    };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string;
    readonly ownership: string;
    readonly sourceEntity: { readonly targetId: string };
    readonly targetEntity: { readonly targetId: string };
  }[];
  readonly stateMachines: readonly {
    readonly lifecycle?: string;
    readonly entity: { readonly targetId: string };
    readonly stateField?: { readonly fieldId: string };
    readonly machineId: string;
    readonly states: readonly { readonly stateId: string }[];
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly fromState: { readonly targetId: string };
    }[];
  }[];
}

/** Each active line transition operation's compiled header-state guard. */
export function lineTransitionGuards(
  revision: GuardSource,
): ReadonlyMap<string, LineTransitionGuard> {
  const machines = revision.stateMachines.filter(
    (machine) => machine.lifecycle !== 'retired',
  );
  const byEntity = new Map(
    machines.map((machine) => [machine.entity.targetId, machine]),
  );
  const entityOf = new Map(
    machines.flatMap((machine) =>
      machine.transitions.map(
        (transition) =>
          [transition.transitionId, machine.entity.targetId] as const,
      ),
    ),
  );
  const guards = new Map<string, LineTransitionGuard>();
  for (const operation of revision.operations) {
    if (
      operation.lifecycle === 'retired' ||
      operation.effect.kind !== 'transitionStateEffect'
    )
      continue;
    const entity = entityOf.get(operation.effect.transition?.targetId ?? '');
    const parent = revision.relations.find(
      (relation) =>
        relation.lifecycle !== 'retired' &&
        relation.ownership === 'parentScopedChild' &&
        relation.sourceEntity.targetId === entity,
    );
    const header = parent && byEntity.get(parent.targetEntity.targetId);
    if (!parent || !header?.stateField) continue;
    guards.set(
      operation.operationId,
      Object.freeze({
        relationId: parent.relationId,
        stateFieldId: header.stateField.fieldId,
        stateIds: Object.freeze(
          header.states
            .filter((state) =>
              header.transitions.some(
                (transition) => transition.fromState.targetId === state.stateId,
              ),
            )
            .map((state) => state.stateId)
            .sort(),
        ),
      }),
    );
  }
  return guards;
}
